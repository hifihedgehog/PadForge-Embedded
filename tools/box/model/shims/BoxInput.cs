// Where PadForge's own typing, clicks and pointer movement go on the box: a
// macro's key, Text Block and mouse steps and a menu cell's key. On a PC they
// reach the desktop PadForge runs on through SendInput
// (InputManager.Step4b.EvaluateMacros.cs, SendQueued). The box has no desktop,
// and they belong on the computer it plugs into. So the box presents a plain
// USB keyboard and a plain USB mouse beside its controllers and sends them
// through those.
//
// The events come from the seam PadForge's tests read (SentForTest). It has
// each batch in order, after PadForge's gate, on the thread that sends, just
// before SendInput, whose stand-in in winshim.c then answers that all of it
// was taken. KbmHidKeyboard and KbmHidMouse, PadForge's own, build the
// reports as they do for a Keyboard + Mouse slot (KbmHidDevices.cs).
using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using HIDMaestro;
using HIDMaestro.Internal;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Engine.Menus;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace BoxModel
{
    /// <summary>Each character's key on the US layout, and whether Shift goes
    /// with it. The layout is the shim's own, asked key by key (winshim.c,
    /// ToUnicodeEx), so the box has one copy of it. The box cannot see which
    /// layout the computer it plugs into has, and US is the layout a plain
    /// keyboard is made for. Its user can pick another
    /// (<see cref="LayoutKeys"/>).</summary>
    internal static class UsKeys
    {
        private const int VkShift = 0x10;
        private static readonly IntPtr Us = (IntPtr)KeyboardLayouts.Us;
        private static readonly Dictionary<char, (byte Vk, bool Shift)> s_keys = Build();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int ToUnicodeEx(uint vk, uint scan, byte[] state, [Out] char[] text, int size, uint flags, IntPtr layout);

        internal static bool TryGet(char c, out (byte Vk, bool Shift) key) => s_keys.TryGetValue(c, out key);

        private static Dictionary<char, (byte, bool)> Build()
        {
            var keys = new Dictionary<char, (byte, bool)>();
            var state = new byte[256];
            var text = new char[4];
            foreach (bool shift in new[] { false, true })
            {
                state[VkShift] = (byte)(shift ? 0x80 : 0);
                for (uint vk = 0x20; vk < 0xE0; vk++)
                {
                    // The number pad types digits too, but only while the
                    // computer's Num Lock is on.
                    if (vk is >= 0x60 and <= 0x6F) continue;
                    if (ToUnicodeEx(vk, 0, state, text, text.Length, 0, Us) == 1 && text[0] >= ' ' && text[0] != 0x7F)
                        keys.TryAdd(text[0], ((byte)vk, shift));
                }
            }
            return keys;
        }
    }

    /// <summary>Each character's keys on a layout the box's user picked
    /// (KeyboardLayouts.cs): one press, or an accent's and then a letter's.
    /// The shim is asked key by key, as PadForge's On-Screen Keyboard asks
    /// Windows (OskWindows.cs 59-86), once with Caps Lock off and once with it
    /// on, since layouts differ in what it does.</summary>
    internal sealed class LayoutKeys
    {
        /// <summary>One press: the key, and whether Shift and AltGr go with
        /// it.</summary>
        internal readonly record struct Press(byte Vk, bool Shift, bool AltGr);

        // MAPVK_VSC_TO_VK_EX and MAPVK_VK_TO_VSC_EX, and ToUnicodeEx's flag
        // that leaves a waiting accent alone.
        private const uint ScanToKey = 3, KeyToScan = 4, LeaveAccent = 4;
        private const int VkShift = 0x10, VkControl = 0x11, VkMenu = 0x12, VkCapital = 0x14, VkSpace = 0x20;

        private static LayoutKeys s_last;

        private readonly uint _layout;
        private readonly Dictionary<char, Press[]> _plain, _caps;

        private LayoutKeys(uint layout)
        {
            _layout = layout;
            _plain = Build((IntPtr)(int)layout, false);
            _caps = Build((IntPtr)(int)layout, true);
        }

        /// <summary>The keys of <paramref name="layout"/>, made the first
        /// time it types.</summary>
        internal static LayoutKeys Of(uint layout)
        {
            var keys = Volatile.Read(ref s_last);
            if (keys?._layout != layout) Volatile.Write(ref s_last, keys = new LayoutKeys(layout));
            return keys;
        }

        /// <summary>The usage a key index sends on the picked layout. On the
        /// US one it is the key's US position (KbmHidKeyMap.Nominal), as the
        /// box sent every key before it had a pick.</summary>
        internal static KbmHidKeyMap.HidKey UsageOf(int index) =>
            KeyboardLayouts.Current == KeyboardLayouts.Us ? KbmHidKeyMap.Nominal(index) : KbmHidKeyMap.Resolve(index);

        internal bool TryGet(char c, bool caps, out Press[] presses) => (caps ? _caps : _plain).TryGetValue(c, out presses);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int ToUnicodeEx(uint vk, uint scan, byte[] state, [Out] char[] text, int size, uint flags, IntPtr layout);

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKeyExW(uint code, uint type, IntPtr layout);

        /// <summary>The keys that type a character with the fewest presses,
        /// and of those the ones with the fewest modifiers. Of two keys that
        /// are equal in both, the letter's is taken: ten of the layouts have
        /// the euro sign on 5 as well as on E, and Linux has a half sign on
        /// that 5 for some of them, Italian and Danish among them
        /// (xkeyboard-config, symbols/latin 10 and 69).</summary>
        private static Dictionary<char, Press[]> Build(IntPtr layout, bool caps)
        {
            var found = new Dictionary<char, Press[]>();
            var accents = new List<(char Accent, Press Press)>();
            var presses = new List<Press>();
            var text = new char[4];
            // The four levels, the letters of each and then its other keys.
            for (int pass = 0; pass < 8; pass++)
                for (uint scan = 1; scan < 0x80; scan++)
                {
                    int level = pass >> 1;
                    uint vk = MapVirtualKeyExW(scan, ScanToKey, layout);
                    bool letter = vk is >= 'A' and <= 'Z';
                    if (letter != ((pass & 1) == 0)) continue;
                    // The key PadForge sends for this code has to be this one.
                    // The number pad's have codes of their own (0x47 to 0x53)
                    // and type digits only while Num Lock is on.
                    if (vk is 0 or > 0xFE || scan is >= 0x47 and <= 0x53 || MapVirtualKeyExW(vk, KeyToScan, layout) != scan
                        || KbmHidKeyMap.ScanKeyOf(KbmHidKeyMap.Resolve((int)vk, layout)) != scan) continue;
                    presses.Add(new Press((byte)vk, (level & 1) != 0, (level & 2) != 0));
                }
            int Types(Press p, uint flags)
            {
                var state = new byte[256];
                if (p.Shift) state[VkShift] = 0x80;
                if (p.AltGr) state[VkControl] = state[VkMenu] = 0x80;
                if (caps) state[VkCapital] = 1;
                return ToUnicodeEx(p.Vk, 0, state, text, text.Length, flags, layout);
            }
            bool Shows() => text[0] >= ' ' && text[0] != 0x7F;
            foreach (var p in presses)
            {
                int n = Types(p, LeaveAccent);
                if (n == 1 && Shows()) found.TryAdd(text[0], new[] { p });
                else if (n < 0 && !accents.Exists(a => a.Accent == text[0])) accents.Add((text[0], p));
            }
            foreach (var (_, accent) in accents)
            {
                Types(accent, 0);
                foreach (var p in presses)
                    if (Types(p, LeaveAccent) == 1 && Shows()) found.TryAdd(text[0], new[] { accent, p });
                Types(new Press(VkSpace, false, false), 0);
            }
            return found;
        }
    }

    /// <summary>A set of PadForge's key indexes, in the four words
    /// KbmHidKeyboard.Submit takes.</summary>
    internal readonly record struct KeySet(ulong A, ulong B, ulong C, ulong D)
    {
        private const int VkShift = 0x10, VkControl = 0x11, VkMenu = 0x12, VkLWin = 0x5B, VkRWin = 0x5C, VkLShift = 0xA0, VkRMenu = 0xA5;

        public bool IsEmpty => (A | B | C | D) == 0;

        public bool Has(int index) => ((index >> 6) switch { 0 => A, 1 => B, 2 => C, _ => D } >> (index & 63) & 1) != 0;

        public KeySet With(int index, bool down)
        {
            ulong bit = 1UL << (index & 63);
            ulong Set(ulong word) => down ? word | bit : word & ~bit;
            return (index >> 6) switch
            {
                0 => this with { A = Set(A) },
                1 => this with { B = Set(B) },
                2 => this with { C = Set(C) },
                _ => this with { D = Set(D) },
            };
        }

        public KeySet Only(KeySet other) => new(A & other.A, B & other.B, C & other.C, D & other.D);

        public KeySet WithoutModifiers()
        {
            var s = With(VkShift, false).With(VkControl, false).With(VkMenu, false).With(VkLWin, false).With(VkRWin, false);
            for (int vk = VkLShift; vk <= VkRMenu; vk++) s = s.With(vk, false);
            return s;
        }

        /// <summary>The usages the keys send on the picked layout, each once:
        /// two keys can share one, as Shift and Left Shift do
        /// (KbmHidKeyMap.cs, BuildFixed).</summary>
        public HashSet<int> Usages()
        {
            var usages = new HashSet<int>();
            for (int i = 0; i < 256; i++)
                if (Has(i))
                {
                    var u = LayoutKeys.UsageOf(i);
                    if (!u.IsNone) usages.Add(u.Page << 16 | u.Usage);
                }
            return usages;
        }
    }

    /// <summary>A device's sink that also tells what went through it, so the
    /// order of the events holds from one device to the other: PadForge's
    /// senders run on threads of their own (KbmHidDevices.cs).</summary>
    internal sealed class WatchedSink : IKbmHidSink
    {
        private readonly IKbmHidSink _inner;
        private long _reports, _x, _y, _wheel, _tilt;
        private int _buttons;
        private volatile bool _underWay;

        public WatchedSink(IKbmHidSink inner) => _inner = inner;

        /// <summary>Set after each report.</summary>
        public readonly AutoResetEvent Sent = new(false);

        public long Reports => Interlocked.Read(ref _reports);
        public int Buttons => Volatile.Read(ref _buttons);
        public (long X, long Y, long Wheel, long Tilt) Moved =>
            (Interlocked.Read(ref _x), Interlocked.Read(ref _y), Interlocked.Read(ref _wheel), Interlocked.Read(ref _tilt));

        /// <summary>Whether a report is on its way, which waits for the
        /// computer to read the one before it.</summary>
        public bool UnderWay => _underWay;

        public void SubmitKeyboard(HMKeyModifiers modifiers, HMKey[] keys)
        {
            _underWay = true;
            try { _inner.SubmitKeyboard(modifiers, keys); }
            finally { Done(); }
        }

        public void SubmitConsumer(ushort[] usages)
        {
            _underWay = true;
            try { _inner.SubmitConsumer(usages); }
            finally { Done(); }
        }

        public void SubmitMouse(in HMMouseState state)
        {
            _underWay = true;
            try { _inner.SubmitMouse(in state); }
            finally
            {
                // A report that failed counts too: its movement is lost
                // (KbmHidMouse.Submit), and nothing waits for it.
                Interlocked.Add(ref _x, state.X);
                Interlocked.Add(ref _y, state.Y);
                Interlocked.Add(ref _wheel, state.Wheel);
                Interlocked.Add(ref _tilt, state.Pan);
                Volatile.Write(ref _buttons, (int)state.Buttons);
                Done();
            }
        }

        private void Done()
        {
            _underWay = false;
            Interlocked.Increment(ref _reports);
            Sent.Set();
        }

        public HMKeyboardLeds? KeyboardLeds => _inner.KeyboardLeds;

        public event Action<HMKeyboardLeds> KeyboardLedsChanged
        {
            add => _inner.KeyboardLedsChanged += value;
            remove => _inner.KeyboardLedsChanged -= value;
        }

        public void Dispose() => _inner.Dispose();
    }

    /// <summary>Turns the events PadForge sends into the keyboard's and the
    /// mouse's reports, in the order PadForge sent them.
    ///
    /// <para>One thread takes keys, text, buttons and wheel turns one at a
    /// time and waits for each to go out. Movement goes straight to the mouse,
    /// which adds it up between reports, unless a button or a wheel turn is
    /// still waiting. Then it waits behind it, so a drag starts and ends where
    /// PadForge moved it.</para>
    ///
    /// <para>Text comes as characters (KEYEVENTF_UNICODE), which a USB
    /// keyboard cannot send. Each goes out as its key on the US layout
    /// (<see cref="UsKeys"/>), with Shift where it needs it, and is let go
    /// before the next. On another layout the box's user picked it goes out
    /// as its keys there (<see cref="LayoutKeys"/>), with AltGr or after its
    /// accent where it needs them. Held modifiers are let go while text is typed and
    /// pressed again after it, since Windows types a character whatever is
    /// held. A character with no key on that layout is left out.</para>
    /// </summary>
    internal sealed class BoxTyping : IDisposable
    {
        // KEYEVENTF_EXTENDEDKEY, KEYUP and UNICODE, as Step 4b sends them
        // (InputManager.Step4b.EvaluateMacros.cs).
        private const uint Extended = 0x0001, KeyUp = 0x0002, Unicode = 0x0004;
        // MOUSEEVENTF_MOVE to HWHEEL, and ABSOLUTE.
        private const uint Move = 0x0001, LeftDown = 0x0002, LeftUp = 0x0004, RightDown = 0x0008, RightUp = 0x0010,
            MiddleDown = 0x0020, MiddleUp = 0x0040, XDown = 0x0080, XUp = 0x0100, Wheel = 0x0800, Tilt = 0x1000, Absolute = 0x8000;
        private const int WheelDelta = 120;
        // Enter with the extended flag is the number pad's, which PadForge
        // keeps at index 0x88 (RawInputListener.NumpadEnterKey).
        private const int VkReturn = 0x0D, NumpadEnter = 0x88, VkLShift = 0xA0, VkRMenu = 0xA5;

        // A device that has sent nothing for this long has nothing more to
        // send.
        private const int IdleMs = 250;

        // HIDMaestro holds a report up to 200 ms for a computer that has not
        // read the one before it, and holds none after three of those in a
        // row (HMController.AwaitPreviousDelivery). So three reports in a row
        // that took longer than SlowMs mean a computer that is not reading.
        // One alone can be the box's own, as the first is while its code
        // compiles.
        private const int SlowMs = 150, SlowInARow = 3;

        // The computer reads each device's endpoint apart, once a
        // millisecond, so a click goes out this long after the key before it.
        private const double TurnMs = 3;

        // What LetGoNow gives the senders and the computer for the last
        // reports.
        private const int ReadMs = 20;

        private readonly record struct Item(InputManager.InjectedEvent Event, bool Orphans);

        private readonly WatchedSink _keys, _moves;
        private readonly KbmHidKeyboard _keyboard;
        private readonly KbmHidMouse _mouse;
        private readonly KbmDeviceCaps _keyCaps, _mouseCaps;
        private readonly Func<(KeySet Keys, byte Buttons)> _latched;
        private readonly Action<string> _line;
        private readonly Action _allUp;
        private readonly Thread _thread;
        private readonly AutoResetEvent _wake = new(false);
        private readonly ManualResetEventSlim _rested = new(false);
        private readonly object _gate = new();

        // Under _gate: what waits for the thread, and how many buttons and
        // wheel turns of it have not gone out yet.
        private readonly Queue<Item> _queue = new();
        private int _mouseWaiting;

        private volatile bool _stop;
        private int _letGo, _disposed;
        private long _askedX, _askedY;

        // The thread's own.
        private KeySet _held, _down;
        private byte _buttons;
        private long _askedWheel, _askedTilt;
        private int _wheelRest, _tiltRest;
        private bool _typing, _lastWasMouse, _read;
        private int _slow;
        private long _lastSent;
        private char _high;
        private readonly HashSet<string> _told = new();

        /// <summary><paramref name="latched"/> gives the keys and buttons a
        /// Toggle Key, a Toggle Mouse Button or a menu cell of PadForge's still
        /// holds (<see cref="LetGoOfOrphans"/>), and <paramref name="allUp"/>
        /// hears that everything was let go, on the thread that sends.</summary>
        public BoxTyping(IKbmHidSink keyboard, KbmDeviceCaps keyCaps, string keyboardId, IKbmHidSink mouse, KbmDeviceCaps mouseCaps, string mouseId,
            Func<(KeySet, byte)> latched, Action<string> line, Action allUp = null)
        {
            _keys = new WatchedSink(keyboard);
            _moves = new WatchedSink(mouse);
            _keyCaps = keyCaps;
            _mouseCaps = mouseCaps;
            _latched = latched;
            _line = line;
            _allUp = allUp;
            // The box has no window whose layout a key follows, so each key
            // is the picked layout's.
            _keyboard = new KbmHidKeyboard(_keys, keyCaps, keyboardId, InputManager.MaxPads, LayoutKeys.UsageOf);
            _mouse = new KbmHidMouse(_moves, mouseCaps, mouseId, InputManager.MaxPads);
            _thread = new Thread(Loop) { IsBackground = true, Name = "BoxTyping" };
            _thread.Start();
        }

        /// <summary>One batch of PadForge's, on the thread that sends it. Never
        /// waits. A place on PadForge's own screen (MOUSEEVENTF_ABSOLUTE) is
        /// left out, since the mouse sends movement alone.</summary>
        public void Feed(InputManager.InjectedEvent[] events)
        {
            bool wake = false;
            lock (_gate)
            {
                if (_stop) return;
                foreach (var e in events)
                {
                    if (!e.Keyboard && (e.Flags & Absolute) != 0) continue;
                    bool presses = !e.Keyboard && (e.Flags & ~Move) != 0;
                    if (!e.Keyboard && !presses && _mouseWaiting == 0)
                    {
                        MoveBy(e.Dx, e.Dy);
                        continue;
                    }
                    if (presses) _mouseWaiting++;
                    _queue.Enqueue(new Item(e, false));
                    wake = true;
                }
            }
            if (wake) _wake.Set();
        }

        /// <summary>The computer lost the devices, or stopped reading them:
        /// what waits is dropped and everything is let go.</summary>
        public void LetGo()
        {
            Interlocked.Exchange(ref _letGo, 1);
            _wake.Set();
        }

        /// <summary>Lets go of everything while the devices are still on the
        /// port, and gives the computer the time to read it.</summary>
        public void LetGoNow()
        {
            _rested.Reset();
            LetGo();
            _rested.Wait(IdleMs);
            Thread.Sleep(ReadMs);
        }

        /// <summary>A slot went or the profile changed. A macro cut off in the
        /// middle of a timed press leaves its key down until the engine idles
        /// (InputManager.ReleasePendingPress), so everything PadForge does not
        /// still hold is let go, after what was sent before.</summary>
        public void LetGoOfOrphans()
        {
            lock (_gate)
            {
                if (_stop) return;
                _queue.Enqueue(new Item(default, true));
            }
            _wake.Set();
        }

        private void MoveBy(int dx, int dy)
        {
            Interlocked.Add(ref _askedX, dx);
            Interlocked.Add(ref _askedY, dy);
            _mouse.AddMotion(dx, dy, OutputCause.Own);
        }

        private void Loop()
        {
            while (!_stop)
            {
                if (Interlocked.Exchange(ref _letGo, 0) != 0) LetGoOfAll();
                Item item;
                bool any;
                lock (_gate) any = _queue.TryDequeue(out item);
                try
                {
                    if (any) Handle(item);
                    else
                    {
                        EndText();
                        if (!_wake.WaitOne(1000) && !_read && !_stop && _held.IsEmpty && _buttons == 0) _read = Reads();
                    }
                }
                catch (Exception e)
                {
                    TellOnce("box-input: " + e.GetType().Name + ": " + e.Message);
                }
            }
        }

        /// <summary>Whether the computer reads both devices, asked with
        /// reports that have nothing down and no movement. HIDMaestro holds a
        /// report until the one before it was read, for up to 200 ms, and a
        /// bus reset or a new import drops one that waits
        /// (UsbipEmulatedDevice.cs, ResetDeviceState and DetachConnection).
        /// The first key after either would pay for that and go down with
        /// its release right behind it, so these reports pay for it, once
        /// the link has been quiet for a second. The second of each device
        /// goes through at once only when the first was read.</summary>
        private bool Reads()
        {
            long from = Stopwatch.GetTimestamp();
            for (int i = 0; i < 2; i++)
            {
                _keys.SubmitKeyboard(HMKeyModifiers.None, Array.Empty<HMKey>());
                _moves.SubmitMouse(default);
            }
            return Stopwatch.GetElapsedTime(from).TotalMilliseconds < SlowMs;
        }

        /// <summary>Types, clicks, turns the wheel and moves once into
        /// nowhere, so that the tables are built and the code is compiled
        /// before the first press. Without it the first key of a run went
        /// down so late that a 100 ms press was 39 ms long.</summary>
        public static void Rehearse(KbmDeviceCaps keyCaps, KbmDeviceCaps mouseCaps)
        {
            using var done = new ManualResetEventSlim(false);
            using var typing = new BoxTyping(new Nowhere(), keyCaps, BoxInput.KeyboardId, new Nowhere(), mouseCaps, BoxInput.MouseId,
                () => { done.Set(); return default; }, _ => { });
            typing.Feed(new[]
            {
                new InputManager.InjectedEvent(true, 'A', 0, 0, 0, 0, 0),
                new InputManager.InjectedEvent(true, 'A', 0, KeyUp, 0, 0, 0),
                new InputManager.InjectedEvent(true, 0, 'A', Unicode, 0, 0, 0),
                new InputManager.InjectedEvent(true, 0, 'A', Unicode | KeyUp, 0, 0, 0),
                new InputManager.InjectedEvent(false, 0, 0, Move, 1, 1, 0),
                new InputManager.InjectedEvent(false, 0, 0, LeftDown, 0, 0, 0),
                new InputManager.InjectedEvent(false, 0, 0, LeftUp, 0, 0, 0),
                new InputManager.InjectedEvent(false, 0, 0, Wheel, 0, 0, WheelDelta),
            });
            typing.LetGoOfOrphans();
            done.Wait(2000);
        }

        /// <summary>A device that sends nothing anywhere.</summary>
        private sealed class Nowhere : IKbmHidSink
        {
            public void SubmitKeyboard(HMKeyModifiers modifiers, HMKey[] keys) { }
            public void SubmitConsumer(ushort[] usages) { }
            public void SubmitMouse(in HMMouseState state) { }
            public HMKeyboardLeds? KeyboardLeds => null;
            public event Action<HMKeyboardLeds> KeyboardLedsChanged { add { } remove { } }
            public void Dispose() { }
        }

        private void LetGoOfAll()
        {
            lock (_gate)
            {
                _queue.Clear();
                _mouseWaiting = 0;
            }
            _typing = _read = false;
            _high = default;
            _wheelRest = _tiltRest = 0;
            _held = _down = default;
            _buttons = 0;
            _keyboard.ReleaseAll();
            _mouse.SetButtons(0, KbmCause.AllOwn);
            _rested.Set();
            _allUp?.Invoke();
        }

        private void Handle(in Item item)
        {
            var e = item.Event;
            if (item.Orphans) Orphans();
            else if (e.Keyboard)
            {
                Turn(toMouse: false);
                if ((e.Flags & Unicode) == 0) Key(e.Vk, e.Flags);
                else if ((e.Flags & KeyUp) == 0) Type((char)e.Scan);
            }
            else
            {
                if ((e.Flags & Move) != 0) MoveBy(e.Dx, e.Dy);
                if ((e.Flags & ~Move) == 0) return;
                try { Press(e); }
                finally
                {
                    // Movement goes straight to the mouse again once the last
                    // button or wheel turn is out.
                    lock (_gate)
                        if (_mouseWaiting > 0) _mouseWaiting--;
                }
            }
        }

        private void Orphans()
        {
            var (keys, buttons) = _latched();
            EndText();
            _held = _held.Only(keys);
            Put(_held);
            SetButtons((byte)(_buttons & buttons));
        }

        /// <summary>A key going down or up.</summary>
        private void Key(ushort vk, uint flags)
        {
            int index = vk == VkReturn && (flags & Extended) != 0 ? NumpadEnter : vk;
            bool down = (flags & KeyUp) == 0;
            EndText();
            if (index > 255) return;
            if (down && !Sends(index))
            {
                TellOnce($"box-input: the box's keyboard has no key for {(VirtualKey)index}, so it is not pressed");
                return;
            }
            if (_held.Has(index) == down) return;
            _held = _held.With(index, down);
            Put(_held);
        }

        private bool Sends(int index)
        {
            var usage = LayoutKeys.UsageOf(index);
            return usage.IsKeyboard ? usage.Usage <= 0xFF && _keyCaps.CanSendKey((byte)usage.Usage)
                : usage.IsConsumer && _keyCaps.CanSendConsumer(usage.Usage);
        }

        /// <summary>The presses that type a character on the picked layout, or
        /// null when it has no key there. Caps Lock on the computer turns a
        /// letter's case around, and the keyboard's light tells it.</summary>
        private LayoutKeys.Press[] PressesOf(char c)
        {
            bool caps = ((_keyboard.Leds ?? HMKeyboardLeds.None) & HMKeyboardLeds.CapsLock) != 0;
            uint layout = KeyboardLayouts.Current;
            if (layout == KeyboardLayouts.Us)
                return UsKeys.TryGet(c, out var key)
                    ? new[] { new LayoutKeys.Press(key.Vk, key.Shift ^ (caps && char.IsAsciiLetter(c)), false) } : null;
            return LayoutKeys.Of(layout).TryGet(c, caps, out var presses) && Array.TrueForAll(presses, p => Sends(p.Vk)) ? presses : null;
        }

        /// <summary>One character: its key down, then up, after its accent's
        /// where it has one. A pair of surrogates is one character, and has no
        /// key.</summary>
        private void Type(char c)
        {
            if (char.IsHighSurrogate(c))
            {
                _high = c;
                return;
            }
            int point = char.IsLowSurrogate(c) && _high != default ? char.ConvertToUtf32(_high, c) : c;
            _high = default;
            if (point > 0xFFFF || PressesOf(c) is not { } presses)
            {
                TellOnce("box-input: a Text Block's character U+" + point.ToString("X4") + " has no key on the "
                    + KeyboardLayouts.NameOf(KeyboardLayouts.Current) + " layout, so it is left out");
                return;
            }
            _typing = true;
            foreach (var press in presses)
            {
                // A held key the text needs is let go and stays so: pressed
                // again it would type once more.
                _held = _held.With(press.Vk, false);
                var rest = _held.WithoutModifiers();
                Put(rest);
                var down = rest.With(press.Vk, true);
                if (press.Shift) down = down.With(VkLShift, true);
                if (press.AltGr) down = down.With(VkRMenu, true);
                Put(down);
                Put(rest);
            }
        }

        /// <summary>The held modifiers go down again after the text.</summary>
        private void EndText()
        {
            if (!_typing) return;
            _typing = false;
            Put(_held);
        }

        /// <summary>Gives the keyboard its whole state and waits for the
        /// report. Keys that change no usage make none (KbmHidKeyboard.
        /// Publish).</summary>
        private void Put(KeySet keys)
        {
            if (keys == _down) return;
            bool report = !keys.Usages().SetEquals(_down.Usages());
            long before = _keys.Reports;
            _keyboard.Submit(keys.A, keys.B, keys.C, keys.D, KbmCause.AllOwn);
            _down = keys;
            if (report) Await(_keys, () => _keys.Reports > before);
        }

        private void Press(in InputManager.InjectedEvent e)
        {
            uint flags = e.Flags;
            Turn(toMouse: true);
            // What moved before it goes out before it.
            AwaitMoves();
            byte buttons = _buttons;
            if ((flags & LeftDown) != 0) buttons |= 1;
            if ((flags & LeftUp) != 0) buttons &= 0xFE;
            if ((flags & RightDown) != 0) buttons |= 2;
            if ((flags & RightUp) != 0) buttons &= 0xFD;
            if ((flags & MiddleDown) != 0) buttons |= 4;
            if ((flags & MiddleUp) != 0) buttons &= 0xFB;
            // XBUTTON1 is back and XBUTTON2 forward.
            byte x = (byte)((e.Data & 3) << 3);
            if ((flags & XDown) != 0) buttons |= x;
            if ((flags & XUp) != 0) buttons &= (byte)~x;
            SetButtons(buttons);
            if ((flags & (Wheel | Tilt)) == 0) return;
            var (wheel, tilt) = Turns(e);
            int up = Detents(ref _wheelRest, wheel), right = Detents(ref _tiltRest, tilt);
            if (_mouseCaps.HasWheel) _askedWheel += up;
            if (_mouseCaps.HasPan) _askedTilt += right;
            if (up != 0) _mouse.AddWheel(up, OutputCause.Own);
            if (right != 0) _mouse.AddPan(right, OutputCause.Own);
            AwaitMoves();
        }

        /// <summary>A wheel or tilt turn and the turns the same way that wait
        /// right behind it. They go out together, so a stick that scrolls
        /// both ways at once falls no further behind than a report.</summary>
        private (int Wheel, int Tilt) Turns(InputManager.InjectedEvent e)
        {
            int wheel = 0, tilt = 0;
            void Add(in InputManager.InjectedEvent t)
            {
                if ((t.Flags & Wheel) != 0) wheel += (int)t.Data;
                if ((t.Flags & Tilt) != 0) tilt += (int)t.Data;
            }
            bool SameWay(in InputManager.InjectedEvent t) =>
                t.Flags is Wheel or Tilt && Math.Sign((int)t.Data) * Math.Sign(t.Flags == Wheel ? wheel : tilt) >= 0;
            Add(e);
            lock (_gate)
                while (_queue.TryPeek(out var next) && !next.Orphans && !next.Event.Keyboard && SameWay(next.Event))
                {
                    Add(_queue.Dequeue().Event);
                    _mouseWaiting--;
                }
            return (wheel, tilt);
        }

        private void SetButtons(byte buttons)
        {
            if (buttons == _buttons) return;
            _buttons = buttons;
            _mouse.SetButtons(buttons, KbmCause.AllOwn);
            int sends = 0;
            for (int i = 0; i < KbmDeviceCaps.WindowsMouseButtons; i++)
                if (_mouseCaps.CanSendMouseButton(i)) sends |= buttons & (1 << i);
            Await(_moves, () => _moves.Buttons == sends);
        }

        /// <summary>Whole wheel steps, since the mouse sends no parts of one.
        /// What is left over counts toward the next.</summary>
        private static int Detents(ref int rest, int data)
        {
            rest += data;
            int n = rest / WheelDelta;
            rest -= n * WheelDelta;
            return n;
        }

        private bool MovesOut()
        {
            var m = _moves.Moved;
            return m.X == Interlocked.Read(ref _askedX) && m.Y == Interlocked.Read(ref _askedY)
                && m.Wheel == _askedWheel && m.Tilt == _askedTilt;
        }

        private void AwaitMoves()
        {
            if (MovesOut() || Await(_moves, MovesOut)) return;
            // Nothing more is coming, so the count starts from what went out.
            var m = _moves.Moved;
            Interlocked.Exchange(ref _askedX, m.X);
            Interlocked.Exchange(ref _askedY, m.Y);
            _askedWheel = m.Wheel;
            _askedTilt = m.Tilt;
        }

        /// <summary>Waits until <paramref name="sent"/> holds. False when the
        /// device had nothing more to send. With a computer that is not
        /// reading, what waits is dropped: typed later, it would land in
        /// whatever is in front by then (KbmHidKeyboard.
        /// MaxQueuedFrames).</summary>
        private bool Await(WatchedSink sink, Func<bool> sent)
        {
            long from = Stopwatch.GetTimestamp();
            while (!sent())
            {
                if (_stop || Volatile.Read(ref _letGo) != 0) return false;
                if (!sink.UnderWay && Stopwatch.GetElapsedTime(from).TotalMilliseconds > IdleMs) return false;
                sink.Sent.WaitOne(5);
            }
            _lastSent = Stopwatch.GetTimestamp();
            _slow = Stopwatch.GetElapsedTime(from).TotalMilliseconds > SlowMs ? _slow + 1 : 0;
            if (_slow == SlowInARow) _line("box-input: the computer is not reading the keyboard and mouse, so what waited for them is dropped");
            if (_slow >= SlowInARow) Interlocked.Exchange(ref _letGo, 1);
            return true;
        }

        /// <summary>The pause between the two devices, when the last event
        /// went out through the other.</summary>
        private void Turn(bool toMouse)
        {
            if (_lastWasMouse == toMouse) return;
            _lastWasMouse = toMouse;
            double left = TurnMs - Stopwatch.GetElapsedTime(_lastSent).TotalMilliseconds;
            if (left > 0) Thread.Sleep((int)Math.Ceiling(left));
        }

        private void TellOnce(string line)
        {
            if (_told.Add(line)) _line(line);
        }

        /// <summary>Lets go of everything and takes no more. The devices let
        /// go of what they hold before they leave (HMControllerSink.
        /// Dispose).</summary>
        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) != 0) return;
            lock (_gate)
            {
                _stop = true;
                _queue.Clear();
            }
            _wake.Set();
            _thread.Join(1000);
            _keyboard.Dispose();
            _mouse.Dispose();
        }
    }

    /// <summary>When the box's keyboard and mouse are on the port. A device
    /// that joins or leaves takes every device off the computer for a moment
    /// (BoxGadget.Plug), so it never happens at a key press. The pair joins
    /// once a controller that is in use has something that types, clicks or
    /// moves the pointer, and no controller has come or gone for
    /// <see cref="QuietMs"/>. It then stays while the box runs, unless a
    /// controller needs the port to itself (BoxGadget.Plug): then the pair
    /// leaves, and joins again once it fits.</summary>
    internal sealed class BoxInput
    {
        /// <summary>The keyboard and the mouse: plain ones of HIDMaestro's
        /// catalog, each one HID interface with no vendor part, that together
        /// send all PadForge sends. The keyboard has every key as a bit of its
        /// own, so any number go down together, the media keys and the lock
        /// lights. The mouse has five buttons, 16-bit movement, a wheel and
        /// tilt.</summary>
        internal const string KeyboardId = "corsair-k95-rgb-platinum-xt", MouseId = "redragon-m690-pro";

        private const int ScanMs = 250, QuietMs = 3000;

        // The pair's keys are a Keyboard + Mouse slot's of a slot PadForge
        // does not have, one past its last (BoxPorts.IsKeyboardMouseHalf).
        private static readonly string s_keyboardKey = KeyboardMouseVirtualController.IdentityKeyFor(InputManager.MaxPads, keyboard: true),
            s_mouseKey = KeyboardMouseVirtualController.IdentityKeyFor(InputManager.MaxPads, keyboard: false);

        private readonly Func<InputManager> _engine;
        private readonly Func<int, PadViewModel> _pad;
        private readonly Action<string> _line;
        private readonly object _lock = new();
        private System.Windows.Threading.DispatcherTimer _scan;

        // Under _lock.
        private BoxTyping _typing;
        private HMContext _context;
        private bool _making, _gone, _closed;

        // The model thread's own.
        private int _controllers, _refusedAt;
        private long _quietSince;
        private ulong _slots;
        private volatile bool _refused;
        private string _lastRefusal;

        // Gives the words for the port's last refusal, which Make writes
        // before _refused. Null for a pair that failed another way.
        private volatile Func<string> _refusedWords;

        /// <summary><paramref name="engine"/> gives PadForge's engine,
        /// <paramref name="pad"/> the page's view of a slot, and
        /// <paramref name="line"/> takes the log's lines.</summary>
        public BoxInput(Func<InputManager> engine, Func<int, PadViewModel> pad, Action<string> line)
        {
            _engine = engine;
            _pad = pad;
            _line = line;
        }

        /// <summary>Whether <paramref name="identityKey"/> is one of the
        /// pair's.</summary>
        internal static bool Owns(string identityKey) => identityKey == s_keyboardKey || identityKey == s_mouseKey;

        /// <summary>The model thread, once the engine has started.</summary>
        public void Start()
        {
            if (BoxPorts.Gadget is BoxGadget gadget) gadget.YieldedPort = Yielded;
            _quietSince = Environment.TickCount64;
            InputManager.SentForTest = events => Volatile.Read(ref _typing)?.Feed(events);
            SettingsManager.ActiveProfileChanged += LetGoOfOrphans;
            _scan = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ScanMs) };
            _scan.Tick += (_, _) => Scan();
            _scan.Start();
        }

        private void LetGoOfOrphans() => Volatile.Read(ref _typing)?.LetGoOfOrphans();

        /// <summary>Everything the pair held is up, since the computer lost it
        /// or stopped reading it. A Toggle Key or a Toggle Mouse Button that
        /// was on goes off with it, so that the next press holds its key again
        /// and does not only turn the toggle off. Nothing goes down again by
        /// itself: the computer may have just started and wait for a
        /// password. On the thread that sends, so the model's thread turns
        /// them off, as it does when a macro is turned off (MacroItem.cs,
        /// ClearVolatileLatches).</summary>
        private void AllUp() => _scan?.Dispatcher.BeginInvoke(new Action(() => TogglesOff(_engine())));

        /// <summary>Turns off each toggle of a key or a mouse button in the
        /// macros of <paramref name="engine"/>.</summary>
        internal static void TogglesOff(InputManager engine)
        {
            foreach (var macros in engine?.MacroSnapshots ?? Array.Empty<MacroItem[]>())
                foreach (var macro in macros ?? Array.Empty<MacroItem>())
                    foreach (var action in macro?.Actions.ToArray() ?? Array.Empty<MacroAction>())
                        if (action != null) action.KeyToggleLatched = action.MouseToggleLatched = false;
        }

        /// <summary>The computer's link to <paramref name="port"/> went down.
        /// True when the port is the pair's, whose keys are then let go. Runs
        /// under the port's lock, so it only passes the word on.</summary>
        internal bool OnLinkDown(int port)
        {
            if (port < (BoxPorts.Gadget?.Ports ?? int.MaxValue)) return false;
            Volatile.Read(ref _typing)?.LetGo();
            return true;
        }

        private void Scan()
        {
            ulong slots = 0;
            for (int i = 0; i < InputManager.MaxPads; i++)
                if (SettingsManager.SlotCreated[i] && SettingsManager.SlotEnabled[i]) slots |= 1UL << i;
            if ((_slots & ~slots) != 0) LetGoOfOrphans();
            _slots = slots;

            var engine = _engine();
            var controllers = engine?.GetVirtualControllers();
            var set = new HashCode();
            ulong sending = 0;
            for (int i = 0; controllers != null && i < controllers.Length && i < InputManager.MaxPads; i++)
            {
                if (controllers[i] is not { IsConnected: true } c) continue;
                set.Add(i);
                set.Add(RuntimeHelpers.GetHashCode(c));
                if ((slots >> i & 1) != 0 && Sends(engine, i)) sending |= 1UL << i;
            }
            int now = set.ToHashCode();
            if (now != _controllers)
            {
                _controllers = now;
                _quietSince = Environment.TickCount64;
            }
            TellPads(_refused && _refusedAt == now ? sending : 0);
            if (sending == 0 || Environment.TickCount64 - _quietSince < QuietMs) return;
            // The port refused the pair beside these controllers.
            if (_refused && _refusedAt == now) return;
            lock (_lock)
            {
                if (_typing != null || _making || _closed) return;
                _making = true;
                _gone = false;
            }
            _refused = false;
            _refusedAt = now;
            Task.Run(Make);
        }

        /// <summary>Tells each slot what keeps the keys, text and mouse input
        /// of its macros and menus from the computer. The slots in
        /// <paramref name="held"/> have such a step and a controller beside
        /// which the port refused the pair, and nothing keeps the others'. The
        /// words are read at each scan, so they follow the interface's
        /// language.</summary>
        private void TellPads(ulong held)
        {
            string words = held != 0 && _refusedWords is { } say ? say() : "";
            for (int i = 0; i < InputManager.MaxPads; i++)
                _pad(i)?.TakeKeysHeldNote((held >> i & 1) != 0 ? words : "");
        }

        /// <summary>The words for a refusal (PlatformWords), read in the
        /// interface's language each time they are asked. An Xbox controller
        /// on USB has the port to itself, and a PlayStation or Nintendo one
        /// leaves room for the pair. Any other refusal comes from another
        /// preset that shares with nothing, or from devices that take every
        /// endpoint. The words then name the change of preset that makes room,
        /// where one does (CableRoom).</summary>
        private Func<string> WordsForRefusal()
        {
            if (BoxPorts.Gadget is BoxGadget { HeldAloneBy: string id }
                && HMaestroProfileCatalog.GetProfileById(id) is { } profile && HMaestroProfileCatalog.IsXboxProfile(profile))
                return () => Strings.Get("Box_KeysHeld_Xbox");
            var change = CableRoom.ForKeys(_engine());
            return () => change == null ? Strings.Get("Box_KeysHeld_NoRoom")
                : string.Format(Strings.Get("Box_KeysHeld_Fits_Format"), CableRoom.Label(change.Slot), CableRoom.Name(change));
        }

        /// <summary>Whether <paramref name="slot"/> has something that sends a
        /// key, text, a click, a wheel turn or pointer movement: a macro's step
        /// of the types PadForge's assistant lists as its keys and mouse
        /// (AssistantScan.cs 24-38), a Text Block, a Cycle Tap List with such a
        /// step, or a menu cell's key (InputManager.CollectMenuDirectOutputs).
        /// The four steps that place the pointer send nothing here, since they
        /// need the computer's screen. A macro or a menu that is off counts
        /// too, so switching it on in a game plugs nothing in.</summary>
        internal static bool Sends(InputManager engine, int slot)
        {
            foreach (var macro in engine.MacroSnapshots[slot] ?? Array.Empty<MacroItem>())
                if (macro?.Actions != null)
                    foreach (var action in macro.Actions)
                        if (action != null && Sends(action)) return true;
            var menus = SettingsManager.SlotMappingSets?[slot]?.Menus;
            if (menus != null)
                foreach (var menu in menus)
                    if (menu?.Items != null)
                        foreach (var cell in menu.Items)
                            if (cell != null && cell.VirtualKey > 0) return true;
            return false;
        }

        private static bool Sends(MacroAction action)
        {
            switch (action.Type)
            {
                case MacroActionType.KeyPress:
                case MacroActionType.KeyRelease:
                case MacroActionType.ToggleKey:
                case MacroActionType.RepeatKeyWhileHeld:
                case MacroActionType.TextBlock:
                case MacroActionType.MouseMove:
                case MacroActionType.MouseNudge:
                case MacroActionType.MouseButtonPress:
                case MacroActionType.MouseButtonRelease:
                case MacroActionType.ToggleMouseButton:
                case MacroActionType.MouseScroll:
                case MacroActionType.MouseWheelTap:
                case MacroActionType.ToggleWheel:
                    return true;
                case MacroActionType.CycleTapList:
                    foreach (var step in action.ParsedCycleSteps ?? Array.Empty<CycleStepPart[]>())
                        foreach (var part in step)
                            if (part.Kind is 'K' or 'M' or 'W' or 'H') return true;
                    return false;
                default:
                    return false;
            }
        }

        /// <summary>The keys and buttons PadForge's latches hold: a Toggle
        /// Key, a Toggle Mouse Button and a menu cell's key
        /// (InputManager._latchedKeysDown and _latchedMouseButtonsDown). The
        /// poll thread changes them, so a read that meets a change starts
        /// over.</summary>
        private (KeySet, byte) Latched()
        {
            for (int again = 0; again < 5; again++)
            {
                var keys = default(KeySet);
                byte buttons = 0;
                try
                {
                    if (_engine() is { } engine)
                    {
                        foreach (ushort vk in engine._latchedKeysDown)
                            if (vk < 256) keys = keys.With(vk, true);
                        foreach (var button in engine._latchedMouseButtonsDown) buttons |= (byte)(1 << (int)button);
                    }
                    return (keys, buttons);
                }
                catch (InvalidOperationException) { }
            }
            return default;
        }

        /// <summary>Presents the pair, off the model thread: a create waits for
        /// the computer to take the device.</summary>
        private void Make()
        {
            HMContext context = null;
            HMController keyboard = null, mouse = null;
            BoxTyping typing = null;
            try
            {
                bool high = BoxPorts.Gadget is BoxGadget { HighSpeed: true };
                HMProfile keys = Model(KeyboardId, high), moves = Model(MouseId, high);
                BoxTyping.Rehearse(KbmDeviceCaps.For(keys), KbmDeviceCaps.For(moves));
                context = new HMContext(HMBackend.Usbip);
                keyboard = context.CreateController(keys, s_keyboardKey);
                mouse = context.CreateController(moves, s_mouseKey);
                typing = new BoxTyping(new HMControllerSink(keyboard), KbmDeviceCaps.For(keys), KeyboardId,
                    new HMControllerSink(mouse), KbmDeviceCaps.For(moves), MouseId, Latched, _line, AllUp);
                lock (_lock)
                    if (!_gone && !_closed)
                    {
                        _typing = typing;
                        _context = context;
                        typing = null;
                        context = null;
                    }
                if (context == null)
                {
                    WarmQueue();
                    _line("box-input: a keyboard and a mouse are on the port for the keys, text and mouse steps of macros and menus");
                }
                _lastRefusal = null;
            }
            catch (HMResourceInUseException e)
            {
                _refusedWords = WordsForRefusal();
                _refused = true;
                if (e.Message != _lastRefusal)
                    _line("box-input: no keyboard and mouse on the port, so macros and menus send no keys, text or mouse steps. " + e.Message);
                _lastRefusal = e.Message;
            }
            catch (Exception e)
            {
                _refusedWords = null;
                _refused = true;
                _line("box-input: the keyboard and mouse could not be made: " + e.GetType().Name + ": " + e.Message);
            }
            finally
            {
                try { typing?.Dispose(); } catch { }
                try { context?.Dispose(); } catch { }
                lock (_lock) _making = false;
            }
        }

        /// <summary>Sends the release of a key that is not down through
        /// PadForge's queue, its sending thread and its gate, which changes
        /// nothing. The code on that way is compiled by it, where the first
        /// press of a run waited for that and went down late.</summary>
        private static void WarmQueue()
        {
            const ushort noKey = 0xFF;
            var (vk, scan, flags) = InputManager.MacroKeyEvent(noKey, keyUp: true);
            InputManager.QueueKeyboardOutput(vk, scan, flags, OutputCause.Own);
        }

        /// <summary>One of the pair's models, at the speed of the devices on
        /// the port, which holds devices of one speed (BoxGadget.Refusal). A
        /// DualSense and its audio are a high-speed device, and the two models
        /// are full-speed ones, so beside it they take a high-speed form, as
        /// HIDMaestro's own pin gives (UsbPresentation.cs, Derive). Their
        /// reports are the same.</summary>
        private static HMProfile Model(string id, bool high)
        {
            var profile = HMaestroProfileCatalog.GetProfileById(id)
                ?? throw new InvalidOperationException("HIDMaestro's catalog has no " + id + ".");
            if (!high) return profile;
            var inner = profile.Inner.Clone();
            inner.UsbConfiguration = new UsbConfigurationSpec { BusSpeed = "high" };
            inner.ForgetCompiled();
            return new HMProfile(inner);
        }

        /// <summary>The pair left the port for a controller. Called outside the
        /// port's locks, on the thread that made the controller.</summary>
        private void Yielded()
        {
            BoxTyping typing;
            HMContext context;
            lock (_lock)
            {
                _gone = true;
                typing = _typing;
                context = _context;
                _typing = null;
                _context = null;
            }
            _line("box-input: the keyboard and mouse for macros and menus left the port, since the new controller cannot share it with them");
            if (typing != null) Task.Run(() => End(typing, context));
        }

        /// <summary>Lets go of everything, takes both devices off the port in
        /// one start of the bridge, then ends them.</summary>
        private static void End(BoxTyping typing, HMContext context)
        {
            try
            {
                typing?.LetGoNow();
                (BoxPorts.Gadget as BoxGadget)?.UnplugPair();
            }
            catch { }
            try { typing?.Dispose(); } catch { }
            try { context?.Dispose(); } catch { }
        }

        /// <summary>The box's close, once the engine has stopped and let go of
        /// what it held.</summary>
        public void Close()
        {
            _scan?.Stop();
            SettingsManager.ActiveProfileChanged -= LetGoOfOrphans;
            InputManager.SentForTest = null;
            BoxTyping typing;
            HMContext context;
            lock (_lock)
            {
                _closed = true;
                typing = _typing;
                context = _context;
                _typing = null;
                _context = null;
            }
            End(typing, context);
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>What keeps the keys, text and mouse input of the slot's
        /// macros and menus from the computer, in the interface's language, or
        /// empty while nothing does (BoxInput). PadForge types on the PC it
        /// runs on and has no such line. The page shows it over the editor in
        /// the section of the macros and menus.</summary>
        public string KeysHeldNote { get; private set; } = "";

        /// <summary>Takes the line and raises the change. It is display state,
        /// not a setting, so it is raised inside the scope that keeps such
        /// writes from marking the settings dirty.</summary>
        internal void TakeKeysHeldNote(string words)
        {
            if (string.Equals(KeysHeldNote, words, StringComparison.Ordinal)) return;
            KeysHeldNote = words;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(KeysHeldNote)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
