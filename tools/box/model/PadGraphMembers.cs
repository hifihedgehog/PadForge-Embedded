// The PadViewModel members the page's graph carries for the slot's pad. The
// channel keeps this list: Slot.NewWriter hands it to the graph writer
// (GraphWriter.Only), so a member named here goes to every page, in the graph
// and in each change of it.
namespace BoxModel;

public static class PadGraphMembers
{
    /// <summary>The PadViewModel members a Pads entry carries: the slot's
    /// index, its live Extended config (PadViewModel.cs 751), the three
    /// leaf-item lists, the bound per-device config (DeviceConfig,
    /// PadViewModel.cs 888), the picked device's facts
    /// (SelectedDeviceCaps, the locals of PadPage.xaml.cs 1017-1241), the
    /// slot's output type and profile (PadViewModel.cs 253, 355), its
    /// Keyboard + Mouse config (1075), the members the output cards
    /// under the pad's picture bind (7589-8340, PadViewModel.Sections.cs
    /// 770), and the members the picture reads: the button roles
    /// (2018-2122), the triggers (2125-2128), the raw sticks (2143-2152),
    /// the touchpad (2169-2183) and the control being recorded (8728), in
    /// the order they are written.</summary>
    public static readonly string[] Pad =
        { "PadIndex", "ExtendedConfig", "Mappings", "StickConfigs", "TriggerConfigs",
          "DeviceConfig", "SelectedDeviceCaps", "OutputType", "ProfileId", "KbmConfig",
          "OutputTabVisible", "SocdCardVisible", "KbmSocdCardVisible", "KbmSocdEditorVisible",
          "SocdUsesRawIndices", "KeepAwakeCardVisible", "KeepAwakeEnabled", "KeepAwakeMotion",
          "KeepAwakeAxis", "AvailableKeepAwakeAxes", "KeepAwakeDeflection",
          "ResetKeepAwakeDeflectionCommand", "ResetKeepAwakeAxisCommand",
          "ResetKeepAwakeEnabledCommand", "ResetKeepAwakeMotionCommand",
          "ResetKeepAwakeCardCommand", "SocdMode", "AvailableSlotSocdModes",
          "SocdButtonOptions", "SocdPairItems", "AddSocdPairCommand", "RemoveSocdPairCommand",
          "ResetSocdModeCommand", "ResetSocdCardCommand", "SocdSummary",
          "ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder",
          "ButtonBack", "ButtonStart", "LeftThumbButton", "RightThumbButton", "ButtonGuide",
          "ButtonShare", "ButtonMute", "LeftFunction", "RightFunction", "ButtonC",
          "LeftPaddle", "RightPaddle", "ButtonQuickAccess", "Paddle1", "Paddle2", "Paddle3",
          "Paddle4", "LeftGrip", "RightGrip", "LeftTouchpadClick", "RightTouchpadClick",
          "LeftStickTouch", "RightStickTouch", "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
          "LeftTrigger", "RightTrigger", "RawThumbLX", "RawThumbLY", "RawThumbRX", "RawThumbRY",
          "TouchpadFinger0X", "TouchpadFinger0Y", "TouchpadFinger0Down", "TouchpadFinger1X",
          "TouchpadFinger1Y", "TouchpadFinger1Down", "TouchpadClickPressed",
          "CurrentRecordingTarget" };

    /// <summary>The KbmSlotConfig members a pad's KbmConfig carries: the
    /// SOCD editor's (KbmSlotConfig.cs 315, 327, 361, 478). The whole
    /// config would add 25,071 bytes to each graph.</summary>
    public static readonly string[] Kbm =
        { "SocdSummary", "SocdMode", "AvailableSocdModes", "SocdPairItems" };
}
