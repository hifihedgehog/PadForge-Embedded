// CoreCheck --kbm SDL_LIBRARY: what a Keyboard + Mouse slot with nothing
// picked presents (model/KbmDefaults.cs), on a stand-in port. The pad is a
// joystick of SDL's own (SDL_AttachVirtualJoystick, as PadForge's
// SpaceMouseService.cs 479-491 makes one), so the run needs no input device
// and no USB port, and nothing it presses reaches a console: the stand-in
// reads the devices' reports off their sockets and drops them.
//
// It makes the slot as Add a Controller does, which must bring no device
// while no row is mapped. A row mapped brings the two, and it reads the
// devices the box plugs in, their endpoints, the words and rows the page
// shows, and the saved picks. A button mapped to Left Shift and a stick on
// the pointer must show in the reports. Then the slot drives one half alone,
// then both with one half picked, then the default again. Then which slots a
// default slot cannot share the port with (BoxGadget.Refusal), what each is
// told would let it on (CableRoom.cs), and which of them holds the port after
// the engine starts again. Then the rows cleared: the two leave, a pad slot
// comes by itself, and has the port after another start. A row mapped again:
// the default slot is told which change of the pad's preset lets it on, and
// that change alone brings it. Last, the pad unplugged: its slot's place on
// the port stays free. Returns 0 when all of it holds, else 7.
using System.Buffers.Binary;
using System.Diagnostics;
using System.Globalization;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Resources.Strings;
using PadForge.ViewModels;
using SDL3;

static class KbmCheck
{
    const ushort PadVendor = 0x1209, PadProduct = 0x0002;
    const string Keyboard = "03f0:354a", Mouse = "1af3:0001";

    static int s_failed;
    static string s_settings;

