// Automation's question card and its dialogs on the page: Pick Devices, Add a
// Network Assistant, the network door's Port and Pair a Device. Each runs by
// PadForge's own lines (lines.json, NAME.Values.cs). PadForge's lines read the
// answer of three of them after ShowDialog returns, so the box's ShowDialog for
// those waits as WPF's does, as RemoteLinkPassword.cs does for its dialog: the
// page shows the window from the Dashboard over any of its pages, and the
// dispatcher runs in a frame of its own until the window closes (Window.cs
// 5568-5581 and 4428-4429, dotnet/wpf at 3cff265). What is typed goes with the
// button's call.
#nullable disable
using System.Collections;
using System.Collections.Specialized;
using System.ComponentModel;
using System.Reflection;
using System.Text.Json;
using System.Windows;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using PadForge.Services.Automation;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        Views.PickDevicesDialog _pickDevicesDialog;
        Views.NetworkAssistantDialog _networkAssistantDialog;
        Views.NetworkPortDialog _networkPortDialog;
        Views.AnswerPairOnPage _answerPairDialog;
        Views.AutomationRequestCard _automationRequestCard;

        /// <summary>The windows that are up, each null while none is.</summary>
        public Views.PickDevicesDialog PickDevicesDialog
        {
            get => _pickDevicesDialog;
            internal set => SetProperty(ref _pickDevicesDialog, value);
        }

        public Views.NetworkAssistantDialog NetworkAssistantDialog
        {
            get => _networkAssistantDialog;
            internal set => SetProperty(ref _networkAssistantDialog, value);
        }

        public Views.NetworkPortDialog NetworkPortDialog
        {
            get => _networkPortDialog;
            internal set => SetProperty(ref _networkPortDialog, value);
        }

        public Views.AnswerPairOnPage AnswerPairDialog
        {
            get => _answerPairDialog;
            internal set => SetProperty(ref _answerPairDialog, value);
        }

        /// <summary>The request card, made with Automation's host
        /// (MainWindow.AutomationHost.cs). Its Shown says whether it
        /// shows.</summary>
        public Views.AutomationRequestCard AutomationRequestCard
        {
            get => _automationRequestCard;
            internal set => SetProperty(ref _automationRequestCard, value);
        }

        /// <summary>The Scripts card's rows (ExtrasPage.xaml.cs 71-72), which
        /// the page's root sets.</summary>
        public ScriptLibraryRows ScriptsCardModel { get; internal set; }

        /// <summary>Save a Library's file types (ExtrasPage.xaml.cs 325-359):
        /// each library's words for its file, as the Save dialog lists
        /// them.</summary>
        public IReadOnlyList<string> AutomationLibraryNames =>
            AutomationLibraries.All.Select(l => l.Filter.Split('|')[0]).ToList();

        /// <summary>How many lines of Activity the page is given: the newest.
        /// The record holds up to 100,000 calls, and the page's channel sends a
        /// list whole at each change. Export Activity has them
        /// all.</summary>
        internal const int ActivityOnPage = 200;

        /// <summary>AutomationActivity's newest lines, newest first.</summary>
        public IReadOnlyList<AutomationActivityItem> AutomationActivityPage { get; private set; } = Array.Empty<AutomationActivityItem>();

        DispatcherTimer _activityPage;

        /// <summary>Follows AutomationActivity for the page: a change shows
        /// within half a second, and a script that calls without a pause
        /// changes the list twice a second and no more.</summary>
        internal void FollowActivityPage()
        {
            if (_activityPage != null) return;
            _activityPage = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
            _activityPage.Tick += (_, _) =>
            {
                _activityPage.Stop();
                ShowActivityPage();
            };
            AutomationActivity.CollectionChanged += (_, _) => _activityPage.Start();
            ShowActivityPage();
        }

        void ShowActivityPage()
        {
            var now = AutomationActivity.Take(ActivityOnPage).ToList();
            if (now.SequenceEqual(AutomationActivityPage)) return;
            AutomationActivityPage = now;
            OnPropertyChanged(nameof(AutomationActivityPage));
        }
    }
}

namespace PadForge.Views
{
    /// <summary>What a window's members read when the page last heard them, so
    /// each change goes out once, as WPF sets a binding's target only when the
    /// value differs (DependencyObject.cs 1512 and 3375-3387, dotnet/wpf at
    /// 3cff265). A list is the same while it holds the same items.</summary>
    internal sealed class HeardMembers
    {
        readonly object _of;
        readonly PropertyInfo[] _members;
        readonly Action<PropertyChangedEventArgs> _say;
        object[] _heard;

