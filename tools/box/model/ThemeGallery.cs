// PadForge's theme gallery on the box (#591): the tiles under the Theme row
// of Settings' Appearance card (SettingsPage.xaml 393-412 at 7c6027999). PadForge's own
// lines build the tiles, pick the one the settings name, put a picked one on,
// say why the picked theme is not the one showing, take a theme file off the
// list, list one the page sent, write the picked theme as a file and open
// the builder (lines.json ThemeGallery.Tiles.cs, ThemeGallery.xaml.cs 1-457,
// and SettingsPage.Theme.cs, ThemeBuilder.cs). This file holds what
// ThemeGallery.xaml gives those lines, the gallery as the page reads it, the
// page's ways into the list and the tiles, the notice the lines show, and the
// pictures the tiles show. PageRoot.Settings.cs makes the gallery and gives
// the page its calls.
//
// The box decodes a theme's picture (shims/BoxPictures.cs), so
// ThemeTileFace.Of (29-67) gives the face of a theme with one its window
// into the thumbnail and a card that lets the picture show through at line
// 59's 0x99, as on Windows. The box sends the page no pixels: the face goes
// to the page with the picture's address and the window into it (38-53),
// and the page's browser decodes the file's bytes. The look in force reads
// the picture too, for Home's engine card, whose alpha SetEngineCard takes
// from the picture's pixels (ThemeManager.cs 363-389), and for the backdrop
// behind the page (ThemeBackdrop.cs). The backdrop's picture goes to the
// page by its address, which the look names (PageLook.cs).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using BoxModel;
using PadForge.Common.Themes;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.Controls.ThemeGallery _themeGallery;

        /// <summary>The gallery under the Theme row, which the page draws.
        /// PadForge's Settings page holds it (SettingsPage.xaml 413), and its
        /// DataContext is the page's, this view model.</summary>
        public Views.Controls.ThemeGallery ThemeGallery
        {
            get => _themeGallery;
            internal set => SetProperty(ref _themeGallery, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class SettingsPage
    {
        /// <summary>The gallery under the Theme row (SettingsPage.xaml 413),
        /// which the Theme row's buttons ask (SettingsPage.xaml.cs
        /// 295-301).</summary>
        internal Controls.ThemeGallery ThemeGalleryView;

        // The Theme row's Add Theme and Save a Copy (SettingsPage.xaml
        // 402-407), each a page call.
        internal void AddTheme() => AddTheme_Click(this, new RoutedEventArgs());
        internal void SaveThemeCopy() => SaveThemeCopy_Click(this, new RoutedEventArgs());
    }
}

namespace PadForge.Views.Controls
{
    public partial class ThemeGallery : INotifyPropertyChanged
    {
        // ThemeGallery.xaml's named parts, in its order (158-176 and 179-180).
        internal ListBox Tiles;
        internal TextBlock Note;

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The member the page reads, which PageRoot.Settings.cs
        /// gives the channel as the gallery's only one.</summary>
        internal static readonly string[] PageMembers = { nameof(Shown) };

        GalleryShown _shown;
        // What Shown was made from: the list of tiles, the picked index and
        // the note, null while it is collapsed.
        object _shownTiles;
        int _shownPicked;
        string _shownNote;

        /// <summary>ThemeGallery.xaml as WPF loads it, as far as these lines
        /// read and set it: the list of tiles, whose SelectionChanged is the
        /// gallery's (158-161), and the note under it, collapsed and with no
        /// text (179-180). The list's PreviewKeyDown (161) is a theme file's
        /// Delete and Enter, which the page sends (TileKey).</summary>
        public void InitializeComponent()
        {
            Tiles = new ListBox();
            Tiles.SelectionChanged += Tiles_SelectionChanged;
            Note = new TextBlock { Text = string.Empty, Visibility = Visibility.Collapsed };
        }

        /// <summary>Puts the gallery on the Settings page. Its DataContext is
        /// the page's, the Settings view model (SettingsPage.xaml 411 at 7c6027999 sets
        /// none of its own), and it loads as the page does: its Loaded line
        /// hooks it to the list, the look, the language and the settings and
        /// builds the tiles (99-108). The box's own watch on what it shows is
        /// hooked after those lines, so it runs after PadForge's handlers. A
        /// new language's tiles come through the dispatcher (144), and the
        /// watch queues behind them.</summary>
        internal void Show(SettingsViewModel vm)
        {
            DataContext = vm;
            RaiseLoaded();
            ThemeManager.ListChanged += (_, _) => Changed();
            ThemeManager.Applied += (_, _) => Changed();
            Strings.CultureChanged += () => Dispatcher.BeginInvoke(new Action(Changed));
            vm.PropertyChanged += (_, _) => Changed();
            Changed();
        }

        /// <summary>The gallery as the page draws it, one value for the
        /// tiles, the picked one and the note, so a new list of tiles never
        /// shows with the last list's pick (as the look goes whole,
        /// PageLook.cs).</summary>
        public GalleryShown Shown => _shown;

        /// <summary>Makes Shown again when what the gallery shows changed:
        /// the tiles (Rebuild, 220-233), the picked one (SelectPicked,
        /// 235-253) or the note (ShowNote, 263-274).</summary>
        void Changed()
        {
            object tiles = Tiles.ItemsSource;
            int picked = Tiles.SelectedIndex;
            string note = Note.Visibility == Visibility.Visible ? Note.Text ?? string.Empty : null;
            if (_shown != null && ReferenceEquals(tiles, _shownTiles) && picked == _shownPicked && note == _shownNote) return;
            _shownTiles = tiles;
            _shownPicked = picked;
            _shownNote = note;
            _shown = GalleryShown.Of(tiles as IEnumerable<ThemeTile>, picked, note);
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Shown)));
        }

        /// <summary>A tile the page picked, by a click or an arrow key, named
        /// by its StockIndex for PadForge's own looks and by its Id for a
        /// theme. The list selects it, as a click or an arrow selects a
        /// ListBoxItem, and the list's SelectionChanged puts it on
        /// (Tiles_SelectionChanged, 255-260). The tile already picked raises
        /// no SelectionChanged and changes nothing, as in WPF, which raises
        /// it only for a change (Selector.cs, SelectionChange.End 2281-2312).
        /// A tile the list no longer holds is no pick.</summary>
        internal void Pick(int stockIndex, string id)
        {
            if (Tiles.ItemsSource is List<ThemeTile> tiles)
            {
                var tile = stockIndex >= 0
                    ? tiles.FirstOrDefault(t => t.StockIndex == stockIndex)
                    : tiles.FirstOrDefault(t => t.StockIndex < 0 && string.Equals(t.Id, id, StringComparison.Ordinal));
                if (tile != null) Tiles.SelectedItem = tile;
            }
            Changed();
        }

        /// <summary>A theme file's tile's Remove (ThemeGallery.xaml 98-102 at b09a9a31c):
        /// RemoveTile_Click (309-313) with the tile's Id as its Tag. The XAML
        /// shows the button on a theme file's tile alone (136-149), and
        /// Remove takes the pick off before it looks for the file (319-320),
        /// so a call that names any other tile, or one the list no longer
        /// holds, does nothing. The page's press on the button picks the
        /// tile first, as WPF's does: ClickBorder leaves the press to the
        /// ListBoxItem it sits in (ClickBorder.cs 82-87), which picks on it
        /// (ListBoxItem.cs 241-274).</summary>
        internal void RemoveTile(string id)
        {
            if (Tiles.ItemsSource is List<ThemeTile> tiles
                && tiles.FirstOrDefault(t => t.IsFile && string.Equals(t.Id, id, StringComparison.Ordinal)) is { } tile)
                AskToRemove(tile, () => RemoveTile_Click(new FrameworkElement { Tag = tile.Id }, new RoutedEventArgs()));
        }

        /// <summary>Asks before a theme file leaves the list. On Windows the
        /// file stays in a folder of the user's and can be added again. Here
        /// it lies beside the settings, where nobody opens a folder, and a
        /// theme built on the page lies nowhere else, so the question comes
        /// first and the file goes with its tile. A tile whose file is gone
        /// has nothing to lose and goes at once.</summary>
        void AskToRemove(ThemeTile tile, Action remove)
        {
            string file = tile.Id.StartsWith(ThemeManager.FilePrefix, StringComparison.Ordinal)
                ? BoxModel.PageRoot.ListedPath(tile.Id[ThemeManager.FilePrefix.Length..]) : null;
            if (Settings == null || !File.Exists(file))
            {
                remove();
                return;
            }
            var s = Strings.Instance;
            Settings.ShowConfirmDialog(ConfirmDialog.Open(
                string.Format(CultureInfo.CurrentCulture, s.Profiles_DeleteConfirmTitle_Format, tile.Name), null, s.Common_Delete), () =>
            {
                remove();
                PageRoot.DropTheme(file);
            });
        }

        /// <summary>A key on a tile while the tile itself has the focus,
        /// named as Pick names it: Tiles_PreviewKeyDown (288-301), with the
        /// focused ListBoxItem as the key's OriginalSource, as the list's
        /// PreviewKeyDown hands it. Its lines act on a theme file's tile
        /// alone (290). Delete takes the file off the list, after the
        /// question (AskToRemove), and Enter opens the builder on it (Edit,
        /// 324-329). A tile the list no longer holds takes no key.</summary>
        internal void TileKey(int stockIndex, string id, Key key)
        {
            if (Tiles.ItemsSource is not List<ThemeTile> tiles) return;
            var tile = stockIndex >= 0
                ? tiles.FirstOrDefault(t => t.StockIndex == stockIndex)
                : tiles.FirstOrDefault(t => t.StockIndex < 0 && string.Equals(t.Id, id, StringComparison.Ordinal));
            if (tile == null) return;
            void Press() => Tiles_PreviewKeyDown(Tiles, new KeyEventArgs(key) { OriginalSource = new ListBoxItem { Content = tile } });
            if (key == Key.Delete && tile.IsFile) AskToRemove(tile, Press);
            else Press();
        }

        /// <summary>ConfirmDialog.Notice (ConfirmDialog.xaml.cs 69-74) for
        /// Add Theme's and Save a Copy's lines (349 and 393): the notice
        /// OpenNotice makes, which the settings hold and the page shows
        /// (Confirm.cs).</summary>
        void ShowNotice(ConfirmDialog dlg) => Settings?.ShowConfirmDialog(dlg, () => { });
    }

    /// <summary>The gallery as the page draws it: the tiles in the gallery's
    /// order, the index of the picked one or -1, and the note under them,
    /// null while it is collapsed.</summary>
    public sealed class GalleryShown
    {
        public IList<GalleryTile> Tiles { get; init; }
        public int Picked { get; init; }
        public string Note { get; init; }

        internal static GalleryShown Of(IEnumerable<ThemeTile> tiles, int picked, string note)
        {
            var offered = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            var shown = new GalleryShown
            {
                Tiles = (tiles ?? Enumerable.Empty<ThemeTile>()).Select(t => GalleryTile.Of(t, offered)).ToList(),
                Picked = picked,
                Note = note,
            };
            ThemePictures.Offer(offered);
            return shown;
        }
    }

    /// <summary>One tile as the page draws it, PadForge's ThemeTile (70-88)
    /// with its faces' colors as the page's.</summary>
    public sealed class GalleryTile
    {
        public string Id { get; init; }
        public int StockIndex { get; init; }
        public string Name { get; init; }
        public string Look { get; init; }
        public string FaultText { get; init; }
        public bool IsFile { get; init; }
        public string SpokenName { get; init; }
        public string Tip { get; init; }
        public GalleryFace Face { get; init; }
        public GalleryFace OtherFace { get; init; }

        /// <summary>The tile's theme is the one its face was made for, a
        /// theme with no fault (BuildTiles, 186). The System tile's other
        /// face is Dark's and has none (163).</summary>
        internal static GalleryTile Of(ThemeTile tile, Dictionary<string, byte[]> offered)
        {
            var theme = tile.StockIndex < 0 ? ThemeManager.Find(tile.Id) : null;
            if (theme != null && theme.Fault != ThemeFault.None) theme = null;
            return new GalleryTile
            {
                Id = tile.Id,
                StockIndex = tile.StockIndex,
                Name = tile.Name,
                Look = tile.Look,
                FaultText = tile.FaultText,
                IsFile = tile.IsFile,
                SpokenName = tile.SpokenName,
                Tip = tile.Tip,
                Face = GalleryFace.Of(tile.Face, theme, offered),
                OtherFace = GalleryFace.Of(tile.OtherFace, null, offered),
            };
        }
    }

    /// <summary>One face of a tile as the page draws it: ThemeTileFace's
    /// colors (16-27) as the page's, and the window into the picture.</summary>
    public sealed class GalleryFace
    {
        public string Ground { get; init; }
        public string Card { get; init; }
        public string Line { get; init; }
        public string Accent { get; init; }
        public string Secondary { get; init; }
        public string Attention { get; init; }
        public string TextLine { get; init; }
        public GalleryPicture Picture { get; init; }

        internal static GalleryFace Of(ThemeTileFace face, ThemeDefinition theme, Dictionary<string, byte[]> offered)
        {
            if (face == null) return null;
            string card = Css(face.Card);
            GalleryPicture picture = null;
            // The face of a theme with a picture the page's browser decodes.
            // Over a picture the card lets it show through (59): the face
            // has that card when the box decoded the picture, and is given
            // it here for a kind only the browser decodes, such as an icon.
            if (theme != null && ThemePictures.KeyOf(theme.PictureBytes) is string key)
            {
                offered[key] = theme.PictureBytes;
                picture = new GalleryPicture { Url = PageServer.ThemePicturePath + key, At = theme.TileAt, Share = ThemeDefinition.TileShare };
                if (face.Picture == null && face.Card is SolidColorBrush { Color: var c }) card = LookColor.Css(Color.FromArgb(0x99, c.R, c.G, c.B));
            }
            return new GalleryFace
            {
                Ground = Css(face.Ground),
                Card = card,
                Line = Css(face.Line),
                Accent = Css(face.Accent),
                Secondary = Css(face.Secondary),
                Attention = Css(face.Attention),
                TextLine = Css(face.TextLine),
                Picture = picture,
            };
        }

        static string Css(Brush brush) => brush is SolidColorBrush { Color: var c } ? LookColor.Css(c) : null;
    }

    /// <summary>The window into a theme's picture (ThemeTileFace.Of 45-50):
    /// a share of the picture's width from At, and all of its height, which
    /// fills the face's top 67.2 (ThemeGallery.xaml 23) and is cut, never
    /// stretched (UniformToFill, centered as a TileBrush centers by
    /// default).</summary>
    public sealed class GalleryPicture
    {
        public string Url { get; init; }
        public double At { get; init; }
        public double Share { get; init; }
    }
}

