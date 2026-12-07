// SettingsService's state and constructor, which the tier-1 writers
// (SettingsService.PushUiExtraSources.cs, SettingsService.UpdatePadSettings.cs
// and SettingsService.WritePadSettings.cs, copied by lines.json) read through
// _mainVm, and the mark the edit wiring calls. The mark's timer is
// BoxModel.SettingsPush (SettingsPush.cs).
using System;
using PadForge.ViewModels;

namespace PadForge.Services
{
    public partial class SettingsService
    {
        // SettingsService.cs 48.
        private readonly MainViewModel _mainVm;

        // SettingsService.cs 153-155 and 167, copied unchanged. Lines 156-166
        // hook the motion rows' backfill (AfterMappingSetsRefreshed,
        // EnsureMotionRowsForAllSlots) and the dashboard's service toggles
        // (_mainVm.Dashboard, OnDashboardServiceToggleChanged), which the
        // model does not have.
        public SettingsService(MainViewModel mainVm)
        {
            _mainVm = mainVm ?? throw new ArgumentNullException(nameof(mainVm));
        }

        /// <summary>The box's tier-1 timer for this service, set by the
        /// SettingsPush that made it.</summary>
        internal BoxModel.SettingsPush Push;

        /// <summary>SettingsService.cs 7038. PadForge's mark
        /// (MarkDirtyCore, 7064-7090, then MarkDirtyOnUiThread, 7102-7172)
        /// starts a WPF DispatcherTimer, which the box does not have. The box
        /// keeps that timer in SettingsPush, so the mark goes there.</summary>
        public void MarkDirty() => Push?.MarkDirty();
    }
}
