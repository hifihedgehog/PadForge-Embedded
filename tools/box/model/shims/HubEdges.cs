// Where the copied blocks reach PadForge's hub: methods of PadViewModel and
// InputService that the copied lines call but that belong to other parts of
// the pad page. Each is declared here with its PadForge line and does
// nothing, or throws where the model must never reach it. None of them
// writes a leaf item's state.
using System;
using PadForge.Common.Input;
using PadForge.Engine.Data;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        // Called at the end of RebuildMappings (PadViewModel.cs 3127-3140).
        /// <summary>PadViewModel.cs 6471: reloads the menu editor from the slot's MappingSet.</summary>
        private void ReloadMenus() { }
        /// <summary>PadViewModel.cs 7807: reloads the Bass Shakers group.</summary>
        private void ReloadRumbleAudio() { }
        /// <summary>PadViewModel.cs 8238: reloads the SOCD card.</summary>
        private void ReloadSocd() { }
        /// <summary>PadViewModel.cs 8094: reloads the Keep Awake card.</summary>
        private void ReloadKeepAwake() { }
        /// <summary>PadViewModel.cs 1668: filters the WPF pickers' collection views.</summary>
        private void ApplyMappingPickerFilter() { }

        // Called by OnExtendedConfigPropertyChanged (789, 795) and the
        // ProfileId setter's branch (459, 462).
        /// <summary>PadViewModel.cs 7409: the macro editor's button lettering.</summary>
        private void SyncMacroButtonStyle() { }
        /// <summary>PadViewModel.cs 7640: shows or hides the Bass Shakers group.</summary>
        private void RefreshRumbleAudioTabGate() { }
    }
}

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>InputService.cs 8214: loads one device's tuning into the
        /// whole pad page. LoadPadSettingToViewModel (8175) calls it for a
        /// device. The model reaches only its Guid.Empty path (8182-8189),
        /// through RefreshMappingsToViewModel (8163-8170).</summary>
        private static void LoadPadSettingIntoViewModel(PadViewModel padVm, PadSetting ps, Guid instanceGuid)
            => throw new NotSupportedException("LoadPadSettingIntoViewModel loads the hub.");

        /// <summary>InputService.cs 605, from the loop that wires each of the
        /// main window's pads (602-640): a rebuilt row set is loaded again from
        /// the slot's MappingSet and its pickers filled (OnMappingsRebuilt,
        /// 11334-11348, copied).</summary>
        internal void Wire(PadViewModel padVm)
        {
            padVm.MappingsRebuilt += OnMappingsRebuilt;
        }

        /// <summary>UpdatePadDeviceInfo's populated branch (InputService.cs
        /// 19178-19296) for one slot: the device list (19181-19223), the
        /// per-device configs made and pruned to the slot's devices
        /// (19229, 19234), the first device selected when none is
        /// (19251-19254) and the pickers filled for the selected device
        /// (19280-19285). PadForge selects through the SelectedMappedDevice
        /// setter, whose chain reloads the hub (PadViewModel.cs 1880-1928).
        /// SelectFirstMappedDevice takes the setter's bind of the device's
        /// config (1922) and none of the rest. The summary properties
        /// (19288-19295) and the commands (19298) are hub state and are not
        /// set.</summary>
        internal void FillSlotDevices(PadViewModel padVm)
        {
            var slotSettings = SettingsManager.UserSettings.FindByPadIndex(padVm.PadIndex);
            SyncMappedDevices(padVm.MappedDevices, BuildMappedDeviceInfos(slotSettings));
            padVm.EnsureDeviceSlotConfigsForMappedDevices();                                     // 19229
            padVm.PruneDeviceSlotConfigsToAssigned(slotSettings.Select(us => us.InstanceGuid));  // 19234
            padVm.SelectFirstMappedDevice();
            if (padVm.SelectedMappedDevice != null)
                PopulateAvailableInputs(padVm, FindUserDevice(padVm.SelectedMappedDevice.InstanceGuid));
        }

        /// <summary>The pickers' fill for the slot's selected device, the call
        /// an assign (19280-19285) and a rebuild (11344-11347) end with. Each
        /// fill makes new InputChoice objects and refills the slot's shared
        /// lists (9065-9301).</summary>
        internal void RefillPickers(PadViewModel padVm)
        {
            var ud = padVm.SelectedMappedDevice != null && padVm.SelectedMappedDevice.InstanceGuid != Guid.Empty
                ? FindUserDevice(padVm.SelectedMappedDevice.InstanceGuid) : null;
            PopulateAvailableInputs(padVm, ud);
        }
    }
}
