// A Screen Overlay's Choose on the box: what the overlay shows, which its
// card's Choose opens through MainWindow's keyboard screen lines (lines.json
// MainWindow.KeyboardScreens.cs) and which runs by its own lines (lines.json
// KeyboardScreenDialog.Values.cs). The page shows the dialog. This file
// holds the dialog MainWindow has open, on Settings as MainWindow's dialogs
// are, what its controls hold as the page reads and sets them, the page's
// ways into its handlers, and the step that opens it.
//
// The dialog's picture parts wait for the box to decode pictures: the
// preview, Choose Picture, the profile's Choose Picture, the zoom and the
// pan, which shows only with a picture (KeyboardScreenDialog.xaml.cs
// 181-223).
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;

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
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(settings.KeyboardScreenDialog, dialog)) settings.KeyboardScreenDialog = null;
                if (dialog.Chosen is { } choice) chosen(choice);
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            settings.KeyboardScreenDialog = dialog;
        }
    }
}

namespace PadForge.Views
{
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
            "LightbarSlotBoxSelectedIndex",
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
