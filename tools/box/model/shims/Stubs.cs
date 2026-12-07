// Stand-ins for PadForge types whose own files cannot compile for plain
// net10.0, because they use WPF, Windows Forms, WinRT or NAudio, or because
// they pull in large parts of the app the box's model never reaches. Each
// names the file that declares the real type. A member that the compiled
// files call but the model must never reach throws NotSupportedException,
// so a page message or a pass that reaches one fails, and the model logs it.
// Data members
// keep the real type's shape so the compiled files bind to them unchanged.
using System;
using System.Collections.Generic;

namespace PadForge.Services
{
    /// <summary>Services/SettingsService.cs line 9369 (the file imports WPF).
    /// SettingsManager keeps the saved profiles (SettingsManager.cs 39, 92)
    /// and compares their names (line 62), and ControllerDatabaseUse.cs
    /// 272-276 reads each profile's device entries. The two members are
    /// declared as at lines 9375 and 9423. ProfileEntry itself is copied
    /// unchanged (extracts.txt).</summary>
    public class ProfileData
    {
        public string Name { get; set; } = "New Profile";
        public ProfileEntry[] Entries { get; set; }
    }
}

namespace PadForge.Services
{
    /// <summary>Services/CursorControlService.cs line 402: the primary
    /// screen's size through user32 (GetSystemMetrics), for absolute pointer
    /// output on a Keyboard + Mouse slot (InputManager.Step3.UpdateOutputStates.cs
    /// 885, KeyboardMouseVirtualController.cs 511). The file also needs
    /// MacroItem.cs's cursor enums.</summary>
    public static class CursorControlService
    {
        public static bool TryGetPrimarySize(out int width, out int height)
            => throw new NotSupportedException("CursorControlService reads the Windows screen.");
    }
}

namespace PadForge.Common.Input.Peripherals
{
    /// <summary>Common/Input/Peripherals/PeripheralOutputs.cs: lights and
    /// haptics on keyboards and mice through their vendors' SDKs. SettingsManager
    /// calls it when a device's setting is removed (SettingsManager.cs 651-652).
    /// The link table and the output tests the pad page reads are copied
    /// (PeripheralOutputs.Links.cs in lines.json).</summary>
    internal static partial class PeripheralOutputs
    {
        public static void StopHaptics(Guid instanceGuid) => throw new NotSupportedException("PeripheralOutputs is not in the closure.");
        public static void ReleaseDevice(Guid instanceGuid) => throw new NotSupportedException("PeripheralOutputs is not in the closure.");
    }
}

namespace PadForge.ViewModels
{

    /// <summary>ViewModels/MacroItem.cs line 8024. Read by the steering
    /// lock feedback (InputManager.Step3.SteeringLockFeedback.cs 244).</summary>
    public enum MacroLightbarColorSource { Fixed = 0, RandomHue = 1, PaletteStep = 2 }

    /// <summary>ViewModels/MacroItem.cs line 8008. The steering lock's
    /// lightbar pulse sets it (InputManager.Step3.SteeringLockFeedback.cs
    /// 228).</summary>
    public enum MacroLightbarHoldMode { Reactive = 0, Sticky = 1 }

    /// <summary>ViewModels/MacroItem.cs, line 7119.</summary>
    public enum MacroTriggerMode
    {
        OnPress,
        OnRelease,
        WhileHeld,
        Always,
        CustomExpression,
        HoldForMs = 5,
        DoublePress = 6,
    }

    /// <summary>ViewModels/MacroItem.cs, line 8044, the first seven
    /// members.</summary>
    public enum MacroAxisTarget
    {
        None,
        LeftStickX,
        LeftStickY,
        RightStickX,
        RightStickY,
        LeftTrigger,
        RightTrigger,
    }

    /// <summary>ViewModels/MacroItem.cs. The file uses WPF types
    /// (System.Windows.Media.ImageSource, System.Windows.Threading.DispatcherTimer).
    /// The compiled Step 3 files read a slot's macros only to find the
    /// trigger inputs a macro consumes (InputManager.Step3.MappingSetEval.cs
    /// 1075-1150), and the box's slot has no macro.</summary>
    public class MacroItem
    {
        static NotSupportedException Out() => new("MacroItem is not in the closure.");
        public bool IsEnabled => throw Out();
        public bool ConsumeTriggerButtons => throw Out();
        public bool UsesRawTrigger => throw Out();
        public bool UsesDescriptorTrigger => throw Out();
        public bool UsesAxisTrigger => throw Out();
        public bool UsesPovTrigger => throw Out();
        public bool UsesGestureTrigger => throw Out();
        public MacroTriggerMode TriggerMode => throw Out();
        public Guid TriggerDeviceGuid => throw Out();
        public int[] TriggerRawButtons => throw Out();
        public IReadOnlyList<TriggerInputEntry> GetTriggerInputEntries() => throw Out();

