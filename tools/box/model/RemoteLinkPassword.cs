// Remote Link's password dialog on the box. PadForge asks for a password
// when the pairing identity's protection is set to Portable: Password
// (InputService.cs 743-778 at bb59658c8), from a step the dispatcher runs after the
// picker settles, and to unlock such an identity when Remote Link starts
// (EnsureIdentityUnlocked, 783-805), which turning Remote Link on from the
// page reaches inside that set (12335-12340). Both read the answer after
// ShowDialog returns, so the box's ShowDialog for this dialog waits as
// WPF's does, as RemoteLinkPair.cs does for the pairing dialog: it hands
// the window to the page, which shows it over any page from the Dashboard,
// and runs the dispatcher in a frame of its own until the window closes
// (Window.cs 5568-5581 and 4428-4429, dotnet/wpf at 3cff265). A set the
// frame runs inside finishes after it: the channel's set does nothing after
// the setter returns (Channel.cs Set), and a page that closes meanwhile
// leaves its connection disposed, not null (CoreHost.Detach). The dialog
// runs by PadForge's own lines (lines.json RemoteLinkPasswordDialog.Values.cs).
// The page sends what was typed with OK's call, so the password is never a
// member the page reads back.
using System.Collections.Generic;
using System.ComponentModel;
using System.Text.Json;
using System.Windows;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>The unlock PadForge asks for as its engine starts with
        /// Remote Link on and the identity behind a password
        /// (StartRemoteLinkIfEnabled, InputService.cs 13250-13257, which
        /// MainWindow's constructor reaches through Start, MainWindow.xaml.cs
        /// 2721, and InputService.cs 2551). The box starts the engine before
        /// it serves pages (CoreHost), so that first ask found no page and
        /// left the identity locked. Once pages are served, the box runs
        /// PadForge's start again for that case alone, and the dialog waits
        /// for the first page as PadForge's waits on the screen. A server
        /// that runs, an identity already open, or another protection keeps
        /// PadForge's single start.</summary>
        internal void AskForRemoteLinkPassword()
        {
            if (_linkServer != null || _remoteLinkIdentity != null) return;
            if (_settingsService?.RemoteLink?.IdentityProtection != PadForge.Engine.RemoteLink.IdentityProtectionMode.PortablePassword) return;
            StartRemoteLinkIfEnabled();
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        Views.RemoteLinkPasswordDialog _remoteLinkPasswordDialog;

        /// <summary>The password dialog the page shows over any page, or null
        /// while none is up. PadForge shows it with ShowDialog over its main
        /// window (InputService.cs 761-763 and 794-796).</summary>
        public Views.RemoteLinkPasswordDialog RemoteLinkPasswordDialog
        {
            get => _remoteLinkPasswordDialog;
            internal set => SetProperty(ref _remoteLinkPasswordDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class RemoteLinkPasswordDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The Dashboard the box shows its password dialogs on, set
        /// by the page root while the box serves pages (PageRoot.cs) and
        /// cleared when the box stops (CoreHost.Stop). While it is null,
        /// ShowDialog answers at once, as for a dialog closed with no answer,
        /// and an identity that needs a password stays locked, as PadForge
        /// leaves it when it cannot ask (InputService.cs 787-789).</summary>
        internal static ViewModels.DashboardViewModel Shows;

        // The dialogs up, the newest last, as RemoteLinkPair.cs keeps its
        // own: a second one's frame runs inside the first's and ends first.
        static readonly List<RemoteLinkPasswordDialog> s_up = new();

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>WPF's ShowDialog (Window.cs 268-471) for this dialog: the
        /// window shows, so its Loaded line runs
        /// (RemoteLinkPasswordDialog.xaml.cs 24), the page shows it from the
        /// Dashboard, and the dispatcher runs in a frame of its own until the
        /// window closes (5568-5581 and 4428-4429). It answers the result the
        /// window closed with, and false for none (4437-4440 and 470). A
        /// frame that ends with the window up ended for the box's stop, and
        /// the window then closes with no answer. The boxes forget what was
        /// typed as the window closes. Password keeps what OK took.</summary>
        public new bool? ShowDialog()
        {
            var vm = Shows;
            if (vm == null) return DialogResult ?? false;
            var frame = new System.Windows.Threading.DispatcherFrame();
            Closed += (_, _) =>
            {
                Shut = true;
                PwBox.Password = "";
                ConfirmBox.Password = "";
                frame.Continue = false;
                s_up.Remove(this);
                vm.RemoteLinkPasswordDialog = s_up.Count > 0 ? s_up[^1] : null;
            };
            PwBox.Focusing = () => TookFocus(nameof(PwBox));
            ConfirmBox.Focusing = () => TookFocus(nameof(ConfirmBox));
            ShowAsDialog();
            Heard();
            s_up.Add(this);
            vm.RemoteLinkPasswordDialog = this;
            System.Windows.Threading.Dispatcher.PushFrame(frame);
            if (ShowsAsDialog) Close();
            return DialogResult ?? false;
        }

        /// <summary>The members the page reads, which
        /// PageRoot.RemoteLinkPassword.cs gives the channel as the dialog's
        /// only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "TitleText", "SubtitleText", "ConfirmRowVisible", "ErrorTextText", "ErrorTextVisible",
            "FocusBox", "FocusAsks",
        };

        /// <summary>The title, Set a Password or Unlock Remote Link
        /// (RemoteLinkPasswordDialog.xaml.cs 21).</summary>
        public string TitleText => Title;

        /// <summary>The caller's prompt under it (22).</summary>
        public string SubtitleText => Subtitle as string ?? "";

        /// <summary>Type It Again, shown when a password is set
        /// (RemoteLinkPasswordDialog.xaml 31-36, .xaml.cs 23).</summary>
        public bool ConfirmRowVisible => ConfirmRow.Visibility == Visibility.Visible;

        /// <summary>Why the password was not taken: none typed, or the two
        /// differ (RemoteLinkPasswordDialog.xaml 37-39, Show
        /// 50-55).</summary>
        public string ErrorTextText => ErrorText.Text ?? "";
        public bool ErrorTextVisible => ErrorText.Visibility == Visibility.Visible;

        /// <summary>The box PadForge's lines focused last, PwBox or
        /// ConfirmBox: the first as the window loads (.xaml.cs 24), the one
        /// at fault when OK finds none typed or two that differ (35 and 41).
        /// Empty until one is focused.</summary>
        public string FocusBox { get; private set; } = "";

        /// <summary>How many times a box was focused, so the page moves its
        /// focus each time, the same box again included.</summary>
        public int FocusAsks { get; private set; }

        void TookFocus(string box)
        {
            FocusBox = box;
            FocusAsks++;
        }

        // What the error line and the focus held when the page last heard
        // them. Null until the dialog is published.
        string _heardError;
        bool? _heardErrorVisible;
        string _heardFocusBox;
        int? _heardFocusAsks;

        /// <summary>Takes what the error line and the focus hold as the page
        /// is about to read the dialog whole.</summary>
        internal void Heard()
        {
            _heardError = ErrorTextText;
            _heardErrorVisible = ErrorTextVisible;
            _heardFocusBox = FocusBox;
            _heardFocusAsks = FocusAsks;
        }

        /// <summary>Tells the page that the error line or the focus changed,
        /// after OK, as WPF sets a binding's target only when the value
        /// differs (DependencyObject.cs 1512, 3375-3387).</summary>
        void Changed()
        {
            if (Shut) return;
            if (_heardError != ErrorTextText)
            {
                _heardError = ErrorTextText;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(ErrorTextText)));
            }
            if (_heardErrorVisible != ErrorTextVisible)
            {
                _heardErrorVisible = ErrorTextVisible;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(ErrorTextVisible)));
            }
            if (_heardFocusBox != FocusBox)
            {
                _heardFocusBox = FocusBox;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(FocusBox)));
            }
            if (_heardFocusAsks != FocusAsks)
            {
                _heardFocusAsks = FocusAsks;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(FocusAsks)));
            }
        }

        // The page's calls on the dialog's buttons.

        /// <summary>OK (RemoteLinkPasswordDialog.xaml 18-20), and Enter in
        /// either box, since OK is the default: the boxes take what the page
        /// typed in them, then Ok_Click (31-48) reads them. arg:
        /// {"password", "confirm"}.</summary>
        internal void PressOk(JsonElement a)
        {
            if (Shut) return;
            PwBox.Password = Text(a, "password");
            ConfirmBox.Password = Text(a, "confirm");
            Ok_Click(OkButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Cancel, and Escape. Cancel is IsCancel with no handler
        /// (16-17), so WPF runs the window's cancel command, which sets
        /// DialogResult false and so closes the window (Button.cs 247-276,
        /// Window.cs 3577-3583).</summary>
        internal void PressCancel()
        {
            if (!Shut) DialogResult = false;
        }

        static string Text(JsonElement a, string name)
            => a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
                ? v.GetString() ?? ""
                : "";
    }
}
