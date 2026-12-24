// The lists of a macro step's Device and Axis pickers, which PadForge's pad
// page fills from its code-behind (PadPage.xaml.cs 6469-6678 at bb59658c8): the devices
// assigned to the pad's slot, and the axes of the device the step picked.
// A lines.json slice, PadPage.SourcePickers.cs, copies the two handlers, the
// guard that holds the step's pair across a refill (6553-6582), the hook
// that refills on the step's changes (6584-6678) and AxisPickerItem
// (7034-7045). The page calls the handlers where PadForge's markup does, on
// each picker's Loaded and DropDownOpened (PadPage.xaml 14630-14631 and
// 14640-14641), through PageRoot.Macros.cs. This file holds what the
// handlers write in the ComboBox's place, the step's SourcePickers, and the
// pad's page that runs them.
//
// The page reaches a step's SourcePickers as a member of the step: the
// graph writes every public property of a view model, so it writes
// MacroAction.SourcePickers with the step, and the channel watches the
// holder, which raises its own change when a refill replaces a list. The
// step raises nothing for a refill, and MainWindow saves the settings on
// every change a step raises (WireMacroDirty, MainWindow.xaml.cs
// 8026-8037), so the holder is kept beside the step, in a table that holds
// it as long as the step lives. When a step leaves its macro, the channel's
// sweep forgets the step, its holder and what only the holder reached
// (Channel.cs, Sweep), and the table lets the holder go with the step.
using System.Collections;
using System.ComponentModel;
using System.Runtime.CompilerServices;

namespace PadForge.ViewModels
{
    /// <summary>
    /// What a step's two source pickers hold in PadForge: the ItemsSource
    /// each handler sets (PadPage.xaml.cs 6511, 6529, 6540 and 6550 at bb59658c8) and the
    /// Tag that keeps each picker's refill hook (6603-6604). A list is raised
    /// when its items differ from the last, so a refill that finds the same
    /// items sends nothing.
    /// </summary>
    public sealed class MacroSourcePickers : INotifyPropertyChanged
    {
        IEnumerable _devices, _axes;

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The Device picker's items: the slot's devices
        /// (UserDevice), shown by ResolvedName and picked by InstanceGuid
        /// (PadPage.xaml 14627-14628).</summary>
        public IEnumerable Devices { get => _devices; internal set => Take(ref _devices, value); }

        /// <summary>The Axis picker's items: the device's axes
        /// (AxisPickerItem), shown by DisplayName and picked by InputIndex
        /// (PadPage.xaml 14637-14638), or null when the step has no device
        /// or the device has no objects.</summary>
        public IEnumerable Axes { get => _axes; internal set => Take(ref _axes, value); }

        /// <summary>Each picker's Tag, which holds its refill hook.</summary>
        internal object DeviceTag, AxisTag;

        void Take(ref IEnumerable field, IEnumerable value, [CallerMemberName] string member = null)
        {
            if (Same(field, value)) return;
            field = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));
        }

        /// <summary>Whether two lists hold the same items in the same order:
        /// the same devices, or axes of the same index and name, since the
        /// handler makes a new AxisPickerItem for each axis on each refill
        /// (PadPage.xaml.cs 6744-6749).</summary>
        static bool Same(IEnumerable a, IEnumerable b)
        {
            if (ReferenceEquals(a, b)) return true;
            if (a == null || b == null) return false;
            var x = new System.Collections.Generic.List<object>();
            foreach (var o in a) x.Add(o);
            int i = 0;
            foreach (var o in b)
            {
                if (i >= x.Count || !SameItem(x[i], o)) return false;
                i++;
            }
            return i == x.Count;
        }

        static bool SameItem(object p, object q) => ReferenceEquals(p, q)
            || (p is PadForge.Views.AxisPickerItem s && q is PadForge.Views.AxisPickerItem t
                && s.InputIndex == t.InputIndex && s.DisplayName == t.DisplayName);
    }

    public partial class MacroAction
    {
        static readonly ConditionalWeakTable<MacroAction, MacroSourcePickers> s_sourcePickers = new();

        /// <summary>The step's source pickers, made on first use and kept as
        /// long as the step lives.</summary>
        [System.Xml.Serialization.XmlIgnore]
        public MacroSourcePickers SourcePickers => s_sourcePickers.GetValue(this, _ => new MacroSourcePickers());
    }

    public partial class PadViewModel
    {
        /// <summary>The pad's own page (WireSelectedDeviceCaps), which runs
        /// the pickers' handlers for the pad's steps, as PadForge's page runs
        /// them for the pad it shows. Null until the sidebar lists the
        /// pad.</summary>
        internal PadForge.Views.PadPage SourcePickersPage => _deviceFactsPage;
    }
}
