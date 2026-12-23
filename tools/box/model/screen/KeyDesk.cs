// Where the box's keyboards and mice go while a PC's picture has the display: to
// that PC, as if they were plugged in there. The box has no window and no
// pointer of its own, so nobody has to click first. Ctrl+Alt+Shift+Z stops it and
// starts it again, as in Moonlight (keyboard.cpp, performSpecialKeyCombo).
//
// The keyboards' thread calls in with what they did, and the display's thread
// says what is up and takes what there is to say about it. A key that is mapped
// to a controller goes its own way beside this one, so it does both. A key that no
// PC gets works the display's pages (PageKeys.cs).
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

internal enum KeyStep : ushort
{
    Key = 1,
    Button,
    /// <summary>In the mouse's own counts.</summary>
    Motion,
    /// <summary>A place on the whole display, from 0 to 65535 each way, of a
    /// mouse that says places.</summary>
    Place,
    /// <summary>A wheel's units, 120 to a notch: Y away from the user, and X to
    /// the right.</summary>
    Wheel,
    /// <summary>So many keyboards (X) and mice (Y) are there now.</summary>
    Devices,
    /// <summary>Something was missed, so nobody knows what is down.</summary>
    Lost,
}

[Flags]
internal enum KeyFlags : ushort
{
    Down = 1,
    /// <summary>The key was down already, and its keyboard repeats it.</summary>
    Again = 2,
}

/// <summary>What one keyboard or one mouse did. The box's stand-in for Windows'
/// input fills it (winshim.c, struct box_input).</summary>
/// <param name="Code">A key's virtual key in the box's layout, or 0 when that has
/// none. A button's number: 1 left, 2 middle, 3 right, 4 and 5 at the
/// side.</param>
/// <param name="Scan">A key's scan code, with 0x100 for the E0 flag and 0x200 for
/// E1, or 0 when it has none.</param>
/// <param name="X">For a key, its keyboard's Raw Input handle.</param>
/// <param name="Y">For a key, the locks that were on before it: 1 for Caps Lock and 2
/// for NumLock.</param>
[StructLayout(LayoutKind.Sequential)]
internal readonly record struct KeyNews(KeyStep Step, KeyFlags Flags, ushort Code, ushort Scan, int X, int Y);

/// <summary>What the user has to know now.</summary>
internal enum KeySign
{
    Nothing,
    /// <summary>Keyboard and mouse are the PC's from here on.</summary>
    Begins,
    /// <summary>The shortcut stopped it.</summary>
    Stopped,
    /// <summary>Somebody types or clicks, and the PC does not allow it.</summary>
    InVain,
}

internal sealed class KeyDesk
{
    /// <summary>A wheel that turns freely says more than a slow way carries, and
    /// a full list of events ends all of it (PlayInputSender.Event). From so many
    /// that wait on, its steps are added up.</summary>
    private const int MostWaiting = 32;

    private const ushort Z = 0x5A, PlaceOfZ = 0x2C;

    private readonly object _gate = new();
    // Every key and button that is down, with what the PC was told of it. That is
    // null for one that counts for nothing there until it has come up.
    private readonly Dictionary<int, PlayInputEvent?> _down = [];
    private TouchStand _stand;
    private bool _wanted, _allowed, _stopped, _told;
    private IPlayHand _pc; // the PC that has them, or null
    private int _x, _y; // all motion so far, which may wrap
    private int _across, _away; // of a wheel, not yet told
    private int _devices;
    private KeySign _sign;
    private bool _listens; // the display's thread

    /// <summary>Has the display's thread look here. Set before the first
    /// call.</summary>
    internal Action Wake = () => { };

    /// <summary>Whether the keyboards and mice are to be listened to, so that a
    /// fast mouse costs nothing the rest of the time. Called on the display's
    /// thread when that changes.</summary>
    internal Action<bool> Listen = _ => { };

    /// <summary>Where the keys go that no PC gets, or null while nothing here has a
    /// use for them.</summary>
    internal PageKeys Pages;

    /// <summary>A PC has them now.</summary>
    internal bool HasPc => Volatile.Read(ref _pc) != null;

    // ----- the display's thread --------------------------------------------

