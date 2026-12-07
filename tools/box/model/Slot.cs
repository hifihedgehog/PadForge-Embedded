// The box's one slot, made by PadForge's own code in the order PadForge makes
// it: an Xbox slot whose preset is the wired Xbox 360 pad, the box's default
// identity (Box.cs, DefaultProfile), with the controller plugged into the box
// assigned. Then its leaf items, built as PadForge's pad page loads them, the
// page's root object, and the slot's settings in PadForge's file format.
//
// The steps, each with the PadForge file and line it follows:
// 1. A fresh install's settings (SettingsService.cs 6508-6519), then the
//    slot's settings file when it is there, loaded as PadForge loads its own
//    (SettingsService.LoadFromFile, 275-662). A loaded slot keeps the file's
//    assignment, PadSetting and MappingSet in steps 3 and 4.
// 2. The device, as PadForge's engine lists an SDL gamepad (UserDevice.cs
//    941-1100), from what the box's reader knows of it.
// 3. The slot (DeviceService.CreateSlot, DeviceService.cs 411-458), its
//    PadViewModel (PadViewModelCtor.cs) and its group order.
// 4. The device assigned (DeviceService.AssignDeviceToSlot, 117-133) and the
//    slot's MappingSet built from its PadSetting
//    (SettingsService.RefreshMappingSetsFromLegacy, 2082-2093, 1052-1105).
// 5. The pad page's load: the motion cards and the stick and trigger tuning
//    (SettingsService.cs 4159-4172, 4221-4306), the rows from the MappingSet
//    (InputService.cs 8163-8193, 8550-8722), the device list and the pickers
//    (HubEdges.cs), the selected device's steering (InputService.cs
//    8535-8539), and the list's columns and cells (PadViewModel.List.cs 148).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Xml.Serialization;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;

namespace BoxModel;

/// <summary>The controller the box's reader has open: its name and IDs, and
/// what the reader read from SDL at the open (BoxDevice.cs), or null when the
/// reader read nothing, as a stand-in reading does.</summary>
public sealed record PadIdentity(string Name, ushort Vendor, ushort Product, PadFacts Facts = null);

public sealed class Slot
{
    public const int Index = 0;
    /// <summary>A fresh install's slot type and preset. A slot loaded from
    /// its file takes the file's, and the preset then follows the profile
    /// the identity presents (Host.Presented), so the slot's own are the
    /// pad's OutputType and ProfileId.</summary>
    public const VirtualControllerType Type = VirtualControllerType.Xbox;
    /// <summary>PadForge's preset for the wired Xbox 360 pad, the identity the
    /// box presents first (Box.cs, DefaultProfile).</summary>
    public const string Profile = "xbox-360-wired";

    /// <summary>The PadViewModel members a Pads entry carries, as the
    /// channel's list names them (PadGraphMembers.cs).</summary>
    public static readonly string[] PadMembers = PadGraphMembers.Pad;

    public UserDevice Device { get; private set; }
    public UserSetting Setting { get; private set; }
    public PadSetting PadSetting { get; private set; }
    public ExtendedSlotConfig Extended { get; } = new();   // PadViewModel.cs 745
    /// <summary>The pad's MIDI config (PadViewModel.cs 1040-1051), the one
    /// the sync hands the engine (InputService.cs 7658-7659).</summary>
    public MidiSlotConfig Midi => Pad.MidiConfig;
    /// <summary>The pad's Keyboard + Mouse config (PadViewModel.cs
    /// 1068-1079), the one the sync hands the engine (7660-7661).</summary>
    public KbmSlotConfig Kbm => Pad.KbmConfig;
    public PadViewModel Pad { get; private set; }
    /// <summary>The app's root view model, which holds the slot's pad
    /// (MainViewModel.cs 261).</summary>
    public MainViewModel Main { get; } = new();
    /// <summary>The engine the app's InputService drives: PadForge's
    /// InputManager, whose pass the box's reader runs for the slot
    /// (BoxEngine.cs).</summary>
    public InputManager Engine { get; } = new();
    /// <summary>The app's one InputService: its pad-page members and the
    /// UI pass's sync to the engine (PassSync.cs).</summary>
    public InputService Input { get; }
    /// <summary>The root's Settings member: the saved members of the slot's
    /// settings, the same objects the file holds.</summary>
    public SettingsFileJson Settings { get; private set; }
    public IReadOnlyList<PadViewModel> Pads { get; private set; }

