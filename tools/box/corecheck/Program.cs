// The core check: PadForge's own services on Linux, made and wired by
// MainWindow's own lines (MainWindow.Services.cs in the model, from
// MainWindow.xaml.cs) and App.xaml.cs 522-528, with the box's dispatcher run on
// this thread as the model thread runs it. It starts the engine
// (InputService.Start), waits for SDL's pads to reach the Devices list, runs
// Add a Controller's create for the first pad (MainWindow.xaml.cs 6264-6281),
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
// while the check runs (tools/usb-gadget/xinput-watch.py).
//
// Every exception thrown, caught or not, is printed once for each type and
// first PadForge frame. Every native library PadForge's assemblies ask for
// that the box cannot load is printed once.
//
// Usage: CoreCheck SDL_LIBRARY [SECONDS] [--keep] [--gadget GADGET_RUN_SH]
// [--pad-path DEVICE_PATH]. The settings file is the one PadForge keeps
// beside the program (App.xaml.cs 531), so each run starts from no settings
// unless --keep is given. --pad-path picks the pad at that device path, where
// a real pad with the fixture's name and IDs is also plugged in.
//
// PadForge starts SDL's video part (InputManager.cs 1281), and the box has no
// display, so the check runs with SDL_VIDEO_DRIVER=dummy in its environment.
// .NET's Environment.SetEnvironmentVariable does not reach native code on
// Linux, so it goes on the command line.
using System.Buffers.Binary;
using System.Diagnostics;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Threading;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;

static class CoreCheck
{
    static readonly HashSet<string> s_seen = new();
    static readonly HashSet<string> s_missing = new();
    static string s_sdl;
    static string s_winshim;

    /// <summary>The Windows libraries whose calls from PadForge's code the
    /// stand-in library answers (winshim.c). Any other Windows library stays
    /// unresolved, so a call into it fails loudly.</summary>
    static readonly string[] s_standIns = { "user32.dll", "kernel32.dll", "winmm.dll",
        "setupapi.dll", "hid.dll", "cfgmgr32.dll", "winscard.dll" };
    /// <summary>The Windows libraries whose calls from HIDMaestro.Core the
    /// stand-in library answers, as BoxBridge maps them (Native.cs,
    /// WinShim).</summary>
    static readonly string[] s_hmStandIns = { "kernel32.dll", "advapi32.dll", "cfgmgr32.dll" };
    [ThreadStatic] static bool t_noting;
    /// <summary>HIDMaestro's ports-full refusals seen, thrown or
    /// caught.</summary>
    static int s_portsFull;
    /// <summary>The board's real port, when --gadget is given.</summary>
    static BridgeGadget s_bridge;

    static int Main(string[] args)
    {
        if (args.Length < 1)
        {
            Console.WriteLine("usage: CoreCheck SDL_LIBRARY [SECONDS] [--keep] [--gadget GADGET_RUN_SH] [--pad-path DEVICE_PATH]");
            return 2;
        }
        s_sdl = Path.GetFullPath(args[0]);
        s_winshim = Path.Combine(Path.GetDirectoryName(s_sdl), "libwinshim.so");
        if (!File.Exists(s_winshim)) s_winshim = null;
        int seconds = args.Length > 1 && int.TryParse(args[1], out int s) ? s : 10;
        bool keep = args.Contains("--keep");
        string gadgetScript = Option(args, "--gadget"), padPath = Option(args, "--pad-path");
        string settingsFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "PadForge.xml");
        if (!keep && File.Exists(settingsFile)) File.Delete(settingsFile);

        AppDomain.CurrentDomain.FirstChanceException += (_, e) =>
        {
            if (e.Exception is HIDMaestro.HMResourceInUseException) Interlocked.Increment(ref s_portsFull);
            Note(e.Exception);
        };
        // After an assembly's own resolver and .NET's search find nothing, so
        // PadForge keeps the one resolver .NET allows its assembly
        // (OpenVrConsumerService.cs 356-361).
        System.Runtime.Loader.AssemblyLoadContext.Default.ResolvingUnmanagedDll += (asker, library) => Resolve(library, asker);

        // PadForge's own diagnostic lines (SdlDiagLog.cs 89), which carry the
        // engine's failures (InputManager.RaiseError). A null line marks the
        // history's end (84-87).
        foreach (var (_, line) in SdlDiagLog.Attach((_, line) => { if (line != null) Console.WriteLine("DIAG " + line.TrimEnd()); }))
            Console.WriteLine("DIAG " + line.TrimEnd());

