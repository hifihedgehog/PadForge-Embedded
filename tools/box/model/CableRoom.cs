// What would let a controller onto the box's one USB cable when the devices on
// it leave it out. HIDMaestro gives each controller on Windows a port of its
// own, so PadForge has no such state: a create that fails there says that the
// controller could not be created, and it is tried again once something about
// that controller changes. The box's port holds several devices only as one
// composite (BoxGadget.Refusal). An Xbox pad, or a DualSense with its audio,
// keeps a Keyboard + Mouse controller's two devices off it, and a DualShock 4
// does not. So the box looks for one change of preset that gives every device
// room, says it on the controller's page and in the message line, and makes
// the controller once it has room.
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Windows.Threading;
using HIDMaestro;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace BoxModel
{
    /// <summary>Looks at the controllers the port left out twice a second, on
    /// the model thread.</summary>
    internal sealed class CableRoom
    {
        private const int ScanMs = 500;

        /// <summary>A controller and the devices it has on the port, or asks
        /// it for. One that is no slot's has the slot -1.</summary>
        internal sealed record Seat(int Slot, VirtualControllerType Type, string Preset, IReadOnlyList<BoxDeviceInfo> Devices);

        /// <summary>The preset that gives every device room, on the slot that
        /// would take it, with the controller type that has it.
        /// <paramref name="Retype"/> says that the slot has another type
        /// now.</summary>
        internal sealed record Change(int Slot, VirtualControllerType Type, string Preset, bool Retype);

        /// <summary>A PlayStation pad of one HID interface with 1 IN and 1 OUT
        /// endpoint, the least a pad takes, which any computer reads.</summary>
        private const string Plain = "dualshock-4-v2";

        // What each preset puts on the port, kept with the catalog's profile,
        // which a reload of the catalog replaces.
        private sealed record Held(BoxDeviceInfo Device);
        private static readonly ConditionalWeakTable<HMProfile, Held> s_forms = new();

        private readonly Func<InputManager> _engine;
        private readonly Func<MainViewModel> _main;
        private readonly Action<string> _line;
        private readonly DispatcherTimer _scan;

        // By slot, the model thread's own: what the last look at a controller
        // left out saw, the change it found, whether a create was tried for
        // it, and the message line as this wrote it.
        private readonly int[] _seen = new int[InputManager.MaxPads];
        private readonly Change[] _found = new Change[InputManager.MaxPads];
        private readonly bool[] _tried = new bool[InputManager.MaxPads];
        private readonly string[] _said = new string[InputManager.MaxPads];

        public CableRoom(Func<InputManager> engine, Func<MainViewModel> main, Action<string> line)
        {
            _engine = engine;
            _main = main;
            _line = line;
            _scan = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ScanMs) };
            _scan.Tick += (_, _) => Look();
        }

        public void Start() => _scan.Start();

        public void Close() => _scan.Stop();

        /// <summary>The key a MIDI slot's device takes its port under, in the
        /// form of a Keyboard + Mouse slot's
        /// (KeyboardMouseVirtualController.IdentityKeyFor).</summary>
        internal static string MidiKey(int slot) => "padforge:pad" + slot.ToString(CultureInfo.InvariantCulture) + ":Midi";

        private void Look()
        {
            var main = _main();
            if (main == null) return;
            var engine = _engine();
            bool runs = engine is { IsRunning: true } && BoxPorts.Gadget != null;
            var live = runs ? engine.GetVirtualControllers() : null;
            List<Seat> on = null;
            bool all = false;
            // A slot whose device is there comes ahead of one whose device is
            // off, which has nothing to send yet.
            var slots = Enumerable.Range(0, Math.Min(InputManager.MaxPads, main.Pads.Count));
            foreach (int slot in runs ? slots.OrderBy(s => engine.HasDeviceOn(s) ? 0 : 1) : slots)
            {
                string words = "";
                // A slot that took another one's controller in a swap has it
                // and keeps the mark of its own failed create.
                if (runs && live[slot] == null && SettingsManager.SlotCreated[slot] && SettingsManager.SlotEnabled[slot]
                    && engine.IsVirtualControllerCreateFailed(slot))
                {
                    on ??= Seats(engine, coming: true);
                    // Nobody uses this one either, so the others keep the
                    // places their devices will come back to.
                    if (!all && !engine.HasDeviceOn(slot))
                    {
                        all = true;
                        on.AddRange(Empty(engine, on));
                    }
                    if (LeftOut(engine, slot) is { } seat) words = Look(engine, seat, on);
                }
                main.Pads[slot].TakeCableNote(words);
                Say(main, slot, words);
            }
        }

        /// <summary>The words for a controller the port left out, or none once
        /// it fits. It is then made at the second look that finds it so, and
        /// counts as there for the ones left out after it. One that fails again
        /// is left until something about the others changes. One whose device
        /// is off is left as it is: PadForge makes it once the device is back,
        /// and one that counted as made would keep its place until
        /// then.</summary>
        private string Look(InputManager engine, Seat seat, List<Seat> on)
        {
            var hash = new HashCode();
            hash.Add(seat.Type);
            hash.Add(seat.Preset);
            foreach (var device in seat.Devices) Add(ref hash, device);
            foreach (var other in on)
            {
                hash.Add(other.Slot);
                foreach (var device in other.Devices) Add(ref hash, device);
            }
            int now = hash.ToHashCode() | 1;
            bool first = _seen[seat.Slot] != now;
            bool fits = Takes(on.SelectMany(s => s.Devices), seat);
            if (first)
            {
                _seen[seat.Slot] = now;
                _tried[seat.Slot] = false;
                _found[seat.Slot] = fits ? null : Find(seat, on);
            }
            if (!fits) return Words(seat.Slot, _found[seat.Slot]);
            on.Add(seat);
            if (!first && !_tried[seat.Slot] && engine.HasDeviceOn(seat.Slot))
            {
                _tried[seat.Slot] = true;
                _line("cable-room: slot " + seat.Slot + " has room now, and its controller is made again");
                engine.CreateAgain(seat.Slot);
            }
            return "";
        }

        /// <summary>A device as the port's rule reads it (BoxGadget.Refusal),
        /// by the bytes of its descriptors. Each create that is turned away
        /// makes them anew, and that is no change.</summary>
        private static void Add(ref HashCode hash, BoxDeviceInfo device)
        {
            hash.Add(device.ProfileId);
            hash.Add(device.FormId);
            hash.Add(device.HighSpeed);
            hash.Add(device.GamepadAlone);
            hash.AddBytes(device.Configuration);
        }

        /// <summary>The message line beside it. PadForge writes there that the
        /// controller could not be created, and the words go under it, change
        /// with it and leave with it. Another message stays as it
        /// is.</summary>
        private void Say(MainViewModel main, int slot, string words)
        {
            string line = "";
            if (words.Length > 0)
            {
                string failed = string.Format(Strings.Instance.Status_Error_Format,
                    string.Format(Strings.Instance.Status_SlotCreateFailed_Format, Label(slot)));
                line = failed + "\n" + words;
                if (main.StatusText == failed)
                {
                    _said[slot] = line;
                    main.SetStatus(line, persist: true);
                    return;
                }
            }
            string said = _said[slot];
            if (said == null || said == line) return;
            _said[slot] = line.Length > 0 && main.StatusText == said ? line : null;
            if (main.StatusText == said) main.SetStatus(line, persist: line.Length > 0);
        }

        /// <summary>The words over a controller's page: that it cannot share
        /// the cable, and the change that would let it.</summary>
        internal static string Words(int slot, Change change) =>
            change == null ? Strings.Get("Box_CableRoom_None")
            : change.Slot == slot ? string.Format(Strings.Get("Box_CableRoom_Own_Format"), Name(change))
            : string.Format(Strings.Get("Box_CableRoom_Other_Format"), Label(change.Slot), Name(change));

        /// <summary>A slot's name as PadForge's message line gives it
        /// (InputManager.SlotLabel).</summary>
        internal static string Label(int slot)
        {
            int shown = SettingsManager.SlotOrders.GetGlobalSlotNumber(slot);
            return string.Format(Strings.Instance.Main_VirtualController_Format, shown > 0 ? shown : slot + 1);
        }

        /// <summary>The preset's name in the Preset list, after the type to
        /// pick first where the controller has another.</summary>
        internal static string Name(Change change)
        {
            string name = HMaestroProfileCatalog.DisplayName(HMaestroProfileCatalog.GetProfileById(change.Preset));
            return !change.Retype ? name : (change.Type switch
            {
                VirtualControllerType.Xbox => Strings.Instance.ControllerType_Xbox,
                VirtualControllerType.Nintendo => Strings.Instance.ControllerType_Nintendo,
                _ => Strings.Instance.ControllerType_PlayStation,
            }) + ", " + name;
        }

        /// <summary>The controller a slot asks for while the port has turned it
        /// away, with every device it needs, or null when its create failed for
        /// another reason. A device of a slot's own layout is known from the
        /// create that was turned away. Seven devices fill the port, and an
        /// eighth is turned away before it is made
        /// (PortDevice.Take).</summary>
        private static Seat LeftOut(InputManager engine, int slot)
        {
            var type = engine.SlotControllerTypes[slot];
            if (!PortDevice.Refused(slot, type, out var refused)) return null;
            string preset = Preset(engine, slot, type);
            // A preset picked since then that failed before it asked for a port,
            // as one that the catalog does not have. An Xbox pad's Bluetooth
            // preset asks under the wired model's name (HMContext.CableModel).
            if (InputManager.GetDefaultProfileId(type) != null
                && (HMaestroProfileCatalog.GetProfileById(preset) is not { } profile
                    || refused != null && refused.ProfileId != profile.Id && refused.ProfileId != Form(preset)?.ProfileId)) return null;
            var devices = Asks(engine, slot, type, preset, refused);
            return devices.Length == 0 ? null : new Seat(slot, type, preset, devices);
        }

        /// <summary>The devices a slot asks the port for: a keyboard and a
        /// mouse, the MIDI function, or <paramref name="known"/>, else its
        /// preset's form.</summary>
        private static BoxDeviceInfo[] Asks(InputManager engine, int slot, VirtualControllerType type, string preset, BoxDeviceInfo known = null) =>
            type switch
            {
                VirtualControllerType.KeyboardMouse => Halves(engine, slot),
                VirtualControllerType.Midi => new[] { BoxMidiEndpoint.OnCable },
                _ => (known ?? Form(preset)) is { } device ? new[] { device } : Array.Empty<BoxDeviceInfo>(),
            };

        /// <summary>The controllers on the port, without the box's own keyboard
        /// and mouse, which leave for a controller (BoxGadget.Plug). With
        /// <paramref name="coming"/> also those that have a place on it and are
        /// not there, as while their preset changes. A controller that is left
        /// out must not take that place. One whose device is off keeps its
        /// place against a controller in use only as long as PadForge leaves
        /// its controller on the port, and against the others also after that
        /// (Empty).
        ///
        /// A key names a place in the list, and a controller stays where it is
        /// when its slot moves past one whose device is off
        /// (InputManager.RerouteVirtualControllersForReorder). So each slot
        /// first takes the device of the controller it holds, and the others,
        /// as one that is being made, are the slot's they are made
        /// for.</summary>
        private static List<Seat> Seats(InputManager engine, bool coming)
        {
            var on = PortDevice.OnPorts().Where(p => !p.Device.Yields).ToList();
            var seats = new List<Seat>();
            var live = engine.GetVirtualControllers();
            var held = new BoxDeviceInfo[InputManager.MaxPads][];
            for (int slot = 0; slot < InputManager.MaxPads; slot++)
            {
                if (live[slot] is not HMaestroVirtualController vc || PortLink.ControllerOf(vc) is not { } controller) continue;
                held[slot] = on.Where(p => ReferenceEquals(p.Controller, controller)).Select(p => p.Device).ToArray();
                on.RemoveAll(p => ReferenceEquals(p.Controller, controller));
            }
            for (int slot = 0; slot < InputManager.MaxPads; slot++)
            {
                if (!SettingsManager.SlotCreated[slot]) continue;
                var type = engine.SlotControllerTypes[slot];
                string preset = Preset(engine, slot, type);
                var devices = held[slot] ?? Array.Empty<BoxDeviceInfo>();
                if (devices.Length == 0)
                {
                    bool Its((int Pad, string Key, HMController Controller, BoxDeviceInfo Device) p) => p.Pad == slot && PortDevice.IsOf(p.Key, type);
                    devices = on.Where(Its).Select(p => p.Device).ToArray();
                    on.RemoveAll(Its);
                }
                if (devices.Length == 0 && coming && SettingsManager.SlotEnabled[slot] && !engine.IsVirtualControllerCreateFailed(slot)
                    && engine.HasDeviceOn(slot))
                    devices = Asks(engine, slot, type, preset);
                if (devices.Length > 0) seats.Add(new Seat(slot, type, preset, devices));
            }
            if (on.Count > 0) seats.Add(new Seat(-1, VirtualControllerType.Midi, null, on.Select(p => p.Device).ToArray()));
            return seats;
        }

        /// <summary>The places of the controllers that PadForge took off the
        /// port for a device that is off, and that are not in
        /// <paramref name="on"/>. One pad can play two controllers that do not
        /// fit side by side. While it is off neither is in use, and the one
        /// that had the port has it again when the pad is back.</summary>
        private static List<Seat> Empty(InputManager engine, List<Seat> on)
        {
            var places = new List<Seat>();
            for (int slot = 0; slot < InputManager.MaxPads; slot++)
            {
                if (!SettingsManager.SlotCreated[slot] || !SettingsManager.SlotEnabled[slot] || engine.IsVirtualControllerCreateFailed(slot)
                    || engine.HasDeviceOn(slot) || on.Any(s => s.Slot == slot)) continue;
                var type = engine.SlotControllerTypes[slot];
                string preset = Preset(engine, slot, type);
                var devices = Asks(engine, slot, type, preset);
                if (devices.Length > 0) places.Add(new Seat(slot, type, preset, devices));
            }
            return places;
        }

        /// <summary>The keyboard and the mouse a Keyboard + Mouse slot asks for
        /// now, or none while it has nothing to send (KbmDefaults).</summary>
        private static BoxDeviceInfo[] Halves(InputManager engine, int slot)
        {
            var build = engine.DesiredKbmBuild(slot);
            return new[] { Form(build.Keyboard), Form(build.Mouse) }.Where(d => d != null).ToArray();
        }

        private static string Preset(InputManager engine, int slot, VirtualControllerType type) =>
            engine.SlotProfileIds[slot] is { Length: > 0 } id ? id : InputManager.GetDefaultProfileId(type);

        /// <summary>The one change of preset that gives every device room, or
        /// null when none does: on the controller left out first, then on each
        /// one on the port.</summary>
        internal static Change Find(Seat leftOut, IReadOnlyList<Seat> on)
        {
            foreach (var (type, preset) in Tries(leftOut, on))
                if (Form(preset) is { } form && Takes(on.SelectMany(s => s.Devices), leftOut with { Devices = new[] { form } }))
                    return new Change(leftOut.Slot, type, preset, type != leftOut.Type);
            foreach (var seat in on)
                foreach (var (type, preset) in Tries(seat, on.Where(s => s != seat).Prepend(leftOut)))
                    if (Form(preset) is { } form
                        && Takes(on.Where(s => s != seat).SelectMany(s => s.Devices).Append(form), leftOut))
                        return new Change(seat.Slot, type, preset, type != seat.Type);
            return null;
        }

        /// <summary>The presets to try on a controller beside
        /// <paramref name="others"/>. What they have comes first: the cable has
        /// the numbers of one controller, and a game that goes by them takes
        /// each of the others for one of its kind. Then come the nearest to
        /// its own, a DualSense without its audio for any DualSense, a retail
        /// Xbox 360 pad, which shares the board's own loopback host alone, or
        /// the first Switch's Pro Controller, and a DualShock 4 for any.
        /// An Xbox One S pad's Bluetooth form would fit too and is not named,
        /// since over a cable a computer reads it as a plain HID pad
        /// (HMContext.CableModel). A Keyboard + Mouse or MIDI controller has no
        /// preset, and an Extended one is what its own cards say.</summary>
        private static IEnumerable<(VirtualControllerType Type, string Preset)> Tries(Seat seat, IEnumerable<Seat> others)
        {
            if (seat.Slot < 0 || InputManager.GetDefaultProfileId(seat.Type) == null) yield break;
            string own = seat.Preset ?? "";
            if (Retail(seat.Type))
                foreach (var other in others)
                    if (other.Slot >= 0 && Retail(other.Type) && other.Preset is { Length: > 0 } shared && shared != own)
                        yield return (other.Type, shared);
            string near = seat.Type switch
            {
                VirtualControllerType.PlayStation when own.StartsWith("dualsense-edge", StringComparison.Ordinal) => "dualsense-edge",
                VirtualControllerType.PlayStation when own.StartsWith("dualsense", StringComparison.Ordinal) => "dualsense",
                VirtualControllerType.Xbox => "xbox-360-wired",
                VirtualControllerType.Nintendo => InputManager.DefaultNintendoProfileId,
                _ => null,
            };
            if (near != null && near != own) yield return (seat.Type, near);
            if (Plain != own && Plain != near) yield return (VirtualControllerType.PlayStation, Plain);
        }

        private static bool Retail(VirtualControllerType type) =>
            type is VirtualControllerType.Xbox or VirtualControllerType.PlayStation or VirtualControllerType.Nintendo;

        /// <summary>Whether the port takes <paramref name="seat"/>'s devices
        /// beside <paramref name="others"/>. The box's own keyboard and mouse
        /// take the speed of the devices they join (BoxInput.Model).</summary>
        private static bool Takes(IEnumerable<BoxDeviceInfo> others, Seat seat)
        {
            var on = others.ToList();
            foreach (var device in seat.Devices)
            {
                var one = device.Yields && on.Count > 0 ? device with { HighSpeed = on[0].HighSpeed } : device;
                if (BoxGadget.Refusal(one, on) != null) return false;
                on.Add(one);
            }
            return true;
        }

        /// <summary>What a preset, a keyboard or a mouse of the catalog puts on
        /// the port, or null for one the box cannot present.</summary>
        internal static BoxDeviceInfo Form(string id) =>
            HMaestroProfileCatalog.GetProfileById(id) is { } profile
                ? s_forms.GetValue(profile, static p => new Held(HMContext.OnCable(p))).Device : null;

        /// <summary>The presets that have more endpoints than the box's port
        /// even alone (BoxGadget.Refusal), by id. The page lists them for no
        /// slot (web/pages/pad.js, presetsOf). Kept with PadForge's list of
        /// profiles, which a reload of the catalog replaces.</summary>
        internal static IReadOnlyList<string> TooLarge()
        {
            var all = HMaestroProfileCatalog.AllProfiles;
            var known = s_tooLarge;
            if (known.Ids != null && ReferenceEquals(known.Of, all) && known.Count == all.Count) return known.Ids;
            var ids = all.Where(p => Form(p.Id) is { } form && BoxGadget.Refusal(form, Array.Empty<BoxDeviceInfo>()) != null).Select(p => p.Id).ToArray();
            s_tooLarge = (all, all.Count, ids);
            return ids;
        }

        private static (object Of, int Count, string[] Ids) s_tooLarge;

        /// <summary>The change of preset that would let the box's own keyboard
        /// and mouse onto the port, or null when none would.</summary>
        internal static Change ForKeys(InputManager engine)
        {
            if (engine == null || Form(BoxInput.KeyboardId) is not { } keyboard || Form(BoxInput.MouseId) is not { } mouse) return null;
            return Find(new Seat(-1, VirtualControllerType.KeyboardMouse, null,
                new[] { keyboard with { Yields = true }, mouse with { Yields = true } }), Seats(engine, coming: false));
        }
    }
}

