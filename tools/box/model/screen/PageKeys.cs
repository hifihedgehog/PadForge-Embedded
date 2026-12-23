// The box's keyboards on the pages of its own display. A key that goes to no PC
// works the page that is up: the arrow keys are the D-pad, Enter and Space are
// the lower face button and Escape is the right one. Over a PC's picture Escape
// opens the menu. Where a page has a line of text, the keyboard types into it
// (ScreenKeys.Type).
//
// KeyDesk.cs decides what goes to a PC, and hands on the rest on the keyboards'
// thread. The display's thread takes it here. The mouse works no page, since the
// display has no pointer. It lights a display that went black.
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using PadForge.Common.Input.OnScreenKeyboard;

namespace BoxModel;

/// <summary>What else is down at a key's press, and which locks were on before
/// it.</summary>
[Flags]
internal enum KeyMods : byte { None = 0, Caps = 1, Num = 2, Shift = 4, RightShift = 8, Ctrl = 16, RightCtrl = 32, Alt = 64, AltGr = 128 }

/// <summary>A key that went down on one of the box's keyboards.</summary>
/// <param name="Scan">As in <see cref="KeyNews"/>.</param>
/// <param name="Again">Its keyboard repeats it.</param>
/// <param name="Keyboard">Its Raw Input handle.</param>
/// <param name="Over">A PC's picture had the display to itself.</param>
internal readonly record struct PageKey(ushort Scan, bool Again, KeyMods Mods, int Keyboard, bool Over);

/// <summary>The keyboards and mice that are assigned to a virtual
/// controller.</summary>
/// <param name="Any">Some keyboard is.</param>
/// <param name="Free">The keyboards that are not. While some keyboard is assigned,
/// one that PadForge has not opened yet counts as that one, plugged in
/// again.</param>
/// <param name="Mouse">Some mouse is.</param>
internal sealed record MappedKeys(bool Any, IReadOnlyCollection<int> Free, bool Mouse)
{
    internal static readonly MappedKeys None = new(false, [], false);
    internal bool Has(int keyboard) => Any && !Free.Contains(keyboard);
    /// <summary>Whether a keyboard could be there that is not assigned.</summary>
    internal bool Spares => !Any || Free.Count > 0;
}

/// <param name="mapped">Tells which ones are mapped now.</param>
internal sealed class PageKeys(Func<MappedKeys> mapped)
{
    internal const ushort Escape = 0x01;
    private const ushort Enter = 0x1C, Space = 0x39;
    /// <summary>More than anybody types while the display's thread is
    /// away.</summary>
    private const int Room = 256;

    private readonly ConcurrentQueue<PageKey> _keys = new();
    private volatile bool _on, _moved;
    private volatile int _keyboards, _last;
    private volatile MappedKeys _mapped = MappedKeys.None;

    // The keyboards' thread.
    private readonly HashSet<(int Keyboard, KeyMods Mod)> _mods = []; // Shift, Ctrl and Alt that are down, and where

    // The display's thread.
    private ushort _held; // the key whose repeats count, and the page it went down on
    private string _heldOn;

    /// <summary>A display is on, so the keyboards and mice are listened to while
    /// no PC has them too.</summary>
    internal bool On
    {
        get => _on;
        set
        {
            if (!value) _keys.Clear();
            _on = value;
        }
    }

    /// <summary>A keyboard is connected. Known while a display is
    /// on.</summary>
    internal bool HasKeyboard => _keyboards > 0;

    /// <summary>The keyboard that was used last, also for a PC.</summary>
    internal int Last => _last;

    // ----- the keyboards' thread -------------------------------------------

    /// <summary>A key went down, or repeats, that no PC gets.</summary>
    /// <param name="over">A PC's picture has the display to itself.</param>
    internal void Add(in KeyNews n, bool over)
    {
        if (!_on || _keys.Count >= Room) return;
        // Some keyboards send Shift and the letters as two devices, so each one's
        // Shift counts for all. What a player holds on a mapped keyboard is for a
        // game, and changes no letter of another one.
        var (mods, mapped) = ((KeyMods)(n.Y & 3), _mapped);
        foreach (var (keyboard, mod) in _mods)
            if (keyboard == n.X || !mapped.Has(keyboard)) mods |= mod;
        _keys.Enqueue(new PageKey(n.Scan, n.Flags.HasFlag(KeyFlags.Again), mods, n.X, over));
    }

