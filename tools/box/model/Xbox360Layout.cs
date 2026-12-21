// Each Xbox 360 pad's layout on the box's USB device port: the game
// controller interface alone, or a retail pad's four interfaces as
// HIDMaestro presents them.
// The user picks it for each pad. PadForge has no such setting:
// HIDMaestro presents each pad on Windows on a port of its own. The box's
// one port holds 7 IN and 7 OUT endpoints, and the pick spends them, 1 and 1
// for the interface alone, 4 and 3 for the four (BoxGadget.Refusal). The
// pad header shows the pick in its Preset bar while the slot's profile
// presents HIDMaestro's wired XUSB function (web/pages/pad.js,
// renderPreset). Its words are the box's own and stay English in every
// language, since PadForge's tables carry none for it.
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Text.Json;
using HIDMaestro.Internal.Usbip;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Services;
using PadForge.ViewModels;

namespace BoxModel
{
    /// <summary>The picks by pad index, kept in xbox360-layouts.json beside
    /// PadForge's settings file. A pad with no pick presents the four
    /// interfaces, as every Xbox 360 pad on the box did before the
    /// pick.</summary>
    public static class Xbox360Layouts
    {
        public const string Alone = "gamepad", Four = "four";
        const string FileName = "xbox360-layouts.json";

        static readonly object s_lock = new();
        static Dictionary<string, string> s_picks;
        static readonly Dictionary<string, bool> s_wired = new(StringComparer.OrdinalIgnoreCase);

        static string FilePath =>
            Path.Combine(Path.GetDirectoryName(Path.GetFullPath(SettingsService.FindSettingsFile())) ?? ".", FileName);

        static Dictionary<string, string> Picks()
        {
            if (s_picks != null) return s_picks;
            s_picks = new Dictionary<string, string>(StringComparer.Ordinal);
            try
            {
                string path = FilePath;
                if (File.Exists(path))
                    foreach (var kv in JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path)) ?? new())
                        if (kv.Value is Alone or Four) s_picks[kv.Key] = kv.Value;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { }
            return s_picks;
        }

        /// <summary>The pad's pick, <see cref="Four"/> when it has
        /// none.</summary>
        public static string Get(int padIndex)
        {
            lock (s_lock)
                return Picks().TryGetValue(padIndex.ToString(CultureInfo.InvariantCulture), out var v) ? v : Four;
        }

        /// <summary>Keeps the pad's pick, and writes the file through a
        /// temporary one as PageServer writes box.json. A file that cannot be
        /// written leaves the pick held until the program stops.</summary>
        static void Put(int padIndex, string layout)
        {
            lock (s_lock)
            {
                var picks = Picks();
                string key = padIndex.ToString(CultureInfo.InvariantCulture);
                if (layout == Four) picks.Remove(key);
                else picks[key] = layout;
                try
                {
                    string path = FilePath, tmp = path + ".tmp";
                    using (var f = new FileStream(tmp, FileMode.Create, FileAccess.Write))
                    {
                        JsonSerializer.Serialize(f, picks);
                        f.Flush(flushToDisk: true);
                    }
                    File.Move(tmp, path, overwrite: true);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            }
        }

        /// <summary>Whether the profile presents HIDMaestro's wired XUSB
        /// function on USB, a retail wired pad's four interfaces
        /// (profiles/models/xusb-companion.json, function "wired"), as
        /// UsbPresentation.Resolve picks it for the create. Its other XUSB
        /// function, the wireless receiver, and every other form have no
        /// pick.</summary>
        internal static bool PresentsWired(HIDMaestro.HMProfile profile)
        {
            if (profile == null) return false;
            lock (s_wired)
            {
                if (s_wired.TryGetValue(profile.Id, out bool wired)) return wired;
                try
                {
                    wired = IsWired(UsbPresentation.Resolve(profile.Inner));
                }
                catch (Exception)
                {
                    wired = false;
                }
                return s_wired[profile.Id] = wired;
            }
        }

        internal static bool IsWired(UsbPresentation presentation) =>
            presentation != null && presentation.Kind == UsbPresentationKind.XusbFunction
            && presentation.Function?.Name == "wired";

        /// <summary>The pad whose controller carries the identity key, by
        /// PadForge's own key (HMaestroVirtualController.IdentityKeyForPad,
        /// which the engine gives each HIDMaestro create), or -1.</summary>
        internal static int PadOf(string identityKey)
        {
            if (string.IsNullOrEmpty(identityKey)) return -1;
            int colon = identityKey.LastIndexOf(':');
            if (colon < 0 || !Enum.TryParse(identityKey[(colon + 1)..], out VirtualControllerType type)) return -1;
            var order = SettingsManager.SlotOrders.GetOrderSnapshotFor(type);
            for (int p = 0; p < InputManager.MaxPads; p++)
                if (string.Equals(HMaestroVirtualController.IdentityKeyForPad(p, type, order), identityKey, StringComparison.Ordinal))
                    return p;
            return -1;
        }

        /// <summary>Whether the device made for the identity key presents its
        /// game controller interface alone: it is the wired XUSB function,
        /// and its pad picked the interface alone.</summary>
        internal static bool GamepadAlone(string identityKey, UsbPresentation presentation) =>
            IsWired(presentation) && PadOf(identityKey) is int pad && pad >= 0 && Get(pad) == Alone;

        /// <summary>Takes the pad's new pick. A pad on the port now is
        /// presented again in the new layout, which the port refuses as it
        /// refuses a create whose device does not fit beside the devices on
        /// it, and the pick then stays as it was. Returns that refusal, or
        /// null once the pick is kept.</summary>
        internal static string Pick(PadViewModel pad, string layout)
        {
            var type = pad.OutputType;
            string key = HMaestroVirtualController.IdentityKeyForPad(pad.PadIndex, type,
                SettingsManager.SlotOrders.GetOrderSnapshotFor(type));
            string refusal = HIDMaestro.PortDevice.Relayout(key, layout == Alone);
            if (refusal == null) Put(pad.PadIndex, layout);
            return refusal;
        }
    }

