// The part of PadForge's UI pass that feeds the pad page's Sticks and Triggers
// sections, for the box's one slot. PadForge's UpdatePadMirrors
// (InputService.cs 3230-3364) runs on each pass of the 33 ms UI timer and
// mirrors the engine's outputs into every pad's view model. Only the branch
// the box's Xbox slot takes is kept, the one that reads a device's own state:
// a gamepad slot with a device selected, on the pad page (3283-3319).
using System;
using PadForge.Common.Input;
using PadForge.ViewModels;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>InputService.cs 3238-3240 and 3362: the scope that marks
        /// the writes as display state, not settings. Inside it, 3299-3318:
        /// the selected device's sticks from its own InputState and its
        /// triggers through its own mapping rows
        /// (BuildPerDeviceSticksFromInputState, 23328-23409), into the
        /// sections' items (PadViewModel.UpdateDeviceState, PadViewModel.cs
        /// 9205-9288). PadForge's other branches read the engine's outputs,
        /// and the box's Xbox slot with its device selected takes none of
        /// them: the Keyboard + Mouse slot's (3285-3296), the raw surface's
        /// (3303-3304, 3321-3327) and the slot with no device selected
        /// (3328-3331).</summary>
        internal void MirrorSelectedDevice(PadViewModel padVm)
        {
            bool suppress = padVm.SuppressSettingsDirty;
            padVm.SuppressSettingsDirty = true;
            try
            {
                var selected = padVm.SelectedMappedDevice;
                if (selected != null && selected.InstanceGuid != Guid.Empty)
                {
                    var us = SettingsManager.FindSettingByInstanceGuidAndSlot(selected.InstanceGuid, padVm.PadIndex);
                    padVm.UpdateDeviceState(BuildPerDeviceSticksFromInputState(selected.InstanceGuid, us));
                }
            }
            finally { padVm.SuppressSettingsDirty = suppress; }
        }
    }
}