        // The resources PadForge's services read by name (BoxModel.csproj).
        var names = typeof(MainViewModel).Assembly.GetManifestResourceNames();
        Console.WriteLine("RESOURCES " + names.Length + " | search "
            + names.Count(r => r.StartsWith("PadForge.SearchSources.", StringComparison.Ordinal))
            + " | catalog " + names.Count(r => r.StartsWith("PadForge.CatalogSources.", StringComparison.Ordinal))
            + " | " + string.Join(", ", names.Where(r => !r.StartsWith("PadForge.SearchSources.", StringComparison.Ordinal)
                && !r.StartsWith("PadForge.CatalogSources.", StringComparison.Ordinal)).OrderBy(r => r, StringComparer.Ordinal)));

        var dispatcher = Dispatcher.ForThisThread();
        var wake = new AutoResetEvent(false);
        dispatcher.Wake = () => wake.Set();
        Dispatcher.UnhandledReport = e => Console.WriteLine("DISPATCHER " + e.GetType().FullName + ": " + e.Message);
        System.Windows.Application.MakeCurrent();
        PadForge.App.CaptureStartupUICulture();

        CheckGadget gadget = null;
        if (gadgetScript != null)
        {
            BoxModel.BoxGadget.ClearLeftovers();
            s_bridge = new BridgeGadget(Path.GetFullPath(gadgetScript));
            BoxModel.BoxPorts.Gadget = s_bridge;
        }
        else
        {
            gadget = new CheckGadget();
            BoxModel.BoxPorts.Gadget = gadget;
        }
        BoxModel.BoxPorts.SocketDirectory = AppContext.BaseDirectory;

        var host = new PadForge.MainWindowServices();
        if (!Step("MainWindow's services", host.Create)) return Finish(1);
        MainViewModel vm = host._viewModel;
        InputService input = host._inputService;
        if (!Step("SettingsService.Initialize", host.Initialize)) return Finish(1);
        Pump(dispatcher, wake, TimeSpan.FromSeconds(1));
        if (!Step("InputService.Start", host.Start)) return Finish(1);

