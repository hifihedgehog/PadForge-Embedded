// Each Xbox 360 pad's layout on the box's USB device port: the game
// controller interface alone, or a retail pad's four interfaces as
// HIDMaestro presents them. The user picks one for each
// pad, since a host may want either. PadForge has no such setting:
// HIDMaestro presents each pad on Windows on a port of its own. The box's
// one port holds 7 IN and 7 OUT endpoints, and the pick spends them, 1 and 1
// for the interface alone, 4 and 3 for the four (BoxGadget.Refusal). The
// pad header shows the pick in its Preset bar while the slot's profile
// presents HIDMaestro's wired XUSB function (web/pages/pad.js,
// renderPreset). Its words are the box's own, in the interface's language
// (PlatformWords.cs, the keys that start with Box_Layout).
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Text.Json;
using HIDMaestro.Internal.Usbip;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Resources.Strings;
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
        static readonly List<Xbox360LayoutBar> s_bars = new();
        // A delete the picks wait on: the slot deleted and the slots made
        // before it ran (BeforeDelete).
        static (int Deleted, bool[] Before)? s_pending;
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
            {
                ApplyPending();
                return Picks().TryGetValue(padIndex.ToString(CultureInfo.InvariantCulture), out var v) ? v : Four;
            }
        }

        /// <summary>Keeps the pad's pick, and writes the file through a
        /// temporary one as PageServer writes box.json. A file that cannot be
        /// written leaves the pick held until the program stops.</summary>
        static void Put(int padIndex, string layout)
        {
            lock (s_lock)
            {
                ApplyPending();
                var picks = Picks();
                string key = padIndex.ToString(CultureInfo.InvariantCulture);
                if (layout == Four) picks.Remove(key);
                else picks[key] = layout;
                Save(picks);
            }
        }

        /// <summary>Writes the picks to their file. Called under s_lock.</summary>
        static void Save(Dictionary<string, string> picks)
        {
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

        /// <summary>Notes that slot <paramref name="padIndex"/> is deleted
        /// next. It runs on the model thread's dispatcher pass right before
        /// DeleteSlotNow's, so the slots it reads are the ones that delete
        /// starts from, and <see cref="AfterDelete"/> runs on the pass
        /// after. PadForge compacts the slots after a delete, so each slot
        /// above it moves down into the index it frees (InputService.cs
        /// OnSlotDeleted and CompactSlotsForGaps), and moves by hand what it
        /// keeps outside the profile, as it does each slot's sound volume.
        /// The picks are kept by index, so they move the same way: the slots
        /// left, in index order, onto 0, 1, 2 and on.</summary>
        internal static void BeforeDelete(int padIndex)
        {
            lock (s_lock)
                s_pending = (padIndex, (bool[])SettingsManager.SlotCreated.Clone());
        }

        /// <summary>Moves the picks if the delete ran, forgets the delete
        /// if it did not, and shows each made bar its pad's pick.</summary>
        internal static void AfterDelete()
        {
            lock (s_lock)
            {
                ApplyPending();
                s_pending = null;
            }
            ReloadBars();
        }

        /// <summary>Forgets every pick, as the Reset to Defaults that
        /// deletes every controller does. It runs after the reset, whose
        /// deletes call nothing here.</summary>
        internal static void Forget()
        {
            lock (s_lock)
            {
                s_pending = null;
                var picks = Picks();
                if (picks.Count == 0) return;
                picks.Clear();
                Save(picks);
            }
            ReloadBars();
        }

        /// <summary>Shows each made bar its pad's pick. Runs on the model
        /// thread, where the page reads and sets the bars.</summary>
        static void ReloadBars()
        {
            Xbox360LayoutBar[] bars;
            lock (s_lock) bars = s_bars.ToArray();
            foreach (var bar in bars) bar.Reload();
        }

        /// <summary>Moves the picks for the pending delete once PadForge has
        /// compacted the slots: one slot fewer than before and no gap below
        /// a made slot, the layout CompactSlotsForGaps leaves. A pad made
        /// while the delete runs reads its pick through Get, which moves
        /// them first. Called under s_lock.</summary>
        static void ApplyPending()
        {
            if (s_pending is not (int deleted, bool[] before)) return;
            if (deleted < 0 || deleted >= before.Length)
            {
                s_pending = null;
                return;
            }
            var now = SettingsManager.SlotCreated;
            int was = 0, left = 0;
            foreach (bool c in before)
                if (c) was++;
            bool gap = false;
            foreach (bool c in now)
            {
                if (!c) { gap = true; continue; }
                if (gap) return;
                left++;
            }
            if (!before[deleted] || left != was - 1) return;
            s_pending = null;
            var picks = Picks();
            var moved = new Dictionary<string, string>(StringComparer.Ordinal);
            for (int p = 0, rank = 0; p < before.Length; p++)
            {
                if (!before[p] || p == deleted) continue;
                if (picks.TryGetValue(p.ToString(CultureInfo.InvariantCulture), out var v))
                    moved[rank.ToString(CultureInfo.InvariantCulture)] = v;
                rank++;
            }
            picks.Clear();
            foreach (var kv in moved) picks[kv.Key] = kv.Value;
            Save(picks);
        }

        internal static void Register(Xbox360LayoutBar bar)
        {
            lock (s_lock) s_bars.Add(bar);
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

        /// <summary>PadForge's engine, set by BoxCore.</summary>
        internal static Func<InputManager> Engine;

        /// <summary>The pad that holds <paramref name="controller"/> now, or
        /// while none does, as during its create, the one it is made for. Its
        /// key does not tell: it names a place in the list, which another pad
        /// can take while the controller is made, and after that when a pad
        /// moves past one whose device is off
        /// (InputManager.RerouteVirtualControllersForReorder).</summary>
        internal static int PadOf(HIDMaestro.HMController controller, int madeFor)
        {
            if (controller != null && Engine?.Invoke()?.GetVirtualControllers() is { } live)
                for (int p = 0; p < live.Length; p++)
                    if (live[p] is HMaestroVirtualController vc && ReferenceEquals(PortLink.ControllerOf(vc), controller)) return p;
            return madeFor;
        }

        /// <summary>Whether the device made for the pad
        /// <paramref name="madeFor"/>, or held by
        /// <paramref name="controller"/>, presents its game controller
        /// interface alone: it is the wired XUSB function, and its pad picked
        /// the interface alone.</summary>
        internal static bool GamepadAlone(int madeFor, UsbPresentation presentation, HIDMaestro.HMController controller = null) =>
            IsWired(presentation) && PadOf(controller, madeFor) is int pad && pad >= 0 && Get(pad) == Alone;

        /// <summary>Takes the pad's new pick. A pad on the port now is
        /// presented again in the new layout, which the port refuses as it
        /// refuses a create whose device does not fit beside the devices on
        /// it, and the pick then stays as it was. Returns that refusal, or
        /// null once the pick is kept.</summary>
        internal static string Pick(PadViewModel pad, string layout)
        {
            int index = pad.PadIndex;
            // Held from the port's answer to the kept pick, so a create that
            // plugs the pad meanwhile reads the pick after it is kept
            // (AfterPlug).
            lock (s_lock)
            {
                string refusal = HIDMaestro.PortDevice.Relayout(index, layout == Alone, () => Refused(index, layout));
                if (refusal == null) Put(index, layout);
                return refusal;
            }
        }

        /// <summary>Called once a create's device is on the port, in the
        /// layout <paramref name="plugged"/> the create read from the pick
        /// before it plugged. A pick made while the create ran found no
        /// device on the port to present again, so the device takes it now
        /// through <paramref name="relayout"/>, the port's Relayout. A layout
        /// the port refuses puts the pick back to the one presented, as Pick
        /// leaves a pick the port refuses, and the bars show it on the model
        /// thread.</summary>
        internal static void AfterPlug(int pad, UsbPresentation presentation, bool plugged,
            Func<bool, Action, string> relayout)
        {
            if (!IsWired(presentation) || pad < 0) return;
            lock (s_lock)
            {
                string layout = Get(pad);
                if ((layout == Alone) == plugged || relayout(layout == Alone, () => Refused(pad, layout)) == null) return;
                Put(pad, plugged ? Alone : Four);
            }
            System.Windows.Application.Current?.Dispatcher.BeginInvoke(new Action(ReloadBars));
        }

        /// <summary>The port refused <paramref name="layout"/> on the
        /// relayout's own thread after the pick was kept: a plug that came
        /// first left no room for it (BoxGadget.Relayout). The pick goes back
        /// to the layout the device still presents, unless the pad was picked
        /// again since, and the bars show it on the model thread.</summary>
        static void Refused(int padIndex, string layout)
        {
            lock (s_lock)
            {
                if (Get(padIndex) != layout) return;
                Put(padIndex, layout == Alone ? Four : Alone);
            }
            System.Windows.Application.Current?.Dispatcher.BeginInvoke(new Action(ReloadBars));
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
        static Xbox360LayoutChoice[] MakeChoices() => new Xbox360LayoutChoice[]
        {
            new() { Id = Xbox360Layouts.Alone, Name = Strings.Get("Box_Layout_Alone") },
            new() { Id = Xbox360Layouts.Four, Name = Strings.Get("Box_Layout_Four") },
        };

        readonly PadViewModel _pad;
        // Kept until the language changes: the page draws the list again
        // for a new one (web/pages/pad.js, fill).
        Xbox360LayoutChoice[] _choices = MakeChoices();
        bool _shown;
        string _layout;

        public event PropertyChangedEventHandler PropertyChanged;

        internal Xbox360LayoutBar(PadViewModel pad)
        {
            _pad = pad;
            _shown = ComputeShown();
            _layout = Xbox360Layouts.Get(pad.PadIndex);
            Xbox360Layouts.Register(this);
            // Strings holds the bar weakly (Strings.Designer.cs 46, 71), and
            // the pad holds the bar.
            Strings.CultureChanged += Reword;
            pad.PropertyChanged += (_, e) =>
            {
                // PadForge raises AvailableProfiles when its catalog loads
                // again (PadViewModel.cs 123-127 at 87cb34a07) and with the type's change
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

        public string Label => Strings.Get("Box_Layout");

        public IReadOnlyList<Xbox360LayoutChoice> Choices => _choices;

        void Reword()
        {
            _choices = MakeChoices();
            Raise(nameof(Label));
            Raise(nameof(Choices));
        }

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

        /// <summary>Takes its pad's pick again, as after a delete moved the
        /// picks (Xbox360Layouts.BeforeDelete).</summary>
        internal void Reload()
        {
            string layout = Xbox360Layouts.Get(_pad.PadIndex);
            if (layout == _layout) return;
            _layout = layout;
            Raise(nameof(Layout));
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
