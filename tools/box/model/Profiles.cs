// The Profiles page's card commands on the box. PadForge's own handlers
// (lines.json MainWindow.Profiles.cs, written by
// a script) take SettingsViewModel's events, and the
// profile dialog runs by its own lines (lines.json ProfileDialog.Values.cs).
// The page shows the dialog and the confirms. This file holds the dialog
// MainWindow has open, which the page reads, the values of its controls as
// the page reads them, the steps that open and close it, and the page's
// ways into the Profiles page's shortcut lines (lines.json
// ProfilesPage.Shortcuts.cs).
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
    }
}

namespace PadForge.Views
{
    public partial class ProfileDialog
    {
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
        /// CustomPollingHz its binding writes (ProfileDialog.xaml 99). True
        /// when Save closed the dialog.</summary>
        internal bool Save(string name, IEnumerable<string> games, int index, string customText, double? customHz)
        {
            NameBox.Text = name;
            ExecutablePaths.Clear();
            foreach (var game in games)
                ExecutablePaths.Add(game);
            PollingRateBox.SelectedIndex = index;
            PollingCustomBox.Text = customText;
            CustomPollingHz = customHz;
            SaveButton_Click(SaveButton, new System.Windows.RoutedEventArgs());
            return DialogResult == true;
        }
    }
}

namespace PadForge.Views
{
    public partial class ProfilesPage : System.ComponentModel.INotifyPropertyChanged
    {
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
        /// while another is open takes its place, and the other's Save does
        /// nothing, since the box has one MainWindow.</summary>
        void Open(Views.ProfileDialog shown, Action after)
        {
            dialog = shown;
            _afterDialog = after;
            _viewModel.Settings.ProfileDialog = shown;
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
    }
}
