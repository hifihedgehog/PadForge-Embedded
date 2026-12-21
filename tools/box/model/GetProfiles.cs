// Get Profiles (#574) on the box: the dialog the Profiles page's Get
// Profiles, its drop tile and See All open through MainWindow's
// ShowGetProfiles (lines.json MainWindow.Profiles.cs), which runs by its own
// lines (lines.json GetProfilesDialog.Values.cs), with the Community tab's
// panel by its own (CommunityConfigsPanel.Values.cs). The page shows the
// dialog. This file holds the dialog MainWindow has open, on Settings as
// MainWindow's dialogs are, what its controls hold as the page reads and
// sets them, the page's ways into its handlers, and the step that opens it.
//
// The Community tab reaches the page as far as its cold state and Enable
// Community Configs. The game search, a game's configs, their chips and
// the pane of what a config becomes are not sent yet.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Reflection;
using System.Windows;
using System.Windows.Input;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.GetProfilesDialog _getProfilesDialog;

        /// <summary>The Get Profiles dialog MainWindow has open, which the
        /// page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (MainWindow.xaml.cs 7260).</summary>
        public Views.GetProfilesDialog GetProfilesDialog
        {
            get => _getProfilesDialog;
            internal set => SetProperty(ref _getProfilesDialog, value);
        }
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowProfiles
    {
        /// <summary>The ShowDialog in ShowGetProfiles (7260), and the lines
        /// after it (7261-7262), which run once the dialog closes. The dialog
        /// loads as ShowDialog shows it, which shows its tab (Loaded, 50, and
        /// ShowTab, 88-117), and its Closed runs as in WPF, before ShowDialog
        /// returns (Window.cs 4391-4395 and 4560). WPF's ShowDialog turns off
        /// the program's other windows, so a second cannot open while one is
        /// up, and the box shows none then.</summary>
        void OpenGetProfiles(Views.GetProfilesDialog dlg, Action after)
        {
            var settings = _viewModel.Settings;
            if (settings.GetProfilesDialog != null) return;
            dlg.Closed += (_, _) =>
            {
                dlg.Shut = true;
                if (ReferenceEquals(settings.GetProfilesDialog, dlg)) settings.GetProfilesDialog = null;
                after();
            };
            dlg.ShowAsDialog();
            dlg.Heard();
            settings.GetProfilesDialog = dlg;
        }
    }
}

namespace PadForge.Views
{
    /// <summary>What a box window's members read when the page last heard
    /// them, and the change of each since, as FlydigiScreenDialog's Changed
    /// tells the page (FlydigiScreen.cs): a member is raised when its value
    /// differs from what the page last heard, as WPF sets a binding's target
    /// only when the value differs (DependencyObject.cs 1512, 3375-3387). A
    /// list counts as changed when its items do.</summary>
    internal sealed class PageHeard
    {
        readonly string[] _names;
        readonly PropertyInfo[] _props;
        object[] _heard;

        internal PageHeard(Type type, string[] names)
        {
            _names = names;
            _props = names.Select(n => type.GetProperty(n)).ToArray();
        }

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        internal void Heard(object owner) => _heard = _props.Select(p => Copy(p.GetValue(owner))).ToArray();

        /// <summary>Raises each member that changed. Before the window is
        /// published it raises every member.</summary>
        internal void Changed(object owner, PropertyChangedEventHandler raise)
        {
            if (_heard == null)
            {
                raise?.Invoke(owner, new PropertyChangedEventArgs(null));
                return;
            }
            for (int i = 0; i < _props.Length; i++)
            {
                var now = _props[i].GetValue(owner);
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                raise?.Invoke(owner, new PropertyChangedEventArgs(_names[i]));
            }
        }

        internal static bool Shows(UIElement e) => e.Visibility == Visibility.Visible;
    }

    public partial class ProfilesPage
    {
        /// <summary>The drop tile's Click (ProfilesPage.xaml 263), which runs
        /// DropTile_Click (ProfilesPage.xaml.cs 160-162, lines.json
        /// ProfilesPage.Shortcuts.cs).</summary>
        internal void DropTile() => DropTile_Click(this, new RoutedEventArgs());
    }

