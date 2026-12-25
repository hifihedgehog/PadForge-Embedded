// PadForge's Pair dialog on the box (PairDeviceDialog.xaml and .xaml.cs at
// bb59658c8), which MainWindow opens for the Devices page's Pair
// (MainWindow.xaml.cs 999-1015). The page shows it with the box's family
// first, Bluetooth Controller, which does the pairing Windows' Bluetooth
// settings do for PadForge on a PC (BoxBluetooth.cs), then PadForge's Wii,
// DualShock 3 and Move families, its serial family (PairDevice.Serial.cs)
// and its DJI family (PairDevice.Dji.cs).
// The dialog runs by PadForge's own lines
// (lines.json PairDeviceDialog.Values.cs and
// DialogSettingResets.PairDevice.cs), and the families' Windows parts are
// the box's (BoxPairing.cs). This file holds what the dialog's controls hold
// as the page reads them, the notices the page follows them by, and the
// page's ways into the dialog's buttons and its family list.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;

namespace PadForge.Views
{
    public partial class PairDeviceDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        bool _boxFamily = true;

        /// <summary>The families the page lists after the box's, by their
        /// index in the dialog's list (52-60): Wii, DualShock 3, Move and
        /// Navigation, Serial Controller, and DJI RC or RC 2.</summary>
        internal const int PageFamilies = 5;

