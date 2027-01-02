// The box's own display: its pages, and a linked PC's screen on it. One thread
// decides what is to be seen and who has the controllers, draws the pages and
// speaks with that PC. A picture needs nothing of it. That goes from the link to
// the display on the screen's own thread (BoxScreen.cs).
//
// While a PC's picture has the display to itself, the controllers play on that
// PC through Remote Link, as they do without a picture.
//
//   ScreenPages.cs    which page is up, and what a press on it does
//   ScreenPainter.cs  how it looks
//   ScreenParts.cs    more pages, and drawings that come by themselves
//   ScreenKeys.cs     the on-screen keyboard
//   ScreenPads.cs     the controllers, and who has them
//   ScreenTouch.cs    fingers on a page, and PageKeys.cs keyboards there
//   TouchDesk.cs      fingers on a picture, and KeyDesk.cs keys and mice there
//   LinkPlay.cs       the PC's pictures and its sound
//   StreamHost.cs     the rest of the program
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using PadForge.Engine.Menus;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

/// <summary>How a stream runs. The screen's numbers are those since they were
/// read last.</summary>
readonly record struct StreamNumbers(LinkWatchState State, string Why, LinkWatchNumbers Link, ScreenNumbers Screen);

sealed class StreamClient : IScreenOrders, IDisposable
{
    /// <summary>How often the thread looks at the controllers, in milliseconds:
    /// while the screen has them, which is also how often it says so, and while
    /// others do.</summary>
    const int HoldMs = 100, GlanceMs = 50;
    const int RestsMs = 500; // so long after the last step through a list the PC hears of it

    /// <summary>How often it looks at the rest of the program.</summary>
    const int LookMs = 500;

    /// <summary>A picture that no display shows ends after so long.</summary>
    const int NoDisplayMs = 60_000;

    /// <summary>So long a display may take that the box itself turns off and on
    /// again. It is longer than a trial of another mode, after which the one
    /// before comes back.</summary>
    const int ChangeMs = 20_000;

    /// <summary>The most displays of a PC that the menu offers.</summary>
    const int MostMonitors = 16;

    readonly IStreamHost _host;
    readonly PairedList _paired;
    readonly ScreenSettings _settings;
    readonly Action<string> _log;
    readonly Thread _thread;
    readonly AutoResetEvent _wake = new(false);
    readonly ConcurrentQueue<Action> _asked = new();
    volatile bool _stop;
    volatile IScreenSource _began; // the source whose first picture was shown last
    volatile ScreenPage _page;
    volatile bool _lit;
    volatile ScreenOutput _output;
    ScreenOutput _plays; // the same as the speaker has it

    // Read by Numbers as well.
    readonly object _gate = new();
    IScreen _screen;
    LinkPlay _play;

    // From here on the thread's own.
    IScreenPads _pads;
    IScreenSpeaker _speaker;
    readonly PadOwner _owner = new();
    readonly ScreenFlow _flow;
    readonly ScreenTouch _touch;
    ScreenLight _light;
    bool _holds;
    string _said;

    // The display, and what is drawn on it.
    ScreenDisplay _on;
    IReadOnlyList<IScreenPart> _parts = [];
    IReadOnlyList<IScreenLayer> _layers = [];
    readonly ScreenNote _note = new();
    ScreenStack _painter;
    ScreenRect _shown;
    ScreenZoom _zoom;
    bool _owed; // the drawing did not get through
    long _goneAt;
    ScreenWish _wished; // what the display was asked for last
    bool _changes; // the box turns it off and on again itself
    long _changedAt;
    bool _called; // a part wanted to come up by itself at the last look

    // The rest of the program, as it was at the last look.
    long _lookAt;
    ScreenPc[] _pcs = [];
    bool _linkRuns, _engineRuns, _decodes, _hostPlays, _browserPlays;
    int _controllers;
    string _waits;
    string _code = "";

    // The picture that was asked for.
    readonly Dictionary<string, ScreenPicks> _picks = new(StringComparer.OrdinalIgnoreCase);
    ScreenPicks _picked;
    JsonObject _unsaid; // picks the PC has not heard of yet
    long _tellAt;
    readonly ScreenComes _comes = new();
    string _pc = "", _name = "";
    LinkWatchState _state;
    ScreenMonitor[] _monitors = [];
    bool _hasShown, _held;
    bool _allowed; // the PC lets this box control it
    bool _warned; // the user knows that it does not
    long _askedAt, _until;