        internal HeardMembers(object of, string[] members, Action<PropertyChangedEventArgs> say)
        {
            _of = of;
            _members = Array.ConvertAll(members, m => of.GetType().GetProperty(m) ?? throw new MissingMemberException(of.GetType().Name, m));
            _say = say;
        }

        /// <summary>Takes what the members read as the page is about to read
        /// the window whole.</summary>
        internal void Heard() => _heard = Array.ConvertAll(_members, Read);

        internal void Say()
        {
            if (_heard == null) return;
            for (int i = 0; i < _members.Length; i++)
            {
                object now = Read(_members[i]);
                if (Same(_heard[i], now)) continue;
                _heard[i] = now;
                _say(new PropertyChangedEventArgs(_members[i].Name));
            }
        }

        object Read(PropertyInfo member) => member.GetValue(_of) is IEnumerable list and not string ? list.Cast<object>().ToList() : member.GetValue(_of);

        static bool Same(object was, object now) =>
            was is List<object> a && now is List<object> b ? a.SequenceEqual(b) : Equals(was, now);
    }

    /// <summary>ShowDialog for Automation's dialogs.</summary>
    internal static class AutomationOnPage
    {
        /// <summary>The Dashboard the box shows them on, set by the page's root
        /// while the box serves pages (PageRoot.Automation.cs) and cleared as
        /// the box stops (CoreHost.Stop). While it is null a dialog answers at
        /// once, as one closed with no answer.</summary>
        internal static ViewModels.DashboardViewModel Shows;

        /// <summary>WPF's ShowDialog (Window.cs 268-471) for one dialog of
        /// <paramref name="up"/>, the windows of its kind that are up, the
        /// newest last: it shows, the box waits in a frame, and the answer is
        /// the one it closed with, false for none (4437-4440 and 470). A frame
        /// that ends with the window up ended for the box's stop, and the
        /// window then closes with no answer.</summary>
        internal static bool? ShowDialog<T>(T dialog, List<T> up, Action<ViewModels.DashboardViewModel, T> show) where T : Window
        {
            var vm = Shows;
            if (vm == null) return dialog.DialogResult ?? false;
            var frame = new DispatcherFrame();
            dialog.Closed += (_, _) =>
            {
                frame.Continue = false;
                up.Remove(dialog);
                show(vm, up.Count > 0 ? up[^1] : null);
            };
            dialog.ShowAsDialog();
            up.Add(dialog);
            show(vm, dialog);
            Dispatcher.PushFrame(frame);
            if (dialog.ShowsAsDialog) dialog.Close();
            return dialog.DialogResult ?? false;
        }

        internal static string Text(JsonElement a, string name)
            => a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";

