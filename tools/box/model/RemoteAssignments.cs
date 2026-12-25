// Remote Link's Assign Shared Devices window on the box. A paired PC's row
// on the Extras page offers it while that PC is online (ExtrasPage.xaml
// 1914-1916), and InputService opens a new window for each press
// (OnPeerAssignmentsRequested, InputService.cs 745-754). PadForge shows it
// with Show, beside its main window, which stays live. The window asks the
// other PC over the link's assignment channel and lists what it answers.
// It runs by PadForge's own lines (lines.json
// RemoteAssignmentsDialog.Values.cs). This file holds the windows the
// Dashboard shows, the Show that hands one to the page, what the window's
// controls hold as the page reads them, and the page's ways into its
// buttons, rows and boxes.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using System.Windows;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        /// <summary>The Assign Shared Devices windows up, oldest first, which
        /// the page shows over every page, the newest on top. PadForge opens
        /// a new one for each press (InputService.cs 745-754), so several
        /// can be up at once.</summary>
        public ObservableCollection<Views.RemoteAssignmentsDialog> RemoteAssignmentsDialogs { get; } = new();
    }
}

namespace PadForge.Views
{
    public partial class RemoteAssignmentsDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The Dashboard the box shows these windows on, set by the
        /// page root while the box serves pages (PageRoot.cs) and cleared
        /// when the box stops (CoreHost.Stop). While it is null, Show shows
        /// nothing.</summary>
        internal static ViewModels.DashboardViewModel Shows;

        /// <summary>WPF's Show (Window.cs 157-170) for this window. The window
        /// shows, so its Loaded lines run (RemoteAssignmentsDialog.xaml.cs
        /// 42) and start the first refresh, and the page shows it from the
        /// Dashboard. PadForge's main window stays live beside it. When the
        /// window closes, its own Closed lines (43) run first, then the page
        /// drops it.</summary>
        public new void Show()
        {
            var vm = Shows;
            if (vm == null) return;
            Closed += (_, _) => vm.RemoteAssignmentsDialogs.Remove(this);
            ShowBeside();
            Heard();
            vm.RemoteAssignmentsDialogs.Add(this);
        }

        /// <summary>Closes every window up, as PadForge's main window closes
        /// the windows it owns as it closes (Window.cs 4480-4495). The box
        /// runs it as it stops (CoreHost.Stop).</summary>
        internal static void CloseAll()
        {
            var vm = Shows;
            if (vm == null) return;
            foreach (var window in vm.RemoteAssignmentsDialogs.ToList()) window.Close();
        }