        // The engine finds the pads on its own thread (Step 1), and the
        // Devices list takes them on the dispatcher.
        UserDevice pad = null;
        Pump(dispatcher, wake, TimeSpan.FromSeconds(seconds), () => (pad = FirstPadWithRow(vm, padPath)) != null);
        Console.WriteLine("DEVICES " + Count(SettingsManager.UserDevices) + " in PadForge's list, rows " + vm.Devices.Devices.Count + " at " + Now());
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                Console.WriteLine("DEVICE " + Describe(ud));
        if (pad == null)
        {
            Console.WriteLine("RESULT no pad reached the Devices list");
            return Finish(1, input);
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
            host.CreateController(VirtualControllerType.Xbox, guid);
            var assigned = new UserSetting[16];
            int m = SettingsManager.UserSettings.FindByInstanceGuid(guid, assigned);
            for (int i = 0; i < m; i++)
            {
                slot = assigned[i].MapTo;
                Console.WriteLine("ASSIGNED pad " + slot + " ButtonA="
                    + (assigned[i].GetPadSetting()?.ButtonA ?? "(no PadSetting)"));
            }
            if (slot >= 0) DumpSlot("AFTER-ASSIGN", vm, slot);
        })) return Finish(1, input);
        if (slot < 0)
        {
            Console.WriteLine("RESULT Add a Controller gave the pad no slot");
            return Finish(1, input);
        }
        for (int t = 0; t < 8; t++)
        {
            Pump(dispatcher, wake, TimeSpan.FromMilliseconds(250));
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
        string probe = Option(args, "--probe");
        int presented = s_bridge == null ? CheckStep5(host, vm, dispatcher, wake, gadget, slot, guid)
            : probe != null ? Probe(probe, host, vm, dispatcher, wake, s_bridge, slot)
            : CheckStep5Bridge(host, vm, dispatcher, wake, s_bridge, slot, guid);
        return Finish(verdict != 0 ? verdict : presented, input);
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
    static int CheckStep5(PadForge.MainWindowServices host, MainViewModel vm, Dispatcher dispatcher, AutoResetEvent wake,
        CheckGadget gadget, int slot, Guid guid)
    {
        Pump(dispatcher, wake, TimeSpan.FromSeconds(10), () => gadget.Descriptors >= 1);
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
            Pump(dispatcher, wake, TimeSpan.FromSeconds(20), () => gadget.Descriptors > descriptors);
            bool ok = gadget.Unplugs == unplugs + 1 && gadget.Plugs == plugs + 1 && gadget.Descriptors == descriptors + 1
                && gadget.LastProfile == id && gadget.Events.EndsWith("UP", StringComparison.Ordinal);
            if (ok && id == "xbox-360-wired")
            {
                Pump(dispatcher, wake, TimeSpan.FromSeconds(10), () => gadget.Inputs > inputs);
                ok = gadget.Inputs > inputs && gadget.InputOk;
            }
            Console.WriteLine("STEP5 change to " + id + " " + gadget.Summary() + (ok ? "" : " WRONG") + " at " + Now());
            if (!ok) return 5;
        }
        return CheckSecondSlot(host, dispatcher, wake, guid, () => gadget.Plugs, gadget.Summary);
    }

    /// <summary>PadForge's Step 5 on the board's real port. The bridge
    /// imports the slot's controller and the computer configures it. Each of
    /// two profile changes ends the old bridge, and the computer configures
    /// the new device. A bridge killed by hand is started again by the port,
    /// with no new plug, and the computer configures the device again. A
    /// second Xbox slot is refused by the full port. After the change to the
    /// Xbox 360 form the check waits 8 s, while XInput on the computer reads
    /// the fixture's A. Returns 0 when all of it holds, else 5.</summary>
    static int CheckStep5Bridge(PadForge.MainWindowServices host, MainViewModel vm, Dispatcher dispatcher, AutoResetEvent wake,
        BridgeGadget bridge, int slot, Guid guid)
    {
        Pump(dispatcher, wake, TimeSpan.FromSeconds(20), () => bridge.Configured >= 1);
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
            Pump(dispatcher, wake, TimeSpan.FromSeconds(25), () => bridge.Configured > configured);
            bool ok = bridge.Unplugs == unplugs + 1 && bridge.Plugs == plugs + 1 && bridge.Exits >= exits + 1
                && bridge.Configured == configured + 1 && bridge.LastProfile == id;
            Console.WriteLine("STEP5 change to " + id + " " + bridge.Summary() + (ok ? "" : " WRONG") + " at " + Now());
            if (!ok) return 5;
            if (id == "xbox-360-wired") Pump(dispatcher, wake, TimeSpan.FromSeconds(8));
        }
        int killedExits = bridge.Exits, restarts = bridge.Restarts, configuredBefore = bridge.Configured, plugsBefore = bridge.Plugs;
        Console.WriteLine("STEP5 killing the bridge at " + Now());
        RunSudo("pkill", "-KILL", "-x", "usbip-gadget");
        Pump(dispatcher, wake, TimeSpan.FromSeconds(20), () => bridge.Configured > configuredBefore);
        bool back = bridge.Exits > killedExits && bridge.Restarts == restarts + 1 && bridge.Configured == configuredBefore + 1
            && bridge.Plugs == plugsBefore;
        Console.WriteLine("STEP5 bridge killed " + bridge.Summary() + (back ? "" : " WRONG") + " at " + Now());
        if (!back) return 5;
        return CheckSecondSlot(host, dispatcher, wake, guid, () => bridge.Plugs, bridge.Summary);
    }

    /// <summary>Measurements on the board's real port, each in its own run
    /// of the program. "hold": the slot's first preset held 25 s while the
    /// computer lists the device's driver, the Xbox 360 form held 6 s while
    /// the fixture sweeps its stick (the bridge's rate lines give the
    /// computer's read rate), and the Series form held 5 s with no second
    /// slot, counting the times the computer sets the configuration.
    /// "rumble": the Xbox 360 form while the computer sets the motors
    /// (xinput-rumble.py), the slot's motor values in PadForge's engine
    /// (InputManager.VibrationStates and FinalVibrationStates, InputManager.cs
    /// 553 and 642) printed every 250 ms for 16 s, and the bridge killed by
    /// hand at 11 s. Returns 0 when each device was configured, else
    /// 5.</summary>
    static int Probe(string mode, PadForge.MainWindowServices host, MainViewModel vm, Dispatcher dispatcher, AutoResetEvent wake,
        BridgeGadget bridge, int slot)
    {
        // The first device (no id) may be configured before the probe starts.
        bool Configure(string id, int holdMs)
        {
            int configured = id == null ? 0 : bridge.Configured;
            if (id != null) vm.Pads[slot].ProfileId = id;
            Pump(dispatcher, wake, TimeSpan.FromSeconds(25), () => bridge.Configured > configured);
            bool ok = bridge.Configured > configured;
            int at = bridge.Configured;
            Console.WriteLine("PROBE " + (id ?? vm.Pads[slot].ProfileId) + (ok ? " configured" : " NOT CONFIGURED") + ", holding "
                + holdMs + " ms, " + bridge.Summary() + " at " + Now());
            if (!ok) return false;
            Pump(dispatcher, wake, TimeSpan.FromMilliseconds(holdMs));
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
        var engine = host._inputService.Engine;
        var clock = Stopwatch.StartNew();
        long next = 0;
        bool killed = false;
        while (clock.ElapsedMilliseconds < 16000)
        {
            Pump(dispatcher, wake, TimeSpan.FromMilliseconds(Math.Max(1, next - clock.ElapsedMilliseconds)));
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

    /// <summary>A second Xbox slot for the same pad is refused by
    /// HIDMaestro's ports-full exception, since the box has one port, and
    /// nothing more is plugged in. Returns 0 when it is, else 5.</summary>
    static int CheckSecondSlot(PadForge.MainWindowServices host, Dispatcher dispatcher, AutoResetEvent wake, Guid guid,
        Func<int> plugs, Func<string> summary)
    {
        int before = plugs(), refusals = Volatile.Read(ref s_portsFull);
        if (!Step("Add a second Xbox controller", () => host.CreateController(VirtualControllerType.Xbox, guid))) return 5;
        Pump(dispatcher, wake, TimeSpan.FromSeconds(8), () => Volatile.Read(ref s_portsFull) > refusals);
        Pump(dispatcher, wake, TimeSpan.FromSeconds(2));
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
    /// ids) once it is online in PadForge's list and the Devices page has a
    /// row for it, at <paramref name="path"/> when that is given.</summary>
    static UserDevice FirstPadWithRow(MainViewModel vm, string path)
    {
        var rows = vm.Devices.Devices.OfType<DeviceRowViewModel>().Select(r => r.InstanceGuid).ToHashSet();
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                if (ud.IsOnline && ud.VendorId == 0x045E && ud.ProdId == 0x0B12 && rows.Contains(ud.InstanceGuid)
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

    static void Pump(Dispatcher d, AutoResetEvent wake, TimeSpan span, Func<bool> until = null)
    {
        var clock = Stopwatch.StartNew();
        while (clock.Elapsed < span)
        {
            d.RunPending();
            var next = d.RunTimers();
            if (until != null && until()) return;
            int ms = (int)Math.Clamp((next ?? TimeSpan.FromMilliseconds(50)).TotalMilliseconds, 1, 50);
            wake.WaitOne(ms);
        }
    }

    static int Finish(int code, InputService input = null)
    {
        if (input != null) Step("InputService.Stop", input.Stop);
        if (s_bridge != null)
        {
            // The engine's stop disposes the controllers, and each port's
            // detach plugs its device out, which ends the bridge.
            var waited = Stopwatch.StartNew();
            while (s_bridge.Unplugs < s_bridge.Plugs && waited.ElapsedMilliseconds < 10000) Thread.Sleep(50);
            Console.WriteLine("BRIDGE after stop " + s_bridge.Summary() + (s_bridge.Unplugs < s_bridge.Plugs ? " STILL PLUGGED" : ""));
            BoxModel.BoxGadget.ClearLeftovers();
        }
        Console.WriteLine("MISSING LIBRARIES " + s_missing.Count);
        Console.WriteLine("EXCEPTION KINDS " + s_seen.Count);
        Console.WriteLine("EXIT " + code);
        Console.Out.Flush();
        return code;
    }

    /// <summary>SDL3 is the fork's library given on the command line, and
    /// the stand-in library beside it answers the calls of PadForge's
    /// assembly and the Engine into <see cref="s_standIns"/>. Any other
    /// library .NET could not find is printed once and left to throw
    /// DllNotFoundException.</summary>
    static IntPtr Resolve(string library, Assembly asker)
    {
        if (library == "SDL3") return NativeLibrary.Load(s_sdl);
        if (s_winshim != null && (asker == typeof(MainViewModel).Assembly || asker == typeof(SdlDiagLog).Assembly)
            && Array.Exists(s_standIns, n => n.Equals(library, StringComparison.OrdinalIgnoreCase)))
            return NativeLibrary.Load(s_winshim);
        if (s_winshim != null && asker == typeof(HIDMaestro.HMController).Assembly
            && Array.Exists(s_hmStandIns, n => n.Equals(library, StringComparison.OrdinalIgnoreCase)))
            return NativeLibrary.Load(s_winshim);
        lock (s_missing)
            if (s_missing.Add(library + " <- " + asker.GetName().Name))
                Console.WriteLine("NATIVE missing " + library + " asked by " + asker.GetName().Name);
        return IntPtr.Zero;
    }

    /// <summary>Prints an exception once for each type and first frame of
    /// PadForge's code on the stack.</summary>
    static void Note(Exception e)
    {
        if (t_noting) return;
        t_noting = true;
        try
        {
            string where = "?";
            foreach (var frame in new StackTrace(1, false).GetFrames())
            {
                var type = frame.GetMethod()?.DeclaringType;
                string ns = type?.Namespace ?? "";
                if (type == null || type == typeof(CoreCheck)) continue;
                if (ns.StartsWith("PadForge", StringComparison.Ordinal) || ns.StartsWith("BoxModel", StringComparison.Ordinal))
                {
                    where = type.FullName + "." + frame.GetMethod().Name;
                    break;
                }
            }
            string key = e.GetType().FullName + " @ " + where;
            bool fresh;
            lock (s_seen) fresh = s_seen.Add(key);
            if (fresh)
            {
                string message = e.Message.Length > 160 ? e.Message.Substring(0, 160) : e.Message;
                Console.WriteLine("EXC " + key + ": " + message.ReplaceLineEndings(" "));
            }
        }
        catch (Exception)
        {
        }
        finally
        {
            t_noting = false;
        }
    }
}

/// <summary>The check's stand-in for the gadget bridge
/// (tools/usb-gadget/usbip-gadget.c), on one port. On a plug it connects to
/// the device's socket, imports bus id 1-1 and reads the device descriptor,
/// as the bridge does before it takes the board's USB controller
/// (import_device and read_descriptors, usbip-gadget.c 456-497 and 555-569).
/// It reads an XUSB function's reports as the computer would once it has
/// configured the device (ReadInput), then holds the connection until the
/// box ends it.</summary>
sealed class CheckGadget : BoxModel.IBoxGadget
{
    readonly object _lock = new();
    readonly StringBuilder _events = new();
    public int Plugs, Unplugs, Imports, Descriptors, Inputs;
    public string LastProfile;
    /// <summary>The last input read's verdict: A seen down and up.</summary>
    public volatile bool InputOk;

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
            // OP_REQ_IMPORT for bus id 1-1 (usbip-gadget.c 474-481).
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
            if (kind == "XusbFunction") ReadInput(s, devid, ref seq, port);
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
    void ReadInput(Socket s, uint devid, ref uint seq, int port)
    {
        bool ok = false;
        string line;
        try
        {
            var head = Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, 0x09, 0x00 }, 9, 0).Data;
            int total = head.Length == 9 ? head[2] | head[3] << 8 : 0;
            var config = total >= 9
                ? Transfer(s, devid, ref seq, 0, true, new byte[] { 0x80, 0x06, 0x00, 0x02, 0x00, 0x00, (byte)total, (byte)(total >> 8) }, total, 0).Data
                : Array.Empty<byte>();
            int ep = -1, size = 0, interval = 0;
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
    }

    readonly record struct Ret(uint Command, int Status, byte[] Data);

    /// <summary>One CMD_SUBMIT laid out as submit lays it out
    /// (usbip-gadget.c 248-296), with no OUT data, and its RET_SUBMIT: the
    /// status at offset 20, the actual length at 24, then the IN
    /// data.</summary>
    static Ret Transfer(Socket s, uint devid, ref uint seq, int ep, bool deviceToHost, byte[] setup, int length, int interval)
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

    static void Send(Socket s, ReadOnlySpan<byte> b)
    {
        while (b.Length > 0) b = b[s.Send(b)..];
    }

    static void Read(Socket s, Span<byte> b)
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
/// script reports (gadget-run.sh), and each start again the port reports.
/// Every line is printed.</summary>
sealed class BridgeGadget : BoxModel.IBoxGadget
{
    readonly BoxModel.BoxGadget _inner;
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
    /// script's with "gadget-run:" and the port's with "box-gadget:", as the
    /// Supervisor reads them (Supervisor.cs 381-392).</summary>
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