    /// <summary>One layout the pick lists: its id and its name.</summary>
    public sealed class Xbox360LayoutChoice
    {
        public string Id { get; init; }
        public string Name { get; init; }
    }

    /// <summary>The pick on the pad header, as the page reads and sets it:
    /// its label, its choices, the pad's pick, and whether it shows.</summary>
    public sealed class Xbox360LayoutBar : INotifyPropertyChanged
    {
        static readonly Xbox360LayoutChoice[] s_choices =
        {
            new() { Id = Xbox360Layouts.Alone, Name = "Gamepad interface alone" },
            new() { Id = Xbox360Layouts.Four, Name = "Four interfaces, as a retail pad" },
        };

        readonly PadViewModel _pad;
        bool _shown;
        string _layout;

        public event PropertyChangedEventHandler PropertyChanged;

        internal Xbox360LayoutBar(PadViewModel pad)
        {
            _pad = pad;
            _shown = ComputeShown();
            _layout = Xbox360Layouts.Get(pad.PadIndex);
            pad.PropertyChanged += (_, e) =>
            {
                // PadForge raises AvailableProfiles when its catalog loads
                // again (PadViewModel.cs 123-127) and with the type's change
                // (286-288), and an empty name for every property.
                if (!string.IsNullOrEmpty(e.PropertyName)
                    && e.PropertyName is not (nameof(PadViewModel.ProfileId) or nameof(PadViewModel.OutputType)
                        or nameof(PadViewModel.AvailableProfiles) or nameof(PadViewModel.HasHMaestroProfileBar))) return;
                bool shown = ComputeShown();
                if (shown == _shown) return;
                _shown = shown;
                Raise(nameof(Shown));
            };
        }

        public string Label => "Layout";

        public IReadOnlyList<Xbox360LayoutChoice> Choices => s_choices;

        public bool Shown => _shown;

        /// <summary>The pad's pick. A pick the port refuses, or one that is no
        /// layout, leaves the pick as it was, and the page hears it
        /// again.</summary>
        public string Layout
        {
            get => _layout;
            set
            {
                if (value is (Xbox360Layouts.Alone or Xbox360Layouts.Four) && value != _layout
                    && Xbox360Layouts.Pick(_pad, value) == null)
                    _layout = value;
                Raise(nameof(Layout));
            }
        }

        /// <summary>The Preset's rule for the slot's profile, an empty one
        /// read as its type's default (PadViewModel.PresetDisplayName),
        /// and the profile's form.</summary>
        bool ComputeShown()
        {
            if (!_pad.HasHMaestroProfileBar) return false;
            string id = string.IsNullOrEmpty(_pad.ProfileId)
                ? InputManager.GetDefaultProfileId(_pad.OutputType)
                : _pad.ProfileId;
            var profiles = _pad.AvailableProfiles;
            for (int i = 0; profiles != null && i < profiles.Count; i++)
                if (string.Equals(profiles[i].Id, id, StringComparison.OrdinalIgnoreCase))
                    return Xbox360Layouts.PresentsWired(profiles[i]);
            return false;
        }

        void Raise(string name) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        BoxModel.Xbox360LayoutBar _xbox360LayoutBar;

        /// <summary>The Xbox 360 layout pick the pad header shows beside the
        /// Preset (Xbox360Layout.cs).</summary>
        public BoxModel.Xbox360LayoutBar Xbox360LayoutBar => _xbox360LayoutBar ??= new BoxModel.Xbox360LayoutBar(this);
    }
}
