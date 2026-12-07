// The pad's SelectedDeviceCaps: what the device picked in the pad's Driven by
// list can do, by the lines PadForge's pad page shows and hides its groups
// with (PadPage.SyncTabVisibility, PadPage.xaml.cs 969-1361). Its device loop
// (1017-1241) is copied unchanged into the PadPage below
// (PadPage.SelectedDeviceCaps.cs in lines.json), and the record holds the
// loop's locals under the names PadPage gives them.
using PadForge.Common.Input.Flydigi;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Engine.Flydigi;

namespace PadForge.Views
{
    /// <summary>The pad page, as far as the box runs it: the device loop of
    /// SyncTabVisibility (PadPage.SelectedDeviceCaps.cs). The loop reads the
    /// page's pad through DataContext (PadPage.xaml.cs 1067), the
    /// FrameworkElement member WPF sets to the pad the page shows.</summary>
    public partial class PadPage
    {
        public object DataContext { get; set; }
    }
}

namespace PadForge.ViewModels
{
    /// <summary>
    /// The locals of PadPage.SyncTabVisibility (PadPage.xaml.cs 1017-1065) for
    /// the device picked in the pad's Driven by list, as its device loop works
    /// them out (1067-1241), and the text of the haptics route line
    /// (1258-1264). With no device picked, or none found for the pick, each
    /// keeps its starting value: false, FlydigiApexModel.None and no route.
    /// falconRow holds whether the loop found a Novint Falcon row (1091), the
    /// test SyncFalconCard makes (963-967).
    ///
    /// A null is a fact the box cannot work out. Slot.FillDevice fills the
    /// row's name, IDs, counts and type, and, when the reader read them at its
    /// open of the pad, what UserDevice.LoadFromDevice reads from the open
    /// device: the gyroscope and accelerometers (UserDevice.cs 1069-1072),
    /// the touchpad (1073-1078), the trigger motors (1079), the path (1086)
    /// and the open device (1146), whose rumble and Switch 2 magnetometer
    /// PadPage reads (1105-1106, 1213). A row with no open device has none of
    /// these, nor a Flydigi model a pad answered with (529, read through
    /// FlydigiApexService.ModelOf at 1202). Each of these can only turn a fact
    /// to true, so on a row with no open device a fact one of them reaches is
    /// null unless PadForge's lines already give true. A fact stays computed where every value the missing
    /// input can take on the box gives the same answer: the Guide LED's path
    /// test needs a path starting "XInput#" (XboxGipGuideLedWriter.cs 278-282),
    /// which only SDL's Windows XInput backend makes (SDL_xinputjoystick.c,
    /// line 181 in the SDL fork and 166 upstream), and the box's device is an
    /// SDL device, never one that relays its feedback (1168, InputService.cs
    /// 17768-17769) or a peer's (PeripheralOutputs.cs 496-500). The box runs
    /// neither the peripheral link pass nor the settings migration, the only
    /// writers of a row's peripheral outputs (UserDevice.cs 519,
    /// PeripheralOutputHost.cs 903, PeripheralSwitchMigration.cs 177), and
    /// only the pass publishes a link table with links in it
    /// (PeripheralOutputHost.cs 910).
    /// </summary>
    public sealed record SelectedDeviceCaps
    {
        public bool? hasAdaptiveTriggers { get; private set; }
        public FlydigiApexModel? flydigiModel { get; private set; }
        public bool? hasLightbar { get; private set; }
        public bool? lightbarIsDs4 { get; private set; }
        public bool? hasIndicatorLeds { get; private set; }
        public bool? hasGuideLed { get; private set; }
        public bool? hasForceFeedback { get; private set; }
        public bool? hasGyro { get; private set; }
        public bool? hasGyroRate { get; private set; }
        public bool? hasMouse { get; private set; }
        public bool? hasIrPointer { get; private set; }
        public bool? hasImpulseTriggers { get; private set; }
        public bool? hasS2Mag { get; private set; }
        public bool? simulatesGyro { get; private set; }
        public bool? hasRumble { get; private set; }
        public bool? hasTouchpad { get; private set; }
        public bool? hasWheel { get; private set; }
        public bool? hasGenericWheel { get; private set; }
        public bool? hasAudio { get; private set; }
        public bool? hasPeripheralHaptics { get; private set; }
        public bool? hasPeripheralLighting { get; private set; }
        public bool? vendorLightingRow { get; private set; }
        public bool? outputOnlyRow { get; private set; }
        public bool? falconRow { get; private set; }
        public string peripheralHapticsRoute { get; private set; }

