// The Profiles page's card commands on the box. PadForge's own handlers
// (lines.json MainWindow.Profiles.cs, written by
// a script) take SettingsViewModel's events, and the
// profile dialog runs by its own lines (lines.json ProfileDialog.Values.cs).
// The page shows the dialog and the confirms. This file holds the dialog
// MainWindow has open, which the page reads, the values of its controls as
// the page reads them, the steps that open and close it, and the page's
// ways into the Profiles page's shortcut lines (lines.json
// ProfilesPage.Shortcuts.cs). A dropped profile file takes PadForge's drop
// lines (ProfilesPage.xaml.cs 218-225, MainWindow.xaml.cs 7268-7326), and
// another tool's config opens Import Profile (lines.json
// ImportConfigDialog.Values.cs), which the page shows.
using System;
using System.Collections.Generic;
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.ProfileDialog _profileDialog;

        /// <summary>The profile dialog MainWindow has open, New, Save As or
        /// Edit Profile, which the page shows, or null while none is open.
        /// MainWindow shows its dialog with ShowDialog (MainWindow.xaml.cs
        /// 7039, 7062 and 7502).</summary>
        public Views.ProfileDialog ProfileDialog
        {
            get => _profileDialog;
            internal set => SetProperty(ref _profileDialog, value);
        }

        Views.ImportConfigDialog _importConfigDialog;

        /// <summary>The Import Profile dialog MainWindow has open for another
        /// tool's config, which the page shows, or null while none is open.
        /// MainWindow shows it with ShowDialog (MainWindow.xaml.cs
        /// 7299).</summary>
        public Views.ImportConfigDialog ImportConfigDialog
        {
            get => _importConfigDialog;
            internal set => SetProperty(ref _importConfigDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class ProfileDialog : System.ComponentModel.INotifyPropertyChanged
    {
        public event System.ComponentModel.PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.Profiles.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "NameBoxText", "ExecutablePaths", "PollingRateBoxItems", "PollingRateBoxSelectedIndex",
            "PollingCustomBoxText", "CustomPollingHz", "ProfileMoreIsExpanded", "GameLookPanelVisible", "GameLookSwitchIsChecked",
            "GameLookLineVisible", "GameLookStatusText", "GameLookGetButtonVisible", "SaveButtonIsEnabled",
        };

        readonly PageHeard _page = new(typeof(ProfileDialog), PageMembers);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _page.Heard(this);

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed since it last heard them (PageHeard). The game look's own
        /// lines call it, since its picture comes long after the switch
        /// (ProfileDialog.xaml.cs 364-371 and 418-425).</summary>
        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>Whether the game look's part shows: for a profile that
        /// knows its Steam game (OfferGameLook, 340-352).</summary>
        public bool GameLookPanelVisible => PageHeard.Shows(GameLookPanel);

        /// <summary>The game look's switch. The page sets it, which runs the
        /// switch's own handler (373-385), and its reset sets it off
        /// (DialogSettingResets.cs 52). A picture that cannot be had turns it
        /// back off (412).</summary>
        public bool GameLookSwitchIsChecked
        {
            get => GameLookSwitch.IsChecked == true;
            set
            {
                if (!ShowsAsDialog || !GameLookOffered) return;
                GameLookSwitch.IsChecked = value;
                Changed();
            }
        }

        /// <summary>The line under the switch, its words, and whether its
        /// button shows (ShowLookState, 364-371).</summary>
        public bool GameLookLineVisible => PageHeard.Shows(GameLookLine);
        public string GameLookStatusText => GameLookStatus.Text;
        public bool GameLookGetButtonVisible => PageHeard.Shows(GameLookGetButton);

        /// <summary>SaveButton.IsEnabled: Save waits while a look is made
        /// (398 and 423).</summary>
        public bool SaveButtonIsEnabled => SaveButton.IsEnabled;

        /// <summary>The line's button, which gets the picture
        /// (GameLookGet_Click, 387).</summary>
        internal void PressGetPicture()
        {
            if (!ShowsAsDialog || !GameLookGetButtonVisible) return;
            GameLookGet_Click(GameLookGetButton, new RoutedEventArgs());
        }

        /// <summary>NameBox.Text.</summary>
        public string NameBoxText => NameBox.Text;

        /// <summary>PollingRateBox's items, the dialog's polling choices
        /// (ProfileDialog.xaml.cs 76).</summary>
        public System.Collections.IEnumerable PollingRateBoxItems => PollingRateBox.ItemsSource;

        /// <summary>PollingRateBox.SelectedIndex.</summary>
        public int PollingRateBoxSelectedIndex => PollingRateBox.SelectedIndex;

        /// <summary>PollingCustomBox.Text.</summary>
        public string PollingCustomBoxText => PollingCustomBox.Text;

        /// <summary>ProfileMore.IsExpanded.</summary>
        public bool ProfileMoreIsExpanded => ProfileMore.IsExpanded;

        /// <summary>The page's Save, and Enter in the dialog: what the page's
        /// dialog holds goes into the controls, and Save's own lines run
        /// (SaveButton_Click, 428-437). The custom box's held value is the
        /// CustomPollingHz its binding writes (ProfileDialog.xaml 99). It is
        /// set before the box's text, since WPF-UI's NumberBox rewrites its
        /// text on each value change and reads nothing from a text change
        /// (NumberBox.cs 318-328 and 380-408), so the typed text is what the
        /// box holds at Save. True when Save closed the dialog. A Save that
        /// waits for a look to be made takes no press.</summary>
        internal bool Save(string name, IEnumerable<string> games, int index, string customText, double? customHz)
        {
            if (!SaveButton.IsEnabled) return false;
            NameBox.Text = name;
            ExecutablePaths.Clear();
            foreach (var game in games)
                ExecutablePaths.Add(game);
            PollingRateBox.SelectedIndex = index;
            CustomPollingHz = customHz;
            PollingCustomBox.Text = customText;
            SaveButton_Click(SaveButton, new System.Windows.RoutedEventArgs());
            return DialogResult == true;
        }
    }
}

