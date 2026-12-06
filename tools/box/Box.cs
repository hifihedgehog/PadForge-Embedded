using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using PadForge.Models2D;

namespace BoxBridge;

/// <summary>The box: the controller reader (PadReader), the identity and
/// the gadget bridge it presents (Supervisor), and a web page served on the
/// network, in one process. The page lists every identity, switches between
/// them and shows the controller plugged in beside the controller the host
/// sees, live, in PadForge's 2D drawings and in 3D.
///
/// The server is .NET's HttpListener, as PadForge's web controller is
/// (Services/WebControllerServer.cs), and serves PadForge's own layout
/// contract: GET /api/layout returns the JSON ServeLayoutApi returns
/// (lines 2522-2609), from PadForge's ControllerOverlayLayout.cs, and the art
/// is served under /img/ by the path that JSON names, so PadForge's
/// layout_view.js draws it unchanged.
///
/// Everything is behind an access code, as PadForge's plain address is: the
/// page is opened once with ?code=, which sets a cookie that every other
/// request carries. The chosen identity and the code are kept in the state
/// file and come back after a restart.</summary>
sealed class Box
{
    sealed class Options
    {
        public int Port = 8080;
        public string? Pad;
        public string Sdl = "";
        public string Web = "";
        public string Assets = "";
        public string StateFile = "";
        public string Logs = "";
        public string GadgetScript = "";
        public string? Trace;
    }

    sealed class Saved
    {
        public string? Profile { get; set; }
        public string? Code { get; set; }
    }

    const string DefaultProfile = "xbox-360-wired";
    const string Cookie = "bx";

    readonly Options _o;
    readonly Saved _saved;
    readonly PadReader _reader;
    readonly Supervisor _supervisor;
    readonly HttpListener _listener = new();
    readonly CancellationTokenSource _stop = new();
    readonly Queue<long> _failures = new();
    readonly Stopwatch _clock = Stopwatch.StartNew();
    /// <summary>The identity the page draws: the catalog entry chosen, the
    /// entry presented on the cable in its place (the same entry, or a
    /// Bluetooth model's USB model), the drawing's target and the descriptor
    /// button for each HMButton bit, and the facts about it the status
    /// carries.</summary>
    sealed record Showing(Catalog.Entry Entry, Catalog.Entry Cable, string?[] Targets, int[] Index, JsonObject Facts);

    readonly System.Threading.Channels.Channel<string> _requests =
        System.Threading.Channels.Channel.CreateUnbounded<string>();
    volatile Showing? _showing;
    string? _profilesJson;

    static void Log(string text) => Console.WriteLine($"{DateTime.Now:HH:mm:ss.fff} {text}");

    public static int Run(string[] args, string home)
    {
        var o = new Options
        {
            Sdl = Path.Combine(home, "build/sdl/libSDL3.so"),
            Web = Path.Combine(AppContext.BaseDirectory, "web"),
            Assets = Path.Combine(home, "assets"),
            StateFile = Path.Combine(home, ".local/state/padforge/box.json"),
            Logs = Path.Combine(home, "logs"),
            GadgetScript = Path.Combine(home, "src/usb-gadget/gadget-run.sh"),
        };
        for (int i = 1; i < args.Length; i++)
        {
            string? Next() => i + 1 < args.Length ? args[++i] : throw new ArgumentException(args[i] + " needs a value");
            switch (args[i])
            {
                case "--port": o.Port = int.Parse(Next()!, CultureInfo.InvariantCulture); break;
                case "--pad": o.Pad = Next(); break;
                case "--sdl": o.Sdl = Next()!; break;
                case "--web": o.Web = Next()!; break;
                case "--assets": o.Assets = Next()!; break;
                case "--state": o.StateFile = Next()!; break;
                case "--logs": o.Logs = Next()!; break;
                case "--gadget": o.GadgetScript = Next()!; break;
                case "--trace": o.Trace = Next(); break;
                default: throw new ArgumentException("unknown option " + args[i]);
            }
        }
        return new Box(o).Serve().GetAwaiter().GetResult();
    }

    Box(Options o)
    {
        _o = o;
        _saved = LoadSaved(o.StateFile);
        Directory.CreateDirectory(o.Logs);
        var padLog = new StreamWriter(Path.Combine(o.Logs, "pad.log"), append: false) { AutoFlush = true };
        _reader = new PadReader(Supervisor.StateSock, o.Pad, o.Sdl, padLog, verbose: false);
        _supervisor = new Supervisor(_reader, o.Logs, o.GadgetScript, o.Trace, Log);
    }

