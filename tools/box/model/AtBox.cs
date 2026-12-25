// The way in for somebody who stands at the box. A box in use keeps its access
// code from whoever only reaches it over a network, since anybody near can use its
// setup network (PageServer.HandsOver). So after a move to another network,
// somebody without a display and without a browser that is signed in would have to
// write the card anew. The page that asks for the code and the setup view have a
// button for them (web/at-box.js). A browser whose button was pressed shows a row
// of six keys: View, four directions and Menu. Whoever presses them one after the
// other on a controller that a cable connects to the box stands there, and that
// browser gets the code (PageServer.AskAtBox).
//
// Each browser has a row of its own, since any program in the network can ask, and
// all day long. What somebody holds or presses in a game brings such a program
// nothing, and from one address it keeps nobody else from the code. More rows at
// once would help against several addresses, but a slip of the user's would then
// meet a stranger's row more often.
//
// The display has a page of its own for the code (screen/ScreenCode.cs), and while
// it is lit the controllers may move its pages (screen/ScreenPads.cs). So a press
// counts for nothing here then.
//
// The engine reads the controllers, and somebody without the code cannot start it
// on the page. So an ask starts one that is stopped, and it stays on after that.
//
// Nothing runs while nobody asks. The watch reads the states that the input loop
// publishes, as the display's thread does while others have the controllers
// (ScreenPads.Glance). The loop itself has no part in this, but it does not idle
// meanwhile (Asked).
using System.Security.Cryptography;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;

namespace BoxModel;

/// <summary>What a browser that asks is told. The page reads the names in small
/// letters (web/at-box.js).</summary>
internal enum AtBoxSays
{
    /// <summary>This browser does not ask, or its time is over.</summary>
    Over,
    /// <summary>Its keys bring it the code.</summary>
    Press,
    /// <summary>Too many browsers ask, and this one is not among those that are
    /// kept.</summary>
    Others,
    /// <summary>A display is lit, and the code is there.</summary>
    Display,
    /// <summary>The engine is stopped, so no controller is read. The ask has not
    /// started it, or somebody has stopped it since.</summary>
    Engine,
    /// <summary>Its keys were pressed.</summary>
    Code,
}

/// <summary>A key of a browser's row. The page reads these names in small letters
/// too.</summary>
internal enum AtBoxKey
{
    View, Up, Right, Down, Left, Menu,
    /// <summary>Another button, or two at once. No row has it.</summary>
    Other,
}

/// <param name="Keys">The row of a browser that asks, or null.</param>
/// <param name="Done">How many of them were pressed so far.</param>
internal readonly record struct AtBoxAnswer(AtBoxSays Says, AtBoxKey[] Keys = null, int Done = 0);

internal sealed class AtBox
{
    /// <summary>How long an ask lives, and how long its page may be silent, in
    /// milliseconds. A page asks twice a second, and one with a weak signal misses
    /// a few.</summary>
    internal const int AskMs = 120_000, QuietMs = 10_000;

    /// <summary>So long the engine may take to start, in milliseconds. The page
    /// shows the keys meanwhile.</summary>
    internal const int StartMs = 10_000;

    /// <summary>How often the watch looks at the controllers, so that a tap of 30 ms
    /// does not slip through, and how often it lists them anew. That takes the
    /// list's lock, which each pass of the input loop takes too.</summary>
    internal const int LookMs = 10, ListMs = 1_000;

    /// <summary>So many asks are kept, and so many of them from one address. Without
    /// the second number a program that asks under many names would keep everybody
    /// else out.</summary>
    internal const int Most = 8, MostOfOne = 2;

    /// <summary>The buttons of SDL's gamepad layout, among them View and Menu. A
    /// state has the D-pad as a hat (CustomInputState.cs 16-27), and what a driver
    /// reports beyond the layout may be anything.</summary>
    const int Buttons = 22, View = 6, Menu = 7;

    /// <summary>One browser's ask.</summary>
    sealed class Asker
    {
        internal string From;
        internal AtBoxKey[] Keys;
        internal long Began, Ends, Heard;
        internal bool Won;
    }

    /// <summary>One controller, as the watch reads it.</summary>
    sealed class Seat
    {
        internal readonly ISdlInputDevice Device;
        /// <summary>Whether it is plugged into the box. No other controller shows
        /// that somebody stands there, so no other one is read.</summary>
        internal readonly bool OnUsb;
        /// <summary>How many keys of each browser's row were pressed here.</summary>
        internal readonly Dictionary<Asker, int> Done = new();

        readonly PadSteer _steer = new();
        readonly Action<PadKey> _say;
        readonly bool[] _down = new bool[Buttons];
        bool _read;
        AtBoxKey? _key;

