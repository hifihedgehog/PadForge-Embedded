// The pad page's view models on the box, and the pages that watch them.
//
// One thread owns the view models, as PadForge's dispatcher owns its own
// (InputService.cs 27-30): it builds the slot (Slot.cs), applies each message
// a page sends, and runs PadForge's UI pass every 33 ms (UiTimerIntervalMs,
// InputService.cs 40, and the timer at 2599-2604). Each pass pushes the pad's
// settings to the slot's engine (InputService.SyncPads), and while a page is
// open takes the reader's latest reading into the slot's view models
// (Slot.Mirror) and flushes every page's connection (Channel.cs). Every page
// connection shares one id table for the box's run, so an object keeps its id
// across pages and reconnects. The thread also runs the tier-1
// settings push when it is due (SettingsPush.cs).
//
// With an engine port, the thread builds the slot's engine once the slot is
// built and hands it to the reader (BoxEngine.cs), which runs PadForge's pass
// on its own thread and takes each reading into the slot's device itself.
//
// The thread never waits on a socket. Each message for a page goes to the
// function the page's socket gave (Open), which queues it and returns at
// once. When it answers that the page's queue is full, the connection closes:
// the page reconnects and gets a fresh graph.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Threading;
using BoxModel.Channel;

namespace BoxModel;

/// <summary>One reading of the controller the box reads, as the box's reader
/// keeps it: SDL's gamepad values, sticks -32768 to 32767 with down positive,
/// triggers 0 to 32767, one bit per SDL_GamepadButton, the touchpad count,
/// a count that grows with every new reading, and what the reader read from
/// SDL when it opened the pad (PadFacts), or null.</summary>
public readonly record struct PadReading(string Name, ushort Vendor, ushort Product, long Sequence,
    short LeftX, short LeftY, short RightX, short RightY, short LeftTrigger, short RightTrigger,
    uint Buttons, int Touchpads, PadFacts Facts = null);

public sealed class Host
{
    /// <summary>PadForge's UI pass, InputService.cs 40.</summary>
    public const int PassMs = 33;

    readonly string _settingsFile;
    readonly Func<PadReading?> _read;
    readonly Action<string> _log;
    readonly EnginePort _port;
    readonly Func<string, bool> _delivers;
    readonly WireSend _send;
    readonly BlockingCollection<Action> _work = new();
    readonly ObjectIds _ids = new();
    /// <summary>The root object: the page's model starts from it, and the
    /// host holds it, since the id table holds objects weakly.</summary>
    readonly object _root = new();
    // The thread's own state.
    readonly List<Session> _sessions = new();
    Slot _slot;
    SettingsPush _push;
    BoxEngine _engine;
    bool _buildFailed;
    /// <summary>The profile the identity presents, kept until a slot is
    /// built to follow it (Presented).</summary>
    string _presented;
    int _nextPage;
    // Counts for the log, since the last line: the passes with a page open
    // and the page messages applied, each with its time, flushes included.
    int _passes, _applied;
    double _passMs, _passMaxMs, _applyMs, _applyMaxMs;
    long _statsAt = Stopwatch.GetTimestamp();
    // The whole process's collections and the time they held its threads,
    // the reader's among them, at the last line.
    int _gen0 = GC.CollectionCount(0), _gen1 = GC.CollectionCount(1), _gen2 = GC.CollectionCount(2);
    TimeSpan _paused = GC.GetTotalPauseDuration();
    // Failed passes, which the log reports at most once every
    // PassFailureLineMs (PassFailed): the failures no line has counted yet
    // and the last of them, when the last line about them went out (0
    // before any), and whether that line said that passes fail.
    const double PassFailureLineMs = 10_000;
    int _passFailures;
    Exception _lastPassFailure;
    long _passFailureLineAt;
    bool _passesFailing;

    Thread _thread;
    volatile bool _stop;

    /// <param name="settingsFile">Where the slot's settings are written, in
    /// PadForge's file format.</param>
    /// <param name="read">The reader's latest reading, or null while it has
    /// no controller open. Called on the model's thread.</param>
    /// <param name="port">The reader's hold on the slot's engine, or null to
    /// run no engine.</param>
    /// <param name="delivers">A profile's HMController.DeliversEveryReport
    /// (BoxEngine.For). Called on the model's thread.</param>
    /// <param name="send">Sends an engine frame to the identity.</param>
    public Host(string settingsFile, Func<PadReading?> read, Action<string> log,
        EnginePort port = null, Func<string, bool> delivers = null, WireSend send = null)
    {
        _settingsFile = settingsFile;
        _read = read;
        _log = log;
        _port = port;
        _delivers = delivers;
        _send = send;
        if (port != null && send == null) throw new ArgumentNullException(nameof(send));
    }