        /// <summary>Each member the page reads, with what it reads. The
        /// controls raise no change of their own on the box, so the page
        /// hears of one from <see cref="Changed"/>.</summary>
        static readonly (string Name, Func<PairDeviceDialog, object> Read)[] s_members =
        {
            ("BoxFamily", d => d._boxFamily),
            ("Family", d => d.FamilyCombo.SelectedIndex),
            ("FamilyEnabled", d => d.FamilyCombo.IsEnabled),
            ("TitleText", d => d.Title ?? ""),
            ("WiiStepsShown", d => d.WiiSteps.Visibility == Visibility.Visible),
            ("InstructionsShown", d => d.InstructionsText.Visibility == Visibility.Visible),
            ("InstructionsTextText", d => d.InstructionsText.Text ?? ""),
            ("StatusShown", d => d.StatusPanel.Visibility == Visibility.Visible),
            ("StatusTextText", d => d.StatusText.Text ?? ""),
            ("StatusBrush", d => d.StatusText.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty) as string ?? ""),
            ("LastStepShown", d => d.LastStepText.Visibility == Visibility.Visible),
            ("LastStepTextText", d => d.LastStepText.Text ?? ""),
            ("FlameBrush", d => d.LiveFlame.ResourceKeyOf(System.Windows.Shapes.Shape.FillProperty) as string ?? ""),
            ("FoundShown", d => d.FoundPanel.Visibility == Visibility.Visible),
            ("FoundNames", d => string.Join("\n", d.FoundList.Items.Select(i => i as string ?? ""))),
            ("SerialPickersShown", d => d.SerialPickersShown),
            ("SerialPorts", d => d.SerialPorts),
            ("SerialPort", d => d.SerialPort),
            ("SerialNames", d => d.SerialNames),
            ("SerialController", d => d.SerialController),
            ("SerialAddedShown", d => d.SerialAddedShown),
            ("SerialAddedNames", d => d.SerialAddedNames),
            ("PairShown", d => d.PairButton.Visibility == Visibility.Visible),
            ("PairEnabled", d => d.PairButton.IsEnabled),
            ("PairContent", d => d.PairButton.Content as string ?? ""),
            ("DismissContent", d => d.DismissButton.Content as string ?? ""),
            ("DjiPickersShown", d => d.DjiPickersShown),
            ("DjiAddressText", d => d.DjiAddressText),
            ("DjiAddedShown", d => d.DjiAddedShown),
            ("DjiAddedNames", d => d.DjiAddedNames),
        };

        /// <summary>The members the page reads, which PageRoot.PairDevice.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers = s_members.Select(m => m.Name).ToArray();

        /// <summary>Whether the box's family, Bluetooth Controller, shows,
        /// as it does when the dialog opens. While it does, the dialog's own
        /// family list keeps its pick and the page shows the box's
        /// search.</summary>
        public bool BoxFamily => _boxFamily;

        /// <summary>The family picked in the dialog's list (52-60): 0 Wii, 1
        /// DualShock 3, 2 Move and Navigation, 3 Serial Controller, 4 DJI RC
        /// or RC 2.</summary>
        public int Family => FamilyCombo.SelectedIndex;

        /// <summary>Whether the list takes a pick: not while a pairing runs
        /// (PairDs3 129, PairWii 203).</summary>
        public bool FamilyEnabled => FamilyCombo.IsEnabled;

        /// <summary>The dialog's title, which Family_SelectionChanged sets for
        /// the family (69-73).</summary>
        public string TitleText => Title ?? "";

        /// <summary>The Wii's two numbered steps (64-84).</summary>
        public bool WiiStepsShown => WiiSteps.Visibility == Visibility.Visible;

        /// <summary>The other families' paragraph (86-88).</summary>
        public bool InstructionsShown => InstructionsText.Visibility == Visibility.Visible;
        public string InstructionsTextText => InstructionsText.Text ?? "";

        /// <summary>The live line (132-153), its words and the brush SetStatus
        /// gives them (404-432), the step before a verdict over it, and the
        /// flame's brush.</summary>
        public bool StatusShown => StatusPanel.Visibility == Visibility.Visible;
        public string StatusTextText => StatusText.Text ?? "";
        public string StatusBrush => StatusText.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty) as string ?? "";
        public bool LastStepShown => LastStepText.Visibility == Visibility.Visible;
        public string LastStepTextText => LastStepText.Text ?? "";
        public string FlameBrush => LiveFlame.ResourceKeyOf(System.Windows.Shapes.Shape.FillProperty) as string ?? "";

        /// <summary>The Wii Remotes a search has found so far (155-164), one
        /// name to a line.</summary>
        public bool FoundShown => FoundPanel.Visibility == Visibility.Visible;
        public string FoundNames => string.Join("\n", FoundList.Items.Select(i => i as string ?? ""));

        /// <summary>Pair, which shows until a pairing runs and comes back when
        /// one ends with nothing paired (ShowWorking 112-118), and Cancel,
        /// which reads Done once something paired (165 and 275).</summary>
        public bool PairShown => PairButton.Visibility == Visibility.Visible;
        public bool PairEnabled => PairButton.IsEnabled;
        public string PairContent => PairButton.Content as string ?? "";
        public string DismissContent => DismissButton.Content as string ?? "";

        // What each member held when the page last heard it.
        readonly Dictionary<string, object> _heard = new(StringComparer.Ordinal);
        System.Windows.Threading.DispatcherTimer _follow;

        /// <summary>Takes what each member holds as the page is about to read
        /// the dialog whole, and follows the dialog from then on: the
        /// pairing's steps come from its worker thread and its awaits
        /// (PairDs3 134-144, PairWii 241-257), so the box looks for a change
        /// every 100 ms while the dialog is up.</summary>
        internal void StartFollowing()
        {
            foreach (var (name, read) in s_members) _heard[name] = read(this);
            _follow = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };
            _follow.Tick += (_, _) => Changed();
            _follow.Start();
        }

        internal void StopFollowing()
        {
            _follow?.Stop();
            _follow = null;
        }

        /// <summary>Tells the page which members changed, as WPF sets a
        /// binding's target only when the value differs (DependencyObject.cs
        /// 1512, 3375-3387).</summary>
        internal void Changed()
        {
            foreach (var (name, read) in s_members)
            {
                object now = read(this);
                if (_heard.TryGetValue(name, out var was) && Equals(was, now)) continue;
                _heard[name] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
            }
        }

        // The page's calls on the dialog.

        /// <summary>A pick in the page's family list: -1 for the box's family,
        /// or a family's index in the dialog's list, which WPF's ComboBox sets
        /// as SelectedIndex, raising Family_SelectionChanged (59-96). A list
        /// that takes no pick while a pairing runs takes none
        /// here.</summary>
        internal void PickFamily(int index)
        {
            if (Shut || !FamilyCombo.IsEnabled || index < -1 || index >= PageFamilies) return;
            if (index < 0) _boxFamily = true;
            else
            {
                _boxFamily = false;
                FamilyCombo.SelectedIndex = index;
                // The DualShock 3 and Move families, where nothing would come
                // of a pairing (BoxDs3Pairing.RadioTakesThem). The dialog
                // says so, and writes nothing into a controller that is
                // paired with something else.
                if (index is 1 or 2 && !BoxModel.BoxDs3Pairing.RadioTakesThem)
                {
                    InstructionsText.Text = BoxModel.PlatformWords.Of(index == 1 ? "Box_Pair_Ds3_Cable" : "Box_Pair_Move_Cable");
                    PairButton.IsEnabled = false;
                }
            }
            Changed();
        }

        /// <summary>Pair (42-44): Pair_Click (98-106), which a disabled or
        /// hidden button takes no click for.</summary>
        internal void PressPair()
        {
            if (Shut || _boxFamily || !PairButton.IsEnabled || PairButton.Visibility != Visibility.Visible) return;
            Pair_Click(PairButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Cancel or Done (39-41), and Escape, since Cancel is
        /// IsCancel: Dismiss_Click (392-397), which closes the dialog and so
        /// stops a search or a pairing that runs (OnClosing, 399-402).</summary>
        internal void PressDismiss()
        {
            if (!Shut) Dismiss_Click(DismissButton, new RoutedEventArgs());
        }

        /// <summary>The family's reset (61), whose Tag names it:
        /// ResetSetting_Click (DialogSettingResets.cs 124-132), which puts the
        /// first family back while the list takes a pick. The page's first
        /// family is the box's. The Temporary row is not on the page
        /// (BoxWii.Authenticate).</summary>
        internal void PressReset(string field)
        {
            if (field is "SerialPort" or "SerialController") { PressSerialReset(field); return; }
            if (field == "DjiAddress") { PressDjiReset(); return; }
            if (Shut || field != "Family" || !FamilyCombo.IsEnabled) return;
            ResetSetting_Click(new FrameworkElement { Tag = field }, new RoutedEventArgs());
            _boxFamily = true;
            Changed();
        }
    }
}
