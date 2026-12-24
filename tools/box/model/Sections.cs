// Each section's last tab, which the page reads to open a section where it
// was left, as PadForge's GoToSection does (PadPage.xaml.cs 2425-2433). The
// page draws the groups, so it decides which tabs show for the device
// (IsTabAvailable, 1562-1570), and it sets SelectedConfigTab as GoToTab
// does (2441-2448).
using System.Collections.Generic;
using System.Linq;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>The tab each section was last on, in section order
        /// (LastTabOfSection, PadViewModel.Sections.cs 242-243).</summary>
        public IReadOnlyList<int> LastTabsOfSections =>
            Enumerable.Range(0, SectionCount).Select(LastTabOfSection).ToArray();

        bool _lastTabsWired;

        /// <summary>Raises LastTabsOfSections whenever a section's last tab
        /// can have moved: on a new SelectedConfigTab (PadViewModel.cs
        /// 8604-8616 at bb59658c8), and on ResetSectionMemory (PadViewModel.Sections.cs
        /// 109-120), which always raises MacrosPartIndex (233-238). The
        /// tabs are display state, not a setting, so the change is raised
        /// inside the scope that keeps such writes from marking the settings
        /// dirty (PadViewModel.cs 70-75). Wires once.</summary>
        internal void WireLastTabs()
        {
            if (_lastTabsWired) return;
            _lastTabsWired = true;
            PropertyChanged += (_, e) =>
            {
                if (e.PropertyName is not (nameof(SelectedConfigTab) or nameof(MacrosPartIndex))) return;
                bool suppress = SuppressSettingsDirty;
                SuppressSettingsDirty = true;
                try { OnPropertyChanged(nameof(LastTabsOfSections)); }
                finally { SuppressSettingsDirty = suppress; }
            };
        }
    }
}
