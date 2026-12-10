// The box's page server: the page's files, its access code, and one socket
// per page that carries the model's messages to and from the
// model host (CoreHost.cs). The admission, the files and the socket's loops
// are those of tools/box/Box.cs (Admitted, Map,
// SendFile, Live and CutStalled). The routes of the identity that ran
// beside PadForge (/api/status, /api/profiles, /api/identity, /api/layout,
// /api/logs) and the socket's pose and status messages are gone: PadForge's
// own view models carry that state now.
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace BoxModel;

public sealed class PageServer
{
    public sealed class Options
    {
        public int Port = 8080;
        /// <summary>The address the server takes requests on: every address
        /// by default, or one, such as 127.0.0.1.</summary>
        public string Bind = "*";
        public string Web = "";
        public string Assets = "";
        /// <summary>The box's state file, which holds the page's access
        /// code.</summary>
        public string StateFile = "";
    }

    /// <summary>The box's state file (Box.cs's Saved). Profile is the
    /// identity the box last presented, kept as it was.</summary>
    sealed class Saved
    {
        public string Profile { get; set; }
        public string Code { get; set; }
    }

    const string Cookie = "bx";
    const int MaxPageMessage = 64 * 1024;

    /// <summary>How long a page whose queue was refused may hold the send in
    /// flight before its socket is aborted. PadForge gives a forwarded pad
    /// that stops answering the same 3 s (GamepadFreshness.DeadlineMs,
    /// WebControllerServer.cs 2320).</summary>
    const int StallMs = 3000;

    readonly Options _o;
    readonly CoreHost _host;
    readonly Action<string> _log;
    readonly Saved _saved;
    readonly HttpListener _listener = new();
    readonly CancellationTokenSource _stop = new();
    readonly Queue<long> _failures = new();
    readonly Stopwatch _clock = Stopwatch.StartNew();

    /// <summary>The listener's connection for a request, which it keeps
    /// internal (HttpListenerContext.Managed.cs 31 in dotnet/runtime at
    /// 9596acb). Null where the listener has no such member.</summary>
    static readonly System.Reflection.PropertyInfo s_connection = typeof(HttpListenerContext)
        .GetProperty("Connection", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
    int _noDelayLogged;

    public PageServer(Options o, CoreHost host, Action<string> log)
    {
        _o = o;
        _host = host;
        _log = log ?? (_ => { });
        _saved = LoadSaved(o.StateFile);
    }

    /// <summary>Serves until SIGTERM or SIGINT, then stops the host, which
    /// closes PadForge's services as MainWindow closes.</summary>
    public int Run()
    {
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; _stop.Cancel(); });
        using var intr = PosixSignalRegistration.Create(PosixSignal.SIGINT, c => { c.Cancel = true; _stop.Cancel(); });
        _listener.Prefixes.Add($"http://{_o.Bind}:{_o.Port}/");
        _listener.Start();
        string where = _o.Bind is "*" or "+" ? Environment.MachineName + ".local" : _o.Bind;
        _log($"serving http://{where}:{_o.Port}/ with the access code in {_o.StateFile}");
        var accept = AcceptLoop();
        try { Task.Delay(Timeout.Infinite, _stop.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException) { }
        _log("stopping");
        _listener.Stop();
        _host.Stop(TimeSpan.FromSeconds(45));
        try { accept.GetAwaiter().GetResult(); } catch (Exception) { }
        return 0;
    }

    async Task AcceptLoop()
    {
        while (!_stop.IsCancellationRequested)
        {
            HttpListenerContext ctx;
            try { ctx = await _listener.GetContextAsync(); }
            catch (Exception) when (_stop.IsCancellationRequested) { break; }
            catch (HttpListenerException) { continue; }
            catch (ObjectDisposedException) { break; }
            _ = Task.Run(() => Handle(ctx));
        }
    }

    // Requests

    async Task Handle(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        try
        {
            string path = req.Url?.AbsolutePath ?? "/";
            if (TooManyFailures())
            {
                await Text(res, 429, "text/plain", "Too many tries. Wait a minute.");
                return;
            }
            if (!Admitted(req, res))
            {
                Failed();
                await Text(res, 401, "text/html", Unauthorized);
                return;
            }
            switch (path)
            {
                case "/ws" when req.IsWebSocketRequest:
                    await Live(ctx);
                    return;
                case "/":
                    await SendFile(res, Path.Combine(_o.Web, "index.html"));
                    return;
            }
            if (path.StartsWith(TransferPath, StringComparison.Ordinal))
            {
                string token = path[TransferPath.Length..];
                if (token.Length == 0 && req.HttpMethod == "POST") await ReceiveTransfer(req, res);
                else if (token.Length > 0 && req.HttpMethod == "GET") await SendTransfer(res, token);
                else
                {
                    res.Headers["Allow"] = token.Length == 0 ? "POST" : "GET";
                    await Text(res, 405, "text/plain", "Method not allowed.");
                }
                return;
            }
            string file = Map(path);
            if (file == null) await Text(res, 404, "text/plain", "Not found.");
            else await SendFile(res, file);
        }
        catch (Exception e)
        {
            _log($"request {req.Url?.AbsolutePath} failed: {e.Message}");
            try { res.StatusCode = 500; res.Close(); } catch (Exception) { }
        }
    }

