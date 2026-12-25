// NFC tags on the box (#150, #241): the dialog the Devices page's Register /
// Manage NFC Tags opens (lines.json DevicesPage.NfcTags.cs), which runs by its
// own lines (lines.json RegisterNfcTagDialog.Values.cs). The page shows the
// dialog. This file holds the dialog the Devices page has open, which the page
// reads, what the dialog's controls hold as the page reads them, the page's
// ways into its handlers, and the step that opens it.
//
// The tags come from a reader through NfcReaderService, which waits on the
// smart card service (winshim.c, SCardEstablishContext), and from a Switch
// controller through NfcTagRegistry. Each tag the dialog registers or removes
// goes through NfcTagRegistry, whose RegistryChanged runs InputService's
// handler (InputService.cs 1037), which rebuilds the readers' objects and the
// pickers and saves the settings.
using System.Collections;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Input;
using System.Windows.Shapes;
using PadForge.Common.Input;

namespace PadForge.ViewModels
{
    public partial class DevicesViewModel
    {
        Views.RegisterNfcTagDialog _registerNfcTagDialog;

        /// <summary>The NFC Tags dialog the Devices page has open, which the
        /// page shows, or null while none is open. PadForge's Devices page
        /// shows it with ShowDialog (DevicesPage.xaml.cs 1018).</summary>
        public Views.RegisterNfcTagDialog RegisterNfcTagDialog
        {
            get => _registerNfcTagDialog;
            internal set => SetProperty(ref _registerNfcTagDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>ShowDialog for the NFC Tags dialog (996). The dialog
        /// loads as ShowDialog shows it, so its Loaded line runs
        /// (RegisterNfcTagDialog.xaml.cs 56), and then the page shows it from
        /// the Devices view model. When it closes, its Closed runs, as in
        /// WPF, where the close raises Closed before ShowDialog returns
        /// (Window.cs 4391-4395 and 4560): first the dialog's own, which
        /// stops its listening for tags (57), then the box's. No line of the
        /// handler follows ShowDialog.</summary>
        void ShowRegisterNfcTagDialog(RegisterNfcTagDialog dialog)
        {
            var vm = (ViewModels.DevicesViewModel)DataContext;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(vm.RegisterNfcTagDialog, dialog)) vm.RegisterNfcTagDialog = null;
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.RegisterNfcTagDialog = dialog;
        }

        /// <summary>Register / Manage NFC Tags (DevicesPage.xaml 2778-2780), a
        /// page call. WPF's ShowDialog turns off the program's other windows,
        /// so a second dialog cannot open while one is up, and here the call
        /// makes none: a dialog listens for tags from its constructor
        /// on (RegisterNfcTagDialog.xaml.cs 40-49).</summary>
        internal void RegisterNfcTag()
        {
            if (DataContext is ViewModels.DevicesViewModel { RegisterNfcTagDialog: null })
                RegisterNfcTag_Click(this, new RoutedEventArgs());
        }
    }

    public partial class RegisterNfcTagDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.NfcTags.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "StatusTextText", "UidTextText", "FlameBrush", "NameBoxText", "RegisterBtnIsEnabled",
            "TagsBlockVisible", "TagListItems",
        };

        readonly PageHeard _page = new(typeof(RegisterNfcTagDialog), PageMembers);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _page.Heard(this);

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed since it last heard them (PageHeard). It runs after each of
        /// the page's calls on the dialog and after each tag read (lines.json
        /// RegisterNfcTagDialog.Values.cs).</summary>
        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>The live line: what the dialog waits for, then that a tag
        /// was read, then that it was registered (54, 86 and 97).</summary>
        public string StatusTextText => StatusText.Text ?? "";

        /// <summary>The number of the tag read, empty while none waits for a
        /// name (84 and 100).</summary>
        public string UidTextText => UidText.Text ?? "";

        /// <summary>The key of the flame's brush: WaitBrush, or EmberBrush
        /// while a read tag waits for its name (88 and 101).</summary>
        public string FlameBrush => LiveFlame.ResourceKeyOf(Shape.FillProperty) as string ?? "";

        /// <summary>The Name box's text (RegisterNfcTagDialog.xaml 55-58). The
        /// page sets it as the box is typed in, so Register and Enter read
        /// what was typed, as WPF's handlers read the box's Text (96).</summary>
        public string NameBoxText
        {
            get => NameBox.Text;
            set
            {
                if (Shut) return;
                NameBox.Text = value ?? string.Empty;
                Changed();
            }
        }

        /// <summary>Whether Register takes a click: while a tag's number
        /// waits for a name (85 and 103).</summary>
        public bool RegisterBtnIsEnabled => RegisterBtn.IsEnabled;

        /// <summary>The heading and the list, which show with one tag at least
        /// (RefreshList, 132).</summary>
        public bool TagsBlockVisible => PageHeard.Shows(TagsBlock);

        /// <summary>The registered tags, TagListBox's rows (RefreshList,
        /// 128-133), each with its name and number
        /// (NfcTagRegistry.TagEntry).</summary>
        public IEnumerable TagListItems => TagListBox.ItemsSource;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>Register (59-61). It takes no click while it is
        /// off.</summary>
        internal void PressRegister()
        {
            if (Shut || !RegisterBtn.IsEnabled) return;
            RegisterButton_Click(RegisterBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Enter in the Name box (58), which NameBox_KeyDown takes as
        /// Register while Register is on (119-126). The page sends no other
        /// key, since the handler acts on none.</summary>
        internal void PressEnter()
        {
            if (Shut) return;
            NameBox_KeyDown(NameBox, new KeyEventArgs(Key.Enter));
            Changed();
        }

        /// <summary>A row's Remove (86-88), whose Tag is the row's number, for
        /// one of the list's rows, as only those take a click.</summary>
        internal void PressRemove(NfcTagRegistry.TagEntry row)
        {
            if (Shut || row == null || TagListBox.ItemsSource is not IEnumerable rows || !rows.Cast<object>().Contains(row))
                return;
            RemoveButton_Click(new FrameworkElement { Tag = row.Uid }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Close, and Escape, since Close is IsCancel and has no
        /// handler (27-28): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583).</summary>
        internal void PressClose()
        {
            if (!Shut) DialogResult = false;
        }
    }
}
