// The slot-bearing part of PadForge's settings file. SettingsFileData and
// AppSettingsData (Services/SettingsService.cs 7571 and 7674) cannot compile
// in the closure: their other members name some forty types from WPF-bound
// files (macro, overlay, touch controller, keyboard screen and automation
// records). These two classes declare some of the slot members, with the
// names, XML attributes and order PadForge gives them, so XmlSerializer writes
// each of those elements with PadForge's own attributes. Left out: every
// app-wide member of AppSettings, and four members that do carry slot state:
// SlotSoundVolumes (8225, written at 5541), SlotModel3DAppearances (8239,
// written at 5538-5540), DeviceSlotConfigs (8734, built at 5416-5427) and the
// root's DualShock3PressureFilled (7625, written by every save). The root's
// Macros (written at 5222) and Profiles are left out too.
using System.Xml.Serialization;
using PadForge.Engine.Data;

namespace BoxModel;

/// <summary>SettingsService.cs 7570-7592.</summary>
[XmlRoot("PadForgeSettings")]
public class SlotFileFragment
{
    [XmlArray("Devices")]
    [XmlArrayItem("Device")]
    public UserDevice[] Devices { get; set; }

    [XmlArray("UserSettings")]
    [XmlArrayItem("Setting")]
    public UserSetting[] Settings { get; set; }

    [XmlArray("PadSettings")]
    [XmlArrayItem("PadSetting")]
    public PadSetting[] PadSettings { get; set; }

    [XmlArray("SlotMappingSets")]
    [XmlArrayItem("MappingSet")]
    public MappingSet[] SlotMappingSets { get; set; }

    /// <summary>SettingsService.cs 7601-7602.</summary>
    [XmlElement("AppSettings")]
    public SlotAppSettingsFragment AppSettings { get; set; }
}

/// <summary>AppSettingsData's per-slot members, SettingsService.cs 8218-8292,
/// 8718-8720 and 8806-8816, in the file's order.</summary>
public class SlotAppSettingsFragment
{
    [XmlArray("SlotControllerTypes")]
    [XmlArrayItem("Type")]
    public int[] SlotControllerTypes { get; set; }

    [XmlArray("SlotProfileIds")]
    [XmlArrayItem("Id")]
    public string[] SlotProfileIds { get; set; }

    [XmlArray("SlotCreated")]
    [XmlArrayItem("Created")]
    public bool[] SlotCreated { get; set; }

    [XmlArray("SlotEnabled")]
    [XmlArrayItem("Enabled")]
    public bool[] SlotEnabled { get; set; }

    [XmlArray("MicrosoftSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] XboxSlotOrder { get; set; }

    [XmlArray("PlayStationSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] PlayStationSlotOrder { get; set; }

    [XmlArray("NintendoSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] NintendoSlotOrder { get; set; }

    [XmlArray("ExtendedSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] ExtendedSlotOrder { get; set; }

    [XmlArray("KeyboardMouseSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] KeyboardMouseSlotOrder { get; set; }

    [XmlArray("MidiSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] MidiSlotOrder { get; set; }

    [XmlArray("VrSlotOrder")]
    [XmlArrayItem("PadIndex")]
    public int[] VrSlotOrder { get; set; }

    [XmlArray("ExtendedConfigs")]
    [XmlArrayItem("Config")]
    public PadForge.ViewModels.ExtendedSlotConfigData[] ExtendedConfigs { get; set; }

    [XmlArray("MidiConfigs")]
    [XmlArrayItem("Config")]
    public PadForge.ViewModels.MidiSlotConfigData[] MidiConfigs { get; set; }

    [XmlArray("KbmConfigs")]
    [XmlArrayItem("Config")]
    public PadForge.ViewModels.KbmSlotConfigData[] KbmConfigs { get; set; }
}
