// The keyboard and the mouse a Keyboard + Mouse slot presents while nothing
// is picked. PadForge's empty pick is Windows input (KbmSlotConfig.cs
// 174-177), which types through SendInput on the PC PadForge runs on
// (KeyboardMouseVirtualController.cs 10-14). Nothing typed on the box itself
// reaches a computer, so on the box the empty pick is a plain keyboard and a
// plain mouse, which it presents over USB as it presents a picked model. The
// saved pick stays empty, so a profile goes back to a PC unchanged, where it
// is Windows input again.
//
// The USB port holds only so many devices, and not every kind beside another.
// So the default models join it once the slot has something to send (Sends).
// Until then the slot is on Windows input, which makes no device, and a pad
// slot after it gets the port. A picked model is there at all times.
//
// PadForge asks what a half's device is in five places, and each asks here
// (lines.json): the devices Step 5 builds the slot with (DesiredKbmBuild,
// InputManager.Step5.VirtualDevices.cs 544-550), the rows a device can send
// (KbmSlotConfig.DeviceCanSend, 272-299), whether any half is on a device
// (UsesDevices, 262), and the two chip lists under the pickers
// (PadViewModel.cs 1183-1220 at bb59658c8).
//
// The two are models of HIDMaestro's catalog. Each is one HID interface with
// no report ID and no vendor collection, so a computer's own keyboard and
// mouse drivers take it. The HP keyboard sends every usage of the keyboard
// page, six keys at once, and has the lock lights. The ZOWIE mouse has the
// five buttons PadForge's rows name, 16-bit movement and a wheel. The two
// take 2 IN and 1 OUT endpoints of the port's 7 and 7. No model of the
// catalog that carries both halves over USB is plain: the DREVO BladeMaster
// TE and the two Corsairs have vendor collections, and one device for both
// would leave a mouse on a slot that drives the keyboard alone.
using System;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Engine.Data;

namespace BoxModel;

internal static class KbmDefaults
{
    /// <summary>HP USB Keyboard, 03F0:354A.</summary>
    internal const string KeyboardId = "hp-usb-keyboard";

    /// <summary>ZOWIE Gaming Mouse, 1AF3:0001.</summary>
    internal const string MouseId = "zowie-gaming-mouse";

    /// <summary>The keyboard a half on <paramref name="pick"/> types
    /// through.</summary>
    internal static string Keyboard(string pick) => string.IsNullOrEmpty(pick) ? KeyboardId : pick;

    /// <summary>The mouse a half on <paramref name="pick"/> points
    /// through.</summary>
    internal static string Mouse(string pick) => string.IsNullOrEmpty(pick) ? MouseId : pick;

    // PadForge reads its own index of a slot's rows again after as long
    // (BaseRowCacheRebuildMs, InputManager.Step3.MappingSetEval.cs 3301).
    private const long LookAgainMs = 250;

    private static readonly MappingSet[] s_set = new MappingSet[InputManager.MaxPads];
    private static readonly long[] s_lookedAt = new long[InputManager.MaxPads];
    private static readonly bool[] s_sends = new bool[InputManager.MaxPads];

    /// <summary>Whether a Keyboard + Mouse slot can send a key, a button or a
    /// movement: a row for one has a source, on any layer, or an assigned
    /// device's own settings hold such an entry, which PadForge reads where
    /// the slot has no row (MapInputToKbmRaw,
    /// InputManager.Step3.UpdateOutputStates.cs 3014-3056). Step 5 asks on
    /// every pass, so the answer is kept until the slot has another set of
    /// rows or <see cref="LookAgainMs"/> has gone by.</summary>
    internal static bool Sends(int slot)
    {
        var sets = SettingsManager.SlotMappingSets;
        if (slot < 0 || slot >= s_set.Length || sets == null || slot >= sets.Length) return true;
        var set = sets[slot];
        long now = Environment.TickCount64;
        if (!ReferenceEquals(s_set[slot], set) || now - s_lookedAt[slot] >= LookAgainMs)
        {
            s_sends[slot] = HasRow(set) || HasEntry(slot);
            s_lookedAt[slot] = now;
            s_set[slot] = set;
        }
        return s_sends[slot];
    }

    private static bool HasRow(MappingSet set)
    {
        var rows = set?.Rows;
        if (rows == null) return false;
        // A row can be added while the list is read. None is taken out of a
        // list in use (InputManager.Step3.MappingSetEval.cs 3303-3307).
        for (int i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (row?.Sources is { Count: > 0 } && row.Target is { } target && target.StartsWith("Kbm", StringComparison.Ordinal)) return true;
        }
        return false;
    }

    private static bool HasEntry(int slot)
    {
        var settings = SettingsManager.UserSettings;
        if (settings == null) return false;
        lock (settings.SyncRoot)
            foreach (var device in settings.Items)
                if (device?.MapTo == slot && device.GetPadSetting()?.KbmMappingEntries is { Length: > 0 }) return true;
        return false;
    }
}