    /// <param name="log">Takes each line, on any thread.</param>
    internal StreamClient(IStreamHost host, ScreenSettings settings, Action<string> log)
    {
        (_host, _settings, _log, _paired) = (host, settings, log, new PairedList(host));
        _parts = host.NewParts(settings, Wake);
        PadForge.Resources.Strings.Strings.CultureChanged += Wake;
        _flow = new ScreenFlow(this, _parts);
        _touch = new ScreenTouch(_flow);
        _thread = new Thread(Run) { IsBackground = true, Name = "box display" };
    }

    /// <summary>Opens the display, unless the settings say that the box uses
    /// none.</summary>
    internal void Start() => _thread.Start();

    void Wake() => _wake.Set();

    /// <summary>Asks a linked PC for its screen, as a press on the first page
    /// does. Nothing happens while the settings say that the box uses no
    /// display.</summary>
    internal void Watch(string fingerprint)
    {
        // The page that asks may not have heard yet that the display was turned
        // off.
        _asked.Enqueue(() => { if (_settings.On) Begin(fingerprint); });
        Wake();
    }

    /// <summary>Whether the box uses a display. Any thread may ask.</summary>
    internal bool Uses => _settings.On;

    /// <summary>Has the box use a display, or none, or with null what it takes by
    /// itself (ScreenKept.On). Any thread may call it.</summary>
    /// <param name="taken">Called on the display's thread once <see cref="Uses"/>
    /// says so.</param>
    internal void Use(bool? on, Action taken = null)
    {
        _asked.Enqueue(() =>
        {
            _settings.Keep(_settings.Kept with { On = on });
            taken?.Invoke();
        });
        Wake();
    }

    /// <summary>The modes of the display that is on, and the one that the user
    /// picked, which is 0 by 0 while the display is left its own. Any thread may
    /// ask.</summary>
    internal (IReadOnlyList<ScreenMode> All, ScreenMode Picked) Modes
    {
        get
        {
            var kept = _settings.Kept;
            lock (_gate) return (_screen?.Offer.Modes ?? [], new(kept.Width, kept.Height, kept.MilliHertz));
        }
    }

    /// <summary>Has the display show another of its modes, or with 0 by 0 its
    /// own. Whoever picks it in a browser sees the page there whatever the display
    /// does, so nothing goes back by itself. Any thread may call it.</summary>
    /// <param name="taken">Called on the display's thread once
    /// <see cref="Modes"/> says so.</param>
    internal void Pick(ScreenMode mode, Action taken = null)
    {
        _asked.Enqueue(() =>
        {
            // A trial on the display's own page is over with this.
            _settings.Drop();
            _settings.Keep(_settings.Kept with { Width = mode.Width, Height = mode.Height, MilliHertz = mode.MilliHertz });
            taken?.Invoke();
        });
        Wake();
    }

    /// <summary>Whether a PC may send HDR to a display that shows it. Any thread
    /// may ask.</summary>
    internal bool UsesHdr => _settings.Hdr;

    /// <summary>Has the PCs send HDR, or never. Any thread may call it.</summary>
    /// <param name="taken">Called on the display's thread once
    /// <see cref="UsesHdr"/> says so.</param>
    internal void UseHdr(bool on, Action taken = null)
    {
        _asked.Enqueue(() =>
        {
            _settings.Keep(_settings.Kept with { Hdr = on ? null : false });
            taken?.Invoke();
        });
        Wake();
    }

    /// <summary>The output that a PC is heard on, or would be, or null while none
    /// is known. Any thread may ask.</summary>
    internal ScreenOutput Output => _output;

    /// <summary>The outputs there are, by the names the user knows. Any thread may
    /// ask.</summary>
    internal IReadOnlyList<(string Id, string Name)> Outputs
    {
        get
        {
            IReadOnlyList<(string, string)> displays;
            lock (_gate) displays = _screen?.Offer.Sockets ?? [];
            return _host.Outputs(displays);
        }
    }

    /// <summary>An output by its name in that list.</summary>
    ScreenOutput Named(ScreenOutput output)
        => output != null && Outputs.FirstOrDefault(o => o.Id == output.Id).Name is { } name ? output with { Name = name } : output;

    /// <summary>What the user picked for that sound: the ID of an output, or null
    /// for the display's own, and the channels that a PC is asked for, or 0 for as
    /// many as the output has. Any thread may ask.</summary>
    internal (string Output, int Channels) Sound => (_settings.Kept.Output, _settings.Channels);