    /// <summary>Where a page fetches a file the box handed it, once, by
    /// its token, and where it posts a file it hands the box
    /// (Transfers.cs).</summary>
    public const string TransferPath = "/transfer/";

    /// <summary>The header that names a posted file, percent-encoded. A form
    /// on another site cannot send it, and a script there would need a
    /// preflight, which carries no access cookie.</summary>
    public const string FileHeader = "X-PadForge-File";

    /// <summary>The header that marks a post as a paste: text the page read
    /// from its own computer's clipboard, which PadForge's paste of given
    /// text reads (PageRoot.Clipboard.cs). Another site cannot send it
    /// either.</summary>
    public const string PasteHeader = "X-PadForge-Paste";

    /// <summary>A file the page posts for an import, or a text for a paste:
    /// its body is the file or the text, and the answer is { "token" } for
    /// the call that reads it.</summary>
    async Task ReceiveTransfer(HttpListenerRequest req, HttpListenerResponse res)
    {
        bool paste = !string.IsNullOrEmpty(req.Headers[PasteHeader]);
        string header = req.Headers[FileHeader];
        if (!paste && string.IsNullOrEmpty(header))
        {
            await Text(res, 400, "text/plain", "The file has no name.");
            return;
        }
        var (token, why) = paste
            ? await Transfers.ReceivePaste(req.InputStream, req.ContentLength64, _stop.Token)
            : await Transfers.Receive(Uri.UnescapeDataString(header),
                PadForge.Views.ProfilesPage.IsImportableFile, req.InputStream, req.ContentLength64, _stop.Token);
        switch (why)
        {
            case Transfers.Refusal.None:
                await Text(res, 200, "application/json", JsonSerializer.Serialize(new { token }));
                break;
            case Transfers.Refusal.Type:
                await Text(res, 415, "text/plain", "The box imports no file of that kind.");
                break;
            case Transfers.Refusal.Size:
                await Text(res, 413, "text/plain", paste ? "The text is larger than the box takes." : "The file is larger than the box takes.");
                break;
            case Transfers.Refusal.Full:
                await Text(res, 507, "text/plain", "The box holds too many files not yet imported.");
                break;
            default:
                await Text(res, 400, "text/plain", "The box keeps no file of that name.");
                break;
        }
    }

    async Task SendTransfer(HttpListenerResponse res, string token)
    {
        if (!Transfers.Take(token, out string file, out string name))
        {
            await Text(res, 404, "text/plain", "Not found.");
            return;
        }
        try
        {
            var ascii = new StringBuilder(name.Length);
            foreach (char c in name) ascii.Append(c >= ' ' && c < (char)0x7F && c != '"' && c != '\\' ? c : '_');
            res.StatusCode = 200;
            res.ContentType = "application/octet-stream";
            res.Headers["Content-Disposition"] = $"attachment; filename=\"{ascii}\"; filename*=UTF-8''{Uri.EscapeDataString(name)}";
            res.Headers["X-Content-Type-Options"] = "nosniff";
            res.Headers["Cache-Control"] = "no-store";
            using (var fs = File.OpenRead(file))
            {
                res.ContentLength64 = fs.Length;
                await fs.CopyToAsync(res.OutputStream);
            }
            res.Close();
        }
        finally { Transfers.Remove(file); }
    }

    const string Unauthorized = """
        <!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>PadForge</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="icon" href="data:,"></head>
        <body style="background:#0a0e15;color:#eef2f7;font-family:system-ui,sans-serif;padding:40px">
        <p>This page needs its access code. Open the address PadForge prints, which ends in ?code=.</p></body></html>
        """;

    bool Admitted(HttpListenerRequest req, HttpListenerResponse res)
    {
        string code = _saved.Code;
        string given = req.QueryString["code"];
        if (given != null && Same(given, code))
        {
            // The cookie carries the code for the page's other requests.
            res.Headers.Add("Set-Cookie", $"{Cookie}={code}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict");
            return true;
        }
        var c = req.Cookies[Cookie];
        return c != null && Same(c.Value, code);
    }