    public void Start()
    {
        _thread = new Thread(Run) { IsBackground = true, Name = "model" };
        _thread.Start();
    }

    /// <summary>Ends the thread after the work it has, waiting up to two
    /// seconds.</summary>
    public void Stop()
    {
        _stop = true;
        Post(() => { });
        _thread?.Join(2000);
    }

    /// <summary>Opens a page's connection. <paramref name="post"/> takes each
    /// message for the page, on the model's thread, and must not wait. It
    /// returns false when the page's queue is full, and the connection then
    /// closes (<see cref="Session.FellBehind"/>).</summary>
    public Session Open(Func<string, bool> post)
    {
        var s = new Session(this, post, Interlocked.Increment(ref _nextPage));
        Post(() => Attach(s));
        return s;
    }

    /// <summary>The identity now presents <paramref name="profileId"/>
    /// (Supervisor.Presented): the model thread makes the slot's preset
    /// follow it (FollowPreset). Called on any thread.</summary>
    public void Presented(string profileId) => Post(() =>
    {
        _presented = profileId;
        FollowPreset();
    });

    /// <summary>The slot's preset follows the profile the identity presents,
    /// as PadForge's preset picker sets the pad's ProfileId (PadViewModel.cs
    /// 355-497): a preset of the slot's own type, which the picker offers
    /// (AvailableProfiles, 593-601). A preset of another type leaves the
    /// slot as it is, and the route serves the slot (EnginePort.Pass says
    /// so). The engine follows the slot's preset (RetireEngineIfChanged).
    /// The type does not change here, so the dead zones stay: only the
    /// OutputType setter resets them (332).</summary>
    void FollowPreset()
    {
        string id = _presented;
        if (_slot == null || string.IsNullOrEmpty(id)
            || string.Equals(id, _slot.Pad.ProfileId, StringComparison.Ordinal)) return;
        bool offered = false;
        foreach (var h in _slot.Pad.AvailableProfiles)
            if (string.Equals(h.Id, id, StringComparison.Ordinal)) offered = true;
        if (!offered)
        {
            _log($"model: the slot keeps preset {_slot.Pad.ProfileId}: {id} is no {_slot.Pad.OutputType} preset");
            return;
        }
        string was = _slot.Pad.ProfileId;
        _slot.Pad.ProfileId = id;
        _slot.Input.SyncPads();
        _log($"model: the slot's preset follows the identity, {was} to {id}");
        RetireEngineIfChanged();
    }

    /// <summary>A slot whose virtual controller no longer has the slot's
    /// type or preset retires it and gets another, as PadForge's Step 5
    /// finds a retiring slot (AnySlotRetiring, InputManager.Step5.
    /// VirtualDevices.cs 3815 and 3818-3819) and creates the controller
    /// again: the engine is taken back from the reader, so no pass of it
    /// runs, disposed and built for the slot's type and preset.</summary>
    void RetireEngineIfChanged()
    {
        if (_engine == null || _port == null) return;
        var im = _slot.Engine;
        string desired = im.SlotProfileIds[Slot.Index];
        if (_engine.Type == im.SlotControllerTypes[Slot.Index]
            && (string.IsNullOrEmpty(desired) || string.Equals(desired, _engine.ProfileId, StringComparison.Ordinal))) return;
        var old = _port.TakeBack();
        _engine = null;
        _log($"engine: retired, its preset {old?.ProfileId} is no longer the slot's {desired}");
        try { old?.Dispose(); }
        catch (Exception e) { _log("model: the engine's dispose failed: " + Describe(e)); }
        BuildEngine();
    }

    internal void Post(Action work)
    {
        try { _work.Add(work); }
        catch (InvalidOperationException) { }
    }