    /// <summary>Has the PCs heard on another output, or with other channels. Any
    /// thread may call it.</summary>
    /// <param name="taken">Called on the display's thread once <see cref="Sound"/>
    /// says so.</param>
    internal void UseSound(string output, int channels, Action taken = null)
    {
        _asked.Enqueue(() =>
        {
            _settings.Keep(_settings.Kept with { Output = output, Channels = channels });
            taken?.Invoke();
        });
        Wake();
    }

    /// <summary>The page that is up, or null while there is none, as when a
    /// PC's picture has the display to itself. Any thread may ask.</summary>
    internal ScreenPage Page => _page;

    /// <summary>Whether a display is on and shows something, so that whoever
    /// stands at it finds the access code there (ScreenCode.cs). Any thread may
    /// ask.</summary>
    internal bool Lit => _lit;

    /// <summary>The numbers of the stream that is shown, or null.</summary>
    internal StreamNumbers? Numbers()
    {
        lock (_gate) return _play is { } play ? new StreamNumbers(play.State, play.Why, play.Watch.Numbers, _screen.Numbers()) : null;
    }

    /// <summary>The display that is on, and the PC that was asked for its
    /// screen there, by its fingerprint. Each is null while there is none. Any
    /// thread may ask.</summary>
    internal (ScreenDisplay On, string Pc) Shown
    {
        get
        {
            lock (_gate) return (_screen?.Display, _play is { } play && play.State != LinkWatchState.Ended ? _pc : null);
        }
    }

    /// <summary>Another program has the display, a desktop for example. Any
    /// thread may ask.</summary>
    internal bool IsTaken
    {
        get { lock (_gate) return _screen?.IsTaken == true; }
    }

    /// <summary>Stops watching a PC, as the display's own menu does. By the time
    /// the thread gets to it, another PC may be up. That one stays.</summary>
    internal void Stop(string fingerprint)
    {
        _asked.Enqueue(() => { if (_play != null && _pc.Equals(fingerprint, StringComparison.OrdinalIgnoreCase)) End(); });
        Wake();
    }

    /// <summary>Tells the PC that the box stops watching, gives the controllers
    /// back and closes the display.</summary>
    public void Dispose()
    {
        _stop = true;
        Wake();
        if (_thread.IsAlive) _thread.Join(5000);
    }

    // ----- the thread ------------------------------------------------------

    void Run()
    {
        int wait = 0;
        while (!_stop)
        {
            _wake.WaitOne(wait);
            if (_stop) break;
            try { wait = Turn(); }
            catch (Exception e)
            {
                // Nothing here is expected to throw. A fault costs the page a
                // second, and the controllers go back meanwhile.
                Say("display: " + e.GetType().Name + ": " + e.Message);
                NoPainter();
                (_on, _lit) = (null, false);
                wait = 0;
                if (!_stop) Thread.Sleep(1000);
            }
        }
        End();
        _pads?.Dispose();
        _speaker?.Dispose();
        _screen?.Dispose();
        NoPainter();
        foreach (var layer in _layers) layer.Dispose();
        foreach (var part in _parts) part.Dispose();
        _settings.Write();
    }