        public sealed class TriggerInputEntry
        {
            public Guid DeviceGuid => throw Out();
            public int RawButton => throw Out();
            public PadForge.Engine.Data.MappingSource DescriptorSource => throw Out();
            public MacroAxisTarget AxisTarget => throw Out();
        }
    }
}

namespace PadForge.Common.Input
{
    /// <summary>Common/Input/UserEffectsDispatcher.cs: rumble, trigger
    /// effects and lights routed to the slot's physical devices. Left out
    /// because it pulls in the lighting and peripheral code. The model
    /// sends no feedback.</summary>
    internal sealed class UserEffectsDispatcher : IDisposable
    {
        public UserEffectsDispatcher(int padIndex, PadForge.ViewModels.DeviceSlotConfig config, bool startTimer = true)
            => throw new NotSupportedException("UserEffectsDispatcher is not in the closure.");

        public void ApplyOnce() => throw new NotSupportedException("UserEffectsDispatcher is not in the closure.");
        public void Rebind(PadForge.ViewModels.DeviceSlotConfig config) => throw new NotSupportedException("UserEffectsDispatcher is not in the closure.");
        public void Dispose() { }

        public static void NotifyExternalSubsystems(int padIndex, object payload)
            => throw new NotSupportedException("UserEffectsDispatcher is not in the closure.");

        public static void RequestPeripheralRefresh(int padIndex)
            => throw new NotSupportedException("UserEffectsDispatcher is not in the closure.");
    }

    /// <summary>Common/Input/DualSensePassthroughDispatcher.cs: forwards a
    /// game's DualSense effect reports to the physical pad through SDL. Left
    /// out with Ds5EffectSynthesizer.cs, which reads DeviceSlotConfig's
    /// lightbar and trigger types. Made only when a game's output reaches a
    /// virtual DualSense (HMaestroVirtualController.cs 1668-1672).</summary>
    internal sealed class DualSensePassthroughDispatcher : IDisposable
    {
        public DualSensePassthroughDispatcher(int padIndex)
            => throw new NotSupportedException("DualSensePassthroughDispatcher is not in the closure.");

        public void Start() { }
        public void SkipShutdownRelease() { }
        public void Dispose() { }
        public void Enqueue(byte reportId, ReadOnlySpan<byte> payload) { }
        public void EnqueueFeature(byte reportId, ReadOnlySpan<byte> payload) { }
    }

    /// <summary>Common/Input/AnalogKeyboardHid.cs line 444: an overlapped
    /// HID channel through kernel32 and hid.dll. BlissBoxPort opens one to
    /// talk to a Bliss-Box adapter (BlissBoxPort.cs 100, 132, 181-215). The
    /// file also carries protocol notes from HallJoy, an AGPL project, so it
    /// stays out of the closure.</summary>
    internal sealed class AnalogKeyboardHidChannel : IDisposable
    {
        static NotSupportedException Out() => new("AnalogKeyboardHidChannel is Windows-only.");
        internal static AnalogKeyboardHidChannel OpenShared(string path) => throw Out();
        public int FeatureLength => throw Out();
        public bool SetFeature(byte[] report) => throw Out();
        public bool SetFeature(byte[] report, int timeoutMs) => throw Out();
        public int GetFeature(byte[] buffer) => throw Out();
        internal void Close() => throw Out();
        public void Dispose() { }
    }

    /// <summary>Common/Input/ProgramInputGate.cs line 46: holds synthetic
    /// keys and pointer back while a program of higher integrity has the
    /// foreground window or the pointer. It reads that through user32 and
    /// advapi32 (6 P/Invokes there, 6 more in Common/ProcessIntegrity.cs, 5 in
    /// Common/Input/ProcessPresence.cs). Only the Keyboard + Mouse output
    /// calls it (KeyboardMouseVirtualController.cs 536, 717, KbmHidDevices.cs
    /// 463-471, 819-836).</summary>
    internal static class ProgramInputGate
    {
        static NotSupportedException Out() => new("ProgramInputGate reads Windows process integrity.");
        internal static bool HoldsKeys() => throw Out();
        internal static bool HoldsButtons() => throw Out();
        internal static bool HoldsKeys(OutputCause cause) => throw Out();
        internal static void NoteHeld(OutputCause cause) => throw Out();
    }

