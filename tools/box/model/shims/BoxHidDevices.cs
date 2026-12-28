// The box's answers where PadForge asks Windows' device tree about a HID
// device: which HID collections are present, which USB interface one sits
// on, and which physical device it belongs to. HidCollectionRuntime lists
// the collections through SetupAPI and AudioPassthroughService reads a
// container ID through cfgmgr32 (HidCollectionRuntime.cs 156-181 and
// AudioPassthroughService.cs 5829-5862 at bb59658c8). winshim lists no
// device interface but a pen's, and its CM_Get_Device_Interface_PropertyW
// knows none, so on the box the first found no collection and the second no
// container. model/lines.json puts PresentCollections or PresentPaths in place
// of the SetupAPI walks, InterfaceNumberOf in place of the "&mi_" read for a
// hidraw node, and ContainerOf ahead of the cfgmgr32 lookup. PadForge also
// tells some devices by the text of their Windows path, and there it asks
// WindowsPathOf. HapticToneService looks for the two halves of a Joy-Con pair
// with a SetupAPI walk of its own (HapticToneService.cs 1071-1112), and
// NodePaths takes that one's place.
// Everything else in the three files is PadForge's.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using PadForge.Engine.Common.AnalogKeyboard;

namespace PadForge.Common.Input
{
    internal static class BoxHidDevices
    {
        /// <summary>The kernel's folder of hidraw nodes. A check names one it
        /// laid out itself.</summary>
        internal static string HidrawClass = "/sys/class/hidraw";
        internal static string InputClass = "/sys/class/input";
        internal static string TtyClass = "/sys/class/tty";

        /// <summary>The path of every hidraw node, /dev/hidraw and its
        /// number, in the order of the numbers. hidapi's Linux backend lists
        /// the HID devices it can open as every device in the hidraw subsystem
        /// (the SDL fork's src/hidapi/linux/hid.c 1038-1041 at 7bd9f13988),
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
        /// reads the new device afresh. And each walker finds the path left
        /// out of its list once, so whatever it keeps for the path leaves, as
        /// it would have when the first device left. A thread of its own is
        /// one walker, as the peripheral host's is (PeripheralOutputHost.cs
        /// 591-618). A walk made on the thread pool runs on another thread
        /// each time, so there <paramref name="walker"/>, the name of the
        /// walk, tells one from another: the analog keyboards' sweep, the
        /// headsets' and the handhelds' (InputManager.Step1.UpdateDevices.cs
        /// 4120, 3353 and 3781).</para></summary>
        internal static List<string> PresentPaths(string walker)
        {
            var nodes = Nodes();
            if (nodes == null) return null;

            var paths = new List<string>(nodes.Count);
            var here = new HashSet<string>(StringComparer.Ordinal);
            bool moved = false;
            lock (s_listed)
            {
                Dictionary<string, string> mine;
                if (!Thread.CurrentThread.IsThreadPoolThread) mine = t_listed ??= new Dictionary<string, string>(StringComparer.Ordinal);
                else if (!s_walkers.TryGetValue(walker, out mine))
                    s_walkers[walker] = mine = new Dictionary<string, string>(StringComparer.Ordinal);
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
                Forget(mine, here);
                BoxHidKeep.LetGo(here);
                string said = string.Join(" ", paths);
                if (said != s_said)
                {
                    s_said = said;
                    PadForge.Engine.SdlDiagLog.WriteLine($"HIDLIST {paths.Count} node(s): {said}");
                }
            }
            if (moved)
            {
                HidCollectionRuntime.InvalidateCache();
                // The analog keyboard walk keeps the facts of each path
                // (AnalogKeyboardHid.cs 61-82).
                AnalogKeyboardHidRuntime.InvalidateCache();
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

        /// <summary>The path of every top-level collection of the present
        /// nodes, for a walk that tells devices by the usage and the report
        /// lengths of one collection. Windows gives each top-level collection a
        /// device of its own (windows-driver-docs c779498,
        /// hid/top-level-collections.md), and the kernel one node to all of
        /// them. A node with one collection has its own path. One with more has
        /// a path for each, the node's with &amp;col and the collection's
        /// place, which the shim opens as that collection alone (winshim.c,
        /// open_hid_path). So two collections of a device keep apart whatever
        /// is kept by path. The mouse and keyboard collections are listed too,
        /// as on Windows. Null, and the node of a changed link left out once,
        /// as <see cref="PresentPaths"/> has it.
        ///
        /// <para>How many a node has is read once for each device, since the
        /// class link names one device for as long as the box runs. A node that
        /// leaves while it is read is not listed.</para></summary>
        internal static List<string> PresentCollections(string walker)
        {
            var nodes = PresentPaths(walker);
            if (nodes == null) return null;
            var paths = new List<string>(nodes.Count);
            lock (s_counts)
            {
                foreach (string path in nodes)
                {
                    string link = LinkTextOf(HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path));
                    if (link == null) continue;
                    if (!s_counts.TryGetValue(path, out var known) || known.Link != link)
                    {
                        try { known = (link, HIDMaestro.HMDeviceExtractor.Collections(HIDMaestro.HMDeviceExtractor.Descriptor(HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path) + "/device/report_descriptor")).Count); }
                        catch (IOException) { continue; }
                        catch (UnauthorizedAccessException) { continue; }
                        s_counts[path] = known;
                    }
                    if (known.Count < 2) paths.Add(path);
                    else for (int n = 1; n <= known.Count; n++) paths.Add(path + BoundaryHidWrite.Collection + n.ToString("x2", CultureInfo.InvariantCulture));
                }
            }
            return paths;
        }

