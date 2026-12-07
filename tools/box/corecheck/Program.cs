// The core check: PadForge's own services on Linux, made and wired by
// MainWindow's own lines (MainWindow.Services.cs in the model, from
// MainWindow.xaml.cs) and App.xaml.cs 522-528, with the box's dispatcher run on
// this thread as the model thread runs it. It starts the engine
// (InputService.Start), waits for SDL's pads to reach the Devices list, runs
// Add a Controller's create for the first pad (MainWindow.xaml.cs 6264-6281),
// and prints the pad's row, the slot, and every mapping the slot's PadSetting
// holds. It passes when the slot's PadSetting, its mapping set and the pad
// page's grid all read Share as the same input two seconds later.
//
// Every exception thrown, caught or not, is printed once for each type and
// first PadForge frame. Every native library PadForge's assemblies ask for
// that the box cannot load is printed once.
//
// Usage: CoreCheck SDL_LIBRARY [SECONDS]. The settings file is the one
// PadForge keeps beside the program (App.xaml.cs 531), so each run starts
// from no settings unless --keep is given.
//
// PadForge starts SDL's video part (InputManager.cs 1281), and the box has no
// display, so the check runs with SDL_VIDEO_DRIVER=dummy in its environment.
// .NET's Environment.SetEnvironmentVariable does not reach native code on
// Linux, so it goes on the command line.
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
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
    [ThreadStatic] static bool t_noting;

    static int Main(string[] args)
    {
        if (args.Length < 1)
        {
            Console.WriteLine("usage: CoreCheck SDL_LIBRARY [SECONDS] [--keep]");
            return 2;
        }
        s_sdl = Path.GetFullPath(args[0]);
        s_winshim = Path.Combine(Path.GetDirectoryName(s_sdl), "libwinshim.so");
        if (!File.Exists(s_winshim)) s_winshim = null;
        int seconds = args.Length > 1 && int.TryParse(args[1], out int s) ? s : 10;
        bool keep = args.Contains("--keep");
        string settingsFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "PadForge.xml");
        if (!keep && File.Exists(settingsFile)) File.Delete(settingsFile);

        AppDomain.CurrentDomain.FirstChanceException += (_, e) => Note(e.Exception);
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
        Pump(dispatcher, wake, TimeSpan.FromSeconds(seconds), () => (pad = FirstPadWithRow(vm)) != null);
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
        return Finish(verdict, input);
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
    /// row for it.</summary>
    static UserDevice FirstPadWithRow(MainViewModel vm)
    {
        var rows = vm.Devices.Devices.OfType<DeviceRowViewModel>().Select(r => r.InstanceGuid).ToHashSet();
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                if (ud.IsOnline && ud.VendorId == 0x045E && ud.ProdId == 0x0B12 && rows.Contains(ud.InstanceGuid))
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
    static string Now() => (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0)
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
