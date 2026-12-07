// Where PadForge's compiled files call into code the box leaves out, each cut
// at the call so PadForge behaves as it does when that device or feature is
// absent. No member here does PadForge's work: each answers "none", "off" or
// "not available", or throws NotSupportedException where PadForge reaches it
// only after a device of that kind was found, which on the box never
// happens. Each type names the file it stands at and why that file stays
// out.
using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Engine;

namespace BoxModel
{
    /// <summary>The device interface for a device the box never opens: every
    /// member throws, since no instance is ever made.</summary>
    public abstract class HeldDevice : ISdlInputDevice
    {
        protected static NotSupportedException Held(string what) => new($"{what} is left out of the box.");
        public uint SdlInstanceId => throw Held(GetType().Name);
        public string Name => throw Held(GetType().Name);
        public int NumAxes => throw Held(GetType().Name);
        public int NumButtons => throw Held(GetType().Name);
        public int RawButtonCount => throw Held(GetType().Name);
        public int NumHats => throw Held(GetType().Name);
        public int[] SupportedButtonIndices => throw Held(GetType().Name);
        public IntPtr GamepadHandle => throw Held(GetType().Name);
        public bool HasRumble => throw Held(GetType().Name);
        public bool HasRumbleTriggers => throw Held(GetType().Name);
        public bool HasHaptic => throw Held(GetType().Name);
        public bool HasGyro => throw Held(GetType().Name);
        public bool HasAccel => throw Held(GetType().Name);
        public bool HasTouchpad => throw Held(GetType().Name);
        public HapticEffectStrategy HapticStrategy => throw Held(GetType().Name);
        public IntPtr HapticHandle => throw Held(GetType().Name);
        public uint HapticFeatures => throw Held(GetType().Name);
        public int NumHapticAxes => throw Held(GetType().Name);
        public bool IsAttached => throw Held(GetType().Name);
        public ushort VendorId => throw Held(GetType().Name);
        public ushort ProductId => throw Held(GetType().Name);
        public Guid InstanceGuid => throw Held(GetType().Name);
        public Guid ProductGuid => throw Held(GetType().Name);
        public string DevicePath => throw Held(GetType().Name);
        public string SerialNumber => throw Held(GetType().Name);
        public string SdlGuid => throw Held(GetType().Name);
        public CustomInputState GetCurrentState(bool forceRaw = false) => throw Held(GetType().Name);
        public DeviceObjectItem[] GetDeviceObjects() => throw Held(GetType().Name);
        public int GetInputDeviceType() => throw Held(GetType().Name);
        public bool SetRumble(ushort low, ushort high, uint durationMs = uint.MaxValue) => throw Held(GetType().Name);
        public bool StopRumble() => throw Held(GetType().Name);
        public void Dispose() { }
    }
}

namespace PadForge.Common.Input
{
    /// <summary>AnalogKeyboardDevice.cs, left out: it ports HallJoy's
    /// keyboard routes, and HallJoy is AGPL-3.0.</summary>
    internal sealed class AnalogKeyboardDevice : BoxModel.HeldDevice
    {
        /// <summary>AnalogKeyboardOpenResult's callers reach this only for a
        /// candidate, and the box enumerates none (AnalogKeyboardHidRuntime).</summary>
        public AnalogKeyboardDevice(AnalogKeyboardCandidate candidate) =>
            throw new NotSupportedException("HallJoy's keyboard routes are AGPL-3.0 and not on the box.");

        public string HidPath => throw new NotSupportedException();
        public string CompanionPath => throw new NotSupportedException();
        public string IdentityKey => throw new NotSupportedException();
        public string Protocol => throw new NotSupportedException();
        public bool SynapseRunning => throw new NotSupportedException();
        public bool NeedsSynapse => throw new NotSupportedException();
        public long ReportCount => throw new NotSupportedException();
        public bool RegistersOnFirstReport => throw new NotSupportedException();
        public int RetryAfterMs => throw new NotSupportedException();
        public string[] RetryRouteIds => throw new NotSupportedException();
        public string ClaimRouteId => throw new NotSupportedException();
        public AnalogKeyboardCandidate Candidate => throw new NotSupportedException();
        public int ReconnectMs => throw new NotSupportedException();

        /// <summary>AnalogKeyboardDevice.cs 156: the longest stop of an open
        /// keyboard. The box opens none.</summary>
        public static int LongestStopMs => 0;

        public AnalogKeyboardOpenResult Open(string claimedRouteId = null, IReadOnlyCollection<string> retryRouteIds = null) =>
            throw new NotSupportedException();

        public void PublishKeyOrder() => throw new NotSupportedException();
    }