    /// <summary>True when <see cref="Build"/> took the slot's settings from
    /// its file. <see cref="LoadNote"/> says why a file that was there was
    /// not taken, or null.</summary>
    public bool Loaded { get; private set; }
    public string LoadNote { get; private set; }

    Slot()
    {
        Input = new InputService(Main, Engine);
    }

    /// <param name="file">The slot's settings file, as <see cref="Save"/>
    /// writes it. When it is there, the slot's settings come from it
    /// (<see cref="Load"/>), and otherwise they are a fresh install's.</param>
    public static Slot Build(PadIdentity pad, string file = null)
    {
        var slot = new Slot();

        // SettingsService.cs 6508-6519: a fresh install's load clears the
        // collections and makes a sixteen-slot MappingSet array, all null.
        SettingsManager.EnsureInitialized();
        SettingsManager.SlotMappingSets = new MappingSet[InputManager.MaxPads];

        // PadForge loads its file (SettingsService.LoadFromFile, 275-662)
        // before its engine's first pass opens the controller. A missing file
        // loads nothing (278-279).
        Guid instance = SdlDeviceWrapper.BuildInstanceGuid(null, pad.Vendor, pad.Product, 0);
        LoadedSlot saved = null;
        if (file != null && File.Exists(file))
        {
            saved = Load(file, instance, out string note);
            slot.LoadNote = note;
        }
        slot.Loaded = saved != null;

        // Step 1 takes the record that holds the controller's instance GUID
        // (FindOrCreateUserDevice, InputManager.Step1.UpdateDevices.cs
        // 474-475 and 1248-1254), the loaded one when the file has it, and
        // fills it from the SDL device (491-492).
        UserDevice ud = null;
        if (slot.Loaded)
            lock (SettingsManager.UserDevices.SyncRoot)
                ud = SettingsManager.UserDevices.Items.FirstOrDefault(d => d != null && d.InstanceGuid == instance);
        if (ud == null)
        {
            ud = new UserDevice();
            lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(ud);
        }
        FillDevice(ud, pad);
        slot.Device = ud;

        // DeviceService.CreateSlot (DeviceService.cs 411-458), with the preset
        // the slot is set to before the controller is assigned. A loaded slot
        // gets its type, preset, flags and order from the file's AppSettings
        // (LoadAppSettings, SettingsService.cs 519-520): an Xbox slot with a
        // preset of HIDMaestro's, which Load checked.
        var type = slot.Loaded ? saved.Type : Type;
        string profile = slot.Loaded ? saved.Profile : Profile;
        SettingsManager.StampNintendoWire(Index, profile);   // SettingsManager.cs 1663
        // The pad and its rows (PadViewModelCtor.cs).
        slot.Pad = new PadViewModel(Index, type, profile, slot.Extended);
        slot.Input.Wire(slot.Pad);   // InputService.cs 605
        InputService.WireSteeringReload(slot.Pad);   // InputService.cs 613-622
        SettingsManager.SlotCreated[Index] = true;
        SettingsManager.SlotEnabled[Index] = true;
        SettingsManager.SlotOrders.Add(Index, type);

        UserSetting us;
        PadSetting ps;
        if (slot.Loaded)
        {
            // The file's assignment, with its own copy of its PadSetting
            // (439-466), and the slot's MappingSet (516), both loaded.
            us = saved.Setting;
            ps = us.GetPadSetting();
            // LoadAppSettings' Keyboard + Mouse config for a created slot
            // (ApplyKbmConfigs, SettingsService.cs 2861 and 3999-4012). Line
            // 4015 then re-reads the Keyboard + Mouse members, retires the
            // list's surface scope and filters the picker again
            // (PadViewModel.cs 1115-1138). The model's PadViewModel has none
            // of those members, and an Xbox slot shows no surface scope
            // (7949-7951). The MIDI config loads only on a MIDI slot
            // (ApplyMidiConfigs, 2860 and 3943-3945).
            if (saved.Kbm is { } k)
            {
                var cfg = slot.Pad.KbmConfig;
                cfg.Surfaces = k.Surfaces;
                cfg.SocdMode = k.SocdMode;
                cfg.SocdPairs = k.SocdPairs;
                cfg.SetDevices(k.KeyboardDevice, k.MouseDevice);
            }
        }
        else
        {
            // DeviceService.AssignDeviceToSlot (DeviceService.cs 117-133).
            us = SettingsManager.AssignDeviceToSlot(ud.InstanceGuid, Index);
            us.ProductGuid = ud.ProductGuid;
            ps = SettingsManager.CreateDefaultPadSetting(ud, Type, Profile, slot.Extended);
            us.SetPadSetting(ps);
            us.PadSettingChecksum = ps.PadSettingChecksum;

            // SettingsService.RefreshMappingSetsFromLegacy (2082-2093, 1052-1105).
            var devicesForSlot = new List<(string, PadSetting, bool)> { (us.InstanceGuid.ToString(), ps, true) };
            SettingsManager.SlotMappingSets[Index] = MappingSetMigrator.BuildFromLegacy(Index, devicesForSlot);
        }
        slot.Setting = us;
        slot.PadSetting = ps;

        // The pad page's load (SettingsService.LoadPadSettings, 4050-4329, for
        // the slot's first device, then UpdatePadDeviceInfo's branch for a
        // slot with devices). The motion cards load (4159-4172) before the
        // tuning (4221-4306), as in the loop.
        SettingsService.ReplayLoadMotionTuning(slot.Pad, ps, us);
        SettingsService.ReplayLoadTuning(slot.Pad, ps);
        InputService.RefreshMappingsToViewModel(slot.Pad);
        slot.Input.FillSlotDevices(slot.Pad);
        // The selected device's steering, which PadForge loads after the
        // pickers fill (InputService.cs 11293-11294, 8535-8539). The settings
        // push writes it back (SettingsService.cs 6449-6460).
        InputService.ReplayLoadSteering(slot.Pad, ps);
        slot.Pad.FlushList();
        slot.Pads = new[] { slot.Pad };
        slot.Main.Pads.Add(slot.Pad);
        return slot;
    }

