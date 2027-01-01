// Get Profiles (#574) on the box: the dialog the Profiles page's Get
// Profiles, its drop tile and See All open through MainWindow's
// ShowGetProfiles (lines.json MainWindow.Profiles.cs), which runs by its own
// lines (lines.json GetProfilesDialog.Values.cs), with the Community tab's
// panel by its own (CommunityConfigsPanel.Values.cs). The page shows the
// dialog. This file holds the dialog MainWindow has open, on Settings as
// MainWindow's dialogs are, what its controls hold as the page reads and
// sets them, the page's ways into its handlers, and the step that opens it.
//
// The Community tab's search, its games and configs, their chips and the
// pane of what a config becomes run on the panel's own lines, which ask
// Steam as PadForge does. The controller preview over the pane's rows runs
// its own lines too (lines.json WorkshopControllerPreview.Values.cs), and
// the page draws what they decided.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.GetProfilesDialog _getProfilesDialog;

        /// <summary>The Get Profiles dialog MainWindow has open, which the
        /// page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (MainWindow.xaml.cs 7322).</summary>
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
        /// up, and the box shows none then. The window is visible while it is
        /// up (Window.cs 386-390), which a save that waited for the game's
        /// look asks (GetProfilesDialog.xaml.cs, SaveCommunity). The panel's
        /// searches and downloads change its controls after their awaits,
        /// where WPF draws the change at its next layout. The page hears of
        /// it at the rate the box sends a page what changed, and while no page
        /// is shown nothing looks.</summary>
        void OpenGetProfiles(Views.GetProfilesDialog dlg, Action after)
        {
            var settings = _viewModel.Settings;
            if (settings.GetProfilesDialog != null) return;
            var late = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(BoxModel.CoreHost.PassMs) };
            late.Tick += (_, _) => dlg.Changed();
            // Whether a page is shown (PageRoot.ShowPages).
            var probe = PadForge.Common.AmbientMotionProbe.Instance;
            void Follow(object sender, EventArgs e)
            {
                if (!probe.IsWindowMinimized) dlg.Changed();
                late.IsEnabled = !probe.IsWindowMinimized;
            }
            dlg.Closed += (_, _) =>
            {
                probe.RenderabilityChanged -= Follow;
                late.Stop();
                dlg.Shut = true;
                dlg.Visibility = Visibility.Collapsed;
                dlg.CommunityPanel.Visibility = Visibility.Collapsed;
                if (ReferenceEquals(settings.GetProfilesDialog, dlg)) settings.GetProfilesDialog = null;
                after();
            };
            dlg.Visibility = Visibility.Visible;
            dlg.ShowAsDialog();
            dlg.Heard();
            settings.GetProfilesDialog = dlg;
            probe.RenderabilityChanged += Follow;
            late.Start();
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
        /// <summary>The drop tile's Click (ProfilesPage.xaml 264), which runs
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
            "SearchBoxText", "FileProblemTextVisible", "FileProblemTextText", "SaveButtonVisible", "SaveButtonIsEnabled",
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

        /// <summary>The search box's text (85-99 of the XAML), which the page
        /// sets as the box is typed in: SearchBox_TextChanged runs the games
        /// search once the typing settles.</summary>
        public string SearchBoxText
        {
            get => SearchBox.Text;
            set
            {
                if (Shut || !Shows(SearchField)) return;
                SearchBox.Text = value;
                Changed();
            }
        }

        /// <summary>A key in the search box: Enter searches now or opens the
        /// picked game, and Down moves into the games (SearchKeyDown of the
        /// panel).</summary>
        internal void PressSearchKey(string key)
        {
            if (Shut || !Shows(SearchField) || !Enum.TryParse(key, out Key k)) return;
            SearchBox_KeyDown(SearchBox, new KeyEventArgs(k));
            Changed();
        }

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

        /// <summary>A press on this dialog's own panel. A panel out of sight
        /// takes none. The panel's state shows the search field and the foot
        /// (OnCommunityStateChanged, 136-144).</summary>
        internal void PressPanel(CommunityConfigsPanel panel, Action<CommunityConfigsPanel> press)
        {
            if (Shut || !ReferenceEquals(panel, CommunityPanel) || !Shows(CommunityPanel)) return;
            press(panel);
            if (!Shut) Changed();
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
            "Games", "GamesCountTextText", "ShelfListSelectedIndex", "SearchLoadingPanelVisible", "SearchHintTextVisible",
            "SearchHintTextText", "SearchErrorPanelVisible", "GameNameTextText", "GameCountTextText", "ConfigSearchBoxText",
            "SortChipTextText", "SortDirTextText", "TagChips", "Configs", "ConfigListSelectedIndex",
            "ConfigsLoadingPanelVisible", "ConfigsEmptyPanelVisible", "ConfigsEmptyBodyText", "ConfigsErrorPanelVisible",
            "ConfigsErrorBodyText", "ConfigsFoundTextText", "ConfigsMorePanelVisible", "BecomesGroupVisible",
            "Becomes_XboxIsChecked", "Becomes_XboxIsEnabled", "Becomes_PlayStationIsChecked", "Becomes_PlayStationIsEnabled",
            "Becomes_KeyboardMouseIsChecked", "Becomes_KeyboardMouseIsEnabled", "GameLookGroupVisible",
            "GameLookSwitchIsChecked", "GameLookStatusVisible", "GameLookStatusText", "LayersRowVisible", "PresetChips",
            "ManifestResultPanelVisible", "StatCleanNumText", "StatPartialNumText", "StatSkippedNumText", "ManifestRows",
            "ManifestIdlePanelVisible", "ManifestLoadingPanelVisible", "ManifestLegacyPanelVisible",
            "ManifestErrorPanelVisible", "ManifestErrorBodyText", "ControllerPreviewPicture",
        };

        // The lists tell the page of their own changes.
        static readonly string[] Lists = { "Games", "TagChips", "Configs", "PresetChips", "ManifestRows" };
        readonly PageHeard _page = new(typeof(CommunityConfigsPanel), PageMembers.Except(Lists).ToArray());

        internal void Heard() => _page.Heard(this);

        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>The panel's parts, which SetState shows for its state
        /// (217-225): the cold panel alone while Community Configs is off.</summary>
        public bool ColdPanelVisible => PageHeard.Shows(ColdPanel);
        public bool GamesColumnVisible => PageHeard.Shows(GamesColumn);
        public bool ConfigsColumnVisible => PageHeard.Shows(ConfigsColumn);
        public bool ManifestPaneVisible => PageHeard.Shows(ManifestPane);

        /// <summary>The games head's count, the games' pick and what stands
        /// in for the games: the search's bar, its hint and its fault
        /// (286-425 of the XAML).</summary>
        public string GamesCountTextText => GamesCountText.Text;
        public bool SearchLoadingPanelVisible => PageHeard.Shows(SearchLoadingPanel);
        public bool SearchHintTextVisible => PageHeard.Shows(SearchHintText);
        public string SearchHintTextText => SearchHintText.Text;
        public bool SearchErrorPanelVisible => PageHeard.Shows(SearchErrorPanel);

        /// <summary>The picked game's place. The page sets it as the arrow
        /// keys move in the games.</summary>
        public int ShelfListSelectedIndex
        {
            get => Games.IndexOf(ShelfList.SelectedItem as WorkshopGameItem);
            set
            {
                if (!Takes(GamesColumn) || value < 0 || value >= Games.Count) return;
                ShelfList.SelectedItem = Games[value];
                Changed();
            }
        }

        /// <summary>A game's configs: the head, the search box, the sort's
        /// two chips and the lines and panels around the list (428-512).</summary>
        public string GameNameTextText => GameNameText.Text;
        public string GameCountTextText => GameCountText.Text;
        public string SortChipTextText => SortChipText.Text;
        public string SortDirTextText => SortDirText.Text;
        public bool ConfigsLoadingPanelVisible => PageHeard.Shows(ConfigsLoadingPanel);
        public bool ConfigsEmptyPanelVisible => PageHeard.Shows(ConfigsEmptyPanel);
        public string ConfigsEmptyBodyText => ConfigsEmptyBody.Text;
        public bool ConfigsErrorPanelVisible => PageHeard.Shows(ConfigsErrorPanel);
        public string ConfigsErrorBodyText => ConfigsErrorBody.Text;
        public string ConfigsFoundTextText => ConfigsFoundText.Text;
        public bool ConfigsMorePanelVisible => PageHeard.Shows(ConfigsMorePanel);

        /// <summary>The configs' search box, which the page sets as it is
        /// typed in: ConfigSearch_TextChanged asks Steam once the typing
        /// settles.</summary>
        public string ConfigSearchBoxText
        {
            get => ConfigSearchBox.Text;
            set
            {
                if (!Takes(ConfigsColumn)) return;
                ConfigSearchBox.Text = value;
                Changed();
            }
        }

        /// <summary>The picked config's place, which the page sets when a row
        /// is picked: ConfigList_SelectionChanged reads the config and shows
        /// what comes across.</summary>
        public int ConfigListSelectedIndex
        {
            get => Configs.IndexOf(ConfigList.SelectedItem as WorkshopConfigItem);
            set
            {
                if (!Takes(ConfigsColumn) || value < 0 || value >= Configs.Count) return;
                ConfigList.SelectedItem = Configs[value];
                Changed();
            }
        }

        /// <summary>The pane (520-729): Becomes, the game look's switch and
        /// its line, the layers, and the one fill that shows
        /// (SetManifestPanel).</summary>
        public bool BecomesGroupVisible => PageHeard.Shows(BecomesGroup);
        public bool Becomes_XboxIsChecked => Becomes_Xbox.IsChecked == true;
        public bool Becomes_XboxIsEnabled => Becomes_Xbox.IsEnabled;
        public bool Becomes_PlayStationIsChecked => Becomes_PlayStation.IsChecked == true;
        public bool Becomes_PlayStationIsEnabled => Becomes_PlayStation.IsEnabled;
        public bool Becomes_KeyboardMouseIsChecked => Becomes_KeyboardMouse.IsChecked == true;
        public bool Becomes_KeyboardMouseIsEnabled => Becomes_KeyboardMouse.IsEnabled;
        public bool GameLookGroupVisible => PageHeard.Shows(GameLookGroup);
        public bool GameLookStatusVisible => PageHeard.Shows(GameLookStatus);
        public string GameLookStatusText => GameLookStatus.Text;
        public bool LayersRowVisible => PageHeard.Shows(LayersRow);
        public bool ManifestResultPanelVisible => PageHeard.Shows(ManifestResultPanel);
        public string StatCleanNumText => StatCleanNum.Text;
        public string StatPartialNumText => StatPartialNum.Text;
        public string StatSkippedNumText => StatSkippedNum.Text;
        public bool ManifestIdlePanelVisible => PageHeard.Shows(ManifestIdlePanel);
        public bool ManifestLoadingPanelVisible => PageHeard.Shows(ManifestLoadingPanel);
        public bool ManifestLegacyPanelVisible => PageHeard.Shows(ManifestLegacyPanel);
        public bool ManifestErrorPanelVisible => PageHeard.Shows(ManifestErrorPanel);
        public string ManifestErrorBodyText => ManifestErrorBody.Text;

        /// <summary>The controller preview over the pane's rows, or null
        /// while it is collapsed, which its frame follows. Each Render makes a
        /// picture anew, so the page hears of each.</summary>
        public WorkshopPreviewPicture ControllerPreviewPicture => ControllerPreview.Picture;

        /// <summary>The game look's switch, whose Checked and Unchecked run
        /// GameLookSwitch_Changed.</summary>
        public bool GameLookSwitchIsChecked
        {
            get => GameLookSwitch.IsChecked == true;
            set
            {
                if (!Takes(GameLookGroup)) return;
                GameLookSwitch.IsChecked = value;
                Changed();
            }
        }

        /// <summary>Whether a part takes a set or a press: the panel and the
        /// part show. The panel is collapsed once its dialog closes.</summary>
        bool Takes(UIElement part) => PageHeard.Shows(this) && PageHeard.Shows(part);

        /// <summary>A click on a game: the mouse's down picks the row, and
        /// its up opens the game (ShelfList_MouseLeftButtonUp).</summary>
        internal void PressGame(WorkshopGameItem game)
        {
            if (!Takes(GamesColumn) || !Games.Contains(game)) return;
            ShelfList.SelectedItem = game;
            _ = OpenGameAsync(game);
        }

        /// <summary>A key on the games: Enter opens the picked one.</summary>
        internal void PressGameKey(string key)
        {
            if (Takes(GamesColumn) && Enum.TryParse(key, out Key k)) ShelfList_KeyDown(ShelfList, new KeyEventArgs(k));
        }

        /// <summary>A key in the configs' search box: Enter searches now and
        /// Escape clears it.</summary>
        internal void PressConfigSearchKey(string key)
        {
            if (Takes(ConfigsColumn) && Enum.TryParse(key, out Key k)) ConfigSearch_KeyDown(ConfigSearchBox, new KeyEventArgs(k));
        }

        /// <summary>The panel's buttons, each while its part shows.</summary>
        internal void PressSearchRetry() { if (Takes(GamesColumn) && Takes(SearchErrorPanel)) SearchRetry_Click(null, new RoutedEventArgs()); }
        internal void PressBack() { if (Takes(ConfigsColumn)) BackToSearch_Click(null, new RoutedEventArgs()); }
        internal void PressSort() { if (Takes(ConfigsColumn)) SortChip_Click(null, new RoutedEventArgs()); }
        internal void PressSortDirection() { if (Takes(ConfigsColumn)) SortDir_Click(null, new RoutedEventArgs()); }
        internal void PressConfigsRetry() { if (Takes(ConfigsColumn) && Takes(ConfigsErrorPanel)) ConfigsRetry_Click(null, new RoutedEventArgs()); }
        internal void PressManifestRetry() { if (Takes(ManifestPane) && Takes(ManifestErrorPanel)) ManifestRetry_Click(null, new RoutedEventArgs()); }
        internal void PressOpenInSteam() { if (Takes(ManifestPane) && Takes(ManifestLegacyPanel)) OpenInSteam_Click(null, new RoutedEventArgs()); }

        /// <summary>A controller chip over the configs and a layer's chip,
        /// whose handlers read the chip from the button's DataContext.</summary>
        internal void PressTagChip(WorkshopTagChipItem chip)
        {
            if (Takes(ConfigsColumn) && TagChips.Contains(chip)) TagChip_Click(new FrameworkElement { DataContext = chip }, new RoutedEventArgs());
        }

        internal void PressPresetChip(WorkshopPresetChipItem chip)
        {
            if (Takes(LayersRow) && PresetChips.Contains(chip)) PresetChip_Click(new FrameworkElement { DataContext = chip }, new RoutedEventArgs());
        }

        /// <summary>The configs' scroll as the page has it, in its units:
        /// near the end, the next page of configs is asked for.</summary>
        internal void ScrollConfigs(double offset, double extent, double viewport)
        {
            if (!Takes(ConfigsColumn)) return;
            ConfigList_ScrollChanged(ConfigList, new ScrollChangedEventArgs(new Vector(0, offset), default,
                new Size(0, extent), default, new Size(0, viewport), default));
        }

        /// <summary>A Becomes choice, which unchecks the others of its group
        /// before its Checked runs, as a tab's radio does
        /// (GetProfilesDialog.PressTab).</summary>
        internal void PressBecomes(string tag)
        {
            var choices = new[] { Becomes_Xbox, Becomes_PlayStation, Becomes_KeyboardMouse };
            var radio = choices.FirstOrDefault(r => (string)r.Tag == tag);
            if (radio == null || !Takes(BecomesGroup) || !radio.IsEnabled || radio.IsChecked == true) return;
            foreach (var other in choices)
                if (!ReferenceEquals(other, radio)) other.IsChecked = false;
            radio.IsChecked = true;
        }

        /// <summary>Enable Community Configs (266-268 of the XAML), which
        /// shows while the panel is cold: EnableCommunityConfigs_Click
        /// (242-246) turns the lookup on and shows the games.</summary>
        internal void PressEnable()
        {
            if (!PageHeard.Shows(this) || !PageHeard.Shows(ColdPanel)) return;
            EnableCommunityConfigs_Click(EnableCommunityConfigsButton, new RoutedEventArgs());
        }
    }

    /// <summary>The picture of the controller a config was made for, as
    /// WorkshopControllerPreview.Render draws it: the body's size and art, what
    /// lies at rest under the body and over it, and each control that is lit,
    /// in the order the pad draws them. The page reads it and never sets
    /// it.</summary>
    public sealed class WorkshopPreviewPicture
    {
        internal WorkshopPreviewPicture(int width, int height, string image, IReadOnlyList<WorkshopPreviewPart> under,
            IReadOnlyList<WorkshopPreviewPart> over, IReadOnlyList<WorkshopPreviewCallout> callouts)
        {
            Width = width;
            Height = height;
            Image = image;
            Under = under;
            Over = over;
            Callouts = callouts;
        }

        public int Width { get; }
        public int Height { get; }
        public string Image { get; }
        /// <summary>The triggers, behind the body.</summary>
        public IReadOnlyList<WorkshopPreviewPart> Under { get; }
        /// <summary>The sticks and the printed marks, over the body.</summary>
        public IReadOnlyList<WorkshopPreviewPart> Over { get; }
        public IReadOnlyList<WorkshopPreviewCallout> Callouts { get; }
    }

    /// <summary>A piece of the pad's art and its place on the body, in the
    /// body's own units.</summary>
    public class WorkshopPreviewPart
    {
        internal WorkshopPreviewPart(Models2D.OverlayElement element, string folder)
        {
            Image = string.IsNullOrEmpty(element.ImageFile) ? null : "2DModels/" + folder + "/" + element.ImageFile;
            X = element.X;
            Y = element.Y;
            Width = element.Width;
            Height = element.Height;
        }

        public string Image { get; }
        public double X { get; }
        public double Y { get; }
        public double Width { get; }
        public double Height { get; }
    }

    /// <summary>One lit control: its art, its place on the body in the body's
    /// own units, and what the config makes of it. A control the layout gives
    /// no art has its words alone.</summary>
    public sealed class WorkshopPreviewCallout : WorkshopPreviewPart
    {
        internal WorkshopPreviewCallout(Models2D.OverlayElement element, string folder, string text)
            : base(element, folder) => Text = text;

        public string Text { get; }
    }
}