        /// <summary>The class link of each node read and how many top-level
        /// collections its device has.</summary>
        static readonly Dictionary<string, (string Link, int Count)> s_counts = new(StringComparer.Ordinal);

        /// <summary>The path Windows would give one of the box's HID paths, for
        /// the places where PadForge reads the bus, the IDs, the interface or
        /// the collection out of the text. It is only ever compared. What is
        /// opened, kept or saved is the box's own path. A device on USB:
        ///
        /// <code>\\?\hid#vid_vvvv&amp;pid_pppp&amp;mi_nn&amp;colnn#hidrawN#{4d1e55b2-f16f-11cf-88cb-001111000030}</code>
        ///
        /// with mi_ for an interface of a composite device
        /// (<see cref="InterfaceNumberOf"/>) and col for one collection of
        /// several. One on Bluetooth has the HID service's UUID in place of the
        /// IDs, and _vid&amp; with 0002 and the vendor and _pid&amp; with the
        /// product behind it, the form HidLightingFamily and TryVendorFromPath
        /// (AnalogKeyboardHid.cs) read. The kernel does not tell low energy
        /// apart, so it has the classic UUID. The end names the HID interface
        /// class (Wine's include/ddk/hidclass.h 24 at 2df1ee2). Any other path
        /// comes back as it is.</summary>
        internal static string WindowsPathOf(string path)
        {
            if (BoundaryHidWrite.HidIdOf(path) is not { } id) return path;
            string device;
            if (id.Bus == BoundaryHidWrite.BUS_BLUETOOTH)
                device = $"{{00001124-0000-1000-8000-00805f9b34fb}}_vid&0002{id.Vendor:x4}_pid&{id.Product:x4}";
            else if (id.Bus == BoundaryHidWrite.BUS_USB)
            {
                int face = InterfaceNumberOf(path);
                device = $"vid_{id.Vendor:x4}&pid_{id.Product:x4}" + (face >= 0 ? $"&mi_{face:x2}" : "");
            }
            else return path;
            int collection = path.IndexOf(BoundaryHidWrite.Collection, StringComparison.Ordinal);
            if (collection >= 0) device += path.Substring(collection);
            return $@"\\?\hid#{device}#{BoundaryHidWrite.NodeNameOf(path)}#{{4d1e55b2-f16f-11cf-88cb-001111000030}}";
        }

        /// <summary>The same for a collection a walk has described, read once
        /// for each description. The walks drop their descriptions when the
        /// node goes to another device, and PadForge asks for the bus of each
        /// collection again with every lighting registration it compares
        /// (OpenRgbRegistrations.Compare).</summary>
        internal static string WindowsPathOf(HidCollectionInfo collection) => collection == null ? null : Told(collection, collection.Path);

        static string Told(object description, string path)
        {
            if (s_told.TryGetValue(description, out string told)) return told;
            told = WindowsPathOf(path);
            // A path that comes back as it is may be a node that is leaving.
            if (told != path) s_told.AddOrUpdate(description, told);
            return told;
        }

        static readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, string> s_told = new();

        /// <summary>An analog keyboard's collection as the routes' tests read
        /// it (AnalogKeyboardRoutes.Candidates): a copy with the path Windows
        /// would give it, and its siblings the same. The caller keeps the real
        /// one, whose path opens the collection and whose siblings a route
        /// picks its companion from.</summary>
        internal static AnalogKeyboardDeviceInfo InWindowsForm(AnalogKeyboardDeviceInfo info)
        {
            var asked = Copy(info);
            var siblings = new List<AnalogKeyboardDeviceInfo>(info.Siblings.Count);
            foreach (var sibling in info.Siblings) siblings.Add(Copy(sibling));
            asked.Siblings = siblings;
            return asked;

            static AnalogKeyboardDeviceInfo Copy(AnalogKeyboardDeviceInfo i) => new()
            {
                Path = Told(i, i.Path),
                VendorId = i.VendorId,
                ProductId = i.ProductId,
                VersionNumber = i.VersionNumber,
                UsagePage = i.UsagePage,
                Usage = i.Usage,
                InterfaceNumber = i.InterfaceNumber,
                InputReportLength = i.InputReportLength,
                OutputReportLength = i.OutputReportLength,
                FeatureReportLength = i.FeatureReportLength,
                ProductString = i.ProductString,
                ManufacturerString = i.ManufacturerString,
                SerialNumber = i.SerialNumber,
                RawProductString = i.RawProductString,
                SetupManufacturer = i.SetupManufacturer,
                SetupFriendlyName = i.SetupFriendlyName,
                SetupDescription = i.SetupDescription,
                ContainerId = i.ContainerId,
                HasInputReport = i.HasInputReport,
                HasOutputReport = i.HasOutputReport,
                HasFeatureReport = i.HasFeatureReport,
                InputValueCaps = i.InputValueCaps,
            };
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

        /// <summary>The same for the last list made on this thread, when the
        /// thread is not one of the pool's.</summary>
        [ThreadStatic] static Dictionary<string, string> t_listed;

        /// <summary>The same for each walk made on the thread pool, by its
        /// name. Read and written under the lock of
        /// <see cref="s_listed"/>.</summary>
        static readonly Dictionary<string, Dictionary<string, string>> s_walkers = new(StringComparer.Ordinal);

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
                string node = FolderOf(HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path));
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

