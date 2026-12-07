// The InputService members the tier-1 push and its edit wiring reach that the
// model did not have.
//
// The profile swap's stale flag, InputService.cs 381-398, copied unchanged
// between a pragma pair that silences the never-assigned warning.
// PushUiExtraSourcesIntoSlotMappingSetsCore (SettingsService.cs 1149),
// WritePadSettingsFromViewModels (6228), LegacyBaseMappingProjection.Write
// (LegacyBaseMappingProjection.cs 16) and MainWindow's edit wiring
// (MainWindow.xaml.cs 7701, 7861, 7923 and 7931) read it. PadForge sets it
// only inside ApplyProfile (InputService.cs 21890-22453) and
// ApplyDefaultProfile (22823-22844), which the model does not have, so here
// it stays false.
//
// The two calls the device config's marks make (MainWindow.xaml.cs
// 1741-1742, 1747-1749), each with an empty body. A page edit reaches both,
// so neither may throw. What they drive, the audio capture and the Guide
// button LED writers, is the engine's side of the box.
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

        /// <summary>InputService.cs 12722: starts or stops the audio capture
        /// that audio rumble and the audio-driven lightbar modes share. The
        /// marks call it when AudioLightbarEnabled changes. The box captures
        /// no audio.</summary>
        internal void SyncAudioBassDetector() { }

        /// <summary>InputService.cs 5530: writes each device's Guide Button
        /// LED from its config (#209). The marks call it when GuideLedMode or
        /// GuideLedBrightness changes. The model writes to no device.</summary>
        internal void ApplyGuideLeds() { }
    }
}