    /// <summary>The controller as PadForge's engine lists an SDL gamepad
    /// (UserDevice.LoadFromDevice, UserDevice.cs 993-1100), from what the
    /// box's reader knows of it: its name and IDs. The instance GUID is
    /// SdlDeviceWrapper.BuildInstanceGuid's (SdlDeviceWrapper.cs 2885-2977)
    /// for a device with no path, serial or SDL GUID, from the IDs and SDL
    /// instance 0 (2966-2970), so the same model of controller gets the same
    /// GUID on every run. The product GUID is BuildProductGuid's (2863-2878).
    /// The counts are a gamepad's through SDL with the eleven standard
    /// buttons: 6 axes, 11 buttons and the D-pad's POV. A loaded record is
    /// filled the same way, as Step 1 fills the record it found
    /// (InputManager.Step1.UpdateDevices.cs 491-492).
    /// <para>With the facts the reader read at the open, the sensor and
    /// touchpad facts, the trigger motors, the path and the open device go
    /// in as LoadFromDevice puts them (1068-1079, 1086 and 1146), from the
    /// device object that answers for the open pad (BoxSdlDevice). Lines
    /// 1087-1145 are left out: the serial and SDL GUID, which the reader does
    /// not read, the device objects, which the counts above stand for, the
    /// actuator count and force feedback state, which only the feedback the
    /// box does not run reads (the box's motors take rumble through the
    /// route, Rumble.cs), and the IR pointer and touch momentum resets of a
    /// new connection, for sources the pass reads from no SDL device.</para></summary>
    static void FillDevice(UserDevice ud, PadIdentity pad)
    {
        Guid instance = SdlDeviceWrapper.BuildInstanceGuid(null, pad.Vendor, pad.Product, 0);
        Guid product = SdlDeviceWrapper.BuildProductGuid(pad.Vendor, pad.Product);
        ud.LoadInstance(instance, pad.Name, product, pad.Name);              // 995-999
        ud.LoadCapabilities(6, 11, 1, (int)InputDeviceType.Gamepad);        // 1051-1055
        BoxSdlDevice device = pad.Facts != null ? new BoxSdlDevice(pad, instance, product) : null;
        if (device != null)
        {
            // Sensor capabilities.                                          // 1068
            ud.HasGyro = device.HasGyro;                                     // 1069
            ud.HasAccel = device.HasAccel;                                   // 1070
            ud.HasAccelAux = device.HasAccelAux;                             // 1071
            ud.HasGyroAux = device.HasGyroAux;                               // 1072
            ud.HasTouchpad = device.HasTouchpad;                             // 1073
            ud.CapTouchpadCount = device.NumTouchpads;                       // 1074
            ud.CapTouchpadFingerCounts = ((ISdlInputDevice)device).TouchpadFingerCounts;    // 1075
            ud.CapSenseChannelMask = ((ISdlInputDevice)device).CapSenseChannelMask;         // 1076
            ud.CapTouchpadPressure = ((ISdlInputDevice)device).TouchpadPressureSupported;   // 1077
            ud.CapTouchpadClick = ((ISdlInputDevice)device).TouchpadClickSupported;         // 1078
            ud.HasRumbleTriggers = device.HasRumbleTriggers;                 // 1079
        }
        ud.VendorId = pad.Vendor;                                            // 1084
        ud.ProdId = pad.Product;                                             // 1085
        if (device != null)
        {
            ud.DevicePath = device.DevicePath;                               // 1086
            ud.Device = device;                                              // 1146
        }
        // The engine marks a pad it opened (UserDevice.cs 742).
        ud.IsOnline = true;
    }

