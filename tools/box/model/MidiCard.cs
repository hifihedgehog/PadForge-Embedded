// A MIDI slot's card under the picture's card (PadPage.xaml 4538-4628) on the
// box. A lines.json slice, PadPage.MidiConfigBar.cs, copies the card's boxes,
// the page's re-read of the slot's MIDI config and its fill of the boxes
// (PadPage.xaml.cs 6148-6188 at bb59658c8, without the legacy port's picker at 6186) and
// the boxes' handlers (6310-6354). PadPage.MidiSettingResets.cs copies the
// rows' resets and Reset All (PadPage.SettingResets.cs 46-115). This file
// wires them on the pad's own page, as PadForge's page fills the card as it
// loads (548), when its pad changes (779) and when the slot's type changes
// (4524), and gives the page what the boxes hold and its ways into the
// handlers the XAML attaches to them (PageRoot.MidiCard.cs). The Output Port
// row (4554-4567) shows under the legacy Windows MIDI API alone
// (IsLegacyMidi), which the box does not have, so it has no part here.
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Input;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    /// <summary>
    /// What the MIDI card's boxes hold, as the page reads and sets them. A
    /// member's setter changes its box as a person typing there does, and
    /// the box's handlers run on its LostFocus and Enter, which the page
    /// sends as calls (4572, 4594, 4601, 4608, 4615 and 4622). The page
    /// hears each member whose value changed.
    /// </summary>
    public sealed class MidiConfigBar : INotifyPropertyChanged
    {
        readonly PadViewModel _pad;

        public event PropertyChangedEventHandler PropertyChanged;

        internal MidiConfigBar(PadViewModel pad)
        {
            _pad = pad;
            _heard = PageProps.Select(p => p.GetValue(this)).ToArray();
        }

        /// <summary>The members the page reads, which PageRoot.MidiCard.cs
        /// gives the channel as the card's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "MidiChannelBoxText", "MidiCcCountBoxText", "MidiStartCcBoxText", "MidiNoteCountBoxText",
            "MidiStartNoteBoxText", "MidiVelocityBoxText",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(MidiConfigBar).GetProperty(n)).ToArray();

        readonly object[] _heard;

        /// <summary>The pad's own page, which holds the boxes and runs their
        /// handlers. Null until the sidebar lists the pad.</summary>
        Views.PadPage Page => _pad.ExtendedCardPage;

        /// <summary>Raises each member whose value differs from what the page
        /// last heard, as WPF sets a binding's target only when the value
        /// differs.</summary>
        internal void Changed()
        {
            for (int i = 0; i < PageProps.Length; i++)
            {
                var now = PageProps[i].GetValue(this);
                if (Equals(_heard[i], now)) continue;
                _heard[i] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        static string TextOf(System.Windows.Controls.TextBox box) => box?.Text ?? string.Empty;

        public string MidiChannelBoxText { get => TextOf(Page?.MidiChannelBox); set => Page?.SetMidiBoxText(Page.MidiChannelBox, value); }
        public string MidiCcCountBoxText { get => TextOf(Page?.MidiCcCountBox); set => Page?.SetMidiBoxText(Page.MidiCcCountBox, value); }
        public string MidiStartCcBoxText { get => TextOf(Page?.MidiStartCcBox); set => Page?.SetMidiBoxText(Page.MidiStartCcBox, value); }
        public string MidiNoteCountBoxText { get => TextOf(Page?.MidiNoteCountBox); set => Page?.SetMidiBoxText(Page.MidiNoteCountBox, value); }
        public string MidiStartNoteBoxText { get => TextOf(Page?.MidiStartNoteBox); set => Page?.SetMidiBoxText(Page.MidiStartNoteBox, value); }
        public string MidiVelocityBoxText { get => TextOf(Page?.MidiVelocityBox); set => Page?.SetMidiBoxText(Page.MidiVelocityBox, value); }

        internal void BoxLostFocus(string box) => Page?.MidiBoxLostFocus(box);
        internal void BoxKeyDown(string box, string key) => Page?.MidiBoxKeyDown(box, key);
        internal void ResetAll() => Page?.MidiResetAll();
        internal void ResetSetting(string tag) => Page?.MidiResetSetting(tag);
    }

    public partial class PadViewModel
    {
        MidiConfigBar _midiConfigBar;

        /// <summary>What the pad's MIDI card holds, which the page shows while
        /// the card does (ShowMidiCard).</summary>
        public MidiConfigBar MidiConfigBar => _midiConfigBar ??= new MidiConfigBar(this);
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>The card's wiring on the pad's own page: the page hears the
        /// slot's MIDI config (OnMidiConfigBarPropertyChanged) and the slot's
        /// type (4524), and fills the card as it loads (548 and 779). The page
        /// hears what the boxes hold after each.</summary>
        internal void WireMidiCard()
        {
            if (DataContext is not PadViewModel vm) return;
            if (vm.MidiConfig != null)
                vm.MidiConfig.PropertyChanged += (s, e) =>
                {
                    OnMidiConfigBarPropertyChanged(s, e);
                    vm.MidiConfigBar.Changed();
                };
            vm.PropertyChanged += (_, e) =>
            {
                if (e.PropertyName != nameof(PadViewModel.OutputType)) return;
                SyncMidiConfigBar();
                vm.MidiConfigBar.Changed();
            };
            SyncMidiConfigBar();
            vm.MidiConfigBar.Changed();
        }

        static RoutedEventArgs MidiArgs() => new();

        /// <summary>Whether the card shows: by the pad's ShowMidiCard
        /// (4540), and a box in a collapsed card takes no key.</summary>
        bool MidiCardShown => DataContext is PadViewModel { ShowMidiCard: true };

        internal void SetMidiBoxText(System.Windows.Controls.TextBox box, string text)
        {
            if (!MidiCardShown || box == null) return;
            box.Text = text ?? string.Empty;
            (DataContext as PadViewModel)?.MidiConfigBar.Changed();
        }

        System.Windows.Controls.TextBox MidiBox(string name) => name switch
        {
            "MidiChannelBox" => MidiChannelBox,
            "MidiCcCountBox" => MidiCcCountBox,
            "MidiStartCcBox" => MidiStartCcBox,
            "MidiNoteCountBox" => MidiNoteCountBox,
            "MidiStartNoteBox" => MidiStartNoteBox,
            "MidiVelocityBox" => MidiVelocityBox,
            _ => null,
        };

        /// <summary>A box losing the focus: MidiConfig_Changed (6310), which
        /// every box of the card attaches.</summary>
        internal void MidiBoxLostFocus(string name)
        {
            var box = MidiBox(name);
            if (!MidiCardShown || box == null) return;
            MidiConfig_Changed(box, MidiArgs());
            (DataContext as PadViewModel)?.MidiConfigBar.Changed();
        }

        /// <summary>A key in a box: MidiConfig_KeyDown (6312-6316), which
        /// acts on Enter alone.</summary>
        internal void MidiBoxKeyDown(string name, string key)
        {
            var box = MidiBox(name);
            if (!MidiCardShown || box == null || key != "Enter") return;
            ApplyMidiConfigValues();
            (DataContext as PadViewModel)?.MidiConfigBar.Changed();
        }

        /// <summary>Reset All in the card's head (4544-4552):
        /// ResetMidiAll_Click (PadPage.SettingResets.cs 51-58).</summary>
        internal void MidiResetAll()
        {
            if (!MidiCardShown) return;
            ResetMidiAll_Click(this, MidiArgs());
            (DataContext as PadViewModel)?.MidiConfigBar.Changed();
        }

        /// <summary>A row's reset: ResetMidiSetting_Click (46-49) with the
        /// button's Tag.</summary>
        internal void MidiResetSetting(string tag)
        {
            if (!MidiCardShown || string.IsNullOrEmpty(tag)) return;
            ResetMidiSetting_Click(new FrameworkElement { Tag = tag }, MidiArgs());
            (DataContext as PadViewModel)?.MidiConfigBar.Changed();
        }
    }
}