        /// <summary>What tells a lit device apart in every session, for the id
        /// of its row (PeripheralUnitRow.IdentityTag). PadForge makes that id
        /// from the unit's key, the interface path, which Windows keeps for a
        /// device on the same port. Linux numbers the nodes in the order in
        /// which it finds the devices, so after a restart the same key can name
        /// another device, and the row would lose its controller. In place of
        /// the node this has the sysfs folder of the USB interface it is on,
        /// which names the port, or for a node with none, a Bluetooth device,
        /// its IDs and the address the kernel has for it (HID_ID and HID_UNIQ,
        /// drivers/hid/hid-core.c, hid_uevent). What follows the node in the
        /// key stays: the collection, or a receiver's slot. The answer is kept
        /// while the node names the same device and after it has left. Any other
        /// key comes back as it is.</summary>
        internal static string StayingName(string key)
        {
            if (string.IsNullOrEmpty(key)) return string.Empty;
            string cls = key.StartsWith("/dev/hidraw", StringComparison.Ordinal) ? HidrawClass
                : key.StartsWith("/dev/tty", StringComparison.Ordinal) ? TtyClass : null;
            if (cls == null) return key;
            int end = "/dev/".Length;
            while (end < key.Length && char.IsAsciiLetterOrDigit(key[end])) end++;
            string name = key.Substring("/dev/".Length, end - "/dev/".Length), rest = key.Substring(end);
            string link = LinkTextOf(cls + "/" + name);
            if (s_staying.TryGetValue(name, out var kept) && (link == null || link == kept.Link)) return kept.Place + rest;
            string place = link == null ? null : PlaceOf(cls + "/" + name);
            if (place == null) return key;
            s_staying[name] = (link, place);
            return place + rest;
        }

        static string PlaceOf(string link)
        {
            try
            {
                string node = FolderOf(link);
                if (node == null) return null;
                if (Above(node, "usb", "usb_interface") is string face) return face;
                string id = null, address = null;
                foreach (string line in File.ReadAllText(link + "/device/uevent").Split('\n'))
                {
                    if (line.StartsWith("HID_ID=", StringComparison.Ordinal)) id = line;
                    else if (line.StartsWith("HID_UNIQ=", StringComparison.Ordinal) && line.Length > "HID_UNIQ=".Length) address = line;
                }
                return id == null || address == null ? null : id + ":" + address;
            }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (string Link, string Place)> s_staying = new(StringComparer.Ordinal);

        /// <summary>The sysfs folder of the USB device above a hidraw node,
        /// or null for a node with none, such as one uhid makes. A read of
        /// sysfs that fails throws.</summary>
        internal static string UsbDeviceOf(string path)
            => FolderOf(HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path)) is string node ? Above(node, "usb", "usb_device") : null;

        /// <summary>Whether a device of the kernel's bluetooth subsystem is
        /// above a hidraw node: the link to a device the kernel's own classic
        /// Bluetooth HID runs (net/bluetooth/hidp/core.c 812 and
        /// hci_sysfs.c 44 at raspberrypi-linux c9052a6). False when sysfs
        /// cannot be read.</summary>
        internal static bool HasBluetoothAbove(string path)
        {
            try { return FolderOf(HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path)) is string node && Above(node, "bluetooth", null) != null; }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
        }

        /// <summary>The container ID of the device behind one of the box's
        /// own device paths: a hidraw node or one of its collections, an input
        /// event node, or a Raw Input device's name, which the shim makes up (winshim.c,
        /// device_path and collection_path) and maps back to its node
        /// (BoxRawInputNode).
        /// Null for any other path, for PadForge's own lookup. Guid.Empty when
        /// the device cannot be found, as PadForge's lookup answers.
        ///
        /// <para>Windows gives every node of one physical device the same ID
        /// and reads it from any of them (AudioPassthroughService.cs
        /// 5862-5864). A removable device starts a container and a device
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
            if (BoundaryHidWrite.IsHidrawPath(path)) link = HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(path);
            else if (EventName(path) is string eventName) link = InputClass + "/" + eventName;
            else if (path.StartsWith(@"\\?\HID#", StringComparison.OrdinalIgnoreCase))
            {
                string raw = RawInputNodeOf(path);
                if (BoundaryHidWrite.IsHidrawPath(raw)) link = HidrawClass + "/" + BoundaryHidWrite.NodeNameOf(raw);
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
        internal static string EventName(string path)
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
        internal static string RawInputNodeOf(string path)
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
