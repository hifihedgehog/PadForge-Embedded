// The pad's SelectedDeviceCaps: what the device picked in the pad's Driven by
// list can do, by the lines PadForge's pad page shows and hides its groups
// with (PadPage.SyncTabVisibility, PadPage.xaml.cs 969-1495 at 87cb34a07). Three lines.json
// slices carry the page's own code. PadPage.SelectedDeviceCaps.cs copies the
// device loop (1017-1241), the haptics route line (1247-1249, 1260-1262), the
// lighting hold offered (1309-1313), the lighting route line (1318-1327), the
// Key Colors and LED Strips cards' attaches (1331-1332) and the method's writes to the pad
// (1370-1371, 1457-1465, 1469-1470). PadPage.DeviceFactEvents.cs copies the
// subscriptions and handlers that run the loop again (564-583, 601-621,
// 2402-2406, 4783-4790, and the lighting cases of OnDeviceConfigChanged,
// 4825-4904) and OfferedLightingHold (623-639). PadPage.KeyColorsCard.cs
// copies SyncKeyColorsCard (5440-5462), and PadPage.LedStripsCard.cs
// SyncLedStripsCard (5464-5484). This file holds the record of the
// loop's locals, the page's wiring to its pad, and the pad's side.
using System.ComponentModel;
using PadForge.Engine.Data;
using PadForge.Engine.Flydigi;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    /// <summary>
    /// The locals of PadPage.SyncTabVisibility (PadPage.xaml.cs 1017-1065 at 87cb34a07) for
    /// the device picked in the pad's Driven by list, as its device loop works
    /// them out (1067-1241), under the names PadPage gives them, the text of
    /// the haptics route line (1258-1264), the lighting hold the device
    /// offers (1313), the text of the lighting route line (1316-1330),
    /// whether the Key Colors card shows (keyColorsCard), as
    /// SyncKeyColorsCard leaves it (5448-5462), and whether the LED Strips
    /// card shows (ledStripsCard), as SyncLedStripsCard leaves it
    /// (5470-5484). With no device picked, or
    /// none found for the pick, each keeps its starting value: false,
    /// FlydigiApexModel.None, a hold of 0 and empty routes. falconRow holds
    /// whether the loop found a Novint Falcon row (1091), the test
    /// SyncFalconCard makes (963-967).
    ///
    /// The rows the loop reads are PadForge's own. Step 1 opens each device
    /// and fills its row with UserDevice.LoadFromSdlDevice
    /// (InputManager.Step1.UpdateDevices.cs 491, UserDevice.cs 973-1160), so
    /// each fact is the one PadForge works out for that row.
    /// </summary>
    public sealed record SelectedDeviceCaps
    {
        public bool hasAdaptiveTriggers { get; private set; }
        public FlydigiApexModel flydigiModel { get; private set; }
        public bool gripsPlayTriggers { get; private set; }
        public bool hasLightbar { get; private set; }
        public bool lightbarIsDs4 { get; private set; }
        public bool hasIndicatorLeds { get; private set; }
        public bool hasGuideLed { get; private set; }
        public bool hasForceFeedback { get; private set; }
        public bool hasGyro { get; private set; }
        public bool hasGyroRate { get; private set; }
        public bool hasMouse { get; private set; }
        public bool hasIrPointer { get; private set; }
        public bool hasImpulseTriggers { get; private set; }
        public bool hasS2Mag { get; private set; }
        public bool simulatesGyro { get; private set; }
        public bool hasRumble { get; private set; }
        public bool hasTouchpad { get; private set; }
        public bool hasWheel { get; private set; }
        public bool hasGenericWheel { get; private set; }
        public bool hasAudio { get; private set; }
        public bool hasPeripheralHaptics { get; private set; }
        public bool hasPeripheralLighting { get; private set; }
        public bool vendorLightingRow { get; private set; }
        public bool outputOnlyRow { get; private set; }
        public bool falconRow { get; private set; }
        public string peripheralHapticsRoute { get; private set; }
        public int offeredHold { get; private set; }
        public string peripheralLightingRoute { get; private set; }
        public bool keyColorsCard { get; private set; }
        public bool ledStripsCard { get; private set; }
        /// <summary>Whether a game's color reaches the device through this
        /// pad's virtual controller (GameColorHold.Reaches), which shows the
        /// row for how long it stays and the line on games under it
        /// (GameColorHoldHost).</summary>
        public bool gameColorHold { get; private set; }

        /// <summary>The record of the loop's locals, the route lines'
        /// routes, the hold offered and the Key Colors and LED Strips cards'
        /// visibility.</summary>
        internal static SelectedDeviceCaps Of(bool hasAdaptiveTriggers, FlydigiApexModel flydigiModel, bool gripsPlayTriggers,
            bool hasLightbar, bool lightbarIsDs4, bool hasIndicatorLeds, bool hasGuideLed, bool hasForceFeedback,
            bool hasGyro, bool hasGyroRate, bool hasMouse, bool hasIrPointer, bool hasImpulseTriggers,
            bool hasS2Mag, bool simulatesGyro, bool hasRumble, bool hasTouchpad, bool hasWheel,
            bool hasGenericWheel, bool hasAudio, bool hasPeripheralHaptics, bool hasPeripheralLighting,
            bool vendorLightingRow, bool outputOnlyRow, UserDevice falconRow, string hapticsRoute,
            int offeredHold, string lightingRoute, bool keyColorsCard, bool ledStripsCard, bool gameColorHold)
            => new SelectedDeviceCaps
            {
                hasAdaptiveTriggers = hasAdaptiveTriggers,
                flydigiModel = flydigiModel,
                gripsPlayTriggers = gripsPlayTriggers,
                hasLightbar = hasLightbar,
                lightbarIsDs4 = lightbarIsDs4,
                hasIndicatorLeds = hasIndicatorLeds,
                hasGuideLed = hasGuideLed,
                hasForceFeedback = hasForceFeedback,
                hasGyro = hasGyro,
                hasGyroRate = hasGyroRate,
                hasMouse = hasMouse,
                hasIrPointer = hasIrPointer,
                hasImpulseTriggers = hasImpulseTriggers,
                hasS2Mag = hasS2Mag,
                simulatesGyro = simulatesGyro,
                hasRumble = hasRumble,
                hasTouchpad = hasTouchpad,
                hasWheel = hasWheel,
                hasGenericWheel = hasGenericWheel,
                hasAudio = hasAudio,
                hasPeripheralHaptics = hasPeripheralHaptics,
                hasPeripheralLighting = hasPeripheralLighting,
                vendorLightingRow = vendorLightingRow,
                outputOnlyRow = outputOnlyRow,
                falconRow = falconRow != null,
                // What the route lines show (1263 and 1328).
                peripheralHapticsRoute = hapticsRoute ?? string.Empty,
                offeredHold = offeredHold,
                peripheralLightingRoute = lightingRoute ?? string.Empty,
                keyColorsCard = keyColorsCard,
                ledStripsCard = ledStripsCard,
                gameColorHold = gameColorHold,
            };
    }

    public partial class PadViewModel
    {
        /// <summary>The picked device's facts, replaced whole when one
        /// changes.</summary>
        public SelectedDeviceCaps SelectedDeviceCaps { get; private set; }

        /// <summary>The pad page that works this pad's facts out, made by the
        /// first <see cref="WireSelectedDeviceCaps"/>.</summary>
        private PadForge.Views.PadPage _deviceFactsPage;

        /// <summary>Wires this pad to a pad page of its own, as PadForge's page
        /// wires itself to the pad it shows, and works the facts out. Call it
        /// on the model thread: the page posts its later work to the
        /// dispatcher of the thread that made it (PadPage.xaml.cs 616). Each
        /// later call works the facts out again, as the page does each time a
        /// pad becomes its DataContext (768, 941), and wires nothing
        /// twice.</summary>
        internal void WireSelectedDeviceCaps()
        {
            if (_deviceFactsPage == null)
            {
                _deviceFactsPage = PadForge.Views.PadPage.ForDeviceFacts(this);
                // The Extended card's config and syncs (743-747, 547 and 778,
                // ExtendedCard.cs), once the pad holds its page: the card's
                // members read the controls through it, and the first read
                // is what the page is taken to have heard.
                _deviceFactsPage.WireExtendedCard();
                _deviceFactsPage.WireMidiCard();
            }
            _deviceFactsPage.SyncDeviceFacts();
        }

        /// <summary>Takes the facts the page worked out and raises the change
        /// when they differ. The facts are display state, not a setting, so
        /// the change is raised inside the scope that keeps such writes from
        /// marking the settings dirty (PadViewModel.cs 70-75, 81) and from
        /// asking for a pass (InputService.cs 3419-3422), as the list's own
        /// display writes are (PadViewModel.List.cs 260-263).</summary>
        internal void TakeSelectedDeviceCaps(SelectedDeviceCaps caps)
        {
            if (caps == SelectedDeviceCaps) return;
            SelectedDeviceCaps = caps;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(SelectedDeviceCaps)); }
            finally { SuppressSettingsDirty = suppress; }
        }

        /// <summary>The color of the picked device's player number, as the
        /// Lighting card's picture shows it in Player Number (RRGGBB).
        /// SyncLightbarPreview reads it from the slots' order, which the page
        /// does not have. It draws every other mode from the config
        /// (pages/pad-lights.js, lightbarPicture).</summary>
        public string LightbarPlayerColor { get; private set; } = "";

        /// <summary>Works the color out again, at the times PadPage runs
        /// SyncLightbarPreview for more than a change of the config, and after
        /// a change of the slots' order. Display state, raised as the device
        /// facts are.</summary>
        internal void SyncLightbarPlayerColor()
        {
            string color = PadForge.Views.PadPage.LightbarPlayerColorOf(this);
            if (color == LightbarPlayerColor) return;
            LightbarPlayerColor = color;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(LightbarPlayerColor)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>A pad page for <paramref name="vm"/>, subscribed as
        /// PadForge's page subscribes when it is made, when it loads and when
        /// a pad becomes its DataContext, for the events that change the
        /// device facts. PadForge's page shows one pad at a time. The box's
        /// page shows any, so each pad has a page of its own, with its
        /// DataContext set once.</summary>
        internal static PadPage ForDeviceFacts(PadViewModel vm)
        {
            // PadForge's pad page is in its main window (MainWindow.xaml),
            // which Window.GetWindow finds for it (shims/WpfShims.cs).
            var page = new PadPage { DataContext = vm, InMainWindow = true };
            // OnDataContextChanged's take of the pad (716), which the macro
            // steps' source pickers read (PadPage.SourcePickers.cs).
            page.TakeCurrentPadVm();
            // OnDataContextChanged (716-729): the pad's changes, its device
            // config's through the forwarder that follows the config across
            // a change of device (720-727), and its device list.
            vm.PropertyChanged += page.OnPadVmPropertyChangedForDeviceFacts;
            // And its changes that run the Centering card's live view and
            // the Bass Shakers meters again (CenteringLive.cs and
            // BassShakers.cs), and the meters' status line, which the pad
            // hands the page.
            vm.PropertyChanged += page.OnPadVmPropertyChangedForCenteringLive;
            vm.PropertyChanged += page.OnPadVmPropertyChangedForBassShakerMeters;
            page.WireBassShakerStatus();
            vm.ActiveDeviceConfigPropertyChanged += page.OnDeviceConfigChanged;
            if (vm.MappedDevices != null)
                vm.MappedDevices.CollectionChanged += page.OnMappedDevicesChanged;
            // OnDataContextChanged (730-731): the Touchpad card's Record and a
            // custom gesture's Remove, which open the Record a Gesture dialog
            // and delete the gesture (lines.json PadPage.TouchpadRecorder.cs).
            vm.RecordTouchpadGestureRequested += page.OnRecordTouchpadGestureRequested;
            vm.DeleteTouchpadGestureRequested += page.OnDeleteTouchpadGestureRequested;
            // The constructor (143): a change of language composes the route
            // line again (2402-2406). Strings holds the page weakly
            // (Strings.Designer.cs 46, 71), and the pad holds the page.
            Strings.CultureChanged += page.RewordComposedLines;
            // PadPage_Loaded (564-583).
            page.SubscribeDeviceFactEvents();
            return page;
        }

        /// <summary>The branches of OnPadVmPropertyChanged for a change of
        /// the picked device (4527-4537) and of the device config it anchors
        /// (4538-4552), whose Control This Device's Lighting switch the
        /// lighting route line reads. A change of profile decides whether a
        /// game's color reaches the device (4553-4584). Its other branch that
        /// runs SyncTabVisibility does it for the slot's type, which the device
        /// facts do not read (4521-4526, through ApplyViewMode at 941).</summary>
        private void OnPadVmPropertyChangedForDeviceFacts(object sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName == nameof(PadViewModel.SelectedMappedDevice)
                || e.PropertyName == nameof(PadViewModel.DeviceConfig)
                || e.PropertyName == nameof(PadViewModel.ProfileId))
                SyncTabVisibility();
        }

        /// <summary>The LED Strips card (PadPage.xaml 12329 at b09a9a31c), collapsed
        /// as the markup starts it. The page draws the card, and
        /// SyncLedStripsCard shows or hides this one, as it does PadForge's
        /// (5476-5483). The facts carry its visibility.</summary>
        internal System.Windows.Controls.Border LedStripsCard = new() { Visibility = System.Windows.Visibility.Collapsed };

        /// <summary>The Key Colors card (PadPage.xaml 12379 at b09a9a31c), collapsed as
        /// the markup starts it. The page draws the card, and
        /// SyncKeyColorsCard shows or hides this one, as it does PadForge's
        /// (5454-5461). The facts carry its visibility.</summary>
        internal System.Windows.Controls.Border KeyColorsCard = new() { Visibility = System.Windows.Visibility.Collapsed };

        /// <summary>The host of the row for how long a game's color stays and
        /// the line on games under it (PadPage.xaml, GameColorHoldHost),
        /// collapsed as the markup starts it. The page draws both, and the facts
        /// carry its visibility.</summary>
        internal System.Windows.Controls.Border GameColorHoldHost = new() { Visibility = System.Windows.Visibility.Collapsed };

        /// <summary>Works the facts out now.</summary>
        internal void SyncDeviceFacts() => SyncTabVisibility();

        /// <summary>The box's SyncTabVisibility (969-1495). The page's groups
        /// are the browser's (web/pages/pad.js), so the box runs PadPage's own
        /// lines for the device facts and for the method's writes to the pad
        /// (SelectedDeviceCapsOf), and hands the facts to the pad, whose
        /// SelectedDeviceCaps the page reads.</summary>
        private void SyncTabVisibility()
        {
            if (DataContext is not PadViewModel vm) return;
            vm.TakeSelectedDeviceCaps(SelectedDeviceCapsOf());
            // SyncTabVisibility ends in SyncLightbarPreview for a device with
            // a lightbar.
            vm.SyncLightbarPlayerColor();
        }
    }
}