namespace BoxModel
{
    /// <summary>The pictures the gallery's tiles show, by a key made from
    /// their bytes, which the page server gives an admitted page
    /// (PageServer.ThemePicturePath), and the picture of the look in force,
    /// which the backdrop shows (PageLook.cs). The model thread offers the
    /// tiles' pictures each time the gallery is sent and the look's each
    /// time a look goes on, and the server's threads read them. A theme's
    /// picture is the entry its settings name, else its first PNG or JPEG
    /// (ThemeFile.cs 214-233), and WPF decodes it by its first bytes with
    /// any decoder Windows has (PresentationCore/System/Windows/Media/
    /// Imaging, BitmapDecoder.cs and the decoders beside it). The page's
    /// browser decodes a PNG, a JPEG, a GIF, a BMP, an icon and a WebP, told
    /// here by their first bytes, so those go to it. A TIFF or an HD Photo
    /// shows no picture on the page, and bytes no decoder takes show none
    /// anywhere.</summary>
    static class ThemePictures
    {
        static readonly ConditionalWeakTable<byte[], string> s_keys = new();
        static volatile IReadOnlyDictionary<string, byte[]> s_offered = new Dictionary<string, byte[]>();
        static volatile Offered s_look;

        /// <summary>The look's picture with its key, kept apart from the
        /// tiles', so a gallery sent later does not take it away and the
        /// page can show it before the gallery is ever sent.</summary>
        sealed class Offered
        {
            internal Offered(string key, byte[] bytes) { Key = key; Bytes = bytes; }
            internal readonly string Key;
            internal readonly byte[] Bytes;
        }

