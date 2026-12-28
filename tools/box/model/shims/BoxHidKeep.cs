// The kernel holds up every report that goes to any HID device by a hidraw
// node for 50 ms when a USB HID device is opened that nobody has open.
// usbhid_open sleeps that long (drivers/hid/usbhid/hid-core.c 724-731 at
// raspberrypi-linux c9052a6) inside the lock that hidraw_open holds for
// writing and hidraw_write takes for reading (drivers/hid/hidraw.c 174 and
// 294-323). An open on Windows holds up no other device. PadForge's HID++
// worker opens a Logitech receiver at every scan, 30 s apart, and closes it
// again when nothing behind it can be lit or rumbled (HidppBackend.cs
// 1511-1562), and its lighting workers ask a device that sleeps again every
// 5 s (HidLightingBackend.cs 124, RazerDirectBackend.cs 159). Each such open
// would leave a gap in the haptics that play in a controller's grips.
//
// So a USB node that one of them opened stays open until its device goes, by
// a handle nobody reads. hidraw keeps 64 reports for it and drops the rest
// (hidraw.c 570-596). A second open of the same device then does not sleep
// (hid_hw_open, drivers/hid/hid-core.c 2476-2495). While the handle is open
// the kernel gives the node's number to no other device (hidraw.c, drop_ref).
// model/lines.json puts Keep behind the two opens (HidReportChannel.cs 235
// and VendorHidRuntime.cs 249), and each list of the present nodes lets go of
// those that left (BoxHidDevices.PresentPaths).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Microsoft.Win32.SafeHandles;

namespace PadForge.Common.Input
{
    internal static class BoxHidKeep
    {
        static readonly Dictionary<string, SafeFileHandle> s_kept = new(StringComparer.Ordinal);

        /// <summary>How a node is opened. A check gives its own.</summary>
        internal static Func<string, SafeFileHandle> Open =
            node => File.OpenHandle(node, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);

        /// <summary>PadForge has the node of this path open, or a collection
        /// of it. Its caller's handle is open until this returns, so the path
        /// still names the same device.</summary>
        internal static void Keep(string path)
        {
            if (BoundaryHidWrite.NodeNameOf(path) is not string name || BoundaryHidWrite.BusOf(path) != BoundaryHidWrite.BUS_USB) return;
            string node = "/dev/" + name;
            lock (s_kept)
            {
                if (s_kept.ContainsKey(node)) return;
                try { s_kept[node] = Open(node); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        /// <summary>Lets go of every node that is not among the present
        /// ones.</summary>
        internal static void LetGo(HashSet<string> present)
        {
            lock (s_kept)
                foreach (string node in s_kept.Keys.Where(n => !present.Contains(n)).ToList())
                    if (s_kept.Remove(node, out var handle)) handle.Dispose();
        }
    }
}
