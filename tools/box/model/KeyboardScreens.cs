// What a keyboard screen shows, on the box: the dialog the screen's row on
// the Devices page opens through MainWindow's keyboard screen lines
// (lines.json MainWindow.KeyboardScreens.cs), which runs by its own lines
// (lines.json KeyboardScreenDialog.Values.cs). The page shows the dialog.
// This file holds the Devices page's button, the dialog MainWindow has open,
// on Settings as MainWindow's dialogs are, what its controls hold as the
// page reads and sets them, the page's ways into its handlers, and the step
// that opens it.
//
// A Screen Overlay's Choose What It Shows opens the same dialog, whose zoom
// and slot are for an overlay alone. Its preview is the overlay's own view,
// which the box draws as the page reads it.
//
// Choose Picture and the profile's Choose Picture take the file the page
// posted. The settings and the profile keep a picture by its path, so the
// box keeps the file in its "kept" folder (WithKeptPicture,
// PageRoot.PictureSteps.cs), and the copies the dialog's answer does not
// name go as it closes.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.KeyboardScreenDialog _keyboardScreenDialog;

        /// <summary>The keyboard screen dialog MainWindow has open, which the
        /// page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (KeyboardScreenDialog.xaml.cs 132).</summary>
        public Views.KeyboardScreenDialog KeyboardScreenDialog
        {
            get => _keyboardScreenDialog;
            internal set => SetProperty(ref _keyboardScreenDialog, value);
        }
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>The ShowDialog in KeyboardScreenDialog.Show (132), and the
        /// lines of ConfigureScreen after Show (MainWindow.KeyboardScreens.cs
        /// 113-125), which run when the dialog closes with a choice. The
        /// dialog loads as ShowDialog shows it, and its Closed runs as in WPF,
        /// before ShowDialog returns (Window.cs 4391-4395 and 4560). WPF's
        /// ShowDialog turns off the program's other windows, so a second
        /// cannot open while one is up.</summary>
        void ShowKeyboardScreenDialog(Views.KeyboardScreenDialog dialog, Action<Views.KeyboardScreenDialog.Result> chosen)
        {
            var settings = _viewModel.Settings;
            if (settings.KeyboardScreenDialog != null) return;
            dialog.AsksOn = settings;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(settings.KeyboardScreenDialog, dialog)) settings.KeyboardScreenDialog = null;
                if (dialog.Chosen is { } choice) chosen(choice);
                dialog.DropCopies();
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            settings.KeyboardScreenDialog = dialog;
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>The Screen button's Click (DevicesPage.xaml 2813-2815),
        /// which runs KeyboardScreen_Click (DevicesPage.xaml.cs 1053-1054,
        /// lines.json DevicesPage.KeyboardScreens.cs).</summary>
        internal void KeyboardScreen() => KeyboardScreen_Click(this, new RoutedEventArgs());
    }

    public partial class KeyboardScreenDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which
        /// PageRoot.KeyboardScreens.cs gives the channel as the dialog's only
        /// members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "ModeBoxItems", "ModeBoxSelectedIndex", "HintTextText", "ProfilePicturePanelVisible",
            "RemoveProfilePictureButtonVisible", "LightbarSlotRowVisible", "LightbarSlotBoxItems",
            "LightbarSlotBoxSelectedIndex", "PreviewPng", "PreviewImageWidth", "PreviewImageHeight", "PreviewImageSharp",
            "PictureRowVisible", "ChooseProfilePictureText", "PanRowVisible", "PanXBoxText", "PanYBoxText",
            "ZoomRowVisible", "ZoomBoxText",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(KeyboardScreenDialog).GetProperty(n)).ToArray();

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
        /// changed. It runs after each of the page's calls and sets on the
        /// dialog. It raises each member whose value differs from what the
        /// page last heard, as WPF sets a binding's target only when the
        /// value differs (DependencyObject.cs 1512, 3375-3387). A list counts
        /// as changed when its items do. Before the dialog is published it
        /// raises every member.</summary>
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

        /// <summary>The modes, each its Value and its Name, in the enum's own
        /// order (115-118).</summary>
        public IEnumerable ModeBoxItems => ModeBox.ItemsSource;

        /// <summary>The picked mode's place. The page sets it when a mode is
        /// picked, which runs ModeBox_SelectionChanged (172-179).</summary>
        public int ModeBoxSelectedIndex
        {
            get => ModeBox.SelectedIndex;
            set
            {
                if (Shut) return;
                ModeBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>What the picked mode shows (Refresh, 183).</summary>
        public string HintTextText => HintText.Text;

        /// <summary>Whether the profile's picture part shows: for Profile
        /// Picture (198-199), and its Remove while the profile has a picture
        /// (200-201).</summary>
        public bool ProfilePicturePanelVisible => Shows(ProfilePicturePanel);
        public bool RemoveProfilePictureButtonVisible => Shows(RemoveProfilePictureButton);

        /// <summary>The profile's Choose Picture's words, the profile's name
        /// in them, which the button cuts short and its tooltip reads whole
        /// (79-81).</summary>
        public string ChooseProfilePictureText => ChooseProfilePictureButton.Content is TextBlock t ? t.Text : null;

        object _pngSource;
        string _png;

        /// <summary>The screen as it will look, as a PNG (BlissBoxDialogs.Png),
        /// the size the preview draws it at, and whether its pixels stay
        /// square-edged, as a monochrome screen's do. An overlay's preview is
        /// its view, drawn twice as large for a browser on a finer screen, and
        /// drawn again when the view shows something else.</summary>
        public string PreviewPng
        {
            get
            {
                object source = _overlay ? OverlayPreview.Shown : PreviewImage.Source;
                if (!ReferenceEquals(source, _pngSource))
                {
                    _pngSource = source;
                    _png = BlissBoxDialogs.Png(_overlay
                        ? BoxModel.OverlayDesktop.Render(OverlayPreview, (int)Math.Round(OverlayPreview.Width), (int)Math.Round(OverlayPreview.Height), 2)
                        : PreviewImage.Source);
                }
                return _png;
            }
        }

        public double PreviewImageWidth => _overlay ? OverlayPreview.Width : Drawn(PreviewImage.Width);
        public double PreviewImageHeight => _overlay ? OverlayPreview.Height : Drawn(PreviewImage.Height);
        public bool PreviewImageSharp =>
            PreviewImage.GetValue(RenderOptions.BitmapScalingModeProperty) is BitmapScalingMode.NearestNeighbor;

        /// <summary>A size the constructor set, or 0 for one it left unset,
        /// which WPF reads as no number.</summary>
        static double Drawn(double size) => double.IsNaN(size) ? 0 : size;

        /// <summary>Whether Choose Picture's row shows: for Chosen Picture
        /// (185).</summary>
        public bool PictureRowVisible => Shows(PictureRow);

        /// <summary>Whether the pan's row shows: for Chosen Picture with a
        /// picture (188 and 190), and what its two boxes hold
        /// (208-209).</summary>
        public bool PanRowVisible => Shows(PanRow);
        public string PanXBoxText => PanXBox.Text;
        public string PanYBoxText => PanYBox.Text;

        /// <summary>Whether the zoom's row shows, for an overlay with a chosen
        /// picture, and what its box holds.</summary>
        public bool ZoomRowVisible => Shows(ZoomRow);
        public string ZoomBoxText => ZoomBox.Text;

        /// <summary>Whether the overlay's slot row shows: for an overlay in
        /// the Lightbar mode (196).</summary>
        public bool LightbarSlotRowVisible => Shows(LightbarSlotRow);

        /// <summary>The slots, the lowest slot with a color first, each its
        /// Value and its Name (94-100).</summary>
        public IEnumerable LightbarSlotBoxItems => LightbarSlotBox.ItemsSource;

        /// <summary>The picked slot's place. The page sets it when a slot is
        /// picked, which runs LightbarSlotBox_SelectionChanged
        /// (275-280).</summary>
        public int LightbarSlotBoxSelectedIndex
        {
            get => LightbarSlotBox.SelectedIndex;
            set
            {
                if (Shut) return;
                LightbarSlotBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The settings whose confirm shows the dialog's notice
        /// (233), which ShowKeyboardScreenDialog sets.</summary>
        internal ViewModels.SettingsViewModel AsksOn;

        /// <summary>Choose Picture (KeyboardScreenDialog.xaml 79-81) and the
        /// profile's (87-88), whose file dialog answers with the file the
        /// page sent (PageRoot.KeyboardScreens.cs). A part out of sight takes
        /// no click.</summary>
        internal void PressChoosePicture()
        {
            if (Shut || !Shows(PictureRow)) return;
            ChoosePicture_Click(ChoosePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        internal void PressChooseProfilePicture()
        {
            if (Shut || !Shows(ProfilePicturePanel)) return;
            ChooseProfilePicture_Click(ChooseProfilePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>The chosen picture's reset (82), which shows with Choose
        /// Picture, and the pan's (131).</summary>
        internal void PressResetPicture()
        {
            if (Shut || !Shows(PictureRow)) return;
            ResetPicture_Click(null, new RoutedEventArgs());
            Changed();
        }

        internal void PressResetPan()
        {
            if (Shut || !Shows(PanRow)) return;
            ResetPan_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>What the person typed in the zoom's box and in the pan's,
        /// which Save reads too (ReadBoxes). Null for a box that keeps its
        /// text, and a box out of sight keeps it too.</summary>
        internal void TypeBoxes(string zoom, string x, string y)
        {
            if (Shut) return;
            if (zoom != null && Shows(ZoomRow)) ZoomBox.Text = zoom;
            if (!Shows(PanRow)) return;
            if (x != null) PanXBox.Text = x;
            if (y != null) PanYBox.Text = y;
        }

        /// <summary>A box of the pan loses the focus, which reads every box
        /// and draws again (PanBox_LostFocus).</summary>
        internal void PressPan(string zoom, string x, string y)
        {
            if (Shut || !Shows(PanRow)) return;
            TypeBoxes(zoom, x, y);
            PanBox_LostFocus(PanXBox, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The zoom's box loses the focus (ZoomBox_LostFocus), and
        /// the zoom's reset, back to all of the picture
        /// (ResetZoom_Click).</summary>
        internal void PressZoom(string zoom, string x, string y)
        {
            if (Shut || !Shows(ZoomRow)) return;
            TypeBoxes(zoom, x, y);
            ZoomBox_LostFocus(ZoomBox, new RoutedEventArgs());
            Changed();
        }

        internal void PressResetZoom()
        {
            if (Shut || !Shows(ZoomRow)) return;
            ResetZoom_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Whether the dialog holds a file as the chosen picture or
        /// as the profile's.</summary>
        internal bool HoldsPicture(string file) => Is(_picture, file);
        internal bool HoldsProfilePicture(string file) => Is(_profilePicture, file);

        static bool Is(string stored, string file)
            => !string.IsNullOrEmpty(stored) && string.Equals(Common.IconPackageManager.ResolvePath(stored), file, StringComparison.Ordinal);

        // The copies the box made of the files chosen while the dialog is up.
        readonly List<string> _copies = new();

        internal void KeepCopy(string copy)
        {
            if (copy != null && !_copies.Contains(copy)) _copies.Add(copy);
        }

        /// <summary>Deletes the copies the closed dialog's answer does not
        /// name: all of them on a cancel, and on Save each picture that
        /// another took the place of.</summary>
        internal void DropCopies()
        {
            foreach (string copy in _copies)
            {
                if (_saved && (HoldsPicture(copy) || HoldsProfilePicture(copy))) continue;
                try { System.IO.File.Delete(copy); }
                catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException) { }
            }
            _copies.Clear();
        }

        /// <summary>The mode's reset (KeyboardScreenDialog.xaml 74).</summary>
        internal void PressResetMode()
        {
            if (Shut) return;
            ResetMode_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Remove Profile Picture (89-91).</summary>
        internal void PressRemoveProfilePicture()
        {
            if (Shut || !Shows(RemoveProfilePictureButton)) return;
            RemoveProfilePicture_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The slot's reset (104).</summary>
        internal void PressResetLightbarSlot()
        {
            if (Shut) return;
            ResetLightbarSlot_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Save, and Enter, since Save is IsDefault (39-40).</summary>
        internal void PressSave()
        {
            if (Shut) return;
            SaveButton_Click(SaveButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel and has no
        /// handler (37-38): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583).</summary>
        internal void PressCancel()
        {
            if (!Shut) DialogResult = false;
        }
    }
}
