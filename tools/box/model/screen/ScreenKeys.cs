// The on-screen keyboard of the box's own display, for one line of text such as
// a Wi-Fi network's password. It is PadForge's On-Screen Keyboard in its Grid
// layout: PadForge's engine moves the selection, keeps Shift and the symbols
// page and repeats what is held (OskEngine), its keyboard menu says which
// button does what (KeyboardMenuDefaults), and its InputManager reads the
// buttons as it does for that menu (ReadControls). What is typed goes into the
// line here and not to a PC, so the keys a line has no use for, such as Ctrl
// and Win, leave their places to Cancel, Done and the one that shows a
// password.
//
// The input loop's thread types, and the display's thread looks. What a keyboard at
// the box types, the display's thread puts in (PageKeys.cs).
// ScreenKeysPainter.cs draws it. What is typed goes into no log.
using System.Collections.Generic;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Engine.Menus;

namespace PadForge.Common.Input
{
    public partial class InputManager
    {
        private OskMenuRecord _screenMenu;

        /// <summary>Reads controllers as the controls of a new keyboard menu.
        /// The input loop's thread alone calls it, while PadForge's own
        /// keyboard is closed (HoldForScreen).</summary>
        internal void ReadForScreen(IReadOnlyList<(UserDevice Device, CustomInputState State)> pads, OskControlState into)
        {
            // No slot and no menu has these numbers.
            var menu = _screenMenu ??= new OskMenuRecord { Slot = -2, MenuId = -2, Def = BoxModel.ScreenKeys.Menu() };
            menu.Drivers.Clear();
            menu.Raws.Clear();
            menu.AnyOk.Clear();
            foreach (var (device, state) in pads)
            {
                menu.Drivers.Add(device);
                menu.Raws.Add(state);
                menu.AnyOk.Add(true);
            }
            ReadControls(menu, into);
        }
    }
}

namespace BoxModel
{
    /// <summary>How the typing ended.</summary>
    internal enum ScreenKeysEnd { Open, Done, Canceled }

    /// <summary>What there is to see of the keyboard and its line. It never
    /// changes, and two are the same when they are one.</summary>
    /// <param name="text">The line as it is shown, a dot for each character of a
    /// hidden password.</param>
    /// <param name="caret">Before which character of that text the next one
    /// goes.</param>
    internal sealed class ScreenKeysView(ScreenKeys keys, OskViewBoard board, int page, string text, int caret)
    {
        internal ScreenKeys Keys => keys;
        internal OskViewBoard Board => board;
        internal int Page => page;
        internal string Text => text;
        internal int Caret => caret;
    }

    /// <summary>One key of the keyboard on the display.</summary>
    internal readonly record struct ScreenKeySpot(int Row, int Index);

    internal sealed class ScreenKeys : IOskOutput
    {
        /// <summary>The key that shows and hides a password has the place of a
        /// function key, which PadForge draws by its own name.</summary>
        private const ushort Reveal = 0x3B;
        private const string Dot = "\x2022";

        private readonly object _gate = new();
        private readonly Action _wake;
        private readonly OskEngine _engine;
        private readonly OskWindowsLayout _layout;
        private readonly string _symbols;
        private readonly bool _secret;
        private readonly int _most;

        private string _text;
        private int _caret, _edits;
        private bool _shown;
        private bool _settle = true;
        private ScreenKeysEnd _end;
        private OskBoard[] _boards;
        private ScreenLanguage _words; // the language of what stands on them
        private ScreenKeysView _view;
        private (int, int) _drawn, _told;

        /// <param name="text">What stands in the line at first.</param>
        /// <param name="secret">It is a password, which is hidden.</param>
        /// <param name="most">The most bytes the text may have in
        /// UTF-8.</param>
        /// <param name="wake">Called on the input loop's thread when something
        /// looks different, or the typing has ended. It has to return at
        /// once.</param>
        internal ScreenKeys(string text, bool secret, int most, Action wake)
        {
            (_text, _caret, _secret, _most, _wake) = (text, text.Length, secret, most, wake);
            _engine = new OskEngine(this);
            _engine.ApplySettings(new OskSettings { Suggestions = false }, force: true);
            _engine.SetLayout(_layout = Layout());
            _symbols = Symbols(_layout);
            (_engine.RepeatDelayMs, _engine.RepeatIntervalMs) = OskWindowsKeyboard.RepeatTiming();
            _engine.Open(null);
        }

