// Members of PadForge's InputManager that the compiled files name but whose
// own files are not in the closure. Data members are declared as PadForge
// declares them, with the file and line, and methods with a body worth
// keeping are copied from PadForge by line range (lines.json). A method
// the model must never reach throws NotSupportedException, so a page
// message or a pass that reaches one fails, and the model logs it.
//
// The methods here that a pass of Step 3 reaches are the read gate's late
// check and the quiet-slot skip, each written as PadForge runs it when that
// feature has nothing to do. The persona notes
// (HMaestroVirtualController.Connect, lines 525-535) keep nothing, since
// the box has no host controller of usbip-win2's to watch.
using System;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;

namespace PadForge.Common.Input
{
    public partial class InputManager
    {
        static NotSupportedException Out(string where) => new($"{where} is not in the closure.");

        // ── InputManager.cs ──
        /// <summary>InputManager.cs line 119.</summary>
        public const int MaxPads = 16;
        /// <summary>InputManager.cs line 265. The poll loop's focus check sets
        /// it (lines 4631 and 4639), and the box runs no such check, so it
        /// stays false.</summary>
        private bool _focusSuspended;
        /// <summary>InputManager.cs line 280.</summary>
        private UserSetting[] _settingSnapshotBuffer = new UserSetting[16];
        /// <summary>InputManager.cs line 286.</summary>
        private UserSetting[] _padIndexBuffer = new UserSetting[64];
        /// <summary>InputManager.cs line 293.</summary>
        public Gamepad[] CombinedOutputStates { get; } = new Gamepad[MaxPads];
        /// <summary>InputManager.cs line 299.</summary>
        public RawHidState[] CombinedRawHidStates { get; } = new RawHidState[MaxPads];
        /// <summary>InputManager.cs line 305.</summary>
        public MidiRawState[] CombinedMidiRawStates { get; } = new MidiRawState[MaxPads];
        /// <summary>InputManager.cs line 311.</summary>
        public KbmRawState[] CombinedKbmRawStates { get; } = new KbmRawState[MaxPads];
        /// <summary>InputManager.cs line 312.</summary>
        public VrRawState[] CombinedVrRawStates { get; } = new VrRawState[MaxPads];
        /// <summary>InputManager.cs line 318.</summary>
        public TouchpadState[] CombinedTouchpadStates { get; } = new TouchpadState[MaxPads];
        /// <summary>InputManager.cs line 326.</summary>
        public bool[] SlotRawTouchpadClick { get; } = new bool[MaxPads];
        // SlotCarriesTouchpad (lines 328-336) is copied (lines.json).
        /// <summary>InputManager.cs lines 564-565.</summary>
        public MacroRumbleOverride[] MacroRumbleOverrides { get; }
            = InitMacroRumbleOverrides();
        /// <summary>InputManager.cs lines 586-587.</summary>
        public MacroRumbleOverride[] SteeringTrigVibOverrides { get; }
            = InitMacroRumbleOverrides();
        /// <summary>InputManager.cs lines 588-593.</summary>
        private static MacroRumbleOverride[] InitMacroRumbleOverrides()
        {
            var arr = new MacroRumbleOverride[MaxPads];
            for (int i = 0; i < arr.Length; i++) arr[i] = new MacroRumbleOverride();
            return arr;
        }
        /// <summary>InputManager.cs line 667.</summary>
        public Guid[] SelectedDeviceGuids { get; } = new Guid[MaxPads];
        /// <summary>InputManager.cs line 673.</summary>
        public MotionSnapshot[] MotionSnapshots { get; } = new MotionSnapshot[MaxPads];
        /// <summary>InputManager.cs line 677.</summary>
        internal MotionSnapshot[] DsuMotionSnapshots { get; } = new MotionSnapshot[DsuMotionServer.MaxSlots];
        /// <summary>InputManager.cs line 685.</summary>
        public int[] BatteryPercents { get; } = new int[MaxPads];
        /// <summary>InputManager.cs line 688.</summary>
        public bool[] BatteryCharging { get; } = new bool[MaxPads];
        /// <summary>InputManager.cs line 696.</summary>
        public ulong[] Ds5StatusBytes { get; } = new ulong[MaxPads];
        /// <summary>InputManager.cs line 853.</summary>
        private long _sonyFrameCounter;
        /// <summary>InputManager.cs line 858.</summary>
        private long _deckFrameCounter;
        /// <summary>InputManager.cs line 859.</summary>
        private readonly byte[] _deckReportScratch = new byte[ValveReportPackers.MaxReportSize];
        /// <summary>InputManager.cs line 863.</summary>
        private readonly byte[] _sinputReportScratch = new byte[SInputReportPacker.ReportSize];
        /// <summary>InputManager.cs line 868.</summary>
        private readonly byte[] _extendedReportScratch = new byte[ExtendedReportPacker.MaxReportSize];
        /// <summary>InputManager.cs line 891.</summary>
        public Guid[] TestRumbleTargetGuid { get; } = new Guid[MaxPads];
        // ErrorOccurred (lines 993-996) and the error reports RaiseDeviceError,
        // RaiseSlotError, RaiseEngineError and RaiseError (lines 4858-4889)
        // are copied (lines.json).

