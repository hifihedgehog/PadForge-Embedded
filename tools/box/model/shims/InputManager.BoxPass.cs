// One pass of PadForge's poll loop for the box's slot, from the device's
// published reading (Slot.Feed) to the frame handed to the slot's virtual
// controller: the slot's motion and battery as UpdateMotionSnapshots leaves
// them, PadForge's own Step 3 (UpdateOutputStates) and Step 4
// (CombineOutputStates), compiled whole, and the part of Step 5 that hands a
// HIDMaestro slot its frame. It is the composition the parity table of
// the test harness runs (Harness/Parity/InputManager.Parity.cs), whose
// frames matched PadForge's for every gamepad identity the box offers, with
// the slot's virtual controller built as that table's null-controller run
// builds it.
//
// The table's pass throws where PadForge would do more than is written here.
// The box asks first instead (BoxPassRefusal), on every pass, so a slot that
// needs more gets no frame from this pass at all, and the box sends it the
// route's frame in its place (Reader.cs).
using System;
using System.Diagnostics;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;

namespace PadForge.Common.Input
{
    public partial class InputManager
    {
        /// <summary>Why the pass does not run on the slot as it stands, or
        /// null when it does. Each test is one the parity table's pass makes
        /// before it goes on (InputManager.Parity.cs 115-122 and 147-153):
        /// button SOCD, which a set with a SocdMode and SocdPairs turns on
        /// (ResolveSlotSocd, Step5 279-291), Keep Controller Awake
        /// (ApplyKeepAwake, Step5 205), the frame gate above 1000 passes a
        /// second (EveryPassFrameGate.Engaged), a Motion Gyro or Motion
        /// Accel row (InputManager.cs 4126-4127) and a sourced motion axis
        /// row (4128 and 4133-4134). The rows are walked by index, as
        /// PadForge's poll thread walks a set the UI thread may change
        /// (InputManager.MotionRows.cs 106-111).</summary>
        internal string BoxPassRefusal(int padIndex)
        {
            if (EveryPassFrameGate.Engaged) return "the frame gate above 1000 passes a second is engaged";
            var ms = SettingsManager.SlotMappingSets[padIndex];
            if (ms == null) return null;
            if (!string.IsNullOrEmpty(ms.SocdMode) && !string.IsNullOrEmpty(ms.SocdPairs))
                return "the slot has button SOCD";
            if (ms.KeepAwakeEnabled) return "the slot keeps the controller awake";
            var rows = ms.Rows;
            if (rows != null)
            {
                int count = rows.Count;
                for (int i = 0; i < count && i < rows.Count; i++)
                {
                    var r = rows[i];
                    if (r != null && (r.Target == MappingSetMigrator.MotionGyroTarget
                        || r.Target == MappingSetMigrator.MotionAccelTarget))
                        return $"the slot has a {r.Target} row";
                }
            }
            if (HasSourcedMotionAxisRow(ms)) return "the slot has a sourced motion axis row";
            return null;
        }

        /// <summary>Runs the pass on a slot <see cref="BoxPassRefusal"/>
        /// passed. Returns the way Step 5 handed the frame over.</summary>
        internal string BoxPass(int padIndex, HMaestroVirtualController vc)
        {
            BoxMotionAndBattery(padIndex);
            UpdateOutputStates();
            CombineOutputStates();
            return BoxSubmit(padIndex, vc);
        }

        /// <summary>What UpdateMotionSnapshots leaves for a slot whose one
        /// device has no SDL device behind it and whose set has no motion
        /// row (InputManager.cs 4013-4175), as the parity table writes it
        /// (InputManager.Parity.cs 113-129). The battery walk passes over a
        /// device with no SDL device (line 4076), so the slot keeps "no
        /// reading": percent -1, not charging, no DualSense status bytes
        /// (lines 4061-4064 and 4095-4097). With no Motion Gyro or Motion
        /// Accel row both channels are empty (lines 4139-4144), joined with
        /// the pass's clock (lines 4034-4035, 4145 and 4177-4184).</summary>
        void BoxMotionAndBattery(int padIndex)
        {
            BatteryPercents[padIndex] = -1;
            BatteryCharging[padIndex] = false;
            Ds5StatusBytes[padIndex] = 0;
            long timestampUs = (long)(Stopwatch.GetTimestamp() * (1_000_000.0 / Stopwatch.Frequency));
            MotionSnapshots[padIndex] = new MotionSnapshot { HasMotion = false, TimestampUs = timestampUs };
        }