namespace PadForge.Views
{
    public partial class ImportConfigDialog
    {
        /// <summary>SourceText's runs: the text before the file, the file's
        /// name at 13, and the rest (55-70).</summary>
        public System.Collections.IEnumerable SourceTextInlines => SourceText.Inlines;

        /// <summary>The three counts, and the brush SetTile picked for each
        /// (117-127): WaitBrush in the wait look, which also sets the tile's
        /// and the label's, else TextFillColorTertiaryBrush for a zero and
        /// TextFillColorPrimaryBrush for a count.</summary>
        public string StatCleanNumText => StatCleanNum.Text;
        public object StatCleanNumForeground => StatCleanNum.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty);
        public string StatPartialNumText => StatPartialNum.Text;
        public object StatPartialNumForeground => StatPartialNum.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty);
        public string StatSkippedNumText => StatSkippedNum.Text;
        public object StatSkippedNumForeground => StatSkippedNum.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty);

        /// <summary>NoteText: what the config's buttons and load start, and
        /// what it reads (76-95).</summary>
        public string NoteTextText => NoteText.Text;
        public bool NoteTextVisible => NoteText.Visibility == Visibility.Visible;

        /// <summary>BodyPanel's bottom margin, 12 with no note (98).</summary>
        public double BodyPanelMarginBottom => BodyPanel.Margin.Bottom;

        /// <summary>ImportButton.IsEnabled, false with nothing to import
        /// (100).</summary>
        public bool ImportButtonIsEnabled => ImportButton.IsEnabled;

        /// <summary>The two lists and whether each shows (102-108).</summary>
        public System.Collections.IEnumerable NeedsLookListItems => NeedsLookList.ItemsSource;
        public bool NeedsLookBlockVisible => NeedsLookBlock.Visibility == Visibility.Visible;
        public System.Collections.IEnumerable CleanListItems => CleanList.ItemsSource;
        public bool CleanBlockVisible => CleanBlock.Visibility == Visibility.Visible;

        /// <summary>The page's Import: Import_Click's own lines, which a
        /// disabled button does not raise.</summary>
        internal bool Import()
        {
            if (!ImportButton.IsEnabled) return false;
            Import_Click(ImportButton, new RoutedEventArgs());
            return true;
        }
    }

    public partial class ProfilesPage : System.ComponentModel.INotifyPropertyChanged
    {
        /// <summary>A file the page dropped and uploaded, as WPF's drop hands
        /// its files over (ProfilesPage.xaml.cs 207-211), one at a
        /// time.</summary>
        internal void Dropped(string path) => ImportDroppedFiles(new[] { path });

        /// <summary>The starter tiles the page draws: StarterTiles' items,
        /// the catalog's first four (ShowStarters, ProfilesPage.xaml.cs
        /// 85-86).</summary>
        public System.Collections.IEnumerable StarterTilesItems => StarterTiles.ItemsSource;

        public event System.ComponentModel.PropertyChangedEventHandler PropertyChanged;

        /// <summary>Tells the page the tiles were made again, after
        /// ShowStarters runs at a change of language (the constructor's
        /// subscription, 38).</summary>
        internal void StartersShown() =>
            PropertyChanged?.Invoke(this, new System.ComponentModel.PropertyChangedEventArgs(nameof(StarterTilesItems)));

        /// <summary>A starter tile's click: the handler reads the starter
        /// from the tile's DataContext.</summary>
        internal void StarterTileClicked(PadForge.Services.StarterProfileInfo info) =>
            StarterTile_Click(new FrameworkElement { DataContext = info }, new RoutedEventArgs());

        /// <summary>The page's Add Shortcut (ProfilesPage.xaml's
        /// AddShortcut_Click).</summary>
        internal void AddShortcut() => AddShortcut_Click(this, new RoutedEventArgs());

        /// <summary>A row's Learn, and its Stop while it records: the
        /// handler reads the row from the button's DataContext.</summary>
        internal void Learn(ProfileShortcutViewModel row) =>
            ShortcutLearn_Click(new FrameworkElement { DataContext = row }, new RoutedEventArgs());

        /// <summary>A row's profile list as it opens, which takes in profiles
        /// saved since the row was made.</summary>
        internal void ProfileChoicesOpened(ProfileShortcutViewModel row) =>
            ProfileChoices_DropDownOpened(new FrameworkElement { DataContext = row }, EventArgs.Empty);

        /// <summary>A row's device list as it opens, which takes in devices
        /// connected since the row was made.</summary>
        internal void DeviceChoicesOpened(ProfileShortcutViewModel row) =>
            DeviceChoices_DropDownOpened(new FrameworkElement { DataContext = row }, EventArgs.Empty);
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowProfiles
    {
        /// <summary>The open dialog's handler lines after ShowDialog.</summary>
        Action _afterDialog;

        /// <summary>ShowDialog's open: the page shows the dialog, and the
        /// lines after ShowDialog read it from the field. A dialog opened
        /// while another is open takes its place, since the box has one
        /// MainWindow. The other closes with no answer, which ends a game
        /// look it was making (ProfileDialog.xaml.cs 351).</summary>
        void Open(Views.ProfileDialog shown, Action after)
        {
            var before = _viewModel.Settings.ProfileDialog;
            dialog = shown;
            _afterDialog = after;
            shown.ShowAsDialog();
            shown.Heard();
            _viewModel.Settings.ProfileDialog = shown;
            before?.Close();
        }

        /// <summary>The page's Save on the dialog it shows. When Save's gate
        /// closes the dialog, ShowDialog returns true and the handler's lines
        /// after it run (MainWindow.xaml.cs 7039, 7062 and 7502). With a
        /// blank name the dialog stays open (ProfileDialog.xaml.cs
        /// 430-434).</summary>
        internal void Save(Views.ProfileDialog shown, string name, IEnumerable<string> games, int index, string customText, double? customHz)
        {
            if (shown == null || !ReferenceEquals(shown, dialog) || !ReferenceEquals(_viewModel.Settings.ProfileDialog, shown)) return;
            if (!shown.Save(name, games, index, customText, customHz)) return;
            var after = _afterDialog;
            _afterDialog = null;
            _viewModel.Settings.ProfileDialog = null;
            after?.Invoke();
        }

        /// <summary>The page's Cancel, and Escape: the dialog closes with
        /// DialogResult false (its Cancel is IsCancel, ProfileDialog.xaml
        /// 20-21), and the handler returns at ShowDialog.</summary>
        internal void Cancel(Views.ProfileDialog shown)
        {
            if (shown == null || !ReferenceEquals(_viewModel.Settings.ProfileDialog, shown)) return;
            shown.DialogResult = false;
            _afterDialog = null;
            _viewModel.Settings.ProfileDialog = null;
        }

        /// <summary>The open Import Profile dialog's lines after ShowDialog
        /// (7300-7303, then 7271-7274).</summary>
        Action _afterImport;

        /// <summary>Dropped files waiting for the open Import Profile dialog.
        /// PadForge's drop imports its files in turn, and each config's
        /// dialog holds the loop until it closes (ProfilesPage.xaml.cs
        /// 220-224, MainWindow.xaml.cs 7299).</summary>
        readonly Queue<string> _waitingDrops = new();

        /// <summary>Import Profile's ShowDialog (7299): the page shows the
        /// dialog.</summary>
        void OpenImport(Views.ImportConfigDialog shown, Action after)
        {
            _afterImport = after;
            _viewModel.Settings.ImportConfigDialog = shown;
        }

        /// <summary>A row of the title bar's profile switcher, picked: the
        /// flyout closes, and ActivateProfileFromSwitcher applies the row's
        /// profile (MainWindow.xaml.cs 5976-5980 and 5999-6029).</summary>
        internal void PickFromSwitcher(ViewModels.ProfileListItem item) => ActivateProfileFromSwitcher(item);

        /// <summary>A file the page dropped, which it uploaded
        /// (Transfers.cs). While a dialog is open it waits its turn. The
        /// file goes once PadForge's lines have read it.</summary>
        internal void Drop(string path)
        {
            if (_viewModel.Settings.ImportConfigDialog != null)
            {
                _waitingDrops.Enqueue(path);
                return;
            }
            try { ProfilesPageView.Dropped(path); }
            finally { BoxModel.Transfers.Remove(path); }
        }

        /// <summary>The page's Import on the dialog it shows: Import_Click
        /// hands the profile to the Workshop's sink and closes the dialog
        /// with true (187-196).</summary>
        internal void Import(Views.ImportConfigDialog shown)
        {
            if (shown == null || !ReferenceEquals(_viewModel.Settings.ImportConfigDialog, shown)) return;
            if (!shown.Import()) return;
            CloseImport();
        }

        /// <summary>The page's Cancel, and Escape: the dialog closes with
        /// false (its Cancel is IsCancel, ImportConfigDialog.xaml 23), and
        /// the lines after ShowDialog find no import.</summary>
        internal void CancelImport(Views.ImportConfigDialog shown)
        {
            if (shown == null || !ReferenceEquals(_viewModel.Settings.ImportConfigDialog, shown)) return;
            shown.DialogResult = false;
            CloseImport();
        }

        void CloseImport()
        {
            var after = _afterImport;
            _afterImport = null;
            _viewModel.Settings.ImportConfigDialog = null;
            after?.Invoke();
            while (_viewModel.Settings.ImportConfigDialog == null && _waitingDrops.Count > 0)
                Drop(_waitingDrops.Dequeue());
        }
    }
}
