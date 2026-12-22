using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using PadForge.Common.Input;

namespace BoxModel
{
    /// <summary>Where a DualShock 3 or a Navigation controller is on the box.
    /// PadForge's Ds3DirectService finds one by the interface its WinUSB
    /// package registers (Ds3DirectService.cs 1745) and reads it through
    /// winusb.dll. Linux drives both with hid-sony, and the hidraw node beside
    /// its event node carries the pad's reports as the pad sent them, so the
    /// service gets the node's path (model/lines.json) and the shim answers
    /// its calls on it (winshim.c, winusb).</summary>
    internal static class Ds3Node
    {
        const ushort Sony = 0x054C;
        // R_OK (4) and W_OK (2) of access(2).
        const int ReadWrite = 6;

        [DllImport("libc")]
        static extern int access(string path, int mode);

        /// <summary>The node of the first pad with this product id, by the
        /// nodes' numbers, on a cable or over Bluetooth. Null when there is
        /// none. A node the box may not open is no pad of the user's: the
        /// controllers the box itself presents are such when they come back
        /// to it.</summary>
        internal static string Find(ushort product)
        {
            var numbers = new List<int>();
            try
            {
                foreach (string entry in Directory.GetFileSystemEntries("/sys/class/hidraw", "hidraw*"))
                    if (int.TryParse(Path.GetFileName(entry).AsSpan(6), out int number)) numbers.Add(number);
            }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            numbers.Sort();
            foreach (int number in numbers)
            {
                string node = "/dev/hidraw" + number;
                if (BoundaryHidWrite.HidIdOf(node) is { } id && id.Vendor == Sony && id.Product == product && access(node, ReadWrite) == 0)
                    return node;
            }
            return null;
        }
    }
}