    /// <summary>The thread's loop: the work the pages post, the UI pass every
    /// 33 ms, and the tier-1 push when it is due (SettingsPush.RunDue) after
    /// each work item and each pass. The wait for work ends at the next pass
    /// or the next push, whichever comes first.</summary>
    void Run()
    {
        long period = Stopwatch.Frequency * PassMs / 1000;
        long due = Stopwatch.GetTimestamp();
        while (!_stop)
        {
            long until = Math.Min(due, _push?.DueAt ?? long.MaxValue);
            long wait = until - Stopwatch.GetTimestamp();
            int ms = wait <= 0 ? 0 : (int)Math.Ceiling(wait * 1000.0 / Stopwatch.Frequency);
            if (_work.TryTake(out var work, ms))
            {
                try { work(); }
                catch (Exception e) { _log("model: " + Describe(e)); }
            }
            RunPush();
            long now = Stopwatch.GetTimestamp();
            if (now < due) continue;
            due += period;
            if (due <= now) due = now + period;
            try
            {
                Pass();
                PassSucceeded();
            }
            catch (Exception e) { PassFailed(e); }
            RunPush();
        }
        if (_passFailures > 0)
            _log($"model: {_passFailures} passes failed since the last line, up to the stop, the last with "
                + (_passesFailing ? Brief(_lastPassFailure) : Describe(_lastPassFailure)));
        // An edit the quiet time has not saved yet is saved now, as PadForge
        // saves as its window closes (MainWindow.xaml.cs 3719-3721).
        try { _push?.SaveIfDirty(); }
        catch (Exception e) { _log("model: the closing save failed: " + Describe(e)); }
        foreach (var s in _sessions) s.Connection?.Dispose();
        _sessions.Clear();
        // The engine goes once the reader runs no pass of it.
        if (_port?.TakeBack() is { } engine)
        {
            try { engine.Dispose(); }
            catch (Exception e) { _log("model: the engine's dispose failed: " + Describe(e)); }
        }
        _log("model: stopped. " + Stats());
    }

    /// <summary>A pass runs every 33 ms, so a failure that goes on would
    /// write 30 lines a second. The first failure goes to the log with its
    /// stack, then one line every 10 s gives the count while passes fail,
    /// and one line says when they succeed again. A failure that comes
    /// within 10 s of the last line is counted into the next one, which goes
    /// out on the first pass after the 10 s, failed or not.</summary>
    void PassFailed(Exception e)
    {
        _passFailures++;
        _lastPassFailure = e;
        if (!PassFailureLineDue()) return;
        if (_passesFailing)
            _log(string.Format(CultureInfo.InvariantCulture,
                "model: {0} more passes failed in {1:F0} s, the last with {2}",
                _passFailures, Stopwatch.GetElapsedTime(_passFailureLineAt).TotalSeconds, Brief(e)));
        else if (_passFailures == 1)
            _log("model: pass failed: " + Describe(e));
        else
            _log($"model: {_passFailures} passes failed since the last line, the last with " + Describe(e));
        PassFailuresReported(failing: true);
    }

    void PassSucceeded()
    {
        if (_passesFailing)
            _log($"model: passes succeed again, {_passFailures} more failed since the last line");
        else if (_passFailures > 0 && PassFailureLineDue())
            _log($"model: {_passFailures} passes failed since the last line, and passes succeed again. The last "
                + "failed with " + Describe(_lastPassFailure));
        else return;
        PassFailuresReported(failing: false);
    }

    bool PassFailureLineDue() => _passFailureLineAt == 0
        || Stopwatch.GetElapsedTime(_passFailureLineAt).TotalMilliseconds >= PassFailureLineMs;

    void PassFailuresReported(bool failing)
    {
        _passFailureLineAt = Stopwatch.GetTimestamp();
        _passFailures = 0;
        _lastPassFailure = null;
        _passesFailing = failing;
    }

    void RunPush()
    {
        try { _push?.RunDue(Stopwatch.GetTimestamp()); }
        catch (Exception e) { _log("model: the settings push failed: " + Describe(e)); }
    }

    /// <summary>One UI pass: build the slot when the controller is known,
    /// push the pad's settings to the engine, then, while a page is open, the
    /// reading into the slot's view models and every connection flushed.
    /// PadForge's UI pass runs the push on every pass (InputService.cs
    /// 3710-3711), and feeds the Sticks and Triggers sections only while a
    /// pad page shows (3279-3283), and here a page shows while one is
    /// connected.</summary>
    void Pass()
    {
        if (_slot == null && !TryBuild()) return;
        _slot.Input.SyncPads();
        RetireEngineIfChanged();
        if (_sessions.Count == 0) return;
        long started = Stopwatch.GetTimestamp();
        // With an engine the reader's thread takes each reading into the
        // device (BoxEngine.Feed).
        if (_engine == null && _read() is { } r) _slot.Feed(r);
        _slot.Mirror();
        foreach (var s in _sessions) s.Connection.Flush();
        DropFallenBehind();
        double ms = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        _passes++;
        _passMs += ms;
        if (ms > _passMaxMs) _passMaxMs = ms;
        if (Stopwatch.GetElapsedTime(_statsAt).TotalSeconds >= 60) _log("model: " + Stats());
    }

