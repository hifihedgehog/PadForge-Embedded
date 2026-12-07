// The Settings member of the page's root object (Slot.cs writes the root),
// sent through Graph.cs so each object carries $id and $type.
//
// It holds the members of SettingsFileData (Services/SettingsService.cs
// 7571-7625) as SaveToFile (5137-5249) fills them for the box's one slot.
using PadForge.Engine.Data;

namespace BoxModel;

public sealed class SettingsFileJson
{
    public UserDevice[] Devices { get; set; }                 // 7575
    public UserSetting[] Settings { get; set; }               // 7579
    public PadSetting[] PadSettings { get; set; }             // 7583
    public MappingSet[] SlotMappingSets { get; set; }         // 7592
    public object[] DeviceTunings { get; set; }               // 7599, never assigned by SaveToFile
    public SlotAppSettingsFragment AppSettings { get; set; }  // 7602, the slot members only
    public object[] Macros { get; set; }                      // 7606, BuildMacroData (5222, 5978-5990)
    public object[] Profiles { get; set; }                    // 7610, set only when profiles exist (5225-5226)
    public object ControllerDatabase { get; set; }            // 7618, null until a download is stored (5228-5231)
    public bool DualShock3PressureFilled { get; set; } = true; // 7625, written true by every save
}
