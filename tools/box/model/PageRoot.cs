// The page's root: the parts of PadForge's window the page shows, under the
// names the page reads. Each part is PadForge's own view model, the one
// MainWindow binds:
// - Main: the MainViewModel, cut to the members the sidebar, the status line
//   and the engine's block read.
// - Devices: MainViewModel.Devices, the Devices page (DevicesPage's
//   DataContext).
// - Live: Home's parts. Engine is MainViewModel.Dashboard, Slots its
//   SlotSummaries and Devices the Devices page's rows.
// - Pads: the PadViewModel of each slot the sidebar lists, in the sidebar's
//   order. PadForge's sidebar lists the created slots
//   (MainViewModel.RefreshNavControllerItems, MainViewModel.cs 290-404), and
//   the pad page binds the selected one (MainWindow.xaml.cs 7063-7078). The
//   other slots have no page to show, so they stay off the graph.
// - MacroTypeCatalog: the static catalog the macro editor's type picker
//   lists (MacroTypeCatalog.cs 56).
// - TriggerEffectCatalog: the static catalog the Adaptive Trigger Effect
//   step's effect picker lists (TriggerEffectCatalog.cs 113, PadPage.xaml
//   15688).
// - GameColorHold: the times the Lighting card's Keep the Game's Color lists
//   (DeviceSlotConfig.cs 2487).
// - TelemetryChoices: the choices of the custom telemetry formats dialog's
//   pickers (PageRoot.TelemetryFormats.cs).
// - Colorways2D: the 2D view's colorway sets (Controller2DColorways.cs),
//   which the controller page's 2D view picks from (PageRoot.Colorways.cs).
// - Shells: the controller shells the 3D view paints, and ShellBuilder: the
//   shell builder a picker has open (PageRoot.Shells.cs).
// - Look: the theme and the colors in force, which the page draws in
//   (PageLook.cs).
// - OverlayStage: the box's own display with the Screen Overlays on it, for
//   the page that places them (PageRoot.Overlays.cs).
// The page reaches the code-behind steps of PadForge's window and pages
// through calls (Configure), each the handler's own statements. The sidebar's
// and Add a Controller's calls are in PageRoot.Shell.cs, and the root raises
// PropertyChanged for the members those calls set.
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Engine;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler PropertyChanged;

    void Raise(string member) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));

    /// <summary>The sidebar's and Add a Controller's calls (PageRoot.Shell.cs).</summary>
    partial void ConfigureShell(GraphWriter gw);

    /// <summary>Home's card moves and the About page's version (PageRoot.Home.cs).</summary>
    partial void ConfigureHome(GraphWriter gw);

    /// <summary>The macro editor's calls (PageRoot.Macros.cs).</summary>
    partial void ConfigureMacros(GraphWriter gw);

    /// <summary>The layer bar's calls (PageRoot.Layers.cs).</summary>
    partial void ConfigureLayers(GraphWriter gw);

    /// <summary>The Extended card's calls (PageRoot.ExtendedCard.cs).</summary>
    partial void ConfigureExtendedCard(GraphWriter gw);
    partial void ConfigureMidiCard(GraphWriter gw);

    /// <summary>The Audio card's fold list's calls
    /// (PageRoot.AudioFolds.cs).</summary>
    partial void ConfigureAudioFolds(GraphWriter gw);

    /// <summary>The Sound Packages and Icon Packages cards' calls
    /// (PageRoot.Packages.cs).</summary>
    partial void ConfigurePackages(GraphWriter gw);

    /// <summary>The package registries' lists follow their changes
    /// (PageRoot.Packages.cs).</summary>
    partial void WirePackages();

    /// <summary>The page hears of a recording that takes a linked PC's mouse
    /// or keys (PageRoot.Recording.cs).</summary>
    partial void WireRecording();

    /// <summary>The Play Sound step's and the Pick a Sound window's calls,
    /// and whether Browse... opens the window (PageRoot.PickSound.cs).</summary>
    partial void ConfigurePickSound(GraphWriter gw);

    /// <summary>The macro editor's picture steps' calls
    /// (PageRoot.PictureSteps.cs).</summary>
    partial void ConfigurePictureSteps(GraphWriter gw);

    /// <summary>The Source picker's Preview of a mouse family
    /// (PageRoot.MousePreview.cs).</summary>
    partial void ConfigureMousePreview(GraphWriter gw);
    partial void WirePickSound();

    /// <summary>The Centering card's Release Test and its window
    /// (PageRoot.ReleaseTest.cs).</summary>
    partial void ConfigureReleaseTest(GraphWriter gw);

    /// <summary>The Profiles page's dialog calls, and PadForge's handlers for
    /// its card commands (PageRoot.Profiles.cs).</summary>
    partial void ConfigureProfiles(GraphWriter gw);

    /// <summary>A pick that ends a recording (PageRoot.Pads.cs).</summary>
    partial void ConfigurePicks(GraphWriter gw);

    /// <summary>Each pad's Copy and Paste and the Macros tab's, and
    /// PadForge's handlers for them (PageRoot.Clipboard.cs).</summary>
    partial void ConfigurePads(GraphWriter gw);

    /// <summary>A menu cell's and the Shift Layer window's icon picker
    /// (PageRoot.Icons.cs).</summary>
    partial void ConfigureIcons(GraphWriter gw);

    /// <summary>The Settings page's buttons (PageRoot.Settings.cs).</summary>
    partial void ConfigureSettings(GraphWriter gw);

    /// <summary>The Devices page's SDL Mapping card and its dialog
    /// (PageRoot.SdlMapping.cs).</summary>
    partial void ConfigureSdlMapping(GraphWriter gw);

    /// <summary>The Devices page's Settings card (PageRoot.DevicesSettings.cs).</summary>
    partial void ConfigureDevicesSettings(GraphWriter gw);

    /// <summary>The Devices page's Details card (PageRoot.DevicesDetails.cs).</summary>
    partial void ConfigureDevicesDetails(GraphWriter gw);

    /// <summary>The Extras page's Manage Chat Commands and the dialog it
    /// opens (PageRoot.ChatCommands.cs).</summary>
    partial void ConfigureChatCommands(GraphWriter gw);

    /// <summary>Game Telemetry's custom formats button and the dialog it
    /// opens (PageRoot.TelemetryFormats.cs).</summary>
    partial void ConfigureTelemetryFormats(GraphWriter gw);

    /// <summary>The keyboard screen dialog a Screen Overlay's Choose opens
    /// (PageRoot.KeyboardScreens.cs).</summary>
    partial void ConfigureKeyboardScreens(GraphWriter gw);
    /// <summary>The Novint Falcon card's library choice and a Falcon row's
    /// Calibrate Reach (PageRoot.Falcon.cs).</summary>
    partial void ConfigureFalcon(GraphWriter gw);
    /// <summary>A Flydigi Apex pad's Controller Screen and the dialog it
    /// opens (PageRoot.FlydigiScreen.cs).</summary>
    partial void ConfigureFlydigiScreen(GraphWriter gw);
    /// <summary>The Devices page's iCade and Namco USIO buttons
    /// (PageRoot.ReadAs.cs).</summary>
    partial void ConfigureReadAs(GraphWriter gw);
    /// <summary>The Devices page's Register / Manage NFC Tags and the dialog
    /// it opens (PageRoot.NfcTags.cs).</summary>
    partial void ConfigureNfcTags(GraphWriter gw);
    /// <summary>The Devices page's Manage Voice Macros and the dialog it
    /// opens (PageRoot.VoiceMacros.cs).</summary>
    partial void ConfigureVoiceMacros(GraphWriter gw);
    /// <summary>A Bliss-Box port's tools on the Devices page and the two
    /// dialogs they open (PageRoot.BlissBox.cs).</summary>
    partial void ConfigureBlissBox(GraphWriter gw);
    /// <summary>The Profiles page's Get Profiles and the dialog it opens
    /// (PageRoot.GetProfiles.cs).</summary>
    partial void ConfigureGetProfiles(GraphWriter gw);
    /// <summary>The controller views' colorway pickers
    /// (PageRoot.Colorways.cs).</summary>
    partial void ConfigureColorways(GraphWriter gw);
    /// <summary>The controller shells: the user's files and the builder
    /// (PageRoot.Shells.cs).</summary>
    partial void ConfigureShells(GraphWriter gw);
    partial void StartShells();
    /// <summary>Remote Link's first-contact pairing dialog
    /// (PageRoot.RemoteLinkPair.cs).</summary>
    partial void ConfigureRemoteLinkPair(GraphWriter gw);
    /// <summary>The box's Bluetooth (PageRoot.Bluetooth.cs).</summary>
    partial void ConfigureBluetooth(GraphWriter gw);
    /// <summary>Remote Link's password dialog
    /// (PageRoot.RemoteLinkPassword.cs).</summary>
    partial void ConfigureRemoteLinkPassword(GraphWriter gw);
    /// <summary>Remote Link's Assign Shared Devices windows
    /// (PageRoot.RemoteAssignments.cs).</summary>
    partial void ConfigureRemoteAssignments(GraphWriter gw);
    /// <summary>A pad's Record a Gesture dialog
    /// (PageRoot.TouchpadRecorder.cs).</summary>
    partial void ConfigureTouchpadRecorder(GraphWriter gw);
    /// <summary>The key pictures of the key colors steps
    /// (PageRoot.KeyLights.cs).</summary>
    partial void ConfigureKeyLights(GraphWriter gw);
    /// <summary>The Devices page's Map Key Lights and the dialog it opens
    /// (PageRoot.MapKeyLights.cs).</summary>
    partial void ConfigureMapKeyLights(GraphWriter gw);
    /// <summary>About's Documentation and GitHub
    /// (PageRoot.About.cs).</summary>
    partial void ConfigureAbout(GraphWriter gw);
    /// <summary>PadForge's Pair dialog, whose families the box's Pair dialog
    /// shows after its own (PageRoot.PairDevice.cs).</summary>
    partial void ConfigurePairDevice(GraphWriter gw);
    /// <summary>The Extras page's Plugins: Replay's Open a Recording and By
    /// Hand's pads (PageRoot.Plugins.cs).</summary>
    partial void ConfigurePlugins(GraphWriter gw);
    /// <summary>A light gun's Calibrate on the Devices page and the screen
    /// it opens (PageRoot.GunCalibration.cs).</summary>
    partial void ConfigureGunCalibration(GraphWriter gw);

    /// <summary>Automation's page, its question card and dialogs, and the
    /// title bar's mark (PageRoot.Automation.cs).</summary>
    partial void ConfigureAutomation(GraphWriter gw);
    /// <summary>Extras' Remote Play: the paired PCs that can be watched, and the
    /// box's display (PageRoot.RemotePlay.cs).</summary>
    partial void ConfigureRemotePlay(GraphWriter gw);

    /// <summary>The Extras page's Crosshair and Screen Overlay
    /// (PageRoot.Overlays.cs).</summary>
    partial void ConfigureOverlays(GraphWriter gw);
    partial void StartOverlays();

    /// <summary>The Touch Controller's Arrange, which the page draws
    /// (PageRoot.TouchController.cs).</summary>
    partial void ConfigureTouchController(GraphWriter gw);

    /// <summary>Search in the title bar: its words, its results and the
    /// index they come from (PageRoot.Search.cs).</summary>
    partial void ConfigureSearch(GraphWriter gw);

    /// <summary>What a pad needs once the sidebar lists it: the device facts
    /// its page reads (SelectedDeviceCaps).</summary>
    partial void Wire(PadViewModel pad);

    readonly BoxCore _core;
    readonly MainViewModel _main;

    public PageRoot(BoxCore core)
    {
        _core = core;
        _main = core.ViewModel;
        Live = new LiveRoot(_main);
        // The Devices page's three lists, made as DevicesPage makes them when
        // the view model becomes its DataContext (DevicesPage.xaml.cs 389-397 at 87cb34a07).
        // This is the model thread, which owns the views as WPF's UI thread
        // owns them (DevicesViewModel.List.cs 101-103).
        _main.Devices.EnsureListViews();
        // The Web Controller's QR codes go to the page as PNGs beside
        // PadForge's bitmaps (WebControllerQr.cs).
        _main.Dashboard.FollowQrPng();
        // MainWindow rebuilds its sidebar on this event, raised once after
        // the items change (MainViewModel.cs 278-284).
        _main.NavControllerItemsRefreshed += (_, _) => SyncPads();
        SyncPads();
        FollowControllers();
        // The page that shows a pad is loaded while the window shows it
        // (CenteringLive.cs), and NavigateToTag moves the window
        // (MainViewModel.cs 427-438).
        _main.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(MainViewModel.SelectedNavTag)) ShowPadPages();
        };
        WirePackages();
        WireRecording();
        WirePickSound();
        // A pairing dialog shows on the Dashboard from here on, which the
        // page shows over any page (RemoteLinkPair.cs).
        PadForge.Views.RemoteLinkPairDialog.Shows = _main.Dashboard;
        PadForge.Views.RemoteLinkPasswordDialog.Shows = _main.Dashboard;
        // So does an Assign Shared Devices window, which the page shows
        // beside the pages (RemoteAssignments.cs).
        PadForge.Views.RemoteAssignmentsDialog.Shows = _main.Dashboard;
        // Automation's question card and dialogs, and what its page has of its
        // own there (PageRoot.Automation.cs).
        StartAutomationPage();
        // Each look that goes on goes to the page whole (PageLook.cs).
        PadForge.Common.Themes.ThemeManager.Applied += (_, _) =>
        {
            _look = PageLook.Now();
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Look)));
        };
        StartBluetooth();
        StartPairDevice();
        StartMidiReadout();
        StartOverlays();
        StartShells();
    }

    /// <summary>The MainViewModel members the page reads. RecordingReview is
    /// the review MainWindow opens over the page area (Recorder.cs).</summary>
    public static readonly string[] MainMembers =
        { "NavControllerItems", "StatusText", "SelectedNavTag", "IsEngineRunning", "EngineStatusText", "HasActiveSlots", "Settings", "RecordingReview" };

    public MainViewModel Main => _main;
    public DevicesViewModel Devices => _main.Devices;
    public LiveRoot Live { get; }
    public ObservableCollection<PadViewModel> Pads { get; } = new();
    public CatalogRoot MacroTypeCatalog { get; } = new();
    public TriggerEffectCatalogRoot TriggerEffectCatalog { get; } = new();
    public GameColorHoldRoot GameColorHold { get; } = new();
    public PageLook Look => _look;

    /// <summary>Whether the box has an update address, so PadForge's update
    /// controller runs and the page draws the Updates card's update rows
    /// (BoxUpdate.cs, HasFeed). A new address takes a restart.</summary>
    public bool HasUpdateAddress => BoxUpdates.HasFeed;
    PageLook _look = PageLook.Now();

    /// <summary>Sets a page connection's writer. MainViewModel goes out cut
    /// to <see cref="MainMembers"/>, since its Pads hold every slot's
    /// PadViewModel. DashboardViewModel goes out without RemoteLink, the
    /// Remote Link page's model, which the page has no view of: on a Pi 400 it
    /// was 560,322 bytes, 989 objects and 1.5 s of the 1.9 s write. The calls
    /// follow, by class.</summary>
    public void Configure(GraphWriter gw)
    {
        gw.Only[typeof(MainViewModel)] = MainMembers;
        gw.Only[typeof(DashboardViewModel)] = AllBut(typeof(DashboardViewModel), s_offThePage);
        // A Home card goes out without what lights a picture that does not
        // move (HeldGlow, DashboardViewModel.cs 2481-2492), since the page's
        // cards all move, and without the model, which the box never has.
        gw.Only[typeof(SlotSummary)] = AllBut(typeof(SlotSummary), "PictureMarks", "HeldLevels", "LiveModel");
        LeaveOutUnread(gw);
        // The X at a row's end and Remove Device in the Details card, after
        // the page's confirm: RemoveDevice_Click (DevicesPage.xaml.cs
        // 583-600) runs RemoveRows with the row its button stands in, which
        // is in the list (DevicesPageSteps, lines.json). arg: the row, as
        // {"$ref": id}.
        Add(gw, typeof(DevicesViewModel), "RemoveDevice", (o, a, ids) =>
        {
            var vm = (DevicesViewModel)o;
            if (Row(a, ids) is DeviceRowViewModel row && vm.Devices.Contains(row))
                PadForge.Views.DevicesPageSteps.RemoveRows(vm, new[] { row });
        });
        // Remove Devices on the card for several devices, after the page's
        // confirm: RemoveDevices_Click (DevicesPage.xaml.cs 591-603 at b09a9a31c) runs
        // RemoveRows once with the devices picked when its confirm opened,
        // so a DualShock 3 or a PS Move family controller among them takes
        // one claim and one clear (615-621). A row the box no longer knows
        // is passed by. arg: the rows, as {"$ref": id} each, in the pick's
        // order.
        Add(gw, typeof(DevicesViewModel), "RemoveDevices", (o, a, ids) =>
        {
            var rows = Rows(a, ids);
            if (rows.Count > 0) PadForge.Views.DevicesPageSteps.RemoveRows((DevicesViewModel)o, rows);
        });

        // The page's navigation: NavigateToTag (MainWindow.xaml.cs
        // 6941-6995 at bb59658c8), which the sidebar's selection runs (6929-6939). The
        // page calls it as it connects and on each page it opens.
        Add(gw, typeof(PageRoot), "NavigateToTag", (_, a, _) => _core.NavigateToTag(a.GetString()));
        // A tile of Add a Controller, or Home's first page: CreateController
        // (6264-6281) with the type and the device the popup shows, or none.
        // arg: { "Type": a VirtualControllerType name, "Device": a guid or null }.
        Add(gw, typeof(PageRoot), "CreateController", (_, a, _) =>
        {
            var type = Enum.Parse<VirtualControllerType>(a.GetProperty("Type").GetString());
            var device = a.TryGetProperty("Device", out var d) && d.ValueKind == JsonValueKind.String
                ? Guid.Parse(d.GetString()) : Guid.Empty;
            _core.CreateController(type, device);
        });
        // The pick the Devices page's lists made: DeviceList_SelectionChanged
        // ends in vm.SetPicked(picked) (DevicesPage.xaml.cs 209-235). The
        // page works out the pick, as the lists do there. arg: the rows.
        Add(gw, typeof(DevicesViewModel), "SetPicked", (o, a, ids) => ((DevicesViewModel)o).SetPicked(Rows(a, ids)));
        // IdentifyDevice_Click (DevicesPage.xaml.cs 571-577): the selected
        // device rumbles.
        Add(gw, typeof(DevicesViewModel), "IdentifyDevice", (o, _, _) =>
        {
            var vm = (DevicesViewModel)o;
            if (vm.SelectedDevice != null)
                _core.Input?.IdentifyDevice(vm.SelectedDevice.InstanceGuid);
        });
        // The X on a device's pill under Driven by, confirmed on the page:
        // PadPage raises UnassignDeviceRequested and MainWindow takes the
        // device off the pad's slot (MainWindow.xaml.cs 2502-2504).
        // arg: { "Device": the device's InstanceGuid }.
        Add(gw, typeof(PadViewModel), "UnassignDeviceRequested", (o, a, _) =>
            _core.Devices.SetDeviceSlotAssignment(Guid.Parse(a.GetProperty("Device").GetString()), ((PadViewModel)o).PadIndex, false));
        // A stick's Calibrate Center: CalibrateCenter_Click
        // (PadPage.xaml.cs 4797-4801) runs StartCalibration on the stick
        // item the button stands in (StickConfigItem.cs 748), which samples
        // the stick on a DispatcherTimer and sets its center offsets.
        // No arg.
        Add(gw, typeof(StickConfigItem), "StartCalibration", (o, _, _) => ((StickConfigItem)o).StartCalibration());
        // A click on a control in the picture, a let-go of the picked control
        // while it records, and the listening line's Stop outside Map All:
        // PadPage raises ControllerElementRecordRequested with the row's
        // target (PadPage.xaml.cs 1704, 407 and 2126), and MainWindow's
        // handler records for that row or cancels its recording
        // (MainWindow.xaml.cs 2181-2269 at 0625499b4, in MainWindowServices). The handler
        // reads the selected pad, as MainWindow's does. arg: the target name.
        Add(gw, typeof(PadViewModel), "ControllerElementRecordRequested", (_, a, _) =>
        {
            if (a.ValueKind == JsonValueKind.String)
                _core.PadPageView.RaiseControllerElementRecordRequested(a.GetString());
        });
        // A click on a cell of the mappings list: PadPage raises
        // ListCellRecordRequested with the cell's row, the tag clicked or
        // none, and the column's device (PadPage.xaml.cs 2164-2179), and
        // MainWindow's handler records for the row from that device
        // (MainWindow.xaml.cs 2278-2331 at 0625499b4). arg: { "Row": {"$ref": id}, "Tag":
        // {"$ref": id} or null, "Device": a guid }.
        Add(gw, typeof(PadViewModel), "ListCellRecordRequested", (_, a, ids) =>
        {
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("Row", out var r)
                || r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("$ref", out var rr)
                || ids.Find(rr.GetInt64()) is not MappingItem row) return;
            var tag = a.TryGetProperty("Tag", out var t) && t.ValueKind == JsonValueKind.Object
                && t.TryGetProperty("$ref", out var tr) ? ids.Find(tr.GetInt64()) as RowTag : null;
            var device = a.TryGetProperty("Device", out var d) && d.ValueKind == JsonValueKind.String
                && Guid.TryParse(d.GetString(), out var g) ? g : Guid.Empty;
            _core.PadPageView.RaiseListCellRecordRequested(new PadForge.Views.PadPage.ListCellRecordArgs(row, tag, device));
        });
        // Map All's Stop, and the listening line's Stop while Map All runs:
        // MapAllToggle_Click and ListeningStop_Click run padVm.StopMapAll()
        // (PadPage.xaml.cs 4760 and 2180). No arg.
        Add(gw, typeof(PadViewModel), "StopMapAll", (o, _, _) => ((PadViewModel)o).StopMapAll());
        // A Force Feedback motor's Test: LeftMotor_Click and RightMotor_Click
        // (PadPage.xaml.cs 4688-4698) run FireTestLeftMotor and
        // FireTestRightMotor (PadViewModel.cs 9139 and 9143), and
        // MainWindow's handlers send that motor's test through
        // SendTestMotor (MainWindow.xaml.cs 1078-1087, in
        // MainWindowServices). No arg.
        Add(gw, typeof(PadViewModel), "FireTestLeftMotor", (o, _, _) => ((PadViewModel)o).FireTestLeftMotor());
        Add(gw, typeof(PadViewModel), "FireTestRightMotor", (o, _, _) => ((PadViewModel)o).FireTestRightMotor());
        // The Indicator LEDs line's Audio Device picker, each time its list
        // opens (PadPage.xaml 12185): MicLedDevicePicker_DropDownOpened
        // (PadPage.xaml.cs 6451-6467 at bb59658c8) on the pad's page, which makes the
        // endpoint list again and keeps the picked endpoint (lines.json,
        // PadPage.SourcePickers.cs). No arg.
        Add(gw, typeof(PadViewModel), "MicLedDevicePicker_DropDownOpened",
            (o, _, _) => ((PadViewModel)o).SourcePickersPage?.MicLedDevicePicker_DropDownOpened());
        // The Audio group's lists, read again as its section comes on the
        // page: PadPage's SelectedSection handler runs RefreshAudioGroup
        // when Lights & Sound opens on another of its groups and the
        // slot's device has the Audio group (PadPage.xaml.cs 4460-4472 at bb59658c8),
        // which reads the sound macros, the device's audio facts and the
        // Mirror Source list again (PadViewModel.cs 8631-8651). The page
        // asks for it each time the section comes on the page for a device
        // with the group (pages/pad-lights.js). A device that changes while
        // the section is open has its list read again by the view model
        // itself (1916 and 1982). No arg.
        Add(gw, typeof(PadViewModel), "RefreshAudioGroup", (o, _, _) => ((PadViewModel)o).RefreshAudioGroup());
        // The Mirror Source picker, each time its list opens (PadPage.xaml
        // 12921): MirrorSource_DropDownOpened (PadPage.xaml.cs 2768-2771)
        // runs RefreshMirrorSources (PadViewModel.cs 7509-7570), which makes
        // the list again in place and keeps the picked Id. No arg.
        Add(gw, typeof(PadViewModel), "RefreshMirrorSources", (o, _, _) => ((PadViewModel)o).RefreshMirrorSources());
        // The Bass Shakers group's lists, read again as its section comes on
        // the page: PadPage's SelectedSection handler runs
        // RefreshBassShakersGroup when Rumble & Haptics opens on another of
        // its groups and the slot has this one (PadPage.xaml.cs 4845-4848),
        // which reads the output devices and the voices' rows again
        // (PadViewModel.cs 9104-9108). The page asks for it each time the
        // section comes on the page for a slot with the group
        // (pages/pad-rumble.js). No arg.
        Add(gw, typeof(PadViewModel), "RefreshBassShakersGroup", (o, _, _) => ((PadViewModel)o).RefreshBassShakersGroup());
        // The Output Device picker, each time its list opens (PadPage.xaml
        // 8675): RumbleAudioEndpoint_DropDownOpened (PadPage.xaml.cs
        // 2775-2776) runs RefreshRumbleAudioEndpoints (PadViewModel.cs
        // 8172-8225), which makes the list again in place and keeps the
        // picked Id. No arg.
        Add(gw, typeof(PadViewModel), "RefreshRumbleAudioEndpoints", (o, _, _) => ((PadViewModel)o).RefreshRumbleAudioEndpoints());
        // The Mappings list's head cells change width (PadPage.xaml 3895-3899):
        // ListHeadCells_SizeChanged (PadPage.xaml.cs 2265-2272) tells the
        // pad how much room a row has for its cells, and SetListCellsWidth
        // (PadViewModel.List.cs 255-264) folds the columns of the devices
        // that are not connected when they do not fit, which the columns'
        // IsShown and the fold's Name carry to the page. arg: { "width" },
        // the head cells' width in the page's pixels.
        Add(gw, typeof(PadViewModel), "ListHeadCells_SizeChanged", (o, a, _) =>
        {
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("width", out var w) && w.ValueKind == JsonValueKind.Number)
                ((PadViewModel)o).SetListCellsWidth(w.GetDouble());
        });
        ConfigureShell(gw);
        ConfigureHome(gw);
        ConfigureMacros(gw);
        ConfigurePicks(gw);
        ConfigureLayers(gw);
        ConfigureExtendedCard(gw);
        ConfigureMidiCard(gw);
        ConfigureAudioFolds(gw);
        ConfigurePackages(gw);
        ConfigurePickSound(gw);
        ConfigurePictureSteps(gw);
        ConfigureMousePreview(gw);
        ConfigureReleaseTest(gw);
        ConfigureProfiles(gw);
        ConfigurePads(gw);
        ConfigureIcons(gw);
        ConfigureSettings(gw);
        ConfigureSdlMapping(gw);
        ConfigureDevicesSettings(gw);
        ConfigureDevicesDetails(gw);
        ConfigureChatCommands(gw);
        ConfigureTelemetryFormats(gw);
        ConfigureKeyboardScreens(gw);
        ConfigureFalcon(gw);
        ConfigureFlydigiScreen(gw);
        ConfigureReadAs(gw);
        ConfigureNfcTags(gw);
        ConfigureVoiceMacros(gw);
        ConfigureBlissBox(gw);
        ConfigureGetProfiles(gw);
        ConfigureColorways(gw);
        ConfigureShells(gw);
        ConfigureRemoteLinkPair(gw);
        ConfigureBluetooth(gw);
        ConfigureRemoteLinkPassword(gw);
        ConfigureRemoteAssignments(gw);
        ConfigureTouchpadRecorder(gw);
        ConfigureKeyLights(gw);
        ConfigureMapKeyLights(gw);
        ConfigureAbout(gw);
        ConfigurePairDevice(gw);
        ConfigurePlugins(gw);
        ConfigureGunCalibration(gw);
        ConfigureAutomation(gw);
        ConfigureRemotePlay(gw);
        ConfigureOverlays(gw);
        ConfigureTouchController(gw);
        ConfigureSearch(gw);
    }

    /// <summary>What a stick or a trigger that moves changes and the page
    /// never reads: it draws the same values from their neighbors, such as
    /// OutDisplayX, RawDisplay and LiveBarLevel. Each would be a message of
    /// its own on every pass.</summary>
    internal static void LeaveOutUnread(GraphWriter gw)
    {
        gw.Only[typeof(PadViewModel)] = AllBut(typeof(PadViewModel),
            "RawLeftTrigger", "RawRightTrigger", "DeviceRawLeftTrigger", "DeviceRawRightTrigger",
            "DeviceThumbLX", "DeviceThumbLY", "DeviceThumbRX", "DeviceThumbRY",
            "DeviceRawThumbLX", "DeviceRawThumbLY", "DeviceRawThumbRX", "DeviceRawThumbRY");
        gw.Only[typeof(StickConfigItem)] = AllBut(typeof(StickConfigItem), "RawX", "RawY");
        gw.Only[typeof(TriggerConfigItem)] = AllBut(typeof(TriggerConfigItem), "RawValue");
        gw.Only[typeof(MappingItem)] = AllBut(typeof(MappingItem), "LiveLevel");
    }

    static void Add(GraphWriter gw, Type type, string name, PageCall call)
    {
        if (!gw.Calls.TryGetValue(type, out var calls)) gw.Calls[type] = calls = new Dictionary<string, PageCall>();
        calls[name] = call;
    }

    /// <summary>Every member of a class but those named, values and
    /// commands, in the class's order.</summary>
    static string[] AllBut(Type type, params string[] skip)
    {
        var set = Members.Of(type, Policy.View);
        return set.Values.Select(m => m.Name).Concat(set.Commands.Select(m => m.Name))
            .Where(n => Array.IndexOf(skip, n) < 0).Distinct().ToArray();
    }

    /// <summary>The device rows an arg names, as {"$ref": id} each.</summary>
    static List<DeviceRowViewModel> Rows(JsonElement a, ObjectIds ids)
    {
        var rows = new List<DeviceRowViewModel>();
        if (a.ValueKind != JsonValueKind.Array) return rows;
        foreach (var e in a.EnumerateArray())
            if (e.ValueKind == JsonValueKind.Object && e.TryGetProperty("$ref", out var r)
                && ids.Find(r.GetInt64()) is DeviceRowViewModel row)
                rows.Add(row);
        return rows;
    }

    /// <summary>The device row an arg names as {"$ref": id}, or null.</summary>
    static DeviceRowViewModel Row(JsonElement a, ObjectIds ids) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r)
            ? ids.Find(r.GetInt64()) as DeviceRowViewModel : null;

    /// <summary>Makes <see cref="Pads"/> the sidebar's slots' pads, in the
    /// sidebar's order. The channel rewrites the member on any change of the
    /// list, so the list is rebuilt whole when it differs. A pad whose slot
    /// went loses its dialogs (CloseDialogs).</summary>
    void SyncPads()
    {
        var want = new List<PadViewModel>();
        foreach (var nav in _main.NavControllerItems)
            if (nav.PadIndex >= 0 && nav.PadIndex < _main.Pads.Count) want.Add(_main.Pads[nav.PadIndex]);
        // A slot added, removed or moved can give a pad another player number.
        foreach (var pad in want) pad.SyncLightbarPlayerColor();
        if (want.SequenceEqual(Pads)) return;
        foreach (var gone in Pads.Except(want).ToList()) CloseDialogs(gone);
        Pads.Clear();
        foreach (var pad in want)
        {
            Wire(pad);
            Pads.Add(pad);
        }
        ShowPadPages();
    }

    /// <summary>Cancels what a pad has open. The page finds a pad's dialogs
    /// through <see cref="Pads"/>, and while one is open every other call and
    /// set is refused (Refuses), so one left open on a slot that a profile
    /// switch took away would shut every page out.</summary>
    static void CloseDialogs(PadViewModel pad)
    {
        // The picker first, since it stands over the Shift Layer window.
        pad.IconPicker?.Dismiss();
        pad.ShiftDialog?.Cancel();
        pad.ConfirmDialog?.Cancel();
        pad.ReleaseTestDialog?.Cancel();
        pad.TouchpadRecorder?.Cancel();
        pad.PickSoundDialog?.Cancel();
        if (pad.IsMapAllActive) pad.StopMapAll();
    }

    /// <summary>Whether a page is shown in some browser.</summary>
    internal bool PagesShown { get; private set; }

    /// <summary>A page is shown again, or none is any more. PadForge then takes
    /// its window for minimized: its pass comes once a second in place of 30
    /// times, except while an overlay, a recording or another duty needs it
    /// (InputService.UiPark.cs, UiDutyLive), and the first page finds every
    /// lane refreshed. The window is never hidden, since PadForge reads fewer
    /// devices then (AmbientMotionProbe.cs). What draws a picture for a page
    /// stops with it.</summary>
    internal void ShowPages(bool shown)
    {
        PagesShown = shown;
        PadForge.Common.AmbientMotionProbe.Instance.ApplyWindowState(minimized: !shown, visible: true, active: shown);
        ShowPadPages();
        SyncMidiReadout();
    }

    /// <summary>Tells each pad's page whether the window shows its pad:
    /// MainViewModel.SelectedPad, which the shown page's tag gives
    /// (MainViewModel.cs 453-475), while any page is shown.</summary>
    void ShowPadPages()
    {
        var shown = PagesShown ? _main.SelectedPad : null;
        foreach (var pad in _main.Pads) pad.ShowPageOnBox(ReferenceEquals(pad, shown));
        shown?.SyncLightbarPlayerColor();
    }
}