    static Saved LoadSaved(string path)
    {
        Saved s;
        try { s = JsonSerializer.Deserialize<Saved>(System.IO.File.ReadAllText(path)) ?? new Saved(); }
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
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string tmp = path + ".tmp";
        System.IO.File.WriteAllText(tmp, JsonSerializer.Serialize(s));
        System.IO.File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        System.IO.File.Move(tmp, path, overwrite: true);
    }

    async Task<int> Serve()
    {
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; _stop.Cancel(); });
        using var intr = PosixSignalRegistration.Create(PosixSignal.SIGINT, c => { c.Cancel = true; _stop.Cancel(); });

        await _supervisor.ClearLeftoversAsync();
        _reader.Start();
        _supervisor.Presented += id =>
        {
            // The choice is kept, not the USB model it went on the cable as.
            var showing = _showing;
            lock (_saved)
            {
                _saved.Profile = showing != null && showing.Cable.Id == id ? showing.Entry.Id : id;
                Save(_o.StateFile, _saved);
            }
        };

        _listener.Prefixes.Add($"http://*:{_o.Port}/");
        _listener.Start();
        Log($"serving http://{Environment.MachineName}.local:{_o.Port}/?code={_saved.Code}");
        var accept = AcceptLoop();
        var watch = _supervisor.WatchAsync(_stop.Token);
        var switches = SwitchLoop();

        string first = Catalog.Find(_saved.Profile)?.Id ?? DefaultProfile;
        Present(first);

        try { await Task.Delay(Timeout.Infinite, _stop.Token); }
        catch (OperationCanceledException) { }
        Log("stopping");
        _listener.Stop();
        try { await switches; } catch (Exception) { }
        try { await watch; } catch (OperationCanceledException) { }
        await _supervisor.StopAsync();
        _reader.Stop();
        try { await accept; } catch (Exception) { }
        return 0;
    }

    /// <summary>Asks for a catalog entry to be presented. A Bluetooth model
    /// with a USB model goes on the cable as the USB model
    /// (Catalog.CableModel), and the page draws and counts what the host
    /// reads from that one. The drawing follows the request at once, so the
    /// page shows what is coming while the switch runs.</summary>
    void Present(string id)
    {
        var entry = Catalog.Find(id) ?? throw new ArgumentException("no such profile");
        var cable = Catalog.Find(entry.Cable) ?? entry;
        var form = Catalog.EncodedForm(cable);
        var targets = Catalog.OutputTargets(form);
        var showing = new Showing(entry, cable, targets, Catalog.OutputIndex(form), Facts(cable, form, targets));
        lock (_requests)
        {
            _showing = showing;
            _requests.Writer.TryWrite(cable.Id);
        }
    }

    /// <summary>What the page needs to draw an identity with no art of its
    /// own: its descriptor's button count and hat, whether it is an XInput
    /// pad, the axis each analog value goes to (StateMapper, as the
    /// identity maps them), and the face buttons' targets and labels, south,
    /// east, west and north.</summary>
    static JsonObject Facts(Catalog.Entry e, HIDMaestro.HMProfile form, string?[] targets)
    {
        var routes = new JsonArray();
        foreach (var (slot, axis) in new StateMapper(e.Hm).Routes())
            routes.Add(new JsonArray(slot, AxisName(axis)));
        var labels = Catalog.FaceLabels(targets, Catalog.SonyFaces(form));
        return new JsonObject
        {
            ["buttons"] = form.ButtonCount,
            ["hat"] = form.HasHat,
            ["xinput"] = form.XInput != null,
            ["routes"] = routes,
            ["faceTargets"] = Strings(targets.Take(4)),
            ["faces"] = Strings(labels),
            ["misc"] = targets[15],
        };
    }

    static JsonArray Strings(IEnumerable<string?> items) => new(items.Select(s => (JsonNode?)s).ToArray());

    static string AxisName(HIDMaestro.HMAxis axis) =>
        Enum.IsDefined(axis) ? axis.ToString() : $"usage {(ushort)axis:x4}";

    /// <summary>Presents the requests one at a time. Requests that come
    /// while a switch runs collapse to the latest, so the last identity
    /// asked for is the one presented, and a run of clicks costs one switch
    /// more, not one each.</summary>
    async Task SwitchLoop()
    {
        var reader = _requests.Reader;
        try
        {
            while (await reader.WaitToReadAsync(_stop.Token))
            {
                string? id = null;
                while (reader.TryRead(out var next)) id = next;
                if (id == null) continue;
                try { await _supervisor.SwitchAsync(id); }
                catch (Exception e) { Log("switch failed: " + e); }
            }
        }
        catch (OperationCanceledException) { }
    }

    async Task AcceptLoop()
    {
        while (!_stop.IsCancellationRequested)
        {
            HttpListenerContext ctx;
            try { ctx = await _listener.GetContextAsync(); }
            catch (Exception) when (_stop.IsCancellationRequested) { break; }
            catch (HttpListenerException) { continue; }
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
            if (!Admitted(req, res, path))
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
                case "/api/profiles":
                    await Text(res, 200, "application/json", ProfilesJson());
                    return;
                case "/api/status":
                    await Text(res, 200, "application/json", StatusJson());
                    return;
                case "/api/logs":
                    await Text(res, 200, "application/json", LogsJson());
                    return;
                case "/api/layout":
                    await Layout(req, res);
                    return;
                case "/api/identity" when req.HttpMethod == "POST":
                    await SwitchRequest(req, res);
                    return;
                case "/":
                    await SendFile(res, Path.Combine(_o.Web, "index.html"));
                    return;
            }
            string? file = Map(path);
            if (file == null) await Text(res, 404, "text/plain", "Not found.");
            else await SendFile(res, file);
        }
        catch (Exception e)
        {
            Log($"request {req.Url?.AbsolutePath} failed: {e.Message}");
            try { res.StatusCode = 500; res.Close(); } catch (Exception) { }
        }
    }

    const string Unauthorized = """
        <!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>PadForge</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
        <body style="background:#0a0e15;color:#eef2f7;font-family:system-ui,sans-serif;padding:40px">
        <p>This page needs its access code. Open the address PadForge prints, which ends in ?code=.</p></body></html>
        """;

    bool Admitted(HttpListenerRequest req, HttpListenerResponse res, string path)
    {
        string code = _saved.Code!;
        string? given = req.QueryString["code"];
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
    string? Map(string path)
    {
        string root, rel;
        if (path.StartsWith("/img/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "img"); rel = path[5..]; }
        else if (path.StartsWith("/models/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "models"); rel = path[8..]; }
        else { root = _o.Web; rel = path.TrimStart('/'); }
        if (rel.Length == 0 || rel.Contains('\\') || rel.Contains("..", StringComparison.Ordinal)) return null;
        string full = Path.GetFullPath(Path.Combine(root, Uri.UnescapeDataString(rel)));
        string top = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
        if (!full.StartsWith(top, StringComparison.Ordinal) || !System.IO.File.Exists(full)) return null;
        return ContentType(full) == null ? null : full;
    }

    static string? ContentType(string file) => Path.GetExtension(file).ToLowerInvariant() switch
    {
        ".html" => "text/html; charset=utf-8",
        ".js" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".png" => "image/png",
        ".jpg" => "image/jpeg",
        ".svg" => "image/svg+xml",
        ".bin" => "application/octet-stream",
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
        string? type = ContentType(path);
        if (type == null || !System.IO.File.Exists(path))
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
        await using var fs = System.IO.File.OpenRead(path);
        res.ContentLength64 = fs.Length;
        await fs.CopyToAsync(res.OutputStream);
        res.Close();
    }

    async Task SwitchRequest(HttpListenerRequest req, HttpListenerResponse res)
    {
        string? id = null;
        try
        {
            using var sr = new StreamReader(req.InputStream, Encoding.UTF8);
            string body = await sr.ReadToEndAsync();
            if (body.Length < 512) id = JsonNode.Parse(body)?["id"]?.GetValue<string>();
        }
        catch (Exception) { }
        var entry = Catalog.Find(id);
        if (entry == null)
        {
            await Text(res, 400, "application/json", "{\"error\":\"no such profile\"}");
            return;
        }
        Log(entry.Cable == null ? $"switch to {entry.Id} requested" : $"switch to {entry.Id} requested, as {entry.Cable} on the cable");
        Present(entry.Id);
        await Text(res, 202, "application/json", "{\"ok\":true}");
    }

    // The page's data

    string ProfilesJson()
    {
        if (_profilesJson != null) return _profilesJson;
        var arr = new JsonArray();
        foreach (var e in Catalog.All)
            arr.Add(new JsonObject
            {
                ["id"] = e.Id,
                ["name"] = e.Name,
                ["vendor"] = e.Vendor,
                ["kind"] = e.Kind,
                ["vidpid"] = $"{e.Vid:x4}:{e.Pid:x4}",
                ["layout"] = e.Layout2D,
                ["model"] = e.Model3D,
                ["connection"] = e.Connection,
                ["cable"] = e.Cable,
            });
        return _profilesJson = arr.ToJsonString();
    }

    string StatusJson()
    {
        var s = _supervisor.Read();
        var pad = _reader.Snapshot();
        var showing = _showing;
        JsonNode? padNode = null;
        if (pad.Pad is { } p)
        {
            var (layout, model, nintendo) = Catalog.InputArt(p.Type, p.Vendor, p.Product);
            string?[] targets = nintendo
                ? new[] { "ButtonB", "ButtonA", "ButtonY", "ButtonX" }
                : new[] { "ButtonA", "ButtonB", "ButtonX", "ButtonY" };
            padNode = new JsonObject
            {
                ["name"] = p.Name,
                ["vidpid"] = $"{p.Vendor:x4}:{p.Product:x4}",
                ["layout"] = layout,
                ["model"] = model,
                ["faceTargets"] = Strings(targets),
                ["faces"] = Strings(Catalog.FaceLabels(targets, p.Type is 4 or 5 or 6)),
                ["misc"] = p.Type == 6 ? "ButtonMute" : "ButtonShare",
            };
        }
        JsonObject? identity = null;
        if (showing is { Entry: var entry, Cable: var cable })
        {
            identity = new JsonObject
            {
                ["id"] = entry.Id,
                ["name"] = entry.Name,
                ["vendor"] = entry.Vendor,
                ["kind"] = entry.Kind,
                // The IDs the host sees, which are the USB model's.
                ["vidpid"] = $"{cable.Vid:x4}:{cable.Pid:x4}",
                ["layout"] = entry.Layout2D,
                ["model"] = entry.Model3D,
                ["connection"] = entry.Connection,
                ["cable"] = ReferenceEquals(cable, entry) ? null : new JsonObject
                {
                    ["id"] = cable.Id,
                    ["name"] = cable.Name,
                },
                ["state"] = s.IdentityState,
                ["device"] = s.Device,
            };
            foreach (var kv in showing.Facts) identity[kv.Key] = kv.Value?.DeepClone();
        }
        return new JsonObject
        {
            ["type"] = "status",
            ["pad"] = padNode,
            ["identity"] = identity,
            ["host"] = new JsonObject
            {
                ["state"] = s.HostState,
                ["speed"] = s.HostSpeed,
                ["rate"] = s.Rate,
                // Whole seconds, so the status changes once a second at
                // most when nothing else does.
                ["since"] = Math.Floor(s.Since),
                ["event"] = s.LastEvent,
            },
        }.ToJsonString();
    }

    string LogsJson()
    {
        var s = _supervisor.Read();
        return new JsonObject
        {
            ["identity"] = new JsonArray(s.IdentityTail.Select(l => (JsonNode?)l).ToArray()),
            ["gadget"] = new JsonArray(s.GadgetTail.Select(l => (JsonNode?)l).ToArray()),
        }.ToJsonString();
    }

    // Live state

    static double Round(double v) => Math.Round(v, 3);
    static double Stick(short v) => Math.Clamp(v / 32767.0, -1.0, 1.0);
    static double Pull(short v) => Math.Clamp(v / 32767.0, 0.0, 1.0);

    static readonly (int Bit, string Target)[] s_common =
    {
        (SdlButton.Back, "ButtonBack"), (SdlButton.Guide, "ButtonGuide"), (SdlButton.Start, "ButtonStart"),
        (SdlButton.LeftStick, "LeftThumbButton"), (SdlButton.RightStick, "RightThumbButton"),
        (SdlButton.LeftShoulder, "LeftShoulder"), (SdlButton.RightShoulder, "RightShoulder"),
        (SdlButton.DpadUp, "DPadUp"), (SdlButton.DpadDown, "DPadDown"), (SdlButton.DpadLeft, "DPadLeft"),
        (SdlButton.DpadRight, "DPadRight"), (SdlButton.RightPaddle1, "RightPaddle"), (SdlButton.LeftPaddle1, "LeftPaddle"),
        (SdlButton.RightPaddle2, "RightFunction"), (SdlButton.LeftPaddle2, "LeftFunction"), (SdlButton.Touchpad, "TouchpadClick"),
    };

    /// <summary>The controller plugged in, as its own drawing names its
    /// controls. SDL reports face buttons by position, and a Nintendo
    /// drawing names them by label, so there south is B.</summary>
    static JsonObject InputPose(in PadReader.State st)
    {
        var p = st.Reading;
        var lit = new JsonArray();
        bool On(int b) => (p.Buttons & (1u << b)) != 0;
        bool nintendo = st.Pad is { } pad && Catalog.InputArt(pad.Type, pad.Vendor, pad.Product).Nintendo;
        if (On(SdlButton.South)) lit.Add(nintendo ? "ButtonB" : "ButtonA");
        if (On(SdlButton.East)) lit.Add(nintendo ? "ButtonA" : "ButtonB");
        if (On(SdlButton.West)) lit.Add(nintendo ? "ButtonY" : "ButtonX");
        if (On(SdlButton.North)) lit.Add(nintendo ? "ButtonX" : "ButtonY");
        foreach (var (bit, target) in s_common)
            if (On(bit)) lit.Add(target);
        if (On(SdlButton.Misc1)) lit.Add(st.Pad?.Type == 6 ? "ButtonMute" : "ButtonShare");
        return Pose("input", lit, p);
    }

    /// <summary>The controller the host sees: the HMButton state the
    /// identity encodes (StateMapper), lit by the targets the profile gives
    /// each bit (Catalog.OutputTargets), the D-pad from the hat, and the
    /// descriptor buttons the bits land on, counted from 1 as a host's
    /// button list counts them.</summary>
    JsonObject OutputPose(in PadReader.State st)
    {
        var p = st.Reading;
        var lit = new JsonArray();
        var hid = new JsonArray();
        uint buttons = (uint)StateMapper.Buttons(in p);
        var showing = _showing;
        for (int bit = 0; bit < 32 && showing != null; bit++)
        {
            if ((buttons & (1u << bit)) == 0) continue;
            if (showing.Targets[bit] is { } t) lit.Add(t);
            if (showing.Index[bit] >= 0) hid.Add(showing.Index[bit] + 1);
        }
        foreach (var (bit, target) in new[] { (SdlButton.DpadUp, "DPadUp"), (SdlButton.DpadDown, "DPadDown"),
                     (SdlButton.DpadLeft, "DPadLeft"), (SdlButton.DpadRight, "DPadRight") })
            if ((p.Buttons & (1u << bit)) != 0) lit.Add(target);
        var o = Pose("output", lit, p);
        o["hid"] = hid;
        o["motors"] = new JsonArray(Round(st.Large / 65535.0), Round(st.Small / 65535.0),
            Round(st.LeftTrigger / 65535.0), Round(st.RightTrigger / 65535.0));
        return o;
    }

    /// <summary>The pose as PadForge's picture page reads it (DisplayPose.
    /// ToMessage): sticks -1 to 1 with up positive, triggers 0 to 1. SDL's
    /// sticks run down positive.</summary>
    static JsonObject Pose(string type, JsonArray lit, in PadInput p) => new()
    {
        ["type"] = type,
        ["lit"] = lit,
        ["lt"] = Round(Pull(p.LeftTrigger)),
        ["rt"] = Round(Pull(p.RightTrigger)),
        ["lx"] = Round(Stick(p.LeftX)),
        ["ly"] = Round(-Stick(p.LeftY)),
        ["rx"] = Round(Stick(p.RightX)),
        ["ry"] = Round(-Stick(p.RightY)),
    };

    /// <summary>One page's socket: the input and output poses when they
    /// change, up to 60 times a second, and the status when it changes and
    /// each second. The page sends nothing, and the receive only notices the
    /// close.</summary>
    async Task Live(HttpListenerContext ctx)
    {
        var wsc = await ctx.AcceptWebSocketAsync(subProtocol: null);
        using var ws = wsc.WebSocket;
        using var done = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        _ = Task.Run(async () =>
        {
            var buffer = new byte[256];
            try
            {
                while (ws.State == WebSocketState.Open)
                {
                    var r = await ws.ReceiveAsync(buffer, done.Token);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                }
            }
            catch (Exception) { }
            try { done.Cancel(); } catch (ObjectDisposedException) { }
        });
        string? lastIn = null, lastOut = null, lastStatus = null;
        long statusAt = 0;
        try
        {
            while (!done.IsCancellationRequested && ws.State == WebSocketState.Open)
            {
                var st = _reader.Snapshot();
                string input = InputPose(in st).ToJsonString();
                if (input != lastIn) { lastIn = input; await Send(ws, input, done.Token); }
                string output = OutputPose(in st).ToJsonString();
                if (output != lastOut) { lastOut = output; await Send(ws, output, done.Token); }
                long now = _clock.ElapsedMilliseconds;
                string status = StatusJson();
                if (status != lastStatus || now - statusAt >= 1000)
                {
                    lastStatus = status;
                    statusAt = now;
                    await Send(ws, status, done.Token);
                }
                await Task.Delay(16, done.Token);
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
        if (ws.State == WebSocketState.Open)
        {
            using var close = new CancellationTokenSource(1000);
            try { await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, null, close.Token); } catch (Exception) { }
        }
    }

    static Task Send(WebSocket ws, string text, CancellationToken ct) =>
        ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, ct);

    // PadForge's layout contract

    sealed record LayoutDef(string Key, string Folder, int BaseWidth, int BaseHeight, string BasePath,
        double StickMaxTravel, OverlayElement[] Overlays, string[] Finishes, bool BaseDrawsTriggers = false);

    /// <summary>PadForge's LayoutDefs (WebControllerServer.cs 2197-2248),
    /// with the DualShock 3 drawing its pad page has.</summary>
    static readonly LayoutDef[] s_layouts =
    {
        new("xbox360", "XBOX360", Xbox360Layout.BaseWidth, Xbox360Layout.BaseHeight, Xbox360Layout.BasePath,
            Xbox360Layout.StickMaxTravel, Xbox360Layout.Overlays, new[] { "WLG" }),
        new("ds3", "DS3", DualShock3Layout.BaseWidth, DualShock3Layout.BaseHeight, DualShock3Layout.BasePath,
            DualShock3Layout.StickMaxTravel, DualShock3Layout.Overlays, Array.Empty<string>()),
        new("ds4", "DS4", DS4Layout.BaseWidth, DS4Layout.BaseHeight, DS4Layout.BasePath,
            DS4Layout.StickMaxTravel, DS4Layout.Overlays, new[] { "GlacierWhite", "Gold", "MagmaRed", "MidnightBlue" }),
        new("dualsense", "DualSense", DualSenseLayout.BaseWidth, DualSenseLayout.BaseHeight, DualSenseLayout.BasePath,
            DualSenseLayout.StickMaxTravel, DualSenseLayout.Overlays,
            new[] { "CosmicRed", "GalacticPurple", "Midnight", "NovaPink", "StarlightBlue", "WLG" }),
        new("xboxone", "XBOXONE", XboxOneSLayout.BaseWidth, XboxOneSLayout.BaseHeight, XboxOneSLayout.BasePath,
            XboxOneSLayout.StickMaxTravel, XboxOneSLayout.Overlays, Array.Empty<string>()),
        new("xboxseries", "XBOXSERIES", XboxSeriesXLayout.BaseWidth, XboxSeriesXLayout.BaseHeight, XboxSeriesXLayout.BasePath,
            XboxSeriesXLayout.StickMaxTravel, XboxSeriesXLayout.Overlays,
            new[] { "Carbon", "DeepPink", "ElectricVolt", "PulseRed", "ShockBlue", "WLG" }),
        new("switchpro", "SWITCHPRO", SwitchProLayout.BaseWidth, SwitchProLayout.BaseHeight, SwitchProLayout.BasePath,
            SwitchProLayout.StickMaxTravel, SwitchProLayout.Overlays, Array.Empty<string>()),
        new("switch2pro", "SWITCH2PRO", Switch2ProLayout.BaseWidth, Switch2ProLayout.BaseHeight, Switch2ProLayout.BasePath,
            Switch2ProLayout.StickMaxTravel, Switch2ProLayout.Overlays, Array.Empty<string>()),
        new("dualsenseedge", "DUALSENSEEDGE", DualSenseEdgeLayout.BaseWidth, DualSenseEdgeLayout.BaseHeight, DualSenseEdgeLayout.BasePath,
            DualSenseEdgeLayout.StickMaxTravel, DualSenseEdgeLayout.Overlays, Array.Empty<string>()),
        new("steamdeck", "STEAMDECK", SteamDeckLayout.BaseWidth, SteamDeckLayout.BaseHeight, SteamDeckLayout.BasePath,
            SteamDeckLayout.StickMaxTravel, SteamDeckLayout.Overlays, Array.Empty<string>(), true),
        new("steamcontroller", "STEAMCONTROLLER", SteamControllerLayout.BaseWidth, SteamControllerLayout.BaseHeight, SteamControllerLayout.BasePath,
            SteamControllerLayout.StickMaxTravel, SteamControllerLayout.Overlays, Array.Empty<string>(), true),
        new("steamcontroller2", "STEAMCONTROLLER2", SteamController2Layout.BaseWidth, SteamController2Layout.BaseHeight, SteamController2Layout.BasePath,
            SteamController2Layout.StickMaxTravel, SteamController2Layout.Overlays, Array.Empty<string>(), true),
    };

    static string Num(double v) => v.ToString("R", CultureInfo.InvariantCulture);

    static string WithFinish(string path, string finish)
    {
        int dot = path.LastIndexOf('.');
        return dot < 0 ? path : path[..dot] + "_" + finish + path[dot..];
    }

    /// <summary>ServeLayoutApi (WebControllerServer.cs 2522-2609): the
    /// layout for ?type=, with ?finish='s art where that file exists.</summary>
    async Task Layout(HttpListenerRequest req, HttpListenerResponse res)
    {
        string type = (req.QueryString["type"] ?? "xbox360").Trim().ToLowerInvariant();
        var def = s_layouts.FirstOrDefault(d => d.Key == type) ?? s_layouts[0];
        string? finish = req.QueryString["finish"];
        int fi = string.IsNullOrEmpty(finish) ? -1 : Array.FindIndex(def.Finishes, f => f.Equals(finish, StringComparison.OrdinalIgnoreCase));
        bool Has(string p) => System.IO.File.Exists(Path.Combine(_o.Assets, "img", p));
        string basePath = def.BasePath;
        if (fi >= 0 && Has(WithFinish(def.BasePath, def.Finishes[fi]))) basePath = WithFinish(def.BasePath, def.Finishes[fi]);

        var sb = new StringBuilder(4096);
        sb.Append("{\"baseWidth\":").Append(def.BaseWidth)
          .Append(",\"baseHeight\":").Append(def.BaseHeight)
          .Append(",\"basePath\":\"").Append(basePath).Append('"')
          .Append(",\"stickMaxTravel\":").Append(Num(def.StickMaxTravel))
          .Append(",\"baseDrawsTriggers\":").Append(def.BaseDrawsTriggers ? "true" : "false")
          .Append(",\"overlays\":[");
        for (int i = 0; i < def.Overlays.Length; i++)
        {
            var ov = def.Overlays[i];
            if (i > 0) sb.Append(',');
            string kind = ov.ElementType switch
            {
                OverlayElementType.Trigger => "trigger",
                OverlayElementType.TriggerBase => "triggerBase",
                OverlayElementType.StickRing => "stickRing",
                OverlayElementType.StickClick => "stickClick",
                OverlayElementType.Touchpad => "touchpad",
                OverlayElementType.Decal => "decal",
                _ => "button",
            };
            string ovPath = $"2DModels/{def.Folder}/{ov.ImageFile}";
            if (fi >= 0 && Has(WithFinish(ovPath, def.Finishes[fi]))) ovPath = WithFinish(ovPath, def.Finishes[fi]);
            sb.Append("{\"image\":\"").Append(ovPath).Append('"')
              .Append(",\"target\":\"").Append(ov.TargetName).Append('"')
              .Append(",\"type\":\"").Append(kind).Append('"')
              .Append(",\"x\":").Append(Num(ov.X))
              .Append(",\"y\":").Append(Num(ov.Y))
              .Append(",\"w\":").Append(Num(ov.Width))
              .Append(",\"h\":").Append(Num(ov.Height))
              .Append('}');
        }
        sb.Append("],\"finishes\":[");
        for (int i = 0; i < def.Finishes.Length; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append('"').Append(def.Finishes[i]).Append('"');
        }
        sb.Append("]}");
        await Text(res, 200, "application/json", sb.ToString());
    }
}