    static void Expect(string what, bool holds, string saw)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "PASS " : "FAIL ") + what + ": " + saw + " at " + CoreCheck.Now());
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --kbm SDL_LIBRARY");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        s_settings = CoreCheck.SettingsOfItsOwn();
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine, _ => { });
        var port = new KbmPort();
        var core = new BoxModel.BoxCore(() => port, AppContext.BaseDirectory);
        try
        {
            core.Create();
            core.Initialize();
            core.Pump(TimeSpan.FromSeconds(1));
            core.Start();
            core.Pump(TimeSpan.FromSeconds(2));
            Check(core, port);
        }
        catch (Exception e)
        {
            Expect("the run", false, e.GetType().FullName + ": " + e.Message + "\n" + e.StackTrace);
        }
        finally
        {
            core.Input.Stop();
        }
        Console.WriteLine("RESULT " + (s_failed == 0 ? "all of it holds" : s_failed + " did not hold"));
        return s_failed == 0 ? 0 : 7;
    }

    static void Check(BoxModel.BoxCore core, KbmPort port)
    {
        IntPtr name = Marshal.StringToCoTaskMemUTF8("Check Pad");
        var desc = new SDL.SDL_VirtualJoystickDesc
        {
            version = (uint)Marshal.SizeOf<SDL.SDL_VirtualJoystickDesc>(),
            type = (ushort)SDL.SDL_JoystickType.SDL_JOYSTICK_TYPE_GAMEPAD,
            vendor_id = PadVendor,
            product_id = PadProduct,
            naxes = 6,
            nbuttons = 15,
            name = name,
        };
        uint id = SDL.SDL_AttachVirtualJoystick(ref desc);
        IntPtr stick = id == 0 ? IntPtr.Zero : SDL.SDL_OpenJoystick(id);
        if (stick == IntPtr.Zero)
        {
            Expect("SDL's virtual pad", false, "id " + id + ", " + SDL.SDL_GetError());
            return;
        }
        UserDevice pad = null;
        core.Pump(TimeSpan.FromSeconds(20), () => (pad = Pad(core.ViewModel)) != null);
        Expect("the pad reaches the Devices list", pad != null, "id " + id);
        if (pad == null) return;

        // A new slot, nothing picked.
        core.CreateController(VirtualControllerType.KeyboardMouse, pad.InstanceGuid);
        int slot = -1;
        var found = new UserSetting[16];
        for (int i = SettingsManager.UserSettings.FindByInstanceGuid(pad.InstanceGuid, found) - 1; i >= 0; i--) slot = found[i].MapTo;
        var vm = core.ViewModel.Pads[slot];
        core.Pump(TimeSpan.FromSeconds(8), () => port.Plugs > 0);
        Expect("a new slot with no row mapped presents nothing", port.Plugs == 0 && port.Says() == "", "[" + port.Says() + "]");
        vm.KbmMouseDevice = "logitech-usb-optical-mouse";
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length > 0);
        core.Pump(TimeSpan.FromSeconds(2));
        Expect("a picked mouse is there with no row mapped, alone", port.Says() == "046d:c077", port.Says());
        vm.KbmMouseDevice = "";
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length == 0);
        Expect("it leaves with the pick", port.Says() == "", "[" + port.Says() + "]");
        port.Plugs = port.Unplugs = 0;
        Row(vm, "KbmKeyA0", "Button 0");
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length == 2);
        core.Pump(TimeSpan.FromSeconds(5));
        Expect("a row mapped brings the two default models", port.Says() == Keyboard + " " + Mouse, port.Says());
        Expect("each once, with none plugged out", port.Plugs == 2 && port.Unplugs == 0, port.Counts());
        Expect("they take 2 IN and 1 OUT", port.Endpoints() == (2, 1), port.Endpoints().ToString());
        Expect("the saved picks are empty", vm.KbmConfig.KeyboardDevice == "" && vm.KbmConfig.MouseDevice == "",
            "[" + vm.KbmConfig.KeyboardDevice + "] [" + vm.KbmConfig.MouseDevice + "]");

        // What the page shows.
        Expect("the keyboard's chips", string.Join(", ", vm.KbmKeyboardCapabilities) == string.Format(Strings.Instance.Pad_Kbm_Caps_KeysAtOnce_Format, 6)
            + ", " + Strings.Instance.Pad_Kbm_Caps_LockLights, string.Join(", ", vm.KbmKeyboardCapabilities));
        Expect("the mouse's chips", string.Join(", ", vm.KbmMouseCapabilities) == string.Format(Strings.Instance.Pad_Kbm_Caps_Buttons_Format, 5)
            + ", " + Strings.Instance.Pad_Kbm_Caps_Wheel, string.Join(", ", vm.KbmMouseCapabilities));
        var hidden = vm.KbmRowsLeftOut;
        Expect("the rows left out are what the models cannot send", hidden.Count > 0 && hidden.Contains("KbmScrollH")
            && hidden.Contains("KbmKeyAD") && !hidden.Any(t => t.StartsWith("KbmMBtn") || t.StartsWith("KbmMouse") || t == "KbmScroll" || t == "KbmKeyA0"),
            hidden.Count + " of " + vm.Mappings.Count + ": " + string.Join(" ", hidden));
        // The slot's picture (KbmPicture.cs): the two default models as they
        // are drawn, and nothing lit.
        vm.WireKbmPicture();
        var picture = vm.KbmPicture;
        picture.Showing(true);
        var board = picture.Board;
        var shift = board.Keys.FirstOrDefault(k => k.VKey == 0xA0);
        Expect("the picture draws the default keyboard whole", board.Keys.Count(k => k.Live) >= 104 && board.Lights.Count == 3 && board.Note == null
            && shift is { Live: true, Target: "KbmKeyA0" } && board.Keys.All(k => k.X >= 0 && k.Y >= 0 && k.X + k.Width <= board.Width && k.Y + k.Height <= board.Height),
            board.Keys.Count + " keys, " + board.Keys.Count(k => k.Live) + " that send, " + board.Lights.Count + " lights, " + board.Width + " by " + board.Height);
        Expect("the picture draws the default mouse", picture.Mouse == new PadForge.Views.KbmMouse(true, true, true, true, true, true, false), picture.Mouse.ToString());
        Expect("nothing in it is lit", picture.Shown.Keys.Length == 0 && picture.Shown.Buttons == 0 && picture.Shown.X == 0 && picture.Shown.Y == 0, picture.Shown.ToString());
        foreach (string tag in new[] { "en", "de", "ja", "ar", "chk" })
        {
            var culture = CultureInfo.GetCultureInfo(tag);
            Strings.ChangeCulture(culture);
            string word = vm.KbmConfig.AvailableKeyboardDevices[0].Name, other = vm.KbmConfig.AvailableMouseDevices[0].Name;
            string want = Strings.ResourceManager.GetString("Pad_Audio_OutputPath_Auto", culture);
            Expect("the first choice reads PadForge's Default in " + tag, word == want && other == want && (tag != "en" || word == "Default"), word);
        }
        Strings.ChangeCulture(CultureInfo.GetCultureInfo("en"));
        Expect("the pickers' tooltips", Strings.Instance.Pad_Kbm_Device_Keyboard_Tooltip.Contains("Default is a plain keyboard.")
            && Strings.Instance.Pad_Kbm_Device_Mouse_Tooltip.Contains("Default is a plain mouse."), "the box's");

        // A button on Left Shift and the left stick on the pointer.
        Row(vm, "KbmMouseX", "Axis 0");
        Row(vm, "KbmMouseY", "Axis 1");
        core.Pump(TimeSpan.FromSeconds(2));
        port.Forget();
        SDL.SDL_SetJoystickVirtualButton(stick, 0, true);
        core.Pump(TimeSpan.FromSeconds(5), () => port.Shift(true));
        bool down = port.Shift(true);
        core.Pump(TimeSpan.FromSeconds(1), () => picture.Shown.Keys.Length > 0);
        int[] held = picture.Shown.Keys;
        SDL.SDL_SetJoystickVirtualButton(stick, 0, false);
        core.Pump(TimeSpan.FromSeconds(5), () => port.Shift(false));
        Expect("the button types Left Shift and lets go", down && port.Shift(false), port.Last(Keyboard));
        core.Pump(TimeSpan.FromSeconds(1), () => picture.Shown.Keys.Length == 0);
        Expect("the picture lights that key and puts it out", held.SequenceEqual(new[] { 0xA0 }) && picture.Shown.Keys.Length == 0,
            "[" + string.Join(" ", held) + "], then [" + string.Join(" ", picture.Shown.Keys) + "]");
        SDL.SDL_SetJoystickVirtualAxis(stick, 0, 32000);
        core.Pump(TimeSpan.FromSeconds(1));
        Expect("the picture's dot stands right of the middle", picture.Shown.X > 0.5 && picture.Shown.Y == 0, picture.Shown.X + ", " + picture.Shown.Y);
        SDL.SDL_SetJoystickVirtualAxis(stick, 0, 0);
        core.Pump(TimeSpan.FromMilliseconds(300));
        var right = port.Moved();
        SDL.SDL_SetJoystickVirtualAxis(stick, 1, 32000);
        core.Pump(TimeSpan.FromSeconds(1));
        SDL.SDL_SetJoystickVirtualAxis(stick, 1, 0);
        core.Pump(TimeSpan.FromMilliseconds(300));
        var both = port.Moved();
        Expect("the stick moves the pointer", right.X > 0 && right.Y == 0 && Math.Abs(both.Y) > 0 && both.X == right.X,
            "right " + right + ", then down " + both);

        // One half alone, then a picked model beside a default one.
        Turn(core, port, "the keyboard alone", () => vm.KbmSurfaces = "KeyboardOnly", Keyboard);
        Expect("the mouse's rows are left out", vm.KbmRowsLeftOut.Contains("KbmMouseX") && !vm.KbmRowsLeftOut.Contains("KbmKeyA0"),
            vm.KbmRowsLeftOut.Count + " rows");
        Expect("the picture draws the keyboard alone", picture.KeyboardShown && !picture.MouseShown, picture.KeyboardShown + ", " + picture.MouseShown);
        Turn(core, port, "the mouse alone", () => vm.KbmSurfaces = "MouseOnly", Mouse);
        Expect("the picture draws the mouse alone", !picture.KeyboardShown && picture.MouseShown, picture.KeyboardShown + ", " + picture.MouseShown);
        Turn(core, port, "both again", () => vm.KbmSurfaces = KbmSlotConfig.DefaultSurfaces, Keyboard + " " + Mouse);
        Turn(core, port, "a picked mouse beside the default keyboard", () => vm.KbmMouseDevice = "logitech-usb-optical-mouse", Keyboard + " 046d:c077");
        Expect("the default keyboard's pick is still empty", vm.KbmConfig.KeyboardDevice == "", "[" + vm.KbmConfig.KeyboardDevice + "]");
        Turn(core, port, "a picked keyboard beside the default mouse", () =>
        {
            vm.KbmMouseDevice = "";
            vm.KbmKeyboardDevice = "microsoft-wired-keyboard-600";
        }, "045e:0750 " + Mouse);
        Turn(core, port, "the default again", () => vm.KbmKeyboardDevice = "", Keyboard + " " + Mouse);

        // The saved file.
        core.Settings.Save();
        string xml = File.ReadAllText(s_settings);
        Expect("the saved file names neither model", !xml.Contains(BoxModel.KbmDefaults.KeyboardId) && !xml.Contains(BoxModel.KbmDefaults.MouseId),
            xml.Length + " characters");

        // What shares the port with a default slot. The board's own port
        // decides an Xbox pad's vendor interface by where it is plugged in
        // (BoxGadget.OnLoopback), so that line is printed and not judged.
        foreach (var type in new[] { VirtualControllerType.PlayStation, VirtualControllerType.Xbox })
        {
            port.Refused = null;
            int plugs = port.Plugs;
            core.CreateController(type, pad.InstanceGuid);
            core.Pump(TimeSpan.FromSeconds(15), () => port.Refused != null || port.Plugs > plugs);
            Console.WriteLine("SHARE a new " + type + " slot beside the default keyboard and mouse: "
                + (port.Refused ?? (port.Plugs > plugs ? "joins them" : "asked for nothing")) + " at " + CoreCheck.Now());
            Expect("the default slot keeps its two devices beside it", port.Says().StartsWith(Keyboard + " " + Mouse), port.Says());
        }

        // What the two are told: the preset of their own that would fit. The
        // message line has PadForge's words for the last one with the box's
        // under them.
        Room();
        var sony = Slot(core.ViewModel, VirtualControllerType.PlayStation);
        var xbox = Slot(core.ViewModel, VirtualControllerType.Xbox);
        core.Pump(TimeSpan.FromSeconds(10), () => sony.CableNote != "" && xbox.CableNote != "" && core.ViewModel.StatusText.Contains('\n'));
        Expect("a DualSense with its audio is told the one without it", sony.CableNote == CannotShare + " It can once it is set to DualSense (PS5).", sony.CableNote);
        Expect("an Xbox pad is told a preset too", xbox.CableNote == CannotShare + " It can once it is set to "
            + (BoxModel.BoxGadget.OnLoopback() ? "Xbox 360 Controller (Wired)" : "PlayStation, DualShock 4 v2 (CUH-ZCT2)") + ".", xbox.CableNote);
        Expect("the message line says it under PadForge's words", core.ViewModel.StatusText == "Error: " + BoxModel.CableRoom.Label(xbox.PadIndex)
            + " could not be created.\n" + xbox.CableNote, core.ViewModel.StatusText.Replace("\n", " / "));
        Expect("the default slot is told nothing", vm.CableNote == "", "[" + vm.CableNote + "]");

        // The engine started again with the pad unplugged, and the pad
        // plugged in after it, as a box starts with its stored slots.
        // PadForge's create pass waits for a slot whose device is there
        // (Step 5, 1643-1688 and 1939), then walks the slots in their order
        // (1942), so the lowest slot takes the port and the ones it cannot
        // share it with are refused. The Keyboard + Mouse slot is the lowest
        // here.
        id = Again(core, port, id, ref desc, () => port.Live().Length == 2 && port.Refused != null);
        Expect("with the pad there the lowest slot takes the port", port.Says() == Keyboard + " " + Mouse && port.Refused != null,
            port.Says() + ", refused: " + (port.Refused ?? "none"));

        // Its rows cleared, the lowest slot leaves the port, and after
        // another start the first pad slot has it.
        foreach (string target in new[] { "KbmKeyA0", "KbmMouseX", "KbmMouseY" }) Row(vm, target, "");
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length == 0);
        Expect("the default slot leaves once its rows are cleared", !port.Says().Contains(Keyboard) && !port.Says().Contains(Mouse), "[" + port.Says() + "]");
        port.Refused = null;
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length > 0 && sony.CableNote == "");
        core.Pump(TimeSpan.FromSeconds(3));
        Expect("a pad slot it kept out comes by itself", port.Says() == "054c:0ce6" && sony.CableNote == "", port.Says() + " [" + sony.CableNote + "]");
        Expect("and the other waits without asking the port", port.Refused == null && xbox.CableNote.StartsWith(CannotShare),
            (port.Refused ?? "not asked") + " " + xbox.CableNote);
        id = Again(core, port, id, ref desc, () => port.Live().Length > 0 && port.Refused != null);
        Expect("with no row mapped the pad slot after it takes the port", port.Says() == "054c:0ce6", port.Says() + ", refused: " + (port.Refused ?? "none"));

        // The default slot asks for its devices while the DualSense holds the
        // port. It is told the change on the DualSense's slot, and that change
        // brings its devices with nothing done to the slot itself.
        Row(vm, "KbmKeyA0", "Button 0");
        core.Pump(TimeSpan.FromSeconds(20), () => vm.CableNote != "");
        Expect("the default slot is told which change lets it on", vm.CableNote == CannotShare + " It can once "
            + BoxModel.CableRoom.Label(sony.PadIndex) + " is set to DualSense (PS5).", vm.CableNote);
        Expect("the DualSense keeps the port meanwhile", port.Says() == "054c:0ce6", port.Says());

        // A key of that pad's macro meets the same, and the line over the
        // macros names the same change (BoxInput.WordsForRefusal).
        var macro = new MacroItem();
        macro.Actions.Add(new MacroAction { Type = MacroActionType.KeyPress });
        sony.Macros.Add(macro);
        core.Pump(TimeSpan.FromSeconds(20), () => sony.KeysHeldNote != "");
        Expect("a macro's keys are told that change too", sony.KeysHeldNote == "The virtual controllers leave no room for keys, text and mouse input. Set "
            + BoxModel.CableRoom.Label(sony.PadIndex) + " to DualSense (PS5) to send them.", sony.KeysHeldNote);
        sony.Macros.Remove(macro);
        core.Pump(TimeSpan.FromSeconds(10), () => sony.KeysHeldNote == "");
        Expect("the line goes with the macro", sony.KeysHeldNote == "", "[" + sony.KeysHeldNote + "]");

        sony.ProfileId = "dualsense";
        core.Pump(TimeSpan.FromSeconds(30), () => port.Live().Length == 3 && vm.CableNote == "");
        core.Pump(TimeSpan.FromSeconds(3));
        Expect("that change alone brings its two devices", port.Live().Order().SequenceEqual(new[] { Keyboard, "054c:0ce6", Mouse }), port.Says() + ", " + port.Counts());
        Expect("and its line goes", vm.CableNote == "", "[" + vm.CableNote + "]");
        Expect("the Xbox pad keeps its own", xbox.CableNote.StartsWith(CannotShare), xbox.CableNote);
        // Its power off, nothing is left out.
        SettingsManager.SlotEnabled[xbox.PadIndex] = false;
        core.Pump(TimeSpan.FromSeconds(10), () => xbox.CableNote == "");
        Expect("a slot that is off is told nothing", xbox.CableNote == "", "[" + xbox.CableNote + "]");

        // A pad whose device goes away keeps its place: the Keyboard + Mouse
        // slot, left out beside the DualSense with its audio, does not take
        // the port while that pad is off.
        sony.ProfileId = "dualsense-composite";
        core.Pump(TimeSpan.FromSeconds(20), () => sony.CableNote != "");
        Expect("the pad back on its first preset is left out", sony.CableNote.StartsWith(CannotShare) && port.Says() == Keyboard + " " + Mouse,
            sony.CableNote + " " + port.Says());

        // With the two gone it fits by the rule. A port that turns it away all
        // the same is asked once and no more, until something changes. A
        // change to the slot itself then brings the pad, as on Windows.
        port.Never = "dualsense-composite";
        Row(vm, "KbmKeyA0", "");
        core.Pump(TimeSpan.FromSeconds(20), () => port.Live().Length == 0);
        core.Pump(TimeSpan.FromSeconds(8));
        Expect("a pad that fits and is turned away all the same is tried once", port.TurnedAway == 1, port.TurnedAway + " times in 8 s");
        port.Never = null;
        sony.ProfileId = "dualsense";
        core.Pump(TimeSpan.FromSeconds(20), () => port.Says() == "054c:0ce6");
        sony.ProfileId = "dualsense-composite";
        core.Pump(TimeSpan.FromSeconds(20), () => port.Says() == "054c:0ce6" && port.Devices().Any(d => d.ProfileId == "dualsense-composite"));
        Row(vm, "KbmKeyA0", "Button 0");
        core.Pump(TimeSpan.FromSeconds(20), () => vm.CableNote != "");
        Expect("the default slot is left out again", vm.CableNote.StartsWith(CannotShare) && port.Says() == "054c:0ce6", vm.CableNote + " " + port.Says());
        SDL.SDL_DetachVirtualJoystick(id);
        core.Pump(TimeSpan.FromSeconds(60), () => port.Live().Length == 0);
        core.Pump(TimeSpan.FromSeconds(5));
        Expect("the pad off, its place stays free", port.Says() == "" && vm.CableNote.StartsWith(CannotShare), "[" + port.Says() + "] " + vm.CableNote);

        // What the finder takes a preset for is what its create asked the port
        // for.
        foreach (var asked in port.Asked.Values.Where(d => !d.Yields))
        {
            var form = BoxModel.CableRoom.Form(asked.ProfileId);
            Expect("the form of " + asked.ProfileId, form != null && form.Configuration.SequenceEqual(asked.Configuration)
                && form == asked with { Configuration = form.Configuration, BusId = null }, form?.ToString() ?? "none");
        }
    }

    const string CannotShare = "This controller cannot share the USB cable with the others.";

    static PadViewModel Slot(MainViewModel vm, VirtualControllerType type) =>
        vm.Pads.First(p => SettingsManager.SlotCreated[p.PadIndex] && p.OutputType == type);

    /// <summary>What each pad preset puts on the port and whether the default
    /// keyboard and mouse share it, printed. Then the finder on ports this run
    /// does not have.</summary>
    static void Room()
    {
        var two = new[] { BoxModel.CableRoom.Form(BoxModel.KbmDefaults.KeyboardId), BoxModel.CableRoom.Form(BoxModel.KbmDefaults.MouseId) };
        var clock = Stopwatch.StartNew();
        int told = 0, shared = 0;
        foreach (var profile in HMaestroProfileCatalog.PlayStationProfiles.Concat(HMaestroProfileCatalog.NintendoProfiles)
            .Concat(HMaestroProfileCatalog.XboxProfiles))
        {
            var form = BoxModel.CableRoom.Form(profile.Id);
            bool shares = form != null && BoxModel.BoxGadget.Refusal(form, two) == null;
            if (form != null) told++;
            if (shares) shared++;
            Console.WriteLine("ROOM " + profile.Id + ": " + (form == null ? "no form" : form.VendorId.ToString("x4") + ":" + form.ProductId.ToString("x4") + " "
                + form.Kind + (form.HighSpeed ? " high" : " full") + " speed, " + form.Configuration.Length + " bytes, " + (shares ? "shares" : "does not share")));
        }
        Expect("every pad preset has a form", told > 0 && told == HMaestroProfileCatalog.PlayStationProfiles.Count + HMaestroProfileCatalog.NintendoProfiles.Count
            + HMaestroProfileCatalog.XboxProfiles.Count, told + " forms in " + clock.ElapsedMilliseconds + " ms, " + shared + " share the port");
        BoxModel.CableRoom.Seat Pad(int slot, VirtualControllerType type, string id) => new(slot, type, id, new[] { BoxModel.CableRoom.Form(id) });
        var keys = new BoxModel.CableRoom.Seat(-1, VirtualControllerType.KeyboardMouse, null, new[]
        {
            BoxModel.CableRoom.Form(BoxModel.BoxInput.KeyboardId) with { Yields = true },
            BoxModel.CableRoom.Form(BoxModel.BoxInput.MouseId) with { Yields = true },
        });
        var found = BoxModel.CableRoom.Find(keys, new[] { Pad(5, VirtualControllerType.Nintendo, "switch2-pro-controller-composite") });
        Expect("the box's own keys beside a Switch 2 Pro with its vendor interface",
            found == new BoxModel.CableRoom.Change(5, VirtualControllerType.Nintendo, "switch-pro", false), found?.ToString() ?? "nothing");
        found = BoxModel.CableRoom.Find(Pad(3, VirtualControllerType.PlayStation, "dualshock-4-v2"),
            Enumerable.Range(5, 7).Select(i => Pad(i, VirtualControllerType.PlayStation, "dualshock-4-v2")).ToArray());
        Expect("no change of preset makes room beside seven", found == null, found?.ToString() ?? "nothing");
    }

    /// <summary>The engine started again with the pad unplugged, then the pad
    /// plugged in. Returns the pad's new id.</summary>
    static uint Again(BoxModel.BoxCore core, KbmPort port, uint id, ref SDL.SDL_VirtualJoystickDesc desc, Func<bool> done)
    {
        core.Input.Stop();
        SDL.SDL_DetachVirtualJoystick(id);
        core.Pump(TimeSpan.FromSeconds(1));
        core.Start();
        core.Pump(TimeSpan.FromSeconds(8));
        Expect("after a start with no pad nothing is on the port", port.Says() == "", "[" + port.Says() + "]");
        port.Refused = null;
        id = SDL.SDL_AttachVirtualJoystick(ref desc);
        core.Pump(TimeSpan.FromSeconds(20), done);
        return id;
    }

    static UserDevice Pad(MainViewModel vm)
    {
        var rows = vm.Devices.Devices.OfType<DeviceRowViewModel>().Select(r => r.InstanceGuid).ToHashSet();
        lock (SettingsManager.UserDevices.SyncRoot)
            return SettingsManager.UserDevices.Items.FirstOrDefault(d => d.IsOnline && d.VendorId == PadVendor && d.ProdId == PadProduct
                && rows.Contains(d.InstanceGuid));
    }

    /// <summary>One row's source, as the page's picker writes it.</summary>
    static void Row(PadViewModel vm, string target, string source)
    {
        var row = vm.Mappings.First(m => m.TargetSettingName == target);
        string before = row.SourceDescriptor;
        row.LoadDescriptor(source);
        Console.WriteLine("ROW " + target + " [" + before + "] to [" + row.SourceDescriptor + "]");
    }

    /// <summary>A change to the slot, and the devices the port ends
    /// with.</summary>
    static void Turn(BoxModel.BoxCore core, KbmPort port, string what, Action change, string want)
    {
        change();
        core.Pump(TimeSpan.FromSeconds(20), () => port.Says() == want);
        core.Pump(TimeSpan.FromSeconds(3));
        Expect(what, port.Says() == want, port.Says() + ", " + port.Counts());
    }
}

