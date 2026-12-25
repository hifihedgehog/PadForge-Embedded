// The core check: PadForge's own services on Linux, made and wired by
// MainWindow's own lines (MainWindow.Services.cs in the model, from
// MainWindow.xaml.cs) and App.xaml.cs 522-528, with the box's dispatcher run on
// this thread as the model thread runs it. It starts the engine
// (InputService.Start), waits for SDL's pads to reach the Devices list, runs
// Add a Controller's create for the first pad (MainWindow.xaml.cs 6264-6281 at bb59658c8),
// and prints the pad's row, the slot, and every mapping the slot's PadSetting
// holds. It passes when the slot's PadSetting, its mapping set and the pad
// page's grid all read Share as the same input two seconds later, and when
// PadForge's Step 5 presents the slot's controller through the box's port
// (model/shims/BoundaryHidMaestro.cs): a stand-in for the gadget bridge
// imports it and reads its device descriptor, two profile changes each plug
// the old device out and the new one in, the Xbox 360 form's reports follow
// the fixture's A, and a second Xbox slot is refused by the full port.
//
// With --gadget, the port is the board's real one (model/BoxGadget.cs): the
// gadget bridge imports the device and plays it to the computer the board
// plugs into. The check then counts the bridge's own lines: the computer
// configures each device, each profile change ends the old bridge, a bridge
// killed by hand is started again, and the second slot is refused. Whether
// XInput on the computer follows the fixture's A is read on the computer
// while the check runs.
//
// Every exception thrown, caught or not, is printed once for each type and
// first PadForge frame. Every native library PadForge's assemblies ask for
// that the box cannot load is printed once.
//
// Usage: CoreCheck SDL_LIBRARY [SECONDS] [--keep] [--gadget GADGET_RUN_SH]
// [--pad-path DEVICE_PATH] [--pad VID:PID] [--owner] [--readback] [--motorstop]
// [--panic throw|exit] [--pointer] [--wheel] [--graph] [--probe hold|rumble].
// --pad takes the pad with those IDs in place of the Series pad. --pointer
// checks the box's IR pointer mode (Pointer) in place of the Step 5 sequence.
// --wheel gives the slot's wheel, picked with --pad, its settings and a
// changing force (WheelCheck.cs). --owner sets what a user sets on the page
// (OwnerRows) in place of the Step 5 sequence and ends with MainWindow's close.
// --motorstop runs the box's motor stop at state level (MotorStop) in place of
// the Step 5 sequence. --panic throw or exit gives the slot a low rumble and
// then ends the process without MainWindow's close (Panic). --graph measures
// what the pad page's part of the page's graph takes (MeasureGraph) in place of
// the Step 5 sequence. --owner, --motorstop and --panic run on the check's own
// port, so not with --gadget. --probe hold or rumble measures on the board's
// port (Probe) and needs --gadget. --readback, with --keep, prints what the
// saved settings gave each slot once the pad is online, and stops there. The
// settings file is the one PadForge keeps beside the program (App.xaml.cs 531),
// so each run starts from no settings unless --keep is given. --pad-path picks
// the pad at that device path, where a real pad with the fixture's name and IDs
// is also plugged in.
//
// With --serve, the program is the box itself: PadForge's services
// (model/CoreHost.cs) and the page server (model/PageServer.cs), with the
// check's port, or with --gadget the board's (model/BoxGadget.cs). It keeps
// the settings file and serves until SIGTERM, then closes as MainWindow
// closes. Options: --port, --bind, --web, --assets, --state (the file that
// holds the page's access code), --trace (the gadget bridge's trace) and
// --seven, which gives the check's port the board's room for seven devices.
//
// With --pictures as the first argument, the program checks the box's
// picture decoder under PadForge's own theme code and stops there
// (PictureCheck.cs). With --art it makes every controller's 2D art as a Home
// card shows it and stops there (ArtCheck.cs). With --languages it reads
// Accept-Language headers and puts each language into the setup view and the
// first visit's view, and stops there (LanguageCheck.cs). With --sound, it decodes and
// plays sounds through
// PadForge's sound code on the box's sound and stops there (SoundCheck.cs).
// --host-sound counts what a computer plays to the presented DualSense
// (HostSoundCheck.cs).
// --peer-sound plays a Remote Link peer's sound on a Sony pad (SoundCheck.cs).
// --screen SDL_LIBRARY sends pictures to a Flydigi screen's port, and --serial
// adds a serial controller through the Pair dialog (SerialCheck.cs).
// --show plays a saved stream on the box's own screen (ScreenCheck.cs).
// --pads checks who has the controllers, the box's screen or the PCs and the
// console they play on (PadsCheck.cs).
// --at-box checks which browser gets the access code when somebody presses its
// keys on a controller, and on which controllers that counts (AtBoxCheck.cs).
// --pages checks what goes on as the pages of a browser come and go
// (PagesCheck.cs).
// --display checks the pages of the box's own display, and draws them into a
// folder that is named (DisplayCheck.cs).
// --guide draws the pictures that the guide shows of that display
// (GuidePictures.cs).
//
// --over checks PadForge's overlays on that display, and draws them into a
// folder that is named (OverCheck.cs).
// --client checks the thread that shows them and a linked PC's screen
// (ClientCheck.cs).
// --zoom checks the magnifier over that screen, and draws it into a folder
// that is named (ZoomCheck.cs).
// --playpage checks Extras' Remote Play page: the paired PCs, and what it asks
// of that display (ClientCheck.Page.cs).
// --cross checks PadForge's crosshairs and Screen Overlays on that display, and
// draws them into a folder that is named (CrossCheck.cs).
// --screensetup checks the settings of the display on its own pages
// (ScreenSetupCheck.cs), and --screenlink the pairing there, with PadForge's own
// when the SDL library is named (ScreenLinkCheck.cs).
// --touch checks a touch panel on that display and what it is used for, and
// draws PadForge's touch pads into a folder that is named (TouchCheck.cs).
// --play checks a browser's talk with a linked PC through the box, what it does
// there with touch, mouse and keys, and the files of the page (PlayCheck.cs).
// --imports reads files of other mapping programs (ImportCheck.cs).
// --updates checks when the update check waits for the network (UpdateCheck.cs).
// --visits checks what the listener does with visitors that mean harm
// (VisitCheck.cs).
// --wifi checks when a box restarts for its Wi-Fi chip (WifiCheck.cs), and what
// a new box needs on its own display (SetUpCheck.cs).
// --apex4 sends a picture to an Apex 4's Controller Screen (Apex4Check.cs).
// --capture runs several captures of one microphone at once (CaptureCheck.cs).
// --cards prints each endpoint's mute as PadForge reads it, what comes and
// goes, and what a stream on it does meanwhile (CardsCheck.cs).
// --outputs checks an output without a mute switch and one that is busy for a
// moment, on the kernel's dummy card (OutputCheck.cs).
// --hid runs PadForge's readers of a HID descriptor on a hidraw node
// (HidCheck.cs).
// --nodes checks how the box lists HID devices and names them for PadForge's
// matchers, on a device tree of its own (NodeCheck.cs).
// --presets makes Controller Presets' preset of each connected HID device and
// checks it against the kernel's own ids and descriptor (PresetCheck.cs).
// With --link, it ends Bluetooth controllers' links through PadForge's own
// callers against a stand-in for BlueZ and stops there (LinkCheck.cs).
// --pair pairs with devices of a stand-in for BlueZ that ends a pairing late or
// not at all (PairCheck.cs).
// --kbm checks what a Keyboard + Mouse slot with nothing picked presents, on a
// stand-in port (KbmCheck.cs).
// --room checks what controllers the port has no room for are told, and that they
// come once they fit (RoomCheck.cs).
// --midi reads MIDI bytes as the box reads a MIDI device (MidiCheck.cs).
// --search checks what the title bar's Search finds, what the box leaves out of
// it, two pages at once, German, and the time a letter takes (SearchCheck.cs).
// --padpage checks what a controller's page gets in place of a WPF control:
// a stick's measured outline, the Engage card's layer and the saved inputs in
// words (PadPageCheck.cs).
// --keys checks what the box's own keyboard and mouse send for a macro's keys,
// text and clicks (KeysCheck.cs).
// --shims checks what PadForge's code leans on in the stand-ins for WPF
// (ShimCheck.cs).
// With --web it is PadForge's web helper, which serves the network door and
// which the box starts itself (model/shims/BoxDoor.cs).
//
// PadForge starts SDL's video part (InputManager.cs 1281), and the box has no
// display, so the check runs with SDL_VIDEO_DRIVER=dummy in its environment.
// .NET's Environment.SetEnvironmentVariable does not reach native code on
// Linux, so it goes on the command line.
using System.Buffers.Binary;
using System.Diagnostics;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;