        // ── InputManager.Step1.UpdateDevices.cs ──
        // FindFirstDeviceByInstanceGuid (lines 1147-1167) is copied (lines.json).
        private void NeutralizeOutputStates(UserSetting us) => throw Out("InputManager.NeutralizeOutputStates");

        // ── InputManager.Step1.UsbipVhciGuard.cs ──
        /// <summary>Lines 212-213, as PadForge writes them.</summary>
        internal static void NotePersonaLive(object owner, ushort vendorId, ushort productId)
            => NotePersonaLive(owner, vendorId, productId, productId);
        /// <summary>Line 219. Records a live USB/IP persona for the guard
        /// that watches usbip-win2's host controller on Windows. The box has
        /// no such host controller, so nothing is recorded.</summary>
        internal static void NotePersonaLive(object owner, ushort vendorId, ushort productId, ushort hidProductId) { }
        /// <summary>Line 240, the twin of NotePersonaLive.</summary>
        internal static void NotePersonaRetired(object owner) { }

        // ── InputManager.ReadGate.cs ──
        /// <summary>ReadGate.cs line 570. It returns at once while the read
        /// gate has no device's reads paused (line 572, LateCheckIdle at
        /// line 480). Only Step 2's gate pauses a read, and the box runs no
        /// Step 2 gate, so no read is ever paused.</summary>
        private void CheckReadGateLate() { }
        /// <summary>ReadGate.cs line 158. A writer of the pad settings calls
        /// it after an in-place write. It returns while no read plan is in
        /// force (lines 161-162), and the box has none, so it does
        /// nothing. The test counter it bumps first (line 160) is left
        /// out.</summary>
        internal static void NamesWritten() { }

        // ── InputManager.SlotQuiet.cs ──
        /// <summary>SlotQuiet.cs line 138.</summary>
        private readonly bool[] _slotSkip = new bool[MaxPads];
        private bool SlotShadow => throw Out("InputManager.SlotShadow");
        /// <summary>SlotQuiet.cs lines 462-471 with the skip off
        /// (PADFORGE_POLL_QUIET=0, line 49, so SlotQuietActs returns false
        /// at line 153): every slot's flag is cleared and no slot state is
        /// made. Step 3 then runs every slot's rows, and the other
        /// quiet-slot members are never reached.</summary>
        private void PrepareSlotSkips(int settingsCount) => Array.Clear(_slotSkip);
        /// <summary>SlotQuiet.cs lines 548-553: with no slot state made,
        /// every slot is passed over.</summary>
        private void FinishSlotSkips(int settingsCount) { }
        private void KeepForShadow(UserSetting us) => throw Out("InputManager.KeepForShadow");
        private bool StillSkips(UserSetting us) => throw Out("InputManager.StillSkips");

        // ── InputManager.Step5.VirtualDevices.cs ──
        /// <summary>Step5 line 372.</summary>
        public VirtualControllerType[] SlotControllerTypes { get; } = new VirtualControllerType[MaxPads];
        /// <summary>Step5 line 381.</summary>
        public string[] SlotProfileIds { get; } = new string[MaxPads];
        /// <summary>Step5 line 389.</summary>
        internal CustomControllerLayout[] SlotCustomLayouts { get; } = new CustomControllerLayout[MaxPads];
        /// <summary>Step5 line 397.</summary>
        internal bool[] SlotRawHidSurface { get; } = new bool[MaxPads];
        /// <summary>Step5 line 410.</summary>
        internal bool[] SlotExtendedCustomize { get; } = new bool[MaxPads];
        /// <summary>Step5 line 417.</summary>
        internal bool[] SlotOemOverrideEnabled { get; } = new bool[MaxPads];
        /// <summary>Step5 line 424.</summary>
        internal string[] SlotOemOverrideLabel { get; } = new string[MaxPads];
        /// <summary>Step5 lines 429-430.</summary>
        internal int[] SlotExtendedVendorId { get; } = new int[MaxPads];
        internal int[] SlotExtendedProductId { get; } = new int[MaxPads];
        /// <summary>Step5 lines 591-598.</summary>
        internal bool[] SlotExtendedFfbEnabled { get; } = InitFfbEnabledArray();

