// CoreCheck --keys SDL_LIBRARY: what the box's own keyboard and mouse send for
// what PadForge hands SendInput (model/shims/BoxInput.cs). It presents
// nothing. The two devices' reports go to a recorder, and a reader made from
// the HID Usage Tables' keyboard page (1.5, section 10) turns them back into
// what a computer with a US layout would type, apart from the box's own
// tables.
//
// Text goes the whole way of a Text Block: PadForge's SendTextInput, its
// queue, its gate and its send (InputManager.Step4b.EvaluateMacros.cs). Keys
// go through MacroKeyEvent, which every key step and menu cell uses. Returns 0
// when all of it holds, else 7.
using System.Diagnostics;
using System.Reflection;
using System.Text;
using BoxModel;
using HIDMaestro;
using PadForge.Common;
using PadForge.Common.Input;

static class KeysCheck
{
    const uint KeyUp = 0x0002, Unicode = 0x0004;
    const uint Move = 0x0001, LeftDown = 0x0002, LeftUp = 0x0004, RightDown = 0x0008, RightUp = 0x0010, MiddleDown = 0x0020,
        MiddleUp = 0x0040, XDown = 0x0080, XUp = 0x0100, Wheel = 0x0800, Tilt = 0x1000;

    static int s_failed;
    static readonly List<string> s_lines = new();

