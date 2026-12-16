// The Settings page's Controller Database dialogs on the box: Download From's
// Change, PadForge's DownloadFromDialog (lines.json
// DownloadFromDialog.Values.cs), and Add Rows, PadForge's SdlMappingDialog in
// its Add Rows mode (SdlMapping.cs), which the page's two buttons open
// (lines.json SettingsPage.ControllerDatabase.cs). The page shows the
// dialogs. This file holds the dialog the Settings page has open, which the
// page reads, what the Download From dialog's controls hold as the page
// reads and sets them, the page's ways into its handlers, and the steps that
// open both.
using System;
using System.ComponentModel;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.SdlMappingDialog _sdlMappingDialog;
        Views.DownloadFromDialog _downloadFromDialog;

        /// <summary>The SDL mapping dialog the Settings page has open for Add
        /// Rows, which the page shows, or null while none is open. PadForge's
        /// Settings page shows it with ShowDialog (SettingsPage.xaml.cs 321,
        /// SdlMappingDialog.xaml.cs 122-126).</summary>
        public Views.SdlMappingDialog SdlMappingDialog
        {
            get => _sdlMappingDialog;
            internal set => SetProperty(ref _sdlMappingDialog, value);
        }

        /// <summary>The Download From dialog the Settings page has open, which
        /// the page shows, or null while none is open. PadForge's Settings
        /// page shows it with ShowDialog (SettingsPage.xaml.cs 330-331).</summary>
        public Views.DownloadFromDialog DownloadFromDialog
        {
            get => _downloadFromDialog;
            internal set => SetProperty(ref _downloadFromDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class SettingsPage
    {
        /// <summary>ShowDialog for Add Rows' dialog (321), as a task that ends
        /// when the dialog closes: true when it closed with DialogResult true,
        /// which its Add sets (SdlMappingDialog.xaml.cs 470-474), as
        /// SdlMappingDialog.Show answers (125). The dialog loads as ShowDialog
        /// shows it, so its Loaded lines run, and then the page shows it. Its
        /// own Closed lines run first, as in WPF, where the close ends the
        /// dialog's loop (Window.cs 4391-4395 and 4428) and raises Closed
        /// (4560) before ShowDialog returns, and the lines after 321 then run
        /// on the dispatcher, as they run after ShowDialog on WPF's. The page
        /// shows one dialog, so one the Settings page still has open is
        /// canceled first, as the Devices page's is (SdlMapping.cs).</summary>
        Task<bool> ShowSdlMappingDialogAsync(SdlMappingDialog dialog)
        {
            var vm = (ViewModels.SettingsViewModel)DataContext;
            vm.SdlMappingDialog?.Cancel();
            vm.DownloadFromDialog?.Cancel();
            var closed = new TaskCompletionSource<bool>();
            dialog.Closed += (_, _) =>
            {
                if (ReferenceEquals(vm.SdlMappingDialog, dialog)) vm.SdlMappingDialog = null;
                closed.TrySetResult(dialog.DialogResult == true);
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.SdlMappingDialog = dialog;
            return closed.Task;
        }

        /// <summary>ShowDialog for Download From's dialog (331). When it
        /// closes with DialogResult true, which OK sets once the address
        /// passes (DownloadFromDialog.xaml.cs 27-37), the address is taken
        /// (taken). Any other close takes nothing. The dialog's own Closed
        /// lines run first, as above.</summary>
        void ShowDownloadFromDialog(DownloadFromDialog dialog, Action taken)
        {
            var vm = (ViewModels.SettingsViewModel)DataContext;
            vm.SdlMappingDialog?.Cancel();
            vm.DownloadFromDialog?.Cancel();
            dialog.Closed += (_, _) =>
            {
                if (ReferenceEquals(vm.DownloadFromDialog, dialog)) vm.DownloadFromDialog = null;
                if (dialog.DialogResult == true) taken();
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.DownloadFromDialog = dialog;
        }

        // The Controller Database row's Add Rows and Download From's Change
        // (SettingsPage.xaml 752-754 and 719-721), each a page call.
        internal void AddDatabaseRows() => AddDatabaseRows_Click(this, new RoutedEventArgs());
        internal void ChangeDatabaseAddress() => ChangeDatabaseAddress_Click(this, new RoutedEventArgs());
    }

    public partial class DownloadFromDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.Settings.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers = { "Title", "AddressBoxText", "ErrorTextVisible" };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(DownloadFromDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it. Null until the
        // dialog is published.
        object[] _heard;

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => p.GetValue(this)).ToArray();

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed, after each of the page's sets and calls on the dialog, and
        /// raises each member whose value differs from what the page last
        /// heard, as WPF sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387), as the SDL mapping dialog
        /// does (SdlMapping.cs). Before the dialog is published it raises
        /// every member.</summary>
        internal void Changed()
        {
            if (_heard == null)
            {
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(null));
                return;
            }
            for (int i = 0; i < PageProps.Length; i++)
            {
                var now = PageProps[i].GetValue(this);
                if (Equals(_heard[i], now)) continue;
                _heard[i] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>The address box's text, which the dialog opens with as
        /// Download From's address (18). The page sets it as the box is typed
        /// in, which hides the error line (AddressBox_TextChanged, 24).</summary>
        public string AddressBoxText
        {
            get => AddressBox.Text;
            set { AddressBox.Text = value; Changed(); }
        }

        /// <summary>Whether the line that says why the address was not taken
        /// shows: once OK refused the text, until the box is typed in again
        /// (24 and 31).</summary>
        public bool ErrorTextVisible => ErrorText.Visibility == Visibility.Visible;

        /// <summary>OK, and Enter, since it is IsDefault
        /// (DownloadFromDialog.xaml 21-24): Ok_Click closes the dialog with
        /// true once the address passes, and shows the error line when it
        /// does not (27-37).</summary>
        internal void Ok()
        {
            Ok_Click(OkButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The foot's Cancel, Escape, and the window's close button.
        /// Cancel is IsCancel (DownloadFromDialog.xaml 19-20), so WPF's Button
        /// runs the window's cancel command (Button.cs 255-274), which sets
        /// DialogResult false (Window.cs 3577-3583) and so closes the
        /// dialog.</summary>
        internal void Cancel()
        {
            DialogResult = false;
            Changed();
        }
    }
}
