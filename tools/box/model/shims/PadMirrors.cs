// The part of PadForge's UI pass that mirrors the engine into the box's one
// slot. PadForge's UpdatePadMirrors (InputService.cs 3230-3364) runs on each
// pass of the 33 ms UI timer and mirrors the engine's outputs into every pad's
// view model. Two of its parts are kept: the slot's combined output and
// touchpad, which the pad's picture reads (3242, 3247 and 3257), and the
// branch the box's Xbox slot takes for the Sticks and Triggers sections, the
// one that reads a device's own state: a gamepad slot with a device selected,
// on the pad page (3283-3319).
using System;
using PadForge.Common.Input;
using PadForge.ViewModels;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>InputService.cs 3238-3240 and 3362: the scope that marks
        /// the writes as display state, not settings.
        /// <para>Inside it, 3242, 3247 and 3257: the slot's combined output
        /// and touchpad, read from the engine's arrays across threads as
        /// PadForge's UI thread reads its poll thread's, into the members the
        /// pad's picture binds (PadViewModel.UpdateFromEngineState and
        /// UpdateFromTouchpadState, PadViewModel.cs 9122-9198). PadForge also
        /// hands the first the selected device's vibration
        /// (SelectedDeviceVibrationStates, 3245), which Step 2 fills
        /// (InputManager.Step2.UpdateInputStates.cs 2301 and 2335) for the
        /// Rumble section's Motor Activity bars alone (PadViewModel.cs
        /// 9170-9180). The box's pass runs no Step 2, and the box's motors
        /// take the identity's rumble through the route (Rumble.cs), so the
        /// call passes none, and 9170-9180 are skipped. The raw motor bars
        /// (3253-3256) are the Rumble section's too.</para>
        /// <para>Then 3299-3318: the selected device's sticks from its own
        /// InputState and its triggers through its own mapping rows
        /// (BuildPerDeviceSticksFromInputState, 23328-23409), into the
        /// sections' items (PadViewModel.UpdateDeviceState, PadViewModel.cs
        /// 9205-9288).</para>
        /// <para>PadForge's other branches mirror state the box's Xbox slot
        /// does not have: the raw surface's (3260-3261, 3303-3304 and
        /// 3321-3327), the MIDI, Keyboard + Mouse and VR slots' (3264-3276
        /// and 3285-3296), and the slot with no device selected
        /// (3328-3331).</para></summary>
        internal void MirrorPad(PadViewModel padVm)
        {
            bool suppress = padVm.SuppressSettingsDirty;
            padVm.SuppressSettingsDirty = true;
            try
            {
                int i = padVm.PadIndex;
                var gp = _inputManager.CombinedOutputStates[i];
                padVm.UpdateFromEngineState(gp);
                padVm.UpdateFromTouchpadState(_inputManager.CombinedTouchpadStates[i]);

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