    static void Expect(string what, bool holds, string saw)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "PASS " : "FAIL ") + what + ": " + saw);
    }

    /// <summary>One device's reports, each with its time.</summary>
    sealed class Recorder : IKbmHidSink
    {
        public readonly List<(long At, HMKeyModifiers Modifiers, HMKey[] Keys)> Keyboard = new();
        public readonly List<(long At, ushort[] Usages)> Consumer = new();
        public readonly List<(long At, HMMouseState State)> Mouse = new();
        /// <summary>How long a report waits, as for a computer that is not
        /// reading.</summary>
        public volatile int HoldMs;
        HMKeyboardLeds? _leds;

        void Hold()
        {
            // A report interval, as the computer reads the endpoint.
            Thread.Sleep(HoldMs > 0 ? HoldMs : 1);
        }

        public void SubmitKeyboard(HMKeyModifiers modifiers, HMKey[] keys)
        {
            Hold();
            lock (Keyboard) Keyboard.Add((Stopwatch.GetTimestamp(), modifiers, keys));
        }

        public void SubmitConsumer(ushort[] usages)
        {
            Hold();
            lock (Consumer) Consumer.Add((Stopwatch.GetTimestamp(), usages));
        }

        public void SubmitMouse(in HMMouseState state)
        {
            Hold();
            lock (Mouse) Mouse.Add((Stopwatch.GetTimestamp(), state));
        }

        public HMKeyboardLeds? KeyboardLeds => _leds;
        public event Action<HMKeyboardLeds> KeyboardLedsChanged;

        public void SetLeds(HMKeyboardLeds leds)
        {
            _leds = leds;
            KeyboardLedsChanged?.Invoke(leds);
        }

        public void Clear()
        {
            lock (Keyboard) Keyboard.Clear();
            lock (Consumer) Consumer.Clear();
            lock (Mouse) Mouse.Clear();
        }

        public int Count
        {
            get { lock (Keyboard) lock (Consumer) lock (Mouse) return Keyboard.Count + Consumer.Count + Mouse.Count; }
        }

        public void Dispose() { }
    }

    // The keyboard page's character usages on a US keyboard, 0x1E to 0x38.
    const string Plain = "1234567890\n\0\0\t -=[]\\\0;'`,./", Shifted = "!@#$%^&*()\n\0\0\t _+{}|\0:\"~<>?";

    static char CharOf(int usage, bool shift, bool caps)
    {
        if (usage is >= 0x04 and <= 0x1D) return (char)((shift ^ caps ? 'A' : 'a') + usage - 0x04);
        if (usage is >= 0x1E and <= 0x38) return (shift ? Shifted : Plain)[usage - 0x1E];
        return default;
    }

    /// <summary>What a computer types from the reports: a character for each
    /// key that goes down, under the modifiers of its report.</summary>
    static string Typed(Recorder r, bool caps = false)
    {
        var text = new StringBuilder();
        var down = new HashSet<int>();
        lock (r.Keyboard)
            foreach (var (_, modifiers, keys) in r.Keyboard)
            {
                bool shift = (modifiers & (HMKeyModifiers.LeftShift | HMKeyModifiers.RightShift)) != 0;
                bool other = (modifiers & ~(HMKeyModifiers.LeftShift | HMKeyModifiers.RightShift)) != 0;
                foreach (var k in keys)
                    if (!down.Contains((int)k))
                    {
                        char c = CharOf((int)k, shift, caps);
                        text.Append(other || c == default ? $"<{(modifiers != 0 ? modifiers + "+" : "")}{(int)k:X2}>" : c);
                    }
                down = keys.Select(k => (int)k).ToHashSet();
            }
        return text.ToString();
    }

    static string Reports(Recorder r)
    {
        lock (r.Keyboard)
            return string.Join(" ", r.Keyboard.Select(k => "[" + (k.Modifiers == 0 ? "" : k.Modifiers + (k.Keys.Length > 0 ? "+" : ""))
                + string.Join(",", k.Keys.Select(x => ((int)x).ToString("X2"))) + "]"));
    }

    static string Moves(Recorder r)
    {
        lock (r.Mouse)
            return string.Join(" ", r.Mouse.Select(m => $"[{(uint)m.State.Buttons:X} {m.State.X},{m.State.Y} {m.State.Wheel},{m.State.Pan}]"));
    }

    /// <summary>Waits for the first report, then until none has come for a
    /// quarter of a second. The first of all can take longer than that on a
    /// busy board, while its code compiles.</summary>
    static void Settle(params Recorder[] recorders)
    {
        var clock = Stopwatch.StartNew();
        while (recorders.Sum(r => r.Count) == 0 && clock.Elapsed < TimeSpan.FromSeconds(3)) Thread.Sleep(5);
        Rest(recorders);
    }

    static void Rest(params Recorder[] recorders)
    {
        int before = -1, now = recorders.Sum(r => r.Count);
        var clock = Stopwatch.StartNew();
        while (now != before && clock.Elapsed < TimeSpan.FromSeconds(10))
        {
            before = now;
            Thread.Sleep(250);
            now = recorders.Sum(r => r.Count);
        }
    }

    static InputManager.InjectedEvent Key(int vk, bool up)
    {
        var (out_, scan, flags) = InputManager.MacroKeyEvent((ushort)vk, up);
        return new InputManager.InjectedEvent(true, out_, scan, flags, 0, 0, 0);
    }

    static InputManager.InjectedEvent Mouse(uint flags, int dx = 0, int dy = 0, int data = 0) => new(false, 0, 0, flags, dx, dy, (uint)data);

    static object Member(string name) => typeof(InputManager).GetMember(name, BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Public).Single();

    /// <summary>A Text Block's text, through PadForge's own sender, queue and
    /// drain.</summary>
    static void Text(string text)
    {
        // The macro's cause, which EvaluateMacros sets before each macro.
        ((FieldInfo)Member("_currentMacroCause")).SetValue(null, OutputCause.Own);
        ((MethodInfo)Member("SendTextInput")).Invoke(null, new object[] { text, 0, text.Length });
        InputManager.FlushPendingInput();
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --keys SDL_LIBRARY");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, l => { if (!l.StartsWith("DIAG", StringComparison.Ordinal)) Console.WriteLine(l); }, _ => { });

        var keyboardModel = HMaestroProfileCatalog.GetProfileById(BoxInput.KeyboardId);
        var mouseModel = HMaestroProfileCatalog.GetProfileById(BoxInput.MouseId);
        var keyCaps = KbmDeviceCaps.For(keyboardModel);
        var mouseCaps = KbmDeviceCaps.For(mouseModel);
        Expect("the keyboard", keyCaps is { HasKeyboard: true, HasKeyboardLeds: true, NKeyRollover: true, HasConsumer: true },
            BoxInput.KeyboardId + ", lights " + keyCaps?.HasKeyboardLeds + ", every key its own bit " + keyCaps?.NKeyRollover + ", media keys " + keyCaps?.HasConsumer);
        Expect("the mouse", mouseCaps is { HasMouse: true, HasWheel: true, HasPan: true, MouseButtonCount: 5 },
            BoxInput.MouseId + ", buttons " + mouseCaps?.MouseButtonCount + ", wheel " + mouseCaps?.HasWheel + ", tilt " + mouseCaps?.HasPan);

        long began = Stopwatch.GetTimestamp();
        BoxTyping.Rehearse(keyCaps, mouseCaps);
        Console.WriteLine($"     the rehearsal took {Stopwatch.GetElapsedTime(began).TotalMilliseconds:F0} ms");
        Recorder k = new(), m = new();
        (KeySet Keys, byte Buttons) latched = default;
        InputManager engine = null;
        var typing = new BoxTyping(k, keyCaps, BoxInput.KeyboardId, m, mouseCaps, BoxInput.MouseId, () => latched, l => { lock (s_lines) s_lines.Add(l); },
            () => BoxInput.TogglesOff(engine));
        InputManager.SentForTest = typing.Feed;
        void Clear()
        {
            Rest(k, m);
            k.Clear();
            m.Clear();
            lock (s_lines) s_lines.Clear();
        }
        string Lines()
        {
            lock (s_lines) return string.Join(" | ", s_lines);
        }

        // Text.
        string all = new(Enumerable.Range(0x20, 95).Select(i => (char)i).ToArray());
        // The pair is there long before a first press.
        Thread.Sleep(1500);
        Expect("nothing pressed when the pair comes", k.Keyboard.All(r => r.Modifiers == 0 && r.Keys.Length == 0) && m.Mouse.All(r => r.State.Buttons == 0 && r.State.X == 0 && r.State.Y == 0 && r.State.Wheel == 0 && r.State.Pan == 0),
            Reports(k) + " " + Moves(m));
        Clear();
        long asked = Stopwatch.GetTimestamp();
        Text(all);
        Settle(k);
        string typed = Typed(k);
        Expect("the 95 characters of a US keyboard, in order", typed == all,
            typed + (k.Keyboard.Count == 0 ? "" : $", the first after {Stopwatch.GetElapsedTime(asked, k.Keyboard[0].At).TotalMilliseconds:F0} ms") + " " + Lines());
        Expect("each let go before the next", k.Keyboard.Count == 190 && k.Keyboard.Where((_, i) => i % 2 == 1).All(r => r.Modifiers == 0 && r.Keys.Length == 0),
            k.Keyboard.Count + " reports");
        Clear();
        const string sentence = "Hello, World! It's 5:30 & \"OK\"?\r\nAAaa  ++\tEnd";
        Text(sentence);
        Settle(k);
        typed = Typed(k);
        Expect("capitals, punctuation, doubled letters, Enter and Tab", typed == sentence.Replace("\r\n", "\n"), typed.Replace("\n", "<Enter>").Replace("\t", "<Tab>"));
        Clear();
        string odd = "a" + (char)0xE9 + "b" + char.ConvertFromUtf32(0x1F600) + "c" + (char)0xE9 + "d";
        Text(odd);
        Settle(k);
        Expect("characters with no key are left out, each told once", Typed(k) == "abcd" && s_lines.Count == 2 && Lines().Contains("U+00E9") && Lines().Contains("U+1F600"),
            Typed(k) + ", " + Lines());
        Clear();
        k.SetLeds(HMKeyboardLeds.CapsLock);
        Text("aB1!");
        Settle(k);
        Expect("text while the computer's Caps Lock is on", Typed(k, caps: true) == "aB1!", Reports(k));
        k.SetLeds(HMKeyboardLeds.None);
        Clear();
        typing.Feed(new[] { Key(0xA0, false), Key(0xA2, false) });
        Text("a1");
        typing.Feed(new[] { Key(0xA2, true), Key(0xA0, true) });
        Settle(k);
        Expect("text while a macro holds Shift and Ctrl", Reports(k) == "[LeftShift] [LeftControl, LeftShift] [] [04] [] [1E] [] [LeftControl, LeftShift] [LeftShift] []", Reports(k));
        Clear();
        typing.Feed(new[] { Key('A', false) });
        Text("ab");
        typing.Feed(new[] { Key('A', true) });
        Settle(k);
        Expect("text with a key the macro holds", Reports(k) == "[04] [] [04] [] [05] []", Reports(k));
        Clear();

        // Keys.
        typing.Feed(new[] { Key(0x0D, false), Key(0x0D, true), Key(0x88, false), Key(0x88, true), Key(0x25, false), Key(0x25, true), Key(0xA5, false), Key(0xA5, true) });
        Settle(k);
        Expect("Enter, the number pad's Enter, Left and Right Alt", Reports(k) == "[28] [] [58] [] [50] [] [RightAlt] []", Reports(k));
        Clear();
        typing.Feed("QWERTYUIO".Select(c => Key(c, false)).ToArray());
        Settle(k);
        Expect("nine keys held together", k.Keyboard[^1].Keys.Length == 9, Reports(k));
        typing.Feed("QWERTYUIO".Select(c => Key(c, true)).ToArray());
        Clear();
        typing.Feed(new[] { Key(0xAF, false), Key(0xAF, true) });
        Settle(k);
        Expect("Volume Up", k.Consumer.Count == 2 && k.Consumer[0].Usages is [0xE9] && k.Consumer[1].Usages.Length == 0,
            string.Join(" ", k.Consumer.Select(c => "[" + string.Join(",", c.Usages.Select(u => u.ToString("X"))) + "]")));
        Clear();
        // A chord through PadForge's queue and its send, which ends in the
        // shim's SendInput. The shim answers how many events were taken. Of an
        // answer that is too small PadForge makes a refusal: it gives the
        // releases again ten times a second, and taps Ctrl before one of Alt.
        foreach (var (vk, up) in new[] { (0xA4, false), (0x09, false), (0x09, true), (0xA4, true) })
        {
            var (out_, scan, flags) = InputManager.MacroKeyEvent((ushort)vk, up);
            InputManager.QueueKeyboardOutput(out_, scan, flags, OutputCause.Own);
        }
        InputManager.FlushPendingInput();
        Settle(k);
        Expect("Alt and Tab, once and with nothing beside them", Reports(k) == "[LeftAlt] [LeftAlt+2B] [LeftAlt] []", Reports(k));
        Expect("PadForge's sender rests after them", InputManager.InjectorParkMs == Timeout.Infinite, "it waits " + InputManager.InjectorParkMs + " ms");
        Clear();
        InputManager.FlushPendingInput();
        Rest(k);
        Expect("no key is given again", k.Count == 0, Reports(k));
        Clear();
        var none = new List<string>();
        int sent = 0;
        foreach (int vk in Enum.GetValues<VirtualKey>().Select(v => (int)v).Where(v => v > 6 && v < 256).Distinct())
        {
            int before = k.Count;
            typing.Feed(new[] { Key(vk, false), Key(vk, true) });
            var clock = Stopwatch.StartNew();
            while (k.Count < before + 2 && clock.ElapsedMilliseconds < 200) Thread.Sleep(1);
            if (k.Count == before + 2) sent++;
            else none.Add(((VirtualKey)vk).ToString());
        }
        // The Keyboard + Mouse slot's own default, for comparison.
        var hp = KbmDeviceCaps.For(HMaestroProfileCatalog.GetProfileById("hp-usb-keyboard"));
        int hpMisses = Enum.GetValues<VirtualKey>().Select(v => (int)v).Where(v => v > 6 && v < 256).Distinct()
            .Count(v => !(KbmHidKeyMap.Nominal(v) is { IsKeyboard: true } u && hp.CanSendKey((byte)u.Usage)));
        Console.WriteLine("     of the same keys, hp-usb-keyboard has none for " + hpMisses);
        Expect("every key PadForge names but its unsendable ones", sent > 0 && none.All(n => KbmHidKeyMap.Nominal((int)Enum.Parse<VirtualKey>(n)).IsNone),
            sent + " sent, not " + string.Join(", ", none));
        Clear();

        // The mouse.
        typing.Feed(new[] { Mouse(Move, 5, -3), Mouse(LeftDown), Mouse(Move, 10, 0), Mouse(Move, 1, 1), Mouse(LeftUp), Mouse(Move, 7, 7) });
        Settle(m);
        var mouse = m.Mouse.Select(x => x.State).ToList();
        int press = mouse.FindIndex(s => s.Buttons == HMMouseButtons.Left), lift = mouse.FindLastIndex(s => s.Buttons == HMMouseButtons.Left) + 1;
        Expect("a drag starts and ends where PadForge moved it", press > 0 && mouse.Take(press).Sum(s => s.X) == 5 && mouse.Take(press).Sum(s => s.Y) == -3
            && mouse[press].X == 0 && mouse.Skip(press).Take(lift - press).Sum(s => s.X) == 11 && mouse[lift].X == 0 && mouse.Skip(lift).Sum(s => s.X) == 7, Moves(m));
        Clear();
        typing.Feed(new[] { Mouse(RightDown), Mouse(RightUp), Mouse(MiddleDown), Mouse(MiddleUp), Mouse(XDown, data: 1), Mouse(XUp, data: 1), Mouse(XDown, data: 2), Mouse(XUp, data: 2) });
        Settle(m);
        Expect("right, middle, back and forward", string.Join(" ", m.Mouse.Select(x => (uint)x.State.Buttons)) == "2 0 4 0 8 0 16 0", Moves(m));
        Clear();
        typing.Feed(new[] { Mouse(Wheel, data: 60), Mouse(Wheel, data: 60), Mouse(Wheel, data: -120), Mouse(Tilt, data: 120), Mouse(Tilt, data: -240) });
        Settle(m);
        Expect("the wheel and the tilt, in whole steps", string.Join(" ", m.Mouse.Select(x => (int)x.State.Wheel).Where(w => w != 0)) == "1 -1"
            && string.Join(" ", m.Mouse.Select(x => (int)x.State.Pan).Where(p => p != 0)) == "1 -2", Moves(m));
        Clear();
        // MOUSEEVENTF_ABSOLUTE and VIRTUALDESK: a place on the screen of the
        // computer PadForge runs on, in parts of 65535.
        typing.Feed(new[] { Mouse(Move | 0x8000 | 0x4000, 30000, 20000), Mouse(LeftDown), Mouse(Move | 0x8000 | 0x4000, 100, 100), Mouse(LeftUp), Mouse(Move, 1, 0) });
        Settle(m);
        Expect("a place on a screen moves nothing", Moves(m) == "[1 0,0 0,0] [0 0,0 0,0] [0 1,0 0,0]", Moves(m));
        Clear();
        for (int i = 0; i < 200; i++)
        {
            typing.Feed(new[] { Mouse(Wheel, data: 120) });
            typing.Feed(new[] { Mouse(Tilt, data: -120) });
            Thread.Sleep(1);
        }
        long fed = Stopwatch.GetTimestamp();
        Settle(m);
        double behind = Stopwatch.GetElapsedTime(fed, m.Mouse[^1].At).TotalMilliseconds;
        Expect("a wheel that turns both ways a thousand times a second keeps up", m.Mouse.Sum(x => x.State.Wheel) == 200 && m.Mouse.Sum(x => x.State.Pan) == -200 && behind < 50,
            m.Mouse.Sum(x => x.State.Wheel) + " up and " + m.Mouse.Sum(x => x.State.Pan) + $" across in {m.Mouse.Count} reports, the last {behind:F1} ms after the last turn");
        Clear();
        typing.Feed(new[] { Key(0xA2, false), Mouse(LeftDown), Mouse(LeftUp), Key(0xA2, true) });
        Settle(k, m);
        double lead = Stopwatch.GetElapsedTime(k.Keyboard[0].At, m.Mouse[0].At).TotalMilliseconds, tail = Stopwatch.GetElapsedTime(m.Mouse[^1].At, k.Keyboard[^1].At).TotalMilliseconds;
        Expect("Ctrl is down around a click", k.Keyboard.Count == 2 && m.Mouse.Count == 2 && lead >= 3 && tail >= 3, $"down {lead:F1} ms before it, up {tail:F1} ms after it");
        Clear();
        Text(new string('a', 300));
        for (int i = 0; i < 20; i++)
        {
            typing.Feed(new[] { Mouse(Move, 1, 0) });
            Thread.Sleep(2);
        }
        int during = k.Keyboard.Count, moved = m.Mouse.Sum(x => x.State.X);
        Expect("the pointer moves while a long text is typed", during < 600 && moved >= 19, moved + " of 20 counts out while " + during + " of 600 key reports were");
        Clear();

        // Letting go.
        latched = (default(KeySet).With('B', true), 2);
        typing.Feed(new[] { Key('A', false), Key('B', false), Mouse(LeftDown), Mouse(RightDown) });
        typing.LetGoOfOrphans();
        Settle(k, m);
        Expect("a slot that goes lets go of what PadForge no longer holds", k.Keyboard[^1].Keys is [(HMKey)0x05] && m.Mouse[^1].State.Buttons == HMMouseButtons.Right,
            Reports(k) + " " + Moves(m));
        typing.LetGo();
        Settle(k, m);
        Expect("a lost link lets go of everything", k.Keyboard[^1].Keys.Length == 0 && m.Mouse[^1].State.Buttons == 0, Reports(k) + " " + Moves(m));
        latched = default;
        Clear();
        // A macro's Toggle Key that is on when the link drops: A turns it on
        // and off. The engine makes its passes between the presses too.
        SettingsManager.UserSettings = new SettingsCollection();
        SettingsManager.UserDevices = new DeviceCollection();
        engine = new InputManager();
        var macro = new PadForge.ViewModels.MacroItem
        {
            PadIndex = 0,
            IsEnabled = true,
            TriggerSource = PadForge.ViewModels.MacroTriggerSource.OutputController,
            TriggerButtons = PadForge.Engine.Gamepad.A,
            TriggerMode = PadForge.ViewModels.MacroTriggerMode.OnPress,
            RepeatMode = PadForge.ViewModels.MacroRepeatMode.Once,
        };
        macro.Actions.Add(new PadForge.ViewModels.MacroAction { Type = PadForge.ViewModels.MacroActionType.ToggleKey, KeyCode = 'W' });
        engine.MacroSnapshots[0] = new[] { macro };
        engine.WorkOutOutputCauses();       // the press is a person's, so no gate holds the key
        void Pass(ushort buttons = 0)
        {
            var pad = new PadForge.Engine.Gamepad { Buttons = buttons };
            engine.BeginLatchWants();
            engine.EvaluateSlotMacros(ref pad, engine.MacroSnapshots[0]);
            engine.ReconcileLatchedKeys();
            InputManager.FlushPendingInput();
        }
        void PressA()
        {
            Pass(PadForge.Engine.Gamepad.A);
            Pass();
            Settle(k);
        }
        Pass();
        PressA();
        typing.LetGo();
        Settle(k, m);
        Pass();
        PressA();
        PressA();
        string toggled = Reports(k);
        while (toggled.Contains("[] []")) toggled = toggled.Replace("[] []", "[]");     // no key, said twice
        while (toggled.StartsWith("[] ")) toggled = toggled[3..];       // and once more before the first press
        Expect("a Toggle Key that a lost link let go holds its key again at the next press", toggled == "[1A] [] [1A] []", Reports(k));
        Clear();
        k.HoldMs = 300;
        Text("one slow report drops nothing");
        Thread.Sleep(150);
        k.HoldMs = 0;
        Settle(k);
        Expect("one slow report drops nothing", Typed(k) == "one slow report drops nothing" && s_lines.Count == 0, Typed(k) + " " + Lines());
        Clear();
        k.HoldMs = 400;
        Text("this text waits for a computer that is not reading");
        Thread.Sleep(2500);
        k.HoldMs = 0;
        Settle(k);
        Expect("a computer that is not reading gets none of what waited", Typed(k).Length <= 2 && k.Keyboard[^1].Keys.Length == 0 && s_lines.Count == 1, Reports(k) + " " + Lines());
        Clear();
        Text("ok");
        Settle(k);
        Expect("and takes text again once it reads", Typed(k) == "ok", Reports(k));
        Clear();

        // The computer's keyboard layout (KeyboardLayouts.cs). Which key types
        // what is printed on each country's board, and is written out here
        // apart from the box's own tables.
        string folder = Directory.CreateTempSubdirectory("keyscheck").FullName;
        Environment.SetEnvironmentVariable(PadForge.Services.SettingsService.BenchSettingsFileVariable, Path.Combine(folder, "PadForge.xml"));
        string kept = Path.Combine(folder, "keyboard-layout.json");
        foreach (var (id, name, text, capsLock, reports) in new[]
        {
            ("040C040C", "French", "aA1\u00E9\u00EA@!", false,
                "[14] [] [LeftShift+14] [] [LeftShift+1E] [] [1F] [] [2F] [] [08] [] [RightAlt+27] [] [38] []"),
            ("040C040C", "French", "a1\u00E9", true,
                "[LeftShift+14] [] [1E] [] [LeftShift+1F] []"),
            ("04070407", "German", "zy\u00DF\u20AC\u00E9", false,
                "[1C] [] [1D] [] [2D] [] [RightAlt+08] [] [2E] [] [08] []"),
            ("040A040A", "Spanish", "\u00F1\u00BF\u00E1", false,
                "[33] [] [LeftShift+2E] [] [34] [] [04] []"),
            ("08090809", "United Kingdom", "\u00A3\"@#\\", false,
                "[LeftShift+20] [] [LeftShift+1F] [] [LeftShift+34] [] [31] [] [64] []"),
            ("04190419", "Russian", "\u0434\u0430.", false,
                "[0F] [] [09] [] [38] []"),
            ("04100410", "Italian", "5\u20AC", false,
                "[22] [] [RightAlt+08] []"),
            ("08070807", "Swiss German", "\u00DC", false,
                "[30] [] [LeftShift+18] []"),
            ("08070807", "Swiss German", "\u00DC", true,
                "[2F] []"),
        })
        {
            KeyboardLayouts.Pick(id);
            k.SetLeds(capsLock ? HMKeyboardLeds.CapsLock : HMKeyboardLeds.None);
            Text(text);
            Settle(k);
            Expect("a Text Block on the " + name + " layout" + (capsLock ? " with Caps Lock on" : ""), Reports(k) == reports, Reports(k) + " " + Lines());
            Clear();
        }
        k.SetLeds(HMKeyboardLeds.None);
        KeyboardLayouts.Pick("04190419");
        Text("\u0434\u00E9\u0430");
        Settle(k);
        Expect("a character the picked layout has no key for is left out and told", Reports(k) == "[0F] [] [09] []" && Lines().Contains("U+00E9") && Lines().Contains("Russian"),
            Reports(k) + " " + Lines());
        Clear();
        KeyboardLayouts.Pick("040C040C");
        typing.Feed(new[] { Key('A', false), Key('A', true), Key('W', false), Key('W', true), Key(0x0D, false), Key(0x0D, true) });
        Settle(k);
        Expect("mapped keys on the French layout", Reports(k) == "[14] [] [1D] [] [28] []", Reports(k));
        Clear();
        typing.Feed(new[] { Key('A', false) });
        Settle(k);
        KeyboardLayouts.Pick("04090409");
        typing.Feed(new[] { Key('A', true) });
        Settle(k);
        Expect("a key held while the layout changes is let go", Reports(k) == "[14] []", Reports(k));
        Clear();
        KeyboardLayouts.Pick("040C040C");
        KeyboardLayouts.Load();
        Expect("the pick is kept", KeyboardLayouts.Current == 0x040C040C, File.ReadAllText(kept));
        KeyboardLayouts.Pick("nonsense");
        Expect("an id that is no layout's changes nothing", KeyboardLayouts.Current == 0x040C040C, KeyboardLayouts.NameOf(KeyboardLayouts.Current));
        File.WriteAllText(kept, "{ \"Layout\": \"12345678\" }");
        KeyboardLayouts.Load();
        uint unknown = KeyboardLayouts.Current;
        KeyboardLayouts.Pick("040C040C");
        File.WriteAllText(kept, "no JSON");
        KeyboardLayouts.Load();
        Expect("a file with no layout of these leaves the US one", unknown == KeyboardLayouts.Us && KeyboardLayouts.Current == KeyboardLayouts.Us,
            unknown.ToString("X8") + " " + KeyboardLayouts.Current.ToString("X8"));
        Text(all);
        Settle(k);
        Expect("the US layout again", Typed(k) == all && Lines() == "", Typed(k) + " " + Lines());
        int apart = 0, keysSeen = 0;
        foreach (var layout in KeyboardLayouts.All)
        {
            KeyboardLayouts.Pick(KeyboardLayouts.IdOf(layout.Handle));
            if (KeyboardLayouts.Current != layout.Handle) apart++;
            else if (layout.Handle != KeyboardLayouts.Us && LayoutKeys.Of(layout.Handle).TryGet(' ', false, out var space) && space is [{ Vk: 0x20 }]) keysSeen++;
        }
        KeyboardLayouts.Pick(KeyboardLayouts.IdOf(KeyboardLayouts.Us));
        Expect("the shim takes every layout of the list", apart == 0 && keysSeen == KeyboardLayouts.All.Length - 1, KeyboardLayouts.All.Length + " layouts, " + apart + " refused");
        Environment.SetEnvironmentVariable(PadForge.Services.SettingsService.BenchSettingsFileVariable, null);
        Directory.Delete(folder, true);
        typing.Dispose();
        InputManager.SentForTest = null;
        Console.WriteLine(s_failed == 0 ? "RESULT keys: all hold" : "RESULT keys: " + s_failed + " failed");
        return s_failed == 0 ? 0 : 7;
    }
}
