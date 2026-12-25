// PadForge's shared confirm on the box. PadForge's handlers ask it with
// ConfirmDialog.Show, which waits in ShowDialog for the answer
// (ConfirmDialog.xaml.cs 56-65). The box cannot wait: a handler's lines up to
// Show run, its window goes to the pad, which the page shows, and the lines
// after Show run when the confirm's action closes it (lines.json
// ConfirmDialog.Values.cs and PadPage.Layers.cs). This file holds the confirm
// the pad has open and the one the Settings page has open, what its controls
// hold as the page reads them, the page's ways into its two buttons, and the
// steps that open it.
using System;
using System.Windows;
using System.Windows.Threading;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.ConfirmDialog _confirmDialog;

        /// <summary>The confirm the pad's page has open, which the page
        /// shows, or null while none is open. PadForge's pad page asks it
        /// before a layer's delete (PadPage.xaml.cs 3993-3995).</summary>
        public Views.ConfirmDialog ConfirmDialog
        {
            get => _confirmDialog;
            internal set => SetProperty(ref _confirmDialog, value);
        }
    }

    public partial class SettingsViewModel
    {
        Views.ConfirmDialog _confirmDialog;

        /// <summary>The confirm or notice the Settings page has open, which
        /// the page shows, or null while none is open. PadForge's theme
        /// gallery shows a notice when Add Theme cannot list a file or Save
        /// a Copy cannot write one (ThemeGallery.xaml.cs 349 and 393).</summary>
        public Views.ConfirmDialog ConfirmDialog
        {
            get => _confirmDialog;
            internal set => SetProperty(ref _confirmDialog, value);
        }

        /// <summary>ShowDialog for a window Open or OpenNotice made, as the
        /// pad page's ShowConfirmDialog shows one (below): the window loads
        /// and the page shows it, the action runs confirmed, and Cancel,
        /// Close and Escape run nothing. One the settings still have open is
        /// canceled first.</summary>
        internal void ShowConfirmDialog(Views.ConfirmDialog dlg, Action confirmed)
        {
            ConfirmDialog?.Cancel();
            dlg.Closed += (_, _) =>
            {
                if (ReferenceEquals(ConfirmDialog, dlg)) ConfirmDialog = null;
                if (dlg.Confirmed) confirmed();
            };
            dlg.ShowAsDialog();
            ConfirmDialog = dlg;
        }
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>Show's ShowDialog (ConfirmDialog.xaml.cs 63) for a window
        /// Open made. The window loads as ShowDialog shows it, so its Loaded
        /// line runs (45), and then the page shows it. When the action closes
        /// it, Show returns true (64) and the handler's lines after Show run
        /// (confirmed). Cancel and Escape close it with DialogResult false,
        /// Show returns false, and none of them run. PadForge's confirm is
        /// modal, so no second confirm opens over it: one the pad still has
        /// open is canceled first.</summary>
        void ShowConfirmDialog(ConfirmDialog dlg, Action confirmed)
        {
            var pad = _currentPadVm;
            pad.ConfirmDialog?.Cancel();
            dlg.Closed += (_, _) =>
            {
                if (ReferenceEquals(pad.ConfirmDialog, dlg)) pad.ConfirmDialog = null;
                if (dlg.Confirmed) confirmed();
            };
            dlg.ShowAsDialog();
            pad.ConfirmDialog = dlg;
        }
    }

    public partial class ConfirmDialog
    {
        /// <summary>The members the page reads, which PageRoot.Layers.cs
        /// gives the channel as the window's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "DetailTextText", "DetailTextVisible", "ActionButtonVisible",
            "ActionButtonContent", "ActionButtonStyle", "CancelButtonContent",
        };

        /// <summary>The thing at stake, which shows only when the caller
        /// names one (28-32).</summary>
        public string DetailTextText => DetailText.Text;
        public bool DetailTextVisible => DetailText.Visibility == Visibility.Visible;

        /// <summary>The action, gone for a notice (33-37), its word, and the
        /// key of its look: DialogDangerButton, or DialogPrimaryButton for a
        /// step forward (ConfirmDialog.xaml 22, ConfirmDialog.xaml.cs
        /// 40-42).</summary>
        public bool ActionButtonVisible => ActionButton.Visibility == Visibility.Visible;
        public object ActionButtonContent => ActionButton.Content;
        public object ActionButtonStyle => ActionButton.ResourceKeyOf(StyleProperty);

        /// <summary>Cancel's word: Cancel, Close for a notice, or the
        /// caller's (ConfirmDialog.xaml 20, ConfirmDialog.xaml.cs 36 and
        /// 43).</summary>
        public object CancelButtonContent => CancelButton.Content;

        // The page's calls on the window's two buttons.

        /// <summary>The action's Click (84-88).</summary>
        internal void Act() => ActionButton_Click(ActionButton, new RoutedEventArgs());

        /// <summary>Cancel, and Escape. Cancel is IsCancel
        /// (ConfirmDialog.xaml 21), so WPF's Button runs the window's cancel
        /// command (Button.cs 255-274), which sets DialogResult false
        /// (Window.cs 3577-3583) and so closes the window.</summary>
        internal void Cancel() => DialogResult = false;
    }

    /// <summary>ConfirmDialog.Show (ConfirmDialog.xaml.cs 56-65) for a
    /// handler that reads the answer before it goes on: the Controller
    /// Screen's two questions (FlydigiScreen.cs) and the update check's
    /// (MainWindow.xaml.cs 7418 at bb59658c8). The page shows the confirm from the
    /// settings' ConfirmDialog, and the dispatcher runs in a frame of its
    /// own until the confirm closes, as WPF's ShowDialog pushes a frame
    /// (Window.cs 5568-5581) that the close ends (4428-4429) and as
    /// RemoteLinkPassword.cs waits for its own dialog. The page's calls and
    /// the work posted meanwhile run in the frame. A frame that ends with
    /// the confirm up ended for the box's stop, and the confirm then closes
    /// with no answer. With no settings to show it on, the question answers
    /// false at once, as a confirm closed with no answer does (64).</summary>
    internal static class ConfirmOnPage
    {
        internal static bool Ask(ViewModels.SettingsViewModel settings, string title, string message, string actionText,
            string detail = null, ConfirmKind kind = ConfirmKind.Destructive, string cancelText = null)
        {
            if (settings == null) return false;
            var dlg = ConfirmDialog.Open(title, message, actionText, detail, kind, cancelText);
            var frame = new DispatcherFrame();
            dlg.Closed += (_, _) => frame.Continue = false;
            settings.ShowConfirmDialog(dlg, () => { });
            Dispatcher.PushFrame(frame);
            if (dlg.ShowsAsDialog) dlg.Cancel();
            return dlg.Confirmed;
        }

        /// <summary>ConfirmDialog.Notice (ConfirmDialog.xaml.cs 67-74) for a
        /// dialog on the page: the settings' confirm shows the notice over
        /// the dialog, and the box waits until it closes, as Ask
        /// waits.</summary>
        internal static void Notice(ViewModels.SettingsViewModel settings, string title, string message)
        {
            if (settings == null) return;
            var dlg = ConfirmDialog.OpenNotice(title, message);
            var frame = new DispatcherFrame();
            dlg.Closed += (_, _) => frame.Continue = false;
            settings.ShowConfirmDialog(dlg, () => { });
            Dispatcher.PushFrame(frame);
            if (dlg.ShowsAsDialog) dlg.Cancel();
        }
    }
}
