using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace BoxBridge;

/// <summary>Runs the two processes that present the identity: the identity
/// (BoxBridge identity, HIDMaestro's USB/IP device for one profile) and
/// the gadget bridge (usbip-gadget under gadget-run.sh, as root, which plays
/// the device on the board's USB port). A switch stops both, starts the
/// identity for the new profile, waits for its sockets and starts the gadget
/// bridge on them, as switch.sh did. Every argument goes to the process as
/// its own argument, never through a shell line, and the profile ID is
/// checked against the catalog before it gets here.
///
/// The processes' output is kept in ~/logs/identity.log and
/// ~/logs/gadget.log and read for the state the page shows: the identity's
/// first line names the device, and the gadget bridge's event lines say what
/// the host did. The motors stop whenever the identity or the host goes away
/// (a switch, an exit, a reset, a disconnect or a suspend), since nothing
/// else would stop them. A process that exits on its own is started again,
/// five times a minute at most.</summary>
sealed class Supervisor
{
    public const string UsbipSock = "/tmp/padforge-usbip.sock", StateSock = "/tmp/padforge-state.sock";
    const string IdentityPidFile = "/tmp/padforge-identity.pid";

    public sealed record Snapshot(string? Profile, string IdentityState, string? Device, string HostState,
        string? HostSpeed, int Rate, string? LastEvent, double Since, IReadOnlyList<string> IdentityTail,
        IReadOnlyList<string> GadgetTail, long Version);

    readonly string _dotnet, _dll, _gadgetScript, _logDir;
    readonly string? _trace;
    readonly PadReader _reader;
    readonly Action<string> _log;
    readonly SemaphoreSlim _gate = new(1, 1);
    readonly object _lock = new();
    readonly Stopwatch _clock = Stopwatch.StartNew();
    readonly Queue<long> _restarts = new();

    Process? _identity, _gadget;
    LogFile? _identityLog, _gadgetLog;
    volatile bool _switching;
    string? _profile, _device, _hostSpeed, _lastEvent;
    string _identityState = "stopped", _hostState = "off";
    long _since;
    int _rate;
    long _rateAt = -1;
    long _version;
    readonly LinkedList<string> _identityTail = new(), _gadgetTail = new();

    public Supervisor(PadReader reader, string logDir, string gadgetScript, string? trace, Action<string> log)
    {
        _reader = reader;
        _logDir = logDir;
        _gadgetScript = gadgetScript;
        _trace = trace;
        _log = log;
        _dotnet = Environment.ProcessPath ?? "dotnet";
        _dll = typeof(Supervisor).Assembly.Location;
        Directory.CreateDirectory(logDir);
    }

    /// <summary>Raised after the state changes, on whatever thread changed it.</summary>
    public event Action? Changed;

    /// <summary>Raised with the profile a switch has finished presenting.</summary>
    public event Action<string>? Presented;

    double Now => _clock.ElapsedMilliseconds / 1000.0;

    void Set(Action change)
    {
        lock (_lock)
        {
            change();
            _version++;
        }
        Changed?.Invoke();
    }

    public Snapshot Read()
    {
        lock (_lock)
        {
            // A rate line comes each second while the host reads, so one
            // older than three seconds means it stopped.
            int rate = _rateAt >= 0 && _clock.ElapsedMilliseconds - _rateAt < 3000 ? _rate : 0;
            return new Snapshot(_profile, _identityState, _device, _hostState, _hostSpeed, rate, _lastEvent,
                (_clock.ElapsedMilliseconds - _since) / 1000.0, _identityTail.ToArray(), _gadgetTail.ToArray(), _version);
        }
    }

    /// <summary>Stops what an earlier run left: the feed and the identity
    /// that role-run.sh started, an identity a box left behind, and any
    /// gadget bridge.</summary>
    public async Task ClearLeftoversAsync()
    {
        foreach (string pidFile in new[] { "/tmp/padforge-feed.pid", IdentityPidFile })
        {
            if (!File.Exists(pidFile)) continue;
            if (int.TryParse(File.ReadAllText(pidFile).Trim(), out int pid) && pid > 1 && kill(pid, 0) == 0)
            {
                _log($"stopping process {pid} from {pidFile}");
                kill(pid, SigTerm);
                for (int i = 0; i < 50 && kill(pid, 0) == 0; i++) await Task.Delay(100);
                if (kill(pid, 0) == 0) kill(pid, SigKill);
            }
            File.Delete(pidFile);
        }
        await Sudo("pkill", "-TERM", "-x", "usbip-gadget");
        await Task.Delay(500);
    }

