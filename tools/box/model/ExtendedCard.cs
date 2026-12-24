// The Extended card under the picture's card (PadPage.xaml 4423-4521 at b09a9a31c) on the
// box. A lines.json slice, PadPage.ExtendedCard.cs, copies the card's named
// controls, the page's hold of the slot's config (102 and 737-747), the
// card's lines of OnPadVmPropertyChanged (4523 and 4555-4566), its sync and
// its box handlers (4587-4777, without the header's Preset at 4649-4663), its
// two switches and Reset All (5593-5651) and the count boxes' handlers
// (5771-5807). PadPage.ExtendedSettingResets.cs copies a row's reset
// (PadPage.SettingResets.cs 10-44). This file wires them on the pad's own
// page, as PadForge's page wires itself when a pad becomes its DataContext
// (PadPage.xaml.cs 743-747 and 778) and when it loads (547), and gives the
// page what the controls hold and its ways into the handlers the XAML
// attaches to them (PageRoot.ExtendedCard.cs).
//
// Clone Device 1:1 (4442-4445) runs its handler, a lines.json slice
// PadPage.ExtendedClone.cs, whose notices and confirm the page shows
// (Confirm.cs). Controller Presets... (4438-4441) runs its handler, a
// lines.json slice PadPage.ExtendedImport.cs, whose dialog the page shows
// (ManagePresets.cs). The OEM Name Override row (4467-4475) is left out,
// since Step 5 writes it only
// to DirectInput's label in the registry of the PC that runs PadForge
// (InputManager.Step5.VirtualDevices.cs 452-453 and 628-629), which a host
// of the box never reads. Its handler and its reset run as PadForge's.
// Force Feedback (4514-4518) binds the slot's config itself, which the page
// sets.
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Input;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    /// <summary>
    /// What the Extended card's controls hold, as the page reads and sets
    /// them: the Customize switch, and the text of the product string box,
    /// the two id boxes and the four count boxes. A member with a setter
    /// changes its control as a person does there: a switch runs the
    /// Checked or Unchecked handler the XAML attaches when its value
    /// changes (4453), and a box takes the text, whose handlers run on the
    /// box's LostFocus and Enter, which the page sends as calls (4464,
    /// 4479, 4485, 4491, 4497, 4503 and 4509). The card's other lines change
    /// the controls too, and the page hears each member whose value
    /// changed.
    /// </summary>
    public sealed class ExtendedConfigBar : INotifyPropertyChanged
    {
        readonly PadViewModel _pad;

        public event PropertyChangedEventHandler PropertyChanged;

        internal ExtendedConfigBar(PadViewModel pad)
        {
            _pad = pad;
            _heard = PageProps.Select(p => p.GetValue(this)).ToArray();
        }

        /// <summary>The members the page reads, which PageRoot.ExtendedCard.cs
        /// gives the channel as the card's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "ExtendedCustomizeChkIsChecked", "ExtendedProductStringBoxText", "ExtendedVidBoxText",
            "ExtendedPidBoxText", "RawStickCountBoxText", "ExtendedTriggerCountBoxText", "RawPovCountBoxText",
            "RawButtonCountBoxText",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ExtendedConfigBar).GetProperty(n)).ToArray();

        // What each member read when the page last heard it.
        readonly object[] _heard;

        /// <summary>The pad's own page, which holds the controls and runs
        /// their handlers. Null until the sidebar lists the pad.</summary>
        Views.PadPage Page => _pad.ExtendedCardPage;

        /// <summary>Raises each member whose value differs from what the page
        /// last heard, as WPF sets a binding's target only when the value
        /// differs (DependencyObject.cs 1512, 3375-3387).</summary>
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

        /// <summary>ExtendedCustomizeChk.IsChecked (4451-4454).</summary>
        public bool ExtendedCustomizeChkIsChecked
        {
            get => Page?.ExtendedCustomizeChk.IsChecked == true;
            set => Page?.SetExtendedCustomizeChk(value);
        }

        /// <summary>ExtendedProductStringBox.Text (4463-4464).</summary>
        public string ExtendedProductStringBoxText
        {
            get => TextOf(Page?.ExtendedProductStringBox);
            set => Page?.SetExtendedBoxText(Page.ExtendedProductStringBox, value);
        }

        /// <summary>ExtendedVidBox.Text (4478-4479).</summary>
        public string ExtendedVidBoxText
        {
            get => TextOf(Page?.ExtendedVidBox);
            set => Page?.SetExtendedBoxText(Page.ExtendedVidBox, value);
        }

        /// <summary>ExtendedPidBox.Text (4484-4485).</summary>
        public string ExtendedPidBoxText
        {
            get => TextOf(Page?.ExtendedPidBox);
            set => Page?.SetExtendedBoxText(Page.ExtendedPidBox, value);
        }

        /// <summary>RawStickCountBox.Text (4490-4491).</summary>
        public string RawStickCountBoxText
        {
            get => TextOf(Page?.RawStickCountBox);
            set => Page?.SetExtendedBoxText(Page.RawStickCountBox, value);
        }

        /// <summary>ExtendedTriggerCountBox.Text (4496-4497).</summary>
        public string ExtendedTriggerCountBoxText
        {
            get => TextOf(Page?.ExtendedTriggerCountBox);
            set => Page?.SetExtendedBoxText(Page.ExtendedTriggerCountBox, value);
        }

        /// <summary>RawPovCountBox.Text (4502-4503).</summary>
        public string RawPovCountBoxText
        {
            get => TextOf(Page?.RawPovCountBox);
            set => Page?.SetExtendedBoxText(Page.RawPovCountBox, value);
        }

        /// <summary>RawButtonCountBox.Text (4508-4509).</summary>
        public string RawButtonCountBoxText
        {
            get => TextOf(Page?.RawButtonCountBox);
            set => Page?.SetExtendedBoxText(Page.RawButtonCountBox, value);
        }

        // The page's calls on the card's handlers.

        internal void BoxLostFocus(string box) => Page?.ExtendedBoxLostFocus(box);
        internal void BoxKeyDown(string box, string key) => Page?.ExtendedBoxKeyDown(box, key);
        internal void ResetDefaults() => Page?.ExtendedResetDefaults();
        internal void ResetSetting(string tag) => Page?.ResetExtendedSetting(tag);
        internal void Clone() => Page?.ExtendedClone();
        internal void Import() => Page?.ExtendedImport();
    }

    public partial class PadViewModel
    {
        ExtendedConfigBar _extendedConfigBar;

        /// <summary>What the pad's Extended card holds, which the page shows
        /// while the card does (ShowExtendedCard, PadViewModel.Sections.cs
        /// 159).</summary>
        public ExtendedConfigBar ExtendedConfigBar => _extendedConfigBar ??= new ExtendedConfigBar(this);

        /// <summary>The pad's own page (WireSelectedDeviceCaps), which holds
        /// the card's controls and runs their handlers. Null until the
        /// sidebar lists the pad.</summary>
        internal PadForge.Views.PadPage ExtendedCardPage => _deviceFactsPage;
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>The card's wiring on the pad's own page: the page hears
        /// the slot's config (743-747) and the pad's type and preset
        /// (4521-4584), and syncs the card as it loads (547 and 778). The
        /// page hears what the controls hold after each, so the card's own
        /// handler for the config runs before.</summary>
        internal void WireExtendedCard()
        {
            WireExtendedConfigBar();
            if (_currentExtendedConfig != null)
                _currentExtendedConfig.PropertyChanged += (_, _) => ExtendedConfigBarHeard();
            if (DataContext is PadViewModel vm)
                vm.PropertyChanged += OnPadVmPropertyChangedForExtendedCard;
            SyncExtendedConfigBar();
            ExtendedConfigBarHeard();
        }

        /// <summary>Tells the page which of what the card's controls hold
        /// changed.</summary>
        void ExtendedConfigBarHeard() => (DataContext as PadViewModel)?.ExtendedConfigBar.Changed();

        static RoutedEventArgs ExtendedArgs() => new();

        /// <summary>Whether the card shows: by the pad's ShowExtendedCard
        /// (4425), and a control in a collapsed card takes no click or
        /// key.</summary>
        bool ExtendedCardShown => DataContext is PadViewModel { ShowExtendedCard: true };

        /// <summary>Whether the custom rows show: the card shows, and their
        /// panel shows while Customize is checked (4458-4459).</summary>
        bool ExtendedCustomRowsShown => ExtendedCardShown && ExtendedCustomizeChk.IsChecked == true;

        /// <summary>A click on Customize. WPF's ToggleButton raises Checked or
        /// Unchecked only when IsChecked changes, and the XAML attaches
        /// ExtendedCustomize_Toggled to both (4453).</summary>
        internal void SetExtendedCustomizeChk(bool on)
        {
            if (ExtendedCardShown && ExtendedCustomizeChk.IsChecked != on)
            {
                ExtendedCustomizeChk.IsChecked = on;
                ExtendedCustomize_Toggled(ExtendedCustomizeChk, ExtendedArgs());
            }
            ExtendedConfigBarHeard();
        }

        /// <summary>Text typed in one of the card's boxes. The XAML attaches no
        /// handler to a box's text, so nothing runs until the box loses the
        /// focus or takes Enter.</summary>
        internal void SetExtendedBoxText(System.Windows.Controls.TextBox box, string text)
        {
            if (ExtendedCustomRowsShown) box.Text = text ?? string.Empty;
            ExtendedConfigBarHeard();
        }

        /// <summary>The card's boxes by name, and whether the XAML attaches
        /// the identity handlers (ExtendedOverride_Changed and _KeyDown, 4464,
        /// 4479 and 4485) or the count handlers (ExtendedCustomValue_Changed
        /// and _KeyDown, 4491, 4497, 4503 and 4509).</summary>
        (System.Windows.Controls.TextBox box, bool identity) ExtendedBox(string name) => name switch
        {
            nameof(ExtendedProductStringBox) => (ExtendedProductStringBox, true),
            nameof(ExtendedVidBox) => (ExtendedVidBox, true),
            nameof(ExtendedPidBox) => (ExtendedPidBox, true),
            nameof(RawStickCountBox) => (RawStickCountBox, false),
            nameof(ExtendedTriggerCountBox) => (ExtendedTriggerCountBox, false),
            nameof(RawPovCountBox) => (RawPovCountBox, false),
            nameof(RawButtonCountBox) => (RawButtonCountBox, false),
            _ => (null, false),
        };

        /// <summary>A box losing the focus: its LostFocus handler runs, as in
        /// WPF each time the focus leaves it, whether or not its text
        /// changed.</summary>
        internal void ExtendedBoxLostFocus(string name)
        {
            var (box, identity) = ExtendedBox(name);
            if (box == null || !ExtendedCustomRowsShown) return;
            if (identity) ExtendedOverride_Changed(box, ExtendedArgs());
            else ExtendedCustomValue_Changed(box, ExtendedArgs());
            ExtendedConfigBarHeard();
        }

        /// <summary>A key in a box: its KeyDown handler runs, which acts on
        /// Enter alone (4774-4777 and 5776-5780). The page sends Enter.</summary>
        internal void ExtendedBoxKeyDown(string name, string key)
        {
            var (box, identity) = ExtendedBox(name);
            if (box == null || !ExtendedCustomRowsShown || key != nameof(Key.Enter)) return;
            var e = new KeyEventArgs(Key.Enter);
            if (identity) ExtendedOverride_KeyDown(box, e);
            else ExtendedCustomValue_KeyDown(box, e);
            ExtendedConfigBarHeard();
        }

        /// <summary>Reset All (4430-4434), in the card's head, which is
        /// enabled while Customize is checked (4433).</summary>
        internal void ExtendedResetDefaults()
        {
            if (!ExtendedCustomRowsShown) return;
            ExtendedResetDefaults_Click(this, ExtendedArgs());
            ExtendedConfigBarHeard();
        }

        /// <summary>A row's reset, which carries its setting's name in its Tag
        /// (4455-4517). Customize's row always shows, and the others show
        /// with the custom rows.</summary>
        internal void ResetExtendedSetting(string tag)
        {
            if (string.IsNullOrEmpty(tag) || !ExtendedCardShown) return;
            if (tag != nameof(ExtendedSlotConfig.Customize) && !ExtendedCustomRowsShown) return;
            ResetExtendedSetting_Click(new FrameworkElement { Tag = tag }, ExtendedArgs());
            ExtendedConfigBarHeard();
        }

        /// <summary>Clone Device 1:1 (4442-4445), in the row under the card's
        /// head, which shows with the card. The handler reads neither its
        /// sender nor its arguments. It shows a notice or asks the confirm,
        /// and the apply runs when the confirm's action closes it.</summary>
        internal void ExtendedClone()
        {
            if (!ExtendedCardShown) return;
            ExtendedCloneBtn_Click(null, ExtendedArgs());
            ExtendedConfigBarHeard();
        }
    }
}
