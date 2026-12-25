// PadForge's icon picker on the box (#471): the one picker for a menu cell's
// icon and a shift layer's icon. PadForge opens it in a popup under the
// button that asks for it (IconPickerHost.Open, IconPicker.xaml.cs 275-315),
// from a cell's Choose Icon (PadPage.xaml.cs 3233-3244) and from the Shift
// Layer window's icon button (ShiftActivatorDialog.xaml.cs 1103-1112), and
// the picker runs by its own lines (lines.json IconPicker.Values.cs). The
// page shows the picker its pad holds while the popup is open. This file
// holds that picker, what its controls hold as the page reads them, the
// page's ways into its handlers, and the step that gives an opened popup's
// picker to the pad.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using PadForge.ViewModels;
using PadForge.Views;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.IconPicker _iconPicker;

        /// <summary>The icon picker the pad's page has open, which the page
        /// shows, or null while none is open.</summary>
        public Views.IconPicker IconPicker
        {
            get => _iconPicker;
            internal set => SetProperty(ref _iconPicker, value);
        }

        /// <summary>The popup that holds <see cref="IconPicker"/>.</summary>
        internal Popup IconPickerPopup { get; set; }

        /// <summary>The pad's own page, which runs a cell's Choose Icon for
        /// the pad, as PadForge's page runs it for the pad it shows.</summary>
        internal Views.PadPage MenusPage => _deviceFactsPage;
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>A cell's Choose Icon (PadPage.xaml 17077), whose button
        /// has the cell as its DataContext and anchors the picker.</summary>
        internal void MenuCellChooseIcon(MenuCellItem cell) =>
            MenuCellChooseIcon_Click(new Wpf.Ui.Controls.Button { DataContext = cell }, new RoutedEventArgs());
    }

    public partial class IconPicker : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The pad that holds the picker while its popup is open,
        /// and that popup.</summary>
        internal PadViewModel HostPad;
        internal Popup HostPopup;

        /// <summary>The members the page reads, which PageRoot.Icons.cs
        /// gives the channel as the picker's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "EmojiTabButtonIsChecked", "ImagesTabButtonIsChecked", "EmojiPanelVisible", "EmojiCategoryBarItems",
            "ShownCategoryName", "EmojiGridItems", "ImagesPanelVisible", "NoPackagesTextVisible", "PackageGroupsItems",
            "PackageInView", "ClearButtonContent",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(IconPicker).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the picker is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the picker whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the picker's controls hold
        /// changed, after each of the page's calls on it, as the Shift Layer
        /// window does (ShiftDialog.cs): a member whose value differs from
        /// what the page last heard, a list when its items do. Nothing once
        /// the popup has closed: the pick, Clear or Escape that closed it
        /// took the picker off its pad (Popups), and the page with it.</summary>
        internal void Changed()
        {
            if (HostPopup is not { IsOpen: true }) return;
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

        /// <summary>The tab switch's two buttons and the panel each shows,
        /// which SetTab keeps in step (221-231).</summary>
        public bool EmojiTabButtonIsChecked => EmojiTabButton.IsChecked == true;
        public bool ImagesTabButtonIsChecked => ImagesTabButton.IsChecked == true;
        public bool EmojiPanelVisible => Shows(EmojiPanel);
        public bool ImagesPanelVisible => Shows(ImagesPanel);

        /// <summary>The Emoji tab's category buttons: each category, and
        /// whether the picker opened on it (79-81).</summary>
        public IList EmojiCategoryBarItems => EmojiCategoryBar.Items;

        // The category whose button a click checked last, or null before
        // any click.
        ShiftActivatorDialog.EmojiCategory _clickedCategory;

        // The category whose button is checked. The picker opens with the
        // category that holds the current icon checked (IsChecked bound once
        // to IsCurrent, IconPicker.xaml 104, and Prepare 79-82), and WPF
        // moves the check with each click on another, which the box keeps.
        ShiftActivatorDialog.EmojiCategory CheckedCategory =>
            _clickedCategory ?? EmojiCategoryBar.Items.OfType<CategoryChoice>().FirstOrDefault(c => c.IsCurrent)?.Category;

        /// <summary>The name of the category whose button is checked, whose
        /// emojis the grid shows (ShowCategory, 214-219).</summary>
        public string ShownCategoryName => CheckedCategory?.Name;

        /// <summary>The shown category's emojis, each with whether it is the
        /// current icon (ShowCategory, 214-219).</summary>
        public IList EmojiGridItems => EmojiGrid.Items;

        /// <summary>The line for no packages, which shows only while no
        /// package is registered (73-76).</summary>
        public bool NoPackagesTextVisible => Shows(NoPackagesText);

        /// <summary>The Images tab's packages, each with the entries whose
        /// pictures decoded (BuildGroups, 143-196). An entry's picture goes
        /// out as its address (Members.Pictures, Graph.cs).</summary>
        public IList PackageGroupsItems => PackageGroups.Items;

        /// <summary>The place in the list of the package the picker scrolls
        /// to, or -1: the one a browsed package with several entries opens it
        /// on (Prepare 86-87, ScrollToPackage 204-212). The lines bring the
        /// package's container into view, which InitializeComponent gives the
        /// list (PackageAt), and the page scrolls its own.</summary>
        public int PackageInView { get; private set; } = -1;

        FrameworkElement PackageAt(int index) => new()
        {
            AskedIntoView = () => { PackageInView = index; Changed(); },
        };

        /// <summary>The foot's clear button, whose word the caller gives
        /// (70).</summary>
        public object ClearButtonContent => ClearButton.Content;

        // The page's calls on the picker's handlers.

        static RoutedEventArgs Args() => new();

        /// <summary>The tab switch's buttons, whose Checked runs SetTab
        /// (233-235).</summary>
        internal void EmojiTab() { EmojiTab_Checked(EmojiTabButton, Args()); Changed(); }
        internal void ImagesTab() { ImagesTab_Checked(ImagesTabButton, Args()); Changed(); }

        /// <summary>A category's button, by its place in the bar, while the
        /// Emoji tab shows. Its Tag is the category (IconPicker.xaml 103),
        /// and its Checked shows that category's emojis (237-241). A press
        /// on the checked one runs nothing: a press only checks a radio
        /// button (RadioButton.cs 244-247), and WPF raises Checked when the
        /// check changes (ToggleButton.cs 153-167).</summary>
        internal void Category(int index)
        {
            if (!Shows(EmojiPanel) || index < 0 || index >= EmojiCategoryBar.Items.Count
                || EmojiCategoryBar.Items[index] is not CategoryChoice choice
                || ReferenceEquals(choice.Category, CheckedCategory))
                return;
            EmojiCategory_Checked(new RadioButton { Tag = choice.Category, IsChecked = true }, Args());
            _clickedCategory = choice.Category;
            Changed();
        }

        /// <summary>An emoji's button, while the Emoji tab shows it. Its Tag
        /// is the emoji (IconPicker.xaml 123), and its Click chooses it
        /// (243-247). An emoji the grid does not show has no button.</summary>
        internal void Emoji(string glyph)
        {
            if (!Shows(EmojiPanel) || string.IsNullOrEmpty(glyph)
                || !EmojiGrid.Items.OfType<EmojiChoice>().Any(c => string.Equals(c.Glyph, glyph, StringComparison.Ordinal)))
                return;
            Emoji_Click(new Button { Tag = glyph }, Args());
            Changed();
        }

        /// <summary>A package entry's button, while the Images tab shows it.
        /// Its Tag is the entry's reference (IconPicker.xaml 159), and its
        /// Click chooses it (249-253). A reference the tab does not show has
        /// no button, so no path the page names reaches the icon.</summary>
        internal void Image(string reference)
        {
            if (!Shows(ImagesPanel) || string.IsNullOrEmpty(reference)
                || !PackageGroups.Items.OfType<IconGroup>().SelectMany(g => g.Icons)
                    .Any(c => string.Equals(c.Reference, reference, StringComparison.Ordinal)))
                return;
            Image_Click(new Button { Tag = reference }, Args());
            Changed();
        }

        /// <summary>The foot's clear button (255).</summary>
        internal void Clear() { Clear_Click(ClearButton, Args()); Changed(); }

        /// <summary>The foot's Browse Files (257), which closes the picker
        /// and opens the file dialog (304-313), answered by the call that
        /// armed it (PageRoot.Icons.cs). The page sends it once the computer's
        /// own file picker has closed, with the file or without one.</summary>
        internal void Browse() { Browse_Click(this, Args()); Changed(); }

        /// <summary>Escape in the picker (259-264).</summary>
        internal void Escape()
        {
            Picker_PreviewKeyDown(this, new System.Windows.Input.KeyEventArgs(System.Windows.Input.Key.Escape));
            Changed();
        }

        /// <summary>A click outside the picker, which closes its popup, as
        /// WPF closes a popup that does not stay open (StaysOpen false,
        /// IconPicker.xaml.cs 286). The icon stays as it was.</summary>
        internal void Dismiss()
        {
            if (HostPopup != null) HostPopup.IsOpen = false;
        }
    }
}