        /// <summary>Step 5's hand-over for a HIDMaestro slot
        /// (InputManager.Step5.VirtualDevices.cs 2390-2716) on an active slot
        /// with no problem recording running (lines 2307, 2332 and 2343), as
        /// the parity table writes it (InputManager.Parity.cs 145-278). A
        /// game mod's trigger threshold applies only while a mod holds one
        /// (GameModEffects.AnyHeld, false until a running mod publishes,
        /// GameModEffects.cs 130 and 351), and the box runs none.</summary>
        string BoxSubmit(int padIndex, HMaestroVirtualController vc)
        {
            // Line 2304.
            Span<byte> rawReportScratch = stackalloc byte[63];

            // Lines 2390-2393.
            if (SlotControllerTypes[padIndex] is VirtualControllerType.Extended
                    or VirtualControllerType.Nintendo
                && SlotRawHidSurface[padIndex])
            {
                var layout = SlotCustomLayouts[padIndex];
                // Line 2415.
                var rawOut = CombinedRawHidStates[padIndex];
                // Lines 2432-2465, with the frame due on every pass.
                var valvePacker = ValveReportPackers.ForProfile(vc.ProfileId);
                if (valvePacker != null)
                {
                    var valveFrame = new ReadOnlySpan<byte>(_deckReportScratch, 0, valvePacker.Size);
                    valvePacker.Pack(
                        rawOut,
                        CombinedTouchpadStates[padIndex],
                        MotionSnapshots[padIndex],
                        unchecked((uint)_deckFrameCounter++),
                        ValveReportPackers.MicrosNow(),
                        _deckReportScratch);
                    vc.SubmitRawReport(valveFrame);
                    return "valve packer";
                }
                // Lines 2471-2502.
                if (SInputReportPacker.IsSInputProfile(vc.ProfileId))
                {
                    int sinputPct = BatteryPercents[padIndex];
                    var sinputFrame = vc.RawFramesCarryReportId
                        ? new ReadOnlySpan<byte>(_sinputReportScratch, 0, SInputReportPacker.ReportSize)
                        : new ReadOnlySpan<byte>(_sinputReportScratch, 1, SInputReportPacker.ReportSize - 1);
                    SInputReportPacker.Pack(
                        rawOut,
                        CombinedTouchpadStates[padIndex],
                        MotionSnapshots[padIndex],
                        sinputPct,
                        BatteryCharging[padIndex],
                        ValveReportPackers.MicrosNow(),
                        _sinputReportScratch);
                    vc.SubmitRawReport(sinputFrame);
                    return "sinput packer";
                }
                // Lines 2507-2518.
                if (!vc.BuildsItsOwnReports && ExtendedReportPacker.NeedsRawReport(layout))
                {
                    int packedLen = ExtendedReportPacker.Pack(
                        rawOut, layout, _extendedReportScratch);
                    if (packedLen > 0)
                        vc.SubmitPackedExtendedReport(
                            new ReadOnlySpan<byte>(_extendedReportScratch, 0, packedLen));
                    return "extended packer";
                }
                // Lines 2519-2528.
                vc.SubmitRawHidState(
                    rawOut,
                    layout.Sticks,
                    layout.Triggers,
                    MotionSnapshots[padIndex]);
                return "raw";
            }

            // Lines 2543-2548.
            var gpOut = CombinedOutputStates[padIndex];
            if (SlotControllerTypes[padIndex] == VirtualControllerType.PlayStation
                && CombinedTouchpadStates[padIndex].Click)
            {
                gpOut.Buttons |= Gamepad.TOUCHPAD;
            }

            // Lines 2614-2615.
            int pctNow = BatteryPercents[padIndex];
            byte pctByte = pctNow < 0 ? (byte)100 : (byte)Math.Clamp(pctNow, 0, 100);

            string path;
            // Lines 2617-2647.
            if (SlotControllerTypes[padIndex] == VirtualControllerType.PlayStation)
            {
                path = "sony packer";
                if (SonyReportPackers.ForProfile(vc.ProfileId) == null)
                {
                    vc.SubmitGamepadState(
                        gpOut,
                        CombinedTouchpadStates[padIndex],
                        MotionSnapshots[padIndex],
                        pctByte,
                        BatteryCharging[padIndex],
                        CombinedPressureStates[padIndex]);
                    path = "sony state";
                }
            }
            else
            {
                vc.SubmitGamepadState(gpOut);
                path = "gamepad";
            }

            // Lines 2649-2716, with the frame due on every pass.
            if (SlotControllerTypes[padIndex] == VirtualControllerType.PlayStation)
            {
                var packer = SonyReportPackers.ForProfile(vc.ProfileId);
                if (packer != null)
                {
                    int pct = BatteryPercents[padIndex];
                    byte battery = pct < 0 ? (byte)100 : (byte)Math.Clamp(pct, 0, 100);
                    bool carriesStatusBytes = SonyReportPackers.IsDualSenseProfile(vc.ProfileId);
                    packer(
                        gpOut,
                        CombinedTouchpadStates[padIndex],
                        MotionSnapshots[padIndex],
                        battery,
                        BatteryCharging[padIndex],
                        unchecked((uint)_sonyFrameCounter++),
                        ValveReportPackers.MicrosNow(),
                        rawReportScratch);
                    if (carriesStatusBytes)
                        SonyReportPackers.ApplyDualSenseStatusBytes(
                            rawReportScratch, Ds5StatusBytes[padIndex]);
                    vc.SubmitRawReport(rawReportScratch);
                }
            }
            return path;
        }
    }
}