    /// <summary>AnalogKeyboardDevice.cs 14-20.</summary>
    internal enum AnalogKeyboardOpenResult
    {
        Opened,
        Busy,
        NotSupported,
        RetryLater,
    }

    /// <summary>AnalogKeyboardHid.cs 59: the box enumerates no analog
    /// keyboard, since the routes are HallJoy's.</summary>
    internal static class AnalogKeyboardHidRuntime
    {
        internal static List<AnalogKeyboardCandidate> Enumerate() => new();

        // AnalogKeyboardHid.cs 223, 376 and 419: the helpers other PadForge
        // files borrow to read a HID interface's path, its container and its
        // maker. They are HallJoy's file's (AGPL-3.0). Each is reached only
        // after Windows' SetupAPI or CreateFile has opened a device, which the
        // box cannot do.
        internal static string GetInterfacePath(IntPtr set, ref PadForge.Common.Input.SonyHeadsetHid.SP_DEVICE_INTERFACE_DATA iface, out uint devInst) =>
            throw new NotSupportedException(Held);

        internal static string ContainerId(uint devInst) => throw new NotSupportedException(Held);

        internal static bool HidD_GetManufacturerString(Microsoft.Win32.SafeHandles.SafeFileHandle handle, byte[] buffer, uint bufferLength) =>
            throw new NotSupportedException(Held);

        private const string Held = "AnalogKeyboardHid.cs is AGPL-3.0 (HallJoy) and not on the box.";
    }

    /// <summary>AnalogKeyboardHid.cs, left out: it carries HallJoy's
    /// protocol notes (AGPL-3.0).</summary>
    internal sealed class AnalogKeyboardCandidate
    {
        public string Name = string.Empty;
        public string IdentityKey = string.Empty;
        public string Path => throw new NotSupportedException();
        public ushort VendorId => throw new NotSupportedException();
        public ushort ProductId => throw new NotSupportedException();
    }

    /// <summary>AnalogKeyboardHid.cs, left out with AnalogKeyboardCandidate.</summary>
    internal sealed class AnalogKeyboardHidChannel : IDisposable
    {
        /// <summary>Null, as AnalogKeyboardHid.cs 570 gives when the
        /// collection cannot be opened. BlissBoxPort, PadForge's own, opens
        /// its adapters through this channel, so on the box it finds none
        /// open.</summary>
        internal static AnalogKeyboardHidChannel OpenShared(string path) => null;

        public int FeatureLength => throw new NotSupportedException();
        public bool SetFeature(byte[] report) => throw new NotSupportedException();
        public bool SetFeature(byte[] report, int timeoutMs) => throw new NotSupportedException();
        public int GetFeature(byte[] buffer) => throw new NotSupportedException();
        internal void Close() { }
        public void Dispose() { }
    }

    /// <summary>SystemMotionDevice.cs, left out: it reads the PC's own
    /// motion sensors through WinRT (Windows.Devices.Sensors).</summary>
    internal sealed class SystemMotionDevice : BoxModel.HeldDevice
    {
        /// <summary>SystemMotionDevice.cs 58: the PC has motion sensors. The
        /// box reads none through WinRT.</summary>
        internal static bool IsAvailable() => false;

        public SystemMotionDevice(PadForge.Engine.Common.MachineIdentity machine) =>
            throw new NotSupportedException("Windows.Devices.Sensors is not on the box.");

        public bool Open() => throw new NotSupportedException();
    }
}

namespace PadForge.Services
{
    /// <summary>SensaHapticsService.cs, left out: it drives Interhaptics,
    /// whose library exists for Windows alone.</summary>
    public enum SensaServiceState
    {
        Stopped,
        WaitingForRuntime,
        Active,
        Unsupported,
    }

    /// <summary>SensaHapticsService.cs, left out with SensaServiceState. The
    /// box finds no Interhaptics runtime, so the service never starts.</summary>
    public sealed class SensaHapticsService : IDisposable
    {
        public event Action<SensaServiceState> StateChanged { add { } remove { } }

        /// <summary>SensaHapticsService.cs 198-200.</summary>
        internal static readonly string[] RuntimeKeys = { @"SOFTWARE\InterHaptics\Razer", @"SOFTWARE\Razer\InterHaptics" };
        internal const string RuntimeName = "RzInterHaptics.dll";

        /// <summary>Null, as SensaHapticsService.cs 213-236 gives when no
        /// runtime is installed.</summary>
        internal static string RuntimePath() => null;

        internal bool WorkerAlive => false;

        public void Start() { }

        public bool WaitForSilence(int waitMs) => true;

        public void Dispose() { }
    }
}

