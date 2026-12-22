// A Flydigi Apex pad's Controller Screen on the box (#586): the dialog the
// Devices page's Controller Screen opens through MainWindow's Flydigi
// screen lines (lines.json MainWindow.FlydigiScreen.cs), which runs by its
// own lines (lines.json FlydigiScreenDialog.Values.cs). The page shows the
// dialog. This file holds the dialog MainWindow has open, on Settings as
// MainWindow's dialogs are, what its controls hold as the page reads and
// sets them, the page's ways into its handlers, the step that opens it, and
// the question its close asks while a send runs.
//
// The send runs on a thread of its own (FlydigiScreenSender.SendAsync), and
// its steps and its end come back to the dispatcher through the
// synchronization context the click ran in (Progress at 306, the await at
// 313). The box runs the click in a context that tells the page what
// changed after each of them, as WPF's bindings show each new value.
//
// Choose Picture and the profile's Choose Picture take the file the page
// posted, which the box keeps beside its program while the dialog or the
// profile holds its path (WithKeptPicture, PageRoot.PictureSteps.cs).
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        Views.FlydigiScreenDialog _flydigiScreenDialog;

        /// <summary>The Flydigi screen dialog MainWindow has open, which the
        /// page shows, or null while none is open. PadForge shows it with
        /// ShowDialog (FlydigiScreenDialog.xaml.cs 105).</summary>
        public Views.FlydigiScreenDialog FlydigiScreenDialog
        {
            get => _flydigiScreenDialog;
            internal set => SetProperty(ref _flydigiScreenDialog, value);
        }
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        static readonly Func<IReadOnlyList<string>> s_screenPorts = Common.Input.Flydigi.FlydigiScreenSender.BootloaderPorts;

        /// <summary>The screen ports PadForge lists, and with none its own
        /// failure for a port that did not appear. SendSerial asks for them
        /// before it writes command 31 (FlydigiScreenSender.cs 212-224), so
        /// an Apex 5 or 6 Pro on its cable is refused with its chip left as
        /// it was. A pad whose port is there already, from a send that
        /// stopped partway, still takes a picture. This goes once a send has
        /// run whole through a USB port on the box.</summary>
        static IReadOnlyList<string> ScreenPortOrRefuse()
        {
            var ports = s_screenPorts();
            if (ports.Count > 0) return ports;
            throw new Common.Input.Flydigi.FlydigiScreenException(Common.Input.Flydigi.FlydigiScreenFailure.NoPort);
        }

        /// <summary>The ShowDialog in FlydigiScreenDialog.Show (105), and the
        /// lines of ConfigureFlydigiScreen after Show
        /// (MainWindow.FlydigiScreen.cs 52-58), which run with what the dialog
        /// leaves when it closes (106). The dialog loads as ShowDialog shows
        /// it, and its Closed runs as in WPF, before ShowDialog returns
        /// (Window.cs 4391-4395 and 4560). WPF's ShowDialog turns off the
        /// program's other windows, so a second cannot open while one is up,
        /// and the box makes none then: the dialog's constructor hangs a
        /// handler on the pad service that only its Closed takes off
        /// (FlydigiScreenDialog.xaml.cs 87-89). The page hears each change
        /// the pad service's coming and going makes to Send (87), after the
        /// dialog's own post.</summary>
        void ShowFlydigiScreenDialog(Func<Views.FlydigiScreenDialog> open, Action<Views.FlydigiScreenDialog.Result> answered)
        {
            var settings = _viewModel.Settings;
            if (settings.FlydigiScreenDialog != null) return;
            Common.Input.Flydigi.FlydigiScreenSender.BootloaderPorts = ScreenPortOrRefuse;
            var dialog = open();
            Action heard = () => Dispatcher.BeginInvoke(new Action(dialog.Changed));
            Common.Input.Flydigi.FlydigiApexService.Changed += heard;
            dialog.AsksOn = settings;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                dialog.KeepCopy(null);
                Common.Input.Flydigi.FlydigiApexService.Changed -= heard;
                if (ReferenceEquals(settings.FlydigiScreenDialog, dialog)) settings.FlydigiScreenDialog = null;
                answered(dialog.Answer);
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            settings.FlydigiScreenDialog = dialog;
        }

        /// <summary>The first line of CheckOptedInDrivers, which MainWindow
        /// runs at its start once the engine has been started or left off
        /// (MainWindow.xaml.cs 2721 and 3287): an Apex 4 that a cut-off send
        /// left without a driver gets it back. The method's other lines look
        /// after WinUSB opt-ins, which the box has none of.</summary>
        internal void GiveBackApex4() => GiveBackFlydigiScreenBindings();
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>Controller Screen's Click (DevicesPage.xaml 2813-2816),
        /// which runs FlydigiScreen_Click (DevicesPage.xaml.cs 1054-1055,
        /// lines.json DevicesPage.FlydigiScreen.cs).</summary>
        internal void FlydigiScreen() => FlydigiScreen_Click(this, new RoutedEventArgs());
    }

    public partial class FlydigiScreenDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which
        /// PageRoot.FlydigiScreen.cs gives the channel as the dialog's only
        /// members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "SourceBoxItems", "SourceBoxSelectedIndex", "SourceBoxIsEnabled", "HintTextText", "FitRowVisible",
            "FitBoxItems", "FitBoxSelectedIndex", "FitBoxIsEnabled", "ProfilePicturePanelVisible",
            "RemoveProfilePictureButtonVisible", "RemoveProfilePictureButtonIsEnabled", "SizeTextText", "NoteTextText",
            "SendProgressVisible", "SendProgressValue", "StatusTextText", "SendButtonIsEnabled", "CloseButtonContent",
            "PreviewPngs", "PreviewIntervalMs", "ChoosePictureButtonVisible", "ChoosePictureButtonIsEnabled",
            "ChooseProfilePictureText", "ChooseProfilePictureButtonIsEnabled",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(FlydigiScreenDialog).GetProperty(n)).ToArray();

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
        /// dialog, and after each of the send's steps and its end. It raises
        /// each member whose value differs from what the page last heard, as
        /// WPF sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387). A list counts as changed
        /// when its items do. Before the dialog is published it raises every
        /// member.</summary>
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

        static List<object> Names(ComboBox box) => box.Items.Cast<ComboBoxItem>().Select(i => i.Content).ToList();

        /// <summary>What the screen shows, each by its name, in the enum's
        /// order (79-80).</summary>
        public IEnumerable SourceBoxItems => Names(SourceBox);

        /// <summary>The picked source's place. The page sets it when a source
        /// is picked, which runs SourceBox_SelectionChanged (146-153). The
        /// list is off while a send runs (241), and a list that is off takes
        /// no pick.</summary>
        public int SourceBoxSelectedIndex
        {
            get => SourceBox.SelectedIndex;
            set
            {
                if (Shut || !SourceBox.IsEnabled) return;
                SourceBox.SelectedIndex = value;
                Changed();
            }
        }

        public bool SourceBoxIsEnabled => SourceBox.IsEnabled;

        /// <summary>What the picked source shows (Rebuild, 169).</summary>
        public string HintTextText => HintText.Text;

        /// <summary>Whether the fit's row shows: for a picture (176-177).</summary>
        public bool FitRowVisible => Shows(FitRow);

        /// <summary>The fits, each by its name, in the enum's order
        /// (81-82).</summary>
        public IEnumerable FitBoxItems => Names(FitBox);

        /// <summary>The picked fit's place. The page sets it when a fit is
        /// picked, which runs FitBox_SelectionChanged (155-162). The list is
        /// off while a send runs (241), and a list that is off or out of
        /// sight takes no pick.</summary>
        public int FitBoxSelectedIndex
        {
            get => FitBox.SelectedIndex;
            set
            {
                if (Shut || !FitBox.IsEnabled || !Shows(FitRow)) return;
                FitBox.SelectedIndex = value;
                Changed();
            }
        }

        public bool FitBoxIsEnabled => FitBox.IsEnabled;

        /// <summary>Whether the profile's picture part shows: for Profile
        /// Picture (173), and its Remove while the profile has a picture
        /// (174-175), which is off while a send runs (242).</summary>
        public bool ProfilePicturePanelVisible => Shows(ProfilePicturePanel);
        public bool RemoveProfilePictureButtonVisible => Shows(RemoveProfilePictureButton);
        public bool RemoveProfilePictureButtonIsEnabled => RemoveProfilePictureButton.IsEnabled;

        /// <summary>Choose Picture, which shows for Chosen Picture (172) and
        /// is off while a send runs (241).</summary>
        public bool ChoosePictureButtonVisible => Shows(ChoosePictureButton);
        public bool ChoosePictureButtonIsEnabled => ChoosePictureButton.IsEnabled;

        /// <summary>The profile's Choose Picture's words, the profile's name
        /// in them, which the button cuts short and its tooltip reads whole
        /// (68-70), and whether it is on (242).</summary>
        public string ChooseProfilePictureText => ChooseProfilePictureButton.Content is TextBlock t ? t.Text : null;
        public bool ChooseProfilePictureButtonIsEnabled => ChooseProfilePictureButton.IsEnabled;

        System.Windows.Media.Imaging.BitmapSource _pngsFirst;
        List<object> _pngs = new();

        /// <summary>The frames the preview shows, decoded back from what goes
        /// to the pad (196), each as a PNG (BlissBoxDialogs.Png), none when
        /// there is no picture (205). The page gets them once and turns them
        /// itself, where PadForge's timer sets the picture's source frame by
        /// frame (74 and 229-234).</summary>
        public IEnumerable PreviewPngs
        {
            get
            {
                var first = _previewFrames.Count > 0 ? _previewFrames[0] : null;
                if (!ReferenceEquals(first, _pngsFirst))
                {
                    _pngsFirst = first;
                    _pngs = _previewFrames.Select(f => (object)BlissBoxDialogs.Png(f)).ToList();
                }
                return _pngs;
            }
        }

        /// <summary>How long each frame shows, ms: the preview timer's
        /// interval (200), or 0 for one frame, for which PadForge starts no
        /// timer (198).</summary>
        public int PreviewIntervalMs => _previewFrames.Count > 1 ? (int)_previewTimer.Interval.TotalMilliseconds : 0;

        /// <summary>The frames and the send's time (210-223), and the note
        /// for the pad's model (224).</summary>
        public string SizeTextText => SizeText.Text;
        public string NoteTextText => NoteText.Text;

        /// <summary>The send's bar, which shows from Send on (302), and how
        /// far the send is, 0 to 1 (303, 315 and 343).</summary>
        public bool SendProgressVisible => Shows(SendProgress);
        public double SendProgressValue => SendProgress.Value;

        /// <summary>The send's step or its end (304, 316, 320-329 and
        /// 344-355).</summary>
        public string StatusTextText => StatusText.Text;

        /// <summary>Send, which is on while nothing is being sent, there is a
        /// picture and the pad has a session (240 and 248-249).</summary>
        public bool SendButtonIsEnabled => SendButton.IsEnabled;

        /// <summary>The dialog's own button: Close, or Cancel while a send
        /// runs (243).</summary>
        public object CloseButtonContent => CloseButton.Content;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The settings whose confirm the dialog's questions show
        /// on (AskOnPage), which ShowFlydigiScreenDialog sets.</summary>
        internal ViewModels.SettingsViewModel AsksOn;

        /// <summary>Choose Picture (FlydigiScreenDialog.xaml 64-66) and the
        /// profile's (71-72), whose file dialog answers with the file the
        /// page sent (PageRoot.FlydigiScreen.cs).</summary>
        internal void PressChoosePicture()
        {
            if (Shut || !Shows(ChoosePictureButton) || !ChoosePictureButton.IsEnabled) return;
            ChoosePicture_Click(ChoosePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        internal void PressChooseProfilePicture()
        {
            if (Shut || !Shows(ProfilePicturePanel) || !ChooseProfilePictureButton.IsEnabled) return;
            ChooseProfilePicture_Click(ChooseProfilePictureButton, new RoutedEventArgs());
            if (!Shut) Changed();
        }

        /// <summary>Whether the dialog took a file it was given: as the
        /// profile's picture, which the profile keeps, or as the chosen
        /// picture, which it reads again for each fit (187-188).</summary>
        internal bool HoldsProfilePicture(string file) => Is(_profilePicture, file);
        internal bool HoldsPicture(string file) => Is(_picturePath, file);

        // The copy the box made of the chosen picture's file.
        string _copy;

        /// <summary>Takes the copy the box made for Choose Picture, or null
        /// as the dialog closes. The one before it goes, unless the profile
        /// took the same file.</summary>
        internal void KeepCopy(string copy)
        {
            if (_copy != null && _copy != copy && !HoldsProfilePicture(_copy))
            {
                try { System.IO.File.Delete(_copy); }
                catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException) { }
            }
            _copy = copy;
        }

        static bool Is(string stored, string file)
            => !string.IsNullOrEmpty(stored) && string.Equals(Common.IconPackageManager.ResolvePath(stored), file, StringComparison.Ordinal);

        /// <summary>Remove Profile Picture (FlydigiScreenDialog.xaml
        /// 73-75).</summary>
        internal void PressRemoveProfilePicture()
        {
            if (Shut || !Shows(ProfilePicturePanel) || !Shows(RemoveProfilePictureButton) || !RemoveProfilePictureButton.IsEnabled) return;
            RemoveProfilePicture_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Send, and Enter, since Send is IsDefault (20-21). A
        /// button that is off takes no click. The click runs in a context
        /// that posts to the dispatcher's own and tells the page what changed
        /// after each post it carries: the send's steps (306) and its end
        /// (313).</summary>
        internal void PressSend()
        {
            if (Shut || !SendButton.IsEnabled) return;
            var outer = SynchronizationContext.Current;
            if (outer != null) SynchronizationContext.SetSynchronizationContext(new HeardContext(outer, this));
            try
            {
                SendButton_Click(SendButton, new RoutedEventArgs());
            }
            finally
            {
                SynchronizationContext.SetSynchronizationContext(outer);
            }
            Changed();
        }

        /// <summary>Close, and Escape, since Close is IsCancel and has no
        /// handler (18-19): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583). While a send runs the close asks
        /// first and may stay (OnClosing, 386-402).</summary>
        internal void PressCancel()
        {
            if (Shut) return;
            DialogResult = false;
            if (!Shut) Changed();
        }

        /// <summary>ConfirmDialog.Show (ConfirmDialog.xaml.cs 56-65) for the
        /// dialog's two questions: an Apex 4's before its send (297), whose
        /// answer the send reads before it starts, and the one while a send
        /// runs (AskToStop, 408-410), whose answer the close reads before it
        /// goes on (393-401). The page shows the confirm over the dialog, and
        /// the box waits for the answer (ConfirmOnPage.Ask, Confirm.cs). The
        /// send's steps and the page's calls run while it waits, so a send
        /// that ends while the question is up has cleared its send when the
        /// close goes on, as 398-400 say.</summary>
        static bool AskOnPage(Window owner, string title, string message, string actionText, string detail = null,
            ConfirmKind kind = ConfirmKind.Destructive, string cancelText = null)
            => ConfirmOnPage.Ask((owner as FlydigiScreenDialog)?.AsksOn, title, message, actionText, detail, kind, cancelText);

        /// <summary>The context the send's click runs in: each callback it
        /// posts runs on the dispatcher's own context, and the page then
        /// hears what the callback changed (Changed).</summary>
        sealed class HeardContext : SynchronizationContext
        {
            readonly SynchronizationContext _inner;
            readonly FlydigiScreenDialog _dialog;

            internal HeardContext(SynchronizationContext inner, FlydigiScreenDialog dialog)
            {
                _inner = inner;
                _dialog = dialog;
            }

            void Run(SendOrPostCallback d, object state)
            {
                try
                {
                    d(state);
                }
                finally
                {
                    _dialog.Changed();
                }
            }

            public override void Post(SendOrPostCallback d, object state) => _inner.Post(s => Run(d, s), state);
            public override void Send(SendOrPostCallback d, object state) => _inner.Send(s => Run(d, s), state);
            public override void OperationStarted() => _inner.OperationStarted();
            public override void OperationCompleted() => _inner.OperationCompleted();
            public override SynchronizationContext CreateCopy() => new HeardContext(_inner.CreateCopy(), _dialog);
        }
    }
}