/// <summary>A stand-in for the box's port that takes seven devices, as
/// BoxGadget does, and refuses what BoxGadget refuses. Each device is
/// imported over its socket as the bridge imports it (CheckGadget.Import),
/// configured, and its first interrupt IN endpoint read until the box ends
/// the connection.</summary>
sealed class KbmPort : BoxModel.IBoxGadget
{
    sealed class Plugged
    {
        public BoxModel.BoxDeviceInfo Device;
        public string Ids;
        public byte[] Last = Array.Empty<byte>();
        public readonly List<byte[]> Reports = new();
    }

    readonly object _lock = new();
    readonly SortedDictionary<int, Plugged> _ports = new();
    public int Plugs, Unplugs;
    public volatile string Refused;

    /// <summary>The last device each profile asked the port for, taken or
    /// not.</summary>
    public readonly System.Collections.Concurrent.ConcurrentDictionary<string, BoxModel.BoxDeviceInfo> Asked = new();

    /// <summary>A profile the port turns away with any device on it or none,
    /// and how often it did.</summary>
    public volatile string Never;
    public int TurnedAway;

    public int Ports => 7;

    /// <summary>How long an unplug takes, as while the bridge stops.</summary>
    public volatile int UnplugMs;

    public void Plug(int port, string socketPath, BoxModel.BoxDeviceInfo device)
    {
        var p = new Plugged { Device = device };
        Asked[device.ProfileId] = device;
        lock (_lock)
        {
            string refusal = BoxModel.BoxGadget.Refusal(device, _ports.Values.Select(v => v.Device).ToList());
            if (device.ProfileId == Never)
            {
                TurnedAway++;
                refusal ??= "the stand-in port takes no " + Never;
            }
            if (refusal != null)
            {
                Refused = refusal;
                // BoxGadget.Plug's own exception, whose constructor
                // HIDMaestro keeps to itself (HMResourceInUseException.cs 39).
                throw (Exception)typeof(HIDMaestro.HMResourceInUseException)
                    .GetConstructors(BindingFlags.Instance | BindingFlags.NonPublic).Single()
                    .Invoke(new object[] { refusal, "the stand-in port", null });
            }
            _ports[port] = p;
            Plugs++;
        }
        Console.WriteLine("PLUG port " + port + " " + device.ProfileId + " " + device.Kind + " bus id " + device.BusId + " at " + CoreCheck.Now());
        new Thread(() => Import(port, socketPath, device.BusId, p)) { IsBackground = true, Name = "kbm-port" }.Start();
    }