namespace PadForge.Common.Input
{
    public partial class InputManager
    {
        private readonly UserSetting[] _cableRoomScratch = new UserSetting[64];

        /// <summary>Whether a device of the slot is there. Without one no pass
        /// makes the slot's controller, whatever its type (Pass 2 skips a slot
        /// whose inactive count is not 0). The model thread's, with a buffer
        /// of its own (IsSlotActive).</summary>
        internal bool HasDeviceOn(int padIndex) => IsSlotActive(padIndex, _cableRoomScratch);

        /// <summary>Lets a slot whose create failed try it again on the next
        /// pass, as a change to the slot does (CreateFailedClearReason). On
        /// Windows nothing on another slot decides whether a create goes
        /// through.</summary>
        internal void CreateAgain(int padIndex)
        {
            lock (_vcLifecycleLock)
                if (_virtualControllers[padIndex] == null) _createFailed[padIndex] = false;
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>Why the box's USB port left the slot's controller out and
        /// which change of preset would let it on, in the interface's
        /// language, or empty while it is not left out (CableRoom). The page
        /// shows it at the head of the controller's page.</summary>
        public string CableNote { get; private set; } = "";

        /// <summary>The presets the box's port can never hold
        /// (CableRoom.TooLarge), which the page's Preset leaves out.</summary>
        public System.Collections.Generic.IReadOnlyList<string> PresetsLeftOut => BoxModel.CableRoom.TooLarge();

        /// <summary>Takes the line and raises the change, as display state and
        /// not a setting (TakeKeysHeldNote).</summary>
        internal void TakeCableNote(string words)
        {
            if (string.Equals(CableNote, words, StringComparison.Ordinal)) return;
            CableNote = words;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(CableNote)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
