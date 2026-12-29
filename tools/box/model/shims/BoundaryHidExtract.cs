extern alias hmcore;

// HIDMaestro's device extractor, at the box's edge. Controller Presets lists
// the connected HID devices and makes a preset from one
// (ManageProfilesDialog.xaml.cs 264 and 351 at bb59658c8) through
// HMDeviceExtractor. On Windows that walks the HID interfaces with SetupAPI,
// opens each one, and builds a report descriptor back from the preparsed
// data, since hid.dll hands no program the device's own
// (HidDeviceEnumerator.cs 166-268 and HidDescriptorReconstructor.cs 36-413
// at HIDMaestro 7c4df7cd1). The kernel hands every program the descriptor in
// the HID device's report_descriptor attribute, so the box rebuilds nothing.
// Those are the bytes the kernel's own HID drivers and hidraw go by: the
// device's, or the corrected ones where a kernel driver corrects its device's
// (report_descriptor_read gives hdev->rdesc, drivers/hid/hid-core.c 2261-2277
// at raspberrypi-linux c9052a6, which hid_open_report sets from the driver's
// report_fixup). The box reads each device from sysfs and gives it to
// HIDMaestro's own next step, FromDevice, which makes the profile of a device
// read elsewhere (HMDeviceExtractor.cs 87-205). The profile's names, ids,
// kind, bus and device model are HIDMaestro's work from there on, and so is
// its JSON (266-310). Only the members PadForge's code calls are declared.
using System.Globalization;
using System.IO;
using HIDMaestro.Internal;
using PadForge.Common.Input;
using RealExtractor = hmcore::HIDMaestro.HMDeviceExtractor;

namespace HIDMaestro
{
    internal static class HMDeviceExtractor
    {
        const string HidrawClass = "/sys/class/hidraw";

        /// <summary>HMDeviceExtractor.ListDevices (HMDeviceExtractor.cs
        /// 45-58): one entry for each top-level collection of each HID device
        /// connected now, as Windows gives each collection an interface of its
        /// own. hidapi's Linux backend lists them the same way, a record for
        /// each collection of a node, all with the node's ids and strings (the
        /// SDL fork's src/hidapi/linux/hid.c 862-906 at 7bd9f13988). A device
        /// that leaves while it is read is left out, as one whose handle no
        /// longer opens is on Windows (HidDeviceEnumerator.cs 220-222). No
        /// node is opened, as Windows' listing asks for no access
        /// (220).</summary>
        public static IReadOnlyList<HMHidDeviceInfo> ListDevices()
        {
            var list = new List<HMHidDeviceInfo>();
            foreach (string path in Nodes())
                foreach (var raw in Read(path))
                    list.Add(new HMHidDeviceInfo(raw.VendorId, raw.ProductId, raw.VersionNumber,
                        raw.ProductString, raw.ManufacturerString, raw.SerialNumberString,
                        raw.TopLevelUsagePage, raw.TopLevelUsage, raw.InputReportByteLength, raw.DevicePath));
            return list;
        }

        /// <summary>HMDeviceExtractor.Extract (71-85): the device is read
        /// again and its profile made. One that is gone gets the same
        /// exception (80-81), whose message the dialog shows. A node's number
        /// goes to the next device once the first is gone (drivers/hid/hidraw.c
        /// 614-620 at raspberrypi-linux c9052a6), where a Windows path names
        /// one device, so the ids and the collection must still match
        /// too.</summary>
        public static HMProfile Extract(HMHidDeviceInfo device)
        {
            if (device is null) throw new ArgumentNullException(nameof(device));
            string node = NodeOf(device.DevicePath);
            // Before the read, so that a Bluetooth device that leaves between
            // the two is gone and does not read as a USB one.
            var bus = BusOf(node);
            foreach (var raw in Read(node))
                if (raw.DevicePath == device.DevicePath && raw.VendorId == device.VendorId && raw.ProductId == device.ProductId
                    && raw.TopLevelUsagePage == device.TopLevelUsagePage && raw.TopLevelUsage == device.TopLevelUsage)
                {
                    ReadPidPool(raw, node);
                    return RealExtractor.FromDevice(raw, bus);
                }
            throw new InvalidOperationException($"Device at path '{device.DevicePath}' is no longer connected.");
        }