namespace PadForge.Models3D
{
    /// <summary>Models3D/LiveModel.cs, left out: Models3D overlaps Handheld
    /// Companion (CC BY-NC-SA 4.0).</summary>
    public sealed class LiveModel
    {
        internal System.Windows.Int32Rect Cut { get; set; }

        internal ulong ButtonsFor(string profileId) => 0;
    }

    /// <summary>Models3D/LiveModel.cs, left out with LiveModel.</summary>
    internal sealed class LiveModelInstance
    {
    }

    /// <summary>Models3D/ControllerPose.cs, left out with LiveModel.</summary>
    internal static class ControllerPose
    {
    }

    /// <summary>Models3D/ControllerStill.cs, left out with LiveModel.</summary>
    internal static class ControllerStill
    {
        /// <summary>Null, as ControllerStill.cs 31-36 gives for a family that
        /// lists no finish. The box has no model.</summary>
        internal static string FinishFor(string family, string chosen) => null;

        /// <summary>No picture: the models are not on the box.</summary>
        internal static System.Windows.Media.Imaging.BitmapSource Render(string family, string finish) => null;

        /// <summary>ControllerStill.cs 71-72, 133-150: nothing for a picture
        /// this class did not draw, and on the box it draws none.</summary>
        internal static LiveModel LiveModelOf(System.Windows.Media.Imaging.BitmapSource still) => null;

        internal static IReadOnlyList<string> ExtraRolesOf(System.Windows.Media.Imaging.BitmapSource still) => Array.Empty<string>();

        internal static IReadOnlyList<PadForge.Common.StillMark> MarksOf(System.Windows.Media.Imaging.BitmapSource still) =>
            PadForge.Common.StillMarks.None;
    }

    /// <summary>Models3D/ModelGlow.cs, left out with LiveModel.</summary>
    internal static class ModelGlow
    {
    }
}

namespace PadForge.Common.Input
{
    /// <summary>MidiBackendAppSdk.cs, left out: it calls the Windows MIDI
    /// Services App SDK (Microsoft.Windows.Devices.Midi2). It answers as
    /// that file does under its own seam OffLimitsForTest (28-34), as a
    /// service that refuses: no start, no virtual device, no session, no
    /// endpoints. IMidiBackend's defaults answer the endpoint watch
    /// (MidiBackend.cs 87-105).</summary>
    internal sealed class MidiBackendAppSdk : IMidiBackend
    {
        public MidiApiKind Kind => MidiApiKind.AppSdk;
        public bool Start() => false;
        public void Stop(bool skipDispose) { }
        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex) =>
            throw new InvalidOperationException("Windows MIDI Services is not on the box.");
        public IMidiInputSession CreateInputSession(string name) => null;
        public List<(string Id, string Name)> EnumerateNormalEndpoints() => new();
    }

    /// <summary>MidiBackendInBox.cs, left out: it calls Windows' in-box
    /// Windows.Devices.Midi2. It answers as MidiBackendAppSdk above, the
    /// answers of that file's OffLimitsForTest seam (34, 91, 102, 307).</summary>
    internal sealed class MidiBackendInBox : IMidiBackend
    {
        public MidiApiKind Kind => MidiApiKind.InBox;
        public bool Start() => false;
        public void Stop(bool skipDispose) { }
        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex) =>
            throw new InvalidOperationException("Windows MIDI Services is not on the box.");
        public IMidiInputSession CreateInputSession(string name) => null;
        public List<(string Id, string Name)> EnumerateNormalEndpoints() => new();
    }

    /// <summary>BluetoothFirmwareService.cs, left out: it reads a pad's
    /// firmware revision through Windows.Devices.Bluetooth (WinRT). It
    /// answers as that file does for a pad it cannot read, with null
    /// (TryGet, 80).</summary>
    internal static class BluetoothFirmwareService
    {
        public static string TryGet(SdlDeviceWrapper sdl) => null;
    }
}

namespace PadForge.Common.Input.ScreenColor
{
    /// <summary>ScreenColor/WindowsCaptureGrabber.cs, left out: it reads the
    /// screen through Windows.Graphics.Capture. It throws what that file
    /// throws when the API is absent (131-132), which ScreenColorSource's
    /// FirstThatRuns passes on (ScreenColorSource.cs 537-548).</summary>
    internal sealed class WindowsCaptureGrabber : IScreenGrabber
    {
        public WindowsCaptureGrabber(string display) =>
            throw new ScreenGrabberUnavailable("Windows.Graphics.Capture is not on this Windows.");
        public string Kind => "Windows.Graphics.Capture";
        public long LastWorkMs => 0;
        public string Output => null;
        public ScreenGrabResult Grab(int timeoutMs, out ScreenFrame frame) { frame = null; return default; }
        public void Dispose() { }
    }
}

