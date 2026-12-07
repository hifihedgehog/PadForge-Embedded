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
    /// PadViewModel.cs 888) and the picked device's facts
    /// (SelectedDeviceCaps, the locals of PadPage.xaml.cs 1017-1241), in the
    /// order they are written.</summary>
    public static readonly string[] Pad =
        { "PadIndex", "ExtendedConfig", "Mappings", "StickConfigs", "TriggerConfigs",
          "DeviceConfig", "SelectedDeviceCaps" };
}