        internal Seat(ISdlInputDevice device)
        {
            (Device, OnUsb) = (device, OwnUsb.Has(device?.DevicePath));
            _say = Say;
        }

        /// <summary>What was pressed since the look before, or null. What is down at
        /// the first look counts for nothing until it is let go.</summary>
        internal AtBoxKey? Press(CustomInputState state)
        {
            _key = null;
            // The directions are the ones that move the display's pages, from the
            // D-pad or the left stick. The clock stands still here, so one that
            // stays held is said once.
            _steer.Read(state, 0, _say);
            for (int i = 0; i < Buttons; i++)
            {
                bool down = state.Buttons[i];
                if (down && !_down[i]) Add(i switch { View => AtBoxKey.View, Menu => AtBoxKey.Menu, _ => AtBoxKey.Other });
                _down[i] = down;
            }
            if (_read) return _key;
            _read = true;
            return null;
        }

        void Say(PadKey way)
        {
            if (way == PadKey.Up) Add(AtBoxKey.Up);
            else if (way == PadKey.Right) Add(AtBoxKey.Right);
            else if (way == PadKey.Down) Add(AtBoxKey.Down);
            else if (way == PadKey.Left) Add(AtBoxKey.Left);
            // The rest are buttons, which Press reads itself.
        }

        /// <summary>Two in one look came in no order that anybody
        /// knows.</summary>
        void Add(AtBoxKey key) => _key = _key == null ? key : AtBoxKey.Other;
    }

    /// <summary>Whether somebody asks. The engine does not idle then: at its twenty
    /// passes a second a quick tap is lost (InputService.UpdateIdleState).</summary>
    internal static volatile bool Asked;

    readonly Func<long> _now;
    readonly Func<Task> _pause;
    readonly Func<bool> _runs, _lit;
    readonly Action _start;
    readonly Action<string> _log;

    // Everything below is read and changed under this lock.
    readonly object _gate = new();
    readonly Dictionary<string, Asker> _asks = new(StringComparer.Ordinal);
    Dictionary<Guid, Seat> _seats = new();
    UserDevice[] _list;
    long _listedAt, _lookedAt, _startsUntil;
    bool _watches;
    string _fault;

    /// <param name="now">The time, in milliseconds.</param>
    /// <param name="pause">Waits until the watch looks again. It throws an
    /// OperationCanceledException when the program stops.</param>
    /// <param name="runs">Whether the engine runs.</param>
    /// <param name="start">Starts it, and does not wait for it.</param>
    /// <param name="lit">Whether a display shows something.</param>
    internal AtBox(Func<long> now, Func<Task> pause, Func<bool> runs, Action start, Func<bool> lit, Action<string> log)
        => (_now, _pause, _runs, _start, _lit, _log) = (now, pause, runs, start, lit, log);

    /// <summary>Whether the watch looks at the controllers.</summary>
    internal bool Watches
    {
        get { lock (_gate) return _watches; }
    }

    /// <summary>A browser asks for the code, since somebody pressed the button of
    /// its page. One that asks already keeps its keys and has two more
    /// minutes.</summary>
    /// <param name="name">The name the browser made up for itself out of 128
    /// random bits. Its tabs share it and count as one.</param>
    /// <param name="from">The address it asks from.</param>
    internal AtBoxAnswer Ask(string name, string from)
    {
        lock (_gate)
        {
            long now = _now();
            Drop(now);
            // One that has the code begins anew.
            if (_asks.TryGetValue(name, out var asker) && asker.Won)
            {
                Forget(name, asker);
                asker = null;
            }
            if (asker == null)
            {
                if (_asks.Count >= Most || _asks.Values.Count(a => a.From == from) >= MostOfOne) return new(AtBoxSays.Others);
                _asks[name] = asker = new Asker { From = from, Keys = NewKeys(), Began = now };
            }
            (asker.Ends, asker.Heard) = (now + AskMs, now);
            if (now >= _startsUntil && !_runs())
            {
                _startsUntil = now + StartMs;
                _log("Somebody asks for the access code with a controller, and the engine is stopped. It starts now");
                _start();
            }
            if (!_watches)
            {
                Watching(true);
                _ = Watch();
            }
            return Says(asker);
        }
    }

    /// <summary>The page of a browser that asked goes on asking.</summary>
    internal AtBoxAnswer Wait(string name)
    {
        lock (_gate)
        {
            long now = _now();
            Drop(now);
            if (!_asks.TryGetValue(name, out var asker)) return new(AtBoxSays.Over);
            asker.Heard = now;
            return Says(asker);
        }
    }