namespace PadForge.Common.Input.OnScreenKeyboard
{
    /// <summary>OnScreenKeyboard/OskTextFocusWatcher.cs, left out: it
    /// watches the PC's keyboard focus through UI Automation. The box has
    /// no desktop, so no text box has focus and the watcher reports
    /// nothing.</summary>
    internal sealed class OskTextFocusWatcher : IDisposable
    {
        public OskTextFocusWatcher(Func<bool> wanted, Action<bool> report, WaitHandle wantChanged) { }
        public void Dispose() { }
    }

    /// <summary>OnScreenKeyboard/OskPredictor.cs, left out: it asks
    /// Windows.Data.Text for word predictions. It answers as that file
    /// does before a prediction is ready: TryTake has none (44).</summary>
    internal sealed class OskPredictor
    {
        public void Request(string language, string word, string previous, int version) { }
        public bool TryTake(out int version, out string[] words)
        {
            version = 0;
            words = null;
            return false;
        }
    }
}

namespace PadForge.Views
{
    /// <summary>Views/TouchpadOverlay.xaml.cs, a WPF window: on the box it
    /// opens nothing.</summary>
    public partial class TouchpadOverlay : System.Windows.Window
    {
        public event Action PositionChanged { add { } remove { } }

        /// <summary>TouchpadOverlay.xaml.cs 354-357, as PadForge places it.</summary>
        public void EnsureOnScreen(int preferredMonitor) => OverlayPlacement.EnsureOnScreen(this, preferredMonitor);

        public int GetCurrentMonitor() => OverlayPlacement.GetCurrentMonitor(this);

        public void SetSurfaceOpacity(double opacity) { }

        /// <summary>No finger: the box shows no overlay to touch.</summary>
        public TouchpadInputState GetMultiFingerState(out bool click)
        {
            click = false;
            return default;
        }
    }

    /// <summary>Views/ShiftLayerFlyout.xaml.cs, a WPF window: on the box it
    /// opens nothing.</summary>
    public partial class ShiftLayerFlyout : System.Windows.Window
    {
        /// <summary>ShiftLayerFlyout.xaml.cs 68-72.</summary>
        internal PadForge.Services.OverlayOutput Output { get; set; } = PadForge.Services.OverlayOutput.Window;
        internal PadForge.Services.RtssLines Rtss { get; set; }

        public void ShowLayer(string layerName, string colorHex, string icon) { }

        /// <summary>False: no flyout is up on the box.</summary>
        public bool KeepAlive() => false;

        public void HideFlyout() { }

        internal void FollowOutput(PadForge.Services.OverlayOutput output) { }
    }

    /// <summary>Views/MenuOverlayWindow.xaml.cs, a WPF window: on the box it
    /// opens nothing.</summary>
    public partial class MenuOverlayWindow : System.Windows.Window
    {
        public void UpdateFromSnapshot(PadForge.Common.Input.InputManager.MenuOverlayState snap) { }
    }

    /// <summary>Views/ProfileSwitchOverlay.xaml.cs, a WPF window: on the box
    /// it opens nothing.</summary>
    public partial class ProfileSwitchOverlay : System.Windows.Window
    {
        /// <summary>ProfileSwitchOverlay.xaml.cs 56-67.</summary>
        internal TimeSpan Duration { get; set; } = TimeSpan.FromSeconds(PadForge.ViewModels.DashboardViewModel.OverlayDurationStart);
        internal PadForge.Services.OverlayOutput Output { get; set; } = PadForge.Services.OverlayOutput.Window;
        internal PadForge.Services.RtssLines Rtss { get; set; }

        /// <summary>Nothing is up on the box (99-102).</summary>
        public bool IsUp => false;
        public bool IsShowingDeviceOverlay => false;

        public Func<bool> CheckAnyOffline { get; set; }
        public Func<(bool anyInitializing, bool allReady)> CheckInitState { get; set; }

        public void StopTimers() { }
        internal void FollowOutput(PadForge.Services.OverlayOutput output) { }
        public void ShowVCsToggle(bool enabled) { }
        public void ShowDeviceOverlay(string text, bool connected, string kindGlyph = null, System.Windows.Media.Geometry kindShape = null) { }
        public void UpdateDeviceOverlay(string text, bool connected, bool restartTime) { }
        public void ShowProfileName(string profileName) { }
    }

