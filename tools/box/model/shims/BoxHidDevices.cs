// The box's answers where PadForge asks Windows' device tree about a HID
// device: which HID collections are present, which USB interface one sits
// on, and which physical device it belongs to. HidCollectionRuntime lists
// the collections through SetupAPI and AudioPassthroughService reads a
// container ID through cfgmgr32 (HidCollectionRuntime.cs 156-181 and
// AudioPassthroughService.cs 5829-5862 at bb59658c8). winshim lists no
// device interface but a pen's, and its CM_Get_Device_Interface_PropertyW
// knows none, so on the box the first found no collection and the second no
// container. model/lines.json puts PresentPaths in place of the SetupAPI
// walk, InterfaceNumberOf in place of the "&mi_" read for a hidraw node, and
// ContainerOf ahead of the cfgmgr32 lookup. HapticToneService looks for the
// two halves of a Joy-Con pair with a SetupAPI walk of its own
// (HapticToneService.cs 1071-1112), and NodePaths takes that one's place.
// Everything else in the three files is PadForge's.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace PadForge.Common.Input
{
    internal static class BoxHidDevices
    {
        const string HidrawClass = "/sys/class/hidraw";
        const string InputClass = "/sys/class/input";

        /// <summary>The path of every hidraw node, /dev/hidraw and its
        /// number, in the order of the numbers. hidapi's Linux backend lists
        /// the HID devices it can open as every device in the hidraw subsystem
        /// (the SDL fork's src/hidapi/linux/hid.c 1038-1041 at a322fcfced),
        /// which udev finds under /sys/class (systemd v252,
        /// src/libsystemd/sd-device/device-enumerator.c 951-963 and 766-772),
        /// and the kernel names each node hidraw and its number
        /// (drivers/hid/hidraw.c 628-629 at raspberrypi-linux c9052a6). The
        /// shim opens such a path as the HID device it is (winshim.c,
        /// open_hid_path). Empty when the class folder is not there, a kernel
        /// with no hidraw, and null when it could not be read, so a failed
        /// read never reads as every device unplugged
        /// (HidCollectionRuntime.cs 83-86).
        ///
        /// <para>The kernel gives a new node the lowest free number
        /// (hidraw.c 614-620), so a device plugged in after another left can
        /// take the path the first one had. On Windows a path names one
        /// device for as long as it is present, and PadForge keeps what it
        /// read of a path until the path leaves a walk: the facts read from
        /// the collection (HidCollectionRuntime.Collect) and a lighting unit
        /// with the vendor, product and model of the device it found first
        /// (HidLightingBackend.cs 773-786). Each new HID device has a name of
        /// its own, numbered by a count the kernel keeps for the whole boot
        /// (drivers/hid/hid-core.c 3009-3013), and the node's class link
        /// names it. When the link of a listed path changed since the last
        /// list, the facts read for every path are dropped, so every caller
        /// reads the new device afresh. On the thread that walked the path
        /// last, the path is left out of the list once, so whatever that
        /// thread's callers keep for it leaves, as it would have when the
        /// first device left. The peripheral host makes its walks on its own
        /// thread (PeripheralOutputHost.cs 591-618).</para></summary>
        internal static List<string> PresentPaths()
        {
            var nodes = Nodes();
            if (nodes == null) return null;

            var paths = new List<string>(nodes.Count);
            var here = new HashSet<string>(StringComparer.Ordinal);
            var mine = t_listed ??= new Dictionary<string, string>(StringComparer.Ordinal);
            bool moved = false;
            lock (s_listed)
            {
                foreach (var (_, name) in nodes)
                {
                    string path = "/dev/" + name;
                    string link = LinkTextOf(HidrawClass + "/" + name);
                    here.Add(path);
                    if (link != null)
                    {
                        if (s_listed.TryGetValue(path, out string listed) && listed != link) moved = true;
                        s_listed[path] = link;
                        if (mine.TryGetValue(path, out string walked) && walked != link)
                        {
                            mine.Remove(path);
                            PadForge.Engine.SdlDiagLog.WriteLine($"HIDLIST {path} names another device, left out of this walk");
                            continue;
                        }
                        mine[path] = link;
                    }
                    paths.Add(path);
                }
                Forget(s_listed, here);
                string said = string.Join(" ", paths);
                if (said != s_said)
                {
                    s_said = said;
                    PadForge.Engine.SdlDiagLog.WriteLine($"HIDLIST {paths.Count} node(s): {said}");
                }
            }
            Forget(mine, here);
            if (moved)
            {
                HidCollectionRuntime.InvalidateCache();
                // The headset walk keeps a verdict for each path too
                // (SonyHeadsetHid.cs 586-595).
                SonyHeadsetMotionRuntime.InvalidateCache();
            }
            return paths;
        }

        /// <summary>The same paths with nothing kept between two lists, for a
        /// caller that keeps nothing by path and asks each node its IDs anew
        /// at every list, as HapticToneService.FindHidPaths does. PresentPaths
        /// would leave a reused path out of one of its lists. Empty when the
        /// list could not be read, as FindHidPaths is when SetupAPI's walk
        /// fails (1076).</summary>
        internal static List<string> NodePaths()
        {
            var paths = new List<string>();
            foreach (var (_, name) in Nodes() ?? new List<(int, string)>()) paths.Add("/dev/" + name);
            return paths;
        }

        /// <summary>Every hidraw node's number and name in the order of the
        /// numbers, or null when the class folder could not be read.</summary>
        static List<(int Number, string Name)> Nodes()
        {
            var nodes = new List<(int Number, string Name)>();
            try
            {
                if (!Directory.Exists(HidrawClass)) return nodes;
                foreach (string entry in Directory.EnumerateFileSystemEntries(HidrawClass))
                {
                    string name = Path.GetFileName(entry);
                    if (BoundaryHidWrite.IsHidrawPath("/dev/" + name)
                        && int.TryParse(name.AsSpan(6), NumberStyles.None, CultureInfo.InvariantCulture, out int number))
                        nodes.Add((number, name));
                }
            }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            nodes.Sort((a, b) => a.Number.CompareTo(b.Number));
            return nodes;
        }

        /// <summary>The class link of each node in the last list made on any
        /// thread, by path.</summary>
        static readonly Dictionary<string, string> s_listed = new(StringComparer.Ordinal);

        /// <summary>The same for the last list made on this thread.</summary>
        [ThreadStatic] static Dictionary<string, string> t_listed;

        /// <summary>The last list written to the log, which gets a line each
        /// time the list changes.</summary>
        static string s_said;

        static void Forget(Dictionary<string, string> kept, HashSet<string> here)
        {
            List<string> gone = null;
            foreach (string path in kept.Keys)
                if (!here.Contains(path)) (gone ??= new List<string>()).Add(path);
            if (gone != null) foreach (string path in gone) kept.Remove(path);
        }

        /// <summary>The interface number Windows writes into a collection's
        /// path, the token mi_ and two hex digits, which
        /// HidCollectionRuntime.InterfaceNumberOf reads, for a hidraw node.
        /// Windows writes it for each interface of a composite USB device: a
        /// device whose class is 0, or EF, 02 and 01, with more than one
        /// interface and one configuration (windows-driver-docs c779498,
        /// usbcon/enumeration-of-the-composite-parent-device.md 18-24). Read
        /// as hidapi's Linux backend reads it, on the USB bus alone, from the
        /// usb_interface and usb_device above the node (the SDL fork's
        /// src/hidapi/linux/hid.c 789-828), in the formats the kernel writes
        /// (drivers/usb/core/sysfs.c 49, 719-722 and 1142). -1 for any other
        /// node, as a path with no mi_ token reads on Windows.</summary>
        internal static int InterfaceNumberOf(string path)
        {
            if (BoundaryHidWrite.BusOf(path) != BoundaryHidWrite.BUS_USB) return -1;
            try
            {
                string node = FolderOf(HidrawClass + "/" + path.Substring(5));
                string iface = node == null ? null : Above(node, "usb", "usb_interface");
                string device = iface == null ? null : Above(iface, "usb", "usb_device");
                if (device == null) return -1;
                int? deviceClass = Hex(device + "/bDeviceClass");
                bool interfaceClass = deviceClass == 0
                    || (deviceClass == 0xEF && Hex(device + "/bDeviceSubClass") == 0x02 && Hex(device + "/bDeviceProtocol") == 0x01);
                if (!interfaceClass || Number(device + "/bNumInterfaces") is not > 1 || Number(device + "/bNumConfigurations") != 1)
                    return -1;
                return Hex(iface + "/bInterfaceNumber") ?? -1;
            }
            catch (IOException) { return -1; }
            catch (UnauthorizedAccessException) { return -1; }
        }

        /// <summary>The sysfs folder of the USB device above a hidraw node,
        /// or null for a node with none, such as one uhid makes. A read of
        /// sysfs that fails throws.</summary>
        internal static string UsbDeviceOf(string path)
            => FolderOf(HidrawClass + "/" + path.Substring(5)) is string node ? Above(node, "usb", "usb_device") : null;

        /// <summary>Whether a device of the kernel's bluetooth subsystem is
        /// above a hidraw node: the link to a device the kernel's own classic
        /// Bluetooth HID runs (net/bluetooth/hidp/core.c 812 and
        /// hci_sysfs.c 44 at raspberrypi-linux c9052a6). False when sysfs
        /// cannot be read.</summary>
        internal static bool HasBluetoothAbove(string path)
        {
            try { return FolderOf(HidrawClass + "/" + path.Substring(5)) is string node && Above(node, "bluetooth", null) != null; }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
        }

        /// <summary>The container ID of the device behind one of the box's
        /// own device paths: a hidraw node, an input event node, or a Raw
        /// Input device's name, which the shim makes up (winshim.c,
        /// device_path and collection_path) and maps back to its node
        /// (BoxRawInputNode).
        /// Null for any other path, for PadForge's own lookup. Guid.Empty when
        /// the device cannot be found, as PadForge's lookup answers.
        ///
        /// <para>Windows gives every node of one physical device the same ID
        /// and reads it from any of them (AudioPassthroughService.cs
        /// 5845-5847). A removable device starts a container and a device
        /// that is not removable takes its parent's
        /// (windows-driver-docs c779498,
        /// install/how-container-ids-are-generated-from-the-removable-device-capability.md
        /// 12-22). On USB the hub's facts decide, and a device found inside
        /// the computer takes the computer's container
        /// (install/how-usb-devices-are-assigned-container-ids.md 33-55).
        /// The kernel reads the same facts into a USB device's removable
        /// attribute, "fixed" for a device that cannot be removed
        /// (drivers/usb/core/hub.c 2574-2626, drivers/base/core.c
        /// 2883-2899). So a USB device starts a container, unless it is fixed,
        /// when it takes its hub's, and the computer's under a root hub. A
        /// device on no USB bus, such as one on Bluetooth or one uhid makes,
        /// has its HID device as its container, and any other device its own
        /// input device. Windows puts a device built into the computer in the
        /// computer's container whatever its bus, which no peripheral family
        /// the box runs reads.</para>
        ///
        /// <para>The ID is made from the sysfs path of the container's top
        /// device, as RFC 4122 section 4.3 makes a version 5 ID from a name,
        /// so it stays the same while that device stays on the same port, as
        /// Windows keeps a container for a device that has no serial
        /// number.</para></summary>
        internal static Guid? ContainerOf(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            string link;
            if (BoundaryHidWrite.IsHidrawPath(path)) link = HidrawClass + "/" + path.Substring(5);
            else if (EventName(path) is string eventName) link = InputClass + "/" + eventName;
            else if (path.StartsWith(@"\\?\HID#", StringComparison.OrdinalIgnoreCase))
            {
                string raw = RawInputNodeOf(path);
                if (BoundaryHidWrite.IsHidrawPath(raw)) link = HidrawClass + "/" + raw.Substring(5);
                else if (EventName(raw) is string rawName) link = InputClass + "/" + rawName;
                else return Guid.Empty;
            }
            else return null;
            Guid answer;
            try
            {
                string node = FolderOf(link);
                answer = node == null ? Guid.Empty : ContainerOfFolder(node);
            }
            catch (IOException) { answer = Guid.Empty; }
            catch (UnauthorizedAccessException) { answer = Guid.Empty; }
            if (!s_answered.TryGetValue(path, out Guid said) || said != answer)
            {
                s_answered[path] = answer;
                PadForge.Engine.SdlDiagLog.WriteLine($"HIDLIST container of {path} through {link}: {answer}");
            }
            return answer;
        }

        /// <summary>The last container written to the log for each path,
        /// which gets a line when it changes.</summary>
        static readonly System.Collections.Concurrent.ConcurrentDictionary<string, Guid> s_answered = new(StringComparer.OrdinalIgnoreCase);

        static Guid ContainerOfFolder(string node)
        {
            string device = Above(node, "usb", "usb_device");
            if (device != null)
            {
                while (Line(device + "/removable") == "fixed")
                {
                    string hub = Above(device, "usb", "usb_device");
                    if (hub == null || Above(hub, "usb", "usb_device") == null) return Peripherals.PeripheralLinker.LocalMachineContainer;
                    device = hub;
                }
                return NameBased(device);
            }
            string top = Above(node, "hid", null) ?? Above(node, null, null);
            return top == null ? Guid.Empty : NameBased(top);
        }

        /// <summary>The container of the device a class link names, such as
        /// /sys/class/sound/card0 for a sound card, made as a HID node's is, so
        /// a sound card and a HID node on one USB device have one container.
        /// Empty when there is no such link.</summary>
        internal static Guid ContainerOfClass(string link)
        {
            try { return FolderOf(link) is string node ? ContainerOfFolder(node) : Guid.Empty; }
            catch (IOException) { return Guid.Empty; }
            catch (UnauthorizedAccessException) { return Guid.Empty; }
        }

        /// <summary>The event node's name, event and its number, of an input
        /// event node's path, /dev/input/ and that name. Null for any other
        /// path.</summary>
        static string EventName(string path)
        {
            const string Node = "/dev/input/event";
            if (path == null || path.Length == Node.Length || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            for (int i = Node.Length; i < path.Length; i++)
                if (path[i] < '0' || path[i] > '9') return null;
            return path.Substring("/dev/input/".Length);
        }

        [DllImport("user32.dll", EntryPoint = "BoxRawInputNode", CharSet = CharSet.Unicode)]
        static extern uint BoxRawInputNode(string path, byte[] node, uint size);

        /// <summary>The node of a Raw Input device's name, as the shim's
        /// lists give it: a mouse's or keyboard's event node, or the hidraw
        /// node of a touchpad's, pen's or media key's collection. Null when
        /// no node has the name.</summary>
        static string RawInputNodeOf(string path)
        {
            var node = new byte[64];
            uint length = BoxRawInputNode(path, node, (uint)node.Length);
            return length == 0 ? null : Encoding.ASCII.GetString(node, 0, (int)length);
        }

        /// <summary>The sysfs folder a class link names, or null when there
        /// is no such link.</summary>
        static string FolderOf(string link) => Directory.ResolveLinkTarget(link, true)?.FullName;

        /// <summary>The text of a class link, which names its device, or null
        /// when it cannot be read.</summary>
        static string LinkTextOf(string link)
        {
            try { return new FileInfo(link).LinkTarget; }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        /// <summary>The nearest device above <paramref name="folder"/> in
        /// sysfs whose subsystem is <paramref name="subsystem"/>, any when
        /// null, and whose type is <paramref name="devtype"/>, any when null,
        /// found as udev finds a parent. The walk is the one
        /// BoundaryHidWrite.HasUsbDeviceAbove makes (systemd v252,
        /// src/libsystemd/sd-device/sd-device.c 1025-1053, 1131-1178 and
        /// 1198-1229). Null for none.</summary>
        static string Above(string folder, string subsystem, string devtype)
        {
            for (string dir = Path.GetDirectoryName(folder); dir != null && dir != "/sys"; dir = Path.GetDirectoryName(dir))
            {
                if (!File.Exists(dir + "/uevent")) continue;
                string target = new FileInfo(dir + "/subsystem").LinkTarget;
                if (target == null || (subsystem != null && Path.GetFileName(target) != subsystem)) continue;
                if (devtype == null || Array.IndexOf(File.ReadAllText(dir + "/uevent").Split('\n'), "DEVTYPE=" + devtype) >= 0)
                    return dir;
            }
            return null;
        }

        /// <summary>A sysfs attribute's first line, or null when it is not
        /// there.</summary>
        static string Line(string file)
        {
            if (!File.Exists(file)) return null;
            string text = File.ReadAllText(file);
            int end = text.IndexOf('\n');
            return (end < 0 ? text : text.Substring(0, end)).Trim();
        }

        static int? Hex(string file)
            => int.TryParse(Line(file), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int value) ? value : null;

        static int? Number(string file)
            => int.TryParse(Line(file), NumberStyles.None, CultureInfo.InvariantCulture, out int value) ? value : null;

        /// <summary>The space the box's container IDs are made in, a version
        /// 4 ID of the box's own.</summary>
        static readonly Guid ContainerSpace = new("1b6f1f77-6612-4003-b694-7ddd2ddcf3bf");

        /// <summary>A version 5 ID of <paramref name="name"/> in
        /// <see cref="ContainerSpace"/> (RFC 4122 section 4.3): the SHA-1
        /// hash of the space's 16 bytes in network order and the name's
        /// UTF-8 bytes, its first 16 bytes with the version in the high four
        /// bits of byte 6 and the variant 10 in the high two bits of
        /// byte 8.</summary>
        internal static Guid NameBased(string name)
        {
            byte[] text = Encoding.UTF8.GetBytes(name);
            byte[] input = new byte[16 + text.Length];
            ContainerSpace.TryWriteBytes(input, bigEndian: true, out _);
            text.CopyTo(input, 16);
            byte[] hash = SHA1.HashData(input);
            hash[6] = (byte)((hash[6] & 0x0F) | 0x50);
            hash[8] = (byte)((hash[8] & 0x3F) | 0x80);
            return new Guid(hash.AsSpan(0, 16), bigEndian: true);
        }
    }
}