        /// <summary>HidDeviceEnumerator.ReadPidPool (143-161), which Extract
        /// calls (83): a force feedback device says how many effects it holds,
        /// and its preset holds as many. HIDMaestro's own code asks, through
        /// the shim's CreateFileW and HidD_GetFeature. It gets the node's path,
        /// since a later collection's path is the node's with words of the
        /// box's own after it. No other device is opened.</summary>
        static void ReadPidPool(HidDeviceEnumerator.RawHidDevice raw, string node)
        {
            string path = raw.DevicePath;
            raw.DevicePath = node;
            try { HidDeviceEnumerator.ReadPidPool(raw); }
            finally { raw.DevicePath = path; }
        }

        public static string ToJson(HMProfile profile) => RealExtractor.ToJson(profile);

        /// <summary>The hidraw nodes there now, in the order of their
        /// numbers. None on a kernel with no hidraw. A listing that fails
        /// throws, and the dialog says why (ManageProfilesDialog.xaml.cs
        /// 279-284). It reads sysfs itself and not through
        /// BoxHidDevices.PresentPaths, which keeps a record for each walker
        /// and leaves a node that changed hands out of one of its walks, for
        /// the callers that cache what they read of a path.</summary>
        static IEnumerable<string> Nodes()
        {
            if (!Directory.Exists(HidrawClass)) return Array.Empty<string>();
            var numbers = new List<int>();
            foreach (string entry in Directory.EnumerateFileSystemEntries(HidrawClass))
            {
                string name = Path.GetFileName(entry);
                if (name.StartsWith("hidraw", StringComparison.Ordinal)
                    && int.TryParse(name.AsSpan(6), NumberStyles.None, CultureInfo.InvariantCulture, out int number))
                    numbers.Add(number);
            }
            numbers.Sort();
            return numbers.ConvertAll(n => "/dev/hidraw" + n);
        }

        /// <summary>What a listed device's path has after its node's, past the
        /// first collection: the collection's place among the node's, as
        /// Windows numbers them in a path from col01 on.</summary>
        const string Collection = "&col";

        static string NodeOf(string path)
        {
            int at = path.IndexOf(Collection, StringComparison.Ordinal);
            return at < 0 ? path : path.Substring(0, at);
        }

        /// <summary>What HidDeviceEnumerator.TryReadDevice (196-268) reads of
        /// a device, for each of the node's top-level collections: the ids
        /// from the HID device's uevent, and the release number and the two
        /// strings from the USB device above it, as hidapi reads them (hid.c
        /// 781-852) and as the shim's HidD calls answer them (winshim.c,
        /// hidraw_string_utf8 and hidraw_attributes). A device with no USB
        /// device above it has its uevent's name for a product and no
        /// manufacturer. A string the device does not give is null, for which
        /// FromDevice has its own words (131-135). The serial number and the
        /// input report's length stay empty, since neither PadForge nor
        /// FromDevice reads them (142-147). Empty for a device that is gone
        /// and for a descriptor with no collection, of which Windows would
        /// make no device.</summary>
        static List<HidDeviceEnumerator.RawHidDevice> Read(string path)
        {
            var found = new List<HidDeviceEnumerator.RawHidDevice>();
            if (BoundaryHidWrite.HidIdOf(path) is not { } id) return found;
            string folder = HidrawClass + "/" + path.Substring("/dev/".Length) + "/device";
            byte[] descriptor;
            string product, manufacturer = null;
            ushort version = 0;
            try
            {
                descriptor = Descriptor(folder + "/report_descriptor");
                string usb = id.Bus == BoundaryHidWrite.BUS_USB ? BoxHidDevices.UsbDeviceOf(path) : null;
                if (usb != null)
                {
                    product = Text(usb + "/product");
                    manufacturer = Text(usb + "/manufacturer");
                    ushort.TryParse(Text(usb + "/bcdDevice"), NumberStyles.AllowHexSpecifier,
                        CultureInfo.InvariantCulture, out version);
                }
                else
                {
                    product = null;
                    foreach (string line in File.ReadAllText(folder + "/uevent").Split('\n'))
                        if (line.StartsWith("HID_NAME=", StringComparison.Ordinal)) product = line.Substring(9);
                }
            }
            catch (IOException) { return found; }
            catch (UnauthorizedAccessException) { return found; }
            foreach (var part in Collections(descriptor))
                found.Add(new HidDeviceEnumerator.RawHidDevice
                {
                    DevicePath = found.Count == 0 ? path
                        : path + Collection + (found.Count + 1).ToString("x2", CultureInfo.InvariantCulture),
                    VendorId = id.Vendor,
                    ProductId = id.Product,
                    VersionNumber = version,
                    ProductString = string.IsNullOrEmpty(product) ? null : product,
                    ManufacturerString = string.IsNullOrEmpty(manufacturer) ? null : manufacturer,
                    TopLevelUsagePage = part.Page,
                    TopLevelUsage = part.Usage,
                    ReconstructedDescriptor = part.Bytes,
                });
            return found;
        }