    /// <summary>Views/ManageProfilesDialog.xaml.cs, a WPF dialog: on the box
    /// it opens nothing.</summary>
    public partial class ManageProfilesDialog : System.Windows.Window
    {
        /// <summary>ManageProfilesDialog.xaml.cs 20-31, as PadForge declares
        /// it: the row the settings service builds for the dialog's list
        /// (SettingsService.GetUserProfileRows, SettingsService.cs
        /// 6724-6747).</summary>
        public sealed class ImportedProfileRow
        {
            public string Id { get; init; }
            public string Name { get; init; }
            public string Problem { get; init; }
            public override string ToString() => Name;
        }
    }

    /// <summary>Views/PadPage.xaml.cs, the pad page's WPF view: on the box
    /// the page is the browser's (web/pages/pad.js).</summary>
    public partial class PadPage : System.Windows.Controls.UserControl
    {
        /// <summary>PadPage.xaml.cs 83-88: the services the page reads.</summary>
        public static PadForge.Services.RecorderService Recorder { get; set; }
        public static PadForge.Services.InputService InputService { get; set; }

        internal bool ReadingForSearch { get; set; }

        /// <summary>The box draws no WPF pad page, so no tab or section of it
        /// shows (1562, 2411-2418).</summary>
        internal bool IsTabAvailable(int tab) => false;
        internal string SectionName(int section) => null;
        internal bool IsSectionShown(int section) => false;
    }

    /// <summary>Views/ControllerModelView.xaml.cs, left out: PadForge's
    /// relicensing inventory of 2026-10-26 lists it with Models3D as
    /// Handheld Companion's code (CC BY-NC-SA 4.0). Its button table
    /// (644-723) goes with it, so a Home card's picture reads no
    /// button.</summary>
    public partial class ControllerModelView : System.Windows.Controls.UserControl
    {
        internal static bool TryReadButton(PadForge.ViewModels.PadViewModel vm, string role, out bool held)
        {
            held = false;
            return false;
        }

        internal static IReadOnlyList<string> ButtonRoles => Array.Empty<string>();

        internal static ulong HeldButtons(PadForge.ViewModels.PadViewModel vm) => 0;
    }

    /// <summary>Views/ControllerModel2DView.xaml.cs, a WPF view: on the box
    /// the page draws the 2D pictures (web/). StickTouchOpacity is copied
    /// from it (lines.json).</summary>
    public partial class ControllerModel2DView : System.Windows.Controls.UserControl
    {
    }

    /// <summary>Views/ScreenOverlay.xaml.cs, a WPF window that shows a
    /// keyboard screen on the PC's desktop: on the box it opens nothing,
    /// so no window of the box's is ever above another (191-222).</summary>
    public partial class ScreenOverlay : System.Windows.Window
    {
        public event Action PositionChanged { add { } remove { } }
        public event Action<System.Windows.Vector, bool> PanDragged { add { } remove { } }

        internal void ShowContent(PadForge.Services.ScreenOverlayContent content) { }
        internal void SetContentOpacity(double opacity) { }
        internal bool InGesture => false;
        internal void SetArranging(bool arranging) { }
        internal void KeepOnTop() { }
        internal void KeepOnTop(Func<IntPtr, bool> isOurs) { }

        internal static bool IsOurWindow(IntPtr hwnd) => false;

        internal static void KeepAboveOthers(IntPtr hwnd, Func<IntPtr, bool> isOurs) { }
    }

    /// <summary>Views/OnScreenKeyboardWindow.xaml.cs, a WPF window: on the
    /// box it opens nothing. Its scale range is copied from it
    /// (lines.json).</summary>
    public partial class OnScreenKeyboardWindow : System.Windows.Window
    {
        internal OnScreenKeyboardWindow(Action<PadForge.Common.Input.OskCommand> post, Action<int, int> moved, Action<int> resized) { }

        public void HideKeyboard() { }

        public void UpdateFromView(PadForge.Common.Input.OnScreenKeyboard.OskView view, PadForge.Engine.Menus.MenuDefinitionEntry menu, Func<string, string, string> describe) { }
    }

    /// <summary>Views/RemoteLinkPairDialog.xaml.cs, a WPF dialog that asks
    /// the user to compare a Remote Link pairing code: on the box it opens
    /// nothing, and ShowDialog answers as a closed dialog.</summary>
    public partial class RemoteLinkPairDialog : System.Windows.Window
    {
        public RemoteLinkPairDialog(string sas, string peerFingerprintHex) { }

        /// <summary>RemoteLinkPairDialog.xaml.cs 25-26: the dialog's boxes,
        /// unchecked, since it never opens.</summary>
        public bool GamepadOnly => false;
        public bool AllowRemoteAssignments => false;
    }
}