        /// <summary>The keyboard layout that is picked for the box, or the US one
        /// when the picked one has other letters than those of a router's
        /// password.</summary>
        private static OskWindowsLayout Layout()
        {
            var picked = new OskWindowsLayout(OskWindowsKeyboard.ForegroundLayout());
            var typed = OskLayoutFrame.CharRows.SelectMany(row => row).Select(scan => picked.Text(scan).Base).ToHashSet();
            return "abcdefghijklmnopqrstuvwxyz".All(letter => typed.Contains(letter.ToString())) ? picked : new OskWindowsLayout((IntPtr)KeyboardLayouts.Us);
        }

        /// <summary>What the page of symbols has: first the characters of a
        /// password or a network's name that the layout has on no key, then
        /// PadForge's.</summary>
        private static string Symbols(OskWindowsLayout layout)
        {
            ushort[] others = [OskLayoutFrame.IsoKey, OskLayoutFrame.JisYen, OskLayoutFrame.JisRo];
            var typed = OskLayoutFrame.CharRows.SelectMany(row => row).Concat(others).Select(layout.Text)
                .SelectMany(key => new[] { key.Base, key.Shift, key.AltGr, key.ShiftAltGr }).ToHashSet();
            var missing = Enumerable.Range('!', '~' - '!' + 1).Select(c => ((char)c).ToString()).Where(c => !typed.Contains(c));
            return string.Concat(missing) + OskLayoutFrame.DefaultSymbols;
        }

        /// <summary>A new keyboard menu, without the button that moves the
        /// keyboard about. This one has its place.</summary>
        internal static MenuDefinitionEntry Menu()
        {
            var menu = KeyboardMenuDefaults.Create(0, "");
            menu.KeyboardControls = [new KeyboardControlEntry { Layout = KeyboardLayout.Grid, Action = KeyboardControlAction.MoveKeyboard }];
            return menu;
        }

        /// <summary>What the buttons do, in the order of PadForge's
        /// keyboard.</summary>
        internal static IReadOnlyList<ScreenHint> Hints =>
        [
            new(OskInput.South, Word("Osk_Hint_Type")), new(OskInput.West, Word("Osk_Hint_Backspace")), new(OskInput.North, Word("Osk_Hint_Space")),
            new(OskInput.Menu, DoneWord), new(OskInput.LeftShoulder, OskInput.RightShoulder, Word("Osk_Hint_Cursor")),
            new(OskInput.LeftTrigger, Word("Osk_Hint_Shift")), new(OskInput.RightTrigger, Word("Osk_Hint_Symbols")), new(OskInput.East, CancelWord),
        ];

        private static string DoneWord => Word("TouchController_Arrange_Done");
        private static string CancelWord => ScreenWords.Cancel;

        private static string Word(string key) => ScreenWords.Of(key);

        /// <summary>What stands on a key, as PadForge's window names it
        /// (OnScreenKeyboardWindow.SpecialName). Null for one that has a mark in
        /// place of a word.</summary>
        internal static string Label(OskViewKey key, int page) => key.Special switch
        {
            OskSpecial.CapsLock => Word("Osk_Key_Caps"),
            OskSpecial.Enter => DoneWord,
            OskSpecial.Shift => Word("Osk_Key_Shift"),
            OskSpecial.AltGr => Word("Osk_Key_AltGr"),
            OskSpecial.Page => Word(page == 0 ? "Osk_Key_Symbols" : "Osk_Key_Letters"),
            OskSpecial.Space => Word("Osk_Key_Space"),
            OskSpecial.Esc => CancelWord,
            OskSpecial.Delete => Word("Osk_Key_Del"),
            OskSpecial.Backspace or OskSpecial.Left or OskSpecial.Right => null,
            _ => key.Label ?? "",
        };