        internal static int Number(JsonElement a, string name)
            => a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out int n) ? n : -1;
    }

    /// <summary>The request card's members the page reads.</summary>
    public partial class AutomationRequestCard : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        internal static readonly string[] PageMembers =
            { "Shown", "PositionTextText", "TimeTextText", "DenyButtonContent", "AllowButtonContent", "AllowButtonStyle" };

        HeardMembers _heard;

        /// <summary>Tells the page what changed, at the end of each
        /// Refresh.</summary>
        void Say()
        {
            if (_heard == null)
            {
                _heard = new HeardMembers(this, PageMembers, e => PropertyChanged?.Invoke(this, e));
                _heard.Heard();
                return;
            }
            _heard.Say();
        }

        public string PositionTextText => PositionText.Text ?? "";
        public string TimeTextText => TimeText.Text ?? "";
        public object DenyButtonContent => DenyButton.Content;
        public object AllowButtonContent => AllowButton.Content;
        public object AllowButtonStyle => AllowButton.ResourceKeyOf(StyleProperty);
    }

    public partial class PickDevicesDialog
    {
        static readonly List<PickDevicesDialog> s_up = new();

        public new bool? ShowDialog() => AutomationOnPage.ShowDialog(this, s_up, (vm, up) => vm.PickDevicesDialog = up);

        internal static readonly string[] PageMembers = { "SubtitleText", "DeviceListItems", "NoneTextVisible" };

        /// <summary>The members of a row the page reads.</summary>
        internal static readonly string[] RowMembers = { "Name", "Picked" };

        public string SubtitleText => Subtitle as string ?? "";
        public IReadOnlyList<Row> DeviceListItems => _rows;
        public bool NoneTextVisible => NoneText.Visibility == Visibility.Visible;

        /// <summary>OK, with the rows ticked: each row's box is bound two ways
        /// to Picked (PickDevicesDialog.xaml 32). arg: {"picked": the rows'
        /// places in the list}.</summary>
        internal void PressOk(JsonElement a)
        {
            if (!ShowsAsDialog || a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("picked", out var picked) || picked.ValueKind != JsonValueKind.Array) return;
            var places = picked.EnumerateArray().Where(p => p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out _)).Select(p => p.GetInt32()).ToHashSet();
            for (int i = 0; i < _rows.Count; i++) _rows[i].Picked = places.Contains(i);
            Ok_Click(this, new RoutedEventArgs());
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel (17).</summary>
        internal void PressCancel()
        {
            if (ShowsAsDialog) DialogResult = false;
        }
    }

    public partial class NetworkPortDialog : INotifyPropertyChanged
    {
        static readonly List<NetworkPortDialog> s_up = new();

        public event PropertyChangedEventHandler PropertyChanged;

        public new bool? ShowDialog()
        {
            _heard = new HeardMembers(this, PageMembers, e => PropertyChanged?.Invoke(this, e));
            _heard.Heard();
            return AutomationOnPage.ShowDialog(this, s_up, (vm, up) => vm.NetworkPortDialog = up);
        }

        HeardMembers _heard;

        internal static readonly string[] PageMembers = { "PortBoxText", "ErrorTextText", "ErrorTextVisible" };

        public string PortBoxText => PortBox.Text;
        public string ErrorTextText => ErrorText.Text ?? "";
        public bool ErrorTextVisible => ErrorText.Visibility == Visibility.Visible;

        /// <summary>OK, and Enter, since OK is the default (18). arg: {"port":
        /// the box's text}.</summary>
        internal void PressOk(JsonElement a)
        {
            if (!ShowsAsDialog) return;
            PortBox.Text = AutomationOnPage.Text(a, "port");
            Ok_Click(this, new RoutedEventArgs());
            if (ShowsAsDialog) _heard.Say();
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel (16).</summary>
        internal void PressCancel()
        {
            if (ShowsAsDialog) DialogResult = false;
        }
    }

    public partial class NetworkAssistantDialog : INotifyPropertyChanged
    {
        static readonly List<NetworkAssistantDialog> s_up = new();

        public event PropertyChangedEventHandler PropertyChanged;

        public new bool? ShowDialog()
        {
            _heard = new HeardMembers(this, PageMembers, e => PropertyChanged?.Invoke(this, e));
            _heard.Heard();
            return AutomationOnPage.ShowDialog(this, s_up, (vm, up) => vm.NetworkAssistantDialog = up);
        }

        HeardMembers _heard;

        internal static readonly string[] PageMembers =
        {
            "TitleText", "SubtitleText", "AskPanelVisible", "KeyPanelVisible", "LevelBoxItems", "LevelBoxSelectedIndex",
            "ErrorTextText", "ErrorTextVisible", "KeyBoxText", "HostBoxItems", "HostBoxSelectedIndex", "LineBoxText", "LineHintText",
        };

        public string TitleText => Title;
        public string SubtitleText => Subtitle as string ?? "";
        public bool AskPanelVisible => AskPanel.Visibility == Visibility.Visible;
        public bool KeyPanelVisible => KeyPanel.Visibility == Visibility.Visible;
        public IReadOnlyList<string> LevelBoxItems => LevelBox.Items.Select(i => i.ToString()).ToList();
        public int LevelBoxSelectedIndex => LevelBox.SelectedIndex;
        public string ErrorTextText => ErrorText.Text ?? "";
        public bool ErrorTextVisible => ErrorText.Visibility == Visibility.Visible;

        /// <summary>The new key, which these lines hold only while the window
        /// shows it (81-100 and 160-167).</summary>
        public string KeyBoxText => KeyBox.Text;
        public IReadOnlyList<string> HostBoxItems => HostBox.Items.Select(i => i.ToString()).ToList();
        public int HostBoxSelectedIndex => HostBox.SelectedIndex;
        public string LineBoxText => LineBox.Text;
        public string LineHintText => LineHint.Text ?? "";

        /// <summary>Make Key, and Enter, since it is the default (21). arg:
        /// {"name": the box's text, "level": the pick's place}.</summary>
        internal void PressMake(JsonElement a)
        {
            if (!ShowsAsDialog || !AskPanelVisible) return;
            string name = AutomationOnPage.Text(a, "name");
            NameBox.Text = name.Length > NameBox.MaxLength ? name.Substring(0, NameBox.MaxLength) : name;
            int level = AutomationOnPage.Number(a, "level");
            if (level >= 0 && level < LevelBox.Items.Count) LevelBox.SelectedIndex = level;
            Make_Click(MakeButton, new RoutedEventArgs());
            if (ShowsAsDialog) _heard.Say();
        }

        /// <summary>A pick in the list of programs (71). arg: {"index"}.</summary>
        internal void PickHost(JsonElement a)
        {
            int index = AutomationOnPage.Number(a, "index");
            if (!ShowsAsDialog || !KeyPanelVisible || index < 0 || index >= HostBox.Items.Count) return;
            HostBox.SelectedIndex = index;
            _heard.Say();
        }

        internal void PressCopyKey() => Press(() => CopyKey_Click(this, new RoutedEventArgs()));
        internal void PressCopyLine() => Press(() => CopyLine_Click(this, new RoutedEventArgs()));
        internal void PressDone() => Press(() => Done_Click(DoneButton, new RoutedEventArgs()));

        void Press(Action click)
        {
            if (!ShowsAsDialog || !KeyPanelVisible) return;
            click();
            if (ShowsAsDialog) _heard.Say();
        }

        /// <summary>Escape, and Cancel while the window asks: whichever of the
        /// two buttons is IsCancel (19 and 94).</summary>
        internal void PressCancel()
        {
            if (!ShowsAsDialog) return;
            if (KeyPanelVisible) PressDone();
            else DialogResult = false;
        }
    }

    public partial class AnswerPairDialog
    {
        AnswerPairOnPage _onPage;

        /// <summary>WPF's Show (Window.cs 157-170) for this window: it opens
        /// the pairing as its source is made (63-74) and stays up beside the
        /// main window until it closes.</summary>
        public new void Show()
        {
            var vm = AutomationOnPage.Shows;
            if (vm == null) return;
            _onPage = new AnswerPairOnPage(this);
            Closed += (_, _) =>
            {
                if (ReferenceEquals(vm.AnswerPairDialog, _onPage)) vm.AnswerPairDialog = null;
            };
            ShowBeside();
            Opened();
            vm.AnswerPairDialog = _onPage;
        }

        /// <summary>Tells the page what changed, at the end of each
        /// ShowState.</summary>
        void Say() => _onPage?.Say();

        internal void PressCancel() => Cancel_Click(CancelButton, new RoutedEventArgs());
    }

    /// <summary>What Pair a Device shows, as the page reads it. The window's
    /// own names of its controls stand in the way of the page's names for what
    /// they hold, so the page reads them here.</summary>
    public sealed class AnswerPairOnPage : INotifyPropertyChanged
    {
        readonly AnswerPairDialog _dialog;
        readonly HeardMembers _heard;

        internal AnswerPairOnPage(AnswerPairDialog dialog)
        {
            _dialog = dialog;
            _heard = new HeardMembers(this, PageMembers, e => PropertyChanged?.Invoke(this, e));
            _heard.Heard();
        }

        public event PropertyChangedEventHandler PropertyChanged;

        internal static readonly string[] PageMembers =
        {
            "CodePanelVisible", "QrImagePng", "OpenTextText", "TypedPanelVisible", "CodeDigits", "UntilTextText",
            "StateTextVisible", "StateTextText", "CancelButtonContent",
        };

        internal void Say() => _heard.Say();

        internal void PressCancel() => _dialog.PressCancel();

        public bool CodePanelVisible => _dialog.CodePanel.Visibility == Visibility.Visible;

        /// <summary>The QR code as a PNG data address, as the Web
        /// Controller's codes go to the page (WebControllerQr.cs).</summary>
        public string QrImagePng => BoxModel.Png.DataUrl(_dialog.QrImage.Source as BitmapSource);
        public string OpenTextText => _dialog.OpenText.Text ?? "";
        public bool TypedPanelVisible => _dialog.TypedPanel.Visibility == Visibility.Visible;
        public string CodeDigits => _dialog.CodeDigits.ItemsSource as string ?? "";
        public string UntilTextText => _dialog.UntilText.Text ?? "";
        public bool StateTextVisible => _dialog.StateText.Visibility == Visibility.Visible;
        public string StateTextText => _dialog.StateText.Text ?? "";
        public object CancelButtonContent => _dialog.CancelButton.Content;
    }
}