    public void Unplug(int port)
    {
        lock (_lock)
        {
            if (!_ports.Remove(port)) return;
            Unplugs++;
        }
        if (UnplugMs > 0) Thread.Sleep(UnplugMs);
        Console.WriteLine("UNPLUG port " + port + " at " + CoreCheck.Now());
    }

    /// <summary>The imported devices, in the order of their ports.</summary>
    public string[] Live()
    {
        lock (_lock) return _ports.Values.Where(p => p.Ids != null).Select(p => p.Ids).ToArray();
    }

    public string Says() => string.Join(" ", Live());

    public string Counts() => "plugs " + Plugs + ", unplugs " + Unplugs;

    public List<BoxModel.BoxDeviceInfo> Devices()
    {
        lock (_lock) return _ports.Values.Select(p => p.Device).ToList();
    }

    public (int In, int Out) Endpoints()
    {
        int ins = 0, outs = 0;
        foreach (var d in Devices())
            for (int i = 0; i + 2 < d.Configuration.Length && d.Configuration[i] >= 2; i += d.Configuration[i])
                if (d.Configuration[i + 1] == 5)
                {
                    if ((d.Configuration[i + 2] & 0x80) != 0) ins++;
                    else outs++;
                }
        return (ins, outs);
    }

    /// <summary>Forgets the reports read so far.</summary>
    public void Forget()
    {
        lock (_lock)
            foreach (var p in _ports.Values) p.Reports.Clear();
    }

