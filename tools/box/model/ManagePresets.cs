// Controller Presets on the box: the dialog the Extended card's Controller
// Presets... opens (PadPage.xaml 4438-4441), which runs by its own lines
// (lines.json ManageProfilesDialog.Values.cs) from the card's handler
// (lines.json PadPage.ExtendedImport.cs). The page shows the dialog. This
// file holds the dialog the card has open, on Settings as MainWindow's
// dialogs are, what its controls hold as the page reads them, the page's
// ways into its handlers, and the steps that open it and show Delete's
// confirm over it.
//
// The dialog's part for a connected controller (ManageProfilesDialog.xaml
// 109-120) lists the box's own HID devices, which the box's
// HMDeviceExtractor reads from sysfs (shims/BoundaryHidExtract.cs).
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.ManageProfilesDialog _manageProfilesDialog;

        /// <summary>The Controller Presets dialog the Extended card has open,
        /// which the page shows, or null while none is open. The card shows
        /// it with ShowDialog (PadPage.xaml.cs 5821).</summary>
        public Views.ManageProfilesDialog ManageProfilesDialog
        {
            get => _manageProfilesDialog;
            internal set => SetProperty(ref _manageProfilesDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>Controller Presets... (4438-4441), in the row under the
        /// card's head, which shows with the card. The handler reads neither
        /// its sender nor its arguments.</summary>
        internal void ExtendedImport()
        {
            if (!ExtendedCardShown) return;
            ExtendedImportBtn_Click(null, ExtendedArgs());
        }

        /// <summary>ShowDialog for Controller Presets (5821). The dialog
        /// loads as ShowDialog shows it, so its Loaded lines run
        /// (ManageProfilesDialog.xaml.cs 92-97), and then the page shows it.
        /// When it closes, its own Closed lines (98) run first, as in WPF,
        /// where the close raises Closed before ShowDialog returns (Window.cs
        /// 4391-4395 and 4560), and then the lines from ShowDialog on
        /// (closed). WPF's ShowDialog turns off the program's other windows,
        /// so a second Controller Presets cannot open while one is
        /// up.</summary>
        void ShowPresetsDialog(ManageProfilesDialog dialog, Action closed)
        {
            var settings = (Application.Current?.MainWindow?.DataContext as ViewModels.MainViewModel)?.Settings;
            if (settings == null || settings.ManageProfilesDialog != null) return;
            dialog.Opener = this;
            dialog.Closed += (_, _) =>
            {
                dialog.DropUploads();
                if (ReferenceEquals(settings.ManageProfilesDialog, dialog)) settings.ManageProfilesDialog = null;
                closed();
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            settings.ManageProfilesDialog = dialog;
        }

        /// <summary>A confirm another dialog this page opened asks over
        /// itself, shown as the pad's confirm is (Confirm.cs).</summary>
        internal void ShowConfirmFor(ConfirmDialog dlg, Action confirmed) => ShowConfirmDialog(dlg, confirmed);
    }

    public partial class ManageProfilesDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.ExtendedCard.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "ImportedListItems", "ImportedBlockVisible", "ImportedListIsEnabled", "ImportFromFileButtonIsEnabled",
            "DeviceListItems", "DeviceListSelectedIndex", "DeviceListIsEnabled", "ImportButtonIsEnabled",
            "StatusTextText",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ManageProfilesDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the dialog is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed. It runs after each of the page's calls on the dialog,
        /// after Delete's confirm, and from SetBusy, which ends each import
        /// after its last await, and PopulateDevices, once it has read the
        /// devices (lines.json ManageProfilesDialog.Values.cs).
        /// It raises each member whose value differs from what the page last
        /// heard, as WPF sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387). A list counts as changed
        /// when its items do. Before the dialog is published it raises every
        /// member.</summary>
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
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>The presets added, ImportedList's rows
        /// (RefreshImportedList, 135-140): each with its name, its id and why
        /// HIDMaestro left it out of the pickers, if it did (59-85 of the
        /// XAML).</summary>
        public IEnumerable ImportedListItems => ImportedList.ItemsSource;

        /// <summary>The presets' heading and list, which show with one preset
        /// at least (139).</summary>
        public bool ImportedBlockVisible => ImportedBlock.Visibility == Visibility.Visible;

        /// <summary>Whether the list, with its rows' Export and Delete, takes
        /// a click: not while an import runs (121).</summary>
        public bool ImportedListIsEnabled => ImportedList.IsEnabled;

        /// <summary>Whether Import from File takes a click: not while an
        /// import runs (122).</summary>
        public bool ImportFromFileButtonIsEnabled => ImportFromFileButton.IsEnabled;

        /// <summary>The connected devices' picker (113-116): its rows, each
        /// with its name and the line under it (28-39), the picked row's
        /// place, -1 for none, and whether it takes a click, not while an
        /// import runs (123).</summary>
        public IEnumerable DeviceListItems => DeviceList.ItemsSource;
        public int DeviceListSelectedIndex => DeviceList.SelectedIndex;
        public bool DeviceListIsEnabled => DeviceList.IsEnabled;

        /// <summary>Whether Import takes a click: with a device picked and no
        /// import running (124 and 317).</summary>
        public bool ImportButtonIsEnabled => ImportButton.IsEnabled;

        /// <summary>The status line (122 of the XAML).</summary>
        public string StatusTextText => StatusText.Text;

        /// <summary>The pad page that opened the dialog, whose confirm Delete
        /// asks (ShowPresetsDialog).</summary>
        internal PadPage Opener;

        /// <summary>Delete's confirm (175-178), which the page shows over the
        /// dialog. The lines after it run when its action closes it, and the
        /// page then hears what they changed.</summary>
        void ShowConfirm(ConfirmDialog dlg, Action confirmed)
            => Opener?.ShowConfirmFor(dlg, () => { confirmed(); Changed(); });

        // The files the page sent for Import from File. Each is read after
        // the call's first await (206), so it stays until the dialog
        // closes.
        readonly List<string> _uploads = new();

        internal void DropUploads()
        {
            foreach (var path in _uploads) BoxModel.Transfers.Remove(path);
            _uploads.Clear();
        }

        // A call that reaches the dialog after it closed does nothing, as a
        // closed window takes no click (98 sets _closed).

        /// <summary>Whether a row is one of the list's rows, as only those
        /// take a click.</summary>
        bool Listed(ImportedProfileRow row)
            => row != null && ImportedList.ItemsSource is IEnumerable rows && rows.Cast<object>().Contains(row);

        /// <summary>Import from File (104-106) with the file the page sent,
        /// which the open dialog answers with (Transfers.cs). The button
        /// takes no click while an import runs (122).</summary>
        internal void ImportFromFile(string path)
        {
            if (_closed || !ImportFromFileButton.IsEnabled)
            {
                BoxModel.Transfers.Remove(path);
                return;
            }
            _uploads.Add(path);
            using (BoxModel.Transfers.ArmOpen(path))
                ImportFromFileButton_Click(ImportFromFileButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A row's Export (87-89), with the save dialog armed by
        /// the call (PageRoot.ExtendedCard.cs). The list takes no click while
        /// an import runs (121).</summary>
        internal void ExportRow(ImportedProfileRow row)
        {
            if (_closed || !ImportedList.IsEnabled || !Listed(row)) return;
            ExportRow_Click(new FrameworkElement { Tag = row }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A row's Delete (92-95), which asks first.</summary>
        internal void DeleteRow(ImportedProfileRow row)
        {
            if (_closed || !ImportedList.IsEnabled || !Listed(row)) return;
            DeleteRow_Click(new FrameworkElement { Tag = row }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A device picked in the picker (113-116). A row the picker
        /// lists no more is refused and the pick stays, as in WPF
        /// (CoerceSelectedItem, Selector.cs 393-408).</summary>
        internal void PickDevice(DeviceRow row)
        {
            if (_closed || !DeviceList.IsEnabled || row == null) return;
            DeviceList.SelectedItem = row;
            Changed();
        }

        /// <summary>The picker's list opening (115), which reads the devices
        /// again (321).</summary>
        internal void OpenDeviceList()
        {
            if (_closed || !DeviceList.IsEnabled) return;
            DeviceList_DropDownOpened(DeviceList, EventArgs.Empty);
        }

        /// <summary>Import (117-119), which makes a preset of the picked
        /// device and closes the dialog with it (344-369).</summary>
        internal void ImportDevice()
        {
            if (_closed || !ImportButton.IsEnabled) return;
            ImportButton_Click(ImportButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Close, and Escape, since Close is IsCancel (40-42). Its
        /// handler closes the dialog with true when an import ran (336-337).
        /// The cancel WPF runs after a Cancel button's click finds the dialog
        /// closed already, since the close ends its dialog state (Button.cs
        /// 247-276, Window.cs 3577-3583 and 4415-4443).</summary>
        internal void PressClose()
        {
            if (!_closed) CloseButton_Click(null, new RoutedEventArgs());
        }
    }
}