        private static bool[] InitFfbEnabledArray()
        {
            var a = new bool[MaxPads];
            for (int i = 0; i < a.Length; i++) a[i] = true;
            return a;
        }
        /// <summary>Step5 line 784.</summary>
        internal MidiSlotConfig[] _midiConfigs = new MidiSlotConfig[MaxPads];
        /// <summary>Step5 line 792.</summary>
        internal KbmSlotConfig[] _kbmConfigs = new KbmSlotConfig[MaxPads];
        /// <summary>Step5 line 873. Step 5's slot loop counts a slot's
        /// inactive passes here, and the box's pass runs only on its active
        /// slot, so its count stays 0.</summary>
        private readonly int[] _slotInactiveCounter = new int[MaxPads];
        // The button SOCD cleaners and Keep Controller Awake (lines 166-291)
        // and SlotLabel and ShownSlotNumber (lines 3225-3238) are copied
        // (lines.json).

        // ── InputManager.Step4b.EvaluateMacros.cs ──
        /// <summary>Step4b line 241.</summary>
        public MacroItem[][] MacroSnapshots { get; } = new MacroItem[MaxPads][];
        /// <summary>Step4b line 2693.</summary>
        private const int DescriptorTriggerThresholdPercent = 50;
        /// <summary>Step4b line 2488.</summary>
        private UserDevice[] _slotTriggerDeviceScratch = new UserDevice[8];
        /// <summary>Step4b line 2490.</summary>
        private int _slotTriggerDeviceSlot = -1;
        /// <summary>Step4b line 2496.</summary>
        private UserDevice[] _slotTriggerPhoneScratch = new UserDevice[2];
        /// <summary>Step4b line 2497.</summary>
        private int _slotTriggerPhoneCount;
        private int EnsureSlotTriggerDevices(int slotIndex) => throw Out("InputManager.EnsureSlotTriggerDevices");
        private UserDevice FindSlotDeviceByInstanceGuid(Guid instanceGuid, int slotIndex) => throw Out("InputManager.FindSlotDeviceByInstanceGuid");
        private static bool MacroLayerGateOpen(MacroItem macro) => throw Out("InputManager.MacroLayerGateOpen");
        private bool CheckRawButtonTrigger(MacroItem macro) => throw Out("InputManager.CheckRawButtonTrigger");
        private bool CheckRawPovTrigger(MacroItem macro) => throw Out("InputManager.CheckRawPovTrigger");
        private bool CheckGestureTrigger(MacroItem macro) => throw Out("InputManager.CheckGestureTrigger");
        private bool CheckDescriptorTrigger(MacroItem macro) => throw Out("InputManager.CheckDescriptorTrigger");
        // The steering lock's lightbar pulse (InputManager.Step3.SteeringLockFeedback.cs
        // 205-233) reaches these only with its lightbar channel on.
        /// <summary>Step4b line 4584.</summary>
        private System.Collections.Generic.IEnumerable<DeviceSlotConfig> EnumerateSlotDeviceConfigs(int slotIndex)
            => throw Out("InputManager.EnumerateSlotDeviceConfigs");
        /// <summary>Step4b line 4674.</summary>
        private (byte r, byte g, byte b) ResolveOverrideLightbarColor(
            int slotIndex, MacroLightbarColorSource source,
            byte fr, byte fg, byte fb, string paletteCsv, ref int cycleIndex, bool slotPaletteFallback)
            => throw Out("InputManager.ResolveOverrideLightbarColor");
        // The Keyboard + Mouse slot's SendInput queue (Step4b lines 7612-7958).
        internal static void QueueKeyboardOutput(ushort vk, ushort scan, uint flags, OutputCause cause) => throw Out("InputManager.QueueKeyboardOutput");
        internal static void QueueMouseButtonOutput(uint flags, uint mouseData, OutputCause cause) => throw Out("InputManager.QueueMouseButtonOutput");
        internal static void AccumulateMouseMoveInput(int dx, int dy, OutputCause cause) => throw Out("InputManager.AccumulateMouseMoveInput");
        internal static void AccumulateMouseScrollInput(int amount, OutputCause cause) => throw Out("InputManager.AccumulateMouseScrollInput");
        internal static void AccumulateMouseScrollHInput(int amount, OutputCause cause) => throw Out("InputManager.AccumulateMouseScrollHInput");

        // ── InputManager.MenuRuntime.cs ──
        // The layer-exit commit record and its readers (lines 405-524) are
        // copied (lines.json).
    }
}
