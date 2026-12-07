// The model's PadViewModel constructor. PadForge's own (PadViewModel.cs
// 77-121) also hooks the profile catalog, the macros, the pipeline chips, the
// sound list and the hub's sections, none of which is compiled here. This one
// keeps the steps that build the leaf items, in PadForge's order: the slot
// index (79), the dirty hook (81), the Extended config hook (84), the list's
// columns (100) and the three rebuilds (108-110).
//
// The output type and profile are the values the OutputType and ProfileId
// setters (PadViewModel.cs 256-346, 358-496) leave on the slot, assigned to the
// fields the copied getters read. Those setters are not copied: they re-target
// the live virtual controller, reset the slot's tuning and rebuild the hub's
// sections.
using PadForge.Engine;

namespace PadForge.ViewModels
{
    public partial class PadViewModel : ViewModelBase
    {
        public PadViewModel(int padIndex, VirtualControllerType outputType, string profileId, ExtendedSlotConfig extended)
        {
            PadIndex = padIndex;
            PropertyChanged += (_, __) => { if (!SuppressSettingsDirty) SettingsSyncDirty = true; };
            _outputType = outputType;
            _profileId = profileId;
            _extendedConfig = extended ?? new ExtendedSlotConfig();
            _extendedConfig.PropertyChanged += OnExtendedConfigPropertyChanged;
            InitList();
            RebuildMappings();
            RebuildStickConfigs();
            RebuildTriggerConfigs();
            // The pad page's device facts (Tier1SelectedDeviceCaps.cs).
            WireSelectedDeviceCaps();
        }

        /// <summary>InputService.cs 19251-19254: the slot's first device is
        /// selected when none is. Assigned to the field the copied getter reads
        /// (PadViewModel.cs 1870, 1879), then the device's config bound as the
        /// setter binds it (1922), by the line the in-place identity nudge
        /// runs for the field (1967). The rest of the setter (1880-1928) is not
        /// copied: it reloads the device's tuning, audio and pointer groups.
        /// The setter's change runs the page's device facts again
        /// (PadPage.xaml.cs 4527-4535), and the field raises none, so they
        /// are worked out here.</summary>
        internal void SelectFirstMappedDevice()
        {
            if (_selectedMappedDevice == null && MappedDevices.Count > 0)
            {
                _selectedMappedDevice = MappedDevices[0];
                BindDeviceConfigForDevice(_selectedMappedDevice?.InstanceGuid ?? Guid.Empty);
                RefreshSelectedDeviceCaps();
            }
        }
    }
}