    public partial class GetProfilesDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.GetProfiles.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "StartersTabIsChecked", "CommunityTabIsChecked", "FileTabIsChecked", "StartersBodyVisible",
            "CommunityPanelVisible", "FileBodyVisible", "StarterListItems", "StarterListSelectedIndex", "SearchFieldVisible",
            "FileProblemTextVisible", "FileProblemTextText", "SaveButtonVisible", "SaveButtonIsEnabled",
            "SaveApplyButtonVisible", "SaveApplyButtonIsEnabled", "ImportButtonVisible", "CommunityPanelControl",
        };

        static readonly string[] Watched = PageMembers.Where(n => n != "CommunityPanelControl").ToArray();
        readonly PageHeard _page = new(typeof(GetProfilesDialog), Watched);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard()
        {
            _page.Heard(this);
            CommunityPanel.Heard();
        }

        /// <summary>Tells the page which of what the dialog's controls and its
        /// panel's hold changed. It runs after each of the page's calls and
        /// sets on the dialog.</summary>
        internal void Changed()
        {
            _page.Changed(this, PropertyChanged);
            CommunityPanel.Changed();
        }

        static bool Shows(UIElement e) => PageHeard.Shows(e);

        /// <summary>The Community tab's panel (132 of the XAML), whose own
        /// members the page reads. Its x:Name field is internal, as WPF
        /// makes it (GetProfilesDialog.Values.cs), and the channel writes
        /// public members only (Graph.cs).</summary>
        public CommunityConfigsPanel CommunityPanelControl => CommunityPanel;

        /// <summary>The tabs, one checked (68-76): the one ShowGetProfiles
        /// names, then the one the page picks (PressTab).</summary>
        public bool StartersTabIsChecked => StartersTab.IsChecked == true;
        public bool CommunityTabIsChecked => CommunityTab.IsChecked == true;
        public bool FileTabIsChecked => FileTab.IsChecked == true;

        /// <summary>Each tab's body, which ShowTab shows for its tab (90-92).</summary>
        public bool StartersBodyVisible => Shows(StartersBody);
        public bool CommunityPanelVisible => Shows(CommunityPanel);
        public bool FileBodyVisible => Shows(FileBody);

        /// <summary>The starter profiles, StarterProfileCatalog.All (38), each
        /// read by its Name, OutputLabel and Description (107-127 of the
        /// XAML).</summary>
        public IEnumerable StarterListItems => StarterList.Items;

        /// <summary>The picked starter's place, the first one from the start
        /// (39). The page sets it when a row is picked, which runs
        /// StarterList_SelectionChanged (197), and the foot follows.</summary>
        public int StarterListSelectedIndex
        {
            get => StarterList.SelectedIndex;
            set
            {
                if (Shut || !Shows(StartersBody) || value < 0 || value >= StarterList.Items.Count) return;
                StarterList.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>The search box's field, on Community while the panel is
        /// not cold (120-122).</summary>
        public bool SearchFieldVisible => Shows(SearchField);

        /// <summary>The line under the drop tile for a file that was refused
        /// (300-305).</summary>
        public bool FileProblemTextVisible => Shows(FileProblemText);
        public string FileProblemTextText => FileProblemText.Text;

        /// <summary>The foot (UpdateFoot, 127-134).</summary>
        public bool SaveButtonVisible => Shows(SaveButton);
        public bool SaveButtonIsEnabled => SaveButton.IsEnabled;
        public bool SaveApplyButtonVisible => Shows(SaveApplyButton);
        public bool SaveApplyButtonIsEnabled => SaveApplyButton.IsEnabled;
        public bool ImportButtonVisible => Shows(ImportButton);

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>A tab's radio, which the page clicks (68-76). WPF's
        /// radio checks itself on a click (RadioButton.cs 244-246) and
        /// unchecks the others of its group before Checked is raised
        /// (OnChecked, 233, and UpdateRadioButtonGroup, 131-182), and a
        /// checked radio stays as it is. Checked runs Tab_Checked
        /// (79-84).</summary>
        internal void PressTab(string tag)
        {
            if (Shut || !Enum.TryParse(tag, out ViewModels.GetProfilesTab tab)) return;
            var radio = RadioFor(tab);
            if (radio.IsChecked == true) return;
            foreach (var other in new[] { StartersTab, CommunityTab, FileTab })
                if (!ReferenceEquals(other, radio)) other.IsChecked = false;
            radio.IsChecked = true;
            Changed();
        }

        /// <summary>A row's double-click (199-204, out of the box's lines):
        /// the row is the picked one by its first click, and the second
        /// saves it (SaveStarter, 213-221), which closes the dialog.</summary>
        internal void PressStarterRow(int index)
        {
            if (Shut || !Shows(StartersBody) || index < 0 || index >= StarterList.Items.Count) return;
            StarterList.SelectedIndex = index;
            SaveStarter();
            if (!Shut) Changed();
        }

        /// <summary>A key on the starter list (206-211): Enter saves the
        /// picked row.</summary>
        internal void PressStarterKey(string key)
        {
            if (Shut || !Shows(StartersBody) || !Enum.TryParse(key, out Key k)) return;
            StarterList_KeyDown(StarterList, new KeyEventArgs(k));
            if (!Shut) Changed();
        }

        /// <summary>Save Profile (48-50) and Save and Apply (44-46). A
        /// button out of sight or off takes no click.</summary>
        internal void PressSave()
        {
            if (Shut || !Shows(SaveButton) || !SaveButton.IsEnabled) return;
            Save_Click(SaveButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        internal void PressSaveApply()
        {
            if (Shut || !Shows(SaveApplyButton) || !SaveApplyButton.IsEnabled) return;
            SaveApply_Click(SaveApplyButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>Import... (52-54) and the drop tile's click (141), each
        /// of which opens the Open dialog (ChooseFile, 276-291). The page
        /// picks the file and sends it first, and the box's Open dialog
        /// answers with it (Transfers.cs, AnswerOpen). A tab out of sight
        /// takes no click.</summary>
        internal void PressImport(string path, bool fromTile)
        {
            if (Shut || !Shows(FileBody)) return;
            if (!fromTile && !Shows(ImportButton)) return;
            using (BoxModel.Transfers.ArmOpen(path))
            {
                if (fromTile) FileDropZone_Click(FileDropZone, new RoutedEventArgs());
                else Import_Click(ImportButton, new RoutedEventArgs());
            }
            if (!Shut) Changed();
        }

        /// <summary>The files of a drop on the drop tile, which the page
        /// sends first: DropFiles (326-337), as WPF's drop runs it (320).</summary>
        internal void PressDrop(string[] paths)
        {
            if (Shut || !Shows(FileBody)) return;
            DropFiles(paths);
            if (!Shut) Changed();
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel (40-42):
        /// Close_Click closes the dialog (183), and its Closing lets the
        /// panel's searches go (51).</summary>
        internal void PressCancel()
        {
            if (Shut) return;
            Close_Click(null, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>The Community panel's Enable Community Configs (the
        /// panel's XAML, 266-268), on this dialog's own panel. The panel's
        /// state change shows the search field and the foot
        /// (OnCommunityStateChanged, 136-144).</summary>
        internal void PressEnableCommunityConfigs(CommunityConfigsPanel panel)
        {
            if (Shut || !ReferenceEquals(panel, CommunityPanel)) return;
            CommunityPanel.PressEnable();
            Changed();
        }
    }

    public partial class CommunityConfigsPanel : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.GetProfiles.cs
        /// gives the channel as the panel's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "ColdPanelVisible", "GamesColumnVisible", "ConfigsColumnVisible", "ManifestPaneVisible",
        };

        readonly PageHeard _page = new(typeof(CommunityConfigsPanel), PageMembers);

        internal void Heard() => _page.Heard(this);

        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>The panel's parts, which SetState shows for its state
        /// (217-225): the cold panel alone while Community Configs is off.</summary>
        public bool ColdPanelVisible => PageHeard.Shows(ColdPanel);
        public bool GamesColumnVisible => PageHeard.Shows(GamesColumn);
        public bool ConfigsColumnVisible => PageHeard.Shows(ConfigsColumn);
        public bool ManifestPaneVisible => PageHeard.Shows(ManifestPane);

        /// <summary>Enable Community Configs (266-268 of the XAML), which
        /// shows while the panel is cold: EnableCommunityConfigs_Click
        /// (242-246) turns the lookup on and shows the games.</summary>
        internal void PressEnable()
        {
            if (!PageHeard.Shows(this) || !PageHeard.Shows(ColdPanel)) return;
            EnableCommunityConfigs_Click(EnableCommunityConfigsButton, new RoutedEventArgs());
        }
    }
}