    /// <summary>Builds the slot with the controller the reader has open, the
    /// device PadForge assigns to it, whether a page is open or not. Until
    /// the reader has one, there is no slot and a page gets no graph. The
    /// slot's settings come from the settings file when it holds them
    /// (Slot.Load), and are not written back, as PadForge's start does not
    /// write its file. Otherwise they are a fresh install's, written to the
    /// file at once. Then
    /// the first sync, which gives the engine's slot arrays the pad's type,
    /// profile and layout, as PadForge's Start copies them before the first
    /// poll (InputService.cs 1010-1018), the tier-1 push, which wires the
    /// pad's edits for good and saves them to the file (SettingsPush), and
    /// with a port the engine. A
    /// slot that fails to build is not tried again, since the build has
    /// already changed the settings' collections.</summary>
    bool TryBuild()
    {
        if (_buildFailed || _read() is not { } r) return false;
        try
        {
            _slot = Slot.Build(new PadIdentity(r.Name, r.Vendor, r.Product, r.Facts), _settingsFile);
            if (_slot.LoadNote != null) _log("model: the settings file was not loaded: " + _slot.LoadNote);
            if (_slot.Loaded) _slot.ShowLoaded();
            else _slot.Save(_settingsFile);
            _slot.Input.SyncPads();
            _push = new SettingsPush(_slot, _settingsFile, _log);
        }
        catch (Exception e)
        {
            _buildFailed = true;
            _slot = null;
            _push = null;
            _log("model: the slot could not be built: " + Describe(e));
            return false;
        }
        _log($"model: slot {Slot.Index + 1} is an {_slot.Pad.OutputType} slot with preset {_slot.Pad.ProfileId} and "
            + $"{r.Name} ({r.Vendor:x4}:{r.Product:x4}) assigned, {_slot.Pad.Mappings.Count} rows, "
            + $"{_slot.Pad.StickConfigs.Count} sticks, {_slot.Pad.TriggerConfigs.Count} triggers. Settings "
            + (_slot.Loaded ? "loaded from " : "of a fresh install, written to ") + _settingsFile);
        // The identity may have presented before the slot was built.
        FollowPreset();
        if (_port != null && _engine == null) BuildEngine();
        foreach (var s in _sessions) SendGraph(s);
        return true;
    }

    /// <summary>Builds the slot's engine and hands it to the reader. A slot
    /// whose engine fails to build keeps the route, and the model thread
    /// takes the readings for the page as it does with no engine.</summary>
    void BuildEngine()
    {
        string id = _slot.Pad.ProfileId;
        bool delivers = false;
        try { delivers = _delivers?.Invoke(id) ?? false; }
        catch (Exception e) { _log($"engine: {id}'s delivery could not be read, so it is taken as false: " + Describe(e)); }
        try
        {
            _engine = BoxEngine.For(_slot, delivers, _send);
        }
        catch (Exception e)
        {
            _engine = null;
            _log("engine: not built, so the route serves the slot: " + Describe(e));
            return;
        }
        _port.Publish(_engine);
        _log($"engine: built for the {_engine.Type} slot with preset {_engine.ProfileId}, lane {_engine.Lane}. "
            + "It serves the slot while the identity presents that preset");
    }

    void SendGraph(Session s)
    {
        s.Connection.BeforeFlush = _slot.Pad.FlushList;
        s.Connection.SendGraph((w, gw) => _slot.WriteRoot(w, gw, _ids, _root), _root);
    }

    void Attach(Session s)
    {
        if (s.Detached) return;
        // The log's counts cover passes with a page open, so they start
        // again when the first page arrives.
        if (_sessions.Count == 0) Stats();
        _sessions.Add(s);
        s.Connection = new Connection(_ids, Slot.NewWriter(_ids), text => Send(s, text),
            m => _log($"model: page {s.Number}: {m}"));
        if (_slot != null) SendGraph(s);
        DropFallenBehind();
    }

    void Send(Session s, string text)
    {
        if (s.FellBehind) return;
        s.Messages++;
        s.Chars += text.Length;
        if (!s.Post(text)) s.FellBehind = true;
    }

