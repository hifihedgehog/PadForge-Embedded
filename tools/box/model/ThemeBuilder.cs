// The theme builder on the box: New Theme and Edit Theme (#591), PadForge's
// ThemeBuilderDialog by its own lines (lines.json
// ThemeBuilderDialog.Values.cs), which the Theme row's New Theme and a theme
// file's Edit and Enter open (lines.json SettingsPage.Theme.cs and
// ThemeGallery.Tiles.cs). PadForge wears the theme while the builder is open
// (ShowPreview, 612), and the page wears the look the box has on
// (PageLook.cs). The page shows the dialog. This file holds the builder the
// Settings page has open, which the page reads, what its controls hold as the
// page reads and sets them, the page's ways into its handlers, and the step
// that opens it.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using BoxModel;
using PadForge.Common.Themes;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.ThemeBuilderDialog _themeBuilderDialog;

        /// <summary>The theme builder the Settings page has open, which the
        /// page shows, or null while none is open. PadForge's gallery shows
        /// it with ShowDialog (ThemeGallery.xaml.cs 334-338,
        /// ThemeBuilderDialog.xaml.cs 80-85).</summary>
        public Views.ThemeBuilderDialog ThemeBuilderDialog
        {
            get => _themeBuilderDialog;
            internal set => SetProperty(ref _themeBuilderDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class SettingsPage
    {
        // The Theme row's New Theme (SettingsPage.xaml 399-401), a page call.
        internal void NewTheme() => NewTheme_Click(this, new RoutedEventArgs());
    }

    public partial class ThemeBuilderDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.Settings.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "NameBoxText", "NameBoxMaxLength", "SaveButtonEnabled", "BaseBoxItems",
            "BaseBoxSelectedIndex", "NoPictureButtonEnabled", "GamePanelVisible", "LookupOffPanelVisible",
            "SearchPanelVisible", "GameSearchBoxText", "GameListItems", "GameListSelectedIndex", "GameListVisible",
            "GameStatusText", "GameStatusVisible", "PictureFrameVisible", "PictureGroundFill", "PictureViewSource",
            "PositionRowVisible", "PositionSliderValue", "LogoRowVisible", "LogoSwitchChecked", "MatchButtonEnabled",
            "ColorRowsRows", "PickerVisible", "PickerRed", "PickerGreen", "PickerBlue",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ThemeBuilderDialog).GetProperty(n)).ToArray();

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
        /// changed. It runs after each of the page's sets and calls on the
        /// dialog and after each line of the game search's status
        /// (ThemeBuilderDialog.Values.cs, Status), since a handler can change
        /// any control, and raises each
        /// member whose value differs from what the page last heard, as WPF
        /// sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387), as the Shift Layer window
        /// does (ShiftDialog.cs). A list counts as changed when its items do.
        /// Before the dialog is published it raises every member.</summary>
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

        /// <summary>The name box's text, which the dialog opens with as the
        /// edited theme's name or the default name (Start, 158-171). The page
        /// sets it as the box is typed in, which turns Save on or off
        /// (NameBox_TextChanged, 316-319).</summary>
        public string NameBoxText
        {
            get => NameBox.Text;
            set { NameBox.Text = value; Changed(); }
        }

        /// <summary>The most the person may type in the name box
        /// (ThemeBuilderDialog.xaml 31).</summary>
        public int NameBoxMaxLength => NameBox.MaxLength;

        public bool SaveButtonEnabled => SaveButton.IsEnabled;

        /// <summary>The base's two items, Dark and Light (41-42).</summary>
        public IList<object> BaseBoxItems => BaseBox.Items.Cast<object>().Select(i => i is ComboBoxItem c ? c.Content : i).ToList();

        /// <summary>The base: 0 for Dark, 1 for Light (Start, 157). The page
        /// sets it when the person picks one, which runs
        /// BaseBox_SelectionChanged (300-314).</summary>
        public int BaseBoxSelectedIndex
        {
            get => BaseBox.SelectedIndex;
            set
            {
                if (value >= 0 && value < BaseBox.Items.Count) BaseBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>No Picture and Match the Picture, on while the dialog
        /// has a picture (ShowPicture, 413-414).</summary>
        public bool NoPictureButtonEnabled => NoPictureButton.IsEnabled;
        public bool MatchButtonEnabled => MatchButton.IsEnabled;

        /// <summary>The Steam game search, which From a Steam Game opens
        /// (FromGame_Click, 435-439): the line that says Community Configs is
        /// off, or the search itself (ShowLookupState, 441-447).</summary>
        public bool GamePanelVisible => GamePanel.Visibility == Visibility.Visible;
        public bool LookupOffPanelVisible => LookupOffPanel.Visibility == Visibility.Visible;
        public bool SearchPanelVisible => SearchPanel.Visibility == Visibility.Visible;

        /// <summary>The search box's text, which the page sets as it is typed
        /// in. The search runs 350 ms after the last change
        /// (GameSearchBox_TextChanged, 456-460).</summary>
        public string GameSearchBoxText
        {
            get => GameSearchBox.Text ?? string.Empty;
            set { GameSearchBox.Text = value; Changed(); }
        }

        /// <summary>The games the search found, each by its name, as the list
        /// reads them (GameHit.ToString, 48-51).</summary>
        public IList<string> GameListItems =>
            (GameList.ItemsSource as IEnumerable)?.Cast<object>().Select(g => g.ToString()).ToList() ?? new List<string>();

        public int GameListSelectedIndex => GameList.SelectedIndex;
        public bool GameListVisible => GameList.Visibility == Visibility.Visible;

        /// <summary>What the search or the picture's fetch is doing, or why it
        /// gave nothing (Status, 482-486).</summary>
        public string GameStatusText => GameStatus.Text ?? string.Empty;
        public bool GameStatusVisible => GameStatus.Visibility == Visibility.Visible;

        /// <summary>The dialog's own view of the picture (ShowPicture,
        /// 403-415), shown while there is one: the theme's background under
        /// it, and the picture's address. A picture the edited theme's file
        /// holds has the address the gallery's tile and the page's backdrop
        /// give it, so the page fetches it once (ThemePictures). One the
        /// dialog composed has an address of its own (PagePictures).</summary>
        public bool PictureFrameVisible => PictureFrame.Visibility == Visibility.Visible;
        public string PictureGroundFill => PictureGround.Fill is SolidColorBrush { Color: var c } ? LookColor.Css(c) : null;
        public string PictureViewSource =>
            PictureView.Source == null ? null
            : _photo == null && ThemePictures.KeyOf(_keptPicture) is string key ? PageServer.ThemePicturePath + key
            : PagePictures.UrlOf(PictureView.Source);

        // The position the page set last, until the slider takes it.
        double? _position;

        /// <summary>The Position slider (100-103), 0 to 100, which the page
        /// sets as it is dragged. Each new place composes the picture again
        /// (PositionSlider_ValueChanged, 417-422), and a drag sends places
        /// faster than the box composes, so the slider takes the last one set
        /// once the sets that wait have run.</summary>
        public double PositionSliderValue
        {
            get => _position ?? PositionSlider.Value;
            set
            {
                bool waits = _position != null;
                _position = value;
                if (!waits) Dispatcher.BeginInvoke(new Action(TakePosition));
            }
        }

        void TakePosition()
        {
            if (_position is not double at) return;
            _position = null;
            PositionSlider.Value = at;
            Changed();
        }

        public bool PositionRowVisible => PositionRow.Visibility == Visibility.Visible;

        /// <summary>Show the Game's Logo (108-111), whose change composes the
        /// picture again (LogoSwitch_Changed, 424-429). Its row shows while
        /// the picture came with a logo (412).</summary>
        public bool LogoRowVisible => LogoRow.Visibility == Visibility.Visible;
        public bool LogoSwitchChecked
        {
            get => LogoSwitch.IsChecked == true;
            set { LogoSwitch.IsChecked = value; Changed(); }
        }

        /// <summary>The four colors' rows, as BuildColorRows makes them
        /// (180-210) and ShowShade and SetShade keep them (212-249): each
        /// row's label and its tip, the swatch's spoken name, its tip and
        /// whether it is down, the chip's color, and the box's text, spoken
        /// name and the most it takes.</summary>
        public IList<ShadeRow> ColorRowsRows => _shades.Select(RowOf).ToList();

        static ShadeRow RowOf(Shade shade) => new(
            shade.Label, shade.Tip, AutomationProperties.GetName(shade.Swatch), shade.Swatch.ToolTip,
            shade.Swatch.IsChecked == true,
            shade.Chip.Background is SolidColorBrush { Color: var c } ? LookColor.Css(c) : null,
            shade.Hex.Text, AutomationProperties.GetName(shade.Hex), shade.Hex.MaxLength);

        /// <summary>Whether the picker shows: while a swatch is down
        /// (StartPicking and StopPicking, 251-264).</summary>
        public bool PickerVisible => Picker.Visibility == Visibility.Visible;

        /// <summary>The picker's color. A change runs the dialog's watcher on
        /// the picker (126-127, OnPickerChanged 279-284), as a drag on the
        /// picker does.</summary>
        public byte PickerRed
        {
            get => Picker.Red;
            set { Picker.Red = value; Changed(); }
        }

        public byte PickerGreen
        {
            get => Picker.Green;
            set { Picker.Green = value; Changed(); }
        }

        public byte PickerBlue
        {
            get => Picker.Blue;
            set { Picker.Blue = value; Changed(); }
        }

        // The page's calls on the dialog's handlers.

        /// <summary>From a File... (325-347), whose open dialog is armed for
        /// this call alone to answer with the file the page posted. A file
        /// that holds no picture gets PadForge's own notice (342). A place
        /// the slider has not taken yet belongs to the picture before the
        /// file's, which starts at 50 (375), so the slider takes it
        /// first.</summary>
        internal void FromFile(string path)
        {
            TakePosition();
            using (Transfers.ArmOpen(path)) FromFile_Click(FromFileButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>No Picture (349-359).</summary>
        internal void NoPicture()
        {
            NoPicture_Click(NoPictureButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Match the Picture (286).</summary>
        internal void MatchPicture()
        {
            Match_Click(MatchButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>From a Steam Game... (435-439).</summary>
        internal void FromGame()
        {
            FromGame_Click(FromGameButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Enable Community Configs (450-454), the same setting Get
        /// Profiles' Community tab turns on.</summary>
        internal void EnableLookup()
        {
            EnableLookup_Click(this, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Enter in the search box, which searches at once
        /// (464-470).</summary>
        internal void SearchNow()
        {
            GameSearchBox_KeyDown(GameSearchBox, new KeyEventArgs(Key.Enter));
            Changed();
        }

        /// <summary>A game picked in the list, whose picture the dialog then
        /// gets (GameList_SelectionChanged, 521-556). A search that ended
        /// since the page drew the list can have put another game in its
        /// place, so a pick names its game, and one the list does not hold
        /// there does nothing.</summary>
        internal void PickGame(int index, string name)
        {
            var games = GameListItems;
            if (index >= 0 && index < games.Count && string.Equals(games[index], name, StringComparison.Ordinal))
                GameList.SelectedIndex = index;
            Changed();
        }

        /// <summary>The resets of Position and Show the Game's Logo
        /// (DialogSettingResets.cs 55-62).</summary>
        internal void ResetPosition()
        {
            _position = null;
            ResetPosition_Click(PositionRow, new RoutedEventArgs());
            Changed();
        }

        internal void ResetLogo()
        {
            ResetLogo_Click(LogoRow, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A click on a color's swatch, a ToggleButton (190-194),
        /// which toggles it (ToggleButton.cs, OnToggle 323-335), so its
        /// Checked opens the picker on the color and its Unchecked closes it
        /// (199-200). A row the dialog does not have takes no click.</summary>
        internal void SwatchClick(int index)
        {
            if (index >= 0 && index < _shades.Length) _shades[index].Swatch.Toggle();
            Changed();
        }

        /// <summary>A color's box as it is typed in, which takes the color
        /// once the text reads as one (OnHexChanged, 230-234).</summary>
        internal void HexText(int index, string text)
        {
            if (index >= 0 && index < _shades.Length && text != null) _shades[index].Hex.Text = text;
            Changed();
        }

        /// <summary>A color's box losing the focus, which writes the color it
        /// holds back into it in its own form (202, WriteHex 220-228).</summary>
        internal void HexLostFocus(int index)
        {
            if (index >= 0 && index < _shades.Length) _shades[index].Hex.RaiseLostFocus();
            Changed();
        }

        /// <summary>Save, and Enter, since it is IsDefault (21-23):
        /// SaveButton_Click (614-617) writes the theme and lists it, and
        /// closes the dialog once it is listed. A theme opened for editing is
        /// written to its own file (627). A new one goes where the save box
        /// answers (628-641), armed for this call alone to answer with the
        /// box's program folder and the name PadForge gives it
        /// (Transfers.ArmSaveHere).</summary>
        internal void Save()
        {
            TakePosition();
            using (Transfers.ArmSaveHere())
                SaveButton_Click(SaveButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The foot's Cancel, Escape, and the window's close button.
        /// Cancel is IsCancel (19-20), so WPF's Button runs the window's
        /// cancel command (Button.cs 255-274), which sets DialogResult false
        /// (Window.cs 3577-3583) and so closes the dialog, whose Closed puts
        /// the look back (129-137). A place the slider has not taken yet goes
        /// with the dialog. Taken after the close, it would put the theme on
        /// again (QueuePreview, 569-574).</summary>
        internal void Cancel()
        {
            _position = null;
            DialogResult = false;
            Changed();
        }

        /// <summary>ConfirmDialog.Notice (ConfirmDialog.xaml.cs 69-74) for the
        /// dialog's notices (342 and 648): the notice OpenNotice makes, which
        /// the settings hold and the page shows over the builder
        /// (Confirm.cs).</summary>
        void ShowNotice(ConfirmDialog dlg) => _settings?.ShowConfirmDialog(dlg, () => { });

        /// <summary>One color's row as the page draws it.</summary>
        public sealed record ShadeRow(
            string Label, string Tip, string SwatchName, object SwatchTip, bool Picking, string Chip,
            string HexText, string HexName, int HexMaxLength);
    }
}

namespace PadForge.Views.Controls
{
    public partial class ThemeGallery
    {
        /// <summary>The builder's ShowDialog (ThemeBuilderDialog.xaml.cs 83)
        /// for OpenBuilder (334-338). The dialog loads as ShowDialog shows
        /// it, so its Loaded lines run (138-144), and then the page shows it.
        /// When it closes, Show's answer, the theme Save listed or null
        /// (84), goes to the lines after it (saved). The dialog's own Closed
        /// lines run first, as in WPF, where the close ends the dialog's loop
        /// (Window.cs 4391-4395 and 4428) and raises Closed (4560) before
        /// ShowDialog returns, so the look is put back (136) before the saved
        /// theme is picked (337). The page shows one dialog, so a dialog the
        /// Settings page still has open is canceled first, as the Controller
        /// Database's dialogs are (DownloadFrom.cs).</summary>
        void ShowBuilder(ThemeBuilderDialog dialog, Action<ThemeDefinition> saved)
        {
            var vm = Settings;
            if (vm == null) return;
            vm.ThemeBuilderDialog?.Cancel();
            vm.SdlMappingDialog?.Cancel();
            vm.DownloadFromDialog?.Cancel();
            dialog.Closed += (_, _) =>
            {
                if (ReferenceEquals(vm.ThemeBuilderDialog, dialog)) vm.ThemeBuilderDialog = null;
                saved(dialog.Saved);
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.ThemeBuilderDialog = dialog;
        }

        /// <summary>A theme file's tile's Edit (ThemeGallery.xaml 93-97 at b09a9a31c):
        /// EditTile_Click (303-307) with the tile's Id as its Tag, which
        /// opens the builder on the file (Edit, 324-329). The XAML shows the
        /// button on a theme file's tile alone (136-149), so a call that names
        /// any other tile, or one the list no longer holds, does
        /// nothing.</summary>
        internal void EditTile(string id)
        {
            if (Tiles.ItemsSource is List<ThemeTile> tiles
                && tiles.FirstOrDefault(t => t.IsFile && string.Equals(t.Id, id, StringComparison.Ordinal)) is { } tile)
                EditTile_Click(new FrameworkElement { Tag = tile.Id }, new RoutedEventArgs());
        }
    }
}