    // ── The settings file's load ──

    /// <summary>What <see cref="Load"/> takes for the box's slot: the
    /// controller's loaded assignment, and the slot's Keyboard + Mouse
    /// config from the file's AppSettings, or null.</summary>
    sealed record LoadedSlot(UserSetting Setting, KbmSlotConfigData Kbm, VirtualControllerType Type, string Profile);

    /// <summary>PadForge's load (SettingsService.LoadFromFile,
    /// SettingsService.cs 275-662) of the file <see cref="Save"/> writes, for
    /// the box's one slot. The file is read as 286-292 read PadForge.xml,
    /// through the serializer of the part Save writes (SlotFileFragment.cs).
    /// The box takes it only when it holds the box's slot (a created Xbox
    /// slot with a preset of HIDMaestro's Xbox list, the list PadForge's
    /// preset picker offers, PadViewModel.cs 593-601) with this controller
    /// assigned and its PadSetting, and checks that before it changes
    /// anything. Then the
    /// collections fill as 393-504 fill them, and the slots' MappingSets
    /// load as 516 loads them (SettingsLoad.cs). Null when the file is not
    /// taken, with the reason in <paramref name="note"/>.
    /// <para>Left out, each for its reason. The schema migration and the
    /// gyro stamps' fold (298-304), the "Button 11" touchpad click (329-365)
    /// and the DualShock 3 pressure fill (622-623) mend files of earlier
    /// PadForge versions, and the box reads only files it wrote. The box's
    /// file has no controller database, program devices, allowed programs,
    /// web access, answer devices, user profiles, profiles, macros or
    /// peripheral switches (308, 509, 530-561, 568, 581-582 and 631-641).
    /// The pads' load (LoadPadSettings, 564-565) is the pad page's load that
    /// Build runs on every start. Before its first pass the
    /// box holds no live record, so the live records' carry (395-397,
    /// 410-411 and 428-436) finds none. No device record of the box's
    /// has a withdrawn voice path or HidHide set (407-409 and 417-418). The
    /// mask of uncreated slots' sets (602) replaces only an authored set,
    /// and the box authors only its own slot. The motion rows' backfill
    /// (613-615) is for Sony-class slots.</para></summary>
    static LoadedSlot Load(string file, Guid instance, out string note)
    {
        SlotFileFragment data;
        try
        {
            using var stream = File.OpenRead(file);
            data = (SlotFileFragment)new XmlSerializer(typeof(SlotFileFragment)).Deserialize(stream);
        }
        catch (Exception ex)
        {
            note = "the file could not be read: " + ex.Message + Preserve(file);
            return null;
        }
        if (data == null)   // 291-292
        {
            note = "the file holds no settings";
            return null;
        }
        var app = data.AppSettings;
        if (app?.SlotControllerTypes is not { Length: > Index } types || types[Index] != (int)Type
            || app.SlotProfileIds is not { Length: > Index } ids
            || !HMaestroProfileCatalog.XboxProfiles.Any(h => string.Equals(h.Id, ids[Index], StringComparison.Ordinal))
            || app.SlotCreated is not { Length: > Index } created || !created[Index])
        {
            note = $"the file holds no created {Type} slot {Index + 1} with an Xbox preset" + Preserve(file);
            return null;
        }
        var assigned = data.Settings?.FirstOrDefault(s => s != null && s.InstanceGuid == instance && s.MapTo == Index);
        if (assigned?.PadSettingChecksum == null
            || data.PadSettings?.Any(p => p != null && p.PadSettingChecksum == assigned.PadSettingChecksum) != true)
        {
            note = $"the file assigns no settings of this controller to slot {Index + 1}" + Preserve(file);
            return null;
        }

        // 393-437: the device records, deduped by instance GUID.
        lock (SettingsManager.UserDevices.SyncRoot)
        {
            SettingsManager.UserDevices.Items.Clear();
            if (data.Devices != null)
            {
                int dropped = 0;
                foreach (var ud in SettingsService.DedupeDevicesByGuid(data.Devices, ref dropped))
                    SettingsManager.UserDevices.Items.Add(ud);
            }
        }

        // 439-466: each assignment with its own copy of its PadSetting.
        lock (SettingsManager.UserSettings.SyncRoot)
        {
            SettingsManager.UserSettings.Items.Clear();
            if (data.Settings != null)
            {
                foreach (var us in data.Settings)
                {
                    if (data.PadSettings != null && us.PadSettingChecksum != null)
                    {
                        var template = data.PadSettings.FirstOrDefault(
                            p => p.PadSettingChecksum == us.PadSettingChecksum);
                        if (template != null)
                        {
                            var ps = template.CloneDeep();
                            us.SetPadSetting(ps);
                        }
                    }

                    SettingsManager.UserSettings.Items.Add(us);
                }
            }
        }

        // 501-504: the empty legacy orphans go.
        lock (SettingsManager.UserSettings.SyncRoot)
        {
            SettingsManager.UserSettings.Items.RemoveAll(SettingsService.IsEmptyLegacyOrphan);
        }

        // 516: the slots' MappingSets.
        SettingsService.ReplayLoadOrMigrateSlotMappingSets(data.SlotMappingSets);

        UserSetting loaded;
        lock (SettingsManager.UserSettings.SyncRoot)
            loaded = SettingsManager.UserSettings.Items.First(s => s.InstanceGuid == instance && s.MapTo == Index);
        note = null;
        return new LoadedSlot(loaded, app.KbmConfigs?.FirstOrDefault(c => c != null && c.SlotIndex == Index),
            (VirtualControllerType)types[Index], ids[Index]);
    }

