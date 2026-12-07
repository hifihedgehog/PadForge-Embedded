// The parts of PadForge's settings load (SettingsService.LoadFromFile,
// SettingsService.cs 275-529) that the box's load calls (Slot.Load): the
// device records' dedupe (402, 2035-2076), the orphan rule (503, 1005-1012)
// and the slots' MappingSets (516, 857-980, 1040-1106). Each block is
// copied unchanged from PadForge.App/Services/SettingsService.cs at bb59658c8.
using System;
using System.IO;
using System.Linq;
using System.Xml.Serialization;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.ViewModels;

namespace PadForge.Services
{
    public partial class SettingsService
    {
        /// <summary>The load's call (SettingsService.cs 516), for the box's
        /// load, as PadForge's own seam calls it (831-833).</summary>
        internal static void ReplayLoadOrMigrateSlotMappingSets(MappingSet[] persisted)
            => LoadOrMigrateSlotMappingSets(persisted);

// Lines 857-896 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>
        /// Phase 2A: load <see cref="MappingSet"/>s persisted in the XML
        /// when present; one-time-migrate from legacy <see cref="PadSetting"/>
        /// fields for slots whose XML had no MappingSet (or an empty one).
        /// Once a slot's MappingSet has been authored / loaded, it's the
        /// authoritative source for descriptors and the legacy fields stop
        /// being consulted on subsequent loads.
        /// </summary>
        private static void LoadOrMigrateSlotMappingSets(MappingSet[] persisted)
        {
            var sets = SettingsManager.SlotMappingSets;
            if (sets == null || sets.Length == 0) return;

            for (int slot = 0; slot < sets.Length; slot++)
            {
                MappingSet fromXml = (persisted != null && slot < persisted.Length)
                    ? persisted[slot]
                    : null;
                // Legacy raw-surface targets normalize to the current
                // "Raw*" grammar before any content decision.
                MappingSetMigrator.NormalizeRawSurfaceTargets(fromXml);

                // Content gate lives on the set itself (HasAuthoredContent:
                // rows, shift activators, menus, authoritative ownership,
                // rumble-audio config) so a new slot-scoped structure cannot
                // be silently discarded on restart the way the old inline
                // rows-only check deleted a menus-only slot's menu on every
                // launch (audit 2026-07-16).
                bool xmlHasContent = fromXml != null && fromXml.HasAuthoredContent;
                if (xmlHasContent)
                {
                    SanitizeMappingSet(fromXml, slot);
                    sets[slot] = fromXml;
                    continue;
                }

                // Initial migration from legacy fields.
                sets[slot] = BuildOneSlotFromLegacy(slot);
            }
        }

// Lines 898-980 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>
        /// In-place cleanup of a loaded MappingSet:
        /// 1. Deduplicates row Sources by (DeviceGuid, Descriptor, Invert,
        ///    HalfAxis, InvertOutput, Kind, GateDescriptor). Heals the
        ///    per-save accumulation bug from earlier multi-source builds.
        /// 2. Strips rows left with no sources, except empty motion rows
        ///    (they disable automatic DSU selection) and empty NoInherit
        ///    rows (they block layer fallback). Both are authored states.
        /// It does NOT drop a source because its device is not gamepad-class.
        /// That filter lived here once and clobbered legitimate cross-device
        /// rows, a keyboard key on ButtonA being the ordinary case, so it was
        /// removed. The one place a device-class gate still runs is the
        /// legacy migration in BuildOneSlotFromLegacy, which carries an
        /// IsGamepadEligible flag into MappingSetMigrator for gamepad-only
        /// targets.
        /// Internal for the PadForge.Tests dedup pins.
        /// </summary>
        internal static void SanitizeMappingSet(MappingSet ms, int slot)
        {
            if (ms?.Rows == null) return;

            // Cross-device mappings are intentional: a keyboard key
            // mapped to ButtonA legitimately stores as
            // {DeviceGuid=keyboard, Descriptor="Button N"}. The
            // earlier non-gamepad-on-gamepad-target filter dropped
            // those legitimate rows and clobbered the user's mappings.
            // Sanitize now only dedups true duplicates and strips empty
            // rows. Invert / HalfAxis / InvertOutput / Kind are part of
            // the key: two sources sharing a descriptor but differing in
            // a modifier are distinct reads (a half-axis scroll pair
            // differs only in Invert), and collapsing them dropped one
            // direction on reload. GateDescriptor (v18) joins them for
            // the same reason: a gated and an ungated read of one
            // descriptor (Steam's requires_click D-pad beside a plain
            // touch D-pad) are distinct sources, and the shorter key
            // deleted one of them on every load.
            foreach (var row in ms.Rows)
            {
                // Custom source positions are significant, including duplicates.
                if (row?.Sources == null || row.CombineMode == "Custom") continue;
                var seen = new HashSet<(string, string, bool, bool, bool, string, string, string, string, string, string,
                    string, string, string, string, string)>();
                int writeIdx = 0;
                for (int i = 0; i < row.Sources.Count; i++)
                {
                    var s = row.Sources[i];
                    if (s == null) continue;
                    // Gate2Descriptor (v26) joins the key for the same
                    // reason GateDescriptor did: two wedge sources sharing
                    // everything but the second AND companion are distinct
                    // reads, and the shorter key deleted one on every load.
                    // The parameter fields join the key because the
                    // descriptorless kinds are read through them and not through
                    // the descriptor, which they leave empty on purpose. Two
                    // incremental sources on one device therefore keyed
                    // identically, and the second was deleted on every load.
                    // Each key's controller joins it for the same reason: two
                    // sources stepping on the same keys of two controllers
                    // are two reads. So does the controller a kept input goes
                    // back to: two sources that part ways on the return to
                    // Direct are two sources. So does the device a mouse
                    // source's Steer input is read on.
                    var key = ((s.DeviceGuid ?? "").ToLowerInvariant(), s.Descriptor ?? "",
                        s.Invert, s.HalfAxis, s.InvertOutput, s.Kind ?? "", s.GateDescriptor ?? "",
                        s.Gate2Descriptor ?? "", s.ParamUp ?? "", s.ParamDown ?? "",
                        s.ParamModifier ?? "", s.ParamUpDeviceGuid?.ToLowerInvariant(),
                        s.ParamDownDeviceGuid?.ToLowerInvariant(),
                        s.ParamModifierDeviceGuid?.ToLowerInvariant(),
                        s.DescriptorDeviceGuid?.ToLowerInvariant(),
                        s.ParamTravelSteerDeviceGuid?.ToLowerInvariant());
                    if (!seen.Add(key)) continue;
                    row.Sources[writeIdx++] = s;
                }
                if (writeIdx < row.Sources.Count)
                    row.Sources.RemoveRange(writeIdx, row.Sources.Count - writeIdx);
            }

            // Empty motion rows disable automatic DSU selection. Empty
            // NoInherit rows block layer fallback. Both survive a reload.
            ms.Rows.RemoveAll(r => r == null
                || ((r.Sources == null || r.Sources.Count == 0) && !r.NoInherit
                    && !MappingSetMigrator.IsMotionTarget(r.Target)));
        }

// Lines 1005-1012 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>A UserSetting the legacy-orphan sweep may drop: parked
        /// off every slot AND carrying no settings object at all. A parked
        /// row WITH a PadSetting is what ApplyProfile creates for every
        /// device the incoming profile does not assign, and it holds that
        /// device's mappings, so it must survive a load (#404, discussion
        /// #395). Internal so the round-trip tests can pin both halves.</summary>
        internal static bool IsEmptyLegacyOrphan(UserSetting us)
            => us == null || (us.MapTo < 0 && us.GetPadSetting() == null);

// Lines 1040-1050 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>True for a device whose PadSetting may give sources to
        /// the gamepad-class rows of a set built from the legacy fields
        /// (<see cref="BuildOneSlotFromLegacy"/>): a gamepad, joystick, wheel,
        /// flight stick, first-person or supplemental device.</summary>
        internal static bool IsControllerClassDevice(UserDevice ud)
            => ud.CapType == InputDeviceType.Gamepad
            || ud.CapType == InputDeviceType.Joystick
            || ud.CapType == InputDeviceType.Driving
            || ud.CapType == InputDeviceType.Flight
            || ud.CapType == InputDeviceType.FirstPerson
            || ud.CapType == InputDeviceType.Supplemental;

// Lines 1052-1106 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        private static MappingSet BuildOneSlotFromLegacy(int slot)
        {
            UserSetting[] snapshot;
            lock (SettingsManager.UserSettings.SyncRoot)
            {
                snapshot = SettingsManager.UserSettings.Items.ToArray();
            }

            // Look up each device's CapType so the migrator can skip
            // emitting gamepad-target sources for keyboards / mice /
            // touchpads (whose auto-mapped stale gamepad descriptors
            // would pollute the per-VC MappingSet — an axis source
            // pointing at state.Axis[0] reads uninitialized 0 → bipolar
            // -1 → joystick stuck pointing left during evaluation).
            //
            // Joystick-class devices (DirectInput joysticks, arcade
            // sticks, throttles, racing wheels, flight sticks) ARE
            // legitimate gamepad-target contributors — they expose real
            // axes / buttons / POVs and the user explicitly authored
            // mappings on them. Excluding them was dropping arcade-stick
            // and joystick mappings during legacy migration. The
            // controller-class set mirrors DeviceService.AutoEnableHidingDefaults.
            UserDevice[] devSnapshot;
            lock (SettingsManager.UserDevices.SyncRoot)
            {
                devSnapshot = SettingsManager.UserDevices.Items.ToArray();
            }

            bool IsControllerClass(Guid g)
            {
                foreach (var ud in devSnapshot)
                {
                    if (ud != null && ud.InstanceGuid == g)
                        return IsControllerClassDevice(ud);
                }
                // Unknown device — be conservative and assume non-controller
                // so we don't pollute. The user can always re-record on
                // an actual controller.
                return false;
            }

            var devicesForSlot = new List<(string DeviceGuid, PadSetting PadSetting, bool IsGamepadEligible)>();
            foreach (var us in snapshot)
            {
                if (us == null || us.MapTo != slot) continue;
                var ps = us.GetPadSetting();
                if (ps == null) continue;
                devicesForSlot.Add((
                    us.InstanceGuid.ToString(),
                    ps,
                    IsControllerClass(us.InstanceGuid)));
            }

            return MappingSetMigrator.BuildFromLegacy(slot, devicesForSlot);
        }

// Lines 2035-2046 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>Richness score for duplicate-guid device-record
        /// resolution: capability objects beat a typed record, which
        /// beats a named one. An empty ghost scores 0.</summary>
        internal static int DeviceRecordRichness(Engine.Data.UserDevice d)
        {
            if (d == null) return -1;
            int score = 0;
            if (d.DeviceObjects != null && d.DeviceObjects.Length > 0) score += 4;
            if (d.CapType != 0) score += 2;
            if (!string.IsNullOrEmpty(d.InstanceName)) score += 1;
            return score;
        }

// Lines 2048-2076 of PadForge.App/Services/SettingsService.cs at bb59658c8, copied unchanged.
        /// <summary>Collapses duplicate-InstanceGuid device records to the
        /// richest one per guid (stable: earlier record wins ties).
        /// Guid.Empty records pass through untouched. Ghost duplicates of
        /// real records broke first-match lookups; see the load site.</summary>
        internal static System.Collections.Generic.List<Engine.Data.UserDevice> DedupeDevicesByGuid(
            System.Collections.Generic.IEnumerable<Engine.Data.UserDevice> devices, ref int dropped)
        {
            var result = new System.Collections.Generic.List<Engine.Data.UserDevice>();
            var byGuid = new System.Collections.Generic.Dictionary<System.Guid, int>();
            foreach (var ud in devices)
            {
                if (ud == null) continue;
                if (ud.InstanceGuid == System.Guid.Empty)
                {
                    result.Add(ud);
                    continue;
                }
                if (byGuid.TryGetValue(ud.InstanceGuid, out int at))
                {
                    dropped++;
                    if (DeviceRecordRichness(ud) > DeviceRecordRichness(result[at]))
                        result[at] = ud;
                    continue;
                }
                byGuid[ud.InstanceGuid] = result.Count;
                result.Add(ud);
            }
            return result;
        }
    }
}