        internal string Text { get { lock (_gate) return _text; } }
        internal ScreenKeysEnd End { get { lock (_gate) return _end; } }

        /// <summary>What is down now types nothing until it is let go. Called
        /// each time the keyboard gets the controllers.</summary>
        internal void Settle() { lock (_gate) _settle = true; }

        /// <summary>The typing goes on where it ended.</summary>
        internal void Resume() { lock (_gate) (_end, _settle) = (ScreenKeysEnd.Open, true); }

        /// <summary>One pass of the input loop.</summary>
        internal void Tick(OskControlState controls, long now)
        {
            lock (_gate)
            {
                if (_end != ScreenKeysEnd.Open) return;
                if (_settle)
                {
                    _settle = false;
                    _engine.Open(controls);
                }
                else
                {
                    Lay();
                    _engine.Tick(controls, now);
                    if (_engine.CloseRequested) _end = ScreenKeysEnd.Canceled;
                }
                if (_end == ScreenKeysEnd.Open && (_engine.Version, _edits) == _told) return;
                _told = (_engine.Version, _edits);
            }
            _wake();
        }

        /// <summary>A finger came down on a key. Any thread may call
        /// it.</summary>
        internal void Tap(ScreenKeySpot at)
        {
            lock (_gate)
            {
                if (_end != ScreenKeysEnd.Open) return;
                Lay();
                _engine.ClickKey(0, at.Row, at.Index);
                _told = (_engine.Version, _edits);
            }
            _wake();
        }

        /// <summary>A finger tapped one of <see cref="Hints"/>, which then does
        /// what its button does. The pair for the caret does nothing, since one
        /// tap does not say which way.</summary>
        internal void Tap(ScreenHint hint)
        {
            var special = hint.Button switch
            {
                OskInput.West => OskSpecial.Backspace, OskInput.North => OskSpecial.Space, OskInput.Menu => OskSpecial.Enter, OskInput.East => OskSpecial.Esc,
                OskInput.LeftTrigger => OskSpecial.Shift, OskInput.RightTrigger => OskSpecial.Page, _ => OskSpecial.None,
            };
            if (special == OskSpecial.None && hint.Button != OskInput.South) return;
            lock (_gate)
            {
                if (_end != ScreenKeysEnd.Open) return;
                Lay();
                _engine.Activate(special == OskSpecial.None ? _engine.FocusedKey(_engine.GridFocus, _engine.Boards()[0]) : Key(special, 1), false);
                _told = (_engine.Version, _edits);
            }
            _wake();
        }

        // A keyboard at the box.

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int ToUnicodeEx(uint vk, uint scan, byte[] state, [Out] char[] text, int size, uint flags, IntPtr layout);

        /// <summary>The numpad's keys from 7 to the point as NumLock has
        /// them.</summary>
        private static ReadOnlySpan<byte> Numpad => [0x67, 0x68, 0x69, 0, 0x64, 0x65, 0x66, 0, 0x61, 0x62, 0x63, 0x60, 0x6E];

        private bool _caps; // of that keyboard
        private (uint Vk, uint Scan, byte[] State, string Text)? _accent; // a dead key that waits for the next one

