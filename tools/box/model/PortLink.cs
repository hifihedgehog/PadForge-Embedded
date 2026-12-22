using System.Reflection;
using HIDMaestro;
using PadForge.Common.Input;

namespace BoxModel
{
    /// <summary>The motor stop for a port whose link to the computer went
    /// down (IBoxPortLink.LinkDown). A real pad stops its motors when the
    /// computer resets, disconnects or suspends it, and the bridge's
    /// Supervisor stopped the real pad's motors on those lines and on the
    /// bridge's end (Supervisor.cs 196-206 and 413-424). PadForge sets a
    /// slot's four motor values to zero only when it tears the slot's virtual
    /// controller down (InputManager.Step5.VirtualDevices.cs 4232-4237), and
    /// HIDMaestro returns only its
    /// ports' outputs to zero on a reset (UsbipEmulatedDevice.Protocol.cs
    /// 81-101, HMPort.cs 358-363), which PadForge's handlers do not read
    /// (HMaestroVirtualController.cs 1703 and 1891). Without this, the slot
    /// keeps the last levels the computer sent, and PadForge keeps sending
    /// them to the real pad.
    ///
    /// <para>The stop sets the four motor values the teardown sets, the two
    /// main motors and the two trigger motors, on the pad PadForge's own
    /// output handlers write: the FeedbackPadIndex of the virtual controller
    /// presented on the port (HMaestroVirtualController.cs 1705 and 1905),
    /// which a slot reorder moves with the controller (RetargetToPad,
    /// 808-811). The inbound rumble pack, force feedback effects and lights
    /// keep what the computer sent last.</para></summary>
    public static class PortLink
    {
        // PadForge's virtual controller keeps its HIDMaestro controller in a
        // private field (HMaestroVirtualController.cs 27), and the box adds
        // nothing to PadForge's class.
        private static readonly FieldInfo s_controller = typeof(HMaestroVirtualController)
            .GetField("_controller", BindingFlags.Instance | BindingFlags.NonPublic);

        /// <summary>Throws when the field the stop reads is gone or changed
        /// its type, so a PadForge pin that renames it stops the box at its
        /// start and not at the first stop.</summary>
        public static void Check()
        {
            if (s_controller == null || s_controller.FieldType != typeof(HMController))
                throw new MissingFieldException(nameof(HMaestroVirtualController), "_controller");
        }

        /// <summary>Sets the motor values of the pad presented on
        /// <paramref name="port"/> to zero. Returns the pad, or -1 when the
        /// port holds no controller yet or no virtual controller holds
        /// it.</summary>
        public static int StopMotors(InputManager engine, int port)
        {
            var target = PortDevice.ControllerOn(port);
            if (engine == null || target == null) return -1;
            var controllers = engine.GetVirtualControllers();
            for (int i = 0; i < controllers.Length; i++)
            {
                if (controllers[i] is not HMaestroVirtualController vc) continue;
                if (!ReferenceEquals(s_controller.GetValue(vc), target)) continue;
                int pad = vc.FeedbackPadIndex;
                var states = engine.VibrationStates;
                if (pad < 0 || pad >= states.Length || states[pad] == null) return -1;
                states[pad].LeftMotorSpeed = 0;
                states[pad].RightMotorSpeed = 0;
                states[pad].LeftTriggerMotorSpeed = 0;
                states[pad].RightTriggerMotorSpeed = 0;
                return pad;
            }
            return -1;
        }
    }
}