    /// <summary>Looks at everything once and does what is due.</summary>
    /// <returns>How long there is nothing to do, in milliseconds.</returns>
    int Turn()
    {
        while (_asked.TryDequeue(out var order)) order();
        if (!_settings.On) Shut();
        if (_screen == null)
        {
            if (!_settings.On) return Timeout.Infinite;
            Open();
        }
        long now = MenuClock.NowMs;
        Look(now);
        See(now);
        Hear(now);
        Press(now);
        Feel(now);
        Type(now);
        Note(now);
        Change(now);
        _speaker.Use(_on, _settings.Kept.Output, _settings.Channels);
        if (_speaker.Output is var output && output != _plays) (_plays, _output) = (output, Named(output));
        if (_play is { } watched)
        {
            watched.Hdr = _settings.Hdr;
            watched.Speakers = Speakers;
            Tell(watched, now);
            _comes.Look(_flow.Menu && _picked.View.Custom ? watched.Watch.Numbers : null, watched.Comes, _on is { Bright: true }, _screen.PictureSize, now);
        }

        // A question that comes by itself has to be seen.
        bool calls = _flow.Calls(Facts(), now);
        if (calls && !_called) _light.Light(now);
        _called = calls;
        // What was asked for ends when nobody is there to see it.
        if (_on == null ? now - _goneAt >= NoDisplayMs : !_light.Look(_holds || Asks, Plays || Pairs, now)) End();
        var place = Place();
        (_lit, _holds) = (place.Lit, _owner.Decide(place));
        if (_holds) _pads.Hold();
        else _pads.LetGo();

        bool sounds = _play != null && _on != null && (_hasShown || _state is LinkWatchState.Starting or LinkWatchState.Watching)
            && _state != LinkWatchState.Ended && _picked.View.Sound;
        _speaker.Play(sounds ? _play : null);
        if (_on == null)
        {
            _pads.Type(null);
            Reach();
            return _holds ? HoldMs : _play == null && !_changes && !_settings.Tries ? Timeout.Infinite : LookMs;
        }

        var page = _light.Lit ? _flow.Page(Facts(), now) : null;
        if (Pairs && page is not { PairCode.Length: > 0 })
        {
            // The two may be linked by now, and the list of PCs is up to half a
            // second old. The first page would show the new one as offline.
            _lookAt = now;
            Look(now);
            page = _light.Lit ? _flow.Page(Facts(), now) : null;
        }
        // What is down was meant for the page before.
        if (page?.Id != _page?.Id) _pads.Settle();
        _pads.Type(page?.Keys?.Keys);
        // Whoever types looks at the display and uses its pages.
        if (page?.Keys != _page?.Keys)
        {
            _light.Light(now);
            // By a finger or a keyboard is no sign of a controller in use.
            if (_holds && _feltAt != now && _typedAt != now) _usedAt = now;
        }
        _page = page;
        Draw(page, now);
        Reach();
        int wait = Math.Min(_holds ? HoldMs : GlanceMs, _painter.Rests(now));
        return page is { Busy: true } ? Math.Min(wait, ScreenPainter.UntilNextStep(MenuClock.NowMs)) : wait;
    }

    void Say(string text)
    {
        if (_said == text) return;
        _said = text;
        _log(text);
    }

    void Open()
    {
        var screen = _host.NewScreen(_wished = _settings.Wish);
        screen.Changed += Wake;
        screen.Began += source =>
        {
            _began = source;
            Wake();
        };
        _pads ??= _host.NewPads(Wake);
        _speaker ??= _host.NewSpeaker(Wake);
        if (_layers.Count == 0) _layers = [.. _host.NewLayers(Wake), _note];
        if (_host.Keys is { } keys) keys.Wake = Wake;
        _decodes = _host.Decodes;
        _light = new ScreenLight(_goneAt = MenuClock.NowMs);
        lock (_gate) _screen = screen;
        screen.Start();
    }

    /// <summary>How many channels of sound a PC is asked for.</summary>
    int Speakers => _settings.Channels is > 0 and var picked ? picked : _output?.Channels ?? 2;

    /// <summary>The box uses no display from now on. Nothing is left to do once
    /// it has none.</summary>
    void Shut()
    {
        if (_screen is not { } screen) return;
        End();
        _flow.Gone();
        _settings.Drop();
        _lit = _holds = _changes = false;
        _pads.LetGo();
        _pads.Type(null);
        lock (_gate) _screen = null;
        screen.Dispose();
        NoPainter();
        _on = null;
        _speaker.Use(null, null, 0);
        _output = null;
        // The display went with its screen, so See does not tell of it.
        _host.Sees(null);
        Reach();
        _log("display: the box uses none from now on");
    }

    /// <summary>The display follows the settings, and a trial that nobody
    /// answers ends.</summary>
    void Change(long now)
    {
        _settings.Look(now);
        var (wish, before) = (_settings.Wish, _wished);
        if (wish != before)
        {
            if (_changes || _on != null && (wish.Socket, wish.Width, wish.Height, wish.MilliHertz) != (before.Socket, before.Width, before.Height, before.MilliHertz)) (_changes, _changedAt) = (true, now);
            _screen.Wish = _wished = wish;
        }
        else if (_changes && now - _changedAt >= ChangeMs)
        {
            _changes = false;
            if (_on == null) _flow.Gone();
        }
    }

    /// <summary>The rest of the program, twice a second.</summary>
    void Look(long now)
    {
        if (now < _lookAt) return;
        _lookAt = now + LookMs;
        _pcs = [.. _paired.Look()];
        // The user can give the PC another name while its picture shows.
        if (_pcs.FirstOrDefault(pc => pc.Fingerprint.Equals(_pc, StringComparison.OrdinalIgnoreCase)) is { Name: { } name }) _name = name;
        _linkRuns = _host.Link != null;
        _engineRuns = _host.EngineRuns;
        _hostPlays = _host.CableTaken || _host.MotionIsRead;
        _browserPlays = _host.BrowserWatches;
        _controllers = _pads.Count();
        _waits = _controllers == 0 ? _pads.Waits() : null;
        _code = _host.Access is { Used: false } unused ? unused.Code : "";
        _host.Keys?.Pages?.Look();
    }

