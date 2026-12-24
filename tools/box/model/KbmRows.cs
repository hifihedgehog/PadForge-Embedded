// The mapping rows a Keyboard + Mouse slot's table leaves out. PadForge
// filters the table's own view (ApplyMappingPickerFilter, PadViewModel.cs
// 1671-1765 at bb59658c8) by the surface mode and by what each half's device can send
// (RowMatchesSurface, 1617-1636). The page reads the whole of Mappings and
// filters it by the search and the scope, which are its own to know, so the
// box tells it which rows PadForge's rule leaves out, by their targets.
using System.Collections.Generic;
using System.Linq;
using PadForge.Common;
using PadForge.Engine;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>The targets of the rows the slot's surface mode and its
        /// keyboard and mouse leave out of the table, in the rows' order.
        /// Empty on any other slot type.</summary>
        public IReadOnlyList<string> KbmRowsLeftOut =>
            OutputType == VirtualControllerType.KeyboardMouse
                ? Mappings.Where(m => m != null && !RowMatchesSurface(m, "All", KbmConfig))
                    .Select(m => m.TargetSettingName).ToArray()
                : System.Array.Empty<string>();

        bool _kbmRowsWired;

        /// <summary>Raises KbmRowsLeftOut whenever it can have moved: on a
        /// surface mode or a device picked, loaded or applied, which all end
        /// in NotifyKbmSurfacesChanged (1115-1140), on a new KbmConfig, and
        /// once the rows are built again (MappingsRebuilt, 3142), which a new
        /// type ends in (253-345). It is what the table shows and no setting,
        /// so it is raised inside the scope that keeps such writes from
        /// marking the settings dirty (70-75). Wires once.</summary>
        internal void WireKbmRows()
        {
            if (_kbmRowsWired) return;
            _kbmRowsWired = true;
            PropertyChanged += (_, e) =>
            {
                if (e.PropertyName is nameof(KbmMouseCapabilities) or nameof(KbmConfig)) RaiseKbmRows();
            };
            MappingsRebuilt += (_, _) => RaiseKbmRows();
        }

        void RaiseKbmRows()
        {
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(KbmRowsLeftOut)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