    List<byte[]> Reports(string ids)
    {
        lock (_lock) return _ports.Values.Where(p => p.Ids == ids).SelectMany(p => p.Reports).ToList();
    }

    /// <summary>Whether the keyboard has sent Left Shift held (its first
    /// byte is the modifiers, Left Shift bit 1), or let go after it.</summary>
    public bool Shift(bool held)
    {
        var r = Reports("03f0:354a").Select(b => b.Length == 8 && (b[0] & 0x02) != 0).ToList();
        int at = r.IndexOf(true);
        return held ? at >= 0 : at >= 0 && !r[^1];
    }

    public string Last(string ids)
    {
        var r = Reports(ids);
        return r.Count + " reports: " + string.Join(" ", r.Take(4).Select(Convert.ToHexString)) + (r.Count > 4 ? " .. " + Convert.ToHexString(r[^1]) : "");
    }

    /// <summary>The pointer's movement since Forget: the mouse's report is
    /// its buttons, X and Y in 16 bits and the wheel.</summary>
    public (int X, int Y) Moved()
    {
        int x = 0, y = 0;
        foreach (var b in Reports("1af3:0001").Where(b => b.Length >= 5))
        {
            x += BinaryPrimitives.ReadInt16LittleEndian(b.AsSpan(1));
            y += BinaryPrimitives.ReadInt16LittleEndian(b.AsSpan(3));
        }
        return (x, y);
    }