static class CoreCheck
{
    /// <summary>HIDMaestro's ports-full refusals seen, thrown or
    /// caught.</summary>
    static int s_portsFull;
    /// <summary>The board's real port, when --gadget is given.</summary>
    static BridgeGadget s_bridge;
    /// <summary>The run ends with MainWindow's close (BoxCore.Close), not
    /// InputService.Stop: --owner.</summary>
    static bool s_close;
    /// <summary>The pad the check takes: the Series pad (045E:0B12), or the
    /// IDs --pad gives.</summary>
    static ushort s_padVendor = 0x045E, s_padProduct = 0x0B12;

    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--pictures") return PictureCheck.Run(args);
        if (args.Length > 0 && args[0] == "--host-sound") return HostSoundCheck.Run(args);
        if (args.Length > 0 && args[0] == "--art") return ArtCheck.Run(args);
        if (args.Length > 0 && args[0] == "--languages") return LanguageCheck.Run(args);
        if (args.Length > 0 && args[0] == "--search") return SearchCheck.Run(args);
        if (args.Length > 0 && args[0] == "--sound") return SoundCheck.Run(args);
        if (args.Length > 1 && args[0] == "--screen") return SerialCheck.Screen(args);
        if (args.Length > 0 && args[0] == "--show") return ScreenCheck.Run(args);
        if (args.Length > 0 && args[0] == "--pads") return PadsCheck.Run();
        if (args.Length > 0 && args[0] == "--at-box") return AtBoxCheck.Run();
        if (args.Length > 0 && args[0] == "--pages") return PagesCheck.Run(args);
        if (args.Length > 0 && args[0] == "--display") return DisplayCheck.Run(args);
        if (args.Length > 0 && args[0] == "--over") return OverCheck.Run(args);
        if (args.Length > 0 && args[0] == "--guide") return GuidePictures.Run(args);
        if (args.Length > 0 && args[0] == "--client") return ClientCheck.Run().GetAwaiter().GetResult();
        if (args.Length > 0 && args[0] == "--zoom") return ZoomCheck.Run(args);
        if (args.Length > 0 && args[0] == "--playpage") return ClientCheck.RunPage().GetAwaiter().GetResult();
        if (args.Length > 0 && args[0] == "--cross") return CrossCheck.Run(args);
        if (args.Length > 0 && args[0] == "--screensetup") return ScreenSetupCheck.Run(args);
        if (args.Length > 0 && args[0] == "--screenlink") return ScreenLinkCheck.Run(args);
        if (args.Length > 0 && args[0] == "--touch") return TouchCheck.Run(args);
        if (args.Length > 0 && args[0] == "--updates") return UpdateCheck.Run();
        if (args.Length > 0 && args[0] == "--imports") return ImportCheck.Run();
        if (args.Length > 0 && args[0] == "--visits") return VisitCheck.Run();
        if (args.Length > 0 && args[0] == "--wifi") return WifiCheck.Run();
        if (args.Length > 0 && args[0] == "--play") return PlayCheck.Run().GetAwaiter().GetResult();
        if (args.Length > 3 && args[0] == "--serial") return SerialCheck.Dialog(args);
        if (args.Length > 0 && args[0] == "--kbm") return KbmCheck.Run(args);
        if (args.Length > 0 && args[0] == "--room") return RoomCheck.Run(args);
        if (args.Length > 0 && args[0] == "--peer-sound") return SoundCheck.Peer(args);
        if (args.Length > 0 && args[0] == "--apex4") return Apex4Check.Run(args);
        if (args.Length > 0 && args[0] == "--capture") return CaptureCheck.Run(args);
        if (args.Length > 0 && args[0] == "--cards") return CardsCheck.Run(args);
        if (args.Length > 0 && args[0] == "--outputs") return OutputCheck.Run();
        if (args.Length > 0 && args[0] == "--hid") return HidCheck.Run(args);
        if (args.Length > 0 && args[0] == "--nodes") return NodeCheck.Run();
        if (args.Length > 0 && args[0] == "--presets") return PresetCheck.Run(args);
        if (args.Length > 0 && args[0] == "--link") return LinkCheck.Run(args);
        if (args.Length > 0 && args[0] == "--pair") return PairCheck.Run(args);
        if (args.Length > 0 && args[0] == "--midi") return MidiCheck.Run(args);
        if (args.Length > 0 && args[0] == "--padpage") return PadPageCheck.Run();
        if (args.Length > 0 && args[0] == "--keys") return KeysCheck.Run(args);
        if (args.Length > 0 && args[0] == "--shims") return ShimCheck.Run();
        // PadForge's web helper, which its web door starts as this program with
        // --web (WebDoor.cs 275, Program.cs of PadForge.App). It says what it
        // cannot do on its error stream.
        if (args.Length > 0 && args[0] == "--web") return PadForge.Services.Automation.Web.WebHelper.Run();
        // No other switch comes first: PadForge's own (--install, --mcp,
        // --send) belong to Windows.
        if (args.Length > 0 && args[0].StartsWith('-'))
        {
            Console.Error.WriteLine("The box has no " + args[0] + ".");
            return 2;
        }
        if (args.Length < 1)
        {
            Console.WriteLine("usage: CoreCheck SDL_LIBRARY [SECONDS] [--keep] [--gadget GADGET_RUN_SH] [--pad-path DEVICE_PATH]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[0]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        if (!File.Exists(winshim)) winshim = null;
        if (args.Contains("--serve")) return Serve(args, sdl, winshim);
        int seconds = args.Length > 1 && int.TryParse(args[1], out int s) ? s : 10;
        bool keep = args.Contains("--keep");
        s_close = args.Contains("--owner");
        if (Option(args, "--pad") is string ids)
        {
            var two = ids.Split(':');
            if (two.Length != 2 || !ushort.TryParse(two[0], System.Globalization.NumberStyles.HexNumber, null, out s_padVendor)
                || !ushort.TryParse(two[1], System.Globalization.NumberStyles.HexNumber, null, out s_padProduct))
            {
                Console.WriteLine("RESULT --pad takes VID:PID in hex, not " + ids);
                return 2;
            }
        }
        string gadgetScript = Option(args, "--gadget"), padPath = Option(args, "--pad-path");
        // These runs read the check's own port, and Probe the board's.
        if (gadgetScript != null && new[] { "--motorstop", "--panic", "--owner" }.FirstOrDefault(args.Contains) is string ownPort)
        {
            Console.WriteLine("RESULT " + ownPort + " runs on the check's own port, without --gadget");
            return 2;
        }
        if (gadgetScript == null && args.Contains("--probe"))
        {
            Console.WriteLine("RESULT --probe runs on the board's port, with --gadget");
            return 2;
        }
        if (!keep) SettingsOfItsOwn();

        // The exceptions, the native libraries and PadForge's own diagnostic
        // lines (BoxCore.Prepare).
        BoxModel.BoxCore.Prepare(sdl, winshim, Console.WriteLine, e =>
        {
            if (e is HIDMaestro.HMResourceInUseException) Interlocked.Increment(ref s_portsFull);
        });

        // The resources PadForge's services read by name (BoxModel.csproj).
        var names = typeof(MainViewModel).Assembly.GetManifestResourceNames();
        Console.WriteLine("RESOURCES " + names.Length + " | search "
            + names.Count(r => r.StartsWith("PadForge.SearchSources.", StringComparison.Ordinal))
            + " | catalog " + names.Count(r => r.StartsWith("PadForge.CatalogSources.", StringComparison.Ordinal))
            + " | " + string.Join(", ", names.Where(r => !r.StartsWith("PadForge.SearchSources.", StringComparison.Ordinal)
                && !r.StartsWith("PadForge.CatalogSources.", StringComparison.Ordinal)).OrderBy(r => r, StringComparer.Ordinal)));

        CheckGadget gadget = null;
        var core = new BoxModel.BoxCore(() =>
        {
            if (gadgetScript == null) return gadget = new CheckGadget();
            BoxModel.BoxGadget.ClearLeftovers();
            return s_bridge = new BridgeGadget(Path.GetFullPath(gadgetScript));
        }, AppContext.BaseDirectory);
        if (!Step("MainWindow's services", core.Create)) return Finish(1);
        MainViewModel vm = core.ViewModel;
        InputService input = core.Input;
        if (!Step("SettingsService.Initialize", core.Initialize)) return Finish(1);
        core.Pump(TimeSpan.FromSeconds(1));
        if (!Step("InputService.Start", core.Start)) return Finish(1);

        // The engine finds the pads on its own thread (Step 1), and the
        // Devices list takes them on the dispatcher.
        UserDevice pad = null;
        core.Pump(TimeSpan.FromSeconds(seconds), () => (pad = FirstPadWithRow(vm, padPath)) != null);
        Console.WriteLine("DEVICES " + Count(SettingsManager.UserDevices) + " in PadForge's list, rows " + vm.Devices.Devices.Count + " at " + Now());
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                Console.WriteLine("DEVICE " + Describe(ud));
        if (pad == null)
        {
            Console.WriteLine("RESULT no pad reached the Devices list");
            return Finish(1, core);
        }

        if (args.Contains("--readback"))
        {
            core.Pump(TimeSpan.FromSeconds(2));
            ReadBack(vm);
            return Finish(0, core);
        }

        int slot = -1;
        Guid guid = pad.InstanceGuid;

        // What PadForge's own default mapping gives this device, called
        // directly, set beside what the assignment leaves on the slot.
        var objects = pad.DeviceObjects;
        Console.WriteLine("OBJECTS " + (objects == null ? "null" : objects.Length + ": " + string.Join(" ",
            objects.Where(o => o != null).Select(o => o.ObjectType + "@" + o.InputIndex))));
        Console.WriteLine("FORCERAW " + pad.ForceRawJoystickMode);
        var direct = SettingsManager.CreateDefaultPadSetting(pad, VirtualControllerType.Xbox,
            InputManager.GetDefaultProfileId(VirtualControllerType.Xbox));
        Console.WriteLine("DIRECT ButtonA=" + direct.ButtonA + " | ButtonShare=" + direct.ButtonShare
            + " | DPadUp=" + direct.DPadUp + " | LeftThumbAxisX=" + direct.LeftThumbAxisX);
        var padRow = vm.Devices.Devices.OfType<DeviceRowViewModel>().First(r => r.InstanceGuid == guid);
        Console.WriteLine("ROW slots before " + string.Join(",", padRow.AssignedSlots));

        if (!Step("Add a Controller", () =>
        {
            core.CreateController(VirtualControllerType.Xbox, guid);
            var assigned = new UserSetting[16];
            int m = SettingsManager.UserSettings.FindByInstanceGuid(guid, assigned);
            for (int i = 0; i < m; i++)
            {
                slot = assigned[i].MapTo;
                Console.WriteLine("ASSIGNED pad " + slot + " ButtonA="
                    + (assigned[i].GetPadSetting()?.ButtonA ?? "(no PadSetting)"));
            }
            if (slot >= 0) DumpSlot("AFTER-ASSIGN", vm, slot);
        })) return Finish(1, core);
        if (slot < 0)
        {
            Console.WriteLine("RESULT Add a Controller gave the pad no slot");
            return Finish(1, core);
        }
        for (int t = 0; t < 8; t++)
        {
            core.Pump(TimeSpan.FromMilliseconds(250));
            DumpSlot("T+" + (t + 1) * 250 + "ms", vm, slot);
        }
        Console.WriteLine("SLOT " + slot + " for " + guid);

        var found = new UserSetting[16];
        int n = SettingsManager.UserSettings.FindByInstanceGuid(guid, found);
        int verdict = 1;
        for (int i = 0; i < n; i++)
        {
            var ps = found[i].GetPadSetting();
            Console.WriteLine("SETTING pad " + found[i].MapTo + (ps == null ? " has no PadSetting" : ""));
            if (ps == null) continue;
            foreach (var p in typeof(PadSetting).GetProperties(BindingFlags.Public | BindingFlags.Instance)
                         .Where(p => p.PropertyType == typeof(string) && p.GetIndexParameters().Length == 0)
                         .OrderBy(p => p.Name, StringComparer.Ordinal))
            {
                string value = p.GetValue(ps) as string;
                if (string.IsNullOrEmpty(value) || value == "0") continue;
                Console.WriteLine("  " + p.Name + " = " + value);
            }
            // The page reads the grid, the engine reads the mapping set, and
            // the file keeps the PadSetting: all three must say the same.
            var row = SettingsManager.SlotMappingSets?[found[i].MapTo]?.Rows?.FirstOrDefault(r => r != null
                && r.Target == "ButtonShare" && (r.LayerMask ?? "Base") == "Base");
            string setShare = row?.Sources?.FirstOrDefault()?.Descriptor ?? "";
            var padVm = vm.Pads[found[i].MapTo];
            string gridShare = padVm.Mappings.FirstOrDefault(m => m?.TargetSettingName == "ButtonShare")?.SourceDescriptor ?? "";
            string fileShare = ps.ButtonShare ?? "";
            bool agree = setShare == fileShare && gridShare == fileShare && padVm.MappingsViewLoaded;
            Console.WriteLine("SHARE setting=[" + fileShare + "] set=[" + setShare + "] grid=[" + gridShare + "] loaded="
                + padVm.MappingsViewLoaded + (agree ? "" : " DISAGREE"));
            verdict = !agree ? 4 : fileShare.Length > 0 ? 0 : 3;
        }
        if (n == 0) Console.WriteLine("RESULT the pad has no setting for any slot");
        if (args.Contains("--pointer"))
            return Finish(Pointer(core, vm, slot, guid), core);
        if (args.Contains("--graph"))
        {
            core.Pump(TimeSpan.FromSeconds(2));
            MeasureGraph(core, vm, slot);
            return Finish(verdict, core);
        }
        if (args.Contains("--wheel")) return Finish(WheelCheck.Run(core, vm, slot, guid), core);
        if (args.Contains("--motorstop") && gadget != null)
            return Finish(verdict != 0 ? verdict : MotorStop(core, vm, gadget, slot, guid), core);
        // The panic run does not hang on Share: a pad of other IDs may map it
        // differently, and the motors are what it reads.
        string panic = Option(args, "--panic");
        if (panic != null && gadget != null)
            return Finish(Panic(core, gadget, slot, panic), core);
        string probe = Option(args, "--probe");
        int presented = s_close && s_bridge == null ? OwnerRows(core, vm, gadget, slot, guid)
            : s_bridge == null ? CheckStep5(core, vm, gadget, slot, guid)
            : probe != null ? Probe(probe, core, vm, s_bridge, slot)
            : CheckStep5Bridge(core, vm, s_bridge, slot, guid);
        return Finish(verdict != 0 ? verdict : presented, core);
    }

    /// <summary>--motorstop: the box's motor stop (BoxModel.PortLink) at
    /// state level, on the check's port. The bridge's words are read from
    /// sample lines first. Then the slot gets motor values as PadForge's
    /// test rumble writes them, into VibrationStates
    /// (InputManager.Step5.VirtualDevices.cs 322-324), and the port reports
    /// its link down as the bridge's reset line does. The slot's four motor
    /// values, the triggers' among them, and its final ones must read zero
    /// for 4.5 s, with nothing plugged out and the slot's virtual controller
    /// kept. A second Xbox
    /// slot is then added and the two swapped, which moves the port's
    /// controller to the second slot's pad (RerouteVirtualControllersForReorder,
    /// RetargetToPads): the stop must set that pad's values to zero and leave
    /// the first pad's. The swap is then undone. Returns 0 when all of it
    /// holds, else 6.</summary>
    static int MotorStop(BoxModel.BoxCore core, MainViewModel vm, CheckGadget gadget, int slot, Guid guid)
    {
        bool ok = true;
        var words = new (string Line, string Word)[]
        {
            ("1796690060.907123 reset", "reset"), ("1796690060.907123 disconnect", "disconnect"),
            ("1796690060.907123 suspend", "suspend"), ("1796690060.907123 resume", null),
            ("1796690060.907123 connect (bound to the controller)", null), ("1796690060.907123 reset done", null),
            ("1796690060.907123 device reset: done", null), ("gadget-run: usbip-gadget exited with status 0", null),
            ("box-gadget: the bridge ended while its port was plugged in. Starting it again.", null), ("reset", "reset"),
        };
        foreach (var (line, word) in words)
        {
            string got = BoxModel.BoxGadget.LinkDownWord(line);
            if (got != word)
            {
                ok = false;
                Console.WriteLine("MOTORSTOP word of [" + line + "] is [" + got + "], not [" + word + "] WRONG");
            }
        }
        Console.WriteLine("MOTORSTOP words of " + words.Length + " lines" + (ok ? "" : " WRONG"));

        var engine = core.Input.Engine;
        core.Pump(TimeSpan.FromSeconds(10), () => gadget.Descriptors >= 1
            && engine.GetVirtualControllers()[slot] is HMaestroVirtualController { IsConnected: true });
        if (engine.GetVirtualControllers()[slot] is not HMaestroVirtualController { IsConnected: true })
        {
            Console.WriteLine("RESULT the slot's controller is not presented on the port");
            return 6;
        }
        ok &= StopHolds(core, engine, gadget, slot, -1, "on the slot");
        ok &= StopHolds(core, engine, gadget, slot, -1, "again, with the motors at zero", set: false);

        // A second Xbox slot for the same pad, refused by the full port
        // (CheckSecondSlot), then the two swapped as the page's swap does
        // (InputService.SwapSlots).
        core.CreateController(VirtualControllerType.Xbox, guid);
        core.Pump(TimeSpan.FromSeconds(3));
        var assigned = new UserSetting[16];
        int n = SettingsManager.UserSettings.FindByInstanceGuid(guid, assigned);
        int second = -1;
        for (int i = 0; i < n; i++)
            if (assigned[i].MapTo != slot) second = assigned[i].MapTo;
        if (second < 0)
        {
            Console.WriteLine("RESULT Add a Controller gave the pad no second slot");
            return 6;
        }
        // Each slot's create-failed latch (IsVirtualControllerCreateFailed)
        // and its card's state word (SlotSummary.StateWord), which puts
        // failed ahead of live (DashboardViewModel.cs 2297-2303).
        string Flags() => string.Join(" | ", new[] { slot, second }.Select(p => "pad " + p + " latch "
            + engine.IsVirtualControllerCreateFailed(p) + " connected " + engine.IsVirtualControllerConnected(p) + " card ["
            + (vm.Dashboard.SlotSummaries.FirstOrDefault(s => s.PadIndex == p)?.StateWord ?? "none") + "]"));
        Console.WriteLine("MOTORSTOP flags before the swap: " + Flags());
        core.Input.SwapSlots(slot, second);
        core.Pump(TimeSpan.FromSeconds(3));
        Console.WriteLine("MOTORSTOP flags after the swap: " + Flags());
        var moved = engine.GetVirtualControllers();
        Console.WriteLine("MOTORSTOP swapped " + slot + " and " + second + ": pad " + second + " "
            + (moved[second] is HMaestroVirtualController m2 ? "holds the controller, feedback pad " + m2.FeedbackPadIndex : "holds none")
            + " | pad " + slot + " " + (moved[slot] == null ? "holds none" : "holds one") + " at " + Now());
        if (moved[second] is HMaestroVirtualController { IsConnected: true } held && held.FeedbackPadIndex == second && moved[slot] == null)
            ok &= StopHolds(core, engine, gadget, second, slot, "after the swap");
        else
        {
            ok = false;
            Console.WriteLine("MOTORSTOP the swap did not move the controller to pad " + second + " WRONG");
        }
        core.Input.SwapSlots(slot, second);
        core.Pump(TimeSpan.FromSeconds(3));
        moved = engine.GetVirtualControllers();
        Console.WriteLine("MOTORSTOP swapped back: pad " + slot + " "
            + (moved[slot] is HMaestroVirtualController m1 ? "holds the controller, feedback pad " + m1.FeedbackPadIndex : "holds none")
            + " at " + Now());
        Console.WriteLine("MOTORSTOP flags after the swap back: " + Flags());
        Console.WriteLine("MOTORSTOP " + (ok ? "holds" : "WRONG"));
        return ok ? 0 : 6;
    }

    /// <summary>--panic throw or --panic exit: the process ends while the pad
    /// rumbles, on the two ways out that skip MainWindow's close, so a capture
    /// of the pad's reports shows whether the last one stops its motors
    /// (App.PanicQuiesce, App.xaml.cs 574-580 and 756-762). The slot's
    /// controller is presented on the check's port, and the slot gets low
    /// motor values as PadForge's test rumble writes them, into
    /// VibrationStates (InputManager.Step5.VirtualDevices.cs 322-324), for
    /// 2 s. Then throw raises an exception that nothing catches on a new
    /// thread, and exit calls Environment.Exit. Returns 2 for another word, 6
    /// when the slot's controller is not presented, and 7 when the process
    /// outlives the throw.</summary>
    static int Panic(BoxModel.BoxCore core, CheckGadget gadget, int slot, string how)
    {
        if (how is not ("throw" or "exit"))
        {
            Console.WriteLine("RESULT --panic takes throw or exit, not " + how);
            return 2;
        }
        var engine = core.Input.Engine;
        core.Pump(TimeSpan.FromSeconds(10), () => gadget.Descriptors >= 1
            && engine.GetVirtualControllers()[slot] is HMaestroVirtualController { IsConnected: true });
        if (engine.GetVirtualControllers()[slot] is not HMaestroVirtualController { IsConnected: true })
        {
            Console.WriteLine("RESULT the slot's controller is not presented on the port");
            return 6;
        }
        var raw = engine.VibrationStates;
        var final = engine.FinalVibrationStates;
        raw[slot].LeftMotorSpeed = 0x2000;
        raw[slot].RightMotorSpeed = 0x2000;
        core.Pump(TimeSpan.FromSeconds(2));
        Console.WriteLine("PANIC " + how + ": pad " + slot + " raw " + raw[slot].LeftMotorSpeed.ToString("X4") + "/"
            + raw[slot].RightMotorSpeed.ToString("X4") + " final " + final[slot].LeftMotorSpeed.ToString("X4") + "/"
            + final[slot].RightMotorSpeed.ToString("X4") + " at " + Now());
        Console.Out.Flush();
        if (how == "exit") Environment.Exit(3);
        var thrower = new Thread(() => throw new InvalidOperationException("the core check's --panic throw")) { Name = "panic" };
        thrower.Start();
        thrower.Join();
        core.Pump(TimeSpan.FromSeconds(5));
        Console.WriteLine("RESULT the process outlived the throw");
        return 7;
    }

    /// <summary>One stop: <paramref name="pad"/>'s motors set (unless
    /// <paramref name="set"/> is false) and <paramref name="other"/>'s set
    /// to other values, the port's link reported down, then 18 reads 250 ms
    /// apart. Holds when every read finds the pad's four motor values and
    /// its final ones at zero, the other pad's values kept, no plug or
    /// unplug, and the pad's virtual controller the same object.</summary>
    static bool StopHolds(BoxModel.BoxCore core, InputManager engine, CheckGadget gadget, int pad, int other,
        string name, bool set = true)
    {
        static string Motors(PadForge.Engine.Vibration v) =>
            v == null ? "null" : v.LeftMotorSpeed.ToString("X4") + "/" + v.RightMotorSpeed.ToString("X4")
                + " triggers " + v.LeftTriggerMotorSpeed.ToString("X4") + "/" + v.RightTriggerMotorSpeed.ToString("X4");
        static void Set(PadForge.Engine.Vibration v, ushort left, ushort right, ushort leftTrigger, ushort rightTrigger)
        {
            v.LeftMotorSpeed = left;
            v.RightMotorSpeed = right;
            v.LeftTriggerMotorSpeed = leftTrigger;
            v.RightTriggerMotorSpeed = rightTrigger;
        }
        static bool Are(PadForge.Engine.Vibration v, ushort left, ushort right, ushort leftTrigger, ushort rightTrigger) =>
            v.LeftMotorSpeed == left && v.RightMotorSpeed == right
                && v.LeftTriggerMotorSpeed == leftTrigger && v.RightTriggerMotorSpeed == rightTrigger;
        var raw = engine.VibrationStates;
        var final = engine.FinalVibrationStates;
        if (set) Set(raw[pad], 0x4040, 0xC0C0, 0x3030, 0x9090);
        if (other >= 0) Set(raw[other], 0x2020, 0x6060, 0x1010, 0x5050);
        core.Pump(TimeSpan.FromMilliseconds(600));
        Console.WriteLine("MOTORSTOP " + name + ", before: pad " + pad + " raw " + Motors(raw[pad]) + " final " + Motors(final[pad])
            + (other >= 0 ? " | pad " + other + " raw " + Motors(raw[other]) + " final " + Motors(final[other]) : "") + " at " + Now());
        int plugs = gadget.Plugs, unplugs = gadget.Unplugs;
        var controller = engine.GetVirtualControllers()[pad];
        gadget.RaiseLinkDown(0, "reset");
        bool held = true;
        for (int i = 0; i < 18; i++)
        {
            core.Pump(TimeSpan.FromMilliseconds(250));
            bool zero = Are(raw[pad], 0, 0, 0, 0) && Are(final[pad], 0, 0, 0, 0);
            bool kept = other < 0 || Are(raw[other], 0x2020, 0x6060, 0x1010, 0x5050);
            if (zero && kept) continue;
            held = false;
            Console.WriteLine("MOTORSTOP " + name + ", read " + (i + 1) + ": pad " + pad + " raw " + Motors(raw[pad]) + " final "
                + Motors(final[pad]) + (other >= 0 ? " | pad " + other + " raw " + Motors(raw[other]) : "") + " WRONG");
        }
        bool quiet = gadget.Plugs == plugs && gadget.Unplugs == unplugs
            && ReferenceEquals(engine.GetVirtualControllers()[pad], controller);
        Console.WriteLine("MOTORSTOP " + name + ", after 4.5 s: pad " + pad + " raw " + Motors(raw[pad]) + " final " + Motors(final[pad])
            + (other >= 0 ? " | pad " + other + " raw " + Motors(raw[other]) : "") + " | plugs " + gadget.Plugs + " unplugs "
            + gadget.Unplugs + (held && quiet ? "" : " WRONG") + " at " + Now());
        if (other >= 0) Set(raw[other], 0, 0, 0, 0);
        return held && quiet;
    }

    /// <summary>The page's graph as Graph.cs writes it for a connection
    /// (an object goes in full once). One PadViewModel whole,
    /// twice, the second time warm; each of its members alone; Home's view
    /// model member by member with its time; each part of the root; and the
    /// page's root (PageRoot.cs) through one writer set as a connection's
    /// is, whose objects the event report then walks.</summary>
    static void MeasureGraph(BoxModel.BoxCore core, MainViewModel vm, int slot)
    {
        static (long Bytes, int Objects, double Ms, List<string> Problems) Size(object value,
            Action<BoxModel.Channel.GraphWriter> configure = null, HashSet<object> seen = null)
        {
            var gw = new BoxModel.Channel.GraphWriter(new BoxModel.Channel.ObjectIds());
            configure?.Invoke(gw);
            int objects = 0;
            gw.ObjectWritten = (o, _) => { objects++; seen?.Add(o); };
            using var ms = new MemoryStream();
            var clock = Stopwatch.StartNew();
            using (var w = new System.Text.Json.Utf8JsonWriter(ms))
                gw.Write(w, value, BoxModel.Channel.Policy.View, "m");
            return (ms.Length, objects, clock.Elapsed.TotalMilliseconds, gw.Problems);
        }
        static string Line((long Bytes, int Objects, double Ms, List<string> Problems) s) =>
            s.Bytes + " bytes, " + s.Objects + " objects, " + s.Ms.ToString("F0") + " ms, " + s.Problems.Count + " problems";

        var pad = vm.Pads[slot];
        Console.WriteLine("GRAPH one pad, uncut: " + Line(Size(pad)) + " at " + Now());
        Console.WriteLine("GRAPH one pad, warm: " + Line(Size(pad)) + " at " + Now());

        void Members(string name, Type type, object holder)
        {
            var members = new BoxModel.Channel.GraphWriter(new BoxModel.Channel.ObjectIds())
                .ValuesOf(type, BoxModel.Channel.Policy.View);
            var sizes = new List<(string Name, long Bytes, int Objects, double Ms)>();
            foreach (var m in members)
            {
                object v;
                var clock = Stopwatch.StartNew();
                try { v = m.Get(holder); }
                catch (Exception e) { sizes.Add((m.Name + "(threw " + e.GetType().Name + ")", 0, 0, clock.Elapsed.TotalMilliseconds)); continue; }
                double get = clock.Elapsed.TotalMilliseconds;
                var s = Size(v);
                sizes.Add((m.Name, s.Bytes, s.Objects, get + s.Ms));
            }
            Console.WriteLine("GRAPH " + name + " members " + sizes.Count + ", largest: " + string.Join(" ", sizes
                .OrderByDescending(s => s.Bytes).Take(25).Select(s => s.Name + "=" + s.Bytes + "/" + s.Objects)));
            Console.WriteLine("GRAPH " + name + " members, slowest: " + string.Join(" ", sizes
                .OrderByDescending(s => s.Ms).Take(20).Select(s => s.Name + "=" + s.Ms.ToString("F1") + "ms")));
        }
        Members("pad", typeof(PadViewModel), pad);
        Members("Live.Engine", typeof(DashboardViewModel), vm.Dashboard);
        Members("Main.Settings", typeof(SettingsViewModel), vm.Settings);

        foreach (var (name, value) in new (string, object)[]
        {
            ("Devices", vm.Devices), ("Live.Engine", vm.Dashboard), ("Live.Slots", vm.Dashboard.SlotSummaries),
            ("Live.Devices", vm.Devices.Devices), ("NavControllerItems", vm.NavControllerItems),
            ("Main.Settings", vm.Settings),
        })
            Console.WriteLine("GRAPH " + name + ": " + Line(Size(value)));

        var root = new BoxModel.PageRoot(core);
        var seen = new HashSet<object>(ReferenceEqualityComparer.Instance);
        var whole = Size(root, root.Configure, seen);
        Console.WriteLine("GRAPH root, " + root.Pads.Count + " pads: " + Line(whole) + " at " + Now());
        var again = Size(root, root.Configure);
        Console.WriteLine("GRAPH root, again: " + Line(again));
        foreach (var problem in whole.Problems.Take(40)) Console.WriteLine("GRAPH problem: " + problem);
        Console.WriteLine("GRAPH members left out for their type: " + BoxModel.Channel.Members.LeftOut.Count);
        EventReport(seen);
    }

    /// <summary>Each event declared on the classes of
    /// <paramref name="seen"/>, by class and name: on how many of the
    /// objects it has a subscriber. A command whose work is an event with
    /// none does nothing when the page invokes it. Change events, which the
    /// page's connection subscribes to, are left out.</summary>
    static void EventReport(HashSet<object> seen)
    {
        const System.Reflection.BindingFlags all = System.Reflection.BindingFlags.Instance
            | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic;
        var rows = new SortedDictionary<string, (int With, int Of, bool Custom)>(StringComparer.Ordinal);
        foreach (var o in seen)
        {
            var type = o.GetType();
            foreach (var ev in type.GetEvents(all))
            {
                if (ev.Name is "PropertyChanged" or "PropertyChanging" or "CollectionChanged" or "ErrorsChanged"
                    or "CanExecuteChanged") continue;
                System.Reflection.FieldInfo field = null;
                for (var d = type; d != null && field == null; d = d.BaseType)
                    field = d.GetField(ev.Name, all | System.Reflection.BindingFlags.DeclaredOnly);
                string key = (ev.DeclaringType ?? type).Name + "." + ev.Name;
                rows.TryGetValue(key, out var r);
                r.Of++;
                if (field == null || !typeof(Delegate).IsAssignableFrom(field.FieldType)) r.Custom = true;
                else if (field.GetValue(o) != null) r.With++;
                rows[key] = r;
            }
        }
        var none = rows.Where(kv => !kv.Value.Custom && kv.Value.With == 0).Select(kv => kv.Key + "x" + kv.Value.Of).ToList();
        var some = rows.Where(kv => !kv.Value.Custom && kv.Value.With > 0).Select(kv => kv.Key + " " + kv.Value.With + "/" + kv.Value.Of).ToList();
        var custom = rows.Where(kv => kv.Value.Custom).Select(kv => kv.Key).ToList();
        Console.WriteLine("EVENTS with no subscriber (" + none.Count + "): " + string.Join(" ", none));
        Console.WriteLine("EVENTS with a subscriber (" + some.Count + "): " + string.Join(" ", some));
        Console.WriteLine("EVENTS with their own accessors (" + custom.Count + "): " + string.Join(" ", custom));
    }

    /// <summary>--serve: the box. PadForge's services start on the model's
    /// thread, then the page server takes requests until SIGTERM. --no-sudo
    /// runs the gadget script and the bridge as this process's user
    /// (BoxGadget), as an installed box does (tools/box-install).</summary>
    static int Serve(string[] args, string sdl, string winshim)
    {
        static void Line(string text) => Console.WriteLine($"{DateTime.Now:HH:mm:ss.fff} {text}");
        BoxModel.BoxCore.Prepare(sdl, winshim, Line);
        // An update Install Updates Automatically downloaded last time
        // installs now, before PadForge's services start, as App.OnStartup
        // installs one and shuts down (App.xaml.cs 360-368). install.sh
        // starts the box again when it is done.
        if (BoxModel.BoxUpdates.TryStartPendingInstall())
        {
            Line("update: the update helper installs the staged update, and the box starts again when it is done");
            return 0;
        }
        string gadgetScript = Option(args, "--gadget");
        bool asRoot = !args.Contains("--no-sudo");
        // The page's port, held before PadForge's services start, so a
        // listener of theirs on it is refused (PageServer.RefuseHeld). It is
        // 8088, since PadForge's Web Controller takes 8080 and 8081 by
        // default (WebControllerServer.cs 45 and 302), and the redirect on
        // port 80 sends a visitor here (setup-redirect).
        int pagePort = int.TryParse(Option(args, "--port"), out int port) ? port : 8088;
        BoxModel.PageServer.HeldPort = pagePort;
        string assets = Path.GetFullPath(Option(args, "--assets") ?? Path.Combine(AppContext.BaseDirectory, "assets"));
        BoxModel.PageServer.AssetsRoot = assets;
        string state = Path.GetFullPath(Option(args, "--state") ?? Path.Combine(AppContext.BaseDirectory, "box.json"));
        BoxModel.BoxCore.DisplayLanguage = BoxModel.PageServer.RecordedLanguage(state);
        var host = new BoxModel.CoreHost(() =>
        {
            // Without a board, --seven gives the box a port that takes as many
            // devices as the board's and turns away the same ones (KbmCheck.cs).
            if (gadgetScript == null) return args.Contains("--seven") ? new KbmPort() : new CheckGadget();
            BoxModel.BoxGadget.ClearLeftovers(asRoot);
            return new BoxModel.BoxGadget(Path.GetFullPath(gadgetScript), Option(args, "--trace"), Line, asRoot);
        }, AppContext.BaseDirectory, Line);
        if (!host.Start(TimeSpan.FromMinutes(2)))
        {
            Line("RESULT PadForge's services did not start");
            host.Stop(BoxModel.PageServer.StopWait);
            return 1;
        }
        var o = new BoxModel.PageServer.Options
        {
            Port = pagePort,
            Bind = Option(args, "--bind") ?? "*",
            Web = Path.GetFullPath(Option(args, "--web") ?? Path.Combine(AppContext.BaseDirectory, "web")),
            Assets = assets,
            StateFile = state,
            SetupSocket = Option(args, "--setup-socket") ?? "",
        };
        // Options for measurements (StreamTry.cs): --watch shows the screen of
        // the linked PC with that ID, or of any, on the board's display from
        // the start, --times writes the way of each picture into a file,
        // --passes the input loop's times into the log, and --presses takes
        // presses on the display's pages from a pipe.
        if (Option(args, "--times") is string times) StreamTry.Times(host, times);
        if (Option(args, "--watch") is string pc) StreamTry.Watch(host, pc, Line);
        if (args.Contains("--passes")) StreamTry.Passes(Line);
        if (Option(args, "--presses") is string pipe) StreamTry.Presses(host, pipe);
        var pages = new BoxModel.PageServer(o, host, Line);
        host.Display.Start();
        return pages.Run();
    }

    /// <summary>A check begins without settings, and those beside an installed
    /// program are its user's. So it has a file of its own, unless whoever
    /// started it named one.</summary>
    internal static string SettingsOfItsOwn()
    {
        const string named = PadForge.Services.SettingsService.BenchSettingsFileVariable;
        string file = Environment.GetEnvironmentVariable(named);
        if (string.IsNullOrEmpty(file))
            Environment.SetEnvironmentVariable(named, file = Path.Combine(Directory.CreateTempSubdirectory("corecheck").FullName, "PadForge.xml"));
        return file;
    }

    static string Option(string[] args, string name)
    {
        int i = Array.IndexOf(args, name);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    /// <summary>PadForge's Step 5 on the box's port. The slot's controller
    /// is plugged in and imported, each of two profile changes plugs the old
    /// device out and the new one in, the Xbox 360 form's reports show A down
    /// and up as the fixture presses it (CheckGadget.ReadInput), and a second
    /// Xbox slot for the same pad is refused by HIDMaestro's ports-full
    /// exception, since the box has one port. Returns 0 when all of it holds,
    /// else 5.</summary>
    static int CheckStep5(BoxModel.BoxCore core, MainViewModel vm, CheckGadget gadget, int slot, Guid guid)
    {
        core.Pump(TimeSpan.FromSeconds(10), () => gadget.Descriptors >= 1);
        Console.WriteLine("STEP5 first " + gadget.Summary() + " profile " + vm.Pads[slot].ProfileId + " at " + Now());
        if (gadget.Imports < 1 || gadget.Descriptors < 1)
        {
            Console.WriteLine("RESULT step 5 presented nothing on the port");
            return 5;
        }
        foreach (string id in new[] { "xbox-360-wired", "xbox-series-xs" })
        {
            int plugs = gadget.Plugs, unplugs = gadget.Unplugs, descriptors = gadget.Descriptors, inputs = gadget.Inputs;
            vm.Pads[slot].ProfileId = id;
            core.Pump(TimeSpan.FromSeconds(20), () => gadget.Descriptors > descriptors);
            bool ok = gadget.Unplugs == unplugs + 1 && gadget.Plugs == plugs + 1 && gadget.Descriptors == descriptors + 1
                && gadget.LastProfile == id && gadget.Events.EndsWith("UP", StringComparison.Ordinal);
            if (ok && id == "xbox-360-wired")
            {
                core.Pump(TimeSpan.FromSeconds(10), () => gadget.Inputs > inputs);
                ok = gadget.Inputs > inputs && gadget.InputOk;
            }
            Console.WriteLine("STEP5 change to " + id + " " + gadget.Summary() + (ok ? "" : " WRONG") + " at " + Now());
            if (!ok) return 5;
        }
        return CheckSecondSlot(core, guid, () => gadget.Plugs, gadget.Summary);
    }

    /// <summary>PadForge's Step 5 on the board's real port. The bridge
    /// imports the slot's controller and the computer configures it. Each of
    /// two profile changes ends the old bridge, and the computer configures
    /// the new device. A bridge killed by hand is started again by the port,
    /// with no new plug, and the computer configures the device again. A
    /// second Xbox slot is refused by the full port. After the change to the
    /// Xbox 360 form the check waits 8 s, while XInput on the computer reads
    /// the fixture's A. Returns 0 when all of it holds, else 5.</summary>
    static int CheckStep5Bridge(BoxModel.BoxCore core, MainViewModel vm, BridgeGadget bridge, int slot, Guid guid)
    {
        core.Pump(TimeSpan.FromSeconds(20), () => bridge.Configured >= 1);
        Console.WriteLine("STEP5 first " + bridge.Summary() + " profile " + vm.Pads[slot].ProfileId + " at " + Now());
        if (bridge.Configured < 1)
        {
            Console.WriteLine("RESULT the computer did not configure the box's device");
            return 5;
        }
        foreach (string id in new[] { "xbox-360-wired", "xbox-series-xs" })
        {
            int plugs = bridge.Plugs, unplugs = bridge.Unplugs, exits = bridge.Exits, configured = bridge.Configured;
            vm.Pads[slot].ProfileId = id;
            core.Pump(TimeSpan.FromSeconds(25), () => bridge.Configured > configured);
            bool ok = bridge.Unplugs == unplugs + 1 && bridge.Plugs == plugs + 1 && bridge.Exits >= exits + 1
                && bridge.Configured == configured + 1 && bridge.LastProfile == id;
            Console.WriteLine("STEP5 change to " + id + " " + bridge.Summary() + (ok ? "" : " WRONG") + " at " + Now());
            if (!ok) return 5;
            if (id == "xbox-360-wired") core.Pump(TimeSpan.FromSeconds(8));
        }
        int killedExits = bridge.Exits, restarts = bridge.Restarts, configuredBefore = bridge.Configured, plugsBefore = bridge.Plugs;
        Console.WriteLine("STEP5 killing the bridge at " + Now());
        RunSudo("pkill", "-KILL", "-x", "usbip-gadget");
        core.Pump(TimeSpan.FromSeconds(20), () => bridge.Configured > configuredBefore);
        bool back = bridge.Exits > killedExits && bridge.Restarts == restarts + 1 && bridge.Configured == configuredBefore + 1
            && bridge.Plugs == plugsBefore;
        Console.WriteLine("STEP5 bridge killed " + bridge.Summary() + (back ? "" : " WRONG") + " at " + Now());
        if (!back) return 5;
        return CheckSecondSlot(core, guid, () => bridge.Plugs, bridge.Summary);
    }

    /// <summary>Measurements on the board's real port, each in its own run.
    /// "hold": the slot's first preset held 25 s while the
    /// computer lists the device's driver, the Xbox 360 form held 6 s while
    /// the fixture sweeps its stick (the bridge's rate lines give the
    /// computer's read rate), and the Series form held 5 s with no second
    /// slot, counting the times the computer sets the configuration.
    /// "rumble": the Xbox 360 form while the computer sets the motors,
    /// the slot's motor values in PadForge's engine
    /// (InputManager.VibrationStates and FinalVibrationStates, InputManager.cs
    /// 553 and 642) printed every 250 ms for 16 s, and the bridge killed by
    /// hand at 11 s. Returns 0 when each device was configured, else
    /// 5.</summary>
    static int Probe(string mode, BoxModel.BoxCore core, MainViewModel vm, BridgeGadget bridge, int slot)
    {
        // The first device (no id) may be configured before the probe starts.
        bool Configure(string id, int holdMs)
        {
            int configured = id == null ? 0 : bridge.Configured;
            if (id != null) vm.Pads[slot].ProfileId = id;
            core.Pump(TimeSpan.FromSeconds(25), () => bridge.Configured > configured);
            bool ok = bridge.Configured > configured;
            int at = bridge.Configured;
            Console.WriteLine("PROBE " + (id ?? vm.Pads[slot].ProfileId) + (ok ? " configured" : " NOT CONFIGURED") + ", holding "
                + holdMs + " ms, " + bridge.Summary() + " at " + Now());
            if (!ok) return false;
            core.Pump(TimeSpan.FromMilliseconds(holdMs));
            Console.WriteLine("PROBE held " + (id ?? vm.Pads[slot].ProfileId) + ", the computer set the configuration "
                + (bridge.Configured - at) + " more times, " + bridge.Summary() + " at " + Now());
            return true;
        }

        if (mode == "hold")
            return Configure(null, 25000) && Configure("xbox-360-wired", 6000) && Configure("xbox-series-xs", 5000) ? 0 : 5;
        if (mode != "rumble")
        {
            Console.WriteLine("RESULT no probe named " + mode);
            return 5;
        }
        if (!Configure(null, 0) || !Configure("xbox-360-wired", 0)) return 5;
        var engine = core.Input.Engine;
        var clock = Stopwatch.StartNew();
        long next = 0;
        bool killed = false;
        while (clock.ElapsedMilliseconds < 16000)
        {
            core.Pump(TimeSpan.FromMilliseconds(Math.Max(1, next - clock.ElapsedMilliseconds)));
            if (clock.ElapsedMilliseconds < next) continue;
            next += 250;
            var v = engine.VibrationStates[slot];
            var f = engine.FinalVibrationStates[slot];
            Console.WriteLine("MOTORS t=" + (clock.ElapsedMilliseconds / 1000.0).ToString("F2", System.Globalization.CultureInfo.InvariantCulture)
                + " slot " + (v == null ? "null" : v.LeftMotorSpeed.ToString("x4") + " " + v.RightMotorSpeed.ToString("x4"))
                + " final " + (f == null ? "null" : f.LeftMotorSpeed.ToString("x4") + " " + f.RightMotorSpeed.ToString("x4"))
                + " | " + bridge.Summary() + " at " + Now());
            if (!killed && clock.ElapsedMilliseconds >= 11000)
            {
                killed = true;
                Console.WriteLine("PROBE killing the bridge at " + Now());
                RunSudo("pkill", "-KILL", "-x", "usbip-gadget");
            }
        }
        return 0;
    }

    /// <summary>What a user sets on the page, set on PadForge's
    /// own view models, with the stand-in port reading the Xbox 360 form's
    /// left stick while the fixture sweeps it (FIX="pulse sweep"). A dead
    /// zone set on the slot's left stick item, as the pad page's first dead
    /// zone slider sets it (StickConfigItem.DeadZoneBoth), must show in the
    /// reports after the first Add and again after a refused second Add.
    /// The Devices page's pick and slot toggle (SetPicked, then
    /// ToggleSlotCommand) and Driven by's X (SetDeviceSlotAssignment) must
    /// take the device off the slot and put it back with Share mapped. They
    /// run under the slot type's default preset
    /// (InputManager.GetDefaultProfileId), since the Xbox 360 preset has no
    /// Share and PadForge's grid shows no Share row under it. Last,
    /// a dead zone of 37 is set 200 ms before the close, inside the
    /// autosave's quiet time, for a --keep --readback run to read. Returns 0
    /// when each row holds, else 6.</summary>
    static int OwnerRows(BoxModel.BoxCore core, MainViewModel vm, CheckGadget gadget, int slot, Guid guid)
    {
        gadget.ReadOn = true;
        core.Pump(TimeSpan.FromSeconds(10), () => gadget.Descriptors >= 1);
        int inputs = gadget.Inputs;
        vm.Pads[slot].ProfileId = "xbox-360-wired";
        core.Pump(TimeSpan.FromSeconds(25), () => gadget.Inputs > inputs);
        Console.WriteLine("OWNER the Xbox 360 form " + gadget.Summary() + " at " + Now());
        if (gadget.Inputs <= inputs)
        {
            Console.WriteLine("RESULT the Xbox 360 form's reports were not read");
            return 6;
        }
        bool ok = DeadZoneRow("after the first Add", core, vm, gadget, slot, guid, 60);
        ok &= CheckSecondSlot(core, guid, () => gadget.Plugs, gadget.Summary) == 0;
        ok &= DeadZoneRow("after the refused second Add", core, vm, gadget, slot, guid, 60);
        // The page opens the new slot after Add a Controller (MainWindow.xaml.cs
        // 6298-6303). On a box with one port that slot has no controller, so
        // a dead zone set there leaves the port's output as it was.
        int second = SettingsManager.GetAssignedSlots(guid).Where(i => i != slot).DefaultIfEmpty(-1).First();
        if (second < 0)
        {
            Console.WriteLine("OWNER the second Add left the pad on no second slot WRONG");
            ok = false;
        }
        else
        {
            FailedSlots("after the refused second Add", vm);
            ok &= DeadZoneRow("on slot " + second + ", the second Add's slot", core, vm, gadget, second, guid, 60, expectEffect: false);
        }
        int plugs = gadget.Plugs;
        string preset = InputManager.GetDefaultProfileId(vm.Pads[slot].OutputType);
        vm.Pads[slot].ProfileId = preset;
        core.Pump(TimeSpan.FromSeconds(10), () => gadget.Plugs > plugs);
        core.Pump(TimeSpan.FromSeconds(2));
        Console.WriteLine("OWNER the slot back on " + preset + ": " + gadget.Summary() + " at " + Now());
        ShareDump("on " + preset, vm, slot, guid);
        ok &= AssignmentRows(core, vm, slot, guid, gadget);
        var stick = vm.Pads[slot].StickConfigs.FirstOrDefault();
        if (stick != null) stick.DeadZoneBoth = 37;
        core.Pump(TimeSpan.FromMilliseconds(200));
        Console.WriteLine("OWNER dead zone 37 set 200 ms before the close, dirty " + core.Settings.IsDirty
            + ", saved X " + PadSettingOf(slot, guid)?.LeftThumbDeadZoneX + " at " + Now());
        return ok ? 0 : 6;
    }

    /// <summary>One dead zone row: 2 s of the left stick's X with the dead
    /// zone as it is, 2 s after it is set to <paramref name="value"/>, and 2
    /// s after it is set back, each a second after its set. Holds when the
    /// share of the time the stick reads zero rises by a quarter or more
    /// with the set and comes back within a tenth. With
    /// <paramref name="expectEffect"/> false, for a slot whose controller is
    /// not on the port, it holds when the share stays within a tenth
    /// throughout.</summary>
    static bool DeadZoneRow(string when, BoxModel.BoxCore core, MainViewModel vm, CheckGadget gadget, int slot, Guid guid, double value,
        bool expectEffect = true)
    {
        var stick = vm.Pads[slot].StickConfigs.FirstOrDefault();
        if (stick == null)
        {
            Console.WriteLine("DEADZONE " + when + ": the slot has no stick item WRONG");
            return false;
        }
        double old = stick.DeadZoneBoth;
        var before = Window(core, gadget, 2000);
        bool dirtyBefore = core.Settings.IsDirty;
        stick.DeadZoneBoth = value;
        bool dirtySet = core.Settings.IsDirty;
        string savedSet = PadSettingOf(slot, guid)?.LeftThumbDeadZoneX;
        core.Pump(TimeSpan.FromMilliseconds(1000));
        string savedLater = PadSettingOf(slot, guid)?.LeftThumbDeadZoneX;
        var set = Window(core, gadget, 2000);
        stick.DeadZoneBoth = old;
        core.Pump(TimeSpan.FromMilliseconds(1000));
        var back = Window(core, gadget, 2000);
        bool returned = Math.Abs(back.Fraction - before.Fraction) < 0.1;
        bool ok = expectEffect ? set.Fraction - before.Fraction >= 0.25 && returned
            : Math.Abs(set.Fraction - before.Fraction) < 0.1 && returned;
        Console.WriteLine("DEADZONE " + when + ": " + old + " to " + value + " and back, item X " + stick.DeadZoneX + " Y " + stick.DeadZoneY
            + ", dirty " + dirtyBefore + " then " + dirtySet + ", PadSetting X " + savedSet + " then " + savedLater
            + " | zeros " + Describe(before) + " set " + Describe(set) + " back " + Describe(back) + (ok ? "" : " WRONG") + " at " + Now());
        return ok;
    }

    /// <summary>What PadForge shows of a slot whose controller failed to
    /// create: each Home card's summary (DashboardViewModel.SlotSummary,
    /// filled at InputService.cs 4632), each sidebar item
    /// (NavControllerItemViewModel, InputService.cs 5332) and the status
    /// line, where Step 5 raises Status_SlotCreateFailed_Format.</summary>
    static void FailedSlots(string tag, MainViewModel vm)
    {
        Console.WriteLine("FAILED " + tag + ": Home " + string.Join(" ", vm.Dashboard.SlotSummaries.Select(s => s.PadIndex + (s.IsCreateFailed ? " failed" : " ok")))
            + " | sidebar " + string.Join(" ", vm.NavControllerItems.Select(n => n.PadIndex + (n.IsCreateFailed ? " failed" : " ok")))
            + " | status " + vm.StatusText + " at " + Now());
    }

    static (int Count, int Zeros, int Min, int Max, double Fraction) Window(BoxModel.BoxCore core, CheckGadget gadget, int ms)
    {
        long from = Stopwatch.GetTimestamp();
        core.Pump(TimeSpan.FromMilliseconds(ms));
        return gadget.Stick(from, Stopwatch.GetTimestamp());
    }

    static string Describe((int Count, int Zeros, int Min, int Max, double Fraction) w) =>
        w.Zeros + "/" + w.Count + " (" + w.Fraction.ToString("F2", System.Globalization.CultureInfo.InvariantCulture) + ") over " + w.Min + ".." + w.Max;

    /// <summary>--pointer: the box's IR pointer mode (lines.json InputService.cs
    /// and PadViewModel.cs). PadForge's lookup gives mode 0, Mouse, for a
    /// setting that holds Mouse, a device string that is no GUID, a device
    /// with no setting on the slot and a slot out of range (InputService.cs
    /// 1896, 1910-1917 and 1922-1923 at bb59658c8). The box's gives mode 1, FPS Mouse, for
    /// each, with the setting's own speed. The slot's page holds FpsMouse
    /// while its setting keeps the Mouse a new setting takes (PadSetting.cs
    /// 732). A set of FPS Speed reaches the setting and the lookup while the
    /// mode beside it stays (InputService.cs 8001-8002), a set of Mouse leaves
    /// the page at FpsMouse, and no pointer mode applier is set (1927-1940).
    /// Prints values and counts, no device. Returns 0 when all of it holds,
    /// else 7.</summary>
    static int Pointer(BoxModel.BoxCore core, MainViewModel vm, int slot, Guid guid)
    {
        var lookup = PadForge.Engine.Common.Mapping.SourceCoercion.IrPointerModeProvider;
        var padVm = vm.Pads[slot];
        var ps = PadSettingOf(slot, guid);
        if (lookup == null || ps == null)
        {
            Console.WriteLine("RESULT pointer: " + (lookup == null ? "no lookup is set" : "the slot has no setting"));
            return 7;
        }
        bool ok = true;
        void Say(string what, bool good)
        {
            Console.WriteLine("POINTER " + what + (good ? "" : " WRONG"));
            ok &= good;
        }
        core.Pump(TimeSpan.FromSeconds(1));
        Say("page " + padVm.PointerMode + ", setting " + ps.PointerMode,
            padVm.PointerMode == "FpsMouse" && ps.PointerMode == "Mouse");
        var cases = new (string Name, string Device, int Slot)[]
        {
            ("the slot's own setting", guid.ToString(), slot),
            ("a device string that is no GUID", "no-guid", slot),
            ("a device with no setting", Guid.NewGuid().ToString(), slot),
            ("a slot out of range", guid.ToString(), InputManager.MaxPads),
        };
        foreach (var c in cases)
        {
            var (mode, speed) = lookup(c.Device, c.Slot);
            Say("lookup for " + c.Name + ": mode " + mode + ", speed " + speed, mode == 1 && speed == 35f);
        }
        int speedBefore = padVm.PointerFpsSpeed;
        padVm.PointerFpsSpeed = 47;
        core.Pump(TimeSpan.FromSeconds(1));
        var (m2, s2) = lookup(guid.ToString(), slot);
        Say("FPS Speed " + speedBefore + " to 47: setting " + ps.PointerFpsSpeed + " beside mode " + ps.PointerMode
            + ", lookup mode " + m2 + ", speed " + s2, ps.PointerFpsSpeed == "47" && ps.PointerMode == "Mouse" && m2 == 1 && s2 == 47f);
        padVm.PointerMode = "Mouse";
        core.Pump(TimeSpan.FromMilliseconds(500));
        Say("a set of Mouse leaves the page at " + padVm.PointerMode + " and the setting at " + ps.PointerMode,
            padVm.PointerMode == "FpsMouse" && ps.PointerMode == "Mouse");
        Say("pointer mode applier " + (InputManager.PointerModeCycleApply == null ? "not set" : "set"),
            InputManager.PointerModeCycleApply == null);
        padVm.PointerFpsSpeed = speedBefore;
        core.Pump(TimeSpan.FromMilliseconds(500));
        Console.WriteLine("RESULT pointer " + (ok ? "ok" : "failed") + " at " + Now());
        return ok ? 0 : 7;
    }

    /// <summary>The PadSetting of the pad's setting for the slot, the values
    /// the engine reads.</summary>
    static PadSetting PadSettingOf(int slot, Guid guid)
    {
        lock (SettingsManager.UserSettings.SyncRoot)
            foreach (var us in SettingsManager.UserSettings.Items)
                if (us != null && us.MapTo == slot && us.InstanceGuid == guid) return us.GetPadSetting();
        return null;
    }

    /// <summary>The Devices page's pick and slot toggle, twice, then Driven
    /// by's X and the same route put back. Each step prints the device's
    /// slots as PadForge's list and the row hold them, the port's plugs, and
    /// Share as the slot's PadSetting, mapping set and grid hold it. Holds
    /// when each step leaves the device on or off the slot as asked, and
    /// Share reads Button 11 in all three places after each step that puts
    /// it back.</summary>
    static bool AssignmentRows(BoxModel.BoxCore core, MainViewModel vm, int slot, Guid guid, CheckGadget gadget)
    {
        var row = vm.Devices.Devices.OfType<DeviceRowViewModel>().FirstOrDefault(r => r.InstanceGuid == guid);
        if (row == null)
        {
            Console.WriteLine("ASSIGN the pad has no row WRONG");
            return false;
        }
        vm.Devices.SetPicked(new[] { row });
        Console.WriteLine("ASSIGN picked, the selected device is the pad: " + ReferenceEquals(vm.Devices.SelectedDevice, row));
        ShareDump("before the toggles", vm, slot, guid);
        bool ok = true;
        foreach (var (step, on) in new[] { ("toggle off", false), ("toggle on", true), ("Driven by's X", false), ("route put back", true) })
        {
            if (step.StartsWith("toggle", StringComparison.Ordinal))
            {
                var cmd = vm.Devices.ToggleSlotCommand;
                if (!cmd.CanExecute(slot))
                {
                    Console.WriteLine("ASSIGN " + step + ": the command cannot run WRONG");
                    ok = false;
                    continue;
                }
                cmd.Execute(slot);
            }
            else
            {
                bool took = core.Devices.SetDeviceSlotAssignment(guid, slot, on);
                if (!took) Console.WriteLine("ASSIGN " + step + ": SetDeviceSlotAssignment answered false");
            }
            core.Pump(TimeSpan.FromSeconds(on ? 2 : 1));
            var slots = SettingsManager.GetAssignedSlots(guid);
            bool there = slots.Contains(slot);
            var (setting, set, grid, loaded) = ShareOf(vm, slot, guid);
            bool good = there == on && (!on || (setting == "Button 11" && set == "Button 11" && grid == "Button 11" && loaded));
            ok &= good;
            Console.WriteLine("ASSIGN " + step + ": slots [" + string.Join(",", slots) + "] row [" + string.Join(",", row.AssignedSlots)
                + "] | share setting=[" + setting + "] set=[" + set + "] grid=[" + grid + "] loaded=" + loaded
                + " | " + gadget.Summary() + (good ? "" : " WRONG") + " at " + Now());
            ShareDump(step, vm, slot, guid);
        }
        return ok;
    }

    /// <summary>Share on the slot as each layer of PadForge holds it: every
    /// ButtonShare row of the slot's mapping set with its layer name as
    /// stored (null printed as null) and each source with its device, the
    /// pad's active layer and selected device, the device's settings for the
    /// slot with their PadSetting, and the grid's Share row.</summary>
    static void ShareDump(string tag, MainViewModel vm, int slot, Guid guid)
    {
        static string Short(string g) => string.IsNullOrEmpty(g) ? "any" : g.Length > 8 ? g.Substring(0, 8) : g;
        var rows = SettingsManager.SlotMappingSets?[slot]?.Rows;
        string set = rows == null ? "no set" : string.Join(" ", rows.Where(r => r != null && r.Target == "ButtonShare")
            .Select(r => "{layer " + (r.LayerMask == null ? "null" : "'" + r.LayerMask + "'") + " sources "
                + string.Join("+", (r.Sources ?? new List<MappingSource>()).Select(s => (s?.Kind ?? "Direct") + ":" + s?.Descriptor
                    + "@" + Short(s?.DeviceGuid))) + "}"));
        var pad = vm.Pads[slot];
        string settings = "";
        lock (SettingsManager.UserSettings.SyncRoot)
            foreach (var us in SettingsManager.UserSettings.Items)
                if (us != null && us.MapTo == slot && us.InstanceGuid == guid)
                {
                    var ps = us.GetPadSetting();
                    settings += ps == null ? "[no PadSetting, checksum " + us.PadSettingChecksum + "]"
                        : "[A " + ps.ButtonA + " Share " + ps.ButtonShare + " checksum " + us.PadSettingChecksum + "]";
                }
        var item = pad.Mappings.FirstOrDefault(m => m?.TargetSettingName == "ButtonShare");
        Console.WriteLine("SHAREDUMP " + tag + ": set " + set + " | active layer "
            + (pad.ActiveLayerMask == null ? "null" : "'" + pad.ActiveLayerMask + "'")
            + " selected " + (pad.SelectedMappedDevice == null ? "none" : pad.SelectedMappedDevice.InstanceGuid == guid ? "the pad" : "another")
            + " | settings " + (settings.Length == 0 ? "none" : settings)
            + " | grid " + (item == null ? "no Share row" : "[" + item.SourceDescriptor + "] exists " + item.PrimarySourceExists
                + " device " + Short(item.PrimarySourceDeviceGuid))
            + " | stale " + InputService.VmMappingsStale + " at " + Now());
    }

    /// <summary>Share for the pad on the slot: the slot's PadSetting, its
    /// mapping set's Base row and the pad page's grid.</summary>
    static (string Setting, string Set, string Grid, bool Loaded) ShareOf(MainViewModel vm, int slot, Guid guid)
    {
        string setting = PadSettingOf(slot, guid)?.ButtonShare ?? "";
        var row = SettingsManager.SlotMappingSets?[slot]?.Rows?.FirstOrDefault(r => r != null
            && r.Target == "ButtonShare" && (r.LayerMask ?? "Base") == "Base");
        string set = row?.Sources?.FirstOrDefault()?.Descriptor ?? "";
        var padVm = vm.Pads[slot];
        string grid = padVm.Mappings.FirstOrDefault(m => m?.TargetSettingName == "ButtonShare")?.SourceDescriptor ?? "";
        return (setting, set, grid, padVm.MappingsViewLoaded);
    }

    /// <summary>What the saved settings gave each slot that has a device:
    /// its preset, the left stick item's dead zone and the PadSetting's
    /// (--keep --readback).</summary>
    static void ReadBack(MainViewModel vm)
    {
        for (int i = 0; i < vm.Pads.Count; i++)
        {
            var devices = new List<UserSetting>();
            lock (SettingsManager.UserSettings.SyncRoot)
                foreach (var us in SettingsManager.UserSettings.Items)
                    if (us != null && us.MapTo == i) devices.Add(us);
            if (devices.Count == 0) continue;
            var stick = vm.Pads[i].StickConfigs.FirstOrDefault();
            Console.WriteLine("READBACK pad " + i + " profile " + vm.Pads[i].ProfileId + " devices " + devices.Count
                + " | item dead zone " + stick?.DeadZoneBoth + " X " + stick?.DeadZoneX + " Y " + stick?.DeadZoneY
                + " | PadSetting X " + string.Join(",", devices.Select(us => us.GetPadSetting()?.LeftThumbDeadZoneX ?? "none")) + " at " + Now());
        }
    }

    /// <summary>A second Xbox slot for the same pad is refused by
    /// HIDMaestro's ports-full exception, since the box has one port, and
    /// nothing more is plugged in. Returns 0 when it is, else 5.</summary>
    static int CheckSecondSlot(BoxModel.BoxCore core, Guid guid,
        Func<int> plugs, Func<string> summary)
    {
        int before = plugs(), refusals = Volatile.Read(ref s_portsFull);
        if (!Step("Add a second Xbox controller", () => core.CreateController(VirtualControllerType.Xbox, guid))) return 5;
        core.Pump(TimeSpan.FromSeconds(8), () => Volatile.Read(ref s_portsFull) > refusals);
        core.Pump(TimeSpan.FromSeconds(2));
        bool refused = Volatile.Read(ref s_portsFull) > refusals && plugs() == before;
        Console.WriteLine("STEP5 second slot " + summary() + " ports-full refusals " + (Volatile.Read(ref s_portsFull) - refusals)
            + (refused ? "" : " WRONG") + " at " + Now());
        return refused ? 0 : 5;
    }

    /// <summary>sudo -n with each argument its own, waited for up to 5
    /// s.</summary>
    internal static void RunSudo(params string[] args)
    {
        var psi = new ProcessStartInfo("sudo") { UseShellExecute = false };
        psi.ArgumentList.Add("-n");
        foreach (string a in args) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi);
        p?.WaitForExit(5000);
    }

    /// <summary>The slot's mapping set (its Base rows with their first
    /// source), the pad view model's grid rows, and the slot's ButtonA, in
    /// one line.</summary>
    static void DumpSlot(string tag, MainViewModel vm, int slot)
    {
        var set = SettingsManager.SlotMappingSets?[slot];
        var rows = set?.Rows;
        int withSource = rows?.Count(r => r != null && (r.Sources?.Count ?? 0) > 0) ?? -1;
        string sample = rows == null ? "" : string.Join(" ", rows.Where(r => r != null
                && (r.Target == "ButtonA" || r.Target == "ButtonShare"))
            .Select(r => r.Target + "/" + (r.LayerMask ?? "Base") + "=" + string.Join("+",
                (r.Sources ?? new List<MappingSource>()).Select(s => (s?.Kind ?? "Direct") + ":" + s?.Descriptor))));
        var pad = vm.Pads[slot];
        string buttonA = "";
        lock (SettingsManager.UserSettings.SyncRoot)
            foreach (var us in SettingsManager.UserSettings.Items)
                if (us != null && us.MapTo == slot) buttonA += "[" + (us.GetPadSetting()?.ButtonA ?? "no PadSetting") + "]";
        string gridShare = string.Join(",", pad.Mappings.Where(m => m != null && m.TargetSettingName == "ButtonShare")
            .Select(m => "[" + m.SourceDescriptor + "]"));
        Console.WriteLine("SLOTDUMP " + tag + " set rows=" + (rows?.Count ?? -1) + " withSource=" + withSource
            + " " + sample + " | grid=" + pad.Mappings.Count + " gridShare=" + gridShare + " loaded=" + pad.MappingsViewLoaded
            + " stale=" + InputService.VmMappingsStale + " | ButtonA " + buttonA);
    }

    /// <summary>The Series pad (045E:0B12, the fixture's and the real pad's
    /// ids), or the pad --pad names, once it is online in PadForge's list and
    /// the Devices page has a row for it, at <paramref name="path"/> when that
    /// is given.</summary>
    static UserDevice FirstPadWithRow(MainViewModel vm, string path)
    {
        var rows = vm.Devices.Devices.OfType<DeviceRowViewModel>().Select(r => r.InstanceGuid).ToHashSet();
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                if (ud.IsOnline && ud.VendorId == s_padVendor && ud.ProdId == s_padProduct && rows.Contains(ud.InstanceGuid)
                    && (path == null || ud.DevicePath == path))
                    return ud;
        return null;
    }

    static int Count(DeviceCollection c)
    {
        lock (c.SyncRoot) return c.Items.Count;
    }

    /// <summary>A device's name, IDs, path and what SDL answered for it, by
    /// reflection over its plain members.</summary>
    static string Describe(UserDevice ud)
    {
        var parts = new List<string>();
        foreach (var p in ud.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (p.GetIndexParameters().Length != 0) continue;
            var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
            if (!(t.IsPrimitive || t.IsEnum || t == typeof(string) || t == typeof(Guid))) continue;
            object v;
            try { v = p.GetValue(ud); }
            catch (Exception) { continue; }
            if (v == null || (v is string str && str.Length == 0)) continue;
            if (v is bool b && !b) continue;
            parts.Add(p.Name + "=" + v);
        }
        return string.Join(" | ", parts);
    }

    /// <summary>Unix time in seconds to the millisecond, the clock the pad
    /// fixture prints, so the two logs line up.</summary>
    internal static string Now() => (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0)
        .ToString("F3", System.Globalization.CultureInfo.InvariantCulture);

    static bool Step(string name, Action action)
    {
        try
        {
            action();
            Console.WriteLine("STEP " + name + " ok at " + Now());
            return true;
        }
        catch (Exception e)
        {
            Console.WriteLine("STEP " + name + " failed: " + e.GetType().FullName + ": " + e.Message);
            Console.WriteLine(e.StackTrace);
            return false;
        }
    }

    static int Finish(int code, BoxModel.BoxCore core = null)
    {
        if (core != null && s_close)
        {
            var failed = core.Close(TimeSpan.FromSeconds(60));
            Console.WriteLine("STEP MainWindow's close " + (failed == null ? "ok" : "failed: " + failed.GetType().FullName + ": " + failed.Message)
                + " at " + Now());
        }
        else if (core != null) Step("InputService.Stop", core.Input.Stop);
        if (s_bridge != null)
        {
            // The engine's stop disposes the controllers, and each port's
            // detach plugs its device out, which ends the bridge.
            var waited = Stopwatch.StartNew();
            while (s_bridge.Unplugs < s_bridge.Plugs && waited.ElapsedMilliseconds < 10000) Thread.Sleep(50);
            Console.WriteLine("BRIDGE after stop " + s_bridge.Summary() + (s_bridge.Unplugs < s_bridge.Plugs ? " STILL PLUGGED" : ""));
            BoxModel.BoxGadget.ClearLeftovers();
        }
        Console.WriteLine("MISSING LIBRARIES " + BoxModel.BoxCore.MissingLibraries);
        Console.WriteLine("EXCEPTION KINDS " + BoxModel.BoxCore.ExceptionKinds);
        Console.WriteLine("EXIT " + code);
        Console.Out.Flush();
        return code;
    }
}

/// <summary>The check's stand-in for the gadget bridge
/// (tools/usb-gadget/usbip-gadget.c), on one port. On a plug it connects to
/// the device's socket, imports bus id 1-1 and reads the device descriptor,
/// as the bridge does before it takes the board's USB controller
/// (import_device and read_descriptors in usbip-gadget.c).
/// It reads an XUSB function's reports as the computer would once it has
/// configured the device (ReadInput), then holds the connection until the
/// box ends it.</summary>
sealed class CheckGadget : BoxModel.IBoxGadget, BoxModel.IBoxPortLink
{
    public event Action<int, string> LinkDown;

