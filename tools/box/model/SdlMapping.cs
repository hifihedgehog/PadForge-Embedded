// The SDL Mapping card's dialog on the box: Paste SDL Mapping, Find a
// Mapping and Guess a Layout, which the Devices page's card opens (lines.json
// DevicesPage.SdlMapping.cs), and which runs by its own lines (lines.json
// SdlMappingDialog.Values.cs). The page shows the dialog. This file holds the
// dialog the Devices page has open, which the page reads, what the dialog's
// controls hold as the page reads and sets them, the page's ways into its
// handlers, and the step that opens it.
using System;
using System.Collections;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using PadForge.Services;

namespace PadForge.ViewModels
{
    public partial class DevicesViewModel
    {
        Views.SdlMappingDialog _sdlMappingDialog;

        /// <summary>The SDL mapping dialog the Devices page has open, which
        /// the page shows, or null while none is open. PadForge's Devices
        /// page shows it with ShowDialog (DevicesPage.xaml.cs 983, 995 and
        /// 1004, SdlMappingDialog.xaml.cs 122-126).</summary>
        public Views.SdlMappingDialog SdlMappingDialog
        {
            get => _sdlMappingDialog;
            internal set => SetProperty(ref _sdlMappingDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>ShowDialog for the SDL mapping dialog (955, 967 and 976).
        /// The dialog loads as ShowDialog shows it, so its Loaded lines run
        /// (SdlMappingDialog.xaml.cs 87), and then the page shows it. When it
        /// closes with DialogResult true, Show answers true (125) and the
        /// handler's apply runs (applied). Any other close answers false, and
        /// nothing is applied. The dialog's own Closed lines (88) run first,
        /// as in WPF, where the close ends the dialog's loop (Window.cs
        /// 4391-4395 and 4428) and raises Closed (4560) before ShowDialog
        /// returns. Find opens its dialog after an await (962-967), so a
        /// Paste or a Guess can open one first. WPF would show Find's over
        /// it and the first again once Find's closes. The page shows one, so
        /// a dialog the Devices page still has open is canceled first, as a
        /// pad's confirm is (Confirm.cs).</summary>
        void ShowSdlMappingDialog(SdlMappingDialog dialog, Action applied)
        {
            var vm = (ViewModels.DevicesViewModel)DataContext;
            vm.SdlMappingDialog?.Cancel();
            dialog.Closed += (_, _) =>
            {
                if (ReferenceEquals(vm.SdlMappingDialog, dialog)) vm.SdlMappingDialog = null;
                if (dialog.DialogResult == true) applied();
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.SdlMappingDialog = dialog;
        }

        // The card's Paste, Find and Guess (DevicesPage.xaml 2415, 2420 and
        // 2424), each a page call.
        internal void SdlPaste() => SdlPaste_Click(this, new RoutedEventArgs());
        internal void SdlFind() => SdlFind_Click(this, new RoutedEventArgs());
        internal void SdlGuess() => SdlGuess_Click(this, new RoutedEventArgs());
    }

    public partial class SdlMappingDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.SdlMapping.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "PrimaryButtonContent", "PrimaryButtonEnabled", "FindPartVisible", "SearchBoxText",
            "FindListItems", "FindListSelectedIndex", "FindEmptyVisible", "RowBoxVisible", "RowBoxText",
            "VerdictLineVisible", "VerdictLeadText", "VerdictLeadBrush", "VerdictDetailText", "ChangeLineVisible",
            "ChangeLineText", "NoteLineText", "OpenFileButtonVisible",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(SdlMappingDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the dialog is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is System.Collections.Generic.List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed. It runs after each of the page's sets and calls on the
        /// dialog, since a handler can change any control, and raises each
        /// member whose value differs from what the page last heard, as WPF
        /// sets a binding's target only when the value differs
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

        static bool Shows(UIElement e) => e.Visibility == Visibility.Visible;

        /// <summary>The primary button's words, Paste or Apply for the mode
        /// (67-78), and whether it takes a click: when the check passed or a
        /// row of Find's list is picked (163 and 325).</summary>
        public object PrimaryButtonContent => PrimaryButton.Content;
        public bool PrimaryButtonEnabled => PrimaryButton.IsEnabled;

        /// <summary>Find's search box and list, which show for Find
        /// (80).</summary>
        public bool FindPartVisible => Shows(FindPart);

        /// <summary>The search box's text. The page sets it as the box is
        /// typed in, which narrows the list (Search_TextChanged, 284 and
        /// 286-293).</summary>
        public string SearchBoxText
        {
            get => SearchBox.Text;
            set { SearchBox.Text = value; Changed(); }
        }

        /// <summary>The rows the list shows (289), each its Name over its
        /// Detail (SdlMappingDialog.xaml 53-61), and the picked row's place,
        /// the first after each search (291).</summary>
        public IEnumerable FindListItems => FindList.ItemsSource;
        public int FindListSelectedIndex => FindList.SelectedIndex;

        /// <summary>Whether the list's "none" line shows: when no row matches
        /// the search (290).</summary>
        public bool FindEmptyVisible => Shows(FindEmpty);

        /// <summary>The row box, which Find hides (81). The page sets its
        /// text as the box is typed in or pasted into, which runs the check
        /// (RowBox_TextChanged, 153).</summary>
        public bool RowBoxVisible => Shows(RowBox);

        public string RowBoxText
        {
            get => RowBox.Text;
            set { RowBox.Text = value; Changed(); }
        }

        /// <summary>The check's verdict, which Find hides (82): its lead in the
        /// brush the box names (the slice's line for 161), then its detail
        /// (160-162).</summary>
        public bool VerdictLineVisible => Shows(VerdictLine);
        public string VerdictLeadText => VerdictLead.Text;
        public string VerdictLeadBrush { get; private set; }
        public string VerdictDetailText => VerdictDetail.Text;

        /// <summary>What applying the row changes (ShowChange, 188-192), and
        /// the note under it (69-79 and 132).</summary>
        public bool ChangeLineVisible => Shows(ChangeLine);
        public string ChangeLineText => ChangeLine.Text;
        public string NoteLineText => NoteLine.Text;

        /// <summary>The foot's Open a File, which shows only in Add Rows
        /// (90-95), the mode the Settings page's Add Rows opens
        /// (DownloadFrom.cs).</summary>
        public bool OpenFileButtonVisible => Shows(OpenFileButton);

        // The page's calls on the dialog's handlers.

        /// <summary>The primary button, Paste or Apply, and Enter, since it is
        /// IsDefault (SdlMappingDialog.xaml 31-33). Primary_Click closes the
        /// dialog with true when a row is picked (470-474). A button that is
        /// not enabled takes no click, as in WPF.</summary>
        internal void Primary()
        {
            if (PrimaryButton.IsEnabled) Primary_Click(PrimaryButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The foot's Cancel, Escape, and the window's close button.
        /// Cancel is IsCancel (SdlMappingDialog.xaml 29-30), so WPF's Button
        /// runs the window's cancel command (Button.cs 255-274), which sets
        /// DialogResult false (Window.cs 3577-3583) and so closes the
        /// dialog.</summary>
        internal void Cancel()
        {
            DialogResult = false;
            Changed();
        }

        /// <summary>Open a File (417-449) with the file the page sent, which
        /// the open dialog answers with (Transfers.cs, ArmOpen): its text,
        /// read once and no more than the cap, goes in the row box, which
        /// runs the check. OpenFile_Click reads the file before it returns,
        /// so the box deletes it then. A button that does not show takes no
        /// click, as in WPF.</summary>
        internal void OpenFile(string path)
        {
            try
            {
                if (!Shows(OpenFileButton)) return;
                using (BoxModel.Transfers.ArmOpen(path))
                    OpenFile_Click(OpenFileButton, new RoutedEventArgs());
            }
            finally
            {
                BoxModel.Transfers.Remove(path);
            }
            Changed();
        }

        /// <summary>A click on the row of Find's list at index, from 0, which
        /// picks it: the list's SelectionChanged runs PickFound (320-327). An
        /// index of -1 lets the picked row go, as a click or Space with
        /// Control on the picked row does in a list of one pick (ListBox.cs
        /// 703-712, MakeToggleSelection 801-808). Any other index the list
        /// does not hold picks nothing.</summary>
        internal void Select(int index)
        {
            if (index >= -1 && index < FindList.Items.Count) FindList.SelectedIndex = index;
            Changed();
        }

        /// <summary>A left double click on the row of Find's list at index: its
        /// first click picks the row (Select), and the double click applies
        /// it, as FindList_MouseDoubleClick does for a left double click on a
        /// row (329-333).</summary>
        internal void DoubleClick(int index)
        {
            if (index >= 0 && index < FindList.Items.Count)
            {
                FindList.SelectedIndex = index;
                if (FindList.SelectedItem is SdlFindRow) DialogResult = true;
            }
            Changed();
        }
    }
}
