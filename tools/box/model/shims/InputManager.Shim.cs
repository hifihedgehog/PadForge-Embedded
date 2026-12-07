// Members of PadForge's InputManager that the compiled files name but whose
// own files are not in the closure. Data members are declared as PadForge
// declares them, with the file and line. A method the model must never
// reach throws NotSupportedException, so a page message or a pass that
// reaches one fails, and the model logs it. The persona notes
// (HMaestroVirtualController.Connect, lines 525-535) record nothing: the
// model makes no virtual controller.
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
        /// <summary>InputManager.cs line 280.</summary>
        private UserSetting[] _settingSnapshotBuffer = new UserSetting[16];
        /// <summary>InputManager.cs line 286.</summary>
        private UserSetting[] _padIndexBuffer = new UserSetting[64];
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
        /// <summary>InputManager.cs line 673.</summary>
        public MotionSnapshot[] MotionSnapshots { get; } = new MotionSnapshot[MaxPads];
        /// <summary>InputManager.cs line 677.</summary>
        internal MotionSnapshot[] DsuMotionSnapshots { get; } = new MotionSnapshot[DsuMotionServer.MaxSlots];
        /// <summary>InputManager.cs line 891.</summary>
        public Guid[] TestRumbleTargetGuid { get; } = new Guid[MaxPads];
        /// <summary>InputManager.cs line 326.</summary>
        public bool[] SlotRawTouchpadClick { get; } = new bool[MaxPads];
        /// <summary>InputManager.cs line 332.</summary>
        internal bool SlotCarriesTouchpad(int slot) => throw Out("InputManager.SlotCarriesTouchpad");
        /// <summary>InputManager.cs line 4861.</summary>
        private void RaiseDeviceError(string logLine, Exception ex) => throw Out("InputManager.RaiseDeviceError");

        // ── InputManager.Step1.UpdateDevices.cs ──
        private UserDevice FindFirstDeviceByInstanceGuid(Guid instanceGuid) => throw Out("InputManager.FindFirstDeviceByInstanceGuid");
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
        private void CheckReadGateLate() => throw Out("InputManager.CheckReadGateLate");

        // ── InputManager.SlotQuiet.cs ──
        /// <summary>SlotQuiet.cs line 138.</summary>
        private readonly bool[] _slotSkip = new bool[MaxPads];
        private bool SlotShadow => throw Out("InputManager.SlotShadow");
        private void PrepareSlotSkips(int settingsCount) => throw Out("InputManager.PrepareSlotSkips");
        private void FinishSlotSkips(int settingsCount) => throw Out("InputManager.FinishSlotSkips");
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
        /// <summary>Step5 line 784.</summary>
        internal MidiSlotConfig[] _midiConfigs = new MidiSlotConfig[MaxPads];
        /// <summary>Step5 line 792.</summary>
        internal KbmSlotConfig[] _kbmConfigs = new KbmSlotConfig[MaxPads];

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
        private static void ClearLayerExitCommits() => throw Out("InputManager.ClearLayerExitCommits");
        internal static string LayerExitCommitLayer(int slot, int menuId, int itemIndex, long nowMs) => throw Out("InputManager.LayerExitCommitLayer");
        internal static bool HasLayerExitCommit(int slot, long nowMs) => throw Out("InputManager.HasLayerExitCommit");
        internal static int LayerExitCommitLayers(int slot, string except, long nowMs, ref string[] layers) => throw Out("InputManager.LayerExitCommitLayers");
    }
}
