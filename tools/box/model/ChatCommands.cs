// Chat Commands on the box: the Twitch Chat row's words, which the Extras
// page's Manage Chat Commands opens (lines.json ExtrasPage.ChatCommands.cs),
// as the Devices page's does for the Twitch Chat row (lines.json
// DevicesPage.ChatCommands.cs), and which runs by its own lines (lines.json
// ChatCommandsDialog.Values.cs). The page shows the dialog. This file holds
// the dialog open, which the page reads, what the dialog's controls hold as
// the page reads them, the page's ways into its handlers, and the step that
// opens it.
//
// Each change the dialog makes goes through ChatCommandRegistry, whose
// RegistryChanged runs InputService's handler (InputService.cs 1047,
// InputService.TwitchChat.cs 209-235): it rebuilds the Twitch Chat row's
// objects and the pickers, and saves the settings.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Input;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        Views.ChatCommandsDialog _chatCommandsDialog;

        /// <summary>The chat commands dialog the Extras page or the Devices
        /// page has open, which the page shows, or null while none is open.
        /// PadForge's pages show it with ShowDialog (ExtrasPage.xaml.cs 195,
        /// DevicesPage.xaml.cs 1095).</summary>
        public Views.ChatCommandsDialog ChatCommandsDialog
        {
            get => _chatCommandsDialog;
            internal set => SetProperty(ref _chatCommandsDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class ExtrasPage
    {
        /// <summary>ShowDialog for the chat commands dialog (195), by the
        /// shared step (ChatCommandsDialog.ShowOn).</summary>
        void ShowChatCommandsDialog(ChatCommandsDialog dialog)
            => ChatCommandsDialog.ShowOn((ViewModels.DashboardViewModel)DataContext, dialog);

        /// <summary>Manage Chat Commands (ExtrasPage.xaml 1280-1283), a page
        /// call.</summary>
        internal void ManageChatCommands() => ManageChatCommands_Click(this, new RoutedEventArgs());
    }

    public partial class DevicesPage
    {
        /// <summary>The Dashboard the box shows the dialog from, which
        /// PageRoot.ChatCommands.cs gives the page it makes.</summary>
        internal ViewModels.DashboardViewModel ChatDashboard;

        /// <summary>ShowDialog for the chat commands dialog (1095), as the
        /// Extras page's.</summary>
        void ShowChatCommandsDialog(ChatCommandsDialog dialog) => ChatCommandsDialog.ShowOn(ChatDashboard, dialog);

        /// <summary>Manage Chat Commands (DevicesPage.xaml 2781-2783), a page
        /// call.</summary>
        internal void ManageChatCommands() => ManageChatCommands_Click(this, new RoutedEventArgs());
    }

    public partial class ChatCommandsDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>ShowDialog for a page's chat commands dialog
        /// (ExtrasPage.xaml.cs 195, DevicesPage.xaml.cs 1095). The dialog
        /// loads as ShowDialog shows it, so its Loaded line runs
        /// (ChatCommandsDialog.xaml.cs 35), and then the page shows it from
        /// the Dashboard. When it closes, its Closed runs, as in WPF, where
        /// the close raises Closed before ShowDialog returns (Window.cs
        /// 4391-4395 and 4560). No line of either handler follows
        /// ShowDialog. WPF's ShowDialog turns off the program's other
        /// windows, so a second cannot open while one is up.</summary>
        internal static void ShowOn(ViewModels.DashboardViewModel vm, ChatCommandsDialog dialog)
        {
            if (vm == null || vm.ChatCommandsDialog != null) return;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(vm.ChatCommandsDialog, dialog)) vm.ChatCommandsDialog = null;
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.ChatCommandsDialog = dialog;
        }

        /// <summary>The members the page reads, which PageRoot.ChatCommands.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "WordBoxText", "MessageTextText", "MessageTextVisible", "WordsBlockVisible", "WordListItems",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ChatCommandsDialog).GetProperty(n)).ToArray();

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
        /// changed. It runs after each of the page's calls on the dialog. It
        /// raises each member whose value differs from what the page last
        /// heard, as WPF sets a binding's target only when the value differs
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

        /// <summary>The Word box's text (38-43). The page sets it as the box
        /// is typed in, so Add and Enter read what was typed, as WPF's
        /// handlers read the box's Text (48).</summary>
        public string WordBoxText
        {
            get => WordBox.Text;
            set
            {
                if (Shut) return;
                WordBox.Text = value ?? string.Empty;
                Changed();
            }
        }

        /// <summary>The line under the Word box: the last add's result, or
        /// why the word cannot be one (51-52, Say 40-44).</summary>
        public string MessageTextText => MessageText.Text;

        /// <summary>Whether that line takes room: not while it says nothing
        /// (Say, 43).</summary>
        public bool MessageTextVisible => MessageText.Visibility == Visibility.Visible;

        /// <summary>The heading and the list, which show with one word at
        /// least (RefreshList, 122).</summary>
        public bool WordsBlockVisible => WordsBlock.Visibility == Visibility.Visible;

        /// <summary>The words, WordListBox's rows (RefreshList, 117-123):
        /// each with its word and the word as viewers type it (20-26).</summary>
        public IEnumerable WordListItems => WordListBox.ItemsSource;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>Whether a row is one of the list's rows, as only those
        /// take a click.</summary>
        bool Listed(WordRow row)
            => row != null && WordListBox.ItemsSource is IEnumerable rows && rows.Cast<object>().Contains(row);

        /// <summary>Add (44-46).</summary>
        internal void PressAdd()
        {
            if (Shut) return;
            AddButton_Click(AddBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Enter in the Word box (39), which WordBox_KeyDown takes
        /// as Add (108-115). The page sends no other key, since the handler
        /// acts on none.</summary>
        internal void PressEnter()
        {
            if (Shut) return;
            WordBox_KeyDown(WordBox, new KeyEventArgs(Key.Enter));
            Changed();
        }

        /// <summary>A row's Remove (70-72), whose Tag is the row's word.</summary>
        internal void PressRemove(WordRow row)
        {
            if (Shut || !Listed(row)) return;
            RemoveButton_Click(new FrameworkElement { Tag = row.Word }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Restore Usual Words (25-28).</summary>
        internal void PressRestore()
        {
            if (Shut) return;
            RestoreButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Close, and Escape, since Close is IsCancel and has no
        /// handler (29-30): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583).</summary>
        internal void PressClose()
        {
            if (!Shut) DialogResult = false;
        }
    }
}