    /// <summary>The bridge's line for the computer's link going down, as
    /// the box's port reports it (BoxGadget.LinkDown).</summary>
    public void RaiseLinkDown(int port, string word) => LinkDown?.Invoke(port, word);

    readonly object _lock = new();
    readonly StringBuilder _events = new();
    public int Plugs, Unplugs, Imports, Descriptors, Inputs;
    public string LastProfile;
    /// <summary>The last input read's verdict: A seen down and up.</summary>
    public volatile bool InputOk;
    /// <summary>Set by OwnerRows: after its first read, each import of the
    /// Xbox 360 form keeps reading its reports and keeps each one's left stick
    /// X with its time (Stick), until the box ends the connection.</summary>
    public volatile bool ReadOn;
    readonly List<(long At, short X)> _stick = new();

    /// <summary>The left stick X readings between two Stopwatch timestamps:
    /// how many, how many read zero, the smallest and the largest, and the
    /// share of the time the stick read zero. The box's port answers a read
    /// only when the report changes, so a reading holds until the next one,
    /// and the reading before the window holds at its start.</summary>
    public (int Count, int Zeros, int Min, int Max, double Fraction) Stick(long from, long to)
    {
        int count = 0, zeros = 0, min = int.MaxValue, max = int.MinValue;
        long zeroTime = 0, time = 0;
        short? held = null;
        long heldAt = from;
        lock (_stick)
            foreach (var (at, x) in _stick)
            {
                if (at > to) break;
                if (at < from)
                {
                    held = x;
                    continue;
                }
                if (held.HasValue)
                {
                    time += at - heldAt;
                    if (held.Value == 0) zeroTime += at - heldAt;
                }
                held = x;
                heldAt = at;
                count++;
                if (x == 0) zeros++;
                min = Math.Min(min, x);
                max = Math.Max(max, x);
            }
        if (!held.HasValue) return (0, 0, 0, 0, 0);
        time += to - heldAt;
        if (held.Value == 0) zeroTime += to - heldAt;
        if (count == 0) min = max = held.Value;
        return (count, zeros, min, max, time == 0 ? 0 : (double)zeroTime / time);
    }

