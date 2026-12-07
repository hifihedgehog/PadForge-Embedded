// The pad page's view models on the box, and the pages that watch them.
//
// One thread owns the view models, as PadForge's dispatcher owns its own
// (InputService.cs 27-30): it builds the slot (Slot.cs), applies each message
// a page sends, and runs PadForge's UI pass every 33 ms (UiTimerIntervalMs,
// InputService.cs 40, and the timer at 2599-2604). Each pass takes the
// reader's latest reading into the slot (Slot.Feed, Slot.Mirror) and flushes
// every page's connection (Channel.cs). Every page connection shares one id
// table for the box's run, so an object keeps its id across pages and
// reconnects.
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
/// and a count that grows with every new reading.</summary>
public readonly record struct PadReading(string Name, ushort Vendor, ushort Product, long Sequence,
    short LeftX, short LeftY, short RightX, short RightY, short LeftTrigger, short RightTrigger,
    uint Buttons, int Touchpads);

public sealed class Host
{
    /// <summary>PadForge's UI pass, InputService.cs 40.</summary>
    public const int PassMs = 33;

    readonly string _settingsFile;
    readonly Func<PadReading?> _read;
    readonly Action<string> _log;
    readonly BlockingCollection<Action> _work = new();
    readonly ObjectIds _ids = new();
    /// <summary>The root object: the page's model starts from it, and the
    /// host holds it, since the id table holds objects weakly.</summary>
    readonly object _root = new();
    // The thread's own state.
    readonly List<Session> _sessions = new();
    Slot _slot;
    bool _buildFailed;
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

    Thread _thread;
    volatile bool _stop;

    /// <param name="settingsFile">Where the slot's settings are written, in
    /// PadForge's file format.</param>
    /// <param name="read">The reader's latest reading, or null while it has
    /// no controller open. Called on the model's thread.</param>
    public Host(string settingsFile, Func<PadReading?> read, Action<string> log)
    {
        _settingsFile = settingsFile;
        _read = read;
        _log = log;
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

    internal void Post(Action work)
    {
        try { _work.Add(work); }
        catch (InvalidOperationException) { }
    }

    void Run()
    {
        long period = Stopwatch.Frequency * PassMs / 1000;
        long due = Stopwatch.GetTimestamp();
        while (!_stop)
        {
            long wait = due - Stopwatch.GetTimestamp();
            int ms = wait <= 0 ? 0 : (int)Math.Ceiling(wait * 1000.0 / Stopwatch.Frequency);
            if (_work.TryTake(out var work, ms))
            {
                try { work(); }
                catch (Exception e) { _log("model: " + Describe(e)); }
            }
            long now = Stopwatch.GetTimestamp();
            if (now < due) continue;
            due += period;
            if (due <= now) due = now + period;
            try { Pass(); }
            catch (Exception e) { _log("model: pass failed: " + Describe(e)); }
        }
        foreach (var s in _sessions) s.Connection?.Dispose();
        _sessions.Clear();
        _log("model: stopped. " + Stats());
    }

    /// <summary>One UI pass: build the slot when the controller is known,
    /// then, while a page is open, the reading into the slot's view models
    /// and every connection flushed. PadForge feeds the Sticks and Triggers
    /// sections only while a pad page shows (InputService.cs 3279-3283), and
    /// here a page shows while one is connected.</summary>
    void Pass()
    {
        if (_slot == null && !TryBuild()) return;
        if (_sessions.Count == 0) return;
        long started = Stopwatch.GetTimestamp();
        if (_read() is { } r) _slot.Feed(r);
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
    /// device PadForge assigns to it. Until the reader has one, there is no
    /// slot and a page gets no graph.</summary>
    bool TryBuild()
    {
        if (_buildFailed || _read() is not { } r) return false;
        try
        {
            _slot = Slot.Build(new PadIdentity(r.Name, r.Vendor, r.Product));
            _slot.Save(_settingsFile);
        }
        catch (Exception e)
        {
            _buildFailed = true;
            _slot = null;
            _log("model: the slot could not be built: " + Describe(e));
            return false;
        }
        _log($"model: slot {Slot.Index + 1} is an {Slot.Type} slot with preset {Slot.Profile} and "
            + $"{r.Name} ({r.Vendor:x4}:{r.Product:x4}) assigned, {_slot.Pad.Mappings.Count} rows, "
            + $"{_slot.Pad.StickConfigs.Count} sticks, {_slot.Pad.TriggerConfigs.Count} triggers. Settings in {_settingsFile}");
        foreach (var s in _sessions) SendGraph(s);
        return true;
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

    static string Describe(Exception e)
    {
        var inner = e is System.Reflection.TargetInvocationException { InnerException: { } x } ? x : e;
        return $"{inner.GetType().Name}: {inner.Message}\n{inner.StackTrace}";
    }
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
