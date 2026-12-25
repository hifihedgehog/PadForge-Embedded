// Remote Link's first-contact pairing dialog on the box. PadForge's
// handshake asks InputService's ApprovePairing (InputService.cs
// 13935-13967 at bb59658c8) for the user's decision through a callback that returns it
// (LinkConnection.cs 137-149), and ShowPairDialog (13969-13979) reads the
// answer after ShowDialog returns. The box's ShowDialog for this dialog
// waits as WPF's does: it hands the window to the page, which shows it over
// any page from the Dashboard, and runs the dispatcher in a frame of its own
// until the window closes (Window.cs 5568-5581 and 4428-4429, dotnet/wpf
// at 3cff265). The dialog runs by PadForge's own lines (lines.json
// RemoteLinkPairDialog.Values.cs and DialogSettingResets.RemoteLinkPair.cs).
// This file holds the dialog the Dashboard shows, the ShowDialog that
// waits, what the dialog's controls hold as the page reads them, and the
// page's ways into its buttons.
using System.Collections.Generic;
using System.ComponentModel;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        Views.RemoteLinkPairDialog _remoteLinkPairDialog;

        /// <summary>The pairing dialog the page shows over any page, the
        /// newest of those up, or null while none is. PadForge shows it with
        /// ShowDialog over its main window (InputService.cs
        /// 14065-14075).</summary>
        public Views.RemoteLinkPairDialog RemoteLinkPairDialog
        {
            get => _remoteLinkPairDialog;
            internal set => SetProperty(ref _remoteLinkPairDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class RemoteLinkPairDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The Dashboard the box shows its pairing dialogs on, set
        /// by the page root while the box serves pages (PageRoot.cs) and
        /// cleared when the box stops (CoreHost.Stop). While it is null,
        /// ShowDialog answers at once, as for a dialog closed with no
        /// answer.</summary>
        internal static ViewModels.DashboardViewModel Shows;

        // The dialogs up, the newest last. A second first contact that comes
        // while one is up shows over it, its frame inside the first's, as in
        // WPF, where the second's ShowDialog runs from the first's frame.
        // Frames end newest first, so the page shows the newest, and the one
        // under it again once it closes.
        static readonly List<RemoteLinkPairDialog> s_up = new();

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The newest question as the box's own display shows it, or
        /// null while none is up. The model's thread sets it, and any thread may
        /// read it.</summary>
        internal static volatile BoxModel.ScreenQuestion Up;

        static int s_count;
        readonly int _number = ++s_count;
        readonly long _since = PadForge.Engine.Menus.MenuClock.NowMs;

        /// <summary>The other PC's whole fingerprint, which the constructor
        /// gets.</summary>
        internal string Fingerprint { get; private set; }

        static void Tell() => Up = s_up.Count == 0 ? null : s_up[^1].Asked();

        BoxModel.ScreenQuestion Asked() => new(this, _number, SasTextText, IdentityTextText)
        {
            GamepadOnly = GamepadOnlyChecked, Assignments = AssignmentsChecked, Since = _since,
        };

        /// <summary>WPF's ShowDialog (Window.cs 268-471) for this dialog. The
        /// window shows, so its Loaded line runs (RemoteLinkPairDialog.xaml.cs
        /// 21), the page shows it from the Dashboard, and the dispatcher runs
        /// in a frame of its own until the window closes, as WPF's ShowDialog
        /// pushes a frame (5568-5581) that the close ends (4428-4429). The
        /// page's work and timers run in the frame, so the page's answer
        /// reaches the dialog. ShowDialog then answers the result the window
        /// closed with, and false for none (4437-4440 and 470). A frame that
        /// ends with the window up ended for the box's stop, and the window
        /// then closes with no answer.</summary>
        public new bool? ShowDialog()
        {
            var vm = Shows;
            if (vm == null) return DialogResult ?? false;
            // A second attempt of the same device ends the first one
            // (LinkAdmissionCoordinator), whose code is void then.
            foreach (var older in s_up.FindAll(d => d.IdentityTextText == IdentityTextText)) older.PressReject();
            var frame = new System.Windows.Threading.DispatcherFrame();
            // PadForge closes the dialog two minutes after another PC has
            // called. A question that a call from here brings can come on the
            // model's own thread, where PadForge sets no time. The other PC has
            // given up by then, and while a dialog is open the pages can change
            // nothing, so it closes after the same time.
            var late = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(BoxModel.ScreenLink.LimitMs) };
            late.Tick += (_, _) => PressReject();
            Closed += (_, _) =>
            {
                late.Stop();
                Shut = true;
                frame.Continue = false;
                s_up.Remove(this);
                vm.RemoteLinkPairDialog = s_up.Count > 0 ? s_up[^1] : null;
                Tell();
            };
            ShowAsDialog();
            Heard();
            s_up.Add(this);
            vm.RemoteLinkPairDialog = this;
            Tell();
            late.Start();
            System.Windows.Threading.Dispatcher.PushFrame(frame);
            if (ShowsAsDialog) Close();
            return DialogResult ?? false;
        }

        /// <summary>The members the page reads, which
        /// PageRoot.RemoteLinkPair.cs gives the channel as the dialog's only
        /// members.</summary>
        internal static readonly string[] PageMembers =
        {
            "SasTextText", "IdentityTextText", "GamepadOnlyChecked", "AssignmentsChecked",
        };

        /// <summary>The code to compare with the other PC's screen
        /// (RemoteLinkPairDialog.xaml 30-32): the handshake's code as
        /// FormatSas writes it (RemoteLinkPairDialog.xaml.cs 17 and
        /// 28-33).</summary>
        public string SasTextText => SasText.Text;

        /// <summary>The other PC's identity (RemoteLinkPairDialog.xaml
        /// 34-38): its fingerprint's head as FormatFingerprint writes it
        /// (RemoteLinkPairDialog.xaml.cs 18 and 35-47).</summary>
        public string IdentityTextText => IdentityText.Text;

        /// <summary>Gamepad Only (RemoteLinkPairDialog.xaml 48-49), which the
        /// page sets as the box is clicked, as WPF's CheckBox sets its
        /// IsChecked. GamepadOnly reads it (RemoteLinkPairDialog.xaml.cs
        /// 25).</summary>
        public bool GamepadOnlyChecked
        {
            get => GamepadOnlyCheck.IsChecked == true;
            set
            {
                if (Shut) return;
                GamepadOnlyCheck.IsChecked = value;
                Changed();
            }
        }

        /// <summary>Allow Remote Assignment Changes (RemoteLinkPairDialog.xaml
        /// 56-57), which AllowRemoteAssignments reads
        /// (RemoteLinkPairDialog.xaml.cs 26).</summary>
        public bool AssignmentsChecked
        {
            get => AssignmentsCheck.IsChecked == true;
            set
            {
                if (Shut) return;
                AssignmentsCheck.IsChecked = value;
                Changed();
            }
        }

        // What each box held when the page last heard it. Null until the
        // dialog is published.
        bool? _heardGamepadOnly, _heardAssignments;

        /// <summary>Takes what each box holds as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard()
        {
            _heardGamepadOnly = GamepadOnlyChecked;
            _heardAssignments = AssignmentsChecked;
        }

        /// <summary>Tells the page which box changed, after each of the
        /// page's sets and calls on the dialog, as WPF sets a binding's
        /// target only when the value differs (DependencyObject.cs 1512,
        /// 3375-3387).</summary>
        void Changed()
        {
            if (_heardGamepadOnly != GamepadOnlyChecked)
            {
                _heardGamepadOnly = GamepadOnlyChecked;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(GamepadOnlyChecked)));
            }
            if (_heardAssignments != AssignmentsChecked)
            {
                _heardAssignments = AssignmentsChecked;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(AssignmentsChecked)));
            }
            Tell();
        }

        // The page's calls on the dialog's buttons.

        /// <summary>Pair (RemoteLinkPairDialog.xaml 22-24): Pair_Click
        /// (RemoteLinkPairDialog.xaml.cs 49-53).</summary>
        internal void PressPair()
        {
            if (!Shut) Pair_Click(PairButton, new RoutedEventArgs());
        }

        /// <summary>Reject (RemoteLinkPairDialog.xaml 19-21), and Enter and
        /// Escape, since Reject is IsDefault and IsCancel: WPF clicks it for
        /// either key, and its Click runs before the window's cancel
        /// (Button.cs 247-276), so Reject_Click (RemoteLinkPairDialog.xaml.cs
        /// 55-59) closes the dialog with DialogResult false.</summary>
        internal void PressReject()
        {
            if (!Shut) Reject_Click(RejectButton, new RoutedEventArgs());
        }

        /// <summary>A box's reset (RemoteLinkPairDialog.xaml 50 and 58),
        /// whose Tag names its box: ResetSetting_Click
        /// (DialogSettingResets.cs 137-142).</summary>
        internal void PressReset(string field)
        {
            if (Shut || (field != "GamepadOnly" && field != "AllowAssignments")) return;
            ResetSetting_Click(new FrameworkElement { Tag = field }, new RoutedEventArgs());
            Changed();
        }
    }
}
