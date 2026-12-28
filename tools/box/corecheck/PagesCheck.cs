// CoreCheck --pages SDL_LIBRARY: what the box does as its pages come and go,
// with PadForge's services on their own thread as the box runs them and pages
// that only keep what they are sent. No controller, no computer and no browser.
//
// A dialog hangs on a slot, and while it is open the page reaches only it. So
// a slot that a profile switch takes away takes its dialogs with it, or every
// page would be refused for good. The last page to close ends what only a page
// can show and end. What a page says by itself every few seconds gets through
// while a dialog is open. And with no page shown nothing runs that only fills
// one: the passes and frames stop, and PadForge's own pass comes once a second,
// as while its window is minimized. A page behind another tab or on a phone in
// a pocket is sent nothing until it shows again. And where a key press points at
// a light, one on a keyboard at the box counts, as one at the page's computer
// does. What only a PC has stays off, whatever the settings file says that
// somebody brought from there. A macro saved with 7.0.0 moves the pointer and
// the sticks the way it did. The clock follows the browser that opened the page
// last. And the box's log leaves out what PadForge writes with each press, and
// has its lines again after a recording of a problem took them. Returns 0 when
// all of it holds, else 7.
#nullable disable
using System.Collections.Concurrent;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using BoxModel;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.Common.Input.Peripherals;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Resources.Strings;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;
using System.Windows.Threading;

static class PagesCheck
{
    static int s_failed;
    static CoreHost s_host;
    static readonly ConcurrentQueue<string> s_log = new();
    static BoxCore s_core;
    static PageRoot s_root;
    static MainViewModel Main => s_core.ViewModel;