    /// <summary>Presents <paramref name="profileId"/>, which the caller has
    /// found in the catalog.</summary>
    public async Task SwitchAsync(string profileId)
    {
        await _gate.WaitAsync();
        _switching = true;
        try
        {
            Set(() =>
            {
                _profile = profileId;
                _identityState = "switching";
                _device = null;
                _since = _clock.ElapsedMilliseconds;
            });
            _reader.StopMotors();
            await StopGadgetAsync();
            await StopIdentityAsync();
            File.Delete(UsbipSock);
            File.Delete(StateSock);

            if (!StartIdentity(profileId)) return;
            var waited = Stopwatch.StartNew();
            while (!(File.Exists(UsbipSock) && File.Exists(StateSock)))
            {
                if (_identity == null || _identity.HasExited || waited.ElapsedMilliseconds > 15000)
                {
                    string why = _identity == null || !_identity.HasExited
                        ? "its sockets did not appear in 15 s"
                        : $"it exited with status {_identity.ExitCode}";
                    _log($"the identity for {profileId} did not start: {why}");
                    Set(() => { _identityState = "failed"; _lastEvent = "The identity did not start: " + why; });
                    await StopIdentityAsync();
                    return;
                }
                await Task.Delay(100);
            }
            Set(() => _identityState = "running");
            StartGadget();
            Presented?.Invoke(profileId);
        }
        catch (Exception e)
        {
            _log($"the switch to {profileId} failed: {e}");
            Set(() => { _identityState = "failed"; _lastEvent = "The switch failed: " + e.Message; });
            try { await StopGadgetAsync(); await StopIdentityAsync(); } catch (Exception) { }
        }
        finally
        {
            _switching = false;
            _gate.Release();
        }
    }

    /// <summary>Stops the gadget bridge and the identity, and the motors.</summary>
    public async Task StopAsync()
    {
        await _gate.WaitAsync();
        _switching = true;
        try
        {
            _reader.StopMotors();
            await StopGadgetAsync();
            await StopIdentityAsync();
            Set(() => { _identityState = "stopped"; _hostState = "off"; });
        }
        finally
        {
            _switching = false;
            _gate.Release();
        }
    }