    /// <summary>A file the box does not take is kept beside itself before
    /// the fresh install's settings replace it, as PadForge keeps a file it
    /// cannot read (SettingsService.cs 645-653). Returns the note's
    /// end.</summary>
    static string Preserve(string file)
    {
        try
        {
            string kept = file + ".unreadable-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            if (!File.Exists(kept))
                File.Copy(file, kept);
            return ". It is kept as " + Path.GetFileName(kept);
        }
        catch (Exception ex)
        {
            return ". It could not be kept: " + ex.Message;
        }
    }

    // ── The page's root ──

    public static GraphWriter NewWriter(ObjectIds ids)
    {
        var gw = new GraphWriter(ids);
        gw.TypeNames[typeof(SettingsFileJson)] = "SettingsFileData";
        gw.TypeNames[typeof(SlotAppSettingsFragment)] = "AppSettingsData";
        gw.Only[typeof(PadViewModel)] = PadMembers;
        gw.Only[typeof(KbmSlotConfig)] = PadGraphMembers.Kbm;
        return gw;
    }

    /// <summary>Writes the root: Settings as PadForge saves them, Pads with
    /// the slot's PadViewModel. Both go through WriteMember, so a connection
    /// records them as the root's edges.</summary>
    public void WriteRoot(Utf8JsonWriter w, GraphWriter gw, ObjectIds ids, object root)
    {
        w.WriteStartObject();
        w.WriteNumber("$id", ids.Of(root));
        w.WriteString("$type", "Root");
        w.WritePropertyName("Settings");
        gw.WriteMember(w, root, "Settings", Settings, Policy.Saved, "Settings");
        w.WritePropertyName("Pads");
        gw.WriteMember(w, root, "Pads", Pads, Policy.View, "Pads");
        w.WriteEndObject();
    }

