// CoreCheck --pads: who has the controllers, the box's screen or the PCs and
// the console they play on (model/screen/ScreenPads.cs).
//
// PadForge's own pass reads made-up controllers here
// (InputManager.UpdateInputStates), on a made-up clock of one millisecond a
// pass. What a mapping, the USB port or a linked PC gets of a controller is the
// state that pass publishes, so each case holds that state against the buttons
// that are really down.
using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Engine.Menus;
using PadForge.Engine.RemoteLink;
using PadForge.Services;

static class PadsCheck
{
    const int A = 0, B = 1, View = 6, Menu = 7, Guide = 10;

    static long s_now = 1_000_000;
    static InputManager s_engine;
    static ScreenPads s_pads;
    static readonly HashSet<Guid> s_browsers = new();
    static int s_failed, s_wakes;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "UpdateInputStates")]
    static extern void ReadDevices(InputManager engine);

    /// <summary>So many passes of the input loop: Step 2 and the keyboard's
    /// tick, a millisecond each.</summary>
    static void Pass(int times = 1)
    {
        for (int i = 0; i < times; i++)
        {
            s_now++;
            ReadDevices(s_engine);
            s_engine.TickOnScreenKeyboard();
        }
    }

    /// <summary>So many milliseconds in which the screen wants the
    /// controllers.</summary>
    static void Held(int ms)
    {
        for (int i = 0; i < ms; i++)
        {
            if (i % 100 == 0) s_pads.Hold();
            Pass();
        }
    }

    /// <summary>The presses the page got since the last call.</summary>
    static string Heard()
    {
        var all = new List<PadKey>();
        while (s_pads.TryTake(out var key)) all.Add(key);
        return all.Count == 0 ? "nothing" : string.Join(" ", all);
    }

    static string Shows(CustomInputState s)
    {
        if (s == null) return "no state";
        var all = new List<string>();
        for (int i = 0; i < s.Buttons.Length; i++) if (s.Buttons[i]) all.Add(i.ToString());
        if (s.Povs[0] >= 0) all.Add("hat " + s.Povs[0]);
        if (s.Axis[0] != 32768 || s.Axis[1] != 32768) all.Add("stick");
        return all.Count == 0 ? "rest" : string.Join(" ", all);
    }

    /// <summary>What everything else gets of a controller.</summary>
    static string Others(UserDevice ud) => Shows(ud.InputState);

    static UserDevice Plug(Pad pad, int type = InputDeviceType.Gamepad) => Plug((ISdlInputDevice)pad, type);

    static UserDevice Plug(ISdlInputDevice device, int type = InputDeviceType.Gamepad)
    {
        var ud = new UserDevice { InstanceGuid = Guid.NewGuid(), CapType = type, CapButtonCount = 22, CapAxeCount = 6, IsOnline = true, Device = device };
        lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(ud);
        return ud;
    }

    static void Unplug(params UserDevice[] all)
    {
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in all) SettingsManager.UserDevices.Items.Remove(ud);
    }

    internal static int Run()
    {
        SetUpCheck.Layouts();
        typeof(MenuClock).GetProperty("Source", BindingFlags.NonPublic | BindingFlags.Static).SetValue(null, () => s_now);
        SettingsManager.UserSettings = new SettingsCollection();
        SettingsManager.UserDevices = new DeviceCollection();
        SettingsManager.SlotCreated = new bool[InputManager.MaxPads];
        s_engine = Engine();
        s_pads = new ScreenPads(() => s_engine, s_browsers.Contains, () => s_wakes++);

        TheHold();
        Directions();
        ComingAndGoing();
        TheLease();
        LeftAlone();
        CameByThemselves();
        ThePlayersKeyboard();
        WhichAreMapped();
        TheKeyboard();
        TheDisplaysKeyboard();
        ANewEngine();
        Watching();
        TheMotionServer();
        WhoHasThem();
        ADecksRumble();
        AFingerOnThePad();
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static InputManager Engine() => new() { OnScreenKeyboardOutputOverride = new NoKeys() };

    /// <summary>The box cannot place the computer's pointer, so a finger on a
    /// touchpad must not take the pointer from the stick. Every starter that
    /// moves a mouse gives the row to both.</summary>
    static void AFingerOnThePad()
    {
        var ud = Plug(new Pad());
        string guid = ud.InstanceGuid.ToString();
        var read = typeof(InputManager).GetMethod("MapInputToKbmRaw", BindingFlags.NonPublic | BindingFlags.Static);
        int seen = 0;
        foreach (var starter in StarterProfileCatalog.All)
        {
            if (starter.OutputType != VirtualControllerType.KeyboardMouse) continue;
            var set = starter.Build().SlotMappingSets[0];
            var rows = set.Rows.Where(r => r.Target == "KbmMouseX" && r.LayerMask == "Base").ToArray();
            if (rows.Length == 0 || !rows[0].Sources.Any(s => s.Descriptor.Contains(" Pointer X"))) continue;
            seen++;
            int axis = rows[0].Sources.Any(s => s.Descriptor.Contains("LeftStick")) ? 0 : 3;
            int Moved(bool finger)
            {
                var state = new CustomInputState { Touchpads = [new TouchpadInputState(1)] };
                foreach (int i in (int[])[0, 1, 3, 4]) state.Axis[i] = 32768;
                state.Axis[axis] = 65535;
                state.Touchpads[0].FingerDown[0] = finger;
                state.Touchpads[0].FingerX[0] = state.Touchpads[0].FingerY[0] = 0.5f;
                return ((KbmRawState)read.Invoke(null, [state, new PadSetting(), set, guid, 0])).MouseDeltaX;
            }
            int alone = Moved(false), held = Moved(true);
            Is($"{starter.Key}: the stick moves the pointer, and it does so with a finger on the pad", alone > 0 && held == alone ? "so" : $"{alone}, then {held}", "so");
        }
        Is("starters that move a pointer", seen > 0);
        Unplug(ud);
    }

    /// <summary>A computer sets a rumble on the virtual Steam Deck and plays a
    /// haptic over it, and then its cable is pulled (PortLink.StopMotors). The
    /// haptic's end must not bring the rumble back. The controller here has
    /// what the decode needs, its lock and its motors, and no port.</summary>
    static void ADecksRumble()
    {
        byte[] rumble = [0xEB, 9, 0, 0, 0, 0, 0x40, 0, 0x20], tick = [0xEA, 13, 1, 1, 4, 2, 0, 0, 0, 0];
        foreach (bool stops in new[] { false, true })
        {
            var vc = (HMaestroVirtualController)RuntimeHelpers.GetUninitializedObject(typeof(HMaestroVirtualController));
            typeof(HMaestroVirtualController).GetField("_deckLock", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(vc, new object());
            vc.RegisterFeedbackCallback(0, null);
            string Motors() => vc.Motors.LeftMotorSpeed + " and " + vc.Motors.RightMotorSpeed;
            vc.DecodeDeckFeature(rumble, vc.Motors);
            Is("the Deck's rumble is on", Motors(), "16384 and 8192");
            vc.DecodeDeckFeature(tick, vc.Motors);
            if (stops) PortLink.EndDeckRumble(vc, vc.Motors);
            Thread.Sleep(300);
            for (int n = 0; !stops && n < 50 && Motors() != "16384 and 8192"; n++) Thread.Sleep(100);
            Is(stops ? "the cable's end stops it, also when the haptic is over" : "a haptic's end gives the motors back to it",
                Motors(), stops ? "0 and 0" : "16384 and 8192");
        }
    }

    static void TheHold()
    {
        var pad = new Pad();
        var ud = Plug(pad);
        pad.Down(A);
        Pass(2);
        Is("a controller nobody holds", Others(ud), "0");
        int asked = 0;
        Action count = () => asked++;
        PadForge.Services.UiWake.Attach(count);
        pad.Up(A);
        Held(5);
        pad.Down(A);
        Held(5);
        Is("the screen holds it: everything else sees it at rest", Others(ud), "rest");
        Is("its real state stays readable", Shows(ud.ReadInputState), "0");
        Is("the page hears the press once", Heard(), "Accept");
        Is("and the screen's thread was woken", s_wakes == 1);
        Is("the engine does not idle meanwhile", s_engine.ScreenHolds);
        Is("PadForge's pass was asked for at once", asked == 1);
        s_pads.LetGo();
        Pass(3);
        Is("let go with a button down: it stays silent", Others(ud), "rest");
        Is("and the engine may idle again", !s_engine.ScreenHolds && InputManager.AutomationPass == null);
        Is("which PadForge's pass was asked to see to", asked == 2);
        PadForge.Services.UiWake.Detach(count);
        pad.Up(A);
        Pass(2);
        pad.Down(A);
        Pass(2);
        Is("until it is released and pressed again", Others(ud), "0");
        Is("the page heard none of that", Heard(), "nothing");

        // The two buttons that open the menu are down when it opens.
        pad.Down(View, Menu);
        Held(5);
        Is("held with three buttons down: rest", Others(ud), "rest");
        Held(3000);
        Is("what was down before counts for nothing", Heard(), "nothing");
        pad.Up(A, View, Menu);
        Held(5);
        pad.Down(B);
        Held(5);
        pad.Up(B);
        Held(5);
        Is("the next press counts", Heard(), "Back");
        pad.Down(View, Menu);
        Held(990);
        Is("View and Menu for less than a second", Heard(), "nothing");
        Held(4000);
        Is("for longer: once", Heard(), "Both");
        pad.Up(Menu);
        Held(500);
        pad.Down(Menu);
        Held(900);
        Is("again for less than a second", Heard(), "nothing");
        pad.Up(View, Menu);
        Held(5);
        pad.Down(A);
        Held(5);
        s_pads.Settle();
        Held(5);
        pad.Up(A);
        Held(5);
        pad.Down(A);
        Held(5);
        Is("a new page: the press that opened it is over, the next one counts", Heard(), "Accept Accept");
        pad.Up(A);
        s_pads.LetGo();
        Pass(2);
        Is("let go with nothing down: its own state at once", ReferenceEquals(ud.InputState, ud.ReadInputState));
        Unplug(ud);
    }

    static void Directions()
    {
        var pad = new Pad();
        var ud = Plug(pad);
        Held(5);
        pad.Hat = 18000;
        Held(379);
        Is("the D-pad: a step", Heard(), "Down");
        Held(2);
        Is("the first repeat after 380 ms", Heard(), "Down");
        Held(270);
        Is("then one every 90 ms", Heard(), "Down Down Down");
        pad.Hat = 13500;
        Held(300);
        Is("a corner of the D-pad goes on with the direction before", Heard().Replace("Down", "").Trim(), "");
        pad.Hat = 9000;
        Held(5);
        Is("another direction: its own step", Heard(), "Right");
        pad.Hat = -1;
        Held(5);
        pad.Hat = 31500;
        Held(5);
        Is("a corner from rest is up or down", Heard(), "Up");
        pad.Hat = -1;
        Held(5);

        pad.Stick(0, 0.45);
        Held(500);
        Is("a stick pushed less than half", Heard(), "nothing");
        pad.Stick(0, 0.6);
        Held(5);
        pad.Stick(0, 0.4);
        Held(5);
        pad.Stick(0, 0.6);
        Held(5);
        Is("past half: one step, and none more while it wavers", Heard(), "Down");
        pad.Stick(0, 0.3);
        Held(5);
        pad.Stick(0, -1);
        Held(5);
        Is("back and the other way", Heard(), "Up");
        for (int i = 0; i < 40; i++)
        {
            pad.Stick(i % 2 == 0 ? 0.72 : 0.68, i % 2 == 0 ? -0.68 : -0.72);
            Held(5);
        }
        Is("between two directions it does not jump", Heard(), "nothing");
        pad.Stick(1, -0.2);
        Held(5);
        Is("a turn of the stick to the side", Heard(), "Right");
        s_pads.Settle();
        Held(2000);
        Is("a new page: a stick that stays pushed says nothing", Heard(), "nothing");
        pad.Stick(0, 0);
        Held(5);
        pad.Stick(-1, 0);
        Held(5);
        Is("until it was let go", Heard(), "Left");
        pad.Stick(0, 0);
        s_pads.LetGo();
        Pass(2);
        Unplug(ud);
    }

    static void ComingAndGoing()
    {
        var first = new Pad();
        var ud = Plug(first);
        Held(5);
        var second = new Pad();
        second.Down(A);
        var later = Plug(second);
        Held(3);
        Is("a controller that connects while a page is up is held too", Others(later), "rest");
        Held(500);
        Is("the button that woke it counts for nothing", Heard(), "nothing");
        second.Up(A);
        Held(5);
        second.Down(A);
        first.Down(B);
        Held(5);
        Is("both move the page", string.Join(" ", Heard().Split(' ').Order()), "Accept Back");
        second.Up(A);
        first.Up(B);
        Held(5);

        second.Gone = true;
        Held(1000);
        later.IsOnline = true;
        second.Gone = false;
        second.Down(A);
        Held(3);
        Is("one that was away for a second is held again", Others(later), "rest");
        Held(100);
        Is("and the button that woke it counts for nothing", Heard(), "nothing");
        second.Up(A);
        s_pads.LetGo();
        Pass(400);
        Is("nothing is held in the end", Others(later) + ", " + Others(ud), "rest, rest");
        second.Down(A);
        Pass(2);
        Is("and a press gets through", Others(later), "0");
        Unplug(ud, later);
    }

    static void TheLease()
    {
        var pad = new Pad();
        var ud = Plug(pad);
        int calls = 0;
        InputManager.AutomationPass = (_, _, _) => calls++;
        var before = InputManager.AutomationPass;
        s_pads.Hold();
        pad.Down(A);
        Pass(499);
        Is("a screen that says nothing for 499 ms still holds", Others(ud), "rest");
        Is("a hook that was there before is called too", calls == 499);
        pad.Up(A);
        Pass(3);
        pad.Down(A);
        Pass(2);
        Is("after half a second the controllers are free", Others(ud), "0");
        Is("the engine may idle, and the hook from before is back", !s_engine.ScreenHolds && InputManager.AutomationPass == before);
        Held(3);
        Is("the screen can ask again", Others(ud), "rest");
        s_pads.LetGo();
        s_pads.Hold();
        Pass(1);
        Is("one that lets go and asks at once keeps them", s_engine.ScreenHolds);

        // PadForge's watcher for programs puts its hook in the place of the
        // one that is there (AutomationWatch.Publish).
        int later = 0;
        Action<UserDevice[], int, InputManager.AutomationPassRun> watcher = (_, _, _) => later++;
        InputManager.AutomationPass = watcher;
        Held(5);
        pad.Down(B);
        Held(595);
        Is("a hook that was put in its place: the hold goes on", Others(ud), "rest");
        Is("the page hears a press all the same", Heard(), "Back");
        Is("and the other hook misses no pass", later == 600);
        InputManager.AutomationPass = watcher;
        s_pads.LetGo();
        Pass(1);
        Is("again, and the page closes: the controllers are free", !s_engine.ScreenHolds && InputManager.AutomationPass == watcher);
        InputManager.AutomationPass = null;
        pad.Up(A, B);
        Pass(3);

        Held(5);
        pad.Down(A);
        Held(5);
        s_pads.LetGo();
        Is("a page that is gone hears nothing", Heard(), "nothing");
        Pass(1);
        pad.Up(A);
        Held(5);
        Is("and the next one nothing from before", Heard(), "nothing");
        s_pads.LetGo();
        Pass(2);
        Unplug(ud);
    }

    static void LeftAlone()
    {
        Pad raw = new(), phone = new(), mouse = new();
        var wheel = Plug(raw, InputDeviceType.Joystick);
        var browser = Plug(phone);
        var pointer = Plug(mouse, InputDeviceType.Mouse);
        s_browsers.Add(browser.InstanceGuid);
        var peer = new RemotePeerDevice(new RemotePeerDeviceInfo { PeerFingerprintHex = new string('a', 64), PeerLocalDeviceId = "pad", NumAxes = 6, NumButtons = 22, NumHats = 1 });
        var remote = Plug(peer);
        var web = new WebControllerDevice("check-1", "A Phone");
        var guest = Plug(web);
        Held(5);
        web.UpdateButton(A, true);
        raw.Down(A);
        phone.Down(A);
        mouse.Down(A);
        Held(5);
        Is("a joystick without a gamepad's layout goes on", Others(wheel), "0");
        Is("a mouse goes on", Others(pointer), "0");
        Is("the pad of a browser that watches a PC goes on", Others(browser), "0");
        Is("a linked PC's controller goes on", !s_engine.OnScreenKeyboardMasks(remote.InstanceGuid));
        Is("a browser at the Web Controller goes on", Others(guest).StartsWith('0'));
        Is("none of them moves a page", Heard(), "nothing");
        s_pads.LetGo();
        Pass(2);
        Unplug(wheel, browser, pointer, remote, guest);
        StopIsNoInput();
    }

    /// <summary>A recording and the page (RowsButton.cs,
    /// PageRoot.Recording.cs). The click on Stop is an input only when it comes
    /// from a mouse of a linked PC, and it counts as that click only while the
    /// page's pointer is on the button. The page is asked for its pointer and
    /// its keys only while a recording runs that can hear a linked PC's.</summary>
    static void StopIsNoInput()
    {
        static CustomInputState Buttons(bool left)
        {
            var state = new CustomInputState();
            state.Buttons[0] = left;
            return state;
        }
        static UserDevice Linked(int type) => Plug(new RemotePeerDevice(new RemotePeerDeviceInfo
            { PeerFingerprintHex = new string('b', 64), PeerLocalDeviceId = "d" + type, NumButtons = 5 }), type);
        static string Asks() => (RecordingNow.Clicks ? "mouse" : "") + (RecordingNow.Keys ? "keys" : "");
        int told = 0;
        var changed = RecordingNow.Changed;
        RecordingNow.Changed = () => told++;
        UserDevice own = Plug(new Pad(), InputDeviceType.Mouse), typed = Plug(new Pad(), InputDeviceType.Keyboard);
        own.InputState = Buttons(true);
        using (new RecordedWheel([own, typed]))
        {
            Is("a recording of the box's own mouse and keyboard asks the page for nothing", Asks() + told, "0");
            RowsButton.Pointed = true;
            Is("a click of a mouse at the box is recorded", !RecordedClick.IsOnAButtonOf(null));
        }
        Is("the page's word goes with the recording", !RowsButton.Pointed);

        UserDevice far = Linked(InputDeviceType.Mouse), farTyped = Linked(InputDeviceType.Keyboard);
        far.InputState = Buttons(true);
        Is("nothing is asked while nothing records", Asks() + told, "0");
        using (new RecordedWheel([own, typed])) Is("a linked PC's mouse moves the page's pointer, whatever is recorded", Asks() + told, "mouse1");
        Is("until the recording ends", Asks() + told, "2");
        using (new RecordedWheel([farTyped, far], _ => false)) Is("a recording that hears no key asks for none", Asks(), "mouse");
        var first = new RecordedWheel([far]);
        using (new RecordedWheel([farTyped]))
        {
            first.Dispose();
            Is("a linked PC's keyboard types into the page too", Asks(), "mousekeys");
            bool[] held = new bool[5];
            RowsButton.Pointed = true;
            Is("a linked PC's click on Stop is not recorded", RecordedClick.IsOnAButtonOf(null) && RecordedClick.Is(far, RecordedClick.Button, null));
            RecordedClick.TakeOut(far, held, far.InputState.Buttons, typed);
            Is("  it counts as held", held[0]);
            RecordedClick.TakeOut(far, held, Buttons(false).Buttons, typed);
            Is("  until it is up", !held[0]);
            RowsButton.Pointed = false;
            RecordedClick.TakeOut(far, held, far.InputState.Buttons, typed);
            Is("its click anywhere else is recorded", !held[0] && !RecordedClick.IsOnAButtonOf(null));
        }
        far.IsOnline = false;
        using (new RecordedWheel([own])) Is("a mouse that has gone moves no pointer", Asks(), "");
        RecordingNow.Changed = changed;
        Unplug(own, typed, far, farTyped);
    }

    /// <summary>The box connects to every Bluetooth controller of some kinds
    /// that advertises near it, so anybody near can bring one. Such a controller
    /// moves the pages once it is assigned to a virtual controller, in any
    /// profile.</summary>
    static void CameByThemselves()
    {
        Pad guitar = new(), pro = new(), cable = new();
        var first = Plug(guitar);
        first.DevicePath = "12:34:56:78:9A:BC";
        var second = Plug(pro);
        (second.VendorId, second.ProdId) = (0x057E, 0x2069);
        var wired = Plug(cable);
        (wired.VendorId, wired.ProdId, wired.DevicePath) = (0x057E, 0x2069, "/dev/hidraw3");

        PadGlance Look()
        {
            var most = PadGlance.Nothing;
            for (int i = 0; i < 1500; i += 50)
            {
                Pass(50);
                var now = s_pads.Glance();
                if (now > most) most = now;
            }
            return most;
        }

        // What is down at the first look counts for nothing.
        Look();
        guitar.Down(View, Menu);
        pro.Down(View, Menu);
        Is("two controllers that came by themselves do not call the screen", Look().ToString(), "Nothing");
        guitar.Up(View, Menu);
        pro.Up(View, Menu);
        Held(5);
        guitar.Down(A);
        pro.Down(A);
        Held(5);
        Is("nor do they move a page", Heard() + " " + s_pads.Count(), "nothing 1");
        Is("and the first page can name one that waits", s_pads.Waits() == first.ResolvedName);
        Is("what plays with them goes on", Others(first) + " " + Others(second), "0 0");
        cable.Down(B);
        Held(5);
        Is("one with a cable moves it", Heard() + " " + Others(wired), "Back rest");
        guitar.Up(A);
        pro.Up(A);
        cable.Up(B);
        // The second one has its virtual controller in another profile.
        var there = Assign(first);
        var other = new ProfileData { Entries = [new ProfileEntry { InstanceGuid = second.InstanceGuid, MapTo = 1 }] };
        SettingsManager.Profiles.Add(other);
        // The engine looks four times a second who has a slot.
        Thread.Sleep(300);
        Held(5);
        guitar.Down(A);
        pro.Down(B);
        Held(5);
        Is("once they are assigned they do too", string.Join(" ", Heard().Split(' ').Order()) + " " + s_pads.Count(), "Accept Back 3");
        Is("and none waits", s_pads.Waits() ?? "none", "none");
        Is("and play nothing meanwhile", Others(first) + " " + Others(second), "rest rest");
        guitar.Up(A);
        pro.Up(B);
        s_pads.LetGo();
        Look();
        guitar.Down(View, Menu);
        Is("and call the screen", Look().ToString(), "Both");
        guitar.Up(View, Menu);
        // The screen makes its list of controllers anew once a second, and the
        // next check counts its own.
        Pass(1000);
        Free(there);
        SettingsManager.Profiles.Remove(other);
        Unplug(first, second, wired);
        Thread.Sleep(300);
    }

    static UserSetting Assign(UserDevice ud)
    {
        var one = new UserSetting { InstanceGuid = ud.InstanceGuid, MapTo = 1 };
        lock (SettingsManager.UserSettings.SyncRoot) SettingsManager.UserSettings.Items.Add(one);
        return one;
    }

    static void Free(params UserSetting[] all)
    {
        lock (SettingsManager.UserSettings.SyncRoot)
            foreach (var one in all) SettingsManager.UserSettings.Items.Remove(one);
    }

    /// <summary>A keyboard that is assigned to a virtual controller works the
    /// pages while the screen has the controllers, so it does nothing else
    /// then.</summary>
    static void ThePlayersKeyboard()
    {
        Pad mine = new(), free = new(), analog = new();
        var player = Plug(mine, InputDeviceType.Keyboard);
        var typist = Plug(free, InputDeviceType.Keyboard);
        var deep = Plug(analog, InputDeviceType.AnalogKeyboard);
        var there = new[] { Assign(player), Assign(deep) };
        // The engine looks four times a second who has a slot.
        Thread.Sleep(300);
        mine.Down(A);
        Pass(2);
        Is("a keyboard plays while others have the controllers", Others(player), "0");
        mine.Up(A);
        Held(5);
        foreach (var each in new[] { mine, free, analog }) each.Down(A);
        Held(5);
        Is("the screen has them: the player's keyboard is at rest", Others(player), "rest");
        Is("and so is an analog one", Others(deep), "rest");
        Is("one that is not assigned goes on", Others(typist), "0");
        Is("none of them is a controller on the page", Heard() + " " + s_pads.Count(), "nothing 0");
        s_pads.LetGo();
        Pass(3);
        Is("let go with a key down: it stays silent", Others(player), "rest");
        mine.Up(A);
        Pass(2);
        mine.Down(A);
        Pass(2);
        Is("until it is pressed again", Others(player), "0");
        Free(there);
        Unplug(player, typist, deep);
        Thread.Sleep(300);
    }

    /// <summary>Which of the box's keyboards work the pages as controllers do
    /// (BoxKeys.Mapped).</summary>
    static void WhichAreMapped()
    {
        const int all = -99, one = 0x10001, two = 0x10005, late = 0x10009;
        UserDevice Keys(int handle, ushort product = 0)
        {
            var keys = new SdlKeyboardWrapper();
            keys.Open(new RawInputListener.DeviceInfo { Handle = handle, Name = "Keyboard", DevicePath = "check://" + handle, VendorId = 0x31E3, ProductId = product });
            return Plug(keys, InputDeviceType.Keyboard);
        }
        static string Which() => string.Join(" ", new[] { ("one", one), ("two", two), ("late", late) }.Where(k => BoxKeys.Mapped().Has(k.Item2)).Select(k => k.Item1));
        UserDevice merged = Keys(all), first = Keys(one, 0x1210), second = Keys(two, 0x1310);
        Is("no keyboard is assigned", Which(), "");
        var set = Assign(first);
        Is("one is, and one that has just come may be that one, plugged in again", Which(), "one late");
        first.IsOnline = false;
        Is("also once the first is gone", Which(), "one late");
        merged.IsOnline = second.IsOnline = false;
        Is("a stopped engine plays with none", Which(), "");
        first.IsOnline = merged.IsOnline = second.IsOnline = true;
        Free(set);
        set = Assign(merged);
        Is("the merged keyboard is every one", Which(), "one two late");
        Free(set);
        var deep = Plug(new AnalogKeyboardDevice(new AnalogKeyboardCandidate { Info = new() { VendorId = 0x31E3, ProductId = 0x1310 }, IdentityKey = "check" }), InputDeviceType.AnalogKeyboard);
        set = Assign(deep);
        Is("an analog keyboard is the keyboard it also is", Which(), "two late");
        Free(set);
        Is("no mouse is", !BoxKeys.Mapped().Mouse);
        var mouse = new SdlMouseWrapper();
        mouse.Open(new RawInputListener.DeviceInfo { Handle = 0x10011, Name = "Mouse", DevicePath = "check://mouse" });
        var pointer = Plug(mouse, InputDeviceType.Mouse);
        set = Assign(pointer);
        Is("an assigned mouse", BoxKeys.Mapped().Mouse && Which() == "");
        Free(set);
        Unplug(merged, first, second, deep, pointer);
    }

    /// <summary>The on-screen keyboard of the box's display
    /// (ScreenKeys.cs) reads a controller through PadForge's own reading of a
    /// keyboard menu's controls.</summary>
    static void TheDisplaysKeyboard()
    {
        var pad = new Pad();
        var ud = Plug(pad);
        void Tap(params int[] buttons)
        {
            pad.Down(buttons);
            Held(10);
            pad.Up(buttons);
            Held(10);
        }
        Held(5);
        pad.Down(A);
        Held(5);
        Is("the press that opens a page with a keyboard", Heard(), "Accept");
        int woken = 0;
        var keys = new ScreenKeys("", false, 64, () => woken++);
        s_pads.Type(keys);
        Held(700);
        Is("types nothing while it stays down", keys.Text, "");
        pad.Up(A);
        Held(10);
        Tap(A);
        pad.Hat = 9000;
        Held(10);
        pad.Hat = -1;
        Held(10);
        Tap(A);
        pad.Stick(0, 1);
        Held(10);
        pad.Stick(0, 0);
        Held(10);
        Tap(A);
        Is("then each press types: first q, one to the right, one down", keys.Text, "qws");
        Is("the display was woken each time, and everything else sees the controller at rest", woken is > 4 and < 20 && Others(ud) == "rest");
        Tap(2);
        Tap(3);
        Is("the left button wipes, the upper one is a space", keys.Text, "qw ");
        Tap(4);
        Tap(2);
        Tap(5);
        Is("the shoulders move the caret", keys.Text, "q ");
        Is("no page hears any of it", Heard(), "nothing");
        pad.Down(B);
        Held(10);
        Is("the right button ends it", keys.End == ScreenKeysEnd.Canceled);
        s_pads.Type(null);
        Held(300);
        Is("and the page after it does not hear that", Heard(), "nothing");
        pad.Up(B);
        Held(10);
        Tap(B);
        Is("but the next press", Heard(), "Back");
        keys.Resume();
        s_pads.Type(keys);
        Held(10);

        // Others get the controllers for a while, and View and Menu call them
        // back.
        s_pads.LetGo();
        Pass(3);
        Is("others have the controllers", Others(ud) == "rest" && !s_engine.ScreenHolds);
        pad.Down(View, Menu);
        Pass(1000);
        Held(200);
        pad.Up(View, Menu);
        Held(10);
        Is("what called them back is not Done", keys.End == ScreenKeysEnd.Open && keys.Text == "q ");
        var second = new Pad();
        second.Down(A);
        var late = Plug(second);
        Held(10);
        second.Up(A);
        Held(10);
        Is("the press that connects another controller types nothing", keys.Text, "q ");
        second.Down(A);
        Held(10);
        second.Up(A);
        Held(10);
        Is("its next one does", keys.Text, "q s");
        Unplug(late);
        Tap(Menu);
        Is("Menu is Done", keys.End == ScreenKeysEnd.Done);
        s_pads.Type(null);
        s_pads.LetGo();
        Pass(3);
        Heard();
        Unplug(ud);
    }

    /// <summary>PadForge's On-Screen Keyboard has no window on the box: its
    /// Opens With opens nothing there, and the controller goes on playing.
    /// Where it has one it reads a held controller all the same, so its Opens
    /// With works under a page.</summary>
    static void TheKeyboard()
    {
        const int Slot = 2;
        var pad = new Pad();
        var ud = Plug(pad);
        lock (SettingsManager.UserSettings.SyncRoot)
            SettingsManager.UserSettings.Items.Add(new UserSetting { InstanceGuid = ud.InstanceGuid, MapTo = Slot });
        var set = new MappingSet();
        var keyboard = KeyboardMenuDefaults.Create(1, "Keyboard");
        keyboard.Suggestions = false;
        KeyboardMenuDefaults.SetOpenInput(keyboard, new KeyboardInput("Gamepad ButtonGuide"));
        set.Menus.Add(keyboard);
        var was = SettingsManager.SlotMappingSets[Slot];
        SettingsManager.SlotMappingSets[Slot] = set;
        SettingsManager.SlotCreated[Slot] = true;
        // An engine finds the slots of a controller four times a second by the
        // system's clock, and at its first pass.
        s_engine = Engine();
        bool Open() => s_engine.OnScreenKeyboardOwner.MenuId == 1;
        void Tap(Action<int> pass)
        {
            pad.Down(Guide);
            pass(20);
            pad.Up(Guide);
            pass(20);
        }

        Pass(50);
        Tap(Pass);
        pad.Down(A);
        Pass(3);
        Is("a keyboard that nobody sees does not open", !Open());
        Is("and the controller plays on", Others(ud), A.ToString());
        pad.Up(A);
        Pass(3);
        PadForge.Views.OnScreenKeyboardWindow.Shows = true;
        Tap(Pass);
        Is("PadForge's keyboard opens by itself", Open());
        Held(3);
        Is("the screen takes the controllers: it closes", !Open());
        pad.Down(A);
        Held(3);
        Is("and the controller is held", Others(ud), "rest");
        pad.Up(A);
        Held(3);
        Tap(Held);
        Is("it does not stay open under a page", !Open());
        pad.Down(B);
        Held(3);
        Is("and does not let the controller go", Others(ud), "rest");
        pad.Up(B);
        Held(3);
        Is("the page hears its presses", Heard(), "Accept Back");
        s_pads.LetGo();
        Pass(3);
        Tap(Pass);
        Is("after the page it opens again", Open());
        Tap(Pass);
        PadForge.Views.OnScreenKeyboardWindow.Shows = false;
        SettingsManager.SlotMappingSets[Slot] = was;
        SettingsManager.SlotCreated[Slot] = false;
        lock (SettingsManager.UserSettings.SyncRoot) SettingsManager.UserSettings.Items.Clear();
        Unplug(ud);
    }

    static void ANewEngine()
    {
        var pad = new Pad();
        var ud = Plug(pad);
        Held(5);
        var old = s_engine;
        s_engine = Engine();
        Held(3);
        pad.Down(A);
        Held(3);
        Is("the engine starts anew under a page: the controllers are held there too", Others(ud), "rest");
        Is("and move the page", Heard(), "Accept");
        // The old engine's loop may still be on its last pass.
        ReadDevices(old);
        Is("the old one's last pass changes nothing", s_engine.ScreenHolds && s_engine.OnScreenKeyboardMasks(ud.InstanceGuid));
        s_pads.LetGo();
        ReadDevices(old);
        Is("and does not end the hold for the new one", s_engine.ScreenHolds);
        pad.Up(A);
        Pass(2);
        Is("whose own next pass does", !s_engine.ScreenHolds);
        Unplug(ud);
    }

    /// <summary>The screen's thread looks for the two buttons while others have
    /// the controllers.</summary>
    static void Watching()
    {
        foreach (var (maker, labels) in new[] { ((ushort)0x054C, OskFamily.PlayStation), ((ushort)0x057E, OskFamily.Nintendo), ((ushort)0x045E, OskFamily.Xbox) })
        {
            var others = new ScreenPads(() => s_engine, s_browsers.Contains, () => { });
            var its = Plug(new Pad());
            its.VendorId = maker;
            Pass(5);
            others.Glance();
            Is($"nobody has had the screen yet, and the page names the buttons of maker {maker:X4}", others.Labels == labels);
            Unplug(its);
        }

        var pad = new Pad();
        var ud = Plug(pad);
        // One look every 50 ms, for so long. The most that was seen.
        PadGlance Look(int ms)
        {
            var most = PadGlance.Nothing;
            for (int i = 0; i < ms; i += 50)
            {
                Pass(50);
                var now = s_pads.Glance();
                if (now > most) most = now;
            }
            return most;
        }

        Is("a controller at rest", Look(2000).ToString(), "Nothing");
        pad.Down(A);
        Is("a press", Look(100).ToString(), "Pressed");
        pad.Up(A);
        pad.Down(View, Menu);
        Is("View and Menu for less than a second", Look(900).ToString(), "Nothing");
        Is("the game has both", Others(ud), "6 7");
        Is("for a second", Look(200).ToString(), "Both");
        Is("once", Look(3000).ToString(), "Nothing");
        Is("nothing is held for it", InputManager.AutomationPass == null && !s_engine.ScreenHolds);
        Held(1500);
        s_pads.LetGo();
        Is("the two buttons are still down when the page closes: no new menu", Look(3000).ToString(), "Nothing");
        pad.Up(View, Menu);
        Look(100);
        Held(5);
        pad.Down(View, Menu);
        Held(300);
        s_pads.LetGo();
        Is("they went down on the page and stay down after it: no new menu either", Look(3000).ToString(), "Nothing");
        pad.Up(View, Menu);
        ud.ReadInputState = null;
        Is("a controller nothing reads", s_pads.Glance().ToString(), "Nothing");
        Unplug(ud);
    }

    /// <summary>An emulator that reads PadForge's motion server plays with the
    /// controllers too.</summary>
    static void TheMotionServer()
    {
        const int Port = 26761;
        using var server = new DsuMotionServer();
        Is("the motion server runs", server.Start(Port));
        Is("nobody reads it", !InputService.IsRead(server));

        // The request for the motion of every place: DSUC, the version, the
        // length, the checksum, the asker's number, the kind, and zeros.
        var ask = new byte[28];
        "DSUC"u8.CopyTo(ask);
        BinaryPrimitives.WriteUInt16LittleEndian(ask.AsSpan(4), 1001);
        BinaryPrimitives.WriteUInt16LittleEndian(ask.AsSpan(6), 12);
        BinaryPrimitives.WriteUInt32LittleEndian(ask.AsSpan(16), 0x100002);
        uint sum = uint.MaxValue;
        foreach (byte b in ask)
        {
            sum ^= b;
            for (int i = 0; i < 8; i++) sum = (sum & 1) != 0 ? sum >> 1 ^ 0xEDB88320 : sum >> 1;
        }
        BinaryPrimitives.WriteUInt32LittleEndian(ask.AsSpan(8), ~sum);
        using var emulator = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
        var to = new IPEndPoint(IPAddress.Loopback, Port);
        emulator.SendTo(ask, to);
        Is("an emulator asks: it is read", SpinWait.SpinUntil(() => InputService.IsRead(server), 2000));
        var motion = new byte[200];
        EndPoint from = new IPEndPoint(IPAddress.Any, 0);
        // The input loop sends on every pass. The server counts a new reader
        // before it marks the reader's place (RecountSubscribers), so the first
        // pass after it may still send nothing.
        emulator.ReceiveTimeout = 100;
        int size = 0;
        for (int pass = 0; pass < 20 && size == 0; pass++)
        {
            server.BroadcastMotion(2, new MotionSnapshot { HasMotion = true }, true);
            try { size = emulator.ReceiveFrom(motion, ref from); }
            catch (SocketException) { }
        }
        Is("and gets the motion from the port that it asked", $"{size} bytes of place {motion[20]} from {from}", $"100 bytes of place 2 from {to}");

        // Anybody in the network can ask, from as many ports as they like, and
        // each of them would get a packet from every pass.
        int Readers() => (int)typeof(DsuMotionServer).GetField("_subCount", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(server);
        var askers = Enumerable.Range(0, 40).Select(_ => new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp)).ToList();
        foreach (var asker in askers) asker.SendTo(ask, to);
        SpinWait.SpinUntil(() => Readers() > 4, 500);
        Is("forty more ask: four read it", Readers().ToString(), "4");
        foreach (var asker in askers) asker.Dispose();

        // Two requests with made-up senders, whose addresses nobody has. The
        // kernel keeps what goes there for three seconds, and a send that waits
        // for the room would hold up every controller (SendNow.cs).
        using var held = new DsuMotionServer();
        held.Start(Port + 1);
        var takes = typeof(DsuMotionServer).GetMethod("ProcessPacket", BindingFlags.NonPublic | BindingFlags.Instance);
        foreach (var nobody in Nobody(2)) takes.Invoke(held, [ask, ask.Length, new IPEndPoint(nobody, 9)]);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        for (int i = 0; i < 3000; i++) held.BroadcastMotion(2, new MotionSnapshot { HasMotion = true }, true);
        Is("two readers that are not there hold nobody up", clock.ElapsedMilliseconds < 1000 ? "so" : clock.ElapsedMilliseconds + " ms", "so");
    }

    /// <summary>So many addresses of this computer's own network, from its upper
    /// end, that nobody has as far as anybody knows. None without a
    /// network.</summary>
    static IEnumerable<IPAddress> Nobody(int count)
    {
        foreach (var card in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
        {
            if (card.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up || card.NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Loopback) continue;
            foreach (var own in card.GetIPProperties().UnicastAddresses)
            {
                if (own.Address.AddressFamily != AddressFamily.InterNetwork || own.PrefixLength is < 8 or > 28) continue;
                uint mine = BinaryPrimitives.ReadUInt32BigEndian(own.Address.GetAddressBytes()), last = mine | uint.MaxValue >> own.PrefixLength;
                return Enumerable.Range(3, count + 1).Select(i => last - (uint)i).Where(a => a != mine).Take(count).Select(a =>
                {
                    var bytes = new byte[4];
                    BinaryPrimitives.WriteUInt32BigEndian(bytes, a);
                    return new IPAddress(bytes);
                });
            }
        }
        return [];
    }

    static void WhoHasThem()
    {
        const int Back = PadOwner.BackMs;
        PadPlace alone = new(Lit: true, Plays: false, Menu: false, Host: false, Browser: false, HasPc: false, PcConnected: false, Used: false, At: 1_000_000);
        PadPlace linked = alone with { HasPc = true, PcConnected = true };

        Is("a display and nobody else: the screen", new PadOwner().Decide(alone));
        Is("no display: never", !new PadOwner().Decide(alone with { Lit = false }));
        Is("a host: not by itself", !new PadOwner().Decide(alone with { Host = true }));
        Is("a browser with the box's page open: not by itself", !new PadOwner().Decide(alone with { Browser = true }));
        Is("a linked PC that is connected: the PC", !new PadOwner().Decide(linked));

        var owner = new PadOwner();
        owner.Take();
        Is("View and Menu: the screen", owner.Decide(linked));
        Is("a picture plays: the PC", !owner.Decide(linked with { Plays = true }));
        Is("the menu over it: the screen", owner.Decide(linked with { Plays = true, Menu = true }));
        Is("the picture is over: the screen again", owner.Decide(linked));
        owner.Give();
        Is("Back on the first page: the PC", !owner.Decide(linked));
        owner.Take();
        owner.Decide(linked with { Lit = false });
        Is("black for a while: the PC", !owner.Decide(linked));

        owner = new PadOwner();
        owner.Take();
        Is("taken before a host came: the host has them", !owner.Decide(alone with { Host = true }));
        owner.Take();
        Is("taken while the host is there: the screen", owner.Decide(alone with { Host = true }));
        owner.Decide(alone);
        Is("the host goes and comes again: the host", !owner.Decide(alone with { Host = true }));
        Is("and the screen once it has gone", owner.Decide(alone));

        owner = new PadOwner();
        PadPlace off = linked with { PcConnected = false };
        Is("the box has started, and its PC is not there yet: not the screen", !owner.Decide(off) && !owner.Decide(off with { At = off.At + Back - 1, Used = true }));
        Is("the PC does not come in two minutes: the screen", owner.Decide(off with { At = off.At + Back }));
        owner = new PadOwner();
        owner.Decide(alone with { Used = true });
        Is("a PC that is paired at the display right after the start: the screen", owner.Decide(linked with { Used = true }));

        owner = new PadOwner();
        owner.Decide(alone);
        Is("a linked PC comes: the PC", !owner.Decide(linked));
        Is("its link breaks: still the PC, whose player goes on pressing", !owner.Decide(alone with { At = linked.At + Back - 1 }));
        Is("it is back: the PC", !owner.Decide(linked with { At = linked.At + Back, Used = true }));
        Is("it is off for two minutes: the screen", owner.Decide(alone with { At = linked.At + 2 * Back }));
        Is("and it comes again: the PC", !owner.Decide(linked with { At = linked.At + 3 * Back }));

        owner = new PadOwner();
        owner.Decide(alone with { Used = true });
        Is("a linked PC comes while somebody uses the display's pages: the screen", owner.Decide(linked with { Used = true }));
        Is("and it keeps them when that was a while ago", owner.Decide(linked));
        Is("a host that comes gets them all the same", !owner.Decide(linked with { Host = true, Used = true }));
        owner = new PadOwner();
        owner.Decide(alone with { Host = true, Used = true });
        Is("a linked PC comes while a host has them: not the screen", !owner.Decide(linked with { Host = true, Used = true }) && !owner.Decide(linked with { Used = true }));

        owner = new PadOwner();
        Is("Back is offered only when somebody else could have them", !owner.HasOthers(alone) && owner.HasOthers(linked)
            && owner.HasOthers(alone with { Host = true }) && owner.HasOthers(alone with { Browser = true }));
        owner.Decide(linked);
        Is("which a PC could that was here a moment ago", owner.HasOthers(alone) && !owner.HasOthers(alone with { At = linked.At + Back }));
    }

    sealed class NoKeys : IOskOutput
    {
        public void TapKey(ushort scan, OskMods mods) { }
        public void TypeText(string text) { }
    }

    /// <summary>A made-up controller with a gamepad's layout.</summary>
    sealed class Pad : ISdlInputDevice
    {
        readonly bool[] _down = new bool[22];
        double _x, _y;
        internal int Hat = -1;
        internal bool Gone;

        internal void Down(params int[] buttons) { foreach (int b in buttons) _down[b] = true; }
        internal void Up(params int[] buttons) { foreach (int b in buttons) _down[b] = false; }
        internal void Stick(double x, double y) => (_x, _y) = (x, y);

        public CustomInputState GetCurrentState(bool forceRaw = false)
        {
            if (Gone) return null;
            var s = new CustomInputState();
            _down.CopyTo(s.Buttons, 0);
            s.Axis[0] = 32768 + (int)(_x * 32767);
            s.Axis[1] = 32768 + (int)(_y * 32767);
            s.Axis[3] = s.Axis[4] = 32768;
            s.Povs[0] = Hat;
            return s;
        }

        public uint SdlInstanceId => 0;
        public string Name => "Made-up controller";
        public int NumAxes => 6;
        public int NumButtons => 22;
        public int RawButtonCount => 22;
        public int NumHats => 1;
        public int[] SupportedButtonIndices => null;
        public IntPtr GamepadHandle => IntPtr.Zero;
        public bool HasRumble => false;
        public bool HasRumbleTriggers => false;
        public bool HasHaptic => false;
        public bool HasGyro => false;
        public bool HasAccel => false;
        public bool HasTouchpad => false;
        public HapticEffectStrategy HapticStrategy => default;
        public IntPtr HapticHandle => IntPtr.Zero;
        public uint HapticFeatures => 0;
        public int NumHapticAxes => 0;
        public bool IsAttached => !Gone;
        public ushort VendorId => 0;
        public ushort ProductId => 0;
        public Guid InstanceGuid => Guid.Empty;
        public Guid ProductGuid => Guid.Empty;
        public string DevicePath => "";
        public string SerialNumber => "";
        public string SdlGuid => "";
        public DeviceObjectItem[] GetDeviceObjects() => Array.Empty<DeviceObjectItem>();
        public int GetInputDeviceType() => InputDeviceType.Gamepad;
        public bool SetRumble(ushort low, ushort high, uint durationMs = uint.MaxValue) => false;
        public bool StopRumble() => false;
        public void Dispose() { }
    }
}
