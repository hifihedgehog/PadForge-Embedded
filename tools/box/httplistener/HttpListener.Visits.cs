// What the box's listener does for a visitor that means harm, or that only
// left in the middle. http.sys in Windows answers for all of this by itself.
// .NET's managed listener does not, and it reads and writes on the threads
// that the whole program shares, so one visitor could keep the box's page from
// everybody else. BoxHttpListener.csproj puts the calls into .NET's files.
//
// - HasRoom: how many connections one address may have open.
// - TimeForHead: how long the head of a request may take in all. .NET begins
//   its wait anew with every piece.
// - Hand: a request with a body reaches its reader when the body is there. The
//   Web Controller's pages read a body in one call that waits.
// - Sends: an answer is written without a thread that waits for the visitor.
//   HttpConnection closes, or reads the next request, when it is out.
// - StillBusy: a body that nobody read is read to its end beside the threads,
//   and not on the one that takes new connections.
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;

namespace System.Net
{
    public partial class HttpListener
    {
        /// <summary>The most connections one address has open. A browser opens
        /// six for its requests, and each page and each pad has its socket
        /// beside them.</summary>
        private const int MostOfOne = 64;

        /// <summary>From this many connections in all, an address that has
        /// <see cref="FewOfOne"/> gets no more. Everybody else still gets
        /// in.</summary>
        private const int MostOfAll = 512, FewOfOne = 8;

        /// <summary>How long a head may take from its first byte to its last,
        /// in milliseconds.</summary>
        private const int HeadMs = 20_000;

        /// <summary>How long a body may take that is read before its request is
        /// handed over, in milliseconds.</summary>
        private const int BodyMs = 15_000;

        /// <summary>How much of a body is read before its request is handed
        /// over. PadForge's web controller reads 65,537 characters at most, and
        /// no character takes more than four bytes.</summary>
        private const int MostBody = 4 * 65_537;

        /// <summary>How long a visitor has to take the rest of an answer, in
        /// milliseconds, and how long when the connection is to end at
        /// once.</summary>
        private const int TakeMs = 120_000, LastWordMs = 2_000;

        /// <summary>How long the rest of a body that nobody asked for is read,
        /// in milliseconds, and how long the next piece of it may
        /// take.</summary>
        private const int RestMs = 60_000, NextPieceMs = 1_000;

        /// <summary>Whether a request is handed over before its body is there.
        /// The box's page sets it, since it reads a large file without a thread
        /// that waits and has deadlines of its own.</summary>
        internal bool HandsOverAtOnce;

        // The connections of each address. A closed socket is no longer
        // connected, and the next visitor's turn drops it.
        private static readonly Dictionary<IPAddress, List<Socket>> s_open = new();

        /// <summary>Whether a connection that was just accepted may stay. One
        /// that may not is closed. The box's own are not counted.</summary>
        internal static bool HasRoom(Socket visitor)
        {
            IPAddress? from = null;
            // A visitor who is gone already has no address.
            try
            {
                from = (visitor.RemoteEndPoint as IPEndPoint)?.Address;
                if (from != null && from.Equals((visitor.LocalEndPoint as IPEndPoint)?.Address)) return true;
            }
            catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
            if (from != null)
            {
                lock (s_open)
                {
                    int all = 0;
                    foreach (var (address, sockets) in s_open)
                    {
                        sockets.RemoveAll(static s => !s.Connected);
                        all += sockets.Count;
                        if (sockets.Count == 0) s_open.Remove(address);
                    }
                    if (!s_open.TryGetValue(from, out List<Socket>? own)) s_open[from] = own = new();
                    if (own.Count < (all < MostOfAll ? MostOfOne : FewOfOne))
                    {
                        own.Add(visitor);
                        return true;
                    }
                }
            }
            visitor.Close();
            return false;
        }

        /// <summary>How long the listener waits for the next piece of a
        /// head.</summary>
        internal static int TimeForHead(HttpConnection connection, int timeout) =>
            connection.HeadSince == 0 ? timeout
            : (int)Math.Clamp(connection.HeadSince + HeadMs - Environment.TickCount64, 1, timeout);