    /// <summary>The display came or went.</summary>
    void See(long now)
    {
        var on = _screen.Display;
        if (on == _on) return;
        // The same display, whose signal turned to HDR or back. The drawing went
        // with the one before.
        if (on != null && _on != null && on == _on with { Hdr = on.Hdr, Bright = on.Bright })
        {
            (_on, _owed) = (on, true);
            return;
        }
        _on = on;
        _host.Sees(on);
        NoPainter();
        if (on == null)
        {
            _goneAt = now;
            // Its controllers go back. When the box itself turns it on again, the
            // page that asked for that stays, and so do the controllers.
            if (!_changes) _flow.Gone();
            return;
        }
        _changes = false;
        _painter = new ScreenStack(on.CanvasWidth, on.CanvasHeight, _layers);
        _light.Light(now);
    }

    void NoPainter()
    {
        _painter?.Dispose();
        (_painter, _page, _shown, _zoom, _owed) = (null, null, default, default, false);
    }

    void Draw(ScreenPage page, long now)
    {
        var (changed, shown) = _painter.Paint(page, _play != null && _hasShown ? _screen.Picture : default, now, black: !_light.Lit);
        var zoom = _painter.Zoom;
        if (changed.Empty && shown == _shown && zoom == _zoom && !_owed) return;
        (_shown, _zoom) = (shown, zoom);
        _owed = !_screen.Draw(_on, _painter.Pixels, _painter.Stride, changed, shown, zoom);
    }

    /// <summary>What fingers did on a touch panel.</summary>
    void Feel(long now)
    {
        if (_host.Touch is not { } desk) return;
        if (desk.TakeCall() && _on != null) _flow.Called(Facts());
        while (desk.TryTake(out var press))
        {
            (_feltAt, _keyed) = (now, false);
            // On a black display a finger lights it and does nothing more.
            if (press.Step == TouchStep.Down && (_on == null || _light.Press(both: true, others: false, now))) continue;
            _touch.Take(press, _page, _painter, Facts(), now);
        }
    }

    bool _keyed; // a keyboard was pressed last
    int _keyboard; // that one
    long _typedAt;

    /// <summary>Whether a keyboard works the pages. One that is mapped to a virtual
    /// controller does it as a controller does, since somebody may be playing with
    /// it. Over a picture it may call the menu, unless somebody plays
    /// elsewhere.</summary>
    bool Works(PageKeys keys, int keyboard)
        => !keys.Mapped.Has(keyboard) || (Plays && !_flow.Menu ? !_hostPlays && !_browserPlays : _holds);

    /// <summary>What keyboards and mice did that no PC gets.</summary>
    void Type(long now)
    {
        if (_host.Keys?.Pages is not { } keys) return;
        bool others = _owner.HasOthers(Place());
        if (keys.TakeMotion() && _on != null) _light.Press(both: !keys.Mapped.Mouse, others && keys.Mapped.Mouse, now);
        while (keys.TryTake(out var key))
        {
            if (_on == null) continue;
            // A mapped one that has the display counts as a controller there.
            bool mapped = keys.Mapped.Has(key.Keyboard), plays = mapped && !_holds, works = Works(keys, key.Keyboard);
            if (works) (_keyed, _keyboard, _typedAt) = (true, key.Keyboard, now);
            // On a black display the first press lights it and does nothing more.
            if (key.Again ? !_light.Lit : _light.Press(both: !plays, others && plays, now)) continue;
            if (!works) continue;
            bool opened = _flow.Opened;
            keys.Press(key, _flow, _painter == null ? 0 : ScreenTouch.Seen(_painter), Facts(), now);
            if (mapped && _holds && (opened || _flow.Opened)) _usedAt = now;
        }
    }

    /// <summary>Tells the touch panels, the keyboards and the mice what is on the
    /// display now. While somebody at the PC lets this box control it, what they
    /// do on its picture is the PC's.</summary>
    void Reach()
    {
        var plane = TouchPlane.Of(_on, _settings.Wish);
        var picture = _on != null && _page == null && _light.Lit && _play != null && _hasShown ? _screen.Picture : default;
        TouchStand stand = picture.Empty ? new(plane, Over: false) : new(plane, Over: true, picture, _zoom, _allowed ? _play.Hand : null);
        _host.Touch?.Stands(stand);
        if (_host.Keys?.Pages is { } pages)
        {
            pages.On = _on != null;
            if (stand.Over) pages.Forget();
        }
        _host.Keys?.Stands(stand, _settings.Keys, _allowed);
    }