    /// <summary>A row that no other ask has. A direction never follows itself in
    /// it, as it does when somebody goes through a list in a game.</summary>
    AtBoxKey[] NewKeys()
    {
        AtBoxKey[] keys = [AtBoxKey.View, AtBoxKey.Other, AtBoxKey.Other, AtBoxKey.Other, AtBoxKey.Other, AtBoxKey.Menu];
        do
        {
            for (int i = 1; i <= 4; i++)
            {
                do keys[i] = AtBoxKey.Up + RandomNumberGenerator.GetInt32(4);
                while (keys[i] == keys[i - 1]);
            }
        }
        while (_asks.Values.Any(a => Enumerable.SequenceEqual(a.Keys, keys)));
        return keys;
    }

    AtBoxAnswer Says(Asker asker)
        => asker.Won ? new(AtBoxSays.Code)
            : _lit() ? new(AtBoxSays.Display, asker.Keys)
            : !_runs() && _now() >= _startsUntil ? new(AtBoxSays.Engine, asker.Keys)
            // On the controller where the most were pressed.
            : new(AtBoxSays.Press, asker.Keys, _seats.Values.Select(s => s.Done.GetValueOrDefault(asker)).DefaultIfEmpty().Max());

    /// <summary>An ask ends with its two minutes, or when its page has gone
    /// silent.</summary>
    void Drop(long now)
    {
        foreach (var (name, asker) in _asks)
            if (now >= asker.Ends || now - asker.Heard >= QuietMs) Forget(name, asker);
    }

    void Forget(string name, Asker asker)
    {
        _asks.Remove(name);
        foreach (var seat in _seats.Values) seat.Done.Remove(asker);
    }

    /// <summary>Looks at the controllers until nobody waits for the
    /// code.</summary>
    async Task Watch()
    {
        try
        {
            do await _pause();
            while (Look());
        }
        catch (OperationCanceledException) { }
        catch (Exception e)
        {
            // Nothing here is expected to throw. The pages hear that their asks
            // are over, and the next one starts the watch again. The log gets a
            // line once, since anybody in the network can ask.
            lock (_gate)
            {
                _asks.Clear();
                Watching(false);
                string fault = "the watch for the keys that somebody presses at the box: " + e.GetType().Name + ": " + e.Message;
                if (fault != _fault) _log(_fault = fault);
            }
        }
    }

    void Watching(bool watches)
    {
        (_seats, _list) = (new(), null);
        _watches = Asked = watches;
        // PadForge's pass, which lets the engine idle or not, may come only once a
        // second.
        UiWake.Request();
    }

    /// <summary>One look at the controllers.</summary>
    /// <returns>False once nobody waits for the code.</returns>
    internal bool Look()
    {
        lock (_gate)
        {
            long now = _now(), before = _lookedAt;
            _lookedAt = now;
            Drop(now);
            if (_asks.Values.All(a => a.Won))
            {
                Watching(false);
                return false;
            }
            var seats = _seats;
            _seats = new();
            // Each controller begins anew after this, so what is down by then
            // counts for nothing.
            if (_lit() || !_runs()) return true;
            foreach (var ud in Devices(now))
            {
                // Whoever may not move the display's pages may not do this either
                // (ScreenPads.cs). A device that nothing reads has no state.
                if (!InputManager.MovesScreen(ud) || ud.ReadInputState is not { } state) continue;
                // One that was gone comes back as another device.
                if (!seats.TryGetValue(ud.InstanceGuid, out var seat) || seat.Device != ud.Device) seat = new Seat(ud.Device);
                _seats[ud.InstanceGuid] = seat;
                if (seat.OnUsb && seat.Press(state) is { } key) Count(seat, key, before, now);
            }
            return true;
        }
    }

    /// <summary>A press on a controller that is plugged into the box. In each
    /// browser's row it is the next key or a wrong one, after which the row begins
    /// anew.</summary>
    void Count(Seat seat, AtBoxKey key, long before, long now)
    {
        foreach (var asker in _asks.Values)
        {
            // It may be older than an ask that came since the look before.
            if (asker.Won || asker.Began > before) continue;
            int done = seat.Done.GetValueOrDefault(asker);
            done = key == asker.Keys[done] ? done + 1 : key == AtBoxKey.View ? 1 : 0;
            seat.Done[asker] = done;
            if (done < asker.Keys.Length) continue;
            // Its page has time to fetch the code, also when the last key came at
            // the last moment.
            (asker.Won, asker.Ends) = (true, now + AskMs);
            _log("The keys that a browser showed were pressed on a controller on a USB port, so that browser gets the access code");
        }
    }

    UserDevice[] Devices(long now)
    {
        if (_list != null && now - _listedAt < ListMs) return _list;
        _listedAt = now;
        if (SettingsManager.UserDevices is not { } devices) return _list = [];
        lock (devices.SyncRoot) return _list = devices.Items.ToArray();
    }
}