namespace BoxModel
{
    /// <summary>The popups whose child the page shows. PadForge opens the
    /// icon picker in a popup (IconPicker.xaml.cs 279-288 and 313). A page's
    /// call that can open one names the pad it runs for (Arm), and a picker
    /// whose popup opens in that call goes to the pad, which the page reads.
    /// While one is open, the page's calls reach only it (PageRoot.Refuses),
    /// so the page opens no second one. An opening that finds another open
    /// on its pad closes that one first, as a press outside it would
    /// (StaysOpen false, 286). A popup that closes leaves its pad.</summary>
    public static class Popups
    {
        [ThreadStatic] static PadViewModel t_pad;

        sealed class Restore : IDisposable
        {
            readonly PadViewModel _was;
            public Restore(PadViewModel was) => _was = was;
            public void Dispose() => t_pad = _was;
        }

        /// <summary>Names the pad a popup opened in the call being applied
        /// goes to, until Dispose.</summary>
        internal static IDisposable Arm(PadViewModel pad)
        {
            var was = t_pad;
            t_pad = pad;
            return new Restore(was);
        }

        /// <summary>The Popup shim's IsOpen, on each change. A picker's popup
        /// that opens outside an armed call is not shown. None opens
        /// outside one: the calls in PageRoot.Icons.cs arm every way in.</summary>
        internal static void IsOpenChanged(Popup popup)
        {
            if (popup.Child is not IconPicker picker) return;
            if (popup.IsOpen)
            {
                var pad = t_pad;
                if (pad == null) return;
                if (pad.IconPickerPopup is { } open && !ReferenceEquals(open, popup)) open.IsOpen = false;
                picker.HostPad = pad;
                picker.HostPopup = popup;
                picker.Heard();
                pad.IconPickerPopup = popup;
                pad.IconPicker = picker;
            }
            else if (picker.HostPad is { } pad && ReferenceEquals(pad.IconPickerPopup, popup))
            {
                pad.IconPickerPopup = null;
                pad.IconPicker = null;
            }
        }
    }
}