        /// <summary>The report_descriptor attribute's bytes. The size sysfs
        /// gives it is the most a descriptor may have (BIN_ATTR_RO with
        /// HID_MAX_DESCRIPTOR_SIZE, drivers/hid/hid-core.c at raspberrypi-linux
        /// c9052a6), and File.ReadAllBytes throws when a file ends before its
        /// size, so it is read to its end.</summary>
        internal static byte[] Descriptor(string file)
        {
            using var attribute = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, bufferSize: 0);
            using var bytes = new MemoryStream();
            attribute.CopyTo(bytes);
            return bytes.ToArray();
        }

        /// <summary>An attribute's text without the line end the kernel
        /// writes after it, or null when it is not there, as a USB device
        /// that names no product has no product attribute
        /// (drivers/usb/core/sysfs.c 829-846).</summary>
        static string Text(string file)
        {
            if (!File.Exists(file)) return null;
            string text = File.ReadAllText(file);
            return text.EndsWith('\n') ? text.Substring(0, text.Length - 1) : text;
        }

        /// <summary>HidDeviceEnumerator.BusOf (293-304): Bluetooth for a
        /// device on the kernel's Bluetooth bus, and USB for any other, since
        /// no profile tells those apart (306-310). The kernel's own classic
        /// Bluetooth HID hangs its device from the link to it, a device of the
        /// bluetooth subsystem (net/bluetooth/hidp/core.c 812), and that one
        /// is classic. BlueZ makes the others through uhid, classic and low
        /// energy alike, and sysfs does not tell which, so the transport stays
        /// unsaid and reads as HIDMaestro's default, classic (schema.json
        /// 73-76). The vendor ID's source is not in sysfs either and reads as
        /// the default, the USB-IF (77-80).</summary>
        static HidDeviceEnumerator.Bus BusOf(string path)
            => BoundaryHidWrite.BusOf(path) == BoundaryHidWrite.BUS_BLUETOOTH
                ? new HidDeviceEnumerator.Bus("bluetooth", BoxHidDevices.HasBluetoothAbove(path) ? "classic" : null, null)
                : HidDeviceEnumerator.Bus.Usb;

        /// <summary>One top-level collection: its usage and the descriptor of
        /// a device that holds it alone.</summary>
        internal readonly record struct TopLevel(ushort Page, ushort Usage, byte[] Bytes);

        // Item prefixes without their two size bits (HID 1.11, 6.2.2, Main,
        // Global and Local Items): the main items, Push and Pop among the
        // global items, and the local items that name a usage.
        const int Input = 0x80, Output = 0x90, Feature = 0xB0, Begin = 0xA0, End = 0xC0;
        const int UsagePage = 0x04, Push = 0xA4, Pop = 0xB4;
        const int UsageItem = 0x08, UsageMinimum = 0x18, UsageMaximum = 0x28;

