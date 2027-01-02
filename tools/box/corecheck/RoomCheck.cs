// CoreCheck --room [SDL_LIBRARY]: controllers the port has no room for, while
// others are added, turned off and moved. The port is a stand-in that takes
// and refuses what BoxGadget does (KbmPort), and the pads are SDL's own
// virtual joysticks, so the run needs no controller and no USB port.
//
// A slot that is left out must be told so, and which change lets it on
// (CableRoom.cs), and must come by itself once it fits: after its place in the
// list changed, beside a slot whose pad is unplugged, as an eighth device, as
// a Keyboard + Mouse slot with room for one half, and as a MIDI slot. An
// Xbox 360 pad keeps its own layout the same way. No Xbox One or Series pad
// may share the port. The offer to assign a device goes with the controller it
// was made for. A virtual steering wheel sends its pedals as the real one does.
// Every device goes out at its own speed, and no other program runs beside a
// keyboard. And two controllers of one model keep their own places when the
// profile changes. Without a library it takes the one on LD_LIBRARY_PATH, and
// prints its own lines alone, not the program's. Returns 0 when all of it
// holds, else 7.
using System.Runtime.InteropServices;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.ViewModels;
using SDL3;

static class RoomCheck
{
    const ushort Vendor = 0x1209, First = 0x0002, Second = 0x0003, Offered = 0x0004, Driving = 0x0005, Twin = 0x0006;
    const string Ds4 = "dualshock-4-v2", Loud = "dualsense-composite", LoudIds = "054c:0ce6", Ds4Ids = "054c:09cc", Xbox360 = "xbox-360-wired";
    const string LoudName = "DualSense (PS5): Full";
    const string Wheel = "logitech-g29", WheelIds = "046d:c24f";
    const string CannotShare = "This controller cannot share the USB cable with the others.", NoRoom = CannotShare + " Turn one of them off to use it.";

    static int s_failed;
    static BoxModel.BoxCore s_core;
    static KbmPort s_port;
    static readonly HashSet<string> s_said = new();
    static TextWriter s_out;

    static void Expect(string what, bool holds, string saw)
    {
        if (!holds) s_failed++;
        s_out.WriteLine((holds ? "ok   " : "FAIL ") + what + ": " + saw + " at " + CoreCheck.Now());
    }