    /// <summary>Checks the processes twice a second and starts again one
    /// that exited on its own.</summary>
    public async Task WatchAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Task.Delay(500, stop); }
            catch (OperationCanceledException) { break; }
            if (_switching || _profile == null) continue;
            var identity = _identity;
            var gadget = _gadget;
            string? why = null;
            if (identity != null && identity.HasExited)
                why = $"the identity exited with status {identity.ExitCode}";
            else if (gadget != null && gadget.HasExited)
                why = $"the gadget bridge exited with status {gadget.ExitCode}";
            if (why == null) continue;
            _reader.StopMotors();
            long now = _clock.ElapsedMilliseconds;
            while (_restarts.Count > 0 && now - _restarts.Peek() > 60000) _restarts.Dequeue();
            if (_restarts.Count >= 5)
            {
                if (_identityState != "failed")
                {
                    _log(why + ", five times in a minute. Not starting it again.");
                    Set(() => { _identityState = "failed"; _hostState = "off"; _lastEvent = why + ". Stopped after five tries in a minute."; });
                    await StopAsync();
                    Set(() => _identityState = "failed");
                }
                continue;
            }
            _restarts.Enqueue(now);
            _log(why + ". Starting it again.");
            Set(() => _lastEvent = why + ". Started again.");
            await Task.Delay(1000, CancellationToken.None);
            if (_profile != null) await SwitchAsync(_profile);
        }
    }

    bool StartIdentity(string profileId)
    {
        lock (_lock)
        {
            _identityLog?.Dispose();
            _identityLog = new LogFile(Path.Combine(_logDir, "identity.log"));
            _identityTail.Clear();
        }
        var psi = new ProcessStartInfo(_dotnet)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        foreach (string a in new[] { _dll, "identity", profileId, UsbipSock, StateSock }) psi.ArgumentList.Add(a);
        try
        {
            var p = Process.Start(psi) ?? throw new InvalidOperationException("no process");
            p.OutputDataReceived += (_, e) => { if (e.Data != null) OnIdentityLine(e.Data); };
            p.ErrorDataReceived += (_, e) => { if (e.Data != null) OnIdentityLine(e.Data); };
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            _identity = p;
            File.WriteAllText(IdentityPidFile, p.Id.ToString(CultureInfo.InvariantCulture));
            Set(() => _identityState = "starting");
            _log($"identity {profileId} started, process {p.Id}");
            return true;
        }
        catch (Exception e)
        {
            _log("the identity could not start: " + e.Message);
            Set(() => { _identityState = "failed"; _lastEvent = "The identity could not start: " + e.Message; });
            return false;
        }
    }

    void StartGadget()
    {
        lock (_lock)
        {
            _gadgetLog?.Dispose();
            _gadgetLog = new LogFile(Path.Combine(_logDir, "gadget.log"));
            _gadgetTail.Clear();
        }
        var psi = new ProcessStartInfo("sudo")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        var args = new List<string> { "-n", "sh", _gadgetScript, "-", UsbipSock };
        if (_trace != null) { args.Add("--trace"); args.Add(_trace); }
        foreach (string a in args) psi.ArgumentList.Add(a);
        try
        {
            var p = Process.Start(psi) ?? throw new InvalidOperationException("no process");
            p.OutputDataReceived += (_, e) => { if (e.Data != null) OnGadgetLine(e.Data); };
            p.ErrorDataReceived += (_, e) => { if (e.Data != null) OnGadgetLine(e.Data); };
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            _gadget = p;
            Set(() => { _hostState = "starting"; _rateAt = -1; });
        }
        catch (Exception e)
        {
            _log("the gadget bridge could not start: " + e.Message);
            Set(() => { _hostState = "off"; _lastEvent = "The gadget bridge could not start: " + e.Message; });
        }
    }

    async Task StopIdentityAsync()
    {
        var p = _identity;
        _identity = null;
        if (p == null) return;
        try
        {
            if (!p.HasExited)
            {
                kill(p.Id, SigTerm);
                if (!await Exited(p, 5000))
                {
                    _log($"the identity, process {p.Id}, did not stop in 5 s and is killed");
                    p.Kill(entireProcessTree: true);
                    await Exited(p, 2000);
                }
            }
        }
        catch (InvalidOperationException) { }
        p.Dispose();
        File.Delete(IdentityPidFile);
    }

    async Task StopGadgetAsync()
    {
        var p = _gadget;
        _gadget = null;
        if (p == null) return;
        try
        {
            if (!p.HasExited)
            {
                await Sudo("pkill", "-TERM", "-x", "usbip-gadget");
                if (!await Exited(p, 5000))
                {
                    _log("the gadget bridge did not stop in 5 s and is killed");
                    await Sudo("pkill", "-KILL", "-x", "usbip-gadget");
                    await Exited(p, 2000);
                }
            }
        }
        catch (InvalidOperationException) { }
        p.Dispose();
        Set(() => { _hostState = "off"; _rateAt = -1; });
    }

    static async Task<bool> Exited(Process p, int ms)
    {
        using var cts = new CancellationTokenSource(ms);
        try { await p.WaitForExitAsync(cts.Token); return true; }
        catch (OperationCanceledException) { return p.HasExited; }
    }

    static async Task Sudo(params string[] args)
    {
        var psi = new ProcessStartInfo("sudo") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        psi.ArgumentList.Add("-n");
        foreach (string a in args) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi);
        if (p != null) await Exited(p, 5000);
    }

    static void Keep(LinkedList<string> tail, string line)
    {
        tail.AddLast(line);
        while (tail.Count > 40) tail.RemoveFirst();
    }

    // The identity's first line: "profile ID: Kind, form F, VVVV:PPPP, full
    // speed, bus id B, serial S" (Identity.cs).
    static readonly Regex s_profileLine = new(@"^profile (\S+): (\S+), form [^,]+, ([0-9a-f]{4}:[0-9a-f]{4}), (\w+) speed", RegexOptions.CultureInvariant);

    void OnIdentityLine(string line)
    {
        lock (_lock) _identityLog?.WriteLine(line);
        var m = s_profileLine.Match(line);
        Set(() =>
        {
            Keep(_identityTail, line);
            if (m.Success) _device = $"{m.Groups[2].Value}, {m.Groups[3].Value}, {m.Groups[4].Value} speed";
        });
    }

    // The gadget bridge's lines start with the time in seconds
    // (usbip-gadget.c), its wrapper's with "gadget-run:".
    static readonly Regex s_rateLine = new(@"^in 0x([0-9a-f]{2}) written=(\d+)", RegexOptions.CultureInvariant);
    static readonly Regex s_speed = new(@" at (\w+) speed", RegexOptions.CultureInvariant);

    void OnGadgetLine(string line)
    {
        lock (_lock) _gadgetLog?.WriteLine(line);
        string text = line;
        int space = line.IndexOf(' ');
        if (space > 0 && double.TryParse(line.AsSpan(0, space), NumberStyles.Float, CultureInfo.InvariantCulture, out _))
            text = line[(space + 1)..];

        var rate = s_rateLine.Match(text);
        if (rate.Success)
        {
            // The first interrupt IN endpoint's count, which is the rate the
            // host reads the controller at.
            int n = int.Parse(rate.Groups[2].Value, CultureInfo.InvariantCulture);
            lock (_lock)
            {
                if (_rateAt < 0 || rate.Groups[1].Value == "81" || _clock.ElapsedMilliseconds - _rateAt > 1500)
                {
                    _rate = n;
                    _rateAt = _clock.ElapsedMilliseconds;
                }
                Keep(_gadgetTail, line);
            }
            return;
        }

        string? host = null, speed = null, evt = null;
        bool stopMotors = false;
        if (text.StartsWith("start: ", StringComparison.Ordinal)) { host = "waiting"; speed = s_speed.Match(text) is { Success: true } s ? s.Groups[1].Value : null; }
        else if (text.StartsWith("connect ", StringComparison.Ordinal)) { host = "connected"; evt = "The host is connected."; }
        else if (text == "reset") { host = "reset"; evt = "The host reset the device."; stopMotors = true; }
        else if (text == "disconnect") { host = "disconnected"; evt = "The host disconnected."; stopMotors = true; }
        else if (text == "suspend") { host = "suspended"; evt = "The host suspended the device."; stopMotors = true; }
        else if (text == "resume") { host = "configured"; evt = "The host resumed the device."; }
        else if (text.StartsWith("endpoints on at ", StringComparison.Ordinal)) { host = "configured"; speed = s_speed.Match(text) is { Success: true } s ? s.Groups[1].Value : null; evt = "The host set the configuration."; }
        else if (text == "endpoints off") { host = "connected"; }
        else if (text == "stop" || text.StartsWith("gadget-run: usbip-gadget exited", StringComparison.Ordinal)) { host = "off"; }
        else if (text.StartsWith("gadget-run: loading", StringComparison.Ordinal)) { host = "off"; evt = text; }
        if (stopMotors) _reader.StopMotors();
        Set(() =>
        {
            Keep(_gadgetTail, line);
            if (host != null) { _hostState = host; _since = _clock.ElapsedMilliseconds; }
            if (speed != null) _hostSpeed = speed;
            if (evt != null) _lastEvent = evt;
        });
    }

    const int SigTerm = 15, SigKill = 9;

    [DllImport("libc", SetLastError = true)]
    static extern int kill(int pid, int sig);
}

/// <summary>A process's log, started fresh with each run of the process.
/// At 20 MB the file moves to NAME.1, replacing the one there, and a new
/// file starts, so a run that goes on for days keeps 40 MB at most. The old
/// file is removed before the new one opens, since one that root's
/// gadget-run.sh wrote cannot be opened by the box's user, though the
/// folder is the user's own. When the file cannot be opened at all, its
/// lines are dropped, and the page's copy of the last lines still has
/// them.</summary>
sealed class LogFile : IDisposable
{
    const long Limit = 20L << 20;
    readonly string _path;
    StreamWriter? _w;

    public LogFile(string path)
    {
        _path = path;
        try
        {
            File.Delete(path);
            _w = new StreamWriter(path, append: false) { AutoFlush = true };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _w = null;
        }
    }

    public void WriteLine(string line)
    {
        try
        {
            if (_w == null) return;
            _w.WriteLine(line);
            if (_w.BaseStream.Position < Limit) return;
            _w.Dispose();
            _w = null;
            File.Move(_path, _path + ".1", overwrite: true);
            _w = new StreamWriter(_path, append: false) { AutoFlush = true };
        }
        catch (ObjectDisposedException) { }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public void Dispose()
    {
        _w?.Dispose();
        _w = null;
    }
}