        /// <summary>Gives a request to whoever asks the listener for the next
        /// one, once its body is there.</summary>
        internal static void Hand(HttpListener listener, HttpListenerContext context)
        {
            if (listener.HandsOverAtOnce || !context.Request.HasEntityBody) listener.RegisterContext(context);
            else _ = HandWithBody(listener, context);
        }

        private static async Task HandWithBody(HttpListener listener, HttpListenerContext context)
        {
            try
            {
                var body = new Body(context.Request.InputStream);
                if (!await body.Fill(MostBody, BodyMs).ConfigureAwait(false))
                {
                    context.Response.StatusCode = 408;
                    context.Response.Abort();
                    return;
                }
                BodyOf(context.Request) = body;
                listener.RegisterContext(context);
            }
            catch (Exception)
            {
                // The visitor left, or what came is no body.
                try { context.Response.Abort(); }
                catch (Exception) { }
            }
        }

        /// <summary>Whether a request's body has been read to its end, so that
        /// the next request can follow on the connection.</summary>
        internal static bool BodyIsRead(HttpListenerRequest request) => BodyOf(request) switch
        {
            Body body => body.IsWhole,
            ChunkedInputStream chunks => NoMoreOf(chunks),
            HttpRequestStream rest => RemainingOf(rest) == 0,
            _ => false,
        };

        /// <summary>Whether a connection still sends its answer or gets the
        /// rest of a body. It closes, or goes on to the next request, when that
        /// is done.</summary>
        internal static bool StillBusy(HttpConnection connection, HttpListenerContext context, bool force)
        {
            Task sent = connection.Sends?.Last ?? Task.CompletedTask;
            if (!sent.IsCompleted)
            {
                _ = CloseWhenSent(connection, sent, force);
                return true;
            }
            if (force || sent.IsFaulted || !context.Request.KeepAlive || !context.Request.HasEntityBody || BodyIsRead(context.Request)
                || context.Response.Headers[HttpKnownHeaderNames.Connection] == HttpHeaderStrings.Close) return false;
            _ = CloseWhenRead(connection, context.Request);
            return true;
        }

        private static async Task CloseWhenSent(HttpConnection connection, Task sent, bool force)
        {
            try { await sent.WaitAsync(TimeSpan.FromMilliseconds(force ? LastWordMs : TakeMs)).ConfigureAwait(false); }
            catch (Exception)
            {
                force = true;
                // This ends a write that still waits.
                SocketOf(connection)?.Close();
            }
            Close(connection, force);
        }

        private static async Task CloseWhenRead(HttpConnection connection, HttpListenerRequest request)
        {
            bool whole = false;
            try
            {
                var piece = new byte[8192];
                long end = Environment.TickCount64 + RestMs;
                while (!whole && Environment.TickCount64 < end)
                    whole = await request.InputStream.ReadAsync(piece, 0, piece.Length).WaitAsync(TimeSpan.FromMilliseconds(NextPieceMs)).ConfigureAwait(false) == 0;
            }
            catch (Exception) { }
            // A stream that its reader disposed says that it is at its end.
            Close(connection, !whole || !BodyIsRead(request));
        }

        private static void Close(HttpConnection connection, bool force)
        {
            try { connection.Close(force); }
            catch (Exception) { }
        }

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_inputStream")]
        private static extern ref Stream? BodyOf(HttpListenerRequest request);

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_cookies")]
        private static extern ref CookieCollection? CookiesOf(HttpListenerRequest request);

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_remainingBody")]
        private static extern ref long RemainingOf(HttpRequestStream body);

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_no_more_data")]
        private static extern ref bool NoMoreOf(ChunkedInputStream body);

        /// <summary>A request's body, whose beginning has been read. The rest
        /// of a longer one comes from the connection.</summary>
        private sealed class Body(Stream rest) : Stream
        {
            private readonly MemoryStream _first = new();

            /// <summary>Whether all of it has come.</summary>
            internal bool IsWhole { get; private set; }