    internal static int Run(string[] args)
    {
        string sdl = args.Length > 1 ? Path.GetFullPath(args[1])
            : Environment.GetEnvironmentVariable("LD_LIBRARY_PATH")?.Split(':').Select(d => Path.Combine(d, "libSDL3.so.0")).FirstOrDefault(File.Exists);
        if (sdl == null)
        {
            Console.WriteLine("usage: CoreCheck --room SDL_LIBRARY, or libSDL3.so.0 on LD_LIBRARY_PATH");
            return 2;
        }
        s_out = Console.Out;
        if (args.Length < 2) Console.SetOut(TextWriter.Null);
        // SDL wants a video driver, and reads the variable from the C library.
        setenv("SDL_VIDEO_DRIVER", "dummy", 0);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        string settings = CoreCheck.SettingsOfItsOwn();
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine, _ => { });
        s_port = new KbmPort();
        s_core = new BoxModel.BoxCore(() => s_port, Path.GetDirectoryName(settings));
        try
        {
            s_core.Create();
            s_core.Initialize();
            s_core.Pump(TimeSpan.FromSeconds(1));
            s_core.Start();
            s_core.Pump(TimeSpan.FromSeconds(2));
            s_core.Input.Engine.HmInactivityTimeoutSeconds = 5;
            s_core.ViewModel.PropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(MainViewModel.StatusText)) s_said.Add(s_core.ViewModel.StatusText);
            };
            Check();
        }
        catch (Exception e)
        {
            Expect("the run", false, e.GetType().FullName + ": " + e.Message + "\n" + e.StackTrace);
        }
        finally
        {
            s_core.Input.Stop();
        }
        if (s_failed > 0) s_out.WriteLine(s_failed + " did not hold");
        return s_failed == 0 ? 0 : 7;
    }

    [DllImport("libc")]
    static extern int setenv(string name, string value, int overwrite);

    static void Check()
    {
        NoGipInAComposite();
        ControllersFirst();
        TheBridgeStartsAgain();
        AnOfferGoesWithItsController();
        PedalsOfAWheel();
        PresetsOnARealPort();
        PadsWithOneMotor();
        TwoOfOneModelKeepTheirPlaces();
        var (one, pad) = Plug(First, "Room Pad");
        var (other, second) = Plug(Second, "Second Pad");
        if (pad == null || second == null) return;

        // A slot whose pad was unplugged keeps its place, and the slot below
        // it moves above it. The DualSense with its audio is then the first
        // one, and it is the one to change.
        var away = Add(VirtualControllerType.PlayStation, second, Ds4);
        Wait(20, () => s_port.Says() == Ds4Ids);
        var awayXbox = Add(VirtualControllerType.Xbox, second, Xbox360);
        Wait(20, () => Failed(awayXbox));
        // It fails once on the default preset and again on its own.
        s_core.Pump(TimeSpan.FromSeconds(1));
        var loud = Add(VirtualControllerType.PlayStation, pad, Loud);
        Wait(20, () => loud.CableNote != "");
        // Keys of the first pad's slot beside it, which keep the DualSense off
        // the port as well. Once the first pad is unplugged nothing of its
        // slots holds a place against the controller in use.
        Off(loud);
        var awayKeys = Add(VirtualControllerType.KeyboardMouse, second, null);
        awayKeys.Mappings.First(m => m.TargetSettingName == "KbmKeyA0").LoadDescriptor("Button 0");
        Wait(20, () => s_port.Live().Length > 1);
        On(loud);
        Wait(20, () => loud.CableNote != "");
        Expect("a DualSense with its audio is left out beside a pad and keys", s_port.Live().Length > 1 && loud.CableNote != "",
            "[" + s_port.Says() + "] " + loud.CableNote);
        SDL.SDL_DetachVirtualJoystick(other);
        Wait(90, () => s_port.Says() == LoudIds);
        Expect("slots whose pad is unplugged leave the port to it", s_port.Says() == LoudIds && loud.CableNote == "",
            "[" + s_port.Says() + "] " + loud.CableNote);
        // 4 ms of a computer's four channels and of the microphone's two in a transfer.
        Expect("its sound card takes a computer's sound and gives a recording",
            s_port.Sound(LoudIds) == "0x01 1536, 0x01 1536, 0x82 768, 0x82 768", s_port.Sound(LoudIds));
        TriggersAnswer(one);
        // The last slot of the list, so its delete moves none. The checks
        // below need sixteen of their own.
        new PadForge.MainWindowShell(s_core).DeleteNow(awayKeys.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(1));
        var keys = Add(VirtualControllerType.KeyboardMouse, pad, null);
        keys.Mappings.First(m => m.TargetSettingName == "KbmKeyA0").LoadDescriptor("Button 0");
        Wait(20, () => keys.CableNote != "");
        string told = Told(loud, "DualSense (PS5)");
        Expect("the keys are told the DualSense", keys.CableNote == told, keys.CableNote);
        s_core.Input.SwapSlots(away.PadIndex, loud.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(3));
        told = Told(loud, "DualSense (PS5)");
        Expect("and still are once it stands above the unplugged one", keys.CableNote == told && s_port.Says() == LoudIds,
            keys.CableNote + " " + s_port.Says());
        Off(away);
        Off(keys);
        s_core.Pump(TimeSpan.FromSeconds(2));

        // An Xbox 360 pad's layout follows it past an unplugged one the same
        // way.
        Off(loud);
        Wait(20, () => s_port.Says() == "");
        var layout = Add(VirtualControllerType.Xbox, pad, Xbox360);
        Wait(20, () => s_port.Says() == "045e:028e");
        layout.Xbox360LayoutBar.Layout = BoxModel.Xbox360Layouts.Alone;
        bool Alone() => HIDMaestro.PortDevice.OnPorts().Single().Device.GamepadAlone;
        bool before = Alone();
        s_core.Input.SwapSlots(awayXbox.PadIndex, layout.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("an Xbox 360 pad's layout stays its own above an unplugged one", before && Alone(), before + ", then " + Alone());
        Off(layout);
        Off(awayXbox);
        Wait(20, () => s_port.Says() == "");
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);

        // Two slots of a list that cannot share the port, moved past each
        // other. The one left out keeps its words and comes once it fits.
        var plain = Add(VirtualControllerType.PlayStation, pad, Ds4);
        Wait(20, () => plain.CableNote != "");
        Expect("a DualShock 4 beside it is told the other's preset", plain.CableNote == Told(LoudName), plain.CableNote);
        s_core.Input.SwapSlots(loud.PadIndex, plain.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(6));
        Expect("and still is once it stands above it", s_port.Says() == LoudIds && plain.CableNote == Told(LoudName),
            plain.CableNote + " " + s_port.Says());
        Off(loud);
        Wait(20, () => s_port.Says() == Ds4Ids);
        s_core.Pump(TimeSpan.FromSeconds(2));
        Expect("it comes once the DualSense is off", s_port.Says() == Ds4Ids && plain.CableNote == "", "[" + s_port.Says() + "] " + plain.CableNote);

        // Seven devices fill the port. The eighth is a pad, then a MIDI slot.
        // The first is made anew, whatever the check above left.
        Off(plain);
        s_core.Pump(TimeSpan.FromSeconds(2));
        On(plain);
        Wait(20, () => s_port.Says() == Ds4Ids);
        var full = new List<PadViewModel> { plain };
        for (int i = 0; i < 6; i++) full.Add(Add(VirtualControllerType.PlayStation, pad, Ds4));
        Wait(60, () => s_port.Live().Length == 7);
        var eighth = Add(VirtualControllerType.PlayStation, pad, Ds4);
        Wait(20, () => eighth.CableNote != "");
        Expect("an eighth pad is told it has no room", s_port.Live().Length == 7 && eighth.CableNote == NoRoom, eighth.CableNote + " " + s_port.Live().Length);
        Off(full[1]);
        Wait(20, () => s_port.Live().Length == 7 && eighth.CableNote == "");
        Expect("it comes once another is off", s_port.Live().Length == 7 && !Failed(eighth), s_port.Live().Length + " devices, left out: " + Failed(eighth));
        var midi = Add(VirtualControllerType.Midi, pad, null);
        Wait(20, () => midi.CableNote != "");
        Expect("a MIDI controller as the eighth is told so", midi.CableNote == NoRoom, "[" + midi.CableNote + "]");
        Expect("and in the message line", s_said.Contains(Line(midi)), s_said.Count + " lines");
        Off(full[2]);
        Wait(20, () => s_port.Says().Contains("midi"));
        Expect("it comes once another is off, too", s_port.Says().Contains("midi") && midi.CableNote == "", s_port.Says());

        // Six pads leave a Keyboard + Mouse slot room for its keyboard alone.
        Off(midi);
        Wait(20, () => s_port.Live().Length == 6);
        On(keys);
        Wait(20, () => keys.CableNote != "");
        Expect("a keyboard and a mouse beside six pads are told so", s_port.Live().Length == 6 && keys.CableNote == NoRoom,
            "[" + keys.CableNote + "] " + s_port.Live().Length);
        Off(full[3]);
        Wait(20, () => s_port.Live().Length == 7);
        Expect("both come once a pad is off", s_port.Live().Length == 7 && keys.CableNote == "", s_port.Says());

        // A MIDI slot beside a DualSense with its audio, and the message line,
        // which PadForge writes in other words for a MIDI slot.
        foreach (var slot in full.Append(eighth).Append(keys)) Off(slot);
        Wait(20, () => s_port.Live().Length == 0);
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        On(midi);
        Wait(20, () => midi.CableNote != "");
        Expect("a MIDI controller is told the DualSense", midi.CableNote == Told(loud, "DualSense (PS5)"), midi.CableNote);
        Expect("and so does the message line", s_said.Contains(Line(midi)), s_said.Count + " lines");
        Off(midi);
        s_core.Pump(TimeSpan.FromSeconds(1));
        Expect("which goes with it", s_core.ViewModel.StatusText.Contains(CannotShare) is false, "[" + s_core.ViewModel.StatusText.Replace("\n", " / ") + "]");

        // A slot left out whose pad is then unplugged keeps none out that has
        // its pad, though it is the first of the two.
        (other, second) = Plug(Second, "Second Pad");
        var gone = Add(VirtualControllerType.PlayStation, second, Ds4);
        Wait(20, () => Failed(gone));
        SDL.SDL_DetachVirtualJoystick(other);
        s_core.Pump(TimeSpan.FromSeconds(2));
        var last = Add(VirtualControllerType.Xbox, pad, "xbox-series-xs");
        Wait(20, () => Failed(last));
        s_core.Pump(TimeSpan.FromSeconds(2));
        Expect("two are left out beside the DualSense", gone.PadIndex < last.PadIndex && gone.CableNote == Told(LoudName)
                && last.CableNote == Told("PlayStation, " + LoudName) && s_port.Says() == LoudIds,
            "[" + gone.CableNote + "] [" + last.CableNote + "] " + s_port.Says());
        Off(loud);
        Wait(20, () => s_port.Says() == "045e:0b12");
        s_core.Pump(TimeSpan.FromSeconds(2));
        Expect("the one whose pad is there comes ahead of the one whose pad is unplugged",
            s_port.Says() == "045e:0b12" && last.CableNote == "", "[" + s_port.Says() + "] " + last.CableNote);
        Off(last);
        Off(gone);
        Wait(20, () => s_port.Says() == "");

        // The same after the port was free for a while with none to take it.
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        (other, second) = Plug(Second, "Second Pad");
        s_core.Pump(TimeSpan.FromSeconds(1));
        On(gone);
        Wait(20, () => Failed(gone));
        SDL.SDL_DetachVirtualJoystick(other);
        s_core.Pump(TimeSpan.FromSeconds(2));
        bool out1 = Failed(gone);
        Off(loud);
        Wait(20, () => s_port.Says() == "");
        s_core.Pump(TimeSpan.FromSeconds(3));
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        On(last);
        Wait(20, () => Failed(last));
        s_core.Pump(TimeSpan.FromSeconds(2));
        Off(loud);
        Wait(15, () => s_port.Says() == "045e:0b12");
        Expect("and does so again after the port stood free", out1 && s_port.Says() == "045e:0b12" && last.CableNote == "",
            out1 + " [" + s_port.Says() + "] " + last.CableNote);
        Off(last);
        Wait(20, () => s_port.Says() == "");
        (other, second) = Plug(Second, "Second Pad");
        Wait(20, () => s_port.Says() == Ds4Ids);
        Expect("the other comes once its pad is back", s_port.Says() == Ds4Ids && gone.CableNote == "", "[" + s_port.Says() + "] " + gone.CableNote);
        SDL.SDL_DetachVirtualJoystick(other);
        Off(gone);
        Wait(20, () => s_port.Says() == "");

        // The DualSense's pad is unplugged, and PadForge takes its controller
        // away after a while. The one left out is in use and has the port
        // then. Once the pad is back, one of the two has it and the other one
        // its words.
        int idle = s_core.ViewModel.Settings.HmInactivityDestroyTimeoutSeconds;
        s_core.ViewModel.Settings.HmInactivityDestroyTimeoutSeconds = 5;
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        (other, second) = Plug(Second, "Second Pad");
        s_core.Pump(TimeSpan.FromSeconds(1));
        On(gone);
        Wait(20, () => gone.CableNote != "");
        bool waits = s_port.Says() == LoudIds && gone.CableNote == Told(LoudName);
        SDL.SDL_DetachVirtualJoystick(one);
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("one whose pad has just left keeps the port", waits && s_port.Says() == LoudIds && gone.CableNote != "",
            waits + " [" + s_port.Says() + "] " + gone.CableNote);
        Wait(20, () => s_port.Says() == Ds4Ids);
        s_core.Pump(TimeSpan.FromSeconds(1));
        Expect("and gives it to the one in use after a while", s_port.Says() == Ds4Ids && gone.CableNote == "",
            "[" + s_port.Says() + "] " + gone.CableNote);
        (one, pad) = Plug(First, "Room Pad");
        Wait(20, () => loud.CableNote + gone.CableNote != "");
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("and one of the two is told so when the pad is back",
            s_port.Says() == Ds4Ids && gone.CableNote == "" && loud.CableNote.StartsWith(CannotShare)
            || s_port.Says() == LoudIds && loud.CableNote == "" && gone.CableNote.StartsWith(CannotShare),
            "[" + s_port.Says() + "] [" + loud.CableNote + "] [" + gone.CableNote + "]");
        s_core.ViewModel.Settings.HmInactivityDestroyTimeoutSeconds = idle;
        SDL.SDL_DetachVirtualJoystick(other);
        Off(gone);
        Off(loud);
        Wait(20, () => s_port.Says() == "");

        // The one left out takes the controller of another in a move.
        On(plain);
        foreach (var slot in full.Skip(1)) On(slot);
        Wait(60, () => s_port.Live().Length == 7);
        On(eighth);
        Wait(20, () => eighth.CableNote != "");
        s_core.Input.SwapSlots(full[1].PadIndex, eighth.PadIndex);
        Wait(20, () => full[1].CableNote != "");
        s_core.Pump(TimeSpan.FromSeconds(2));
        Expect("a move hands the controller to the one left out", eighth.CableNote == "" && full[1].CableNote == NoRoom && s_port.Live().Length == 7,
            "[" + eighth.CableNote + "] [" + full[1].CableNote + "] " + s_port.Live().Length);
        Off(eighth);
        Wait(20, () => s_port.Live().Length == 7 && full[1].CableNote == "");
        s_core.Pump(TimeSpan.FromSeconds(1));
        Expect("and the other comes once there is room", s_port.Live().Length == 7 && full[1].CableNote == "", s_port.Live().Length + " " + full[1].CableNote);
        foreach (var slot in full) Off(slot);
        Wait(20, () => s_port.Live().Length == 0);

        // A move while a create waits for the port to let a device go.
        PadViewModel below = full[3], retyped = full[4], above = full[5];
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        On(below);
        Wait(20, () => below.CableNote != "");
        s_port.UnplugMs = 3000;
        loud.ProfileId = "dualsense-edge-composite";
        s_core.Pump(TimeSpan.FromSeconds(1));
        s_core.Input.SwapSlots(loud.PadIndex, below.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(8));
        s_port.UnplugMs = 0;
        Expect("a move during a create leaves the words", below.CableNote.StartsWith(CannotShare) && s_port.Says() == "054c:0df2",
            "[" + below.CableNote + "] " + s_port.Says());
        Off(loud);
        Wait(20, () => s_port.Says() == Ds4Ids);
        Expect("and the one left out comes", s_port.Says() == Ds4Ids, "[" + s_port.Says() + "]");
        Off(below);
        loud.ProfileId = Loud;
        Wait(20, () => s_port.Says() == "");

        // A create that fails before it asks the port is no matter of room.
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        On(retyped);
        Wait(20, () => retyped.CableNote != "");
        string first = retyped.CableNote;
        retyped.ProfileId = "no-such-preset";
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("a preset that is not there is no matter of room", first != "" && Failed(retyped) && retyped.CableNote == "",
            Failed(retyped) + " [" + retyped.CableNote + "]");
        retyped.ProfileId = Ds4;
        Wait(20, () => retyped.CableNote != "");
        retyped.OutputType = VirtualControllerType.Extended;
        retyped.ProfileId = "no-such-preset";
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("and none on another type", Failed(retyped) && retyped.CableNote == "",
            s_core.Input.Engine.SlotControllerTypes[retyped.PadIndex] + " " + Failed(retyped) + " [" + retyped.CableNote + "]");
        retyped.OutputType = VirtualControllerType.PlayStation;
        retyped.ProfileId = Ds4;
        Wait(20, () => retyped.CableNote != "");
        // A keyboard's profile is none for a pad, and is refused before the
        // port is asked.
        retyped.ProfileId = BoxModel.BoxInput.KeyboardId;
        s_core.Pump(TimeSpan.FromSeconds(3));
        Expect("and none with a preset that the box does not present", Failed(retyped) && retyped.CableNote == "",
            Failed(retyped) + " [" + retyped.CableNote + "]");
        retyped.ProfileId = Ds4;
        Off(retyped);
        Off(loud);
        Wait(20, () => s_port.Says() == "");

        // A pad that comes back after its slot moved down.
        s_core.Input.SwapSlots(gone.PadIndex, above.PadIndex);
        On(gone);
        On(above);
        Wait(20, () => s_port.Says() == Ds4Ids);
        s_core.Pump(TimeSpan.FromSeconds(1));
        s_core.Input.SwapSlots(gone.PadIndex, above.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(1));
        (other, second) = Plug(Second, "Second Pad");
        Wait(10, () => s_port.Live().Length == 2);
        Expect("a pad that comes back after its slot moved gets its controller", !Failed(gone) && s_port.Says() == Ds4Ids + " " + Ds4Ids,
            Failed(gone) + " [" + s_port.Says() + "]");
        Off(above);
        Wait(20, () => s_port.Live().Length == 1);
        s_core.Pump(TimeSpan.FromSeconds(1));
        Expect("and keeps it once the other is off", s_port.Says() == Ds4Ids, "[" + s_port.Says() + "]");
        On(above);
        Wait(20, () => s_port.Live().Length == 2);
        Expect("and the other comes back beside it", s_port.Live().Length == 2 && !Failed(above), Failed(above) + " [" + s_port.Says() + "]");
        Off(above);
        Off(gone);
        Wait(20, () => s_port.Says() == "");

        // An Xbox 360 pad whose slot moves past another while it is made keeps
        // its own layout, not that of the slot whose place it had.
        layout.ProfileId = "xbox-series-xs";
        On(layout);
        Wait(20, () => s_port.Says() == "045e:0b12");
        s_port.UnplugMs = 3000;
        layout.ProfileId = Xbox360;
        s_core.Pump(TimeSpan.FromSeconds(1));
        s_core.Input.SwapSlots(awayXbox.PadIndex, layout.PadIndex);
        Wait(20, () => s_port.Says() == "045e:028e");
        s_port.UnplugMs = 0;
        s_core.Pump(TimeSpan.FromSeconds(1));
        Expect("an Xbox 360 pad moved while it is made keeps its layout", s_port.Devices().Select(d => d.GamepadAlone).SequenceEqual(new[] { true })
            && awayXbox.Xbox360LayoutBar.Layout == BoxModel.Xbox360Layouts.Four,
            s_port.Says() + " alone " + string.Join(" ", s_port.Devices().Select(d => d.GamepadAlone)));
        Off(layout);
        Wait(20, () => s_port.Says() == "");

        // An Xbox controller and a Nintendo one. Each is told the Nintendo
        // preset, so that both are what the cable's numbers say.
        string nintendo = "Nintendo, " + HMaestroProfileCatalog.DisplayName(HMaestroProfileCatalog.GetProfileById("switch-pro"));
        retyped.OutputType = VirtualControllerType.Nintendo;
        retyped.ProfileId = "switch-pro";
        On(retyped);
        Wait(20, () => s_port.Says() == "057e:2009");
        On(layout);
        Wait(20, () => layout.CableNote != "");
        Expect("an Xbox controller beside a Nintendo one is told its preset", layout.CableNote == Told(nintendo), "[" + s_port.Says() + "] " + layout.CableNote);
        Off(retyped);
        Wait(20, () => s_port.Says() == "045e:028e");
        On(retyped);
        Wait(20, () => retyped.CableNote != "");
        Expect("and the Nintendo one beside it names it for the other", retyped.CableNote == Told(layout, nintendo), "[" + s_port.Says() + "] " + retyped.CableNote);
        Off(retyped);
        Off(layout);
        retyped.OutputType = VirtualControllerType.PlayStation;
        retyped.ProfileId = Ds4;
        Wait(20, () => s_port.Says() == "");

        // A slot below the one left out is deleted, and the slots move down.
        On(loud);
        Wait(20, () => s_port.Says() == LoudIds);
        var places = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.PlayStation).ToList();
        var lowest = full.OrderBy(v => places.IndexOf(v.PadIndex)).Last();
        On(lowest);
        Wait(20, () => lowest.CableNote != "");
        int was = lowest.PadIndex;
        new PadForge.MainWindowShell(s_core).DeleteNow(away.PadIndex);
        s_core.Pump(TimeSpan.FromSeconds(6));
        var pads = s_core.ViewModel.Pads;
        var noted = pads.Where(v => v.CableNote != "").Select(v => v.PadIndex).ToArray();
        Expect("a deleted slot leaves the words with the one left out", noted.Length == 1 && noted[0] == was - 1 && s_port.Says() == LoudIds,
            string.Join(",", noted) + " " + s_port.Says());
        int loudAt = Enumerable.Range(0, InputManager.MaxPads).First(i => SettingsManager.SlotCreated[i] && SettingsManager.SlotEnabled[i] && s_core.ViewModel.Pads[i].ProfileId == Loud);
        SettingsManager.SlotEnabled[loudAt] = false;
        Wait(20, () => s_port.Says() == Ds4Ids);
        Expect("and it comes once the DualSense is off, too", s_port.Says() == Ds4Ids, "[" + s_port.Says() + "]");

        // Reset to Defaults deletes every controller, and what was picked for
        // an Xbox 360 pad's layout goes with them.
        var bars = pads.Select(v => v.Xbox360LayoutBar).ToArray();
        int Picked() => bars.Count(b => b.Layout == BoxModel.Xbox360Layouts.Alone);
        int picked = Picked();
        s_core.ViewModel.Settings.ResetCommand.Execute(null);
        s_core.Pump(TimeSpan.FromSeconds(2));
        Expect("a reset takes the picked layouts with the controllers", picked > 0 && Picked() == 0 && !SettingsManager.SlotCreated.Any(c => c),
            picked + " picked, then " + Picked() + ", with " + SettingsManager.SlotCreated.Count(c => c) + " controllers left");
    }

    /// <summary>A real G29 sends the highest value for a pedal that nobody
    /// presses and 0 for one on the floor. Its report has the accelerator at
    /// byte 6, the brake at 7 and the clutch at 8 (Z, Rz and Y of its
    /// descriptor, and lg4ff_raw_event in Linux's hid-lg4ff.c). A wheel sends
    /// its pedals that way once its preset is picked, with Customize on or
    /// off. A count or a force feedback switch that is not the preset's gives
    /// it PadForge's plain report, which has every pedal at 0 until it is
    /// pressed. One that 7.0.0 saved goes on sending what it sent there until
    /// its preset is picked again.</summary>
    static void PedalsOfAWheel()
    {
        var (id, pad) = Plug(Driving, "Driving Pad");
        if (pad == null) return;
        var vm = Add(VirtualControllerType.Extended, pad, Wheel);
        // The three pedals at rest, and with the pad's right trigger, which
        // is the accelerator, all the way down.
        string Pedals(int length, int first, int count)
        {
            string Now() => s_port.Newest(WheelIds) is { } r && r.Length == length ? Convert.ToHexString(r, first, count) : "";
            void Trigger(short to) => SDL.SDL_SetJoystickVirtualAxis(SDL.SDL_OpenJoystick(id), 5, to);
            Wait(20, () => Now() != "");
            s_core.Pump(TimeSpan.FromSeconds(1));
            string rest = Now();
            Trigger(short.MaxValue);
            Wait(5, () => Now() != rest);
            s_core.Pump(TimeSpan.FromSeconds(1));
            string pressed = Now();
            Trigger(short.MinValue);
            Wait(5, () => Now() == rest);
            s_port.Forget();
            return rest + " " + pressed;
        }
        string got = Pedals(12, 6, 3);
        Expect("a wheel's own report has its pedals at the top and the pressed one at 0", got == "FFFFFF 00FFFF" && vm.ExtendedConfig.Customize, got);
        vm.ExtendedConfig.ProductString = "Room Wheel";
        got = Pedals(12, 6, 3);
        Expect("and keeps that report under another name", got == "FFFFFF 00FFFF", got);
        vm.ExtendedConfig.ForceFeedbackEnabled = true;
        got = Pedals(16, 5, 6);
        Expect("with force feedback of the user's they are at 0 and the pressed one at the top", got == "000000000000 FFFF00000000", got);
        vm.ExtendedConfig.Customize = false;
        got = Pedals(12, 6, 3);
        Expect("with Customize off the wheel has its own report again", got == "FFFFFF 00FFFF", got);
        vm.TakeStoredExtendedConfig(new ExtendedSlotConfigData { SlotIndex = vm.PadIndex, ThumbstickCount = 1, TriggerCount = 2, PovCount = 1, ButtonCount = 25, Customize = false });
        got = Pedals(12, 6, 3);
        Expect("a wheel that 7.0.0 saved sends what it sent there", got == "000080 FF0080", got);
        vm.TakeStoredExtendedConfig(new ExtendedSlotConfigData { SlotIndex = vm.PadIndex, ThumbstickCount = 1, TriggerCount = 2, PovCount = 1, ButtonCount = 25, Customize = true });
        got = Pedals(14, 5, 4);
        Expect("one that it saved with Customize on sends the plain report", got == "00000000 FFFF0000", got);
        vm.ProfileId = "logitech-g27";
        Wait(20, () => s_port.Says() == "046d:c29b");
        vm.ProfileId = Wheel;
        got = Pedals(12, 6, 3);
        Expect("until its preset is picked again", got == "FFFFFF 00FFFF", got);
        new PadForge.MainWindowShell(s_core).DeleteNow(vm.PadIndex);
        SDL.SDL_DetachVirtualJoystick(id);
        Wait(20, () => Find(Driving) == null && s_port.Says() == "");
    }

    /// <summary>What HIDMaestro does for Windows' host controller alone: it
    /// serves a full-speed device with bulk endpoints as a high-speed one. On a
    /// port of the box every device has its own speed and
    /// configuration.</summary>
    static void PresetsOnARealPort()
    {
        var (id, pad) = Plug(Driving, "Port Pad");
        if (pad == null) return;
        foreach (var (type, preset, ids) in new[] {
            (VirtualControllerType.Nintendo, "switch2-pro-controller-composite", "057e:2069"),
            (VirtualControllerType.Extended, "steam-deck-composite", "28de:1205") })
        {
            int before = s_port.Unchanged;
            var vm = Add(type, pad, preset);
            Wait(20, () => s_port.Says() == ids);
            Expect(preset + " goes out as it is", s_port.Says() == ids && s_port.Unchanged > before && s_port.Changed == null,
                "[" + s_port.Says() + "] " + (s_port.Changed ?? s_port.Unchanged + " devices"));
            new PadForge.MainWindowShell(s_core).DeleteNow(vm.PadIndex);
            Wait(20, () => s_port.Says() == "");
        }
        SDL.SDL_DetachVirtualJoystick(id);
        Wait(20, () => Find(Driving) == null && s_port.Says() == "");
    }

    /// <summary>A program speaks Nintendo's protocol with a preset and then
    /// rumbles both sides at full strength (hid-nintendo.c,
    /// joycon_encode_rumble). HIDMaestro decodes the one motor that an N64 pad
    /// or a right Joy-Con has, and the pair of a charging grip.</summary>
    static void PadsWithOneMotor()
    {
        var (id, pad) = Plug(Driving, "Motor Pad");
        if (pad == null) return;
        foreach (var (preset, ids, plays) in new[] {
            ("n64-nso-usb", "057e:2019", "65535 0"), ("joycon-r-usb", "057e:200e", "0 65535"), ("joycon-charging-grip", "057e:200e", "65535 65535") })
        {
            var hello = new byte[64];
            (hello[0], hello[1]) = (0x80, 0x02);
            s_port.Hello[ids] = hello;
            var vm = Add(VirtualControllerType.Extended, pad, preset);
            Wait(20, () => s_port.Newest(ids).Length == 64 && s_port.Newest(ids)[0] == 0x30);
            string Motors() => s_core.Input.Engine.VibrationStates[vm.PadIndex] is { } v ? v.LeftMotorSpeed + " " + v.RightMotorSpeed : "";
            s_port.Tell(ids, new byte[] { 0x10, 0x00, 0x00, 0xC9, 0x40, 0x72, 0x00, 0xC9, 0x40, 0x72 });
            Wait(5, () => Motors() == plays);
            string got = Motors();
            s_port.Tell(ids, new byte[] { 0x10, 0x01, 0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40 });
            Wait(5, () => Motors() == "0 0");
            Expect("a program's rumble to " + preset + " arrives and ends", got == plays && Motors() == "0 0", got + ", then " + Motors() + ", " + s_port.Last(ids));
            new PadForge.MainWindowShell(s_core).DeleteNow(vm.PadIndex);
            Wait(20, () => s_port.Says() == "");
            s_port.Hello.TryRemove(ids, out _);
        }
        SDL.SDL_DetachVirtualJoystick(id);
        Wait(20, () => Find(Driving) == null && s_port.Says() == "");
    }

    /// <summary>The page of a controller without a device offers one. Once
    /// that controller is deleted, the next one moves to its number, and the
    /// offer must not stand there, least of all for the device it has.</summary>
    static void AnOfferGoesWithItsController()
    {
        var (id, pad) = Plug(Offered, "Offered Pad");
        if (pad == null) return;
        var vm = s_core.ViewModel;
        s_core.CreateController(VirtualControllerType.PlayStation, Guid.Empty);
        s_core.CreateController(VirtualControllerType.PlayStation, pad.InstanceGuid);
        s_core.Pump(TimeSpan.FromSeconds(1));
        string tag = vm.SelectedNavTag;
        vm.SelectedNavTag = "Pad1";
        s_core.Input.ReEvaluateAssignOffersForNav();
        var first = vm.Pads[0];
        Expect("a controller without a device is offered one", first.HasAssignOffer && first.AssignOfferGuid == pad.InstanceGuid
            && first.MappedDevices.Count == 0, first.HasAssignOffer + ", devices " + first.MappedDevices.Count);
        new PadForge.MainWindowShell(s_core).DeleteNow(0);
        Wait(3, () => vm.Pads[0].MappedDevices.Count == 1 && !vm.Pads[0].HasAssignOffer);
        first = vm.Pads[0];
        Expect("which goes with it as the next one takes its number", first.MappedDevices.Count == 1 && !first.HasAssignOffer,
            "devices " + first.MappedDevices.Count + ", offer " + first.HasAssignOffer);
        new PadForge.MainWindowShell(s_core).DeleteNow(0);
        vm.SelectedNavTag = tag;
        SDL.SDL_DetachVirtualJoystick(id);
        Wait(20, () => Find(Offered) == null);
        s_core.Pump(TimeSpan.FromSeconds(1));
    }

    /// <summary>Two controllers of one model share every ID but their own. In
    /// one profile each plays on its own place, in the other the first one plays
    /// on both. After each change every place has the controller that the profile
    /// names, though that one is off. The other one stands in for it once it has
    /// no place here any more.</summary>
    static void TwoOfOneModelKeepTheirPlaces()
    {
        var (idA, a) = Plug(Twin, "Twin Pad");
        if (a == null) return;
        uint idB = Attach(Twin, "Twin Pad");
        UserDevice b = null;
        Wait(20, () => (b = Find(Twin, a.InstanceGuid)) != null);
        Expect("a second controller of the model is one of its own", b != null, "id " + idB);
        if (b == null) return;
        var first = Add(VirtualControllerType.PlayStation, a, Ds4);
        var second = Add(VirtualControllerType.PlayStation, b, Ds4);
        string Places() => string.Join(" ", new[] { ("A", a), ("B", b) }.SelectMany(p => SettingsManager.GetAssignedSlots(p.Item2.InstanceGuid)
            .Select(s => p.Item1 + (s == first.PadIndex ? "1" : s == second.PadIndex ? "2" : "?"))));
        string Change(PadForge.Services.ProfileData to)
        {
            s_core.Input.LoadProfile(to.Id);
            s_core.Pump(TimeSpan.FromMilliseconds(500));
            return Places();
        }
        var each = s_core.Input.CreateSnapshotProfile("Each on one", "");
        s_core.Devices.SetDeviceSlotAssignment(b.InstanceGuid, second.PadIndex, false);
        s_core.Devices.SetDeviceSlotAssignment(a.InstanceGuid, second.PadIndex, true);
        var both = s_core.Input.CreateSnapshotProfile("One on both", "");
        string was = Places(), now = Change(each);
        Expect("each of two controllers of one model has its own place again", was == "A1 A2" && now == "A1 B2", was + ", then " + now);
        string back = Change(both);
        now = Change(each);
        Expect("and again after another round", back == "A1 A2" && now == "A1 B2", back + ", then " + now);
        SDL.SDL_DetachVirtualJoystick(idA);
        Wait(20, () => Find(Twin) is { } left && left.InstanceGuid == b.InstanceGuid && Find(Twin, b.InstanceGuid) == null);
        back = Change(both);
        now = Change(each);
        Expect("one that is off keeps its places, and the other one has its own", back == "A1 A2" && now == "A1 B2", back + ", then " + now);
        SettingsManager.RemoveDevice(a.InstanceGuid);
        was = Places();
        back = Change(both);
        Expect("the one that is here takes the places of one that was removed", was == "B2" && back == "B1 B2", was + ", then " + back);
        s_core.Input.DeleteProfile(each.Id);
        s_core.Input.DeleteProfile(both.Id);
        s_core.Pump(TimeSpan.FromMilliseconds(500));
        while (Enumerable.Range(0, InputManager.MaxPads).LastOrDefault(i => SettingsManager.SlotCreated[i], -1) is var last and >= 0)
            new PadForge.MainWindowShell(s_core).DeleteNow(last);
        SDL.SDL_DetachVirtualJoystick(idB);
        Wait(20, () => Find(Twin) == null && s_port.Says() == "");
        s_core.Pump(TimeSpan.FromSeconds(1));
    }

    /// <summary>The message line for a slot that is left out.</summary>
    static string Line(PadViewModel vm) => "Error: " + BoxModel.CableRoom.Label(vm.PadIndex) + " could not be created.\n" + vm.CableNote;

    /// <summary>The line of a controller that has to change itself.</summary>
    static string Told(string preset) => CannotShare + " It can once it is set to " + preset + ".";

    static string Told(PadViewModel other, string preset) => CannotShare + " It can once " + BoxModel.CableRoom.Label(other.PadIndex) + " is set to " + preset + ".";

    static bool Failed(PadViewModel vm) => s_core.Input.Engine.IsVirtualControllerCreateFailed(vm.PadIndex);

    static void Wait(int seconds, Func<bool> until) => s_core.Pump(TimeSpan.FromSeconds(seconds), until);

    static void Off(PadViewModel vm) => SettingsManager.SlotEnabled[vm.PadIndex] = false;

    static void On(PadViewModel vm) => SettingsManager.SlotEnabled[vm.PadIndex] = true;

    /// <summary>A slot made for the pad, on a preset before its first
    /// create.</summary>
    static PadViewModel Add(VirtualControllerType type, UserDevice pad, string preset)
    {
        var before = (bool[])SettingsManager.SlotCreated.Clone();
        s_core.CreateController(type, pad.InstanceGuid);
        int slot = Enumerable.Range(0, InputManager.MaxPads).First(i => SettingsManager.SlotCreated[i] && !before[i]);
        var vm = s_core.ViewModel.Pads[slot];
        if (preset != null) vm.ProfileId = preset;
        else s_core.Pump(TimeSpan.FromSeconds(3));
        Console.WriteLine("SLOT " + slot + " " + type + " " + (preset ?? "") + " at " + CoreCheck.Now());
        return vm;
    }

    /// <summary>A game puts an effect on the right trigger of the DualSense:
    /// the mode, then a mask of the zones of the pull it works in, here all
    /// but the first. The pad's own report says which effect runs and whether
    /// the pull is in it. PadForge's frame has zeros there, and HIDMaestro
    /// fills them in (TriggerEffects.cs, RawTriggerStatus).</summary>
    static void TriggersAnswer(uint id)
    {
        string Status()
        {
            var r = s_port.Newest(LoudIds);
            return r.Length == 64 ? r[42].ToString("x2") + r[43].ToString("x2") + r[48].ToString("x2") : r.Length + " bytes";
        }
        string Soon(string want)
        {
            Wait(5, () => Status() == want);
            return Status();
        }
        void Effect(byte mode)
        {
            var report = new byte[48];
            (report[0], report[1], report[11], report[12], report[13]) = (0x02, 0x04, mode, 0xFE, 0x03);
            s_port.Tell(LoudIds, report);
        }
        void Pull(short to) => SDL.SDL_SetJoystickVirtualAxis(SDL.SDL_OpenJoystick(id), 5, to);

        string said = Soon("090900");
        Effect(0x21);
        said += " " + Soon("090901");
        Pull(short.MaxValue);
        said += " " + Soon("190901");
        Pull(short.MinValue);
        said += " " + Soon("090901");
        Effect(0x05);
        said += " " + Soon("090900");
        Expect("a game reads from it what its trigger does", said == "090900 090901 190901 090901 090900", said);
    }

    static (uint Id, UserDevice Pad) Plug(ushort product, string called)
    {
        uint id = Attach(product, called);
        UserDevice pad = null;
        Wait(20, () => (pad = Find(product)) != null);
        Expect(called + " reaches the Devices list", pad != null, "id " + id);
        return (id, pad);
    }

    static uint Attach(ushort product, string called)
    {
        var desc = new SDL.SDL_VirtualJoystickDesc
        {
            version = (uint)Marshal.SizeOf<SDL.SDL_VirtualJoystickDesc>(),
            type = (ushort)SDL.SDL_JoystickType.SDL_JOYSTICK_TYPE_GAMEPAD,
            vendor_id = Vendor,
            product_id = product,
            naxes = 6,
            nbuttons = 15,
            name = Marshal.StringToCoTaskMemUTF8(called),
        };
        return SDL.SDL_AttachVirtualJoystick(ref desc);
    }

    static UserDevice Find(ushort product, Guid not = default)
    {
        var rows = s_core.ViewModel.Devices.Devices.OfType<DeviceRowViewModel>().Select(r => r.InstanceGuid).ToHashSet();
        lock (SettingsManager.UserDevices.SyncRoot)
            return SettingsManager.UserDevices.Items.FirstOrDefault(d => d.IsOnline && d.VendorId == Vendor && d.ProdId == product && d.InstanceGuid != not && rows.Contains(d.InstanceGuid));
    }

    /// <summary>The bridge takes the controllers first, whatever port they
    /// have, since the composite has the first device's IDs and names
    /// (BoxGadget.Members). And a preset with more endpoints than the port is
    /// refused alone, while every other one is taken.</summary>
    static void ControllersFirst()
    {
        var on = new[]
        {
            ("keyboard", BoxModel.CableRoom.Form(BoxModel.BoxInput.KeyboardId)), ("mouse", BoxModel.CableRoom.Form(BoxModel.BoxInput.MouseId)),
            ("midi", BoxModel.BoxMidiEndpoint.OnCable), ("pad", BoxModel.CableRoom.Form(Ds4)), ("other", BoxModel.CableRoom.Form("switch-pro")),
        };
        string order = string.Join(" ", BoxModel.BoxGadget.Members(on));
        Expect("controllers stand first on the cable", order == "pad other keyboard mouse midi", order);
        var refused = HMaestroProfileCatalog.AllProfiles.Where(p => BoxModel.CableRoom.Form(p.Id) is { } form
            && BoxModel.BoxGadget.Refusal(form, Array.Empty<BoxModel.BoxDeviceInfo>()) != null).Select(p => p.Id).ToList();
        Expect("the one preset too large for the port is refused alone", refused.Count == 1 && refused[0] == "xbox-360-wireless", string.Join(" ", refused));
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var leftOut = new PadViewModel(0).PresetsLeftOut;
        Expect("and the page's Preset leaves it out", leftOut.SequenceEqual(refused), string.Join(" ", leftOut));
        Expect("asked for at once the second time", ReferenceEquals(leftOut, new PadViewModel(1).PresetsLeftOut), "after " + watch.ElapsedMilliseconds + " ms");
    }

    /// <summary>A bridge that ends by itself is started again, soon at first
    /// and once in a while from then on, until its port is unplugged. From
    /// then on it says nothing twice, so a board without the bridge's driver
    /// does not put the same lines on its card each minute. A script that ends
    /// at once, after gadget-run's lines for such a board, stands in for
    /// it.</summary>
    static void TheBridgeStartsAgain()
    {
        string folder = Directory.CreateTempSubdirectory("room-check").FullName, runs = Path.Combine(folder, "runs"), script = Path.Combine(folder, "run.sh");
        File.WriteAllText(script, "echo run >> " + runs + "\necho gadget-run: socket, uptime $(cut -d' ' -f1 /proc/uptime)\n"
            + "echo gadget-run: no USB device controller under /sys/class/udc\n");
        var lines = new System.Collections.Concurrent.ConcurrentQueue<string>();
        var port = new BoxModel.BoxGadget(script, null, lines.Enqueue, false) { RestartMs = 20, RestartLateMs = 600 };
        int Runs() => File.Exists(runs) ? File.ReadAllLines(runs).Length : 0;
        bool Within(int seconds, Func<bool> done)
        {
            for (var until = DateTime.UtcNow.AddSeconds(seconds); !done() && DateTime.UtcNow < until;) Thread.Sleep(10);
            return done();
        }
        port.LinkDown += (at, word) => port.Note("link down on port " + at + " (" + word + ")");
        port.Plug(0, "socket", BoxModel.CableRoom.Form(Ds4));
        Expect("a bridge that ends at once is started five times more at once", Within(20, () => Runs() >= 6), Runs() + " runs");
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Within(20, () => Runs() >= 8);
        Expect("and goes on being started, with longer waits", Runs() == 8 && watch.ElapsedMilliseconds > 900
            && lines.Count(l => l.EndsWith("Starting it again.")) == 5 && lines.Any(l => l.EndsWith("Starting it again in a minute.")),
            Runs() + " runs, the last two in " + watch.ElapsedMilliseconds + " ms");
        // The five quick starts say everything, and the ones after them
        // together once more at most.
        string[] starts = { "gadget-run: socket", "gadget-run: no USB", "box-gadget: link down on port 0 (exit)" };
        string Said() => string.Join(", ", starts.Select(s => lines.Count(l => l.StartsWith(s))).Append(lines.Count(l => l.EndsWith("in a minute."))));
        bool Once(int rounds) => starts.All(s => lines.Count(l => l.StartsWith(s)) is var n && n >= 5 * rounds && n <= 6 * rounds)
            && lines.Count(l => l.EndsWith("in a minute.")) == rounds;
        Within(20, () => Runs() >= 10);
        Expect("and what it says each time is told once from then on", Once(1), Said());
        port.Unplug(0);
        Thread.Sleep(200);
        int first = Runs();
        port.Plug(0, "socket", BoxModel.CableRoom.Form(Ds4));
        Within(20, () => Runs() >= first + 9);
        Expect("and again after the next plug", Once(2), Said());
        port.Unplug(0);
        int then = Runs();
        Thread.Sleep(900);
        Expect("until its port is unplugged", Runs() == then, Runs() - then + " more");
        Directory.Delete(folder, recursive: true);
    }

    /// <summary>Every preset whose interface is a GIP gamepad's is refused
    /// beside another device, whichever comes first. Such a pad in a composite
    /// stops Windows (usbip-gadget.c, composite_refusal).</summary>
    static void NoGipInAComposite()
    {
        var plain = BoxModel.CableRoom.Form(Ds4);
        var gip = new List<string>();
        var shared = new List<string>();
        foreach (var profile in HMaestroProfileCatalog.AllProfiles)
        {
            if (BoxModel.CableRoom.Form(profile.Id) is not { } form) continue;
            var c = form.Configuration;
            for (int i = c[0]; i + 9 <= c.Length && c[i] >= 2; i += c[i])
                if (c[i + 1] == 4 && c[i + 5] == 0xFF && c[i + 6] == 0x47 && c[i + 7] == 0xD0)
                {
                    gip.Add(profile.Id);
                    var beside = plain with { HighSpeed = form.HighSpeed };
                    if (BoxModel.BoxGadget.Refusal(form, new[] { beside }) == null || BoxModel.BoxGadget.Refusal(beside, new[] { form }) == null)
                        shared.Add(profile.Id);
                    break;
                }
        }
        Expect("no Xbox One or Series pad shares the port", gip.Count > 0 && shared.Count == 0, gip.Count + " of them: " + string.Join(" ", gip)
            + (shared.Count > 0 ? ", shared by " + string.Join(" ", shared) : ""));
    }
}
