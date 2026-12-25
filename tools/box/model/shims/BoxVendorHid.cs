// The vendor collections of the box's HID devices. PadForge lists them with a
// SetupAPI walk of its own (VendorHidRuntime.cs 72-114 at bb59658c8). winshim's
// SetupAPI knows no HID interface, so on the box the walk came back empty and
// the HID++ worker, which plays rumble on Logitech's haptic mice and lights
// its mice, keyboards and receivers, asked no device (HidppBackend.cs 341 and
// 1451-1457).
//
// Windows gives each top-level collection of a device a path, a usage, report
// lengths and a reader's reports of its own. The kernel gives the device one
// hidraw node, and whoever reads it gets every collection's reports, each at
// its own length (drivers/hid/hidraw.c 570-596 at raspberrypi-linux c9052a6).
// So each vendor collection is listed here with its own usage and length under
// its node's path, and a collection's reader keeps the reports whose ID the
// collection declares. Two collections of one device then have one path, which
// is what PadForge looks for in a receiver's short collection and a keyboard's
// very long one (HidppUnits.cs 720-770, PathKey). model/lines.json puts the
// calls in VendorHidRuntime.cs. The rest of that file is PadForge's.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace PadForge.Common.Input
{
    internal static class BoxVendorHid
    {
        /// <summary>VendorHidRuntime.VendorPageMin (38).</summary>
        const ushort VendorPageMin = 0xFF00;

        /// <summary>One top-level collection: its usage, and the bits of each
        /// input report it declares by the report's ID, which is 0 for a
        /// device that numbers none.</summary>
        sealed class TopLevel
        {
            public ushort Page, Usage;
            public readonly Dictionary<byte, int> Bits = new();

            /// <summary>The longest input report with its ID byte, counted
            /// for a device without IDs too, as HidP_GetCaps gives it. 0 for
            /// a collection with none.</summary>
            public ushort Length => Bits.Count == 0 ? (ushort)0 : (ushort)(1 + (Bits.Values.Max() + 7) / 8);
        }

        /// <summary>VendorHidRuntime.Enumerate: the present vendor
        /// collections, or null when the nodes could not be listed. A
        /// collection with no input report is left out (Probe, 155-156), and
        /// so is a node that leaves while it is read. Nothing is kept between
        /// two walks, so a node's number that went to another device never
        /// answers for the first one.</summary>
        internal static List<VendorHidCollection> Enumerate()
        {
            var paths = BoxHidDevices.PresentPaths("vendor collections");
            if (paths == null) return null;
            var result = new List<VendorHidCollection>();
            foreach (string path in paths)
            {
                if (BoundaryHidWrite.HidIdOf(path) is not { } id) continue;
                foreach (var c in Collections(path))
                {
                    if (c.Page < VendorPageMin || c.Length == 0) continue;
                    result.Add(new VendorHidCollection
                    {
                        Path = path,
                        Key = VendorHidRuntime.MakeKey(id.Vendor, id.Product, c.Page, c.Usage),
                        Name = NameOf(path) ?? $"HID {id.Vendor:X4}:{id.Product:X4}",
                        VendorId = id.Vendor,
                        ProductId = id.Product,
                        UsagePage = c.Page,
                        Usage = c.Usage,
                        InputReportLength = c.Length,
                    });
                }
            }
            return result;
        }

        /// <summary>The IDs of the input reports a collection declares, and
        /// the length a read of its node takes: the longest report of any
        /// collection there, below which winshim refuses the read as Windows
        /// refuses one below the collection's own (winshim.c, ReadFile). Null
        /// and the collection's length when the descriptor cannot be read, so
        /// every report counts as its own.</summary>
        internal static HashSet<byte> ReportsOf(VendorHidCollection collection, out int length)
        {
            length = Math.Max(collection.InputReportLength, (ushort)1);
            HashSet<byte> ids = null;
            foreach (var c in Collections(collection.Path))
            {
                length = Math.Max(length, c.Length);
                if (c.Page == collection.UsagePage && c.Usage == collection.Usage)
                    (ids ??= new HashSet<byte>()).UnionWith(c.Bits.Keys);
            }
            return ids;
        }

        static string Folder(string path) => "/sys/class/hidraw/" + path.Substring("/dev/".Length) + "/device";

        /// <summary>The kernel's name for the device, its maker and product
        /// on USB, or null.</summary>
        static string NameOf(string path)
        {
            try
            {
                foreach (string line in File.ReadAllLines(Folder(path) + "/uevent"))
                    if (line.StartsWith("HID_NAME=", StringComparison.Ordinal) && line.Substring(9).Trim() is { Length: > 0 } name)
                        return name;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return null;
        }

        /// <summary>The top-level collections of a node's device, from the
        /// report descriptor the kernel's own drivers go by
        /// (report_descriptor_read, drivers/hid/hid-core.c at c9052a6). The
        /// attribute's size in sysfs is the most a descriptor may have, so it
        /// is read to its end and not to that size. Empty when it cannot be
        /// read.</summary>
        static List<TopLevel> Collections(string path)
        {
            try
            {
                using var file = new FileStream(Folder(path) + "/report_descriptor", FileMode.Open, FileAccess.Read,
                    FileShare.ReadWrite, bufferSize: 0);
                using var bytes = new MemoryStream();
                file.CopyTo(bytes);
                return Collections(bytes.ToArray());
            }
            catch (IOException) { return new List<TopLevel>(); }
            catch (UnauthorizedAccessException) { return new List<TopLevel>(); }
        }

        /// <summary>The top-level collections of a report descriptor. Items
        /// are read by HID 1.11, 6.2.2: page, size, count and ID are global
        /// and hold until set again, Push and Pop keep and give them back,
        /// and a usage with four bytes brings its own page. The usage is the
        /// last one named before the collection, as hidapi takes it (the SDL
        /// fork's src/hidapi/linux/hid.c 362-424 at 7bd9f13988).</summary>
        static List<TopLevel> Collections(byte[] d)
        {
            var found = new List<TopLevel>();
            var kept = new Stack<(ushort Page, int Size, int Count, byte Id)>();
            (ushort Page, int Size, int Count, byte Id) now = default;
            TopLevel open = null;
            uint usage = 0;
            bool ownPage = false;
            int depth = 0;
            for (int i = 0; i < d.Length;)
            {
                bool isLong = d[i] == 0xFE;
                if (isLong && i + 1 >= d.Length) break;
                int size = isLong ? 2 + d[i + 1] : (d[i] & 3) == 3 ? 4 : d[i] & 3;
                if (i + 1 + size > d.Length) break;
                int tag = isLong ? -1 : d[i] & 0xFC;
                uint value = 0;
                if (!isLong) for (int k = 0; k < size; k++) value |= (uint)d[i + 1 + k] << (8 * k);
                i += 1 + size;
                switch (tag)
                {
                    case 0x04: now.Page = (ushort)value; break;
                    case 0x74: now.Size = (int)value; break;
                    case 0x94: now.Count = (int)value; break;
                    case 0x84: now.Id = (byte)value; break;
                    case 0xA4: kept.Push(now); break;
                    case 0xB4: if (kept.Count > 0) now = kept.Pop(); break;
                    case 0x08 when depth == 0: usage = value; ownPage = size == 4; break;
                    case 0xA0:
                        if (depth++ == 0)
                            open = new TopLevel { Page = ownPage ? (ushort)(usage >> 16) : now.Page, Usage = (ushort)usage };
                        break;
                    case 0x80 when depth > 0:
                        open.Bits[now.Id] = open.Bits.GetValueOrDefault(now.Id) + now.Size * now.Count;
                        break;
                    case 0xC0 when depth > 0:
                        if (--depth > 0) break;
                        found.Add(open);
                        usage = 0;
                        ownPage = false;
                        break;
                }
            }
            return found;
        }
    }
}
