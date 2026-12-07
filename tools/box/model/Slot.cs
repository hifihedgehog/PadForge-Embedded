// The box's one slot, made by PadForge's own code in the order PadForge makes
// it: an Xbox slot whose preset is the wired Xbox 360 pad, the box's default
// identity (Box.cs, DefaultProfile), with the controller plugged into the box
// assigned. Then its leaf items, built as PadForge's pad page loads them, the
// page's root object, and the slot's settings in PadForge's file format.
//
// The steps, each with the PadForge file and line it follows:
// 1. A fresh install's settings (SettingsService.cs 6508-6519).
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

/// <summary>The controller the box's reader has open: its name and IDs.</summary>
public sealed record PadIdentity(string Name, ushort Vendor, ushort Product);

public sealed class Slot
{
    public const int Index = 0;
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

    Slot()
    {
        Input = new InputService(Main, Engine);
    }

    public static Slot Build(PadIdentity pad)
    {
        var slot = new Slot();

        // SettingsService.cs 6508-6519: a fresh install's load clears the
        // collections and makes a sixteen-slot MappingSet array, all null.
        SettingsManager.EnsureInitialized();
        SettingsManager.SlotMappingSets = new MappingSet[InputManager.MaxPads];

        var ud = NewDevice(pad);
        lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(ud);
        slot.Device = ud;

        // DeviceService.CreateSlot (DeviceService.cs 411-458), with the preset
        // the slot is set to before the controller is assigned.
        SettingsManager.StampNintendoWire(Index, Profile);   // SettingsManager.cs 1663
        // The pad and its rows (PadViewModelCtor.cs).
        slot.Pad = new PadViewModel(Index, Type, Profile, slot.Extended);
        slot.Input.Wire(slot.Pad);   // InputService.cs 605
        InputService.WireSteeringReload(slot.Pad);   // InputService.cs 613-622
        SettingsManager.SlotCreated[Index] = true;
        SettingsManager.SlotEnabled[Index] = true;
        SettingsManager.SlotOrders.Add(Index, Type);

        // DeviceService.AssignDeviceToSlot (DeviceService.cs 117-133).
        var us = SettingsManager.AssignDeviceToSlot(ud.InstanceGuid, Index);
        us.ProductGuid = ud.ProductGuid;
        var ps = SettingsManager.CreateDefaultPadSetting(ud, Type, Profile, slot.Extended);
        us.SetPadSetting(ps);
        us.PadSettingChecksum = ps.PadSettingChecksum;
        slot.Setting = us;
        slot.PadSetting = ps;

        // SettingsService.RefreshMappingSetsFromLegacy (2082-2093, 1052-1105).
        var devicesForSlot = new List<(string, PadSetting, bool)> { (us.InstanceGuid.ToString(), ps, true) };
        SettingsManager.SlotMappingSets[Index] = MappingSetMigrator.BuildFromLegacy(Index, devicesForSlot);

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
    /// buttons: 6 axes, 11 buttons and the D-pad's POV.</summary>
    static UserDevice NewDevice(PadIdentity pad)
    {
        var ud = new UserDevice();
        Guid instance = SdlDeviceWrapper.BuildInstanceGuid(null, pad.Vendor, pad.Product, 0);
        Guid product = SdlDeviceWrapper.BuildProductGuid(pad.Vendor, pad.Product);
        ud.LoadInstance(instance, pad.Name, product, pad.Name);              // 995-999
        ud.LoadCapabilities(6, 11, 1, (int)InputDeviceType.Gamepad);        // 1051-1055
        ud.VendorId = pad.Vendor;                                            // 1084
        ud.ProdId = pad.Product;                                             // 1085
        // The engine marks a pad it opened (UserDevice.cs 742).
        ud.IsOnline = true;
        return ud;
    }

    // ── The page's root ──

    public static GraphWriter NewWriter(ObjectIds ids)
    {
        var gw = new GraphWriter(ids);
        gw.TypeNames[typeof(SettingsFileJson)] = "SettingsFileData";
        gw.TypeNames[typeof(SlotAppSettingsFragment)] = "AppSettingsData";
        gw.Only[typeof(PadViewModel)] = PadMembers;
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

        byte[] bytes = PadForge.Engine.Common.XmlSafeText.Serialize(new XmlSerializer(typeof(SlotFileFragment)), data);
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
        string temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(flushToDisk: true);
        }
        File.Move(temp, path, overwrite: true);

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
        slotTypes[Index] = (int)Type;
        slotProfiles[Index] = Profile;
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
    public void Mirror() => Input.MirrorSelectedDevice(Pad);
}