    /// <summary>What is on the display now.</summary>
    /// <param name="wanted">The user wants them to go to a PC.</param>
    /// <param name="allowed">That PC lets this box control it.</param>
    internal void Stands(TouchStand stand, bool wanted, bool allowed)
    {
        lock (_gate)
        {
            (_stand, _wanted, _allowed) = (stand, wanted, allowed);
            Follow();
        }
        bool listens = stand.Over && wanted || Pages is { On: true };
        if (listens != _listens) Listen(_listens = listens);
    }

    /// <summary>Another picture begins. What was stopped for the one before is
    /// forgotten.</summary>
    internal void Anew()
    {
        lock (_gate) (_stopped, _told, _sign) = (false, false, KeySign.Nothing);
    }

    /// <summary>What there is to say since the last question.</summary>
    internal KeySign TakeSign()
    {
        lock (_gate)
        {
            var sign = _sign;
            _sign = KeySign.Nothing;
            return sign;
        }
    }

    // ----- the keyboards' thread -------------------------------------------

    internal void Take(ReadOnlySpan<KeyNews> news)
    {
        lock (_gate)
            foreach (ref readonly var n in news) Take(n);
    }

    private void Take(in KeyNews n)
    {
        if (n.Step is KeyStep.Key or KeyStep.Devices || _pc == null) Pages?.Hear(n);
        switch (n.Step)
        {
            case KeyStep.Key:
                Press(n.Scan != 0 ? n.Scan : 0x10000 | n.Code, n);
                break;
            case KeyStep.Button:
                Press(0x20000 | n.Code, n);
                break;
            case KeyStep.Motion:
                (_x, _y) = (unchecked(_x + n.X), unchecked(_y + n.Y));
                _pc?.Motion(_x, _y);
                break;
            case KeyStep.Place when _pc != null:
                // The mouse has the whole display, as a finger has it. Beside the
                // picture its pointer stays at the edge.
                var (x, y) = _stand.Plane.At(n.X / 65535.0, n.Y / 65535.0);
                var (across, down) = ScreenLens.Under(_stand.Zoom, _stand.Picture, x, y);
                _pc.Point(TouchDesk.Place(across), TouchDesk.Place(down));
                break;
            case KeyStep.Wheel when _pc != null:
                (_across, _away) = (_across + n.X, _away + n.Y);
                if (_pc.Unheard < MostWaiting) Turn();
                break;
            case KeyStep.Devices:
                _devices = n.X + n.Y;
                Follow();
                break;
            case KeyStep.Lost:
                if (_down.Count > 0) LetGo();
                _down.Clear();
                break;
        }
    }

    /// <summary>A key or a button.</summary>
    /// <param name="key">Which one it is, the same for its down and its
    /// up.</param>
    private void Press(int key, in KeyNews n)
    {
        bool isDown = _down.TryGetValue(key, out var told);
        if (!n.Flags.HasFlag(KeyFlags.Down))
        {
            _down.Remove(key);
            // An up has the codes its down had.
            if (told is { } held) Say(held with { Kind = held.Kind == PlayInputKind.KeyDown ? PlayInputKind.KeyUp : PlayInputKind.ButtonUp });
            return;
        }
        if (isDown)
        {
            // A repeat goes as a further down.
            if (told is { Kind: PlayInputKind.KeyDown } held) Say(held);
            else if (_pc == null) ToPage(n);
            return;
        }
        // It went down before anybody listened.
        if (n.Flags.HasFlag(KeyFlags.Again)) return;
        _down[key] = null;
        if (n.Step == KeyStep.Key && IsShortcut(n) && _stand.Pc != null && _wanted)
        {
            _stopped = !_stopped;
            if (_stopped) Sign(KeySign.Stopped);
            Follow();
            return;
        }
        if (_pc == null)
        {
            ToPage(n);
            // Escape opens the menu here.
            if (_stand.Over && _wanted && !_allowed && n.Scan != PageKeys.Escape) Sign(KeySign.InVain);
            return;
        }
        var input = n.Step == KeyStep.Key ? KeyOf(n) : new PlayInputEvent(PlayInputKind.ButtonDown, false, n.Code, 0);
        if (Say(input)) _down[key] = input;
    }