        /// <summary>A key went down, or repeats, on one of the box's keyboards. It
        /// types what it types with this keyboard's layout. The display's thread
        /// calls it.</summary>
        internal void Type(in PageKey key)
        {
            lock (_gate)
            {
                if (_end != ScreenKeysEnd.Open) return;
                bool caps = key.Mods.HasFlag(KeyMods.Caps) ^ (key is { Scan: 0x3A, Again: false });
                // The keyboard on the display shows it.
                if (caps != _caps)
                {
                    _layout.SetCaps(_caps = caps);
                    _edits++;
                }
                int low = key.Scan & 0xFF;
                bool further = key.Scan >> 8 == 1;
                uint vk = key.Scan == 0 ? 0u : OskWindowsOutput.VirtualKeyOf((ushort)(further ? OskLayoutFrame.Ext | low : low), _layout.Handle);
                if (!further && low is >= 0x47 and <= 0x53 && low is not (0x4A or 0x4E))
                {
                    // As Windows reads them, Shift takes NumLock back.
                    if (key.Mods.HasFlag(KeyMods.Num) && (key.Mods & (KeyMods.Shift | KeyMods.RightShift)) == 0) vk = Numpad[low - 0x47];
                    else further = true;
                }
                switch (further ? OskLayoutFrame.Ext | low : low)
                {
                    case 0x1C or OskLayoutFrame.Ext | 0x1C:
                        if (key.Again) break;
                        Insert(_accent?.Text);
                        _end = ScreenKeysEnd.Done;
                        break;
                    case 0x01:
                        if (!key.Again) _end = ScreenKeysEnd.Canceled;
                        break;
                    // An accent that waits is on no display, and it goes first.
                    case 0x0E when _accent != null: break;
                    case 0x0E or OskLayoutFrame.Ext | 0x53 or OskLayoutFrame.Ext | 0x4B or OskLayoutFrame.Ext | 0x4D:
                        ((IOskOutput)this).TapKey((ushort)(further ? OskLayoutFrame.Ext | low : low), default);
                        break;
                    case OskLayoutFrame.Ext | 0x47: _caret = 0; break;
                    case OskLayoutFrame.Ext | 0x4F: _caret = _text.Length; break;
                    default:
                        Typed(vk, (uint)low, key.Mods);
                        return;
                }
                _accent = null;
                _edits++;
            }
        }

        /// <summary>Puts in what a key types, together with an accent that
        /// waits.</summary>
        private void Typed(uint vk, uint scan, KeyMods mods)
        {
            var state = new byte[256];
            if ((mods & (KeyMods.Shift | KeyMods.RightShift)) != 0) state[0x10] = state[0xA0] = 0x80;
            // Windows makes AltGr Ctrl with Alt.
            if ((mods & (KeyMods.Ctrl | KeyMods.RightCtrl | KeyMods.AltGr)) != 0) state[0x11] = state[0xA2] = 0x80;
            if ((mods & (KeyMods.Alt | KeyMods.AltGr)) != 0) state[0x12] = state[0xA4] = 0x80;
            if (_caps) state[0x14] = 1;
            var text = new char[8];
            const uint keep = 4; // no accent stays behind in this thread
            int count = vk == 0 ? 0 : ToUnicodeEx(vk, scan, state, text, text.Length, keep, _layout.Handle);
            if (count == 0) return;
            if (count < 0 && _accent == null)
            {
                _accent = (vk, scan, state, text[0].ToString());
                return;
            }
            if (_accent is { } accent)
            {
                _accent = null;
                ToUnicodeEx(accent.Vk, accent.Scan, accent.State, text, text.Length, 0, _layout.Handle);
                count = ToUnicodeEx(vk, scan, state, text, text.Length, 0, _layout.Handle);
            }
            if (count <= 0 || text.AsSpan(0, count).ContainsAnyInRange('\0', '\x1F') || text.AsSpan(0, count).Contains('\x7F')) return;
            Insert(new string(text, 0, count));
            _edits++;
        }

        /// <summary>What there is to see now.</summary>
        internal ScreenKeysView Look()
        {
            lock (_gate)
            {
                Lay();
                if (_view != null && (_engine.Version, _edits) == _drawn) return _view;
                var board = OskView.Build(_engine, OskFamily.Xbox, 0).Boards[0];
                _drawn = (_engine.Version, _edits);
                string text = _text;
                int caret = _caret;
                if (_secret && !_shown)
                {
                    caret = _text[.._caret].EnumerateRunes().Count();
                    text = string.Concat(Enumerable.Repeat(Dot, _text.EnumerateRunes().Count()));
                }
                return _view = new ScreenKeysView(this, board, _engine.Page, text, caret);
            }
        }