    /// <summary>The line over the picture for whoever touches, types or clicks:
    /// that it controls the PC and how to stop that, or once for each picture
    /// where the PC allows it.</summary>
    void Note(long now)
    {
        bool taps = _host.Touch?.TakeVain() == true;
        var sign = _host.Keys?.TakeSign() ?? KeySign.Nothing;
        string key = null;
        if (sign == KeySign.Begins) key = "Note_Controls_Format";
        else if (sign == KeySign.Stopped) key = "Note_Stopped_Format";
        else if ((taps || sign == KeySign.InVain) && !_allowed && !_warned) (_warned, key) = (true, taps ? "Note_Touch_Format" : "Note_Keys_Format");
        if (key != null && _play != null)
        {
            string more = key is "Note_Stopped_Format" or "Note_Keys_Format" ? ForMenu() : "";
            _note.Say(ScreenWords.OfPc(key, _name.Length > 0 ? _name : ScreenWords.Own("ThePc"), ScreenWords.Of("Extras_RemotePlay_Control")) + more, now);
        }
    }

    /// <summary>The second sentence, for a keyboard whose Escape opens the
    /// menu.</summary>
    string ForMenu() => _host.Keys?.Pages is { } keys && Works(keys, keys.Last) ? " " + ScreenWords.Of("Box_Screen_Note_Menu") : "";

    /// <summary>The PC lets this box control it, or no longer. What the line said
    /// before is not so any more.</summary>
    void Allow(bool allowed)
    {
        if (allowed == _allowed) return;
        _allowed = allowed;
        _note.Hide();
    }

    // ----- the controllers -------------------------------------------------

    /// <summary>A PC's picture is on the display, or was a moment ago and comes
    /// back by itself.</summary>
    bool Plays => _play != null && _hasShown && _state != LinkWatchState.Ended;

    /// <summary>A PC was asked for its picture, and that is not over. Whoever
    /// asked waits for it, also without a controller: the card on the PC alone
    /// stands for a minute.</summary>
    bool Asks => _play != null && _state != LinkWatchState.Ended;

    /// <summary>Somebody who pressed something on a page this long ago may be
    /// reading it. A press on the PCs' page is no sign of that: it may be meant
    /// for a game on one that is just starting.</summary>
    const int UsedMs = 60_000;
    long _usedAt = -UsedMs, _feltAt = -UsedMs;

    /// <summary>Two devices compare their code. Somebody may be on the way from
    /// this one to the other, which takes no press here for two minutes.</summary>
    bool Pairs => _page is { PairCode.Length: > 0 };

    internal PadPlace Place()
    {
        long now = MenuClock.NowMs;
        return new(Lit: (_on != null || _changes) && _light.Lit, Plays, _flow.Menu, _hostPlays, _browserPlays, HasPc: _pcs.Length > 0, PcConnected: _pcs.Any(pc => pc.Connected),
            Used: _play != null || now - _usedAt < UsedMs || Pairs, At: now);
    }

    void Press(long now)
    {
        if (_holds)
        {
            while (_pads.TryTake(out var key))
            {
                // Nobody can see what that would do.
                if (_on == null) continue;
                _keyed = false;
                _light.Press(key == PadKey.Both, others: false, now);
                bool opened = _flow.Opened;
                _flow.Press(key, Facts(), now);
                if (opened || _flow.Opened) _usedAt = now;
            }
            return;
        }
        if (_on == null) return;
        var glance = _pads.Glance();
        if (glance == PadGlance.Nothing) return;
        _light.Press(glance == PadGlance.Both, _owner.HasOthers(Place()), now);
        // Whoever holds View and Menu for a second wants the screen, also when
        // it was black until then.
        if (glance != PadGlance.Both) return;
        _keyed = false;
        _flow.Called(Facts());
    }

    /// <summary>The page names a keyboard's keys: it was pressed last, or there is no
    /// controller.</summary>
    bool IsKeyed => _host.Keys?.Pages is { HasKeyboard: true } keys && (_keyed ? Works(keys, _keyboard) : _controllers == 0 && (_holds || keys.Mapped.Spares));

