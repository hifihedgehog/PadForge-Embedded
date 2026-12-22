// The core check's --wheel step: PadForge's whole path from SDL's list of
// devices to a wheel's own reports, without a page. The slot --wheel is given
// holds the wheel that --pad names. The step sets the Wheel group's properties
// as the page does and gives the slot a constant force that changes, as
// PadForge's Extended controller hands one on (Vibration). It prints what
// PadForge took the wheel for and the time of each step. What the wheel took is
// in the stand-in's own log (tools/linux-probe/uhid-wheel.py), which
// tools/linux-probe/wheel-check.py checks byte by byte.
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.ViewModels;

static class WheelCheck
{
    public static int Run(BoxModel.BoxCore core, MainViewModel vm, int slot, Guid guid)
    {
        void Wait(double seconds) => core.Pump(TimeSpan.FromSeconds(seconds));
        void Say(string text) => Console.WriteLine("WHEEL " + DateTime.Now.ToString("HH:mm:ss.fff") + " " + text);
        UserDevice wheel = null;
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var ud in SettingsManager.UserDevices.Items)
                if (ud.InstanceGuid == guid) wheel = ud;
        Say("force feedback state " + (wheel?.ForceFeedbackState != null) + ", rumble " + wheel?.Device?.HasRumble
            + ", haptic " + wheel?.Device?.HasHaptic + ", path " + wheel?.DevicePath);
        var pad = vm.Pads[slot];
        Wait(1);
        Say("range " + pad.WheelRotationRange + ", from " + pad.WheelRangeMinimum + " to " + pad.WheelRangeMaximum
            + ", auto-center " + pad.WheelAutoCenter);
        pad.WheelRotationRange = 540;
        Wait(0.5);
        Say("range 540");
        pad.WheelRpmLeds = true;
        Wait(0.5);
        pad.WheelRpmLeds = false;
        Wait(0.5);
        Say("shift lights on and off");
        foreach (int percent in new[] { 35, 0 })
        {
            pad.WheelAutoCenter = percent;
            Wait(0.5);
            Say("auto-center " + percent);
        }

        // A quarter of a turn of 32768 is full force along the steering axis
        // (Vibration.Direction), and the magnitude is of 10000.
        var force = core.Input.Engine.VibrationStates[slot];
        void Push(int magnitude)
        {
            force.EffectType = 1;
            force.Direction = 8192;
            force.DeviceGain = 255;
            force.SignedMagnitude = (short)magnitude;
            force.HasDirectionalData = magnitude != 0;
            Wait(0.4);
        }
        foreach (int level in new[] { 6000, 12000, 18000, -9000, -16000, 3000, 0 })
        {
            Push(level * 10000 / 32767);
            Say("force " + level + " of 32767");
        }
        pad.CenteringWheelTorqueNm = 4;
        pad.CenteringMode = 1;
        Wait(2);
        Say("Vehicle mode, " + pad.CenteringMode);
        pad.CenteringMode = 0;
        Wait(0.6);
        Say("Spring mode");
        // Still playing when the engine stops, which has to stop it.
        Push(3000);
        Say("force 3000 of 10000, held into the stop");
        return wheel?.ForceFeedbackState != null ? 0 : 7;
    }
}