    /// <summary>What a mouse does while no PC has it, how many keyboards there are,
    /// which one was used and what it holds.</summary>
    internal void Hear(in KeyNews n)
    {
        if (n.Step == KeyStep.Devices) _keyboards = n.X;
        else if (n.Step == KeyStep.Lost) _mods.Clear();
        else if (n.Step == KeyStep.Key)
        {
            _last = n.X;
            var mod = n.Scan switch
            {
                0x2A => KeyMods.Shift, 0x36 => KeyMods.RightShift, 0x1D => KeyMods.Ctrl, 0x11D => KeyMods.RightCtrl, 0x38 => KeyMods.Alt, 0x138 => KeyMods.AltGr, _ => KeyMods.None,
            };
            if (mod == KeyMods.None) return;
            if (!n.Flags.HasFlag(KeyFlags.Down)) _mods.Remove((n.X, mod));
            // It went down before anybody listened.
            else if (!n.Flags.HasFlag(KeyFlags.Again)) _mods.Add((n.X, mod));
        }
        else if (n.Step is KeyStep.Motion or KeyStep.Place or KeyStep.Wheel || n.Flags.HasFlag(KeyFlags.Down)) _moved = true;
    }

    // ----- the display's thread --------------------------------------------

    /// <summary>Looks anew which ones are mapped.</summary>
    internal void Look() => _mapped = mapped();
    internal MappedKeys Mapped => _mapped;

    /// <summary>Whether a mouse did something since the last question.</summary>
    internal bool TakeMotion()
    {
        bool moved = _moved;
        if (moved) _moved = false;
        return moved;
    }

    /// <summary>The next key. One that is dropped then has no repeats
    /// either.</summary>
    internal bool TryTake(out PageKey key)
    {
        if (!_keys.TryDequeue(out key)) return false;
        if (!key.Again) (_held, _heldOn) = (0, null);
        return true;
    }

    /// <summary>A PC's picture has the display to itself. The repeats of a key that is
    /// held do nothing on a page that comes after it.</summary>
    internal void Forget() => (_held, _heldOn) = (0, null);

    /// <summary>Does what the key does on the page that is up. The repeats of one
    /// that is held count on the page it went down on.</summary>
    /// <param name="seen">How many rows of a list the page shows.</param>
    internal void Press(in PageKey key, ScreenFlow flow, int seen, ScreenFacts f, long now)
    {
        var page = flow.Page(f, now);
        if (key.Again && (_held != key.Scan || _heldOn != page?.Id)) return;
        (_held, _heldOn) = (key.Scan, page?.Id);
        // Both of these have no row and no use for a key but this one. One that
        // was pressed on a page before the picture came was not meant for it.
        if (page == null ? key.Over : page.Id == ScreenFlow.AwayId)
        {
            if (key is { Scan: Escape, Again: false }) flow.Called(f);
            return;
        }
        if (page?.Keys is { } line)
        {
            line.Keys.Type(key);
            return;
        }
        // The numpad's keys count as the ones between it and the letters,
        // whatever NumLock says.
        const int all = 1 << 20;
        switch (key.Scan & ~0x100)
        {
            case 0x48: flow.Press(PadKey.Up, f, now); break;
            case 0x50: flow.Press(PadKey.Down, f, now); break;
            case 0x4B: flow.Press(PadKey.Left, f, now); break;
            case 0x4D: flow.Press(PadKey.Right, f, now); break;
            case 0x49: flow.Move(-Math.Max(1, seen - 1), f, now); break;
            case 0x51: flow.Move(Math.Max(1, seen - 1), f, now); break;
            case 0x47: flow.Move(-all, f, now); break;
            case 0x4F: flow.Move(all, f, now); break;
            case Enter or Space when !key.Again: flow.Press(PadKey.Accept, f, now); break;
            case Escape when !key.Again: flow.Press(PadKey.Back, f, now); break;
        }
    }

    /// <summary>What the keys do, in place of a controller's buttons. Each hint
    /// keeps its button, by which a finger taps it.</summary>
    internal static IReadOnlyList<ScreenHint> Hints(ScreenPage page)
    {
        string enter = ScreenWords.Of("Key_Enter"), escape = ScreenWords.Of("Key_Escape");
        // The line's own keys need no word.
        if (page.Keys != null)
            return page.Hints.Where(h => h.Button is OskInput.Menu or OskInput.East).Select(h => h with { Key = h.Button == OskInput.Menu ? enter : escape }).ToArray();
        return page.Hints.Select(h => h switch
        {
            // Two buttons that are held call the menu.
            { With: not OskInput.None } => h with { Key = escape, Text = ScreenWords.Of("Btn_Menu") },
            { Button: OskInput.South } => h with { Key = enter },
            { Button: OskInput.East } => h with { Key = escape },
            { Button: OskInput.Dpad } => h with { Key = ScreenWords.Of("Pad_Lighting_KeyColors_SelectArrows") },
            _ => h,
        }).ToArray();
    }
}