    ScreenFacts Facts() => new()
    {
        Pcs = _pcs, LastPc = _settings.Kept.LastPc ?? "", LinkRuns = _linkRuns, EngineRuns = _engineRuns, Decodes = _decodes, Controllers = _controllers, Waits = _waits,
        Address = _host.Address, Code = _code, Holds = _holds, Touched = _touch.OnRow, Fingers = MenuClock.NowMs - _feltAt < UsedMs, Keyed = IsKeyed, Keyboard = _host.Keys?.Pages?.HasKeyboard == true, Others = _owner.HasOthers(Place()), Labels = _pads.Labels, Display = _on, Offer = _screen.Offer, Output = _output, Outputs = Outputs,
        Play = _play == null ? null : new ScreenPlay(_pc, _name.Length > 0 ? _name : ScreenWords.Own("ThePc"))
        {
            State = _state, Why = _play.Why ?? "", AskedAt = _askedAt, Until = _until, Held = _held, Shown = _hasShown, View = _picked.View, Monitors = _monitors,
            Codecs = _play.Codecs, MostRate = _play.Watch.MostRate, Comes = _comes.Text,
        },
    };

    // ----- the picture -----------------------------------------------------

    void Begin(string pc)
    {
        End();
        if (_screen == null) Open();
        if (!_picks.TryGetValue(pc, out var picks)) _picks[pc] = picks = new ScreenPicks(_settings.Kept.ViewOf(pc));
        long now = MenuClock.NowMs;
        (_pc, _picked, _name) = (pc, picks, _host.Paired.FirstOrDefault(p => p.Fingerprint.Equals(pc, StringComparison.OrdinalIgnoreCase)).Name ?? "");
        (_state, _hasShown, _held, _warned, _until, _monitors) = (LinkWatchState.Unlinked, false, false, false, 0, []);
        _host.Keys?.Anew();
        // It tells this request from the one before (ScreenPlay.AskedAt).
        _askedAt = Math.Max(now, _askedAt + 1);
        _goneAt = now;
        _light.Light(now);
        _settings.Keep(_settings.Kept with { LastPc = pc });

        var play = new LinkPlay(_screen, () => _host.Link, pc, _host.Codecs, picks.View, _settings.Hdr, Speakers, () => Ask(picks)) { News = Wake };
        lock (_gate) _play = play;
        _screen.Show(play);
    }

    /// <summary>Stops the picture, or the question for one, and tells the
    /// PC.</summary>
    void End()
    {
        if (_play is not { } play) return;
        // What was said before the end still gets there, so the PC has every
        // pick that a line could carry.
        Tell(play, long.MaxValue);
        _picked.Over(lost: _state != LinkWatchState.Watching);
        // The sound card's thread and the screen's call the source until these
        // two return.
        _speaker.Play(null);
        _screen.Show(null);
        lock (_gate) _play = null;
        // What is held on the PC goes up while there is a way to say so.
        _allowed = false;
        _note.Hide();
        Reach();
        play.Dispose();
        _log("display: the picture is over");
    }

    /// <summary>The box's own fields of the request: the name the PC's card
    /// shows, which place at this box asks, whether that PC gives the box's
    /// controllers slots of their own (BoxPlay.CableTakesControllers), and the
    /// view the user picked, for a PC that knows none of this place yet. The
    /// screen's thread calls it.</summary>
    JsonObject Ask(ScreenPicks picks) => new()
    {
        ["name"] = Environment.MachineName,
        ["viewer"] = BoxPlay.Display,
        ["controllers"] = !_host.CableTaken,
        ["view"] = picks.Whole(),
    };

    void Hear(long now)
    {
        if (_play is not { } play) return;
        while (play.TryHear(out string json))
        {
            // An object inside the message is opened when it is first read, and
            // one with a name twice throws then. Such a message costs itself.
            try { Hear(play, json, now); }
            catch (Exception e) when (e is ArgumentException or InvalidOperationException) { }
        }
        if (!_hasShown && _began == play) _hasShown = true;
        var state = play.State;
        if (state == _state) return;
        _state = state;
        if (state != LinkWatchState.Ended)
        {
            _log("display: " + state);
            return;
        }
        // The word comes from another PC, and a later PadForge has new ones.
        string why = play.Why;
        _log("display: " + state + ", " + (why.Length <= 20 && why.All(char.IsAsciiLetter) ? why : "for a reason that is no word"));
        _until = play.Seconds is > 0 and int seconds ? now + seconds * 1000L : 0;
        _picked.Over(lost: why == "lost");
        _light.Light(now);
    }