        /// <summary>The members the page reads, which
        /// PageRoot.RemoteAssignments.cs gives the channel as the window's
        /// only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "TitleText", "ControllersOnTextText", "DevicesFrameVisible", "DevicesItems", "DevicesSelectedIndex",
            "DevicesBoxIsEnabled", "ControllersBlockVisible", "ProfileTextText", "SlotsItems", "SlotsListIsEnabled",
            "RefreshButtonIsEnabled", "StatusTextText", "StatusTextVisible",
        };

        /// <summary>The rows' type, SlotChoice (29), which is private to the
        /// window, and the members of a row the page reads.</summary>
        internal static readonly Type SlotType = typeof(SlotChoice);

        internal static readonly string[] SlotMembers = { "Index", "Name", "Assigned", "Enabled" };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(RemoteAssignmentsDialog).GetProperty(n)).ToArray();

        /// <summary>The window's title, which names the other PC (37).</summary>
        public string TitleText => Title;

        /// <summary>The heading over the other PC's controllers, which names
        /// it too (38, XAML 46).</summary>
        public string ControllersOnTextText => ControllersOnText.Text;

        /// <summary>The devices' list in its frame, which shows once a refresh
        /// has found a device this PC shares (41 and 82, XAML 36-41).</summary>
        public bool DevicesFrameVisible => DevicesFrame.Visibility == Visibility.Visible;

        /// <summary>The devices this PC shares, the list's rows, each shown by
        /// its Name (79-80, XAML 38).</summary>
        public IEnumerable DevicesItems => DevicesBox.ItemsSource;

        /// <summary>The device picked, by its place in the list, or -1
        /// (81).</summary>
        public int DevicesSelectedIndex => DevicesBox.SelectedIndex;

        /// <summary>Whether the devices' list takes a pick: not while the
        /// window waits for the other PC (49).</summary>
        public bool DevicesBoxIsEnabled => DevicesBox.IsEnabled;

        /// <summary>The other PC's controllers under their heading, which show
        /// while its answer lists one at least (67, XAML 44-72).</summary>
        public bool ControllersBlockVisible => ControllersBlock.Visibility == Visibility.Visible;

        /// <summary>The profile the other PC has loaded, beside the heading
        /// (87, 101 and 111, XAML 47-48).</summary>
        public string ProfileTextText => ProfileText.Text;

        /// <summary>The other PC's controllers, the list's rows (66, XAML
        /// 52-69): each with its Index, its Name, whether the device drives
        /// it (Assigned) and whether its box takes a click (Enabled,
        /// 113).</summary>
        public IEnumerable SlotsItems => SlotsList.ItemsSource;

        /// <summary>Whether the controllers' boxes take a click: not while the
        /// window waits for the other PC (50).</summary>
        public bool SlotsListIsEnabled => SlotsList.IsEnabled;

        /// <summary>Whether Refresh takes a click: not while the window waits
        /// for the other PC (51).</summary>
        public bool RefreshButtonIsEnabled => RefreshButton.IsEnabled;

        /// <summary>The line under the lists (58, XAML 76-77).</summary>
        public string StatusTextText => StatusText.Text;

        /// <summary>Whether that line shows, which it does while it has words
        /// (59).</summary>
        public bool StatusTextVisible => StatusText.Visibility == Visibility.Visible;

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the window is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        // A list is the same while it holds the same objects. WPF makes the
        // rows again for each new ItemsSource (66 and 80), and a row of the
        // controllers is a record (29), which compares by its values, so an
        // answer whose rows equal the last ones must still reach the page,
        // where it puts back a box the user just clicked.
        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>(), ReferenceEqualityComparer.Instance)
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the window whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the window's controls hold
        /// changed. It runs after each of the page's calls on the window and
        /// from SetBusy, which starts and ends each refresh and each change,
        /// the end after the other PC's answer (lines.json
        /// RemoteAssignmentsDialog.Values.cs). It raises each member whose
        /// value differs from what the page last heard, as WPF sets a
        /// binding's target only when the value differs (DependencyObject.cs
        /// 1512, 3375-3387). Before the window is published it raises every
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

        // The page's calls on the window. A call that reaches it after it
        // closed does nothing, as a closed window takes no click (43 sets
        // _closed).

        /// <summary>A pick in the devices' list (37-40), by the row's place,
        /// which runs DeviceChanged (39 and 136-139). -1 lets the picked row
        /// go, as a press with Control on the picked row does (ListBox.cs
        /// 703-712), and DeviceChanged then finds no device (84-90). A pick
        /// of the row picked already changes nothing and asks nothing, as
        /// the selection stays (Selector.cs 1764-1771). A list that is
        /// collapsed or turned off takes no pick.</summary>
        internal void PickDevice(int index)
        {
            if (_closed || !DevicesFrameVisible || !DevicesBox.IsEnabled || index < -1) return;
            if (DevicesBox.ItemsSource is not IEnumerable rows || index >= rows.Cast<object>().Count()) return;
            DevicesBox.SelectedIndex = index;
            Changed();
        }

        /// <summary>A click on a controller's box (58-60), by the controller's
        /// Index. WPF turns the box over and then raises Click
        /// (ToggleButton.cs 245-249 and 323-335), so the box the handler
        /// reads (128-129) holds the opposite of the row's Assigned, which
        /// the box shows (58). A box that is turned off takes no click: all
        /// of them while the window waits (50), and a row's own while the
        /// other PC refuses that controller to the device and the device
        /// does not drive it (59 and 113).</summary>
        internal void PressAssignment(int index)
        {
            if (_closed || !ControllersBlockVisible || !SlotsList.IsEnabled || SlotsList.ItemsSource is not IEnumerable rows) return;
            var slot = rows.OfType<SlotChoice>().FirstOrDefault(s => s.Index == index);
            if (slot == null || !slot.Enabled) return;
            var check = new System.Windows.Controls.CheckBox { DataContext = slot, IsChecked = !slot.Assigned };
            AssignmentClicked(check, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Refresh (24-26): RefreshClicked (140). It takes no click
        /// while the window waits (51).</summary>
        internal void PressRefresh()
        {
            if (_closed || !RefreshButton.IsEnabled) return;
            RefreshClicked(RefreshButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Close (27-29), and Escape, since Close is IsCancel: WPF
        /// clicks it for the key, and CloseClicked (141) closes the window.
        /// The cancel WPF runs after a Cancel button's click acts only on a
        /// window shown with ShowDialog (Button.cs 247-276, Window.cs
        /// 3577-3583), which this one is not.</summary>
        internal void PressClose()
        {
            if (!_closed) CloseClicked(CloseButton, new RoutedEventArgs());
        }
    }
}