    void Import(int port, string path, string busId, Plugged p)
    {
        try
        {
            using var s = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            if (path.StartsWith("midi:"))
            {
                // A function the bridge serves itself: it only reads what the
                // box sends (usbip-gadget.c, midi_member).
                s.Connect(new UnixDomainSocketEndPoint(path[5..]));
                lock (_lock) p.Ids = "midi";
                var packet = new byte[64];
                while (s.Receive(packet) > 0) { }
                lock (_lock) p.Ids = null;
                return;
            }
            s.Connect(new UnixDomainSocketEndPoint(path));
            var req = new byte[8 + 32];
            BinaryPrimitives.WriteUInt16BigEndian(req, 0x0111);
            BinaryPrimitives.WriteUInt16BigEndian(req.AsSpan(2), 0x8003);
            Encoding.ASCII.GetBytes(busId).CopyTo(req, 8);
            CheckGadget.Send(s, req);
            var rep = new byte[8 + 312];
            CheckGadget.Read(s, rep.AsSpan(0, 8));
            if (BinaryPrimitives.ReadUInt32BigEndian(rep.AsSpan(4)) != 0)
            {
                Console.WriteLine("IMPORT port " + port + " refused");
                return;
            }
            CheckGadget.Read(s, rep.AsSpan(8));
            var d = rep.AsMemory(8);
            uint devid = BinaryPrimitives.ReadUInt32BigEndian(d.Span[288..]) << 16 | (BinaryPrimitives.ReadUInt32BigEndian(d.Span[292..]) & 0xffff);
            string ids = BinaryPrimitives.ReadUInt16BigEndian(d.Span[300..]).ToString("x4") + ":" + BinaryPrimitives.ReadUInt16BigEndian(d.Span[302..]).ToString("x4");
            uint seq = 1;
            int ep = -1, size = 0, interval = 0;
            var c = p.Device.Configuration;
            for (int i = 0; i + 6 < c.Length && c[i] >= 2; i += c[i])
                if (c[i + 1] == 5 && (c[i + 2] & 0x80) != 0 && (c[i + 3] & 3) == 3)
                {
                    ep = c[i + 2] & 0x0F;
                    size = c[i + 4] | c[i + 5] << 8;
                    interval = c[i + 6];
                    break;
                }
            CheckGadget.Transfer(s, devid, ref seq, 0, false, new byte[] { 0x00, 0x09, c[5], 0x00, 0x00, 0x00, 0x00, 0x00 }, 0, 0);
            Console.WriteLine("IMPORT port " + port + " " + ids + ", endpoint 0x8" + ep.ToString("x") + " at " + CoreCheck.Now());
            lock (_lock) p.Ids = ids;
            while (true)
            {
                var r = CheckGadget.Transfer(s, devid, ref seq, ep, true, null, size, interval);
                if (r.Status != 0 || r.Data.Length == 0) continue;
                lock (_lock) p.Reports.Add(r.Data);
            }
        }
        catch (SocketException)
        {
            Console.WriteLine("ENDED port " + port + " at " + CoreCheck.Now());
        }
        catch (Exception e)
        {
            Console.WriteLine("PORT " + port + " " + e.GetType().Name + ": " + e.Message + " at " + CoreCheck.Now());
        }
        // The box ended the connection: this device is no longer there.
        lock (_lock) p.Ids = null;
    }
}