        /// <summary>A report descriptor's top-level collections in their
        /// order. Windows makes a device of each one, with the reports that
        /// collection declares. A descriptor with one collection comes back as
        /// it is, byte for byte. With more, each part is the collection's own
        /// items, from the end of the collection before it to its own End
        /// Collection. Global items stay in force from one collection to the
        /// next (HID 1.11, 6.2.2, Global Items), so a part begins with those
        /// its own items lean on and do not set again. The usage is the last one named
        /// before the collection, as hidapi takes it, under the usage page in
        /// force there, or the one in its own upper half when it has four
        /// bytes (hid.c 362-424). Empty for a descriptor that breaks off
        /// inside an item or a collection, to which the kernel binds no HID
        /// driver (hid_open_report, drivers/hid/hid-core.c 1344-1382).</summary>
        internal static List<TopLevel> Collections(byte[] d)
        {
            var parts = new List<TopLevel>();
            var globals = new SortedDictionary<int, byte[]>();
            var pushed = new Stack<SortedDictionary<int, byte[]>>();
            // What is in force where the part being read starts.
            var carried = new SortedDictionary<int, byte[]>();
            var saved = new List<SortedDictionary<int, byte[]>>();
            int start = 0, open = 0;
            uint usage = 0;
            uint? ownPage = null;
            ushort page = 0;
            for (int i = 0; i < d.Length;)
            {
                // A long item: its data's size, its tag, then the data (HID
                // 1.11, 6.2.2, Long Items).
                bool isLong = d[i] == 0xFE;
                if (isLong && i + 1 >= d.Length) return new List<TopLevel>();
                int size = isLong ? 2 + d[i + 1] : (d[i] & 3) == 3 ? 4 : d[i] & 3;
                int next = i + 1 + size;
                if (next > d.Length) return new List<TopLevel>();
                uint value = 0;
                if (!isLong) for (int k = 0; k < size; k++) value |= (uint)d[i + 1 + k] << (8 * k);
                int tag = isLong ? -1 : d[i] & 0xFC;
                switch (tag)
                {
                    case Begin:
                        if (open++ == 0) page = (ushort)(ownPage ?? PageOf(globals));
                        break;
                    case End:
                        if (open == 0) return new List<TopLevel>();
                        if (--open > 0) break;
                        parts.Add(new TopLevel(page, (ushort)usage, PartOf(d, start, next, saved, carried)));
                        start = next;
                        usage = 0;
                        ownPage = null;
                        carried = new SortedDictionary<int, byte[]>(globals);
                        saved = new List<SortedDictionary<int, byte[]>>(pushed);
                        saved.Reverse();
                        break;
                    case Push:
                        pushed.Push(new SortedDictionary<int, byte[]>(globals));
                        break;
                    case Pop:
                        if (pushed.Count == 0) return new List<TopLevel>();
                        // A copy, since saved may hold the popped set too.
                        globals = new SortedDictionary<int, byte[]>(pushed.Pop());
                        break;
                    case UsageItem when open == 0:
                        usage = value & 0xFFFF;
                        ownPage = size == 4 ? value >> 16 : null;
                        break;
                    default:
                        // The type is in bits 2 and 3, and 1 is a global item.
                        if (tag >= 0 && (tag & 0x0C) == UsagePage) globals[tag] = d[i..next];
                        break;
                }
                i = next;
            }
            if (open != 0) return new List<TopLevel>();
            if (parts.Count == 1) parts[0] = parts[0] with { Bytes = d };
            return parts;
        }

        static uint PageOf(SortedDictionary<int, byte[]> globals)
            => !globals.TryGetValue(UsagePage, out byte[] item) || item.Length < 2 ? 0u
                : item[1] | (item.Length > 2 ? (uint)item[2] << 8 : 0u);

        /// <summary>The descriptor of the collection whose items are the
        /// bytes from start to end: the global items it leans on, then its
        /// own. A main item for data takes every global item in force, and a
        /// usage takes the usage page, so an item carried in is left out when
        /// the collection sets it again before the first of those. One whose
        /// value is 0 is left out too, since that is what a parser starts
        /// from. A Push not yet popped where the collection starts comes
        /// along with the items it saved, and everything in force stays
        /// then.</summary>
        static byte[] PartOf(byte[] d, int start, int end, List<SortedDictionary<int, byte[]>> saved, SortedDictionary<int, byte[]> carried)
        {
            var needed = new SortedDictionary<int, byte[]>(carried);
            bool pageRead = false;
            for (int i = start; i < end && saved.Count == 0;)
            {
                bool isLong = d[i] == 0xFE;
                int tag = isLong ? -1 : d[i] & 0xFC;
                if (tag is Input or Output or Feature or Push) break;
                if (tag is UsageItem or UsageMinimum or UsageMaximum or Begin) pageRead = true;
                else if (tag >= 0 && (tag & 0x0C) == UsagePage && !(tag == UsagePage && pageRead)) needed.Remove(tag);
                i += 1 + (isLong ? 2 + d[i + 1] : (d[i] & 3) == 3 ? 4 : d[i] & 3);
            }
            using var part = new MemoryStream();
            foreach (var state in saved)
            {
                foreach (byte[] item in state.Values) part.Write(item);
                part.WriteByte(Push);
            }
            foreach (byte[] item in needed.Values)
                if (saved.Count > 0 || Array.Exists(item[1..], b => b != 0)) part.Write(item);
            part.Write(d, start, end - start);
            return part.ToArray();
        }
    }
}