        /// <summary>The record of the loop's locals. selectedRow is the row the
        /// loop found (1130), null when it found none.</summary>
        internal static SelectedDeviceCaps Of(UserDevice selectedRow, bool hasAdaptiveTriggers,
            FlydigiApexModel flydigiModel, bool hasLightbar, bool lightbarIsDs4, bool hasIndicatorLeds,
            bool hasGuideLed, bool hasForceFeedback, bool hasGyro, bool hasGyroRate, bool hasMouse,
            bool hasIrPointer, bool hasImpulseTriggers, bool hasS2Mag, bool simulatesGyro, bool hasRumble,
            bool hasTouchpad, bool hasWheel, bool hasGenericWheel, bool hasAudio, bool hasPeripheralHaptics,
            bool hasPeripheralLighting, bool vendorLightingRow, bool outputOnlyRow, UserDevice falconRow)
        {
            bool found = selectedRow != null;
            // A fact the unfilled device facts reach: true holds, false is
            // unknown, unless the row holds its open device (Slot.FillDevice).
            bool? Unfilled(bool value) => value || !found || selectedRow.Device != null ? value : null;
            // A pad that can be a Flydigi Apex and has no model on its record
            // has not been asked (UserDevice.cs 521-529, FlydigiApexService.cs
            // 95-110), and the box asks none: it opens no session (98-99). The
            // model reaches the trigger groups (1203-1207).
            bool unasked = found && flydigiModel == FlydigiApexModel.None
                && FlydigiApexService.IsCandidate(selectedRow.VendorId, selectedRow.ProdId);
            bool? ByModel(bool value) => value || !unasked ? value : null;
            // It reaches the Audio group only as an Apex 6 Pro, through the
            // voice coils (HapticToneService.cs 139-142, 1190-1195). A pad
            // answers only as the model its IDs name (FlydigiApexService.cs
            // 208-212, FlydigiApexProtocol.cs 809-840), and ModelOf trusts its
            // record for no other (FlydigiApexService.cs 105-110), so only the
            // Apex 6 Pro's IDs leave it open.
            bool unaskedPro = unasked && FlydigiApexProtocol.CandidateModel(selectedRow.VendorId, selectedRow.ProdId)
                == FlydigiApexModel.Apex6Pro;
            bool? ByCoils(bool value) => value || !unaskedPro ? value : null;
            return new SelectedDeviceCaps
            {
                hasAdaptiveTriggers = ByModel(hasAdaptiveTriggers),
                flydigiModel = unasked ? null : flydigiModel,
                hasLightbar = hasLightbar,
                lightbarIsDs4 = lightbarIsDs4,
                hasIndicatorLeds = hasIndicatorLeds,
                hasGuideLed = hasGuideLed,
                hasForceFeedback = hasForceFeedback,
                hasGyro = Unfilled(hasGyro),
                hasGyroRate = Unfilled(hasGyroRate),
                hasMouse = hasMouse,
                hasIrPointer = hasIrPointer,
                hasImpulseTriggers = Unfilled(hasImpulseTriggers),
                hasS2Mag = Unfilled(hasS2Mag),
                // SimulatedGyro.MissingAxes (SimulatedGyro.cs 29-32) with both
                // sensors present: None there is None for any sensors.
                simulatesGyro = found && SimulatedGyro.MissingAxes(selectedRow.VendorId, selectedRow.ProdId, true, true)
                        == SimulatedGyro.Axes.None
                    ? false : Unfilled(simulatesGyro),
                hasRumble = Unfilled(hasRumble),
                hasTouchpad = Unfilled(hasTouchpad),
                hasWheel = hasWheel,
                // A wheel PadForge's own writers do not drive has its card by
                // what its open device lists (WheelCenteringFacts.cs 52-59).
                hasGenericWheel = found && selectedRow.CapType == InputDeviceType.Driving && !hasWheel
                    ? Unfilled(hasGenericWheel) : hasGenericWheel,
                hasAudio = ByCoils(hasAudio),
                hasPeripheralHaptics = hasPeripheralHaptics,
                hasPeripheralLighting = hasPeripheralLighting,
                vendorLightingRow = vendorLightingRow,
                outputOnlyRow = outputOnlyRow,
                falconRow = falconRow != null,
                // The route of a haptic row is PeripheralRouteText.Haptics
                // (1261), which the model does not have.
                peripheralHapticsRoute = hasPeripheralHaptics ? null : string.Empty,
            };
        }
    }

    public partial class PadViewModel
    {
        /// <summary>The picked device's facts, replaced whole when one
        /// changes.</summary>
        public SelectedDeviceCaps SelectedDeviceCaps { get; private set; }

        /// <summary>Works the facts out again, as the page's SyncTabVisibility
        /// runs, and raises the change when one differs. The facts are display
        /// state, not a setting, so the change is raised inside the scope that
        /// keeps such writes from arming the settings sync (PadViewModel.cs
        /// 70-75, 81), as the list's own display writes are
        /// (PadViewModel.List.cs 260-263).</summary>
        internal void RefreshSelectedDeviceCaps()
        {
            var caps = new PadForge.Views.PadPage { DataContext = this }.SelectedDeviceCapsOf();
            if (caps == SelectedDeviceCaps) return;
            SelectedDeviceCaps = caps;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(SelectedDeviceCaps)); }
            finally { SuppressSettingsDirty = suppress; }
        }

        /// <summary>The page's own triggers for the device facts: a change of
        /// the picked device (PadPage.xaml.cs 4527-4535) and of the slot's
        /// device list (4786-4789), which the page subscribes when the pad
        /// becomes its DataContext (716-729), and the first working out, which
        /// the same change runs through ApplyViewMode (768, 941). The model's
        /// pick changes only through SelectFirstMappedDevice, which works them
        /// out itself. SyncTabVisibility's other callers run it for what the
        /// loop's locals do not read: the slot's type and profile (941, 4576,
        /// 4639), the config's lighting switches (4551, 4896) and the language
        /// (2406). One more runs it when the link pass publishes or SDL finds
        /// rumble after the open (604-621): the box runs no link pass, and its
        /// row has no open device for SDL to find rumble on.</summary>
        private void WireSelectedDeviceCaps()
        {
            PropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(SelectedMappedDevice))
                    RefreshSelectedDeviceCaps();
            };
            MappedDevices.CollectionChanged += (_, _) => RefreshSelectedDeviceCaps();
            RefreshSelectedDeviceCaps();
        }
    }
}