    public int Ports => 1;

    /// <summary>P for each plug and U for each unplug, in order.</summary>
    public string Events
    {
        get { lock (_lock) return _events.ToString(); }
    }

    public void Plug(int port, string socketPath, BoxModel.BoxDeviceInfo device)
    {
        lock (_lock)
        {
            _events.Append('P');
            LastProfile = device.ProfileId;
        }
        Interlocked.Increment(ref Plugs);
        Console.WriteLine("PLUG port " + port + " " + device + " at " + CoreCheck.Now());
        new Thread(() => Import(port, socketPath, device.Kind)) { IsBackground = true, Name = "check-gadget" }.Start();
    }

    public void Unplug(int port)
    {
        lock (_lock) _events.Append('U');
        Interlocked.Increment(ref Unplugs);
        Console.WriteLine("UNPLUG port " + port + " at " + CoreCheck.Now());
    }

    public string Summary() => "plugs " + Plugs + " unplugs " + Unplugs + " imports " + Imports
        + " descriptors " + Descriptors + " events " + Events;

    void Import(int port, string path, string kind)
    {
        var clock = Stopwatch.StartNew();
        try
        {
            using var s = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            s.Connect(new UnixDomainSocketEndPoint(path));
            // OP_REQ_IMPORT for bus id 1-1 (import_device in usbip-gadget.c).
            var req = new byte[8 + 32];
            BinaryPrimitives.WriteUInt16BigEndian(req, 0x0111);
            BinaryPrimitives.WriteUInt16BigEndian(req.AsSpan(2), 0x8003);
            Encoding.ASCII.GetBytes("1-1").CopyTo(req, 8);
            Send(s, req);
            var rep = new byte[8 + 312];
            Read(s, rep.AsSpan(0, 8));
            ushort code = BinaryPrimitives.ReadUInt16BigEndian(rep.AsSpan(2));
            uint status = BinaryPrimitives.ReadUInt32BigEndian(rep.AsSpan(4));
            if (code != 0x0003 || status != 0)
            {
                Console.WriteLine("IMPORT port " + port + " refused: code " + code.ToString("x4") + ", status " + status);
                return;
            }
            Read(s, rep.AsSpan(8));
            var d = rep.AsSpan(8);
            uint devid = BinaryPrimitives.ReadUInt32BigEndian(d[288..]) << 16 | (BinaryPrimitives.ReadUInt32BigEndian(d[292..]) & 0xffff);
            Interlocked.Increment(ref Imports);
            Console.WriteLine("IMPORT port " + port + " bus id " + Encoding.ASCII.GetString(d.Slice(256, 32)).TrimEnd((char)0) + " "
                + BinaryPrimitives.ReadUInt16BigEndian(d[300..]).ToString("x4") + ":" + BinaryPrimitives.ReadUInt16BigEndian(d[302..]).ToString("x4")
                + " speed " + BinaryPrimitives.ReadUInt32BigEndian(d[296..]) + " at " + CoreCheck.Now());
            // GET_DESCRIPTOR for the device descriptor, read_descriptors's
            // first transfer.
            uint seq = 1;
            var dd = Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x01, 0x00, 0x00, 0x12, 0x00 }, 18, 0);
            var desc = dd.Data;
            if (dd.Command == 3 && dd.Status == 0 && desc.Length == 18 && desc[1] == 1) Interlocked.Increment(ref Descriptors);
            Console.WriteLine("DESCRIPTOR port " + port + " command " + dd.Command + " status " + dd.Status + " length " + desc.Length
                + (desc.Length >= 12 ? " type " + desc[1] + " " + BinaryPrimitives.ReadUInt16LittleEndian(desc.AsSpan(8)).ToString("x4") + ":"
                    + BinaryPrimitives.ReadUInt16LittleEndian(desc.AsSpan(10)).ToString("x4") : "") + " at " + CoreCheck.Now());
            if (kind == "XusbFunction")
            {
                var (ep, size, interval) = ReadInput(s, devid, ref seq, port);
                if (ep >= 0 && ReadOn) ReadStick(s, devid, ref seq, ep, size, interval);
            }
            else
            {
                ReadReportDescriptors(s, devid, ref seq, port);
            }
            var hold = new byte[512];
            while (s.Receive(hold) > 0) { }
            Console.WriteLine("GADGET port " + port + " connection ended after " + clock.Elapsed.TotalSeconds.ToString("F1") + " s at " + CoreCheck.Now());
        }
        catch (Exception e)
        {
            Console.WriteLine("GADGET port " + port + " " + e.GetType().Name + ": " + e.Message + " after "
                + clock.Elapsed.TotalSeconds.ToString("F1") + " s at " + CoreCheck.Now());
        }
    }

    /// <summary>Each HID interface's report descriptor as a computer asks
    /// for it: the configuration descriptor's HID descriptor gives the
    /// length (HID 1.11, 6.2.1), and GET_DESCRIPTOR to the interface the
    /// bytes (7.1.1). It prints them, to be held against the descriptor of
    /// the device a preset was made from.</summary>
    static void ReadReportDescriptors(Socket s, uint devid, ref uint seq, int port)
    {
        var head = Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, 0x09, 0x00 }, 9, 0).Data;
        int total = head.Length == 9 ? head[2] | head[3] << 8 : 0;
        if (total < 9) return;
        var config = Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, (byte)total, (byte)(total >> 8) }, total, 0).Data;
        byte number = 0;
        for (int i = 0; i + 8 < config.Length && config[i] >= 2; i += config[i])
        {
            if (config[i + 1] == 4) number = config[i + 2];
            if (config[i + 1] != 0x21 || config[i] < 9) continue;
            int length = config[i + 7] | config[i + 8] << 8;
            var report = Transfer(s, devid, ref seq, 0, true,
                new byte[] { 0x81, 0x06, 0x00, 0x22, number, 0x00, (byte)length, (byte)(length >> 8) }, length, 0);
            Console.WriteLine("REPORT DESCRIPTOR port " + port + " interface " + number + " status " + report.Status + " length "
                + report.Data.Length + " of " + length + " " + Convert.ToHexString(report.Data).ToLowerInvariant());
        }
    }

    /// <summary>The XUSB function's input as the computer reads it once it
    /// has configured the device: SET_CONFIGURATION with the configuration
    /// descriptor's value, then reads on the configuration's first interrupt
    /// IN endpoint, as the computer's reads reach the device through the
    /// bridge. The report is the wired XUSB report of HIDMaestro's catalog
    /// (profiles/models/xusb-companion.json, function wired): report ID 0,
    /// size 0x14, then the button word, whose bit 12 is A. The fixture
    /// presses A every other half second, so 4 s of reports must show A
    /// both down and up. Other reports on the endpoint are counted and shown
    /// apart.</summary>
    (int Ep, int Size, int Interval) ReadInput(Socket s, uint devid, ref uint seq, int port)
    {
        bool ok = false;
        string line;
        int ep = -1, size = 0, interval = 0;
        try
        {
            var head = Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, 0x09, 0x00 }, 9, 0).Data;
            int total = head.Length == 9 ? head[2] | head[3] << 8 : 0;
            var config = total >= 9
                ? Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, (byte)total, (byte)(total >> 8) }, total, 0).Data
                : Array.Empty<byte>();
            for (int i = 0; i + 6 < config.Length && config[i] >= 2; i += config[i])
                if (config[i + 1] == 5 && (config[i + 2] & 0x80) != 0 && (config[i + 3] & 3) == 3)
                {
                    ep = config[i + 2] & 0x0F;
                    size = config[i + 4] | config[i + 5] << 8;
                    interval = config[i + 6];
                    break;
                }
            if (ep < 0 || config.Length < 9)
            {
                line = "no interrupt IN endpoint in a configuration of " + config.Length + " bytes";
            }
            else
            {
                var set = Transfer(s, devid, ref seq, 0, false, new byte[] { 0x00, 0x09, config[5], 0x00, 0x00, 0x00, 0x00, 0x00 }, 0, 0);
                int reports = 0, down = 0, up = 0, other = 0, failed = 0;
                string first = null, firstOther = null;
                s.ReceiveTimeout = 2000;
                var clock = Stopwatch.StartNew();
                try
                {
                    while (clock.ElapsedMilliseconds < 4000)
                    {
                        var r = Transfer(s, devid, ref seq, ep, true, null, size, interval);
                        if (r.Status != 0 || r.Data.Length == 0) { failed++; continue; }
                        var d = r.Data;
                        reports++;
                        if (d.Length >= 4 && d[0] == 0x00 && d[1] == 0x14)
                        {
                            first ??= Convert.ToHexString(d);
                            if (((d[2] | d[3] << 8) & 0x1000) != 0) down++;
                            else up++;
                        }
                        else
                        {
                            other++;
                            firstOther ??= Convert.ToHexString(d);
                        }
                    }
                }
                catch (SocketException e) when (e.SocketErrorCode == SocketError.TimedOut)
                {
                    failed++;
                }
                s.ReceiveTimeout = 0;
                ok = down > 0 && up > 0;
                line = "SET_CONFIGURATION " + config[5] + " status " + set.Status + ", endpoint 0x8" + ep.ToString("x") + " size " + size
                    + " interval " + interval + ": reports " + reports + ", A down " + down + ", A up " + up + ", other " + other
                    + ", failed " + failed + ", first " + first + (firstOther != null ? ", first other " + firstOther : "");
            }
        }
        catch (Exception e)
        {
            line = e.GetType().Name + ": " + e.Message;
        }
        InputOk = ok;
        Interlocked.Increment(ref Inputs);
        Console.WriteLine("INPUT port " + port + " " + line + (ok ? "" : " WRONG") + " at " + CoreCheck.Now());
        return (ep, size, interval);
    }

    /// <summary>Reads the Xbox 360 form's reports until the box ends the
    /// connection, keeping each one's left stick X, a little-endian int16
    /// at offset 6 of the 20-byte report (xpad.c 966-967,
    /// xpad360_process_packet).</summary>
    void ReadStick(Socket s, uint devid, ref uint seq, int ep, int size, int interval)
    {
        try
        {
            while (true)
            {
                var r = Transfer(s, devid, ref seq, ep, true, null, size, interval);
                var d = r.Data;
                if (r.Status != 0 || d.Length < 8 || d[0] != 0x00 || d[1] != 0x14) continue;
                short x = BinaryPrimitives.ReadInt16LittleEndian(d.AsSpan(6));
                lock (_stick) _stick.Add((Stopwatch.GetTimestamp(), x));
            }
        }
        catch (Exception)
        {
            // The box ended the connection.
        }
    }

    internal readonly record struct Ret(uint Command, int Status, byte[] Data);

    /// <summary>One CMD_SUBMIT laid out as submit lays it out
    /// (usbip-gadget.c), with no OUT data, and its RET_SUBMIT: the
    /// status at offset 20, the actual length at 24, then the IN
    /// data.</summary>
    internal static Ret Transfer(Socket s, uint devid, ref uint seq, int ep, bool deviceToHost, byte[] setup, int length, int interval)
    {
        var h = new byte[48];
        BinaryPrimitives.WriteUInt32BigEndian(h, 1);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(4), seq++);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(8), devid);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(12), deviceToHost ? 1u : 0u);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(16), (uint)ep);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(20), deviceToHost ? 0x200u : 0u);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(24), (uint)length);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(28), 0);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(32), 0xffffffff);
        BinaryPrimitives.WriteUInt32BigEndian(h.AsSpan(36), (uint)interval);
        setup?.CopyTo(h, 40);
        Send(s, h);
        var r = new byte[48];
        Read(s, r);
        uint command = BinaryPrimitives.ReadUInt32BigEndian(r);
        int status = (int)BinaryPrimitives.ReadUInt32BigEndian(r.AsSpan(20));
        int actual = (int)BinaryPrimitives.ReadUInt32BigEndian(r.AsSpan(24));
        var data = new byte[deviceToHost ? Math.Clamp(actual, 0, 4096) : 0];
        Read(s, data);
        return new Ret(command, status, data);
    }

    internal static void Send(Socket s, ReadOnlySpan<byte> b)
    {
        while (b.Length > 0) b = b[s.Send(b)..];
    }

    internal static void Read(Socket s, Span<byte> b)
    {
        while (b.Length > 0)
        {
            int n = s.Receive(b);
            if (n <= 0) throw new SocketException((int)SocketError.ConnectionReset);
            b = b[n..];
        }
    }
}