    /// <summary>One message of the PC, as PadForge's own page takes it
    /// (play_client.js, hear).</summary>
    void Hear(LinkPlay play, string json, long now)
    {
        if (PlayTalk.Read(json) is not { } news) return;
        switch (PlayTalk.Text(news, "type"))
        {
            case "waiting" or "allowed":
                _held = false;
                Allow(Says(news, "input"));
                _until = PlayTalk.Text(news, "type") == "waiting" && news["seconds"] is JsonValue s && s.TryGetValue(out int seconds) && seconds > 0 ? now + seconds * 1000L : 0;
                if (news["displays"] is JsonArray displays) _monitors = Monitors(displays);
                Tell(play, _picked.Hear(news["view"] as JsonObject));
                See(play);
                KeepView();
                break;
            case "held":
                _held = Says(news, "on");
                break;
            case "input":
                Allow(Says(news, "on"));
                break;
            case "displays":
                // One of them changed.
                _monitors = Monitors(news["displays"] as JsonArray);
                See(play);
                break;
        }
    }

    static bool Says(JsonObject news, string what) => news[what] is JsonValue said && said.TryGetValue(out bool so) && so;

    static ScreenMonitor[] Monitors(JsonArray displays)
        => displays == null ? [] : displays.Select(Monitor).OfType<ScreenMonitor>().Take(MostMonitors).ToArray();

    static ScreenMonitor? Monitor(JsonNode node)
        => node is JsonObject d && d["id"] is JsonValue i && i.TryGetValue(out string id) && id.Length is > 0 and <= 64
            && d["width"] is JsonValue w && w.TryGetValue(out int width) && d["height"] is JsonValue h && h.TryGetValue(out int height)
                ? new(id, width, height, Says(d, "main"), d["rate"] is JsonValue r && r.TryGetValue(out int rate) && rate > 0 ? rate : 0) : null;

    /// <summary>Says another view to the PC. Without a talk the pick waits for
    /// the next one (ScreenPicks).</summary>
    static void Tell(LinkPlay play, JsonObject view)
    {
        if (view != null) play.Watch.Say(new JsonObject { ["type"] = "view", ["view"] = view }.ToJsonString());
    }

    /// <summary>Takes a pick of the menu. One of Custom's lists is gone through step
    /// by step, and the PC's encoder would begin anew at each. So the PC hears of
    /// it once nobody has gone on for a while.</summary>
    void Take(JsonObject change, long now)
    {
        if (change == null) return;
        _unsaid ??= new();
        bool waits = false;
        foreach (var (name, value) in change)
        {
            waits |= name is "lines" or "frames" or "kbit" or "codec";
            _unsaid[name] = value.DeepClone();
        }
        _tellAt = waits ? now + RestsMs : now;
    }

    /// <summary>Says the picks of the menu whose time has come.</summary>
    void Tell(LinkPlay play, long now)
    {
        if (_unsaid is not { } unsaid || now < _tellAt) return;
        _unsaid = null;
        Tell(play, unsaid);
        See(play);
    }

    /// <summary>The picture goes by what was picked, and by the PC's display that
    /// it shows.</summary>
    void See(LinkPlay play) => play.See(_picked.View, ScreenCustom.Shown(_picked.View, _monitors));

    /// <summary>Keeps what was picked for this PC's picture, for the next start
    /// of the box. A PC that is no longer paired leaves the file.</summary>
    void KeepView()
    {
        var (kept, view) = (_settings.Kept, _picked.View);
        if ((kept.ViewOf(_pc) ?? new ScreenView()) == view) return;
        var views = new Dictionary<string, ScreenView>();
        foreach (var (pc, _) in _host.Paired)
        {
            if ((pc.Equals(_pc, StringComparison.OrdinalIgnoreCase) ? view : kept.ViewOf(pc)) is { } its) views[pc] = its;
        }
        _settings.Keep(kept with { Views = views });
    }

    // ----- what a press orders ---------------------------------------------

    void IScreenOrders.Watch(string fingerprint) => Begin(fingerprint);
    void IScreenOrders.Stop() => End();
    void IScreenOrders.View(ScreenView view)
    {
        if (_play is not { } play) return;
        long now = MenuClock.NowMs;
        Take(_picked.Pick(view), now);
        Tell(play, now);
        KeepView();
    }
    void IScreenOrders.Take() => _owner.Take();
    void IScreenOrders.Give() => _owner.Give();
}