    // ── Windows MIDI transports ──────────────────────────────────────────
    // MidiVirtualController makes its backend from one of these
    // (MidiVirtualController.cs 1652-1659). Each is Windows-only: the in-box
    // and App SDK backends are WinRT projections of Windows MIDI Services,
    // the legacy one is NAudio over WinMM.

    /// <summary>Common/Input/MidiBackendInBox.cs (WinRT Windows.Devices.Midi2).</summary>
    internal sealed class MidiBackendInBox : IMidiBackend
    {
        static NotSupportedException Out() => new("Windows MIDI Services is Windows-only.");
        public MidiApiKind Kind => throw Out();
        public bool Start() => throw Out();
        public void Stop(bool skipDispose) => throw Out();
        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex) => throw Out();
        public IMidiInputSession CreateInputSession(string name) => throw Out();
        public List<(string Id, string Name)> EnumerateNormalEndpoints() => throw Out();
    }

    /// <summary>Common/Input/MidiBackendAppSdk.cs (Microsoft.Windows.Devices.Midi2).</summary>
    internal sealed class MidiBackendAppSdk : IMidiBackend
    {
        static NotSupportedException Out() => new("Windows MIDI Services is Windows-only.");
        public MidiApiKind Kind => throw Out();
        public bool Start() => throw Out();
        public void Stop(bool skipDispose) => throw Out();
        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex) => throw Out();
        public IMidiInputSession CreateInputSession(string name) => throw Out();
        public List<(string Id, string Name)> EnumerateNormalEndpoints() => throw Out();
    }

    /// <summary>Common/Input/MidiBackendLegacy.cs (NAudio over WinMM).</summary>
    internal sealed class MidiBackendLegacy : IMidiBackend
    {
        static NotSupportedException Out() => new("The legacy MIDI API is Windows-only.");
        public MidiApiKind Kind => throw Out();
        public bool Start() => throw Out();
        public void Stop(bool skipDispose) => throw Out();
        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex) => throw Out();
        public IMidiInputSession CreateInputSession(string name) => throw Out();
        public List<(string Id, string Name)> EnumerateNormalEndpoints() => throw Out();
        internal IMidiVirtualEndpoint OpenOutputPort(string portKey) => throw Out();
    }

    /// <summary>Common/Input/MidiBackendLegacy.cs line 10.</summary>
    internal enum MidiPortProblem { NotPicked, NotConnected, InUse, DidNotOpen }

    /// <summary>Common/Input/MidiBackendLegacy.cs line 29.</summary>
    internal class MidiPortException : InvalidOperationException
    {
        internal MidiPortException(MidiPortProblem problem, string portKey, string message) : base(message)
        {
            Problem = problem;
        }

        internal MidiPortProblem Problem { get; }
    }

    /// <summary>Common/Input/MidiInputDevice.cs line 473 (WinRT).</summary>
    internal static class MidiInputRuntime
    {
        public static void Shutdown() => throw new NotSupportedException("MIDI input is WinRT.");
    }
}

namespace PadForge.Common.Recording
{
    /// <summary>Common/Recording/RecordingTaps.cs line 19: the problem
    /// recorder's tap on what a game writes to a virtual controller. It
    /// writes through Services/ProblemRecorder, which the closure leaves out.
    /// HMaestroVirtualController calls it only for an output report a host
    /// sends (HMaestroVirtualController.cs 1909), and the model makes no
    /// virtual controller.</summary>
    internal static class RecordingTaps
    {
        internal static void GameReport(int slot, HIDMaestro.HMOutputSource source, byte reportId, ReadOnlySpan<byte> data)
            => throw new NotSupportedException("The problem recorder is not in the closure.");
    }
}

namespace PadForge.Common
{
    /// <summary>Common/DriverInstaller.cs (registry, Windows installers).</summary>
    public sealed class InstallerFailedException : Exception
    {
        public bool OutcomeUnknown => throw new NotSupportedException("DriverInstaller is Windows-only.");
    }

    /// <summary>Common/DriverInstaller.cs line 75, the two members the MIDI
    /// files name.</summary>
    public enum DriverCheckFailure { MidiReleaseTimedOut, MidiReleaseTimedOutOnDriver }

    /// <summary>Common/DriverInstaller.cs line 182.</summary>
    public sealed class DriverCheckException : Exception
    {
        public DriverCheckException(DriverCheckFailure failure, string message, string detail = null, string output = null)
            : base(message) { }
    }

    /// <summary>Common/DriverInstaller.cs line 849.</summary>
    internal static class DriverInstaller
    {
        public static bool IsMidiRuntimeInstalled() => throw new NotSupportedException("DriverInstaller is Windows-only.");
    }
}