        // The keys.

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_boards")]
        private static extern ref OskBoard[] BoardsOf(OskEngine engine);

        /// <summary>Puts this keyboard's rows in place of the ones the engine
        /// makes, which it does anew for another page and at each
        /// opening.</summary>
        private void Lay()
        {
            ref var there = ref BoardsOf(_engine);
            var words = ScreenWords.Now;
            if (_boards != null && ReferenceEquals(there, _boards) && words == _words) return;
            if (words != _words) (_words, _view) = (words, null);
            there = _boards = [OskBoard.Build(Rows(), alignRight: false, suggestionRow: false, null)];
            _engine.GridFocus.Col = -1;
        }

        /// <summary>PadForge's rows. The page key stands where Tab was, and the
        /// last row is this line's own.</summary>
        private List<OskKey[]> Rows()
        {
            var rows = OskLayoutFrame.Rows(_layout, _engine.Page == 1 ? _symbols : null, functionRow: false);
            rows[1][0] = Key(OskSpecial.Page, 1);
            bool altGr = _layout.HasAltGr;
            var last = new List<OskKey> { Key(OskSpecial.Esc, 3), Key(OskSpecial.Space, 8 - (altGr ? 1 : 0) - (_secret ? 3 : 0)) };
            if (altGr) last.Add(Key(OskSpecial.AltGr, 1));
            last.AddRange([Key(OskSpecial.Left, 1), Key(OskSpecial.Right, 1), Key(OskSpecial.Delete, 1)]);
            if (_secret) last.Add(new OskKey { Kind = OskKeyKind.Special, Special = OskSpecial.Function, Scan = Reveal, W = 3, Text = Word(_shown ? "Box_SetUp_HidePassword" : "Box_SetUp_ShowPassword") });
            rows[^1] = last.ToArray();
            return rows;
        }

        private static OskKey Key(OskSpecial special, float width) => new() { Kind = OskKeyKind.Special, Special = special, Scan = OskEngine.ScanOf(special), W = width };

        // The line.

        void IOskOutput.TapKey(ushort scan, OskMods mods)
        {
            switch (scan)
            {
                case Reveal:
                    _shown = !_shown;
                    _boards = null;
                    break;
                case 0x0E when _caret > 0: Cut(Next(_caret, -1), _caret); break;
                case OskLayoutFrame.Ext | 0x53 when _caret < _text.Length: Cut(_caret, Next(_caret, 1)); break;
                case OskLayoutFrame.Ext | 0x4B: _caret = Next(_caret, -1); break;
                case OskLayoutFrame.Ext | 0x4D: _caret = Next(_caret, 1); break;
                case 0x39: Insert(" "); break;
                case 0x1C: _end = ScreenKeysEnd.Done; break;
                case 0x01: _end = ScreenKeysEnd.Canceled; break;
                case 0x3A: _layout.SetCaps(!_layout.CapsOn); break;
                // Shift and AltGr still stand as they did at the press.
                default: Insert(_engine.LevelText(_layout.Text(scan))); break;
            }
            _edits++;
        }

        void IOskOutput.TypeText(string text)
        {
            Insert(text);
            _edits++;
        }

        private void Insert(string what)
        {
            if (string.IsNullOrEmpty(what) || Encoding.UTF8.GetByteCount(_text) + Encoding.UTF8.GetByteCount(what) > _most) return;
            _text = _text.Insert(_caret, what);
            _caret += what.Length;
        }

        private void Cut(int from, int to)
        {
            _text = _text.Remove(from, to - from);
            _caret = from;
        }

        /// <summary>The place one character further, whose two halves stay
        /// together.</summary>
        private int Next(int from, int by)
        {
            int to = Math.Clamp(from + by, 0, _text.Length);
            return to > 0 && to < _text.Length && char.IsLowSurrogate(_text[to]) ? to + by : to;
        }
    }
}