    static bool Same(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    bool TooManyFailures()
    {
        lock (_failures)
        {
            long now = _clock.ElapsedMilliseconds;
            while (_failures.Count > 0 && now - _failures.Peek() > 60000) _failures.Dequeue();
            return _failures.Count >= 20;
        }
    }

    void Failed()
    {
        lock (_failures) _failures.Enqueue(_clock.ElapsedMilliseconds);
    }

    /// <summary>A request path as a file under the page's folder, the art
    /// folder (/img/) or the model folder (/models/), or null for a path
    /// outside them or of a kind the box does not serve.</summary>
    string Map(string path)
    {
        string root, rel;
        if (path.StartsWith("/img/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "img"); rel = path[5..]; }
        else if (path.StartsWith("/models/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "models"); rel = path[8..]; }
        else { root = _o.Web; rel = path.TrimStart('/'); }
        if (rel.Length == 0 || rel.Contains('\\') || rel.Contains("..", StringComparison.Ordinal)) return null;
        string full = Path.GetFullPath(Path.Combine(root, Uri.UnescapeDataString(rel)));
        string top = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
        if (!full.StartsWith(top, StringComparison.Ordinal) || !File.Exists(full)) return null;
        return ContentType(full) == null ? null : full;
    }

    static string ContentType(string file) => Path.GetExtension(file).ToLowerInvariant() switch
    {
        ".html" => "text/html; charset=utf-8",
        ".js" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".png" => "image/png",
        ".jpg" => "image/jpeg",
        ".svg" => "image/svg+xml",
        ".bin" => "application/octet-stream",
        ".json" => "application/json; charset=utf-8",
        ".txt" => "text/plain; charset=utf-8",
        _ => null,
    };

    static async Task Text(HttpListenerResponse res, int status, string type, string body)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(body);
        res.StatusCode = status;
        res.ContentType = type + "; charset=utf-8";
        res.Headers["Cache-Control"] = "no-store";
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes);
        res.Close();
    }

    static async Task SendFile(HttpListenerResponse res, string path)
    {
        string type = ContentType(path);
        if (type == null || !File.Exists(path))
        {
            await Text(res, 404, "text/plain", "Not found.");
            return;
        }
        res.StatusCode = 200;
        res.ContentType = type;
        // The art and the models change only with a new build, the page's
        // own files with every one.
        res.Headers["Cache-Control"] = type.StartsWith("image/", StringComparison.Ordinal) || type == "application/octet-stream"
            ? "private, max-age=3600" : "no-cache";
        await using var fs = File.OpenRead(path);
        res.ContentLength64 = fs.Length;
        await fs.CopyToAsync(res.OutputStream);
        res.Close();
    }

    /// <summary>One page's socket: the model's messages.
    ///
    /// The receive loop puts each message back together from its frames, up
    /// to <see cref="MaxPageMessage"/>, and hands it whole to the model,
    /// which applies it on its own thread. A longer message is dropped whole
    /// and the loop reads on. The send loop is the socket's only sender,
    /// since a .NET WebSocket takes one send at a time: it sends the model's
    /// messages in the order the model queued them (Outbox), as soon as they
    /// come. A page whose queue fills is cut off and reconnects. A page whose
    /// model connection failed gets what was queued before the failure, then
    /// a close with 1011.</summary>
    async Task Live(HttpListenerContext ctx)
    {
        NoDelay(ctx);
        var wsc = await ctx.AcceptWebSocketAsync(subProtocol: null);
        using var ws = wsc.WebSocket;
        using var done = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        var outbox = new Outbox();
        using var session = _host.Open(outbox.Post);
        var closeStatus = WebSocketCloseStatus.NormalClosure;
        string closeWhy = null;
        _ = Task.Run(async () =>
        {
            var buffer = new byte[4096];
            using var message = new MemoryStream();
            // A message over the cap stops being copied, is dropped whole at
            // its last frame, and the loop reads on, as PadForge's controller
            // socket does (WebControllerServer.cs 1586-1615).
            bool overflowed = false;
            long length = 0;
            try
            {
                while (ws.State == WebSocketState.Open)
                {
                    var r = await ws.ReceiveAsync(buffer, done.Token);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    length += r.Count;
                    if (!overflowed)
                    {
                        if (message.Length + r.Count > MaxPageMessage) overflowed = true;
                        else message.Write(buffer, 0, r.Count);
                    }
                    if (!r.EndOfMessage) continue;
                    if (overflowed)
                        _log($"a page sent a message of {length.ToString("N0", CultureInfo.InvariantCulture)} bytes, "
                            + $"over the {MaxPageMessage.ToString("N0", CultureInfo.InvariantCulture)} the box reads. It was dropped");
                    else if (r.MessageType == WebSocketMessageType.Text)
                        session.Receive(Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length));
                    message.SetLength(0);
                    length = 0;
                    overflowed = false;
                }
            }
            catch (Exception) { }
            try { done.Cancel(); } catch (ObjectDisposedException) { }
        });
        _ = CutStalled(ws, outbox, done);
        try
        {
            try
            {
                while (!done.IsCancellationRequested && ws.State == WebSocketState.Open)
                {
                    // Read before the queue is emptied: the model posts the
                    // failure mark after its last message, so every message
                    // queued before the mark goes out before the close.
                    bool failed = outbox.Failed;
                    while (outbox.TryTake(out var text)) await Send(ws, text, done.Token);
                    if (outbox.Full)
                    {
                        _log("a page fell behind the model's messages. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.PolicyViolation;
                        closeWhy = "fell behind";
                        break;
                    }
                    if (failed)
                    {
                        _log("a page's model connection failed. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.InternalServerError;
                        closeWhy = "model failed";
                        break;
                    }
                    await outbox.WaitAsync(1000, done.Token);
                }
            }
            catch (OperationCanceledException) { }
            catch (WebSocketException) { }
            if (ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
            {
                using var close = new CancellationTokenSource(1000);
                try { await ws.CloseAsync(closeStatus, closeWhy, close.Token); } catch (Exception) { }
            }
        }
        finally
        {
            // Disposal does not cancel, and CutStalled waits on this token
            // (as PadForge's deadline task does, WebControllerServer.cs
            // 1664-1666). Canceled after the close, not before it, as
            // PadForge's picture page socket does (WebControllerServer.cs
            // 1989-1999), whose receive task also reads on that token.
            done.Cancel();
        }
    }

    /// <summary>Turns Nagle's algorithm off on a page's socket, as
    /// HIDMaestro's USB/IP server does on each socket it accepts
    /// (UsbipServer.cs 178). .NET's listener on Linux leaves it on: nothing
    /// under its System.Net folder sets NoDelay. With it on, the kernel held
    /// each small message written while the socket's last one was still
    /// unacknowledged, and the computer acknowledged 45 to 55 ms later, so
    /// the second and later changes of one flush reached the page that late.
    /// The socket is the one under the connection's
    /// stream (HttpConnection.cs 76-82 and 142), which the page's WebSocket
    /// runs on (HttpWebSocket.Managed.cs 60, NetworkStream.cs 85, Socket.cs
    /// 599-609).</summary>
    void NoDelay(HttpListenerContext ctx)
    {
        string why;
        try
        {
            object connection = s_connection?.GetValue(ctx);
            if (connection?.GetType().GetProperty("ConnectedStream")?.GetValue(connection) is System.Net.Sockets.NetworkStream stream)
            {
                stream.Socket.NoDelay = true;
                if (Interlocked.Exchange(ref _noDelayLogged, 1) == 0) _log("page sockets: Nagle's algorithm is off");
                return;
            }
            why = connection == null ? "the listener's connection could not be reached" : "its stream is not a network stream";
        }
        catch (Exception e) { why = $"{e.GetType().Name}: {e.Message}"; }
        if (Interlocked.Exchange(ref _noDelayLogged, 1) == 0) _log("page sockets: Nagle's algorithm stays on, since " + why);
    }

    /// <summary>Aborts the socket of a page that stopped reading. When its
    /// queue is refused, the send loop closes the socket after the send in
    /// flight, but a page that reads nothing more holds that send open
    /// until TCP gives up, and on a page that is still there but frozen,
    /// TCP never does. The token is canceled, which ends both loops, and the
    /// socket is aborted, as PadForge drops a socket it refuses
    /// (WebControllerServer.cs 1466 and 1474).</summary>
    async Task CutStalled(WebSocket ws, Outbox outbox, CancellationTokenSource done)
    {
        try
        {
            await outbox.Refused.WaitAsync(done.Token);
            await Task.Delay(StallMs, done.Token);
        }
        catch (OperationCanceledException) { return; }
        catch (ObjectDisposedException) { return; }
        if (done.IsCancellationRequested) return;
        _log($"a page fell behind and its socket was still open {StallMs} ms later. The socket is aborted");
        try { done.Cancel(); } catch (ObjectDisposedException) { }
        try { ws.Abort(); } catch (Exception) { }
    }

    static Task Send(WebSocket ws, string text, CancellationToken ct) =>
        ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, ct);

    static Saved LoadSaved(string path)
    {
        Saved s;
        try { s = JsonSerializer.Deserialize<Saved>(File.ReadAllText(path)) ?? new Saved(); }
        catch (Exception) { s = new Saved(); }
        if (string.IsNullOrEmpty(s.Code) || s.Code.Length != 6 || !s.Code.All(char.IsAsciiDigit))
        {
            s.Code = RandomNumberGenerator.GetInt32(0, 1000000).ToString("D6", CultureInfo.InvariantCulture);
            Save(path, s);
        }
        return s;
    }

    static void Save(string path, Saved s)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(s));
        // The code is the page's key, so only its owner reads the file.
        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        File.Move(tmp, path, overwrite: true);
    }
}