/// <summary>Home's parts (pages/home.js 8-14).</summary>
public sealed class LiveRoot
{
    readonly MainViewModel _main;
    public LiveRoot(MainViewModel main) { _main = main; }
    public DashboardViewModel Engine => _main.Dashboard;
    public ObservableCollection<SlotSummary> Slots => _main.Dashboard.SlotSummaries;
    public ObservableCollection<DeviceRowViewModel> Devices => _main.Devices.Devices;
}

/// <summary>The macro editor's type catalog (MacroTypeCatalog.cs 34-66),
/// which PadForge's markup reads as a static.</summary>
public sealed class CatalogRoot
{
    // The box leaves out the step types that need the PC the game runs on.
    // Run Program, System Volume and App Volume act on the PC itself. The
    // Recenter, Fix Position, Limit Region and Move to Screen Position steps
    // place the pointer on the PC's screen, and Pointer Mode Set and Cycle
    // switch to modes that do. The Touchpad Overlay, the Touch Controller, the
    // Screen Overlay, the Crosshair and the Magnifier show on the box's own
    // display, so their steps are here. The others go out in PadForge's order.
    static readonly HashSet<MacroActionType> PcOnly = new()
    {
        MacroActionType.RunProgram, MacroActionType.SystemVolume, MacroActionType.AppVolume,
        MacroActionType.MouseRecenter, MacroActionType.MouseFixPosition, MacroActionType.MouseLimitRegion,
        MacroActionType.MoveMouseToScreenPosition, MacroActionType.PointerModeSet, MacroActionType.PointerModeCycle,
    };