    // ── The settings file ──

    /// <summary>Writes the slot's settings to <paramref name="path"/> in
    /// PadForge's file format, as SaveToFile does (SettingsService.cs
    /// 5137-5249): each PadSetting's flushes and checksum, then the slot's
    /// part of SettingsFileData (SlotFileFragment.cs) through one
    /// XmlSerializer and the engine's XmlSafeText (5243-5248), written to a
    /// file beside it that then replaces it (WriteWhole, 5284-5300). Sets
    /// <see cref="Settings"/> to the same objects.</summary>
    public void Save(string path)
    {
        var data = Collect(flush: true);
        byte[] bytes = PadForge.Engine.Common.XmlSafeText.Serialize(new XmlSerializer(typeof(SlotFileFragment)), data);
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
        string temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(flushToDisk: true);
        }
        File.Move(temp, path, overwrite: true);
        Show(data);
    }

    /// <summary>Sets <see cref="Settings"/> to the objects the slot's
    /// settings hold now, without the save's flushes or a write: for a slot
    /// whose settings were just loaded from the file, which PadForge does
    /// not write back at its start.</summary>
    public void ShowLoaded() => Show(Collect(flush: false));

    void Show(SlotFileFragment data)
    {
        Settings = new SettingsFileJson
        {
            Devices = data.Devices,
            Settings = data.Settings,
            PadSettings = data.PadSettings,
            SlotMappingSets = data.SlotMappingSets,
            AppSettings = data.AppSettings,
            Macros = Array.Empty<object>(),
        };
    }

    /// <summary>The slot's part of SettingsFileData as SaveToFile collects
    /// it (5149-5235), with each PadSetting's flushes and checksum first
    /// when <paramref name="flush"/>.</summary>
    SlotFileFragment Collect(bool flush)
    {
        if (flush)
        lock (SettingsManager.UserSettings.SyncRoot)
        {
            foreach (var u in SettingsManager.UserSettings.Items)
            {
                var p = u.GetPadSetting();
                if (p == null) continue;
                p.FlushRawMappings();
                p.FlushMidiMappings();
                p.FlushKbmMappings();
                p.FlushVrMappings();
                p.FlushMappingDeadZones();
                p.FlushMappingBidirectional();
                p.UpdateChecksum();
                u.PadSettingChecksum = p.PadSettingChecksum;
            }
        }
        var data = new SlotFileFragment();
        lock (SettingsManager.UserDevices.SyncRoot) data.Devices = SettingsManager.UserDevices.Items.ToArray();
        lock (SettingsManager.UserSettings.SyncRoot)
        {
            data.Settings = SettingsManager.UserSettings.Items.ToArray();
            var seen = new HashSet<string>();
            data.PadSettings = SettingsManager.UserSettings.Items.Select(u => u.GetPadSetting())
                .Where(p => p != null && seen.Add(p.PadSettingChecksum)).ToArray();
        }
        data.SlotMappingSets = SettingsManager.SlotMappingSets;
        data.AppSettings = AppSettings();
        return data;
    }

    /// <summary>BuildAppSettings (SettingsService.cs 5332-5680), the per-slot
    /// part only: types and profiles for all sixteen pads (5359-5366), the
    /// slot flags (5542-5547), the group orders, and one MIDI and one
    /// Keyboard + Mouse record per pad (BuildMidiConfigs 5894-5913,
    /// BuildKbmConfigs 5944-5961). An Xbox slot writes no Extended record
    /// (5368-5393). The pads PadForge has not touched keep the view model's
    /// defaults: Xbox and no profile.</summary>
    SlotAppSettingsFragment AppSettings()
    {
        var slotTypes = new int[InputManager.MaxPads];
        var slotProfiles = new string[InputManager.MaxPads];
        slotTypes[Index] = (int)Pad.OutputType;
        slotProfiles[Index] = Pad.ProfileId;
        return new SlotAppSettingsFragment
        {
            SlotControllerTypes = slotTypes,
            SlotProfileIds = slotProfiles,
            SlotCreated = (bool[])SettingsManager.SlotCreated.Clone(),
            SlotEnabled = (bool[])SettingsManager.SlotEnabled.Clone(),
            XboxSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.Xbox),
            PlayStationSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.PlayStation),
            NintendoSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.Nintendo),
            ExtendedSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.Extended),
            KeyboardMouseSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.KeyboardMouse),
            MidiSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.Midi),
            VrSlotOrder = SettingsManager.SlotOrders.GetOrderSnapshotFor(VirtualControllerType.Vr),
            ExtendedConfigs = Array.Empty<ExtendedSlotConfigData>(),
            MidiConfigs = Enumerable.Range(0, InputManager.MaxPads).Select(i => new MidiSlotConfigData
            {
                SlotIndex = i,
                Channel = Midi.Channel,
                Velocity = Midi.Velocity,
                CcCount = Midi.CcCount,
                StartCc = Midi.StartCc,
                NoteCount = Midi.NoteCount,
                StartNote = Midi.StartNote,
                OutputPort = Midi.OutputPortSnapshot,
            }).ToArray(),
            KbmConfigs = Enumerable.Range(0, InputManager.MaxPads).Select(i => new KbmSlotConfigData
            {
                SlotIndex = i,
                Surfaces = Kbm.Surfaces,
                SocdMode = Kbm.SocdMode,
                SocdPairs = Kbm.SocdPairs,
                KeyboardDevice = Kbm.KeyboardDevice,
                MouseDevice = Kbm.MouseDevice,
            }).ToArray(),
        };
    }

    // ── Live values ──

    delegate void ReadControls(in SDL3.SDL.SDL_GamepadSnapshot snapshot, CustomInputState state,
        bool[] extPresent, bool hasTouchpad, int rawCount, HashSet<int> mappedRawButtons);

    /// <summary>PadForge's conversion of one SDL gamepad read into the
    /// engine's state (SdlDeviceWrapper.ReadSnapshotControls,
    /// SdlDeviceWrapper.cs 2097-2190), called as it is compiled in the
    /// engine. It is internal there, so it is found by name.</summary>
    static readonly ReadControls s_readControls = (ReadControls)Delegate.CreateDelegate(typeof(ReadControls),
        typeof(SdlDeviceWrapper).GetMethod("ReadSnapshotControls", BindingFlags.NonPublic | BindingFlags.Static)
        ?? throw new MissingMethodException("SdlDeviceWrapper.ReadSnapshotControls is not in this PadForge.Engine."));

    long _fed = -1;

    /// <summary>Takes the reader's latest reading into the device's state, as
    /// PadForge's engine takes each read: the SDL values into a new
    /// CustomInputState (<see cref="ReadInto"/>), then the swap
    /// (InputManager.Step2.UpdateInputStates.cs 236-238). A reading already
    /// taken is not taken again. The model thread takes the readings this
    /// way only while the box runs no engine. With one, the reader's thread
    /// takes each reading (BoxEngine.Feed).</summary>
    public void Feed(in PadReading r)
    {
        if (r.Sequence == _fed) return;
        _fed = r.Sequence;
        var state = new CustomInputState();
        ReadInto(in r, state);
        Device.ReadInputState = state;
        Device.InputState = state;
        Device.InputStateSeq++;
    }

    /// <summary>One reading into <paramref name="state"/> through PadForge's
    /// conversion of an SDL gamepad read (SdlDeviceWrapper.ReadSnapshotControls,
    /// SdlDeviceWrapper.cs 2097-2190). The reader's values are
    /// SDL_GetGamepadAxis and SDL_GetGamepadButton's (the box's Sdl.Read),
    /// which the fork's snapshot holds under the same numbering
    /// (SDL3Minimal.cs 340-401). The box's reader keeps no joystick buttons
    /// past the gamepad's, so the snapshot has none.</summary>
    internal static void ReadInto(in PadReading r, CustomInputState state)
    {
        var snapshot = new SDL3.SDL.SDL_GamepadSnapshot
        {
            connected = 1,
            axis0 = r.LeftX,
            axis1 = r.LeftY,
            axis2 = r.RightX,
            axis3 = r.RightY,
            axis4 = r.LeftTrigger,
            axis5 = r.RightTrigger,
            buttons = r.Buttons,
        };
        s_readControls(in snapshot, state, null, r.Touchpads > 0, 0, null);
    }

    /// <summary>The pad page's Sticks and Triggers feed for one UI pass
    /// (PadMirrors.cs).</summary>
    public void Mirror() => Input.MirrorPad(Pad);
}