/// <summary>The board's real port (BoxModel.BoxGadget) with counts taken
/// from its plugs and unplugs and from the bridge's own lines
/// (usbip-gadget.c): each import, each start on the board's controller, each
/// time the computer sets the configuration ("endpoints on"), each exit the
/// script reports (gadget-run), and each start again the port reports. Every
/// line is printed.</summary>
sealed class BridgeGadget : BoxModel.IBoxGadget, BoxModel.IBoxPortLink
{
    readonly BoxModel.BoxGadget _inner;

    public event Action<int, string> LinkDown
    {
        add => _inner.LinkDown += value;
        remove => _inner.LinkDown -= value;
    }
    readonly object _lock = new();
    readonly StringBuilder _events = new();
    public int Plugs, Unplugs, Imports, Starts, Configured, Exits, Restarts;
    public string LastProfile;

    public BridgeGadget(string script) => _inner = new BoxModel.BoxGadget(script, null, OnLine);

    public int Ports => _inner.Ports;

    /// <summary>P for each plug and U for each unplug, in order.</summary>
    public string Events
    {
        get { lock (_lock) return _events.ToString(); }
    }

    public void Plug(int port, string socketPath, BoxModel.BoxDeviceInfo device)
    {
        lock (_lock)
        {
            _events.Append('P');
            LastProfile = device.ProfileId;
        }
        Interlocked.Increment(ref Plugs);
        Console.WriteLine("PLUG port " + port + " " + device + " at " + CoreCheck.Now());
        _inner.Plug(port, socketPath, device);
    }