    /// <summary>A message from a page: applied on its connection, which
    /// answers on it, then every other connection flushed, so the other
    /// pages see the change before the next pass.</summary>
    internal void Apply(Session s, string json)
    {
        if (s.Detached || s.Connection == null) return;
        if (_slot == null)
        {
            _log($"model: page {s.Number}: message before the graph dropped");
            return;
        }
        long started = Stopwatch.GetTimestamp();
        s.Connection.Receive(json);
        foreach (var other in _sessions)
            if (!ReferenceEquals(other, s)) other.Connection.Flush();
        DropFallenBehind();
        double ms = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        _applied++;
        _applyMs += ms;
        if (ms > _applyMaxMs) _applyMaxMs = ms;
    }

    internal void Detach(Session s)
    {
        if (s.Detached) return;
        s.Detached = true;
        if (_sessions.Remove(s) && s.Connection is { } c)
            _log(string.Format(CultureInfo.InvariantCulture,
                "model: page {0} closed after {1} messages, {2:N0} characters. {3} changes the page already held "
                + "were not sent. {4} sweeps forgot {5} objects in {6:F1} ms",
                s.Number, s.Messages, s.Chars, c.SkippedUnchanged, c.Sweeps, c.Forgotten, c.SweepMs));
        s.Connection?.Dispose();
    }

    void DropFallenBehind()
    {
        for (int i = _sessions.Count - 1; i >= 0; i--)
        {
            var s = _sessions[i];
            if (!s.FellBehind) continue;
            _log($"model: page {s.Number} fell behind. Its connection is closed");
            Detach(s);
        }
    }

    string Stats()
    {
        double seconds = Stopwatch.GetElapsedTime(_statsAt).TotalSeconds;
        string line = string.Format(CultureInfo.InvariantCulture,
            "{0} passes with a page open in {1:F1} s, {2:F3} ms a pass on average, {3:F3} ms at most. "
            + "{4} page messages applied, {5:F3} ms on average, {6:F3} ms at most. {7} pages open",
            _passes, seconds, _passes > 0 ? _passMs / _passes : 0, _passMaxMs,
            _applied, _applied > 0 ? _applyMs / _applied : 0, _applyMaxMs, _sessions.Count);
        int gen0 = GC.CollectionCount(0), gen1 = GC.CollectionCount(1), gen2 = GC.CollectionCount(2);
        var paused = GC.GetTotalPauseDuration();
        line += string.Format(CultureInfo.InvariantCulture,
            ". The process collected {0} times in generation 0, {1} in 1 and {2} in 2, paused {3:F1} ms",
            gen0 - _gen0, gen1 - _gen1, gen2 - _gen2, (paused - _paused).TotalMilliseconds);
        (_gen0, _gen1, _gen2, _paused) = (gen0, gen1, gen2, paused);
        _passes = _applied = 0;
        _passMs = _passMaxMs = _applyMs = _applyMaxMs = 0;
        _statsAt = Stopwatch.GetTimestamp();
        return line;
    }

    static string Describe(Exception e) => Brief(e) + "\n" + Unwrap(e).StackTrace;

    /// <summary>Describe's first line: the type and the message.</summary>
    static string Brief(Exception e)
    {
        var inner = Unwrap(e);
        return $"{inner.GetType().Name}: {inner.Message}";
    }

    static Exception Unwrap(Exception e) =>
        e is System.Reflection.TargetInvocationException { InnerException: { } x } ? x : e;
}

/// <summary>One page's connection to the model. Its calls only post work to
/// the model's thread, so a socket's thread can make them.</summary>
public sealed class Session : IDisposable
{
    readonly Host _host;
    internal readonly Func<string, bool> Post;
    internal readonly int Number;
    // The model's thread's own.
    internal Connection Connection;
    internal bool Detached;
    internal long Messages, Chars;
    volatile bool _fellBehind;

    internal Session(Host host, Func<string, bool> post, int number)
    {
        _host = host;
        Post = post;
        Number = number;
    }

    /// <summary>True once the page's queue was full and the model closed the
    /// connection. Its socket should close too, so the page reconnects.</summary>
    public bool FellBehind
    {
        get => _fellBehind;
        internal set => _fellBehind = value;
    }

    /// <summary>A whole message from the page.</summary>
    public void Receive(string json) => _host.Post(() => _host.Apply(this, json));

    public void Dispose() => _host.Post(() => _host.Detach(this));
}
