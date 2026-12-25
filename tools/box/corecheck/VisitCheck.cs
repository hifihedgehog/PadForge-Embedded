// CoreCheck --visits: what the box's HTTP listener does with visitors that mean
// harm (httplistener/HttpListener.Visits.cs). A server here answers on threads
// that wait, as PadForge's web controller does, or on none, as the box's page
// does. Whatever a visitor does, somebody else gets an answer at once, and the
// program lives. Linux takes every address that begins with 127 for its own, so
// each visitor has one of those. And what PadForge's web controller keeps of a
// program that opens pad after pad.
extern alias box;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Engine.Data;
using PadForge.Services;
using Context = box::System.Net.HttpListenerContext;
using Listener = box::System.Net.HttpListener;

static class VisitCheck
{
    const string Host = "Host: a\r\n", End = "\r\n";
    static readonly byte[] s_large = new byte[3_000_000];
    static int s_failed, s_last = 100;

    static string Address(int visitor) => "127.1." + visitor / 200 + "." + (visitor % 200 + 1);

    static void Is(string what, bool good, string more = "")
    {
        if (!good) s_failed++;
        Console.WriteLine((good ? "ok   " : "FAIL ") + what + (more.Length > 0 ? ": " + more : ""));
    }

    internal static int Run()
    {
        if (!OperatingSystem.IsLinux())
        {
            Console.WriteLine("it needs Linux");
            return 1;
        }
        new Random(5).NextBytes(s_large);
        // A Raspberry Pi has four.
        ThreadPool.GetMinThreads(out _, out int io);
        ThreadPool.SetMinThreads(4, io);
        using var web = new Server(atOnce: false);
        using var page = new Server(atOnce: true);
        foreach (var (name, server) in new[] { ("web controller", web), ("page", page) })
        {
            Order(name, server);
            Refused(name, server);
            Reset(name, server);
        }
        Rest(page);
        Bodies(web);
        Unread(web);
        Cookies(web);
        Room(web);
        Heads(web);
        Pads();
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>What a server does with an ordinary visitor.</summary>
    static void Order(string name, Server server)
    {
        byte[] body = s_large[..200_000];
        using (var v = new Visitor(server))
        {
            v.Send("POST /echo HTTP/1.1\r\n" + Host + "Content-Length: 200000\r\n" + End);
            v.Send(body[..100_000]);
            Thread.Sleep(100);
            v.Send(body[100_000..]);
            Is(name + ", a body with its length", v.Answer(out byte[] got) == 200 && got.AsSpan().SequenceEqual(body));
            v.Send("POST /echo HTTP/1.1\r\n" + Host + "Transfer-Encoding: chunked\r\n" + End + "5\r\nhello\r\n");
            Thread.Sleep(100);
            v.Send("7\r\n, world\r\n0\r\n\r\n");
            Is(name + ", a body in chunks, on the same connection", v.Answer(out got) == 200 && Encoding.ASCII.GetString(got) == "hello, world");
            v.Send("GET /large HTTP/1.1\r\n" + Host + End);
            Thread.Sleep(300);
            int one = v.Answer(out byte[] a);
            v.Send("GET /small HTTP/1.1\r\n" + Host + End);
            Is(name + ", a large answer read late, and the next request", (one, v.Answer(out byte[] b)) == (200, 200) && a.AsSpan().SequenceEqual(s_large) && b.Length == 5);
        }
        using (var v = new Visitor(server))
        {
            v.Send("POST /echo HTTP/1.1\r\n" + Host + "Content-Length: 5\r\nExpect: 100-continue\r\n" + End);
            Is(name + ", a visitor who asks first", v.Head().StartsWith("HTTP/1.1 100"));
            v.Send("hello");
            Is(name + ", and then sends", v.Answer(out byte[] got) == 200 && got.Length == 5);
        }
    }

    /// <summary>A request that the listener refuses by itself, whose body then
    /// comes a byte at a time.</summary>
    static void Refused(string name, Server server)
    {
        using (var v = new Visitor(server))
        {
            v.Send("POST /echo HTTP/1.1\r\n" + Host + End);
            Is(name + ", a post without a length is refused", v.Answer(out _) == 411);
        }
        using var bad = new Visitor(server);
        bad.Send("POST /small HTTP/1.1\r\n" + Host + "Content-Length: 1000000\r\nTransfer-Encoding: gzip\r\n" + End);
        bool ends = false;
        var drip = new Thread(() =>
        {
            for (int i = 0; i < 10 && !Volatile.Read(ref ends); i++)
            {
                try { bad.Send("x"); }
                catch (IOException) { return; }
                Thread.Sleep(500);
            }
        });
        drip.Start();
        Thread.Sleep(300);
        long ms = server.Ask();
        Is(name + ", others get in beside a refused body", ms < 1000, ms + " ms");
        Volatile.Write(ref ends, true);
        drip.Join();
    }

    /// <summary>Visitors that read nothing, are refused by the listener and
    /// reset the connection. Over a network, where little of an answer waits in
    /// the kernel, an error on the way out ended the program. On one computer
    /// more of it waits there, and this alone does not show that.</summary>
    static void Reset(string name, Server server)
    {
        long end = Environment.TickCount64 + 8000;
        int tries = 0;
        Parallel.For(0, 16, new ParallelOptions { MaxDegreeOfParallelism = 16 }, i =>
        {
            var random = new Random(i);
            while (Environment.TickCount64 < end)
            {
                try
                {
                    using var v = new Visitor(server, 2304);
                    for (int n = random.Next(8, 70); n > 0; n--)
                    {
                        v.Send("GET /" + (random.Next(2) == 0 ? "small" : "middle") + " HTTP/1.1\r\n" + Host + End);
                        // The listener reads one request at a time.
                        Thread.Sleep(random.Next(1, 5));
                    }
                    v.Send(random.Next(2) == 0 ? "GET / HTTP/1.1\r\n" + Host + "Transfer-Encoding: gzip\r\n" + End : "POST / HTTP/1.1\r\n" + Host + End);
                    Thread.Sleep(random.Next(200));
                    v.Reset();
                }
                catch (Exception e) when (e is IOException or SocketException) { }
                Interlocked.Increment(ref tries);
            }
        });
        long ms = server.Ask();
        Is(name + ", visitors that reset", ms < 1000, tries + " of them, then an answer in " + ms + " ms");
    }

    /// <summary>A body that nobody reads. The answer reaches the visitor, and
    /// the next request follows on the connection.</summary>
    static void Rest(Server server)
    {
        using var v = new Visitor(server);
        v.Send("POST /small HTTP/1.1\r\n" + Host + "Content-Length: 3000000\r\n" + End);
        Thread.Sleep(200);
        v.Send(s_large);
        v.Send("GET /small HTTP/1.1\r\n" + Host + End);
        Is("page, an answer before the body has come, and the next request", v.Answer(out _) == 200 && v.Answer(out _) == 200);
        using var w = new Visitor(server);
        w.Send("POST /drop HTTP/1.1\r\n" + Host + "Content-Length: 3000000\r\n" + End);
        Is("page, a reader that drops the body", w.Answer(out _) == 200);
        for (int i = 0; i < 30 && !w.IsClosed; i++) Thread.Sleep(100);
        Is("which ends the connection", w.IsClosed);
    }

    /// <summary>Bodies that stop in the middle.</summary>
    static void Bodies(Server server)
    {
        var bad = new List<Visitor>();
        for (int i = 0; i < 120; i++)
        {
            var v = new Visitor(server);
            v.Send(i % 2 == 0 ? "POST /echo HTTP/1.1\r\n" + Host + "Transfer-Encoding: chunked\r\n" + End + "5\r\n{"
                : "POST /echo HTTP/1.1\r\n" + Host + "Content-Length: 60000\r\n" + End + "{");
            bad.Add(v);
        }
        Thread.Sleep(300);
        long ms = server.Ask();
        Is("others get in beside 120 bodies that stop", ms < 1000, ms + " ms");
        Is("no reader waits for them", server.Idle() >= 0, server.Working + " wait");
        long begun = Environment.TickCount64;
        bad[0].Patience(20_000);
        int status = bad[0].Answer(out _);
        Is("a body that never ends is given up", status == 408, status + " after " + (Environment.TickCount64 - begun) + " ms");
        bad.ForEach(v => v.Dispose());
    }

    /// <summary>Large answers that nobody reads.</summary>
    static void Unread(Server server)
    {
        var bad = new List<Visitor>();
        for (int i = 0; i < 60; i++)
        {
            var v = new Visitor(server, 2304);
            v.Send("GET /large HTTP/1.1\r\n" + Host + End);
            bad.Add(v);
        }
        Thread.Sleep(300);
        long ms = server.Ask();
        // An answer takes some milliseconds, and up to two seconds on a computer that is busy.
        Is("others get in beside 60 answers that nobody reads", ms < 5000, ms + " ms");
        long idle = server.Idle();
        Is("no writer waits for them", idle >= 0, server.Working + " wait");
        Console.WriteLine("time until all 60 are handed over: " + idle + " ms after the first look");
        Is("such an answer is whole once it is read", bad[7].Answer(out byte[] got) == 200 && got.AsSpan().SequenceEqual(s_large));
        bad.ForEach(v => v.Dispose());
    }

    /// <summary>A web socket with a head full of cookies.</summary>
    static void Cookies(Server server)
    {
        long Socket(int cookies)
        {
            var head = new StringBuilder("GET /socket HTTP/1.1\r\n" + Host + "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n");
            for (int i = 0; i < cookies; i++) head.Append(i == 0 ? "Cookie: " : "; ").Append(i.ToString("x")).Append('=');
            var clock = Stopwatch.StartNew();
            using var v = new Visitor(server);
            v.Send(head + "\r\n" + End);
            return v.Head().StartsWith("HTTP/1.1 101") && v.Bytes(3).AsSpan().SequenceEqual(new byte[] { 0x82, 1, 7 }) ? clock.ElapsedMilliseconds : -1;
        }
        long first = Socket(1), ms = Socket(9000);
        Is("a web socket with 9,000 cookies", first >= 0 && ms >= 0 && ms < 200, ms + " ms");
    }

    /// <summary>One address with too many connections.</summary>
    static void Room(Server server)
    {
        string from = Address(0);
        var held = new List<Visitor>();
        int Stay()
        {
            Thread.Sleep(300);
            return held.Count(v => !v.IsClosed);
        }
        for (int i = 0; i < 100; i++) held.Add(new Visitor(server, 0, from));
        int stay = Stay();
        Is("one address keeps 64 of 100 connections", stay == 64, stay.ToString());
        long ms = server.Ask();
        Is("another gets in", ms < 1000, ms + " ms");
        held.ForEach(v => v.Dispose());
        held.Clear();
        Thread.Sleep(300);
        for (int i = 0; i < 100; i++) held.Add(new Visitor(server, 0, from));
        stay = Stay();
        Is("and has as many again once they are closed", stay == 64, stay.ToString());
        held.ForEach(v => v.Dispose());
        held.Clear();
        // A socket that a page closed counts no more either.
        for (int i = 0; i < 100; i++)
        {
            using var v = new Visitor(server, 0, from);
            v.Send("GET /socket HTTP/1.1\r\n" + Host + "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n" + End);
            v.Head();
        }
        Thread.Sleep(300);
        held.Add(new Visitor(server, 0, from));
        held[0].Send("GET /small HTTP/1.1\r\n" + Host + End);
        Is("and after 100 web sockets that broke off", held[0].Answer(out _) == 200);
        held[0].Dispose();
    }

    /// <summary>A head that never ends.</summary>
    static void Heads(Server server)
    {
        using var v = new Visitor(server);
        v.Send("GET /small HTTP/1.1\r\n" + Host);
        var clock = Stopwatch.StartNew();
        while (!v.IsClosed && clock.ElapsedMilliseconds < 30_000)
        {
            Thread.Sleep(500);
            try { v.Send("a"); }
            catch (IOException) { break; }
        }
        Is("a head that never ends is given up", clock.ElapsedMilliseconds is > 15_000 and < 25_000, clock.ElapsedMilliseconds + " ms");
    }

    /// <summary>A program that opens pad after pad at PadForge's web
    /// controller, whose main address asks for no code, each with an ID and a
    /// layout that it made up. PadForge keeps the last 64 that nobody uses
    /// (SettingsManager.DropUnusedNetworkRows). It looks at each change of the
    /// devices, and here at each pad.</summary>
    static void Pads()
    {
        SettingsManager.UserSettings = new SettingsCollection();
        SettingsManager.UserDevices = new DeviceCollection();
        var rows = SettingsManager.UserDevices.Items;
        UserDevice Gone(string path)
        {
            var row = new UserDevice { InstanceGuid = Guid.NewGuid(), DevicePath = path };
            rows.Add(row);
            return row;
        }
        UserDevice onCard = Gone("web://xbox360:a"), inProfile = Gone("web://xbox360:b"), inDefault = Gone("web://xbox360:c"),
            named = Gone("web://xbox360:d"), hidden = Gone("web://xbox360:e"), usb = Gone("/dev/hidraw0");
        SettingsManager.UserSettings.Items.Add(new UserSetting { InstanceGuid = onCard.InstanceGuid });
        SettingsManager.Profiles.Add(new ProfileData { Entries = [new ProfileEntry { InstanceGuid = inProfile.InstanceGuid }] });
        SettingsManager.PendingDefaultSnapshot = new ProfileData { Entries = [new ProfileEntry { InstanceGuid = inDefault.InstanceGuid }] };
        named.DisplayName = "Living Room";
        hidden.HiddenFromList = true;

        var engine = new InputManager();
        using var server = new WebControllerServer(_ => null, null) { Addresses = () => ("127.0.0.1", null) };
        server.DeviceConnected += engine.RegisterExternalDevice;
        server.DeviceConnected += _ => SettingsManager.DropUnusedNetworkRows();
        server.DeviceDisconnected += pad => engine.UnregisterExternalDevice(pad.InstanceGuid);
        int port = FreePort(), opened = 0, most = 0, numbers = 0;
        server.Start(port);
        Words(port);
        string id = new('x', 30_000);
        for (int tries = 0; opened < 200 && tries < 2000; tries++)
        {
            // Every other one has a layout that no page offers, and an ID that
            // is longer than a page's.
            using var v = new Visitor(port);
            v.Send("GET /ws?id=" + opened + (opened % 2 == 0 ? "&layout=custom:a" : id + "&layout=b") + opened + " HTTP/1.1\r\n" + Host
                + "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n" + End);
            // Sixteen are connected at most, and one that left counts until the
            // server sees it.
            if (v.Head().StartsWith("HTTP/1.1 101")) opened++;
            else Thread.Sleep(20);
            most = Math.Max(most, rows.Count);
            numbers = Math.Max(numbers, Numbers(server).Count);
        }
        // The last one is let in a moment before the server counts it.
        for (int i = 0; i < 50 && (i < 3 || server.ClientCount > 0); i++) Thread.Sleep(100);
        Is("200 pads that a program made up are let in", opened == 200, opened.ToString());
        Is("they leave a bounded number of rows", most is > SettingsManager.MostUnusedRows and <= SettingsManager.MostUnusedRows + 6 + 2 * 16, most + " at most");
        Is("and of names", numbers is > 32 and <= WebControllerServer.MostNumberedPads, numbers + " at most");
        SettingsManager.DropUnusedNetworkRows();
        Is("the last ones stay, and none has a long name", rows.Count == SettingsManager.MostUnusedRows + 6 && rows.All(r => r.DevicePath.Length < 100), rows.Count.ToString());
        Is("and each one in use, the Default profile's too", rows.Contains(onCard) && rows.Contains(inProfile) && rows.Contains(inDefault));
        Is("and one that the user named or hid, and a controller of another kind", rows.Contains(named) && rows.Contains(hidden) && rows.Contains(usb));
    }

    /// <summary>What a phone reads takes this device for no PC: PadForge's
    /// pages for it and the two refusals of its web server.</summary>
    static void Words(int port)
    {
        using var http = new HttpClient();
        string pc = "";
        foreach (var page in new[] { "index", "controller", "custom", "display", "gamepad", "menus", "touchpad" })
        {
            string text = http.GetStringAsync("http://127.0.0.1:" + port + "/" + page + ".html").Result;
            foreach (var (from, to) in new[] { ("<!--", "-->"), ("<script", "</script>"), ("<style", "</style>") })
                for (int at; (at = text.IndexOf(from)) >= 0;) text = text.Remove(at, text.IndexOf(to, at) + to.Length - at);
            if (page == "gamepad") Is("the page for a phone's own controller says who sees it", text.Contains("then shows here and PadForge sees it as a controller.<"));
            if (System.Text.RegularExpressions.Regex.IsMatch(text, @"\bPC\b")) pc += " " + page;
        }
        Is("no page for a phone speaks of a PC", pc == "", pc);
        using var refuses = new Listener();
        int own = FreePort();
        refuses.Prefixes.Add("http://127.0.0.1:" + own + "/");
        refuses.Start();
        foreach (var why in new[] { WebControllerAccess.Decision.DenyNotLocal, WebControllerAccess.Decision.DenyMissingCode })
        {
            var asked = http.GetAsync("http://127.0.0.1:" + own + "/");
            RefusePlain(null, refuses.GetContext(), why);
            string says = asked.Result.Content.ReadAsStringAsync().Result;
            Is("nor does the refusal " + why, (int)asked.Result.StatusCode == 403 && says.Contains("PadForge") && !says.Contains(" PC "));
        }
    }

    [UnsafeAccessor(UnsafeAccessorKind.StaticMethod, Name = "RefusePlain")]
    static extern void RefusePlain(WebControllerServer type, Context ctx, WebControllerAccess.Decision decision);

    /// <summary>The number of each pad's name that a server has met.</summary>
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_clientPadIds")]
    static extern ref ConcurrentDictionary<string, int> Numbers(WebControllerServer server);

    static int FreePort()
    {
        var free = new TcpListener(IPAddress.Loopback, 0);
        free.Start();
        int port = ((IPEndPoint)free.LocalEndpoint).Port;
        free.Stop();
        return port;
    }

    sealed class Server : IDisposable
    {
        readonly Listener _listener = new();
        int _working;
        internal readonly int Port;
        internal int Working => Volatile.Read(ref _working);

        /// <summary>How long it takes until nobody is served any more, in
        /// milliseconds, or -1 after five seconds. A Pi still copies 60 large
        /// answers after half a second. A thread that waits for a visitor who
        /// does nothing waits for good.</summary>
        internal long Idle()
        {
            var clock = Stopwatch.StartNew();
            while (Working != 0)
            {
                if (clock.ElapsedMilliseconds > 5000) return -1;
                Thread.Sleep(5);
            }
            return clock.ElapsedMilliseconds;
        }

        internal Server(bool atOnce)
        {
            Port = FreePort();
            _listener.Prefixes.Add("http://*:" + Port + "/");
            typeof(Listener).GetField("HandsOverAtOnce", BindingFlags.Instance | BindingFlags.NonPublic)?.SetValue(_listener, atOnce);
            _listener.Start();
            new Thread(() =>
            {
                while (true)
                {
                    Context visit;
                    try { visit = _listener.GetContext(); }
                    catch (Exception) { return; }
                    _ = atOnce ? Task.Run(() => Serve(visit)) : Task.Run(() => ServeAndWait(visit));
                }
            }) { IsBackground = true }.Start();
        }

        /// <summary>How long another visitor waits for a small answer, in
        /// milliseconds.</summary>
        internal long Ask()
        {
            var clock = Stopwatch.StartNew();
            using var v = new Visitor(this);
            v.Patience(15_000);
            v.Send("GET /small HTTP/1.1\r\n" + Host + End);
            return v.Answer(out _) == 200 ? clock.ElapsedMilliseconds : 99_999;
        }

        static byte[] Of(string path) => path == "/large" ? s_large : path == "/middle" ? s_large[..2900] : s_large[..5];

        void ServeAndWait(Context visit)
        {
            Interlocked.Increment(ref _working);
            try
            {
                string path = visit.Request.Url.AbsolutePath;
                if (path == "/socket")
                {
                    using var socket = visit.AcceptWebSocketAsync(null).GetAwaiter().GetResult().WebSocket;
                    socket.SendAsync(new byte[] { 7 }, System.Net.WebSockets.WebSocketMessageType.Binary, true, default).GetAwaiter().GetResult();
                    socket.ReceiveAsync(new byte[10], default).GetAwaiter().GetResult();
                    return;
                }
                byte[] answer;
                if (path == "/echo")
                {
                    var body = new MemoryStream();
                    visit.Request.InputStream.CopyTo(body);
                    answer = body.ToArray();
                }
                else answer = Of(path);
                visit.Response.ContentLength64 = answer.Length;
                visit.Response.OutputStream.Write(answer);
                visit.Response.Close();
            }
            catch (Exception)
            {
                try { visit.Response.Abort(); }
                catch (Exception) { }
            }
            finally { Interlocked.Decrement(ref _working); }
        }

        static async Task Serve(Context visit)
        {
            try
            {
                string path = visit.Request.Url.AbsolutePath;
                byte[] answer;
                if (path == "/echo")
                {
                    var body = new MemoryStream();
                    await visit.Request.InputStream.CopyToAsync(body);
                    answer = body.ToArray();
                }
                else answer = Of(path);
                if (path == "/drop") visit.Request.InputStream.Dispose();
                visit.Response.ContentLength64 = answer.Length;
                await visit.Response.OutputStream.WriteAsync(answer);
                visit.Response.Close();
            }
            catch (Exception)
            {
                try { visit.Response.Abort(); }
                catch (Exception) { }
            }
        }

        public void Dispose() => _listener.Close();
    }

    /// <summary>One connection of a visitor, from an address of its
    /// own.</summary>
    sealed class Visitor : IDisposable
    {
        readonly Socket _socket = new(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        readonly NetworkStream _stream;

        internal Visitor(Server server, int room = 0, string from = null) : this(server.Port, room, from) { }

        internal Visitor(int port, int room = 0, string from = null)
        {
            if (room > 0) _socket.ReceiveBufferSize = room;
            int next = Interlocked.Increment(ref s_last);
            _socket.Bind(new IPEndPoint(IPAddress.Parse(from ?? Address(next)), 0));
            _socket.Connect(new IPEndPoint(IPAddress.Loopback, port));
            _stream = new NetworkStream(_socket);
            Patience(10_000);
        }

        internal void Patience(int ms) => _socket.ReceiveTimeout = _socket.SendTimeout = ms;
        internal void Send(string text) => Send(Encoding.ASCII.GetBytes(text));
        internal void Send(byte[] bytes) => _stream.Write(bytes);
        internal void Reset() => _socket.LingerState = new LingerOption(true, 0);

        /// <summary>Whether the server closed it.</summary>
        internal bool IsClosed
        {
            get
            {
                try { return _socket.Poll(0, SelectMode.SelectRead) && _socket.Available == 0; }
                catch (SocketException) { return true; }
            }
        }

        internal byte[] Bytes(int count)
        {
            var bytes = new byte[count];
            int n = 0;
            try { while (n < count && _stream.Read(bytes, n, count - n) is > 0 and int more) n += more; }
            catch (IOException) { }
            return bytes[..n];
        }

        internal string Head()
        {
            var head = new StringBuilder();
            while (!head.ToString().EndsWith("\r\n\r\n") && Bytes(1) is [byte b]) head.Append((char)b);
            return head.ToString();
        }

        /// <summary>The status of the next answer, or 0 when none came.</summary>
        internal int Answer(out byte[] body)
        {
            string head = Head();
            body = [];
            if (!head.StartsWith("HTTP/1.1 ")) return 0;
            foreach (string line in head.Split("\r\n"))
                if (line.StartsWith("Content-Length: ", StringComparison.OrdinalIgnoreCase)) body = Bytes(int.Parse(line[16..]));
            if (head.Contains("chunked", StringComparison.OrdinalIgnoreCase))
            {
                var all = new List<byte>();
                while (true)
                {
                    var size = new StringBuilder();
                    while (!size.ToString().EndsWith("\r\n") && Bytes(1) is [byte b]) size.Append((char)b);
                    int n = size.Length > 2 ? Convert.ToInt32(size.ToString().Trim(), 16) : 0;
                    all.AddRange(Bytes(n));
                    Bytes(2);
                    if (n == 0) break;
                }
                body = [.. all];
            }
            return int.Parse(head.AsSpan(9, 3));
        }

        public void Dispose() => _socket.Dispose();
    }
}