            /// <summary>Reads until the body ends or MOST bytes are there. False
            /// when that took longer than the time.</summary>
            internal async Task<bool> Fill(int most, int ms)
            {
                var piece = new byte[8192];
                long end = Environment.TickCount64 + ms;
                while (_first.Length < most)
                {
                    int n;
                    try
                    {
                        n = await rest.ReadAsync(piece, 0, piece.Length)
                            .WaitAsync(TimeSpan.FromMilliseconds(Math.Max(0, end - Environment.TickCount64))).ConfigureAwait(false);
                    }
                    catch (TimeoutException) { return false; }
                    if (n == 0)
                    {
                        IsWhole = true;
                        break;
                    }
                    _first.Write(piece, 0, n);
                }
                _first.Position = 0;
                return true;
            }

            public override int Read(byte[] buffer, int offset, int count)
            {
                int n = _first.Read(buffer, offset, count);
                if (n > 0 || IsWhole || count == 0) return n;
                n = rest.Read(buffer, offset, count);
                IsWhole = n == 0;
                return n;
            }

            public override async Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancel)
            {
                int n = _first.Read(buffer, offset, count);
                if (n > 0 || IsWhole || count == 0) return n;
                n = await rest.ReadAsync(buffer, offset, count, cancel).ConfigureAwait(false);
                IsWhole = n == 0;
                return n;
            }

            public override bool CanRead => true;
            public override bool CanSeek => false;
            public override bool CanWrite => false;
            public override long Length => throw new NotSupportedException();
            public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
            public override void Flush() { }
            public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
            public override void SetLength(long value) => throw new NotSupportedException();
            public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        }
    }

    /// <summary>What a connection sends, in its order. A write comes back at
    /// once and is sent beside the caller, up to <see cref="MostWaiting"/>. An
    /// asynchronous write comes back when it is out.</summary>
    internal sealed class Sends(Stream stream) : Stream
    {
        /// <summary>How many bytes may wait for one visitor before a write
        /// waits too. The largest picture of the web controller has about a
        /// million.</summary>
        private const int MostWaiting = 4 << 20;

        private readonly object _lock = new();
        private Task _last = Task.CompletedTask;
        private int _waiting;

        /// <summary>The end of the last write so far.</summary>
        internal Task Last { get { lock (_lock) return _last; } }

        public override void Write(byte[] buffer, int offset, int count)
        {
            // The caller may use its buffer again.
            Task sent = Add(buffer.AsMemory(offset, count).ToArray());
            if (sent.IsCompleted || Volatile.Read(ref _waiting) > MostWaiting) sent.GetAwaiter().GetResult();
        }

        public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancel) => Add(buffer.AsMemory(offset, count));

        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancel = default) => new(Add(buffer));

        public override IAsyncResult BeginWrite(byte[] buffer, int offset, int count, AsyncCallback? done, object? state) =>
            TaskToAsyncResult.Begin(Add(buffer.AsMemory(offset, count)), done, state);

        public override void EndWrite(IAsyncResult result) => TaskToAsyncResult.End(result);

        private Task Add(ReadOnlyMemory<byte> bytes)
        {
            Interlocked.Add(ref _waiting, bytes.Length);
            lock (_lock) _last = Send(_last, bytes);
            // A visitor who left is no news, and nobody may ask for this one.
            if (!_last.IsCompleted) _ = _last.ContinueWith(static t => _ = t.Exception, TaskContinuationOptions.OnlyOnFaulted);
            return _last;
        }

        private async Task Send(Task before, ReadOnlyMemory<byte> bytes)
        {
            try
            {
                await before.ConfigureAwait(false);
                await stream.WriteAsync(bytes).ConfigureAwait(false);
            }
            finally { Interlocked.Add(ref _waiting, -bytes.Length); }
        }

        public override bool CanRead => false;
        public override bool CanSeek => false;
        public override bool CanWrite => stream.CanWrite;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override Task FlushAsync(CancellationToken cancel) => Task.CompletedTask;
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
    }
}
