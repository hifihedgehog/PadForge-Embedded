// PlayStationEffectWriter.cs's kernel32 imports and its two Windows write
// methods, WriteReport and WriteOnHandle, stay out of the box
// (model/lines.json), and the box's WriteReport calls this file. Its
// IsBluetoothPath asks BusOf first, since a hidraw path's text does not
// name the transport. DeviceTransport.LinkOf asks LinkOf for a hidraw
// path, which names no node in the Windows device tree it walks.
// RawHidOutput.cs's kernel32 and hid.dll imports are methods of the same
// names on the box (model/lines.json), which open a hidraw node, write to
// it, send it feature reports and close it through OpenHandle, WriteHandle,
// SetFeature and CloseHandle here. AnalogKeyboardHidChannel, at the end, is
// the box's own channel for a Bliss-Box port.
using System.Collections.Concurrent;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace PadForge.Common.Input
{
    /// <summary>One output report to a HID device's hidraw node. On Windows
    /// PlayStationEffectWriter opens the pad's HID path, writes the report
    /// and closes the handle, once for each report
    /// (PlayStationEffectWriter.cs 338-372). On Linux SDL's HIDAPI drivers
    /// read a pad through its hidraw node, which is then the path SDL gives
    /// the pad, and this writes the report the way hidapi's Linux backend
    /// does (the SDL fork's src/hidapi/linux/hid.c): it opens the node read
    /// and write, asking again while udev may still be setting the node's
    /// permissions (1198-1207), checks that the node answers hidraw's
    /// request for its report descriptor's size (1213-1219), writes the
    /// report (1244) and closes the node. Like hid_write (1238-1242) it
    /// refuses an empty report.
    ///
    /// <para>SDL gives a pad it reads through evdev a path such as
    /// /dev/input/event6, where on Windows it gives the pad's HID interface,
    /// which PadForge's vendor writers open (RawHidOutput.cs 80-87). Such a
    /// path is taken to the hidraw node of the same HID device through sysfs
    /// (<see cref="HidrawOf"/>), and the write goes there. The kernel drives
    /// some wheels' force feedback itself, and SDL then reads them through
    /// evdev: a MOMO Force, a MOMO Racing or a WingMan Formula Force GP under
    /// hid-lg4ff (hid-lg4ff.c 132-142 at raspberrypi-linux c9052a6), which
    /// SDL's own Logitech driver does not take (the SDL fork's
    /// src/joystick/hidapi/SDL_hidapi_lg4ff.c 34-49).</para>
    ///
    /// <para>The event node itself is never opened. A write there reaches
    /// the kernel's input layer as input events, and closing it holds the
    /// closing thread for an RCU grace period: evdev_release waits in
    /// synchronize_rcu (drivers/input/evdev.c 431-455 and 376-383), as a
    /// joystick node's release does (joydev.c 176-183). A wheel's vendor
    /// writers ask again on every pass until the wheel takes their settings
    /// (InputManager.Step2.UpdateInputStates.cs 1844-1874), and
    /// with a test wheel on a slot the poll thread spent 44 to 46 ms of each
    /// pass in that close. A path that is no hidraw node and has none in
    /// sysfs, such as a uinput device's, fails at once, as a write to a path
    /// that is no HID device fails on Windows.</para>
    ///
    /// <para>The kernel sends a hidraw write as an output report on the
    /// device's interrupt OUT endpoint and returns the bytes sent
    /// (drivers/hid/hidraw.c 113-180, drivers/hid/usbhid/hid-core.c
    /// usbhid_output_report). It waits up to USB_CTRL_SET_TIMEOUT, 5000 ms
    /// (include/linux/usb.h), for the transfer. PadForge's Windows write
    /// gives up after 1000 ms (PlayStationEffectWriter.cs 391).</para>
    ///
    /// <para>A failure is printed once for each path, step and error
    /// number.</para></summary>
    internal static class BoundaryHidWrite
    {
        // include/uapi/asm-generic/fcntl.h 21 and 62, which arm64 takes
        // whole (arch/arm64/include/uapi/asm/fcntl.h 28).
        const int O_RDWR = 0x2;
        const int O_CLOEXEC = 0x80000;

        // _IOR('H', 0x01, int) (include/uapi/linux/hidraw.h 34): direction
        // read 2 << 30, size 4 << 16, type 'H' << 8, number 1.
        const ulong HIDIOCGRDESCSIZE = 0x80044801;

        [DllImport("libc", SetLastError = true)]
        static extern int open(string path, int flags);

        [DllImport("libc", SetLastError = true)]
        static extern int ioctl(int fd, ulong request, out int value);

        [DllImport("libc", SetLastError = true)]
        static extern nint write(int fd, byte[] buffer, nint count);

        [DllImport("libc", SetLastError = true)]
        static extern nint write(int fd, IntPtr buffer, nint count);

        [DllImport("libc", SetLastError = true)]
        static extern int ioctl(int fd, ulong request, byte[] buffer);

        [DllImport("libc")]
        static extern int close(int fd);

        // include/uapi/asm-generic/errno-base.h 13, 17, 23, 26 and 36.
        const int EBADF = 9;
        const int EACCES = 13;
        const int ENODEV = 19;
        const int EINVAL = 22;
        const int EPIPE = 32;

        /// <summary>HIDIOCSFEATURE(len), _IOC(_IOC_WRITE|_IOC_READ, 'H',
        /// 0x06, len) (include/uapi/linux/hidraw.h 40): direction 3 << 30,
        /// size len << 16, type 'H' << 8, number 6. The size takes 14 bits
        /// (include/uapi/asm-generic/ioctl.h 32), so a length up to 16383
        /// can be asked for.</summary>
        static ulong HidiocSFeature(uint length) => 0xC0004806UL | ((ulong)length << 16);
        const uint MaxRequestSize = (1 << 14) - 1;

        /// <summary>HIDIOCGFEATURE(len), _IOC(_IOC_WRITE|_IOC_READ, 'H',
        /// 0x07, len) (include/uapi/linux/hidraw.h 41), number 7 in the same
        /// shape as <see cref="HidiocSFeature"/>.</summary>
        static ulong HidiocGFeature(uint length) => 0xC0004807UL | ((ulong)length << 16);

        // _IOR('H', 0x02, struct hidraw_report_descriptor) and _IOR('H', 0x03,
        // struct hidraw_devinfo) (include/uapi/linux/hidraw.h 22-31, 35 and
        // 36). The first struct is a 4-byte size and HID_MAX_DESCRIPTOR_SIZE,
        // 4096, bytes (include/uapi/linux/hid.h 78), 4100 in all, and the
        // second a 4-byte bus and a 2-byte vendor and product, 8 in all.
        const ulong HIDIOCGRDESC = 0x90044802;
        const ulong HIDIOCGRAWINFO = 0x80084803;
        const int MaxDescriptorSize = 4096;

        static readonly HashSet<(string Path, string Step, int Error)> s_said = new();

        /// <summary>The nodes RawHidOutput holds open, by file descriptor,
        /// each with the path it was opened by.</summary>
        static readonly ConcurrentDictionary<int, string> s_handles = new();

        // include/uapi/linux/input.h 256, 258 and 269.
        internal const int BUS_USB = 0x03;
        internal const int BUS_BLUETOOTH = 0x05;
        internal const int BUS_I2C = 0x18;

        /// <summary>The number of a hidraw node's path, /dev/hidraw and its
        /// digits, read from the text alone. Null for any other path.</summary>
        static string NumberOf(string path)
        {
            const string Node = "/dev/hidraw";
            if (path == null || path.Length == Node.Length || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            string number = path.Substring(Node.Length);
            foreach (char c in number)
                if (c < '0' || c > '9') return null;
            return number;
        }

        /// <summary>True for a hidraw node's path, whether the node is there
        /// now or not.</summary>
        internal static bool IsHidrawPath(string path) => NumberOf(path) != null;

        /// <summary>The hidraw node of the HID device behind an input event
        /// node's path, /dev/input/event and its digits, or null. evdev names
        /// the node after its number (drivers/input/evdev.c 1371) and hangs
        /// it from the input device (1380), the input device of a HID device
        /// hangs from the HID device (drivers/hid/hid-input.c 2120), and so
        /// does that device's hidraw node (drivers/hid/hidraw.c 628). So
        /// /sys/class/input/eventN/device/device/hidraw holds the one hidraw
        /// node of the same HID device, for a HID device bound with hidraw.
        /// A device that is no HID device, such as a uinput device, has no
        /// such folder. It reads sysfs alone, at each open, since the kernel
        /// gives an event node's number to the next device once the first is
        /// gone. A path that had no hidraw node is looked up again only after
        /// <see cref="NoHidrawRecheckMs"/>, since a wheel's writers try a
        /// wheel whose writes fail again on every pass, about six times a
        /// pass: the range and the auto-center
        /// (InputManager.Step2.UpdateInputStates.cs 1844-1874) and each
        /// centering effect (WheelCenteringWriter.cs 259-315 at
        /// the version used here). Each lookup is a file-status call through sysfs, 9
        /// microseconds on a Raspberry Pi 400.</summary>
        internal static string HidrawOf(string path)
        {
            const string Node = "/dev/input/event";
            if (path == null || path.Length == Node.Length || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            for (int i = Node.Length; i < path.Length; i++)
                if (path[i] < '0' || path[i] > '9') return null;
            long now = Environment.TickCount64;
            if (s_noHidrawUntil.TryGetValue(path, out long until) && now < until) return null;
            // The folder is looked for first, which throws nothing.
            string folder = "/sys/class/input/event" + path.Substring(Node.Length) + "/device/device/hidraw";
            string node = null;
            if (Directory.Exists(folder))
            {
                try
                {
                    string[] found = Directory.GetDirectories(folder);
                    if (found.Length == 1) node = "/dev/" + Path.GetFileName(found[0]);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            if (node != null && IsHidrawPath(node))
            {
                s_noHidrawUntil.TryRemove(path, out _);
                return node;
            }
            s_noHidrawUntil[path] = now + NoHidrawRecheckMs;
            return null;
        }

        /// <summary>How long a path that had no hidraw node goes before
        /// <see cref="HidrawOf"/> looks it up again, in milliseconds.</summary>
        internal const long NoHidrawRecheckMs = 100;

        /// <summary>For each event node's path that had no hidraw node, the
        /// Environment.TickCount64 at which it may be looked up again.</summary>
        static readonly ConcurrentDictionary<string, long> s_noHidrawUntil = new(StringComparer.Ordinal);

        /// <summary>The link of the device behind a hidraw node, told as
        /// hidapi's Linux backend tells its bus (the SDL fork's
        /// src/hidapi/linux/hid.c 789-851): Bluetooth and I2C by the bus
        /// alone, and USB for a device on the USB bus that has a USB device
        /// above it (790-815). uhid puts a device on whatever bus the program
        /// that makes it names (drivers/hid/uhid.c 525) and hangs it from
        /// uhid's own device (531), so it has no USB device above it, and
        /// hidapi leaves its bus unknown (766 and 802-810). Such a device
        /// makes no claim here, as a device that ROOT or SWD enumerates makes
        /// none on Windows (DeviceTransport.cs 216-218). Nor does a node that
        /// is gone, nor any other bus.</summary>
        internal static DeviceLink LinkOf(string path)
        {
            switch (BusOf(path))
            {
                case BUS_BLUETOOTH: return DeviceLink.Bluetooth;
                case BUS_I2C: return DeviceLink.I2c;
                case BUS_USB: return HasUsbDeviceAbove(NumberOf(path)) ? DeviceLink.Usb : DeviceLink.None;
                default: return DeviceLink.None;
            }
        }

        /// <summary>Whether a USB device is above hidraw node
        /// <paramref name="number"/> in sysfs, found as udev finds the parent
        /// hidapi asks for (systemd v252, src/libsystemd/sd-device/sd-device.c
        /// 1198-1229). The walk starts at the folder above the node's own,
        /// which its class link names, and climbs to /sys (1025-1053). A
        /// folder there is a device when it holds a uevent file (185-202). A
        /// device's subsystem is the last part of its subsystem link's target
        /// (1131-1178, src/basic/fs-util.c 157-176), and its type is the
        /// DEVTYPE line of its uevent (686-687 and 1180-1196). The first
        /// device in the usb subsystem whose type is usb_device
        /// answers.</summary>
        static bool HasUsbDeviceAbove(string number)
        {
            if (number == null) return false;
            try
            {
                string node = Directory.ResolveLinkTarget("/sys/class/hidraw/hidraw" + number, true)?.FullName;
                if (node == null) return false;
                for (string dir = Path.GetDirectoryName(node); dir != null && dir != "/sys"; dir = Path.GetDirectoryName(dir))
                {
                    if (!File.Exists(dir + "/uevent")) continue;
                    string subsystem = new FileInfo(dir + "/subsystem").LinkTarget;
                    if (subsystem == null || Path.GetFileName(subsystem) != "usb") continue;
                    foreach (string line in File.ReadAllText(dir + "/uevent").Split('\n'))
                        if (line == "DEVTYPE=usb_device") return true;
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return false;
        }

        /// <summary>The bus of the HID device behind a hidraw node, read as
        /// hidapi's Linux backend reads it: the HID_ID line of the device's
        /// uevent, bus, vendor and product in hex (the SDL fork's
        /// src/hidapi/linux/hid.c 618-626 and 644-689, which the kernel
        /// writes in hid_uevent, drivers/hid/hid-core.c 2940). hidapi finds
        /// the device through udev as the node's parent in the hid
        /// subsystem, and the node's sysfs folder names that parent device
        /// (drivers/hid/hidraw.c 628). Null for a path that is no hidraw
        /// node, or when the line cannot be read.</summary>
        internal static int? BusOf(string path)
        {
            string number = NumberOf(path);
            if (number == null) return null;
            string uevent;
            try { uevent = File.ReadAllText("/sys/class/hidraw/hidraw" + number + "/device/uevent"); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            foreach (string line in uevent.Split('\n'))
            {
                if (!line.StartsWith("HID_ID=", StringComparison.Ordinal)) continue;
                int colon = line.IndexOf(':', 7);
                if (colon < 0) return null;
                return int.TryParse(line.AsSpan(7, colon - 7), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int bus)
                    ? bus : null;
            }
            return null;
        }

        /// <summary>Opens the node at <paramref name="path"/> read and write
        /// and checks that it answers hidraw's request for its report
        /// descriptor's size, as hidapi's Linux backend opens a device: an open
        /// refused with EACCES is asked again 1 ms later, 50 times in all,
        /// since udev may still be setting the node's permissions (1198-1207),
        /// and then the size is asked (1213-1219). The file descriptor, or -1
        /// when either step fails. An input event node's path opens the
        /// hidraw node of the same HID device (<see cref="HidrawOf"/>), and a
        /// path that is neither fails first, with ENODEV and unopened (see
        /// the class's notes).</summary>
        static int Open(string path)
        {
            string node = IsHidrawPath(path) ? path : HidrawOf(path);
            if (node == null)
            {
                Fail(path, "hidraw path", ENODEV);
                Marshal.SetLastPInvokeError(ENODEV);
                return -1;
            }
            int fd = -1, error = 0;
            for (int attempt = 1; attempt <= 50; attempt++)
            {
                fd = open(node, O_RDWR | O_CLOEXEC);
                if (fd >= 0) break;
                error = Marshal.GetLastPInvokeError();
                if (error != EACCES) break;
                Thread.Sleep(1);
            }
            if (fd < 0)
            {
                Fail(path, "open", error);
                return -1;
            }
            if (ioctl(fd, HIDIOCGRDESCSIZE, out _) < 0)
            {
                Fail(path, "descriptor size", Marshal.GetLastPInvokeError());
                close(fd);
                return -1;
            }
            return fd;
        }

        /// <summary>Writes <paramref name="report"/>, its report ID first, to
        /// the hidraw node at <paramref name="path"/>. True when the write
        /// succeeds, whatever count the kernel answers, as hid_write hands its
        /// caller the count (1244-1247) and PadForge's Windows write takes any
        /// completed write (PlayStationEffectWriter.cs 405).</summary>
        internal static bool Write(string path, byte[] report)
        {
            if (string.IsNullOrEmpty(path) || report == null || report.Length == 0) return false;
            int fd = Open(path);
            if (fd < 0) return false;
            try
            {
                if (write(fd, report, report.Length) < 0) return Fail(path, "write", Marshal.GetLastPInvokeError());
                return true;
            }
            finally
            {
                close(fd);
            }
        }

        /// <summary>RawHidOutput's CreateFileW: opens the node at
        /// <paramref name="path"/> as <see cref="Write"/> does, and answers a
        /// handle that is its file descriptor, or INVALID_HANDLE_VALUE, -1,
        /// when the open fails or the node is no hidraw node.</summary>
        internal static IntPtr OpenHandle(string path)
        {
            if (string.IsNullOrEmpty(path)) return new IntPtr(-1);
            int fd = Open(path);
            if (fd < 0) return new IntPtr(-1);
            s_handles[fd] = path;
            return new IntPtr(fd);
        }

        /// <summary>RawHidOutput's WriteFile: writes
        /// <paramref name="length"/> bytes at <paramref name="buffer"/>, the
        /// report ID first, to the node behind <paramref name="handle"/>, as
        /// hid_write does (1234-1248), and answers the count the kernel took
        /// in <paramref name="written"/>. The write is done when the call
        /// returns, so no I/O is ever left pending. A write succeeds whatever
        /// its count, as hid_write's does (1244-1247) and as WriteOnHandle
        /// takes any completed write (RawHidOutput.cs 193). On a failure the
        /// last error is the errno, never ERROR_IO_PENDING, 997, on which
        /// WriteOnHandle would wait (RawHidOutput.cs 177-181).</summary>
        internal static bool WriteHandle(IntPtr handle, IntPtr buffer, uint length, out uint written)
        {
            written = 0;
            if (!s_handles.TryGetValue((int)handle, out string path)) return Refuse(EBADF);
            nint sent = write((int)handle, buffer, (nint)length);
            if (sent < 0)
            {
                int error = Marshal.GetLastPInvokeError();
                Fail(path, "write", error);
                return Refuse(error);
            }
            written = (uint)sent;
            return true;
        }

        /// <summary>RawHidOutput's HidD_SetFeature: sends the first
        /// <paramref name="length"/> bytes of <paramref name="report"/>, the
        /// report ID first, to the node behind <paramref name="handle"/> as a
        /// feature report, as hid_send_feature_report does (1320-1339):
        /// hidraw's HIDIOCSFEATURE request, asked again while the device
        /// stalls the transfer with EPIPE, 50 times in all. hidraw sends it as
        /// a SET_REPORT request (drivers/hid/hidraw.c 465-466 and 113-167),
        /// and refuses a report shorter than two bytes or longer than
        /// HID_MAX_BUFFER_SIZE, 16384 (129-140, include/linux/hid.h
        /// 590).</summary>
        internal static bool SetFeature(IntPtr handle, byte[] report, uint length)
        {
            if (!s_handles.TryGetValue((int)handle, out string path)) return Refuse(EBADF);
            if (report == null || length > report.Length || length > MaxRequestSize) return Refuse(EINVAL);
            for (int attempt = 1; ; attempt++)
            {
                if (ioctl((int)handle, HidiocSFeature(length), report) >= 0) return true;
                int error = Marshal.GetLastPInvokeError();
                if (error == EPIPE && attempt < 50) continue;
                Fail(path, "feature report", error);
                return Refuse(error);
            }
        }

        /// <summary>RawHidOutput's CloseHandle for a node
        /// <see cref="OpenHandle"/> opened: closes its file descriptor. False
        /// for any other handle, which this file leaves alone.</summary>
        internal static bool CloseHandle(IntPtr handle)
        {
            if (!s_handles.TryRemove((int)handle, out _)) return false;
            close((int)handle);
            return true;
        }

        /// <summary>The vendor and product of the HID device the node behind
        /// <paramref name="handle"/> reaches, from hidraw's HIDIOCGRAWINFO
        /// request (drivers/hid/hidraw.c 427-437). It asks the open node, so
        /// the answer is the device's the handle writes to, whatever device
        /// the path names by now. False for a handle
        /// <see cref="OpenHandle"/> did not open, or when the request
        /// fails.</summary>
        internal static bool IdsOf(IntPtr handle, out ushort vendor, out ushort product)
        {
            vendor = product = 0;
            if (!s_handles.ContainsKey((int)handle)) return false;
            var info = new byte[8];
            if (ioctl((int)handle, HIDIOCGRAWINFO, info) < 0) return false;
            vendor = (ushort)(info[4] | (info[5] << 8));
            product = (ushort)(info[6] | (info[7] << 8));
            return true;
        }

        /// <summary>The longest feature report of the device behind
        /// <paramref name="handle"/>, its report ID byte included, as
        /// HidP_GetCaps gives FeatureReportByteLength: the report descriptor
        /// read through hidraw's HIDIOCGRDESCSIZE and HIDIOCGRDESC requests
        /// (drivers/hid/hidraw.c 403-426), counted by
        /// <see cref="LongestFeatureReport"/>. 0 when the descriptor cannot
        /// be read.</summary>
        internal static int FeatureLengthOf(IntPtr handle)
        {
            if (!s_handles.ContainsKey((int)handle)) return 0;
            if (ioctl((int)handle, HIDIOCGRDESCSIZE, out int size) < 0 || size <= 0 || size > MaxDescriptorSize - 1) return 0;
            var request = new byte[4 + MaxDescriptorSize];
            request[0] = (byte)size;
            request[1] = (byte)(size >> 8);
            if (ioctl((int)handle, HIDIOCGRDESC, request) < 0) return 0;
            return LongestFeatureReport(request.AsSpan(4, size));
        }

        /// <summary>The byte length of a descriptor's longest feature report,
        /// counted as Wine's HID parser counts it for HidP_GetCaps
        /// (dlls/hidparse.sys/main.c 359-372 and 517-640 at wine 2df1ee2):
        /// each report ID's feature bits start at 8, for the ID byte, the
        /// first time a feature item names it, each Feature item adds its
        /// Report Size times its Report Count, and the longest report, in
        /// bytes rounded up, is the answer. Push and Pop keep and restore the
        /// three globals that count (Report Size, Report ID and Report Count),
        /// as Wine's push and pop keep every global (220-244). A descriptor
        /// that holds a long item, ends inside an item or pops more than it
        /// pushed gives 0. The kernel refuses each of them
        /// (drivers/hid/hid-core.c 787-816, 425-430 and 1342-1385), so no
        /// hidraw node it made has one, and Wine's parse fails on the last
        /// two (521-525 and 233-239).</summary>
        internal static int LongestFeatureReport(ReadOnlySpan<byte> descriptor)
        {
            var bits = new Dictionary<uint, uint>();
            var stack = new Stack<(uint Size, uint Id, uint Count)>();
            uint reportSize = 0, reportId = 0, reportCount = 0;
            uint longest = 0;
            int at = 0;
            while (at < descriptor.Length)
            {
                byte b = descriptor[at++];
                if ((b >> 4) == 15) return 0;
                int length = (b & 3) == 3 ? 4 : (b & 3);
                if (descriptor.Length - at < length) return 0;
                uint value = 0;
                for (int i = 0; i < length; i++) value |= (uint)descriptor[at + i] << (8 * i);
                at += length;
                switch (b & 0xFC)
                {
                    case 0xB0:
                        bits.TryGetValue(reportId, out uint have);
                        if (have == 0) have = 8;
                        have += reportSize * reportCount;
                        bits[reportId] = have;
                        longest = Math.Max(longest, (have + 7) / 8);
                        break;
                    case 0x74: reportSize = value; break;
                    case 0x84: reportId = value; break;
                    case 0x94: reportCount = value; break;
                    case 0xA4: stack.Push((reportSize, reportId, reportCount)); break;
                    case 0xB4:
                        if (stack.Count == 0) return 0;
                        (reportSize, reportId, reportCount) = stack.Pop();
                        break;
                }
            }
            return (int)longest;
        }

        /// <summary>Reads the feature report whose ID is in byte 0 of
        /// <paramref name="buffer"/> into it, asking for up to
        /// <paramref name="length"/> bytes: hidraw's HIDIOCGFEATURE request,
        /// asked once, as hid_get_feature_report asks it (the SDL fork's
        /// src/hidapi/linux/hid.c 1342-1350). hidraw passes the ID to the
        /// device's GET_REPORT, which usbhid asks with the length given and
        /// lands at byte 0, where the device's first byte replaces the ID,
        /// and answers the count the device sent (drivers/hid/hidraw.c
        /// 191-261, drivers/hid/usbhid/hid-core.c 872-904). That count, or -1
        /// on a failure.</summary>
        internal static int GetFeature(IntPtr handle, byte[] buffer, uint length)
        {
            if (!s_handles.TryGetValue((int)handle, out string path)) return -1;
            if (buffer == null || length < 2 || length > buffer.Length || length > MaxRequestSize) return -1;
            int read = ioctl((int)handle, HidiocGFeature(length), buffer);
            if (read < 0)
            {
                Fail(path, "feature read", Marshal.GetLastPInvokeError());
                return -1;
            }
            return read;
        }

        /// <summary>Sends the first <paramref name="length"/> bytes of
        /// <paramref name="report"/>, the report ID first, as a feature
        /// report, asked once: hidraw's HIDIOCSFEATURE request, which hidraw
        /// sends as a SET_REPORT request of that length (drivers/hid/hidraw.c
        /// 113-168, drivers/hid/usbhid/hid-core.c 906-940). It is
        /// <see cref="SetFeature"/> without its asking again on a stall, for
        /// a device whose own pacing answers a refused write.</summary>
        internal static bool SendFeature(IntPtr handle, byte[] report, uint length)
        {
            if (!s_handles.TryGetValue((int)handle, out string path)) return false;
            if (report == null || length < 2 || length > report.Length || length > MaxRequestSize) return false;
            if (ioctl((int)handle, HidiocSFeature(length), report) >= 0) return true;
            return Fail(path, "feature write", Marshal.GetLastPInvokeError());
        }

        static bool Refuse(int error)
        {
            Marshal.SetLastPInvokeError(error);
            return false;
        }

        static bool Fail(string path, string step, int error)
        {
            bool first;
            lock (s_said) first = s_said.Add((path, step, error));
            if (first) PadForge.Engine.SdlDiagLog.WriteLine($"HIDWRITE {step} failed on {path}, errno {error}");
            return false;
        }
    }

    /// <summary>The channel a Bliss-Box port's API runs over, the box's own
    /// until AnalogKeyboardHid.cs, where PadForge keeps its own, is in the build.
    /// BlissBoxPort, PadForge's own, opens the port's collection through
    /// <see cref="OpenShared"/> beside the reader SDL keeps on it
    /// (BlissBoxPort.cs 100 and 132), runs the feature reports
    /// IBlissBoxTransport asks for over it (BlissBoxPort.cs 179-196,
    /// BlissBoxSession.cs 13-30) and closes it (147). This channel does that
    /// over the port's hidraw node. Only the port's worker thread opens, uses
    /// and closes one (BlissBoxPort.cs 90-138).
    ///
    /// <para>SDL reads a port through evdev on Linux and gives its row the
    /// event node's path, /dev/input/event6 for the test port on a
    /// Raspberry Pi, which <see cref="BoundaryHidWrite.OpenHandle"/> takes to
    /// the hidraw node of the same HID device. The kernel gives an event
    /// node's number to the next device once a port leaves, and the worker
    /// opens its path again each second while the channel is down and once
    /// more at its end, so the channel opens only on a node whose device is a
    /// Bliss-Box port (BlissBoxProtocol.IsPort), asked of the open node
    /// (<see cref="BoundaryHidWrite.IdsOf"/>). On Windows the path of a HID
    /// interface names that one device.</para>
    ///
    /// <para><see cref="FeatureLength"/> is the collection's longest feature
    /// report with its report ID byte, as HidP_GetCaps gives it, from the
    /// node's report descriptor (<see cref="BoundaryHidWrite.FeatureLengthOf"/>).
    /// A GPA 4.86 port's is 257, report 22's 256 bytes and its ID, in the
    /// report descriptor at 0x125 of the firmware image (bliss-box-references,
    /// firmware). The session reads into a buffer that long or 197 bytes,
    /// whichever is more (BlissBoxSession.cs 606-611). A node whose
    /// descriptor cannot be read does not open.</para>
    ///
    /// <para>Each report goes out at the length the session built it, as
    /// hid_send_feature_report sends it (the SDL fork's src/hidapi/linux/hid.c
    /// 1320-1339), and as DeviceBuddy's commands reach a port on Linux through
    /// WebHID, eight bytes after report ID 18 (bliss_box_api.js 276-285 and
    /// 357-360 at 9356407, its README 129-162). A read asks for up to
    /// FeatureLength bytes and answers the count the device sent. Each is
    /// asked once, where the SDL fork's hidapi asks a stalled write again up
    /// to 50 times, since the API Tool warns that the adapter skips a
    /// controller poll for each control transfer (BlissBoxSession.cs 41-42)
    /// and the session paces a refused write itself. The kernel gives a
    /// device that does not answer 5 s (include/linux/usb.h 1939-1940,
    /// drivers/hid/uhid.c 196-198), and a call cannot be cut short there, so
    /// the session's own time limits are taken and not applied.</para></summary>
    internal sealed class AnalogKeyboardHidChannel : IDisposable
    {
        private readonly IntPtr _handle;
        private bool _closed;

        private AnalogKeyboardHidChannel(IntPtr handle, int featureLength)
        {
            _handle = handle;
            FeatureLength = featureLength;
        }

        /// <summary>Opens the port's node at <paramref name="path"/>, an
        /// event node's or a hidraw node's. Null when the node does not open,
        /// is no Bliss-Box port's or has no feature report.</summary>
        internal static AnalogKeyboardHidChannel OpenShared(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            IntPtr handle = BoundaryHidWrite.OpenHandle(path);
            if (handle == new IntPtr(-1)) return null;
            int featureLength = 0;
            if (BoundaryHidWrite.IdsOf(handle, out ushort vendor, out ushort product)
                && PadForge.Engine.Common.BlissBox.BlissBoxProtocol.IsPort(vendor, product))
                featureLength = BoundaryHidWrite.FeatureLengthOf(handle);
            if (featureLength < 2)
            {
                BoundaryHidWrite.CloseHandle(handle);
                return null;
            }
            PadForge.Engine.SdlDiagLog.WriteLine($"HIDWRITE Bliss-Box channel open on {path}, feature length {featureLength}");
            return new AnalogKeyboardHidChannel(handle, featureLength);
        }

        public int FeatureLength { get; }

        public bool SetFeature(byte[] report) => SetFeature(report, 0);

        /// <summary>The same write. <paramref name="timeoutMs"/> is taken and
        /// not applied (see the class's notes).</summary>
        public bool SetFeature(byte[] report, int timeoutMs)
            => !_closed && report != null && BoundaryHidWrite.SendFeature(_handle, report, (uint)report.Length);

        public int GetFeature(byte[] buffer)
        {
            if (_closed || buffer == null) return -1;
            return BoundaryHidWrite.GetFeature(_handle, buffer, (uint)Math.Min(buffer.Length, FeatureLength));
        }

        internal void Close()
        {
            if (_closed) return;
            _closed = true;
            BoundaryHidWrite.CloseHandle(_handle);
        }

        public void Dispose() => Close();
    }
}
