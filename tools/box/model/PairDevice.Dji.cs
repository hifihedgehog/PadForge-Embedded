// The Pair dialog's DJI RC or RC 2 (Network) family, as the page reads and
// runs it (PairDevice.cs). PadForge's lines add an address and take it off
// (PairDeviceDialog.xaml.cs 354-390), the settings hand the list to SDL's
// hint (MainWindow.xaml.cs 824-828 and SettingsService.cs 2747), and the
// box's reader connects to each address in it (sdlbox/djinet.c), since the
// SDL fork builds its own for Windows alone (CMakeLists.txt 2776-2789 at
// a322fcfced).
using System.Linq;
using System.Windows;

namespace PadForge.Views
{
    public partial class PairDeviceDialog
    {
        /// <summary>The family's index in the dialog's list (59), as
        /// IsDjiFamily has it (.xaml.cs 57).</summary>
        internal const int DjiFamily = 4;

        /// <summary>The row that takes a remote's address (119-130).</summary>
        public bool DjiPickersShown => DjiPickers.Visibility == Visibility.Visible;

        /// <summary>The address box's text (126-127), which the page sets when
        /// the focus leaves the box. Add reads it, and empties it once the
        /// address is on the list (354-376).</summary>
        public string DjiAddressText
        {
            get => DjiAddressBox.Text ?? "";
            set
            {
                if (Shut) return;
                DjiAddressBox.Text = value ?? "";
                Changed();
            }
        }

        /// <summary>The remotes added so far (194-220), an address to a
        /// line.</summary>
        public bool DjiAddedShown => DjiAddedPanel.Visibility == Visibility.Visible;
        public string DjiAddedNames => _settings == null ? "" : string.Join("\n", _settings.DjiRemoteHosts);

        /// <summary>A remote's Remove (212-214), whose Tag is its address:
        /// DjiRemove_Click (378-385), which ends its link.</summary>
        internal void PressDjiRemove(string key)
        {
            if (Shut || !DjiAddedShown || string.IsNullOrEmpty(key)) return;
            DjiRemove_Click(new FrameworkElement { Tag = key }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The address's reset (128), whose Tag names it:
        /// ResetSetting_Click (DialogSettingResets.cs 131), which empties the
        /// box.</summary>
        internal void PressDjiReset()
        {
            if (Shut || !DjiPickersShown) return;
            ResetSetting_Click(new FrameworkElement { Tag = "DjiAddress" }, new RoutedEventArgs());
            Changed();
        }
    }
}