        internal static string KeyOf(byte[] bytes)
        {
            if (TypeOf(bytes) == null) return null;
            return s_keys.GetValue(bytes, b => Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant());
        }

        internal static void Offer(Dictionary<string, byte[]> pictures) => s_offered = pictures;

        /// <summary>Offers the look's picture, or none when the key is null.</summary>
        internal static void OfferLook(string key, byte[] bytes) => s_look = key == null ? null : new Offered(key, bytes);

        internal static bool TryGet(string key, out byte[] bytes, out string type)
        {
            type = null;
            if (!s_offered.TryGetValue(key, out bytes))
            {
                var look = s_look;
                if (look == null || !string.Equals(look.Key, key, StringComparison.Ordinal)) return false;
                bytes = look.Bytes;
            }
            type = TypeOf(bytes);
            return type != null;
        }

        /// <summary>What a browser is told of a picture, by its first bytes, or
        /// null for bytes no browser takes for one.</summary>
        internal static string TypeOf(byte[] b)
        {
            if (b == null) return null;
            if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47 && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A)
                return "image/png";
            if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
            if (b.Length >= 6 && b[0] == 0x47 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x38 && (b[4] == 0x37 || b[4] == 0x39) && b[5] == 0x61)
                return "image/gif";
            if (b.Length >= 2 && b[0] == 0x42 && b[1] == 0x4D) return "image/bmp";
            if (b.Length >= 4 && b[0] == 0 && b[1] == 0 && b[2] == 1 && b[3] == 0) return "image/x-icon";
            if (b.Length >= 12 && b[0] == 0x52 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x46
                && b[8] == 0x57 && b[9] == 0x45 && b[10] == 0x42 && b[11] == 0x50)
                return "image/webp";
            return null;
        }
    }
}