    public IReadOnlyList<MacroTypeChoice> Choices =>
        PadForge.ViewModels.MacroTypeCatalog.Choices.Where(c => !PcOnly.Contains(c.Type)).ToList();

    /// <summary>PadForge's whole catalog, in its order. A step can hold a
    /// type the list above leaves out, as one in settings brought from a PC
    /// does, and PadForge's picker shows that type's label. The page finds
    /// the label here and lists the type on that step alone.</summary>
    public IReadOnlyList<MacroTypeChoice> AllChoices => PadForge.ViewModels.MacroTypeCatalog.Choices;
}

/// <summary>The Adaptive Trigger Effect step's effects
/// (TriggerEffectCatalog.cs 113-167), which PadForge's markup reads as a
/// static (PadPage.xaml 15688). A step's TriggerEffectKind is one of these
/// objects (MacroItem.cs 4780-4787), so the page finds it in the list.</summary>
public sealed class TriggerEffectCatalogRoot
{
    public IReadOnlyList<TriggerEffectKind> Kinds => PadForge.ViewModels.TriggerEffectCatalog.Kinds;
}

/// <summary>The times of the Lighting card's Keep the Game's Color
/// (GameColorHoldChoice, DeviceSlotConfig.cs 2487-2521), which PadForge's
/// markup reads as a static (PadPage.xaml 12039). Until the Game Closes is not
/// among them, since the box sees no program of the game's PC, and PadForge
/// counts it as fifteen seconds there (GameColorHold.cs, Over).</summary>
public sealed class GameColorHoldRoot
{
    public IReadOnlyList<GameColorHoldChoice> Choices => GameColorHoldChoice.All.Where(c => c.Seconds > 0).ToList();

    /// <summary>PadForge's whole list. A device can hold the time the list
    /// above leaves out, as one in settings brought from a PC does, and the
    /// page lists it for that device alone.</summary>
    public IReadOnlyList<GameColorHoldChoice> AllChoices => GameColorHoldChoice.All;
}