    static void Is(string what, bool holds, string saw = null)
    {
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds || saw == null ? "" : ": " + saw));
        if (!holds) s_failed++;
    }

    const BindingFlags Inner = BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;

    static T Field<T>(object of, string name) => (T)of.GetType().GetField(name, Inner).GetValue(of);

    /// <summary>Runs a step on the model's thread and waits for it.</summary>
    static T On<T>(Func<T> step)
    {
        var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        s_host.Post(() =>
        {
            try { done.SetResult(step()); }
            catch (Exception e) { done.SetException(e is TargetInvocationException { InnerException: { } inner } ? inner : e); }
        });
        if (!done.Task.Wait(TimeSpan.FromSeconds(30))) throw new TimeoutException("the model's thread did not come back");
        return done.Task.Result;
    }

    static void On(Action step) => On(() => { step(); return true; });

    static bool Until(Func<bool> holds, double seconds)
    {
        for (long end = Environment.TickCount64 + (long)(seconds * 1000); ; Thread.Sleep(20))
        {
            if (On(holds)) return true;
            if (Environment.TickCount64 > end) return false;
        }
    }

    /// <summary>A page that is connected and keeps what it is sent.</summary>
    sealed class Page : IDisposable
    {
        readonly List<string> _got = new();
        internal readonly CoreSession Session;

        internal Page()
        {
            Session = s_host.Open(text => { lock (_got) _got.Add(text); return true; });
            On(() => { });
        }

        internal int Messages { get { lock (_got) return _got.Count; } }
        internal string Last { get { lock (_got) return _got.Count == 0 ? "" : _got[^1]; } }
        internal string[] After(int count) { lock (_got) return _got.Skip(count).ToArray(); }

        internal void Call(object on, string command, string arg = "null")
        {
            long id = On(() => Field<ObjectIds>(s_host, "_ids").Of(on));
            Session.Receive($"{{\"op\":\"invoke\",\"id\":{id},\"command\":\"{command}\",\"arg\":{arg}}}");
            On(() => { });
        }

        public void Dispose() { Session.Dispose(); On(() => { }); }
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --pages SDL_LIBRARY");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]), settings = CoreCheck.SettingsOfItsOwn();
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        // SDL wants a video driver, and reads the variable from the C library.
        setenv("SDL_VIDEO_DRIVER", "dummy", 0);
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, s_log.Enqueue);
        File.WriteAllText(settings, FromAPc);
        File.Delete(PadForge.Common.DiagnosticsLogControl.LogPath);
        s_host = new CoreHost(() => new CheckGadget(), Path.GetDirectoryName(settings), s_log.Enqueue);
        try
        {
            if (!s_host.Start(TimeSpan.FromMinutes(1)))
            {
                Is("PadForge's services start", false);
                return 7;
            }
            s_core = Field<BoxCore>(s_host, "_core");
            s_root = Field<PageRoot>(s_host, "_root");
            WhatOnlyAPcHas();
            StepsOfOldMacros();
            NoPageYet();
            SlotThatGoes();
            LastPage();
            KeysAtTheBox();
            BeatsUnderADialog();
            NoPageShown();
            HiddenPages();
            TheBrowsersZone();
            TheLog();
        }
        catch (Exception e) { Is("the run", false, e.ToString()); }
        finally { s_host.Stop(TimeSpan.FromSeconds(30)); }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 7;
    }

    [DllImport("libc")]
    static extern int setenv(string name, string value, int overwrite);

    static readonly OutputPath Keyboard = new(OutputFamily.HidppUnit, "check");

    /// <summary>Whether Map Key Lights lights a key of that keyboard.</summary>
    static bool Lit() => ((System.Collections.IDictionary)typeof(PeripheralOutputs).GetField("s_probes", Inner).GetValue(null)).Contains(Keyboard);

    /// <summary>Each dialog that hangs on a slot, with the slot's page opening
    /// it, and what its pad holds while it is open.</summary>
    static readonly (string Name, Action<PadViewModel> Open, Func<PadViewModel, object> Of)[] SlotDialogs =
    {
        ("the Shift Layer window", p => p.LayersPage.AddShiftLayer_Click(), p => p.ShiftDialog),
        ("the icon picker", p =>
        {
            p.LayersPage.AddShiftLayer_Click();
            using (Popups.Arm(p)) p.ShiftDialog.PickIcon();
        }, p => p.IconPicker),
        ("a layer's Delete confirm", p => Show(p, "ShowConfirmDialog", ConfirmDialog.Open("Delete", "Delete it?", "Delete"), (Action)(() => { })), p => p.ConfirmDialog),
        ("Release Test", p => Show(p, "ShowReleaseTest", new ReleaseTestDialog(new UserDevice(), p), (Action)(() => { })), p => p.ReleaseTestDialog),
        ("Record a Gesture", p => Show(p, "OnRecordTouchpadGestureRequested", null, new RecordTouchpadGestureArgs { DeviceGuid = Guid.NewGuid() }), p => p.TouchpadRecorder),
        ("Pick a Sound", p => Show(p, "ShowPickSound", new PickSoundDialog(Array.Empty<PickSoundDialog.Item>(), true, 0, 50), (Action)(() => { })), p => p.PickSoundDialog),
    };

    static void Show(PadViewModel pad, string how, params object[] args)
        => typeof(PadPage).GetMethod(how, Inner).Invoke(pad.ReleaseTestPage, args);

    static string Refusal() => On(() => s_root.Refuses(Main.Settings, "PollingRateHz"));

    /// <summary>Switches the profile as a controller's shortcut does: the
    /// engine leaves the profile's ID, and PadForge's own pass takes it.</summary>
    static void Switch(string id, int slots)
    {
        On(() => s_core.Input.Engine.PendingProfileSwitchId = id);
        Is($"    the switch leaves {slots} slot(s)", Until(() => s_root.Pads.Count == slots, 5), On(() => s_root.Pads.Count).ToString());
    }

    /// <summary>A profile switch by a controller's shortcut takes a slot away
    /// while a dialog hangs on it, or keeps the slot and moves it.</summary>
    static void SlotThatGoes()
    {
        Console.WriteLine("a profile without the slot");
        string one = On(() =>
        {
            s_core.CreateController(VirtualControllerType.Xbox, Guid.Empty);
            var profile = s_core.Input.SnapshotCurrentProfile();
            profile.Name = "One";
            SettingsManager.Profiles.Add(profile);
            s_core.CreateController(VirtualControllerType.PlayStation, Guid.Empty);
            return profile.Id;
        });
        using var page = new Page();
        Is("two slots to begin with", Until(() => s_root.Pads.Count == 2, 5), On(() => s_root.Pads.Count).ToString());
        foreach (var (name, open, of) in SlotDialogs)
        {
            var pad = On(() => s_root.Pads[1]);
            On(() => open(pad));
            Is($"  {name} is open, and the page reaches only it", On(() => of(pad)) != null && Refusal() != null);
            Switch(one, 1);
            string said = Refusal();
            Is($"  {name} is gone with its slot", On(() => of(pad)) == null && said == null, said ?? "still on the pad");
            // The run goes on without it, so the next one is not refused for it.
            On(() => { pad.IconPicker?.Dismiss(); pad.ShiftDialog?.Cancel(); pad.ConfirmDialog?.Cancel(); pad.ReleaseTestDialog?.Cancel(); pad.TouchpadRecorder?.Cancel(); pad.PickSoundDialog?.Cancel(); });
            Switch(null, 2);
        }
        var second = On(() => s_root.Pads[1]);
        On(() => second.IsMapAllActive = true);
        Switch(one, 1);
        Is("  Map All ends with its slot", !On(() => second.IsMapAllActive));
        On(() => second.IsMapAllActive = false);
        Switch(null, 2);

        var stays = On(() => s_root.Pads[0]);
        On(() => stays.LayersPage.AddShiftLayer_Click());
        Switch(one, 1);
        Is("  a slot that stays keeps its window", On(() => stays.ShiftDialog) != null);
        On(() => stays.ShiftDialog?.Cancel());
        Switch(null, 2);
    }

    /// <summary>The lights a picture shows, and the keys pressed in it.</summary>
    sealed class Picks : IKeyLightsSource
    {
        public readonly List<ushort> Pressed = new();
        public LightMap Map { get; } = new(new LightInfo[] { new(1, LightKind.Key, 0x04, LightKeySource.Learned) });
        public IReadOnlyCollection<int> Selection => Array.Empty<int>();
        public int? OwnColorOf(int index) => null;
        public int? BaseColorOf(int index) => null;
        public string BaseLayerName => "";
        public int OrderOf(int index) => 0;
        public string LegendOf(int index) => null;
        public bool PickByPressing => true;
        public void Toggle(int index) { }
        public void SetSelection(IEnumerable<int> indexes) { }
        public bool TogglePressed(ushort usage) { Pressed.Add(usage); return true; }
        public event Action LightsChanged { add { } remove { } }
        public event System.ComponentModel.PropertyChangedEventHandler PropertyChanged { add { } remove { } }
    }

    /// <summary>The lit keyboard is at the box. A key pressed there names the
    /// light Map Key Lights asks for, and picks in a picture while the page says
    /// that the picture has the focus.</summary>
    static void KeysAtTheBox()
    {
        Console.WriteLine("a key of a keyboard at the box");
        var down = new HashSet<int>();
        void Hold(params int[] keys)
        {
            lock (down)
            {
                down.Clear();
                down.UnionWith(keys);
            }
            Thread.Sleep(90);
        }
        var read = OwnKeys.Read;
        int focus = KeyLightsView.FocusMs;
        OwnKeys.Read = keys => { lock (down) foreach (int key in down) keys[key] = true; };
        const string Product = "check of the keys at the box";
        try
        {
            using (new Page())
            {
                Hold(0x41);
                On(() =>
                {
                    var lights = Enumerable.Range(1, 5).Select(n => new LightInfo(n, LightKind.Key, 0, LightKeySource.None)).ToArray();
                    PeripheralLightMaps.Publish(Keyboard, new LightMap(lights) { Product = Product });
                    typeof(DevicesPage).GetMethod("ShowMapKeyLightsDialog", Inner)
                        .Invoke(Field<DevicesPage>(s_root, "_devicesPage"), new object[] { new MapKeyLightsDialog(Keyboard, "Check") });
                    Main.Devices.MapKeyLightsDialog.PressStart();
                });
                int At() => On(() => Main.Devices.MapKeyLightsDialog.Model.Current);
                Thread.Sleep(90);
                Is("  one that was down before Start names nothing", At() == 0, At().ToString());
                Hold();
                Hold(0x42);
                Is("  one pressed names the lit light, and the next light comes", At() == 1, At().ToString());
                Thread.Sleep(90);
                Is("  held, it names no second one", At() == 1, At().ToString());
                Hold();
                int Names() => On(() => LearnedKeyMaps.For(Product)?.Count ?? 0);
                Hold(OwnKeys.VK_LCONTROL);
                Is("  a Ctrl waits while it is held", At() == 1, At().ToString());
                Hold();
                Is("  and names the lit light as it is let go", At() == 2, At().ToString());
                int names = Names();
                Hold(OwnKeys.VK_LCONTROL);
                Hold(OwnKeys.VK_LCONTROL, OwnKeys.VK_TAB);
                Is("  Ctrl+Tab stops", !On(() => Main.Devices.MapKeyLightsDialog.Model.IsListening) && !Lit());
                Hold();
                Hold(0x43);
                Is("  after Stop nothing is named", !On(() => Main.Devices.MapKeyLightsDialog.Model.IsListening) && At() == -1);
                Is("  the Ctrl of Ctrl+Tab named nothing either", names == 2 && Names() == names, names + " " + Names());
                Hold();

                // The same with the keys of the computer the page is open on:
                // Shift and D, then an Alt that another window hears let go,
                // then Ctrl+Tab.
                MapKeyLightsDialog Dialog() => Main.Devices.MapKeyLightsDialog;
                On(() => Dialog().PressStart());
                On(() => Dialog().KeyDown(0x2A, 0x10, false, false));
                Is("  a Shift on the page waits", Names() == 2);
                On(() => Dialog().KeyDown(0x20, 0x44, false, false));
                Is("  the next key names a light, and the Shift before it", Names() == 4, Names().ToString());
                On(() =>
                {
                    Dialog().KeyDown(0x38, 0x12, false, false);
                    Dialog().Left();
                    Dialog().KeyUp(0x38, 0x12);
                });
                Is("  an Alt that left the page names none", Names() == 4, Names().ToString());
                On(() =>
                {
                    Dialog().KeyDown(0x1D, 0x11, false, true);
                    Dialog().KeyDown(0x0F, 0x09, false, true);
                });
                Is("  Ctrl+Tab on the page stops and names none",
                    Names() == 4 && !On(() => Dialog().Model.IsListening), Names().ToString());
                On(() => Main.Devices.MapKeyLightsDialog?.PressClose());
            }

            var source = new Picks();
            var picture = On(() => new KeyLightsView(source));
            Hold();
            Hold(0x41);
            Is("  a picture without the focus takes none", source.Pressed.Count == 0);
            Hold();
            On(picture.Focused);
            Hold(0x41);
            Hold(0x41);
            Is("  one with the focus takes it once", source.Pressed.Count == 1 && source.Pressed[0] == 0x04, string.Join(" ", source.Pressed));
            On(picture.FocusLost);
            Hold();
            Hold(0x42);
            Is("  and none once the focus has left", source.Pressed.Count == 1, string.Join(" ", source.Pressed));
            KeyLightsView.FocusMs = 60;
            Hold();
            On(picture.Focused);
            Thread.Sleep(120);
            Hold(0x42);
            Is("  nor when its page is gone without a word", source.Pressed.Count == 1, string.Join(" ", source.Pressed));
            On(picture.Detach);
        }
        finally
        {
            OwnKeys.Read = read;
            KeyLightsView.FocusMs = focus;
            LearnedKeyMaps.Replace(Product, null);
        }
    }

    /// <summary>The last page closes over each thing that goes on by itself
    /// and that only a page can end.</summary>
    static void LastPage()
    {
        Console.WriteLine("the last page closes");
        var engine = s_core.Input.Engine;
        var pad = On(() => s_root.Pads[1]);
        var record = SlotDialogs.First(d => d.Name == "Record a Gesture").Open;
        Page first = new(), second = new();
        On(() =>
        {
            record(pad);
            pad.IsMapAllActive = true;
        });
        Is("  a gesture is recorded", engine.RecordingTargetDeviceGuid != Guid.Empty);
        second.Dispose();
        Is("  another page still shows it", engine.RecordingTargetDeviceGuid != Guid.Empty && pad.IsMapAllActive);
        first.Dispose();
        Is("  the recording ends", engine.RecordingTargetDeviceGuid == Guid.Empty && On(() => pad.TouchpadRecorder) == null);
        Is("  so does Map All", !On(() => pad.IsMapAllActive));
        On(() => { pad.TouchpadRecorder?.Cancel(); pad.IsMapAllActive = false; });

        using (new Page())
            On(() =>
            {
                var lights = new LightInfo[] { new(1, LightKind.Key, 0, LightKeySource.None), new(2, LightKind.Key, 0, LightKeySource.None) };
                PeripheralLightMaps.Publish(Keyboard, new LightMap(lights) { Product = "check" });
                typeof(DevicesPage).GetMethod("ShowMapKeyLightsDialog", Inner)
                    .Invoke(Field<DevicesPage>(s_root, "_devicesPage"), new object[] { new MapKeyLightsDialog(Keyboard, "Check") });
                Main.Devices.MapKeyLightsDialog.PressStart();
                Is("  a key of the keyboard is lit", Lit());
            });
        Is("  the key goes dark", !Lit() && On(() => Main.Devices.MapKeyLightsDialog) == null);
        On(() => Main.Devices.MapKeyLightsDialog?.PressClose());

        using (new Page())
        {
            On(() => Field<DevicesPage>(s_root, "_devicesPage").RegisterNfcTag());
            Is("  a tag is waited for", NfcTagRegistry.RegistrationCaptureActive);
        }
        Is("  a tag read then runs its macros again", !NfcTagRegistry.RegistrationCaptureActive && On(() => Main.Devices.RegisterNfcTagDialog) == null);
        On(() => Main.Devices.RegisterNfcTagDialog?.PressClose());
        TagSource();
        StrangePhrase();
        NoSoundOutput();

        using (new Page())
        {
            On(() => s_root.Bluetooth.PairOpen = true);
            Is("  the Pair dialog has a search of PadForge's to end", On(() => s_root.PairDevice) != null);
        }
        Is("  the Pair dialog closes, and its search with it", !On(() => s_root.Bluetooth.PairOpen) && On(() => s_root.PairDevice) == null);
        On(() => s_root.Bluetooth.PairOpen = false);
        Is("  nothing refuses the next page", Refusal() == null, Refusal());

        using (new Page())
            On(() => pad.LayersPage.AddShiftLayer_Click());
        Is("  a window with what was typed in it waits for the next page", On(() => pad.ShiftDialog) != null);
        On(() => pad.ShiftDialog?.Cancel());
    }

    /// <summary>The timers of the model's thread that run faster than ten
    /// times a second, by their milliseconds.</summary>
    static string Fast() => On(() =>
    {
        var timers = Field<List<DispatcherTimer>>(Dispatcher.CurrentDispatcher, "_timers");
        lock (timers)
            return string.Join(", ", timers.Select(t => t.Interval.TotalMilliseconds).Where(ms => ms < 100).Order());
    });

    /// <summary>Waits until no timer runs faster than ten times a second.</summary>
    static void ComesToRest(string what)
    {
        string fast = Fast();
        for (long end = Environment.TickCount64 + 5000; fast.Length > 0 && Environment.TickCount64 < end; fast = Fast()) Thread.Sleep(50);
        Is(what, fast.Length == 0 && s_core.Input.UiTimerParked, fast.Length > 0 ? "timers of " + fast + " ms run" : "PadForge's pass runs at its full rate");
    }

    /// <summary>A PC's settings file with everything on that the box has no
    /// use for.</summary>
    const string FromAPc = """
        <?xml version="1.0" encoding="utf-8"?>
        <PadForgeSettings>
          <AppSettings>
            <DiagnosticsLoggingEnabled>true</DiagnosticsLoggingEnabled>
            <EnableGameModServer>true</EnableGameModServer>
            <EnablePollingOnFocusLoss>false</EnablePollingOnFocusLoss>
            <HeadTrackingIndependentInputs>true</HeadTrackingIndependentInputs>
            <HeadTrackingFreeTrack>true</HeadTrackingFreeTrack>
            <HeadTrackingOpenXr>true</HeadTrackingOpenXr>
            <HeadTrackingUdpPort>900</HeadTrackingUdpPort>
            <DsuMotionServerPort>26761</DsuMotionServerPort>
          </AppSettings>
        </PadForgeSettings>
        """;

    /// <summary>The switches of such a file whose cards the page leaves out are
    /// off, so nothing runs that nobody could turn off (model/PcSwitches.cs, and
    /// SettingsService.cs without the diagnostics log). The rest of the file
    /// counts.</summary>
    static void WhatOnlyAPcHas()
    {
        Console.WriteLine("a PC's settings file");
        int port = On(() => Main.Dashboard.DsuMotionServerPort);
        Is("  its settings are read", port == 26761, port + "");
        Is("  no server for game mods", !On(() => Main.Dashboard.EnableGameModServer));
        Is("  the engine goes on with no window in front", On(() => Main.Settings.EnablePollingOnFocusLoss));
        Is("  also when a file that is read later turns that off", On(() =>
        {
            Main.Settings.EnablePollingOnFocusLoss = false;
            return Main.Settings.EnablePollingOnFocusLoss;
        }));
        Is("  no head tracking from a PC's programs",
            !On(() => Main.Dashboard.HeadTrackingFreeTrack || Main.Dashboard.HeadTrackingOpenXr));
        // The box's user may open no port below 1024.
        port = On(() => Main.Dashboard.HeadTrackingUdpPort);
        Is("  a port for head tracking that the box may open", port == 1024, port + "");
        string log = PadForge.Common.DiagnosticsLogControl.LogPath;
        Is("  no diagnostics log", !On(() => Main.Settings.DiagnosticsLoggingEnabled) && !File.Exists(log));
        // A log that ran would have its file there.
        PadForge.Common.DiagnosticsLogControl.Apply(true);
        bool seen = File.Exists(log);
        PadForge.Common.DiagnosticsLogControl.Apply(false);
        File.Delete(log);
        Is("  whose file this check would see", seen);
    }

    /// <summary>A macro step that reads or pushes a stick's Y counts up as up
    /// on every controller. Through 7.0.0 it counted the way of its own
    /// controller, down on an Extended and a Nintendo one, so a step saved there
    /// is turned as it is read (ActionData.StickYCountsDown).</summary>
    static void StepsOfOldMacros()
    {
        Console.WriteLine("macro steps on a stick's Y");
        string Read(bool? countsDown) => On(() => string.Join(", ", new[]
        {
            VirtualControllerType.Xbox, VirtualControllerType.PlayStation, VirtualControllerType.Extended, VirtualControllerType.Nintendo,
        }.Select(type =>
        {
            var steps = SettingsService.LoadMacroFromData(new MacroData
            {
                Actions = new[]
                {
                    new ActionData { Type = MacroActionType.MouseMove, AxisSource = MacroAxisSource.OutputController, AxisTarget = MacroAxisTarget.RightStickY, StickYCountsDown = countsDown },
                    new ActionData { Type = MacroActionType.AxisSet, AxisTarget = MacroAxisTarget.LeftStickY, AxisValue = 1000, StickYCountsDown = countsDown },
                },
            }, type, null).Actions;
            return (steps[0].InvertAxis ? "inverted " : "straight ") + steps[1].AxisValue;
        })));
        string old = Read(null), now = Read(false);
        Is("  one saved with 7.0.0 goes the way it went on each type of controller",
            old == "straight 1000, straight 1000, inverted -1000, inverted -1000", old);
        Is("  one saved since then stays as it is", now == "straight 1000, straight 1000, straight 1000, straight 1000", now);
    }

    /// <summary>The card's image has the time zone of whoever built it, so the
    /// clock takes that of the browser that opened the page last
    /// (BoxZone.cs), and the next start has it from the state file.</summary>
    static void TheBrowsersZone()
    {
        Console.WriteLine("the time zone of a browser");
        string state = Path.Combine(Directory.CreateTempSubdirectory("box-zone-").FullName, "box.json");
        PageServer Starts() => new(new PageServer.Options { StateFile = state }, s_host, _ => { });
        void Opens(PageServer server, string zone) => typeof(PageServer).GetMethod("TakeZone", Inner).Invoke(server, new object[] { zone });
        static string Hours() => TimeZoneInfo.Local.GetUtcOffset(new DateTime(2026, 1, 15)).TotalHours + " and "
            + TimeZoneInfo.Local.GetUtcOffset(new DateTime(2026, 7, 15)).TotalHours;
        var server = Starts();
        Opens(server, "Pacific/Auckland");
        Is("  the clock follows it, summer time too", Hours() == "13 and 12", Hours());
        foreach (string name in new[] { null, "", "Nowhere/Here", "../../etc/passwd", "/etc/localtime", "Pacific/Auckland\n" }) Opens(server, name);
        Is("  a name the system does not know changes nothing", Hours() == "13 and 12", Hours());
        Opens(server, "America/Argentina/Ushuaia");
        Is("  another browser's takes its place", Hours() == "-3 and -3", Hours());
        BoxZone.Take("Etc/UTC");
        bool other = Hours() == "0 and 0";
        Starts();
        Is("  and the next start has the last one", other && Hours() == "-3 and -3", Hours());
        BoxZone.Take("Etc/UTC");
        Directory.Delete(Path.GetDirectoryName(state), true);
    }

    /// <summary>The box's log is on its card. So it leaves out the lines that
    /// PadForge writes with each press and each second of a sound, and with
    /// what nobody else may read, and keeps those of a failure. A kind of line
    /// that never ends gets one place every ten minutes, and what every page
    /// meets as it opens is said once. A recording of a problem takes the lines
    /// for itself, and the log has them again within 5 seconds of its
    /// end.</summary>
    static void TheLog()
    {
        Console.WriteLine("the log");
        string[] out_ =
        {
            "BTNEDGE pos=3 gp=1", "RAWBTNEDGE index=3 down=1", "DS5EFFECT slot=0 enq=4 drop=0", "BTAUDIO guid=01234567 ticks=9",
            "PERSONA rx slot=0 cb=1", "PERSONA mic slot=0 SUBMITTED rms=0", "PERSONA haptics slot=0 ONSET hapPeak=9", "PERSONA bt-haptic sends=5 lastSent=1",
            "WIIPAIR check", "VOICE capture stats: check",
        };
        string[] kept = { "DS5EFFECT slot=0 worker DIED: check", "PERSONA check", "CHECK plain" };
        s_log.Clear();
        foreach (string line in out_.Concat(kept)) SdlDiagLog.WriteLine(line);
        var got = s_log.ToArray();
        string some = string.Join(", ", out_.Where(l => got.Any(g => g.Contains(l))));
        Is("  it leaves out the lines of every press and second", some == "", some);
        some = string.Join(", ", kept.Where(l => !got.Contains("DIAG " + l)));
        Is("  and keeps those of a failure", some == "", "without " + some);

        string address = string.Join('-', "0a 1b 2c 3d 4e 5f".Split(' '));
        (string Line, string Private)[] named =
        {
            ("SINK dual-link guid=01234567 dropping stale radio serial=* (both links)", address),
            ("SDL [7/3] Added HIDAPI device 'Check', bluetooth 1, version 0, serial *, interface -1", address),
            ("SDL [7/3] Removing HIDAPI device 'Check', bluetooth 0, version 0, serial *, interface 3", "CHECK0001"),
            ("MOVE(BT): calibration loaded (49 bytes, pad *).", address.Replace('-', ':')),
            ("Headset: recovered tracker address * from a PnP node record", address.Replace("-", "").ToUpperInvariant()),
        };
        string[] plain =
        {
            "SDL [7/3] Added HIDAPI device 'Check', bluetooth 0, version 0, serial NONE, interface 0", "HAPTICDIAG triton-arm slot=0 serial=1",
            "SDL [7/5] Couldn't read serial number: -1", "HIDWRITE check data=" + address + "-60",
        };
        s_log.Clear();
        foreach (string line in named.Select(n => n.Line.Replace("*", n.Private)).Concat(plain)) SdlDiagLog.WriteLine(line);
        got = s_log.ToArray();
        some = string.Join(" / ", named.Select(n => "DIAG " + n.Line.Replace("*", "(left out)")).Where(l => !got.Contains(l)));
        Is("  a controller's serial number and address stay out of every line", some == "", "without " + some);
        some = string.Join(" / ", plain.Where(l => !got.Contains("DIAG " + l)));
        Is("  and other lines stay as they are", some == "", "without " + some);

        s_log.Clear();
        for (int i = 1; i <= 205; i++) SdlDiagLog.WriteLine("CHECK often n=" + i);
        SdlDiagLog.WriteLine("CHECK seldom n=1");
        for (int i = 1; i <= 201; i++) SdlDiagLog.WriteLine("SDL [7/3] Check often " + i);
        SdlDiagLog.WriteLine("SDL [7/3] Check seldom");
        SdlDiagLog.WriteLine("SDL [7/3]");
        got = s_log.ToArray();
        int often = got.Count(l => l.StartsWith("DIAG CHECK often", StringComparison.Ordinal));
        Is("  a kind of line has 200 places", often == 200 && got.Contains("DIAG CHECK often n=200"), often + " lines");
        Is("  and leaves those of another alone", got.Contains("DIAG CHECK seldom n=1"));
        Is("  and SDL's lines are told apart behind their category", got.Contains("DIAG SDL [7/3] Check often 200")
            && !got.Contains("DIAG SDL [7/3] Check often 201") && got.Contains("DIAG SDL [7/3] Check seldom") && got.Contains("DIAG SDL [7/3]"));
        long later = Environment.TickCount64 + BoxCore.PlaceBackMs;
        string next = BoxCore.Place("CHECK often n=206", later), then = BoxCore.Place("CHECK often n=207", later);
        Is("  ten minutes give it one back, which tells how many went without", next == "CHECK often n=206 [5 more like it before]" && then == null,
            next + " / " + then);

        using (new Page()) { }
        s_log.Clear();
        using (new Page()) { }
        got = s_log.ToArray();
        some = got.FirstOrDefault(l => l.Contains(" written as ")) ?? "";
        Is("  a page that opens says nothing that the one before it said", got.Any(l => l.Contains(" opened. ")) && some == "", some);

        Action<long, string> recorder = (_, _) => { };
        SdlDiagLog.Attach(recorder);
        SdlDiagLog.WriteLine("CHECK during");
        SdlDiagLog.Detach(recorder);
        const string Again = "DIAG a recording of a problem had these lines until now";
        bool back = Until(() => s_log.Contains(Again), 8);
        SdlDiagLog.WriteLine("CHECK after");
        got = s_log.ToArray();
        Is("  a recording has the lines to itself", !got.Contains("DIAG CHECK during"));
        Is("  and the log has them again after it", back && got.Contains("DIAG CHECK after"), back ? "it says so and has none" : "not in 8 seconds");
    }

    static void NoPageYet()
    {
        Console.WriteLine("before the first page");
        ComesToRest("  the box is at rest");
    }

    /// <summary>With the last page gone, nothing draws, and the next page has
    /// everything as it is.</summary>
    static void NoPageShown()
    {
        Console.WriteLine("no page shown");
        var keys = On(() =>
        {
            s_core.CreateController(VirtualControllerType.KeyboardMouse, Guid.Empty);
            return Main.Pads.First(p => p.OutputType == VirtualControllerType.KeyboardMouse && SettingsManager.SlotCreated[p.PadIndex]);
        });
        string tag = "\"Pad" + (keys.PadIndex + 1) + "\"";
        using (var page = new Page())
        {
            page.Call(s_root, "NavigateToTag", tag);
            Is("  a page shows the keyboard's picture at 16 ms", Fast().StartsWith("16", StringComparison.Ordinal), Fast());
            Is("  and PadForge's pass runs at its full rate", !s_core.Input.UiTimerParked);
        }
        ComesToRest("  it closes, and the box is at rest");

        On(() => Main.Dashboard.PollingFrequency = -5);
        using (var page = new Page())
        {
            Is("  the next page has what changed since", page.After(0)[0].Contains("\"PollingFrequency\":", StringComparison.Ordinal)
                && !page.After(0)[0].Contains("\"PollingFrequency\":-5", StringComparison.Ordinal));
            Is("  the picture goes on", Fast().StartsWith("16", StringComparison.Ordinal), Fast());
            int had = page.Messages;
            On(() => Main.StatusText = "a word of the box");
            Is("  and it hears of a change", Until(() => page.After(had).Any(m => m.Contains("a word of the box", StringComparison.Ordinal)), 0.5));
            On(() => new PadForge.MainWindowProfiles(s_core).ShowGetProfiles(GetProfilesTab.Starters));
        }
        ComesToRest("  Get Profiles is left open, and the box is at rest");
        using (new Page())
            On(() => Main.Settings.GetProfilesDialog.PressCancel());

        On(() => s_core.CreateController(VirtualControllerType.Xbox, Guid.Empty));
        ComesToRest("  a slot comes with no page, and the box is at rest");
    }

    /// <summary>A page that is not shown is sent nothing, and gets everything
    /// at once when it shows again. What it began goes on.</summary>
    static void HiddenPages()
    {
        Console.WriteLine("pages that are not shown");
        void Hide(Page page, bool hidden) => page.Call(s_root, "PageHidden", hidden ? "true" : "false");
        using Page shown = new(), hidden = new();
        string tag = On(() => Main.SelectedNavTag);
        Hide(hidden, true);
        int had = hidden.Messages, seen = shown.Messages;
        for (int i = 0; i <= 10; i++)
        {
            On(() => Main.StatusText = "word " + i);
            Thread.Sleep(CoreHost.PassMs + 10);
        }
        shown.Call(s_root, "NavigateToTag", "\"" + tag + "\"");
        Is("  a shown page hears of each change", shown.After(seen).Count(m => m.Contains("\"word ", StringComparison.Ordinal)) == 11);
        Is("  a hidden one of none, not even when another page acts", hidden.Messages == had, string.Join(" ", hidden.After(had)));
        Hide(hidden, false);
        var late = hidden.After(had).Where(m => m.Contains("\"word ", StringComparison.Ordinal)).ToArray();
        Is("  shown again, it hears the last word once", late.Length == 1 && late[0].Contains("\"word 10\"", StringComparison.Ordinal), string.Join(" ", late));
        Is("  and the box stays on its page", On(() => Main.SelectedNavTag) == tag);

        var pad = On(() => s_root.Pads[0]);
        On(() => SlotDialogs.First(d => d.Name == "Release Test").Open(pad));
        Hide(shown, true);
        Hide(hidden, true);
        ComesToRest("  only hidden pages are left, and the box is at rest");
        Is("  Release Test waits for them", On(() => pad.ReleaseTestDialog) != null);
        Hide(shown, false);
        Is("  one shows again, and hears what changes", !s_core.Input.UiTimerParked && Fast().Length > 0);
        On(() => pad.ReleaseTestDialog?.Cancel());
        Hide(shown, true);
        shown.Dispose();
        ComesToRest("  a page closes beside a hidden one, and the box is at rest");
    }

    /// <summary>What a page says by itself reaches the box under any dialog,
    /// and what a person does there does not.</summary>
    static void BeatsUnderADialog()
    {
        Console.WriteLine("a dialog over a page that beats");
        object gun = RuntimeHelpers.GetUninitializedObject(typeof(GunCalibrationSurface)), arrange = RuntimeHelpers.GetUninitializedObject(typeof(TouchControllerArrangeWindow));
        On(() => Main.Settings.ShowConfirmDialog(ConfirmDialog.Open("Delete", "Delete it?", "Delete"), () => { }));
        string Refused(object target, string name) => On(() => s_root.Refuses(target, name));
        Is("  the gun's calibration is still shown", Refused(gun, "Shown") == null, Refused(gun, "Shown"));
        Is("  so is Arrange", Refused(arrange, "Shown") == null, Refused(arrange, "Shown"));
        Is("  so is the page of an overlay", Refused(s_root, "OverlayPageOpen") == null, Refused(s_root, "OverlayPageOpen"));
        Is("  a click elsewhere is refused", Refused(s_root, "NavigateToTag") != null && Refused(gun, "Escape") != null && Refused(Main.Settings, "Shown") != null);
        On(() => Main.Settings.ConfirmDialog.Cancel());
    }

    /// <summary>The Bass Shakers line where nothing plays: a picked output is
    /// gone, or the box has no output for System Default to be.</summary>
    static void NoSoundOutput()
    {
        var pad = On(() => s_root.Pads[1]);
        var page = On(() => Field<PadPage>(pad, "_deviceFactsPage"));
        var said = (string[])typeof(RumbleAudioService).GetField("_slotStatus", Inner).GetValue(null);
        var set = SettingsManager.SlotMappingSets[pad.PadIndex];
        var before = set.RumbleAudio;
        string Line(string endpoint) => On(() =>
        {
            set.RumbleAudio = new RumbleAudioConfig { EndpointId = endpoint };
            said[pad.PadIndex] = "!missing";
            typeof(PadPage).GetMethod("UpdateBassShakerMeters", Inner).Invoke(page, null);
            return pad.BassShakerStatusText;
        });
        string none = Line(""), gone = Line("an adapter");
        Is("  no sound output: the Bass Shakers line says what to connect", none == Strings.Get("Box_NoSoundOutput") && none.StartsWith("This device has no sound output"), none);
        Is("  a picked output that is gone is called gone", gone == Strings.Instance.Pad_RumbleAudio_Status_Missing, gone);
        On(() => { set.RumbleAudio = before; said[pad.PadIndex] = null; });
    }

    /// <summary>The NFC Tags window names what can read a tag: a reader while
    /// one is plugged in, and a Switch controller while none is. The smart
    /// card service answers in both cases.</summary>
    static void TagSource()
    {
        var active = typeof(NfcReaderService).GetProperty("Active");
        var before = active.GetValue(null);
        var service = (NfcReaderService)Activator.CreateInstance(typeof(NfcReaderService), nonPublic: true);
        string Line(params string[] readers)
        {
            typeof(NfcReaderService).GetField("_readers", Inner).SetValue(service, new List<string>(readers));
            using var page = new Page();
            return On(() =>
            {
                Field<DevicesPage>(s_root, "_devicesPage").RegisterNfcTag();
                var text = Main.Devices.RegisterNfcTagDialog.StatusTextText;
                Main.Devices.RegisterNfcTagDialog.PressClose();
                return text;
            });
        }
        active.SetValue(null, service);
        try
        {
            var none = Line();
            Is("  without a reader the window names a Switch controller", none == Strings.Instance.Nfc_WaitingController, none);
            var one = Line("A reader");
            Is("  with one it names the reader", one == Strings.Instance.Nfc_TapPrompt, one);
        }
        finally { active.SetValue(null, before); }
    }

    /// <summary>A phrase registered in the Voice Macros window while the speech
    /// model still loads, with a word that the model turns out not to know: the
    /// window takes the phrase out again and names the word, and the page hears
    /// both without a call of its own.</summary>
    static void StrangePhrase()
    {
        const string Word = "brigde";
        string Line() => Main.Devices.RegisterVoicePhraseDialog.HeardTextText;
        int Phrases() => Main.Devices.RegisterVoicePhraseDialog.PhraseListItems.Cast<object>().Count();
        var told = new List<string>();
        using var page = new Page();
        int before = 0;
        On(() =>
        {
            Field<DevicesPage>(s_root, "_devicesPage").ManageVoicePhrases();
            var window = Main.Devices.RegisterVoicePhraseDialog;
            before = Phrases();
            window.LoadModel = () => { };
            window.UnknownWord = _ => null;
            window.PhraseBoxText = "open the " + Word;
            window.PressRegister();
            window.UnknownWord = phrase => phrase.Contains(Word) ? Word : null;
            window.PropertyChanged += (_, e) => told.Add(e.PropertyName);
        });
        Is("  a phrase is taken while the speech model loads", On(Phrases) == before + 1, On(Line));
        typeof(VoskModelStore).GetMethod("RaiseChanged", Inner).Invoke(null, null);
        bool gone = Until(() => Phrases() == before, 5);
        Is("  once the model is there, a phrase it can never hear leaves the list", gone);
        string line = string.Format(Strings.Instance.Import_Tr_UnknownInput, Word);
        Is("  and the page hears which word it was", On(() => Line() == line && told.Contains("HeardTextText") && told.Contains("PhraseListItems")),
            On(() => Line() + " | told: " + string.Join(", ", told)));
        On(() => Main.Devices.RegisterVoicePhraseDialog.PressClose());
    }
}
