using System.Reflection;
using HIDMaestro;
using PadForge.Common.Input;

namespace BoxModel
{
    /// <summary>The motor stop for a port whose link to the computer went
    /// down (IBoxPortLink.LinkDown). A real pad stops its motors when the
    /// computer resets, disconnects or suspends it, so the box stops the real
    /// pad's motors then, and when the bridge ends while its port is plugged
    /// in (BoxGadget.LinkDown). PadForge clears a slot's feedback only when it
    /// tears the slot's virtual controller down
    /// (InputManager.Step5.VirtualDevices.cs 4228-4254 at bb59658c8), and HIDMaestro
    /// returns only its ports' outputs to zero on a reset
    /// (UsbipEmulatedDevice.Protocol.cs 81-101, HMPort.cs 358-363), which
    /// PadForge's handlers do not read (HMaestroVirtualController.cs 1703 and
    /// 1891). Without this, the slot keeps the last levels the computer sent,
    /// and PadForge keeps sending them to the real pad.
    ///
    /// <para>The stop sets what the teardown sets, on the pad PadForge's own
    /// output handlers write: the FeedbackPadIndex of the virtual controller
    /// presented on the port (HMaestroVirtualController.cs 1705 and 1905),
    /// which a slot reorder moves with the controller (RetargetToPads,
    /// 808-811). Those are the four motor values and the game's force, whose
    /// comment there says a slot kept the last constant or spring force on a
    /// real wheel without it (4238-4245). A Novint Falcon and any other force
    /// feedback device take that force too.</para>
    ///
    /// <para>The virtual controller lives on here, so two more things go that
    /// the teardown drops with it. The decoder forgets its effects through
    /// the Device Reset a computer sends (HMaestroFfbDecoder.cs 775-782), or
    /// the next report would bring the old force back. The last rumble
    /// packet, which feeds the Rumble Audio lane and the Rumble mapping
    /// source, reads as none (HMaestroVirtualController.cs 59 and 76, and
    /// InputManager.Step5.VirtualDevices.cs 157-163). The lights keep what
    /// the computer sent last.</para></summary>
    public static class PortLink
    {
        // PadForge's virtual controller keeps its HIDMaestro controller in a
        // private field (HMaestroVirtualController.cs 27), and the box adds
        // nothing to PadForge's class.
        private static readonly FieldInfo s_controller = typeof(HMaestroVirtualController)
            .GetField("_controller", BindingFlags.Instance | BindingFlags.NonPublic);

        // The same for its force feedback decoder (36), null for a profile
        // without force feedback, and its last rumble packet (59).
        private static readonly FieldInfo s_decoder = typeof(HMaestroVirtualController)
            .GetField("_ffbDecoder", BindingFlags.Instance | BindingFlags.NonPublic);
        private static readonly FieldInfo s_pack = typeof(HMaestroVirtualController)
            .GetField("_inboundRumblePack", BindingFlags.Instance | BindingFlags.NonPublic);

        /// <summary>Throws when a field the stop reads is gone or changed
        /// its type, so a PadForge pin that renames it stops the box at its
        /// start and not at the first stop.</summary>
        public static void Check()
        {
            if (s_controller == null || s_controller.FieldType != typeof(HMController))
                throw new MissingFieldException(nameof(HMaestroVirtualController), "_controller");
            if (s_decoder == null || s_decoder.FieldType != typeof(HMaestroFfbDecoder))
                throw new MissingFieldException(nameof(HMaestroVirtualController), "_ffbDecoder");
            if (s_pack == null || s_pack.FieldType != typeof(long))
                throw new MissingFieldException(nameof(HMaestroVirtualController), "_inboundRumblePack");
        }

        /// <summary>The HIDMaestro controller PadForge's virtual controller
        /// holds, or null.</summary>
        internal static HMController ControllerOf(HMaestroVirtualController vc) => (HMController)s_controller.GetValue(vc);

        /// <summary>Sets the motor values and the force of the pad presented
        /// on <paramref name="port"/> to zero. Returns the pad, or -1 when
        /// the port holds no controller yet or no virtual controller holds
        /// it.</summary>
        public static int StopMotors(InputManager engine, int port)
        {
            var target = PortDevice.ControllerOn(port);
            if (engine == null || target == null) return -1;
            var controllers = engine.GetVirtualControllers();
            for (int i = 0; i < controllers.Length; i++)
            {
                if (controllers[i] is not HMaestroVirtualController vc) continue;
                if (!ReferenceEquals(ControllerOf(vc), target)) continue;
                int pad = vc.FeedbackPadIndex;
                var states = engine.VibrationStates;
                if (pad < 0 || pad >= states.Length || states[pad] == null) return -1;
                Silence((HMaestroFfbDecoder)s_decoder.GetValue(vc), states[pad]);
                EndDeckRumble(vc, states[pad]);
                s_pack.SetValue(vc, 0L);
                return pad;
            }
            return -1;
        }

        /// <summary>Drops a decoder's effects and clears a slot's feedback as
        /// the teardown does (InputManager.Step5.VirtualDevices.cs 4243-4266).
        /// The decoder goes first, its report followed by its apply as
        /// PadForge's handler calls them (HMaestroVirtualController.cs
        /// 2201-2202). Both take the decoder's lock (HMaestroFfbDecoder.cs 211
        /// and 299), so a pass that was working out the old force has written
        /// it by then, and every later one finds none. The apply also brings
        /// to zero the motor pair the decoder keeps, which PadForge writes to
        /// the rumble packet on each pass (HMaestroVirtualController.cs
        /// 1002-1004). A pass that ran between the reset's mark and its lock
        /// would otherwise leave that pair at the old levels.</summary>
        internal static void Silence(HMaestroFfbDecoder decoder, PadForge.Engine.Vibration vib)
        {
            decoder?.OnHidOutput(HMaestroFfbDescriptor.OutputReportId.DeviceControl, DeviceReset);
            decoder?.Apply(vib);
            vib.LeftMotorSpeed = 0;
            vib.RightMotorSpeed = 0;
            vib.LeftTriggerMotorSpeed = 0;
            vib.RightTriggerMotorSpeed = 0;
            vib.HasDirectionalData = false;
            vib.HasConditionData = false;
            vib.EffectType = 0;
            vib.SignedMagnitude = 0;
            vib.Direction = 0;
            vib.Period = 0;
            vib.ConditionAxisCount = 0;
            vib.DeviceGain = 255;
        }

        /// <summary>Ends the rumble that the virtual Steam Deck keeps apart
        /// from its motors. A haptic plays over it and gives the motors back
        /// to it at its end (HMaestroVirtualController.cs 1857-1874), so
        /// motors at zero alone would turn again after a haptic. A rumble of
        /// zero clears it, and a haptic still playing ends with it.</summary>
        internal static void EndDeckRumble(HMaestroVirtualController vc, PadForge.Engine.Vibration vib)
            => vc.DecodeDeckFeature(DeckRumbleOff, vib);

        // A Deck's report of a game's rumble, at no strength on both sides
        // (HMaestroVirtualController.cs 1762-1765).
        private static ReadOnlySpan<byte> DeckRumbleOff => [0xEB, 9, 0, 0, 0, 0, 0, 0, 0];

        // The Device Control report's operation 4 (HMaestroFfbDecoder.cs 751).
        private static ReadOnlySpan<byte> DeviceReset => [4];
    }
}
