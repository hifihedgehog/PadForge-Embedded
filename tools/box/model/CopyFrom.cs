// Copy From on the box: each pad's and the Macros tab's (MainWindow.xaml.cs
// 8714-9056 at bb59658c8, lines.json MainWindow.Pads.cs). PadForge's lines up to
// ShowDialog build the rows and the dialog (lines.json
// CopyFromDialog.Values.cs), which MainWindow has open on Settings for the
// page to show. The page's Copy, double click or Cancel runs the dialog's
// own handler, and the lines from ShowDialog on run once it closes.
using System;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.CopyFromDialog _copyFromDialog;

        /// <summary>The Copy From dialog MainWindow has open, the mappings'
        /// or the macros', which the page shows, or null while none is open.
        /// MainWindow shows it with ShowDialog (MainWindow.xaml.cs 8793 and
        /// 8982).</summary>
        public Views.CopyFromDialog CopyFromDialog
        {
            get => _copyFromDialog;
            internal set => SetProperty(ref _copyFromDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class CopyFromDialog
    {
        /// <summary>DeviceList's rows, which the constructor sets
        /// (CopyFromDialog.xaml.cs 58-59). The page shows each row's Name over
        /// its Detail (CopyFromDialog.xaml 41-56).</summary>
        public System.Collections.IEnumerable DeviceListItems => DeviceList.ItemsSource;

        /// <summary>DeviceList.SelectedIndex: the first row on open (61).</summary>
        public int DeviceListSelectedIndex => DeviceList.SelectedIndex;

        /// <summary>Picks the row the page picked, when there is one.</summary>
        bool Pick(int index)
        {
            int count = 0;
            if (DeviceList.ItemsSource != null)
                foreach (var _ in DeviceList.ItemsSource) count++;
            if (index < 0 || index >= count) return false;
            DeviceList.SelectedIndex = index;
            return true;
        }

        /// <summary>The page's Copy, and Enter, on the row it picked: Copy
        /// is IsDefault (CopyFromDialog.xaml 28), and OkButton_Click closes
        /// the dialog with true when a row is picked (64-72). True when it
        /// closed.</summary>
        internal bool Copy(int index)
        {
            if (!Pick(index)) return false;
            OkButton_Click(CopyButton, new RoutedEventArgs());
            return DialogResult != null;
        }

        /// <summary>The page's double click on a row, which copies at once
        /// (36 and 79-87). True when it closed.</summary>
        internal bool DoubleClick(int index)
        {
            if (!Pick(index)) return false;
            DeviceList_MouseDoubleClick(DeviceList, new System.Windows.Input.MouseButtonEventArgs());
            return DialogResult != null;
        }

        /// <summary>The page's Cancel, and Escape: Cancel is IsCancel
        /// (26), and CancelButton_Click closes the dialog with false
        /// (74-77).</summary>
        internal void Cancel() => CancelButton_Click(null, new RoutedEventArgs());
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowPads
    {
        /// <summary>The open Copy From dialog's lines from ShowDialog on
        /// (8744-8781 or 8933-9055).</summary>
        Action _afterCopyFrom;

        /// <summary>Copy From's ShowDialog (8744 and 8933): the page shows
        /// the dialog. While one is open its window is modal, so no other
        /// Copy From can open in PadForge, and the box drops a second.</summary>
        void OpenCopyFrom(Views.CopyFromDialog shown, Action after)
        {
            if (_viewModel.Settings.CopyFromDialog != null) return;
            _afterCopyFrom = after;
            _viewModel.Settings.CopyFromDialog = shown;
        }

        /// <summary>The page's Copy on the dialog it shows.</summary>
        internal void Copy(Views.CopyFromDialog shown, int index)
        {
            if (IsOpen(shown) && shown.Copy(index)) CloseCopyFrom();
        }

        /// <summary>The page's double click on a row of the dialog it
        /// shows.</summary>
        internal void DoubleClick(Views.CopyFromDialog shown, int index)
        {
            if (IsOpen(shown) && shown.DoubleClick(index)) CloseCopyFrom();
        }

        /// <summary>The page's Cancel, and Escape. The lines from ShowDialog
        /// on find no copy.</summary>
        internal void Cancel(Views.CopyFromDialog shown)
        {
            if (!IsOpen(shown)) return;
            shown.Cancel();
            CloseCopyFrom();
        }

        bool IsOpen(Views.CopyFromDialog shown)
            => shown != null && ReferenceEquals(_viewModel.Settings.CopyFromDialog, shown);

        void CloseCopyFrom()
        {
            var after = _afterCopyFrom;
            _afterCopyFrom = null;
            _viewModel.Settings.CopyFromDialog = null;
            after?.Invoke();
        }
    }
}
