// The InputService member the tier-1 push reads that the model did not have:
// the profile swap's stale flag, InputService.cs 381-398, copied unchanged
// between a pragma pair that silences the never-assigned warning.
// PushUiExtraSourcesIntoSlotMappingSetsCore (SettingsService.cs 1149),
// WritePadSettingsFromViewModels (6228), LegacyBaseMappingProjection.Write
// (LegacyBaseMappingProjection.cs 16) and MainWindow's edit wiring
// (MainWindow.xaml.cs 7701, 7861, 7923 and 7931) read it. PadForge sets it
// only inside ApplyProfile (InputService.cs 21890-22453) and
// ApplyDefaultProfile (22823-22844), which the model does not have, so here
// it stays false.
namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>True while a caller has swapped the domain mapping
        /// sets but has not yet reconciled the ViewModels against them
        /// (ApplyProfile's window). NO ONE may push the ViewModels into the
        /// domain during that window: they still describe the OUTGOING
        /// profile and would overwrite the incoming one (round eleven).
        ///
        /// <para>Read by <see cref="SettingsService.PushUiExtraSourcesIntoSlotMappingSets"/>
        /// itself, not by each caller. It was a private field guarding ONE of
        /// the four call sites, the adoption drain, while the push that
        /// actually fires inside ApplyProfile went through
        /// OnSelectedDeviceChanged, which UpdatePadDeviceInfo raises when it
        /// rebuilds the pad device lists mid-swap. That push recreated the
        /// MappingSet ApplyProfile had just nulled and refilled it from the
        /// outgoing profile's grid, so an authored-empty profile came up
        /// owning the previous profile's rows and a revert to default came
        /// back on the other profile's device. Static and UI-thread-only for
        /// the same reason as <see cref="SuppressMappingEditPush"/>.</para></summary>
#pragma warning disable CS0649 // Assigned only by the profile swaps named above.
        internal static bool VmMappingsStale;
#pragma warning restore CS0649
    }
}
