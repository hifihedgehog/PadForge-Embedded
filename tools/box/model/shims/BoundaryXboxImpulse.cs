// XboxImpulseHidWriter.cs stays out of the box for its Windows calls, and this
// file takes its place with the same members PadForge's code calls.
using PadForge.Engine;
using PadForge.Engine.Data;

namespace PadForge.Common.Input
{
    /// <summary>XboxImpulseHidWriter.cs, replaced. On Windows PadForge writes
    /// an Xbox One or Series pad's motors itself, X1nput's 9-byte report to
    /// the XUSB interface that serves the pad's XInput slot, and never calls
    /// SDL's rumble for these pads (InputManager.Step2.UpdateInputStates.cs
    /// 993-1001 and 1571-1590). It finds the slot from SDL's "XInput#N" path
    /// (XboxImpulseHidWriter.cs 155-187 and 296-299). On the box SDL reads
    /// the pad through Linux's joystick driver, the pad's path is an evdev
    /// node such as /dev/input/event6, and the pad's kernel driver, xpad,
    /// holds its USB interface. PadForge's writer finds no slot there and
    /// sends nothing.
    ///
    /// <para>Here the two main motors go to the pad through its device's own
    /// rumble call, the one SDL's branch of ApplyForceFeedback makes
    /// (ForceFeedbackState.cs 588-595): StopRumble at zero, else SetRumble
    /// with the 16-bit levels. That is SDL_RumbleJoystick, which takes SDL's
    /// joystick lock (SDL_joystick.c 3183-3227), so a call from the window's
    /// thread is safe beside the poll thread's. On Linux it plays an evdev
    /// FF_RUMBLE effect (SDL_sysjoystick.c 1628-1668), which xpad sends as
    /// the pad's GIP rumble command with both trigger motors at zero
    /// (xpad.c xpad_play_effect, XTYPE_XBOXONE). The trigger motors go to
    /// SDL's trigger rumble only when SDL says the pad has them, and Linux's
    /// joystick driver has no trigger rumble (SDL_sysjoystick.c 2793-2805).
    /// SdlDeviceWrapper holds a level past SDL's 65.5 s cap
    /// (RenewHeldRumble), which ApplyForceFeedback calls for this pad on
    /// every pass (InputManager.Step2.UpdateInputStates.cs 1050).</para>
    /// </summary>
    internal static class XboxImpulseHidWriter
    {
        /// <summary>PadForge's wait after a failed resolve, open or write
        /// (XboxImpulseHidWriter.cs 182). The box resolves and opens nothing,
        /// so nothing here waits it. UserEffectsDispatcher.cs 468 names it in
        /// a comment.</summary>
        internal const long FailedRetryCooldownMs = 1000;

        /// <summary>Sets the pad's motors. The levels are PadForge's 0-65535
        /// range, already scaled by the slot's gains, as PadForge hands them
        /// to its own writer. True when SDL took the main motors' level and,
        /// on a pad SDL gives trigger motors, the triggers' as well.
        /// <paramref name="force"/> skips PadForge's retry wait, which the
        /// box does not have.</summary>
        public static bool Write(
            UserDevice ud,
            ushort leftMotor16,
            ushort rightMotor16,
            ushort leftTrigger16,
            ushort rightTrigger16,
            bool force = false)
        {
            if (ud == null) return false;
            if (!XboxControllerIdentity.IsImpulseTriggerDevice(ud.VendorId, ud.ProdId))
                return false;
            var device = ud.Device;
            if (device == null) return false;
            bool mains = leftMotor16 == 0 && rightMotor16 == 0
                ? device.StopRumble()
                : device.SetRumble(leftMotor16, rightMotor16, uint.MaxValue);
            if (!device.HasRumbleTriggers) return mains;
            bool triggers = device.SetTriggerRumble(leftTrigger16, rightTrigger16, uint.MaxValue);
            return mains && triggers;
        }

        /// <summary>PadForge drops its cached interface handles when the
        /// device list changes (InputManager.Step1.UpdateDevices.cs 1724).
        /// The box caches none.</summary>
        internal static void InvalidateCachedTargets()
        {
        }
    }
}