    /// <summary>A key that no PC gets works the display's pages.</summary>
    private void ToPage(in KeyNews n)
    {
        if (n.Step != KeyStep.Key || Pages == null) return;
        var mods = (KeyMods)(n.Y & 3);
        if (Holds(0x2A, 0x36)) mods |= KeyMods.Shift;
        if (Holds(0x1D, 0x11D)) mods |= KeyMods.Ctrl;
        if (_down.ContainsKey(0x38)) mods |= KeyMods.Alt;
        if (_down.ContainsKey(0x138)) mods |= KeyMods.AltGr;
        Pages.Add(new PageKey(n.Scan, n.Flags.HasFlag(KeyFlags.Again), mods, n.X, _stand.Over));
        Wake();
    }

    /// <summary>Z by its letter in the box's layout or by its place, with Ctrl,
    /// Alt and Shift of either side.</summary>
    private bool IsShortcut(in KeyNews n)
        => (n.Code == Z || n.Scan == PlaceOfZ) && Holds(0x1D, 0x11D) && Holds(0x38, 0x138) && Holds(0x2A, 0x36);

    private bool Holds(int left, int right) => _down.ContainsKey(left) || _down.ContainsKey(right);

    /// <summary>The key as the PC gets it: by its place, so that the PC's own
    /// layout decides which key that is.</summary>
    private PlayInputEvent KeyOf(in KeyNews n) => n.Scan switch
    {
        0 => new(PlayInputKind.KeyDown, false, n.Code, 0),
        // NumLock and Pause share a scan code. In what a keyboard sends, NumLock
        // has it without E0, and in Windows' messages Pause does (Wine's
        // map_scan_to_kbd_vkey). Both keys are the same in every layout, so they
        // say which one they are. With Ctrl, Pause is Break (Wine's X11 driver).
        0x45 => new(PlayInputKind.KeyDown, true, 0x90, 0x45),
        0x21D when Holds(0x1D, 0x11D) => new(PlayInputKind.KeyDown, true, 0x03, 0x46),
        0x21D => new(PlayInputKind.KeyDown, false, 0x13, 0x45),
        _ => new(PlayInputKind.KeyDown, n.Scan >> 8 == 1, 0, (ushort)(n.Scan & 0xFF)),
    };

    /// <summary>The wheel's steps so far, as far as one message carries
    /// them.</summary>
    private void Turn()
    {
        var (across, away) = (_across, _away);
        _across = _away = 0;
        if (away != 0) Say(new(PlayInputKind.Wheel, false, Units(away), 0));
        if (across != 0) Say(new(PlayInputKind.WheelSideways, false, Units(across), 0));
    }

    private static ushort Units(int units) => unchecked((ushort)(short)Math.Clamp(units, short.MinValue, short.MaxValue));

    /// <returns>Whether it is on its way to the PC.</returns>
    private bool Say(in PlayInputEvent input)
    {
        if (_pc == null) return false;
        if (_across != 0 || _away != 0) Turn();
        if (_pc.Event(input, _x, _y)) return true;
        // The PC has not answered for too long, and lets everything go by itself.
        Forget();
        return false;
    }

    // ----- who has them ----------------------------------------------------

    /// <summary>Gives them to the PC that is to have them now, and takes them
    /// from the one that had them.</summary>
    private void Follow()
    {
        bool on = _wanted && _allowed && !_stopped;
        if (!on || _devices == 0) _told = false;
        else if (_stand.Over && !_told)
        {
            _told = true;
            Sign(KeySign.Begins);
        }
        var to = on && _stand.Over ? _stand.Pc : null;
        if (to == _pc) return;
        LetGo();
        _pc = to;
        // The first call only says where the totals stand.
        _pc?.Motion(_x, _y);
    }

    /// <summary>Everything goes up on the PC.</summary>
    private void LetGo()
    {
        _across = _away = 0;
        _pc?.Event(new PlayInputEvent(PlayInputKind.ReleaseAll, false, 0, 0), _x, _y);
        Forget();
    }

    /// <summary>What is down now counts for nothing until it has come
    /// up.</summary>
    private void Forget()
    {
        foreach (int key in _down.Keys.ToArray()) _down[key] = null;
    }

    private void Sign(KeySign sign)
    {
        _sign = sign;
        Wake();
    }
}
