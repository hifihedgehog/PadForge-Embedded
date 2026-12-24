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
// a pocket is sent nothing until it shows again. Returns 0 when all of it holds, else 7.
#nullable disable
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using BoxModel;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.Common.Input.Peripherals;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;
using System.Windows.Threading;

static class PagesCheck
{
    static int s_failed;
    static CoreHost s_host;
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
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, _ => { });
        s_host = new CoreHost(() => new CheckGadget(), Path.GetDirectoryName(settings), _ => { });
        try
        {
            if (!s_host.Start(TimeSpan.FromMinutes(1)))
            {
                Is("PadForge's services start", false);
                return 7;
            }
            s_core = Field<BoxCore>(s_host, "_core");
            s_root = Field<PageRoot>(s_host, "_root");
            NoPageYet();
            SlotThatGoes();
            LastPage();
            BeatsUnderADialog();
            NoPageShown();
            HiddenPages();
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
}