    public void Unplug(int port)
    {
        lock (_lock) _events.Append('U');
        Interlocked.Increment(ref Unplugs);
        Console.WriteLine("UNPLUG port " + port + " at " + CoreCheck.Now());
        _inner.Unplug(port);
        Console.WriteLine("UNPLUGGED port " + port + " at " + CoreCheck.Now());
    }

    public string Summary() => "plugs " + Plugs + " unplugs " + Unplugs + " imports " + Imports + " starts " + Starts
        + " configured " + Configured + " exits " + Exits + " restarts " + Restarts + " events " + Events;

    /// <summary>The bridge's lines start with the time in seconds, the
    /// script's with "gadget-run:" and the port's with "box-gadget:".</summary>
    void OnLine(string line)
    {
        string text = line;
        int space = line.IndexOf(' ');
        if (space > 0 && double.TryParse(line.AsSpan(0, space), System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out _))
            text = line[(space + 1)..];
        if (text.StartsWith("imported ", StringComparison.Ordinal)) Interlocked.Increment(ref Imports);
        else if (text.StartsWith("start: ", StringComparison.Ordinal)) Interlocked.Increment(ref Starts);
        else if (text.StartsWith("endpoints on at ", StringComparison.Ordinal)) Interlocked.Increment(ref Configured);
        else if (text.StartsWith("gadget-run: usbip-gadget exited", StringComparison.Ordinal)) Interlocked.Increment(ref Exits);
        else if (text.StartsWith("box-gadget: ", StringComparison.Ordinal) && text.EndsWith("Starting it again.", StringComparison.Ordinal))
            Interlocked.Increment(ref Restarts);
        Console.WriteLine("BRIDGE " + line + " | at " + CoreCheck.Now());
    }
}
