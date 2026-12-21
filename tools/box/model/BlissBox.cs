// A Bliss-Box port's tools on the Devices page (#469): Player Number,
// Dreamcast Screen, Back Up Controller Pak and Restore Controller Pak
// (DevicesPage.xaml 2790-2809), which run through MainWindow's Bliss-Box
// lines (lines.json MainWindow.BlissBox.cs), and the two dialogs the first
// two open, which run by their own lines (lines.json
// BlissBoxPlayerDialog.Values.cs, DreamcastScreenDialog.Values.cs and
// DialogSettingResets.BlissBox.cs). The page shows the dialogs. This file
// holds the dialog MainWindow has open, on Settings as MainWindow's dialogs
// are, the ShowDialog that waits for it as WPF's does, what its controls
// hold as the page reads them, the page's ways into its buttons, and
// MainWindow as the window its lines pass as a dialog's owner.
//
// MainWindow's lines wait in each dialog's ShowDialog and read the answer
// after it (MainWindow.BlissBox.cs 38 and 71), and say that the dialog runs
// a nested loop meanwhile (44-45 and 74-76). The box's ShowDialog for these
// dialogs runs the dispatcher in a frame of its own until the dialog
// closes, as WPF's ShowDialog pushes a frame (Window.cs 5568-5581, dotnet/wpf
// at 3cff265) that the close ends (4428-4429), and as RemoteLinkPair.cs
// waits for its own dialog. The page's calls reach the box as work posted
// to the dispatcher (CoreHost.cs, Receive), so they run in the frame.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using SkiaSharp;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.BlissBoxPlayerDialog _blissBoxPlayerDialog;
        Views.DreamcastScreenDialog _dreamcastScreenDialog;

        /// <summary>The Player Number dialog MainWindow has open, which the
        /// page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (BlissBoxPlayerDialog.xaml.cs 31).</summary>
        public Views.BlissBoxPlayerDialog BlissBoxPlayerDialog
        {
            get => _blissBoxPlayerDialog;
            internal set => SetProperty(ref _blissBoxPlayerDialog, value);
        }

        /// <summary>The Dreamcast Screen dialog MainWindow has open, which
        /// the page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (DreamcastScreenDialog.xaml.cs 63).</summary>
        public Views.DreamcastScreenDialog DreamcastScreenDialog
        {
            get => _dreamcastScreenDialog;
            internal set => SetProperty(ref _dreamcastScreenDialog, value);
        }
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>MainWindow itself, where its lines pass this as the
        /// window that owns a dialog (MainWindow.BlissBox.cs 38, 71, 99 and
        /// 129): the box's one MainWindow, Application.Current.MainWindow
        /// (BoundaryScreens.cs), as MainWindowProfiles passes it.</summary>
        public static implicit operator Window(MainWindowServices _) => Application.Current.MainWindow;

        /// <summary>The Bliss-Box action that started last, which the page's
        /// calls wait on: a Controller Pak's backup to hand the page the file
        /// once it is written (115), and its restore to drop the page's file
        /// once it is read (131).</summary>
        internal static Task BlissBoxRunning { get; private set; } = Task.CompletedTask;

        /// <summary>MainWindow.xaml.cs 996, among the constructor's lines
        /// that wire the Devices page (984-997), which the box's constructor
        /// lines carry but for this one (lines.json MainWindow.Services.cs).
        /// The box's core runs it after them (BoxCore.cs, Create), and keeps
        /// the action's task (BlissBoxRunning).</summary>
        internal void WireBlissBox() =>
            _viewModel.Devices.BlissBoxActionRequested += async (s, action) => await (BlissBoxRunning = OnBlissBoxActionAsync(action));
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>The four tools' Clicks (DevicesPage.xaml 2790-2809),
        /// which run BlissBoxPlayer_Click, DreamcastScreen_Click,
        /// PakBackup_Click and PakRestore_Click (DevicesPage.xaml.cs
        /// 1034-1044, lines.json DevicesPage.BlissBox.cs).</summary>
        internal void PressBlissBoxPlayer() => BlissBoxPlayer_Click(this, new RoutedEventArgs());
        internal void PressDreamcastScreen() => DreamcastScreen_Click(this, new RoutedEventArgs());
        internal void PressPakBackup() => PakBackup_Click(this, new RoutedEventArgs());
        internal void PressPakRestore() => PakRestore_Click(this, new RoutedEventArgs());
    }

    /// <summary>What the two dialogs share on the box: the ShowDialog that
    /// waits, and the preview's picture as the page shows it.</summary>
    internal static class BlissBoxDialogs
    {
        /// <summary>WPF's ShowDialog (Window.cs 268-471) for one of the two
        /// dialogs. The window shows, so its Loaded line runs, the page shows
        /// it from the settings, and the dispatcher runs in a frame of its
        /// own until the window closes. ShowDialog then answers the result
        /// the window closed with, and false for none (4437-4440 and 470). A
        /// frame that ends with the window up ended for the box's stop
        /// (CoreHost.cs, Stop), and the window then closes with no answer.
        /// With no settings to show it on, or with the dialog already up, it
        /// answers at once, as for a dialog closed with no answer: WPF's
        /// ShowDialog turns off the program's other windows, so a second
        /// cannot open while one is up.</summary>
        internal static bool? Wait(Window dialog, ViewModels.SettingsViewModel settings, Func<bool> up, Action<bool> publish,
            Action heard, Action shut)
        {
            if (settings == null || up()) return dialog.DialogResult ?? false;
            var frame = new System.Windows.Threading.DispatcherFrame();
            dialog.Closed += (_, _) =>
            {
                shut();
                frame.Continue = false;
                publish(false);
            };
            dialog.ShowAsDialog();
            heard();
            publish(true);
            System.Windows.Threading.Dispatcher.PushFrame(frame);
            if (dialog.ShowsAsDialog) dialog.Close();
            return dialog.DialogResult ?? false;
        }

        /// <summary>A picture's pixels as the page shows a picture: a PNG
        /// in a data URL, as the Web Controller's QR codes go to the page
        /// (WebControllerQr.cs). Null while there is none, or for a picture
        /// that is not straight Bgra32, the form ToBitmap gives
        /// (DreamcastScreenService.cs 634-647).</summary>
        internal static string Png(ImageSource source)
        {
            if (source is not BitmapSource bitmap || !BoxModel.BoxPictures.Ready) return null;
            byte[] pixels = bitmap.PixelsNow;
            int width = bitmap.PixelWidth, height = bitmap.PixelHeight, stride = bitmap.Stride;
            if (pixels == null || width <= 0 || height <= 0 || !bitmap.Format.Equals(PixelFormats.Bgra32)
                || stride < width * 4 || (long)stride * (height - 1) + width * 4 > pixels.Length)
                return null;
            using var image = SKImage.FromPixelCopy(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Unpremul), pixels, stride);
            using var png = image?.Encode(SKEncodedImageFormat.Png, 100);
            return png == null ? null : "data:image/png;base64," + Convert.ToBase64String(png.ToArray());
        }

        internal static bool Visible(UIElement e) => e.Visibility == Visibility.Visible;

        internal static List<object> Names(ComboBox box) => box.Items.Cast<ComboBoxItem>().Select(i => i.Content).ToList();
    }

    public partial class BlissBoxPlayerDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The settings the dialog shows on, set by the page root
        /// while the box serves pages (PageRoot.BlissBox.cs). While it is
        /// null, ShowDialog answers at once, as for a dialog closed with no
        /// answer.</summary>
        internal static ViewModels.SettingsViewModel ShowsOn;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The ShowDialog in Show (BlissBoxPlayerDialog.xaml.cs 31),
        /// which waits for the dialog to close (BlissBoxDialogs.Wait).</summary>
        public new bool? ShowDialog()
        {
            var settings = ShowsOn;
            return BlissBoxDialogs.Wait(this, settings, () => settings?.BlissBoxPlayerDialog != null,
                up =>
                {
                    if (up) settings.BlissBoxPlayerDialog = this;
                    else if (ReferenceEquals(settings.BlissBoxPlayerDialog, this)) settings.BlissBoxPlayerDialog = null;
                },
                () => _page.Heard(this), () => Shut = true);
        }

        /// <summary>The members the page reads, which PageRoot.BlissBox.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "DetailTextText", "DetailTextVisible", "PlayerBoxItems", "PlayerBoxSelectedIndex",
        };

        readonly PageHeard _page = new(typeof(BlissBoxPlayerDialog), PageMembers);

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed since it last heard them (PageHeard).</summary>
        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>The dialog's line under its title
        /// (BlissBoxPlayerDialog.xaml 10), in the box's words where they
        /// differ (PlatformWords.cs).</summary>
        public string Subtitle => PadForge.Resources.Strings.Strings.Instance.BlissBoxPlayer_Message;

        /// <summary>The adapter and port the number is for, collapsed when
        /// the caller names none (19-20).</summary>
        public string DetailTextText => DetailText.Text;
        public bool DetailTextVisible => BlissBoxDialogs.Visible(DetailText);

        /// <summary>The numbers 1 to 4 (BlissBoxPlayerDialog.xaml
        /// 37-40).</summary>
        public IEnumerable PlayerBoxItems => BlissBoxDialogs.Names(PlayerBox);

        /// <summary>The picked number's place, the port's own at first (21).
        /// The page sets it when a number is picked.</summary>
        public int PlayerBoxSelectedIndex
        {
            get => PlayerBox.SelectedIndex;
            set
            {
                if (Shut || value < 0 || value >= PlayerBox.Items.Count) return;
                PlayerBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>Set Player (BlissBoxPlayerDialog.xaml 21-23), whose
        /// Click sets the dialog's result (ActionButton_Click, 35-40) and so
        /// closes it.</summary>
        internal void PressAction()
        {
            if (Shut) return;
            ActionButton_Click(ActionButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>Cancel, and Escape and Enter, since Cancel is IsCancel
        /// and IsDefault (18-20): WPF runs the window's cancel after the
        /// click, which sets DialogResult false on a dialog and closes it
        /// (Button.cs 247-276, Window.cs 3577-3583).</summary>
        internal void PressCancel()
        {
            if (Shut) return;
            DialogResult = false;
        }

        /// <summary>The number's reset (42), back to the port's own
        /// (DialogSettingResets.cs 115-120).</summary>
        internal void PressResetPlayer()
        {
            if (Shut) return;
            ResetPlayer_Click(null, new RoutedEventArgs());
            Changed();
        }
    }

    public partial class DreamcastScreenDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The settings the dialog shows on, and the notice its
        /// picture's failure shows (NoticeOnPage), set by the page root
        /// while the box serves pages (PageRoot.BlissBox.cs). While it is
        /// null, ShowDialog answers at once, as for a dialog closed with no
        /// answer.</summary>
        internal static ViewModels.SettingsViewModel ShowsOn;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The ShowDialog in Show (DreamcastScreenDialog.xaml.cs
        /// 63), which waits for the dialog to close
        /// (BlissBoxDialogs.Wait).</summary>
        public new bool? ShowDialog()
        {
            var settings = ShowsOn;
            return BlissBoxDialogs.Wait(this, settings, () => settings?.DreamcastScreenDialog != null,
                up =>
                {
                    if (up) settings.DreamcastScreenDialog = this;
                    else if (ReferenceEquals(settings.DreamcastScreenDialog, this)) settings.DreamcastScreenDialog = null;
                },
                () => _page.Heard(this), () => Shut = true);
        }

        /// <summary>The members the page reads, which PageRoot.BlissBox.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "ModeBoxItems", "ModeBoxSelectedIndex", "HintTextText", "PictureRowVisible",
            "ProfilePicturePanelVisible", "ChooseProfilePictureText", "RemoveProfilePictureButtonVisible", "PreviewPng",
        };

        readonly PageHeard _page = new(typeof(DreamcastScreenDialog), PageMembers);

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed since it last heard them (PageHeard).</summary>
        internal void Changed() => _page.Changed(this, PropertyChanged);

        /// <summary>What the VMU can show, each by its name, in the enum's
        /// order (48-49).</summary>
        public IEnumerable ModeBoxItems => BlissBoxDialogs.Names(ModeBox);

        /// <summary>The picked mode's place. The page sets it when a mode is
        /// picked, which runs ModeBox_SelectionChanged (97-104).</summary>
        public int ModeBoxSelectedIndex
        {
            get => ModeBox.SelectedIndex;
            set
            {
                if (Shut || value < 0 || value >= ModeBox.Items.Count) return;
                ModeBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>What the picked mode shows (Refresh, 108).</summary>
        public string HintTextText => HintText.Text;

        /// <summary>Whether Choose Picture's row shows: for Chosen Picture
        /// (109).</summary>
        public bool PictureRowVisible => BlissBoxDialogs.Visible(PictureRow);

        /// <summary>Whether the profile's picture part shows: for Profile
        /// Picture (110-111), and its Remove while the profile has a picture
        /// (112-113).</summary>
        public bool ProfilePicturePanelVisible => BlissBoxDialogs.Visible(ProfilePicturePanel);
        public bool RemoveProfilePictureButtonVisible => BlissBoxDialogs.Visible(RemoveProfilePictureButton);

        /// <summary>The profile's Choose Picture's words, the profile's name
        /// in them, which the button cuts short and its tooltip reads whole
        /// (43-46).</summary>
        public string ChooseProfilePictureText => ChooseProfilePictureButton.Content is TextBlock t ? t.Text : null;

        ImageSource _pngSource;
        string _png;

        /// <summary>The VMU as the picked mode puts it on the screen (126),
        /// as a PNG (BlissBoxDialogs.Png).</summary>
        public string PreviewPng
        {
            get
            {
                var source = PreviewImage.Source;
                if (!ReferenceEquals(source, _pngSource))
                {
                    _pngSource = source;
                    _png = BlissBoxDialogs.Png(source);
                }
                return _png;
            }
        }

        /// <summary>Save (DreamcastScreenDialog.xaml 20-21), and Enter, since
        /// Save is IsDefault, whose Click keeps the choices and closes the
        /// dialog (SaveButton_Click, 165-169).</summary>
        internal void PressSave()
        {
            if (Shut) return;
            SaveButton_Click(SaveButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel and has no
        /// handler (18-19): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583).</summary>
        internal void PressCancel()
        {
            if (Shut) return;
            DialogResult = false;
        }

        /// <summary>The mode's reset (56), back to the adapter's own picture
        /// (DialogSettingResets.cs 66-68).</summary>
        internal void PressResetMode()
        {
            if (Shut) return;
            ResetMode_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The chosen picture's reset (64), which shows with Choose
        /// Picture (DialogSettingResets.cs 70-77). A part out of sight takes
        /// no click.</summary>
        internal void PressResetPicture()
        {
            if (Shut || !BlissBoxDialogs.Visible(PictureRow)) return;
            ResetPicture_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Choose Picture (61-63), whose file dialog answers with
        /// the file the page sent (PageRoot.BlissBox.cs).</summary>
        internal void PressChoosePicture()
        {
            if (Shut || !BlissBoxDialogs.Visible(PictureRow)) return;
            ChoosePicture_Click(ChoosePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>The profile's Choose Picture (69-70), as Choose
        /// Picture's file dialog answers.</summary>
        internal void PressChooseProfilePicture()
        {
            if (Shut || !BlissBoxDialogs.Visible(ProfilePicturePanel)) return;
            ChooseProfilePicture_Click(ChooseProfilePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>Remove Profile Picture (71-73).</summary>
        internal void PressRemoveProfilePicture()
        {
            if (Shut || !BlissBoxDialogs.Visible(ProfilePicturePanel) || !BlissBoxDialogs.Visible(RemoveProfilePictureButton)) return;
            RemoveProfilePicture_Click(RemoveProfilePictureButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>ConfirmDialog.Notice (ConfirmDialog.xaml.cs 67-74), which
        /// shows the notice over the dialog and waits until it closes, for
        /// a picture the dialog cannot read (139). The page shows the notice
        /// as the settings' confirm, and the box waits as ConfirmOnPage.Ask
        /// waits (Confirm.cs).</summary>
        static void NoticeOnPage(string title, string message)
        {
            var settings = ShowsOn;
            if (settings == null) return;
            var dlg = ConfirmDialog.OpenNotice(title, message);
            var frame = new System.Windows.Threading.DispatcherFrame();
            dlg.Closed += (_, _) => frame.Continue = false;
            settings.ShowConfirmDialog(dlg, () => { });
            System.Windows.Threading.Dispatcher.PushFrame(frame);
            if (dlg.ShowsAsDialog) dlg.Cancel();
        }
    }
}
