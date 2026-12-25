// Map Key Lights on the box (#557): the dialog the Devices page's Map Key
// Lights opens for the selected device (lines.json
// DevicesPage.MapKeyLights.cs), which runs by its own lines (lines.json
// MapKeyLightsDialog.Values.cs) and its view model, which compiles whole
// (closure.txt). The page shows the dialog. This file holds the dialog the
// Devices page has open, which the page reads, the picture the dialog
// shows, what NoteText holds as the page reads it, the page's ways into the
// dialog's handlers, the keys the page sends in place of the window's key
// messages, and the step that opens it.
//
// Each name the dialog learns or forgets goes through LearnedKeyMaps, whose
// Changed runs InputService's handler, which saves the settings
// (InputService.cs 1055 and 11660), and each lighting backend's, which
// publishes the device's lights again with the names. The view model follows
// that publishing (MapKeyLightsViewModel.cs 36 and 237-256).
using System;
using System.ComponentModel;
using System.Linq;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class DevicesViewModel
    {
        Views.MapKeyLightsDialog _mapKeyLightsDialog;

        /// <summary>The Map Key Lights dialog the Devices page has open,
        /// which the page shows, or null while none is open. PadForge's
        /// Devices page shows it with ShowDialog (DevicesPage.xaml.cs
        /// 1083).</summary>
        public Views.MapKeyLightsDialog MapKeyLightsDialog
        {
            get => _mapKeyLightsDialog;
            internal set => SetProperty(ref _mapKeyLightsDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>ShowDialog for the Map Key Lights dialog (1081). The
        /// dialog shows with its picture, and then the page shows it from the
        /// Devices view model. When it closes, its Closed runs, as in WPF,
        /// where the close raises Closed before ShowDialog returns (Window.cs
        /// 4391-4395 and 4560): first the dialog's own, which disposes the
        /// view model and so ends the probe (MapKeyLightsDialog.xaml.cs 46,
        /// MapKeyLightsViewModel.cs 272-278), then the box's, which lets the
        /// picture go, as PadForge's picture lets go when it leaves the tree
        /// (KeyLightsView.cs 163-168 and 198-206). No line of the handler
        /// follows ShowDialog. WPF's ShowDialog turns off the program's other
        /// windows, so a second cannot open while one is up.</summary>
        void ShowMapKeyLightsDialog(MapKeyLightsDialog dialog)
        {
            var vm = DataContext as ViewModels.DevicesViewModel;
            if (vm == null || vm.MapKeyLightsDialog != null)
            {
                dialog.Discard();
                return;
            }
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                dialog.Picture?.Detach();
                if (ReferenceEquals(vm.MapKeyLightsDialog, dialog)) vm.MapKeyLightsDialog = null;
            };
            dialog.ShowAsDialog();
            dialog.Showing();
            dialog.Heard();
            vm.MapKeyLightsDialog = dialog;
        }

        /// <summary>Map Key Lights (DevicesPage.xaml 2790-2792), a page
        /// call.</summary>
        internal void MapKeyLights() => MapKeyLights_Click(this, new RoutedEventArgs());
    }

    public partial class MapKeyLightsDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.MapKeyLights.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Model", "Picture", "NoteTextText", "NoteTextVisible",
        };

        /// <summary>The view model's members the dialog's markup binds
        /// (MapKeyLightsDialog.xaml 46-49, 63-73 and 82-87), which the page
        /// reads. The view model raises each as it changes
        /// (MapKeyLightsViewModel.cs 258-270).</summary>
        internal static readonly string[] ModelMembers =
        {
            "DeviceName", "CanLearn", "IsListening", "Progress", "ProgressLead", "ProgressFirst", "ProgressMiddle",
            "ProgressSecond", "ProgressTail", "Status",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(MapKeyLightsDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it. Null until the
        // dialog is published.
        object[] _heard;

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => p.GetValue(this)).ToArray();

        /// <summary>Tells the page which of the dialog's members changed. It
        /// runs after each of the page's calls that can change them. It raises
        /// each member whose value differs from what the page last heard, as
        /// WPF sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387). Before the dialog is
        /// published it raises every member.</summary>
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
                if (Equals(_heard[i], now)) continue;
                _heard[i] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>The dialog's DataContext (43), which its markup binds:
        /// the device, the count, the step buttons' states and what to do
        /// now.</summary>
        public ViewModels.MapKeyLightsViewModel Model => _vm;

        /// <summary>The picture of the device's lights, the lit one in white
        /// (54-59), whose source is the view model (57). Made as the dialog
        /// shows and let go when it closes.</summary>
        public KeyLightsView Picture { get; private set; }

        /// <summary>The line an export or an import leaves (97-99, ShowNote
        /// 158-162).</summary>
        public string NoteTextText => NoteText.Text;

        /// <summary>Whether that line takes room: not while it says nothing
        /// (161).</summary>
        public bool NoteTextVisible => NoteText.Visibility == Visibility.Visible;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>The picture, made as the dialog shows.</summary>
        internal void Showing() => Picture ??= new KeyLightsView(_vm);

        /// <summary>A dialog nothing shows lets go of the lights it follows,
        /// as its close would (46).</summary>
        internal void Discard()
        {
            Shut = true;
            _vm.Dispose();
        }

        /// <summary>Start (62-64), which takes no click while the device has
        /// no key light to learn (63).</summary>
        internal void PressStart()
        {
            if (Shut || !_vm.CanLearn) return;
            StartButton_Click(null, new RoutedEventArgs());
        }

        /// <summary>Back, Skip, Forget and Stop (65-74), which take no click
        /// unless the dialog listens (65, 67, 70 and 73).</summary>
        internal void PressBack()
        {
            if (Shut || !_vm.IsListening) return;
            BackButton_Click(null, new RoutedEventArgs());
        }

        internal void PressSkip()
        {
            if (Shut || !_vm.IsListening) return;
            SkipButton_Click(null, new RoutedEventArgs());
        }

        internal void PressForget()
        {
            if (Shut || !_vm.IsListening) return;
            ForgetButton_Click(null, new RoutedEventArgs());
        }

        internal void PressStop()
        {
            if (Shut || !_vm.IsListening) return;
            StopButton_Click(null, new RoutedEventArgs());
        }

        /// <summary>Forget All (25-27).</summary>
        internal void PressForgetAll()
        {
            if (Shut) return;
            ForgetAllButton_Click(null, new RoutedEventArgs());
        }

        /// <summary>Export (21-22), whose save dialog the box answers with a
        /// file the page then saves (Transfers.cs, AnswerSave).</summary>
        internal void PressExport()
        {
            if (Shut) return;
            ExportButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Import (23-24), whose open dialog the box answers with
        /// the file the page sent (Transfers.cs, AnswerOpen), which goes once
        /// the lines have read it.</summary>
        internal void PressImport(string path)
        {
            try
            {
                if (Shut) return;
                using (BoxModel.Transfers.ArmOpen(path))
                    ImportButton_Click(null, new RoutedEventArgs());
            }
            finally
            {
                BoxModel.Transfers.Remove(path);
            }
            Changed();
        }

        /// <summary>Close, and Escape while the dialog does not listen, since
        /// Close is IsCancel (28-29): its Click closes the window (63), and
        /// the cancel WPF runs after the click then finds no dialog showing
        /// (Button.cs 247-276, Window.cs 3577-3583 and 4443).</summary>
        internal void PressClose()
        {
            if (Shut) return;
            CloseButton_Click(null, new RoutedEventArgs());
        }

        /// <summary>A key pressed while the dialog listens (OnPreviewKeyDown,
        /// 67-83): every key is the dialog's then (69-70), a repeat names
        /// nothing (72), Ctrl+Tab stops (74-78), and any other key names the
        /// lit light (82), by its scan key, as ScanKey reads a key message
        /// (KeyLightsView.cs 763-768), or by its key code where it has none
        /// (NameFrom, 96-102). The page drops the Left Ctrl AltGr sends
        /// ahead of its Right Alt, as IsAltGrLeftControl does (81,
        /// KeyLightsView.cs 733-745).</summary>
        internal void KeyDown(int scanKey, int vk, bool repeat, bool ctrl)
        {
            if (Shut || !_vm.IsListening || repeat) return;
            if (vk == VK_TAB && ctrl)
            {
                _vm.Stop();
                return;
            }
            NameFrom(scanKey, vk);
        }

        /// <summary>A key released while the dialog listens (OnPreviewKeyUp,
        /// 85-94): Print Screen names the light on its release, since Windows
        /// sends its release alone (91-93).</summary>
        internal void KeyUp(int scanKey, int vk)
        {
            if (Shut || !_vm.IsListening) return;
            if (vk == VK_SNAPSHOT) NameFrom(scanKey, vk);
        }
    }
}
