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
        /// <summary>The address the server takes requests on: every address
        /// by default, or one, such as 127.0.0.1.</summary>
        public string Bind = "*";
        /// <summary>Runs the pad page's view models and carries them to the
        /// page over /ws (BoxModel.Host).</summary>
        public bool Model;
        /// <summary>Runs PadForge's pass for the slot on the reader's thread
        /// and sends its frames to the identity (BoxModel.BoxEngine), on by
        /// default. Off, the identity maps each reading with the route, as
        /// before the engine.</summary>
        public bool Engine = true;
        /// <summary>Reads no controller and presents no identity: a stand-in
        /// reading takes the reader's place (PadReader.StandIn), for tests of
        /// the page path on any machine.</summary>
        public bool StandIn;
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
    /// <summary>The reader's hold on the slot's engine, with the engine on
    /// and a real reader.</summary>
    readonly BoxModel.EnginePort? _port;
    /// <summary>The slot's view models, with --model or the engine. Pages
    /// connect to them only with --model.</summary>
    readonly BoxModel.Host? _model;
    readonly HttpListener _listener = new();
    readonly CancellationTokenSource _stop = new();
    readonly Queue<long> _failures = new();
    readonly Stopwatch _clock = Stopwatch.StartNew();
    /// <summary>The identity the page draws: the catalog entry chosen, the
    /// entry presented on the cable in its place (the same entry, or a
    /// Bluetooth model's USB model), the route the identity runs, the probe
    /// that reads which descriptor buttons the host sees held, and the facts
    /// about it the status carries.</summary>
    sealed record Showing(Catalog.Entry Entry, Catalog.Entry Cable, Route Route, Probe? Probe, JsonObject Facts);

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
                case "--bind": o.Bind = Next()!; break;
                case "--model": o.Model = true; break;
                case "--engine":
                    o.Engine = Next() switch
                    {
                        "on" => true,
                        "off" => false,
                        var v => throw new ArgumentException($"--engine takes on or off, not {v}"),
                    };
                    break;
                case "--stand-in": o.StandIn = true; break;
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
        // A stand-in reading presents nothing, so it runs no engine.
        if (o.Engine && !o.StandIn) _port = new BoxModel.EnginePort(Log);
        _reader = new PadReader(Supervisor.StateSock, o.Pad, o.Sdl, padLog, verbose: false, port: _port);
        _supervisor = new Supervisor(_reader, o.Logs, o.GadgetScript, o.Trace, Log);
        // The slot's settings go beside the box's own state file.
        if (o.Model || _port != null)
            _model = new BoxModel.Host(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(o.StateFile))!, "model-settings.xml"),
                ModelReading, Log, _port, Probe.DeliversEveryReport, _reader.SendFrame);
    }

    /// <summary>The reader's latest reading for the model, or null while the
    /// reader has no controller open.</summary>
    BoxModel.PadReading? ModelReading()
    {
        var st = _reader.Snapshot();
        if (st.Pad is not { } p) return null;
        var r = st.Reading;
        return new BoxModel.PadReading(p.Name, p.Vendor, p.Product, st.Sequence,
            r.LeftX, r.LeftY, r.RightX, r.RightY, r.LeftTrigger, r.RightTrigger, r.Buttons, r.Touchpads, p.Facts);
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
        // The code is the page's key, so only its owner reads the file.
        // Windows has no such mode, and the box runs there only for tests.
        if (!OperatingSystem.IsWindows())
            System.IO.File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        System.IO.File.Move(tmp, path, overwrite: true);
    }

    async Task<int> Serve()
    {
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; _stop.Cancel(); });
        using var intr = PosixSignalRegistration.Create(PosixSignal.SIGINT, c => { c.Cancel = true; _stop.Cancel(); });

        // A stand-in run touches nothing of the real box's: no leftovers
        // cleared, no controller read, no identity or gadget started.
        if (_o.StandIn) _reader.StartStandIn();
        else
        {
            await _supervisor.ClearLeftoversAsync();
            _reader.Start();
        }
        _model?.Start();
        _supervisor.Presented += id =>
        {
            // The engine's frames go out while the identity presents the
            // engine's own profile, and the slot's preset follows the
            // identity (BoxModel.Host.Presented).
            _port?.Presenting(id);
            _model?.Presented(id);
            // The choice is kept, not the USB model it went on the cable as.
            var showing = _showing;
            lock (_saved)
            {
                _saved.Profile = showing != null && showing.Cable.Id == id ? showing.Entry.Id : id;
                Save(_o.StateFile, _saved);
            }
        };

        _listener.Prefixes.Add($"http://{_o.Bind}:{_o.Port}/");
        _listener.Start();
        string host = _o.Bind is "*" or "+" ? Environment.MachineName + ".local" : _o.Bind;
        Log($"serving http://{host}:{_o.Port}/?code={_saved.Code}"
            + (_o.Model ? ", with the pad page's view models" : "") + (_o.StandIn ? ", on a stand-in reading" : ""));
        var accept = AcceptLoop();
        Task? watch = null, switches = null;
        if (!_o.StandIn)
        {
            watch = _supervisor.WatchAsync(_stop.Token);
            switches = SwitchLoop();
            string first = Catalog.Find(_saved.Profile)?.Id ?? DefaultProfile;
            Present(first);
        }

        try { await Task.Delay(Timeout.Infinite, _stop.Token); }
        catch (OperationCanceledException) { }
        Log("stopping");
        _listener.Stop();
        if (switches != null) try { await switches; } catch (Exception) { }
        if (watch != null) try { await watch; } catch (OperationCanceledException) { }
        if (!_o.StandIn) await _supervisor.StopAsync();
        _model?.Stop();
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
        // The identity process builds the same route from the same profile
        // (Identity.Run).
        var route = new Route(cable.Hm);
        var probe = Probe.Open(cable, Log);
        var showing = new Showing(entry, cable, route, probe, Facts(entry, form, route, probe != null));
        Showing? old;
        lock (_requests)
        {
            old = _showing;
            _showing = showing;
            // No engine frame goes out until the switch has presented
            // (Supervisor.Presented).
            _port?.Presenting(null);
            _requests.Writer.TryWrite(cable.Id);
        }
        old?.Probe?.Dispose();
    }

    /// <summary>What the page needs to draw an identity: the number of
    /// descriptor buttons the host reads, 0 where the host does not read the
    /// pad through its descriptor's buttons, whether it is an XInput pad,
    /// the axis each analog value goes to, the face buttons' targets and
    /// labels (south, east, west and north), the target Misc 1 lands on, the
    /// controls the identity can light, and how the route feeds it. Then
    /// PadForge's slot type for the identity (slotType), the picture its pad
    /// page shows for that slot (View), and the raw surface's layout where
    /// the slot has one (Schematic).</summary>
    static JsonObject Facts(Catalog.Entry entry, HIDMaestro.HMProfile form, Route route, bool readsButtons)
    {
        var routes = new JsonArray();
        foreach (var (slot, axis) in route.AxisRoutes())
            routes.Add(new JsonArray(slot, axis));
        var faceTargets = route.FaceTargets();
        return new JsonObject
        {
            ["buttons"] = readsButtons ? form.ButtonCount : 0,
            ["hat"] = form.HasHat,
            ["xinput"] = form.XInput != null,
            ["routes"] = routes,
            ["faceTargets"] = Strings(faceTargets),
            ["faces"] = Strings(Catalog.FaceLabels(faceTargets, Catalog.SonyFaces(form))),
            ["misc"] = route.Misc1Target(),
            ["controls"] = Strings(route.Targets()),
            ["category"] = route.Category.ToString().ToLowerInvariant(),
            ["path"] = route.Path.ToString().ToLowerInvariant(),
            ["packed"] = route.PackedWords,
            ["slotType"] = route.Category.ToString().ToLowerInvariant(),
            ["view"] = View(entry, route),
            ["schematic"] = Schematic(route),
        };
    }

    /// <summary>The picture PadForge's pad page shows for the identity's
    /// slot, in ApplyViewMode's order (PadPage.xaml.cs 869-939): the
    /// Keyboard + Mouse preview for a Keyboard + Mouse slot, the schematic
    /// for an Extended slot whose profile has no art of its own (IsExtended,
    /// lines 834-852, with HMaestroProfileCatalog.HasDedicatedArt), and the
    /// controller's model for every other slot. PadForge's MIDI and VR slots
    /// show their own previews. The box offers no MIDI or VR identity yet.
    /// The GameCube adapter, which PadForge withholds and the box drives by
    /// name, has no raw surface to draw, so it gets the model view, whose
    /// art it lacks.</summary>
    static string View(Catalog.Entry entry, Route route) => route.Category switch
    {
        Category.KeyboardMouse => "kbm",
        Category.Extended when route.HasRawSurface && !Catalog.AssetFolders(entry.Id).Dedicated => "schematic",
        _ => "model",
    };

    /// <summary>The raw surface's layout as PadForge's schematic draws it
    /// (ControllerSchematicView.RebuildLayout, lines 193-263): the slot's
    /// stick, trigger, hat and button counts as SeedExtendedConfigFromProfile
    /// seeds them (Route), and the raw axis of each stick's X and Y and each
    /// trigger (ExtendedSlotConfig.ComputeAxisLayout). Null for a slot with
    /// no raw surface.</summary>
    static JsonObject? Schematic(Route route)
    {
        if (!route.HasRawSurface) return null;
        Route.ComputeAxisLayout(route.Sticks, route.Triggers, out int[] x, out int[] y, out int[] trig);
        static JsonArray Ints(int[] v) => new(v.Select(i => (JsonNode?)i).ToArray());
        return new JsonObject
        {
            ["sticks"] = route.Sticks,
            ["triggers"] = route.Triggers,
            ["povs"] = route.Povs,
            ["buttons"] = route.ButtonCount,
            ["stickX"] = Ints(x),
            ["stickY"] = Ints(y),
            ["trigger"] = Ints(trig),
        };
    }

    static JsonArray Strings(IEnumerable<string?> items) => new(items.Select(s => (JsonNode?)s).ToArray());

    /// <summary>The views command: one line per identity the box offers,
    /// with the slot type, the view, the model view's art and the schematic
    /// the status message carries for it, built as Present builds
    /// them.</summary>
    public static int Views(string outFile)
    {
        using var w = new StreamWriter(outFile);
        w.WriteLine("id\tcable\tslotType\tview\tlayout\tmodel\tschematic");
        foreach (var entry in Catalog.All)
        {
            var cable = Catalog.Find(entry.Cable) ?? entry;
            var route = new Route(cable.Hm);
            var (layout, model) = Art(entry, route);
            var schematic = Schematic(route)?.ToJsonString() ?? "-";
            w.WriteLine($"{entry.Id}\t{cable.Id}\t{route.Category.ToString().ToLowerInvariant()}\t{View(entry, route)}\t{layout ?? "-"}\t{model ?? "-"}\t{schematic}");
        }
        return 0;
    }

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
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="icon" href="data:,"></head>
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
        {
            var cable = Catalog.Find(e.Cable) ?? e;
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
                // The slot type the status gives this identity once presented
                // (Facts), so the page can list one slot type's presets, as
                // PadForge's PadViewModel.AvailableProfiles does
                // (PadViewModel.cs 593-601).
                ["slotType"] = new Route(cable.Hm).Category.ToString().ToLowerInvariant(),
            });
        }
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
            var (layout2D, model3D) = Art(entry, showing.Route);
            identity = new JsonObject
            {
                ["id"] = entry.Id,
                ["name"] = entry.Name,
                ["vendor"] = entry.Vendor,
                ["kind"] = entry.Kind,
                // The IDs the host sees, which are the USB model's.
                ["vidpid"] = $"{cable.Vid:x4}:{cable.Pid:x4}",
                ["layout"] = layout2D,
                ["model"] = model3D,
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
        // The engine's polling rate, as PadForge's engine card shows it
        // (InputService.cs 4209): the reader's passes a second, while an
        // identity is on and a controller is open. Otherwise 0, as
        // PadForge's engine idles and gives no rate when no created and
        // enabled slot has a device online (InputService.cs 3856). A
        // stand-in run presents no identity and gives the stand-in's rate.
        bool on = (identity != null && s.IdentityState != "stopped") || _o.StandIn;
        double polling = on && pad.Pad != null ? Math.Round(pad.Frequency) : 0;
        return new JsonObject
        {
            ["type"] = "status",
            ["pad"] = padNode,
            ["identity"] = identity,
            ["engine"] = new JsonObject
            {
                ["pollingFrequency"] = polling,
            },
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
            // The process's garbage collections since it started, and the
            // time they paused its managed threads, the reader's among them,
            // so a dip in the polling rate can be set against them. Each
            // count includes the collections of the older generations, as
            // GC.CollectionCount gives them. A collection changes the status,
            // so a page gets the new values within one tick of its live loop.
            ["gc"] = new JsonObject
            {
                ["pauseMs"] = Math.Round(GC.GetTotalPauseDuration().TotalMilliseconds, 1),
                ["gen0"] = GC.CollectionCount(0),
                ["gen1"] = GC.CollectionCount(1),
                ["gen2"] = GC.CollectionCount(2),
            },
        }.ToJsonString();
    }

    /// <summary>The 2D layout and 3D model keys of the identity's model view:
    /// its own art, else the art PadForge falls back to for its slot type
    /// (HMaestroProfileCatalog.ResolveAssetFolders, lines 975-982), the
    /// DualShock 4 for a PlayStation slot and the Xbox 360 pad for an Xbox
    /// slot. An Extended slot without art of its own shows the schematic
    /// instead (View), so it gets no fallback. The model key is null where
    /// there is no mesh (Catalog.ModelKey).</summary>
    static (string? Layout, string? Model) Art(Catalog.Entry entry, Route route)
    {
        if (Catalog.AssetFolders(entry.Id).Dedicated) return (entry.Layout2D, entry.Model3D);
        return route.Category switch
        {
            Category.PlayStation => (Catalog.LayoutKey("DS4"), Catalog.ModelKey("DS4")),
            Category.Xbox => (Catalog.LayoutKey("XBOX360"), Catalog.ModelKey("XBOX360")),
            _ => (null, null),
        };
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

    /// <summary>The identity's encoder run on this process's memory
    /// (OfflineController) and fed each reading through the route, so the
    /// page shows the descriptor buttons the host reads as held: the
    /// one-bit buttons the presented form's report builder places
    /// (Encode.DescriptorBits), read from the frame HIDMaestro builds. A
    /// device with no HID interface, one whose protocol builds its reports,
    /// and a packed frame, which the host reads by the pad's own layout, get
    /// no probe. Every probe takes one lock: HIDMaestro keeps its section
    /// views in dictionaries shared by the process (SharedMemoryIO).</summary>
    internal sealed class Probe : IDisposable
    {
        static readonly object s_lock = new();
        readonly OfflineController _oc;
        readonly Route _route;
        readonly byte[] _frame;
        PadInput _last;
        bool _haveLast, _disposed;
        int[] _hid = Array.Empty<int>();
        BoxModel.IdentityFeed? _feed;
        byte[]? _lastEngineFrame;
        int[] _engineHid = Array.Empty<int>();

        Probe(OfflineController oc, Route route)
        {
            _oc = oc;
            _route = route;
            _frame = new byte[oc.Capacity];
        }

        public static Probe? Open(Catalog.Entry cable, Action<string> log)
        {
            lock (s_lock)
            {
                OfflineController? oc = null;
                try
                {
                    oc = new OfflineController(cable.Profile);
                    var route = new Route(oc.HmProfile);
                    var probe = new Probe(oc, route);
                    if (oc.Descriptors.HasHidInterface && route.Path != RoutePath.Packed && probe.Read(default) != null)
                        return probe;
                }
                catch (Exception e)
                {
                    var inner = e is System.Reflection.TargetInvocationException { InnerException: { } x } ? x : e;
                    log($"no button readout for {cable.Id}: {inner.GetType().Name}: {inner.Message}");
                }
                oc?.Dispose();
                return null;
            }
        }

        /// <summary>HMController.DeliversEveryReport for a controller of the
        /// profile's USB/IP form, read from an offline controller of it, as
        /// the parity table's null-controller run reads it for the virtual
        /// controller it builds with no SDK controller
        /// (ParityTable.cs 404-410). The
        /// box's engine builds its virtual controller the same way
        /// (BoxModel.BoxEngine.For). Under the probes' lock.</summary>
        public static bool DeliversEveryReport(string profileId)
        {
            var entry = Catalog.Find(profileId) ?? throw new ArgumentException($"no profile '{profileId}' in the catalog");
            lock (s_lock)
            {
                using var oc = new OfflineController(entry.Profile);
                return oc.Controller.DeliversEveryReport;
            }
        }

        /// <summary>The descriptor buttons held in the frame for a reading,
        /// counted from 1, or null when the frame is not one the host reads
        /// through the descriptor's buttons. Called under the lock.</summary>
        List<int>? Read(in PadInput p)
        {
            _route.Submit(_oc.Controller, p, frozen: true);
            return Decode();
        }

        /// <summary>The descriptor buttons held in the frame the controller
        /// holds now. Called under the lock.</summary>
        List<int>? Decode()
        {
            int n = _oc.ReadFrame(_frame, out bool extended);
            if (n <= 0) return null;
            var at = Encode.DescriptorBits(_oc.Builder, extended ? "extended" : "report", _frame.AsSpan(0, n));
            if (at == null) return null;
            var held = new List<int>();
            foreach (var (bit, button) in at)
                if (bit >> 3 < n && (_frame[bit >> 3] & (1 << (bit & 7))) != 0) held.Add(button + 1);
            held.Sort();
            return held;
        }

        /// <summary>The descriptor buttons the host reads held in a frame of
        /// the engine's (BoxModel.EngineWire), counted from 1: the frame
        /// handed to this controller as the identity hands each to its own
        /// (BoxModel.IdentityFeed, Identity.cs 273-288), then read as Read
        /// reads a route's frame. A profile whose frames go out on a lane of
        /// their own reads none, since the lane hands the frame over later.</summary>
        public int[] HidOfFrame(ReadOnlySpan<byte> datagram)
        {
            lock (s_lock)
            {
                if (_disposed || datagram.IsEmpty) return Array.Empty<int>();
                if (_lastEngineFrame != null && datagram.SequenceEqual(_lastEngineFrame)) return _engineHid;
                _lastEngineFrame = datagram.ToArray();
                try
                {
                    _feed ??= new BoxModel.IdentityFeed(_oc.Controller, _oc.HmProfile);
                    _engineHid = _feed.Lane == "none" && _feed.Take(datagram)
                        ? Decode()?.ToArray() ?? Array.Empty<int>()
                        : Array.Empty<int>();
                }
                catch (Exception)
                {
                    _engineHid = Array.Empty<int>();
                }
                return _engineHid;
            }
        }

        public int[] Hid(in PadInput p)
        {
            lock (s_lock)
            {
                if (_disposed) return Array.Empty<int>();
                if (_haveLast && Same(p, _last)) return _hid;
                _last = p;
                _haveLast = true;
                return _hid = Read(p)?.ToArray() ?? Array.Empty<int>();
            }
        }

        static bool Same(in PadInput a, in PadInput b) =>
            a.LeftX == b.LeftX && a.LeftY == b.LeftY && a.RightX == b.RightX && a.RightY == b.RightY
            && a.LeftTrigger == b.LeftTrigger && a.RightTrigger == b.RightTrigger && a.Buttons == b.Buttons
            && a.Touchpads == b.Touchpads;

        public void Dispose()
        {
            lock (s_lock)
            {
                if (_disposed) return;
                _disposed = true;
                _feed?.Dispose();
                _oc.Dispose();
            }
        }
    }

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
    internal static JsonObject InputPose(in PadReader.State st)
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
        // SDL's sticks run down positive.
        return Pose("input", lit, Stick(p.LeftX), -Stick(p.LeftY), Stick(p.RightX), -Stick(p.RightY),
            Pull(p.LeftTrigger), Pull(p.RightTrigger));
    }

    /// <summary>The controller the host sees, from whichever serves the slot,
    /// as the reader's frames come (Reader.cs 279-304). While PadForge's pass
    /// serves it (BoxModel.EnginePort.Served): the slot's combined output,
    /// as PadForge's Home stage takes its pose from the pad's output state
    /// (DashboardViewModel.PoseOf, DashboardViewModel.cs 2485-2495, from the
    /// members PadViewModel.UpdateFromEngineState fills, PadViewModel.cs
    /// 9133-9163), and the descriptor buttons the host reads in the engine's
    /// last frame (Probe.HidOfFrame). While the route serves it: the targets
    /// the route presses on the identity (Route.Lit), the sticks and triggers
    /// it carries (Route.Analog), and the descriptor buttons the host reads as
    /// held (Probe.Hid). The buttons are counted from 1 as a host's button list
    /// counts them. The engine serves only the slot's preset, which has no raw
    /// surface, so "raw" comes with the route's alone.</summary>
    JsonObject OutputPose(in PadReader.State st)
    {
        var p = st.Reading;
        var showing = _showing;
        JsonObject o;
        Span<byte> frame = stackalloc byte[BoxModel.EngineWire.MaxSize];
        if (showing != null && st.Pad != null && _port != null && _port.TryOutput(out var engine, frame, out int length))
        {
            o = EnginePose(engine, showing.Probe?.HidOfFrame(frame[..length]) ?? Array.Empty<int>());
        }
        else
        {
            var lit = new JsonArray();
            var hid = new JsonArray();
            double lx = 0, ly = 0, rx = 0, ry = 0, lt = 0, rt = 0;
            if (showing != null)
            {
                foreach (var t in showing.Route.Lit(p)) lit.Add(t);
                (lx, ly, rx, ry, lt, rt) = showing.Route.Analog(p);
                if (showing.Probe is { } probe)
                    foreach (int n in probe.Hid(p)) hid.Add(n);
            }
            o = Pose("output", lit, lx, ly, rx, ry, lt, rt);
            o["hid"] = hid;
            if (showing is { Route.HasRawSurface: true })
                o["raw"] = Raw(showing.Route, p);
        }
        o["motors"] = new JsonArray(Round(st.Large / 65535.0), Round(st.Small / 65535.0),
            Round(st.LeftTrigger / 65535.0), Round(st.RightTrigger / 65535.0));
        return o;
    }

    /// <summary>The output pose from the engine's output (BoxModel.
    /// EngineOutput), in the same members as the route's: the roles held,
    /// the sticks and triggers, and the descriptor buttons held.</summary>
    internal static JsonObject EnginePose(BoxModel.EngineOutput engine, int[] hid)
    {
        var lit = new JsonArray();
        foreach (var t in engine.Lit) lit.Add(t);
        var o = Pose("output", lit, engine.Lx, engine.Ly, engine.Rx, engine.Ry, engine.Lt, engine.Rt);
        var held = new JsonArray();
        foreach (int n in hid) held.Add(n);
        o["hid"] = held;
        return o;
    }

    /// <summary>The slot's raw surface for a reading, as PadForge's schematic
    /// reads RawHidOutputSnapshot (ControllerSchematicView.xaml.cs 837-913):
    /// the eight axes as signed 16-bit values, hat 0 in hundredths of a
    /// degree or -1 when centered, and the held buttons counted from
    /// 0.</summary>
    static JsonObject Raw(Route route, in PadInput p)
    {
        var raw = new RawSurface();
        route.Evaluate(p, raw);
        var axes = new JsonArray();
        foreach (short a in raw.Axes) axes.Add((int)a);
        var buttons = new JsonArray();
        for (int i = 0; i < route.ButtonCount; i++)
            if (raw.Button(i)) buttons.Add(i);
        var povs = new JsonArray();
        if (route.Povs > 0) povs.Add(raw.Pov);
        return new JsonObject
        {
            ["axes"] = axes,
            ["povs"] = povs,
            ["buttons"] = buttons,
        };
    }

    /// <summary>The pose as PadForge's picture page reads it (DisplayPose.
    /// ToMessage): sticks -1 to 1 with up positive, triggers 0 to 1.</summary>
    static JsonObject Pose(string type, JsonArray lit, double lx, double ly, double rx, double ry, double lt, double rt) => new()
    {
        ["type"] = type,
        ["lit"] = lit,
        ["lt"] = Round(lt),
        ["rt"] = Round(rt),
        ["lx"] = Round(lx),
        ["ly"] = Round(ly),
        ["rx"] = Round(rx),
        ["ry"] = Round(ry),
    };

    /// <summary>The longest message a page may send. The page's own are a
    /// set or an invoke of a few hundred characters.</summary>
    const int MaxPageMessage = 64 * 1024;

    /// <summary>How long a page whose queue was refused may hold the send in
    /// flight before its socket is aborted. PadForge gives a forwarded pad
    /// that stops answering the same 3 s (GamepadFreshness.DeadlineMs,
    /// WebControllerServer.cs 2320).</summary>
    const int StallMs = 3000;

    /// <summary>One page's socket: the input and output poses when they
    /// change, up to 60 times a second, the status when it changes and each
    /// second, and with --model the view models' messages.
    ///
    /// The receive loop puts each message back together from its frames, up
    /// to <see cref="MaxPageMessage"/>, and hands it whole to the model,
    /// which applies it on its own thread. A longer message is dropped whole
    /// and the loop reads on. The send loop is the socket's only sender,
    /// since a .NET WebSocket takes one send at a time: it sends the model's
    /// messages in the order the model queued them (Outbox), as soon as they
    /// come, and the poses and status every 16 ms. A page whose queue fills
    /// is cut off and reconnects. A page whose model connection failed gets
    /// what was queued before the failure, then a close with 1011.</summary>
    async Task Live(HttpListenerContext ctx)
    {
        var wsc = await ctx.AcceptWebSocketAsync(subProtocol: null);
        using var ws = wsc.WebSocket;
        using var done = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        var outbox = new Outbox();
        using var session = _o.Model ? _model?.Open(outbox.Post) : null;
        var closeStatus = WebSocketCloseStatus.NormalClosure;
        string? closeWhy = null;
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
                        Log($"a page sent a message of {length.ToString("N0", CultureInfo.InvariantCulture)} bytes, "
                            + $"over the {MaxPageMessage.ToString("N0", CultureInfo.InvariantCulture)} the box reads. It was dropped");
                    else if (r.MessageType == WebSocketMessageType.Text)
                        session?.Receive(Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length));
                    message.SetLength(0);
                    length = 0;
                    overflowed = false;
                }
            }
            catch (Exception) { }
            try { done.Cancel(); } catch (ObjectDisposedException) { }
        });
        _ = CutStalled(ws, outbox, done);
        string? lastIn = null, lastOut = null, lastStatus = null;
        long statusAt = 0, posesAt = long.MinValue / 2;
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
                        Log("a page fell behind the model's messages. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.PolicyViolation;
                        closeWhy = "fell behind";
                        break;
                    }
                    if (failed)
                    {
                        Log("a page's model connection failed. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.InternalServerError;
                        closeWhy = "model failed";
                        break;
                    }
                    long now = _clock.ElapsedMilliseconds;
                    if (now - posesAt >= 16)
                    {
                        posesAt = now;
                        var st = _reader.Snapshot();
                        string input = InputPose(in st).ToJsonString();
                        if (input != lastIn) { lastIn = input; await Send(ws, input, done.Token); }
                        string output = OutputPose(in st).ToJsonString();
                        if (output != lastOut) { lastOut = output; await Send(ws, output, done.Token); }
                        string status = StatusJson();
                        if (status != lastStatus || now - statusAt >= 1000)
                        {
                            lastStatus = status;
                            statusAt = now;
                            await Send(ws, status, done.Token);
                        }
                    }
                    int wait = (int)Math.Clamp(16 - (_clock.ElapsedMilliseconds - posesAt), 1, 16);
                    await outbox.WaitAsync(wait, done.Token);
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

    /// <summary>Aborts the socket of a page that stopped reading. When its
    /// queue is refused, the send loop closes the socket after the send in
    /// flight, but a page that reads nothing more holds that send open
    /// until TCP gives up, and on a page that is still there but frozen,
    /// TCP never does. The token is canceled, which ends both loops, and the
    /// socket is aborted, which cancels the send in flight and drops the
    /// connection, as PadForge drops a socket it refuses
    /// (WebControllerServer.cs 1466 and 1474). A page that takes the send
    /// and the close within
    /// <see cref="StallMs"/> is closed by the send loop, which cancels the
    /// token first. Runs beside the send loop and never awaits a send, as
    /// PadForge's deadline task runs beside its sends
    /// (WebControllerServer.cs 2365-2400).</summary>
    static async Task CutStalled(WebSocket ws, Outbox outbox, CancellationTokenSource done)
    {
        try
        {
            await outbox.Refused.WaitAsync(done.Token);
            await Task.Delay(StallMs, done.Token);
        }
        catch (OperationCanceledException) { return; }
        catch (ObjectDisposedException) { return; }
        if (done.IsCancellationRequested) return;
        Log($"a page fell behind and its socket was still open {StallMs} ms later. The socket is aborted");
        try { done.Cancel(); } catch (ObjectDisposedException) { }
        try { ws.Abort(); } catch (Exception) { }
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
