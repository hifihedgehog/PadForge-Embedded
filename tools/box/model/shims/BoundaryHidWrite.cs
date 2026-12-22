// PlayStationEffectWriter.cs's kernel32 imports and its two Windows write
// methods, WriteReport and WriteOnHandle, stay out of the box
// (model/lines.json), and the box's WriteReport calls this file. Its
// IsBluetoothPath asks BusOf first, since a hidraw path's text does not
// name the transport. DeviceTransport.LinkOf asks LinkOf for a hidraw
// path, which names no node in the Windows device tree it walks.
// RawHidOutput.cs's kernel32 and hid.dll imports are methods of the same
// names on the box (model/lines.json), which open a hidraw node, write to
// it, send it feature reports and close it through OpenHandle, WriteHandle,
// SetFeature and CloseHandle here.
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
    /// (InputManager.Step2.UpdateInputStates.cs 1844-1874 at bb59658c8), and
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

        static readonly HashSet<(string Path, string Step, int Error)> s_said = new();

        /// <summary>A node RawHidOutput holds open: the path it was opened
        /// by, and the length its reports go out at, 0 for the length the
        /// caller built (<see cref="ReportLengthOf"/>).</summary>
        readonly record struct Held(string Path, int ReportLength);

        /// <summary>The nodes RawHidOutput holds open, by file
        /// descriptor.</summary>
        static readonly ConcurrentDictionary<int, Held> s_handles = new();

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
        /// bb59658c8). Each lookup is a file-status call through sysfs, 9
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
        /// (drivers/hid/hidraw.c 628). A pad SDL reads through evdev has its
        /// event node for a path, and its bus is the input device's own
        /// (<see cref="InputFile"/>), which a HID device's inputs take from
        /// the HID device (drivers/hid/hid-input.c 2116). Null for any other
        /// path, or when the file cannot be read.</summary>
        internal static int? BusOf(string path)
            => HidIdOf(path)?.Bus ?? (InputFile(path, "id/bustype") is string text && Hex(text) is uint bus ? (int)bus : null);

        /// <summary>The device's own name for itself on its link, which on
        /// Bluetooth is its address: the HID_UNIQ line of a hidraw node's
        /// device (hid_uevent, drivers/hid/hid-core.c 2950), or an event
        /// node's uniq file. BlueZ gives it to the kernel as it makes the
        /// device (src/shared/uhid.c 417-427 at 5.82), as the kernel's own
        /// HIDP does (net/bluetooth/hidp/core.c 809-810). Null for any other
        /// path, or when there is none.</summary>
        internal static string UniqOf(string path)
        {
            string uniq = null;
            if (NumberOf(path) is string number)
            {
                try
                {
                    foreach (string line in File.ReadAllText("/sys/class/hidraw/hidraw" + number + "/device/uevent").Split('\n'))
                        if (line.StartsWith("HID_UNIQ=", StringComparison.Ordinal)) uniq = line.Substring(9);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            else uniq = InputFile(path, "uniq");
            return string.IsNullOrEmpty(uniq) ? null : uniq;
        }

        /// <summary>A file of the input device behind an event node's path,
        /// /dev/input/event and its digits, with its line's end taken off, or
        /// null. The kernel gives each input device its bus in id/bustype, in
        /// hex, and its uniq in a file of that name (drivers/input/input.c
        /// 1449-1459 and 1253-1267).</summary>
        static string InputFile(string path, string file)
        {
            const string Node = "/dev/input/event";
            if (path == null || path.Length == Node.Length || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            for (int i = Node.Length; i < path.Length; i++)
                if (path[i] < '0' || path[i] > '9') return null;
            try { return File.ReadAllText("/sys/class/input/event" + path.Substring(Node.Length) + "/device/" + file).TrimEnd('\n'); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        /// <summary>The three numbers of the same line: the bus, the vendor
        /// and the product (hid_uevent writes "%04X:%08X:%08X").</summary>
        internal static (int Bus, ushort Vendor, ushort Product)? HidIdOf(string path)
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
                string[] id = line.Substring(7).Split(':');
                return id.Length == 3 && Hex(id[0]) is uint bus && Hex(id[1]) is uint vendor && Hex(id[2]) is uint product
                    ? ((int)bus, (ushort)vendor, (ushort)product) : null;
            }
            return null;
        }

        static uint? Hex(string text)
            => uint.TryParse(text, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out uint value) ? value : null;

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

        // _IOR('H', 0x03, struct hidraw_devinfo) (include/uapi/linux/hidraw.h
        // 27-31 and 36): direction read 2 << 30, size 8 << 16, type 'H' << 8,
        // number 3. The struct holds the bus in four bytes, then the vendor
        // and the product in two each, and the kernel fills it from the HID
        // device behind the open node (drivers/hid/hidraw.c 427-437).
        const ulong HIDIOCGRAWINFO = 0x80084803;

        /// <summary>The length a wheel's reports go out at. A Thrustmaster
        /// wheel's report is 64 bytes with its report ID, or 32 on a T300RS in
        /// PS4 mode, and every report to it is filled up to that length with
        /// zeroes: hid-tmff2 does so (src/tmt300rs/hid-tmt300rs.c 7-8 and
        /// 457-474 at 8187920, and the 63-byte buffers of its other wheels),
        /// and so does PadForge on Windows, where it pads to the length the
        /// device's descriptor gives (ThrustmasterRawHidWriter.cs 22-24 and
        /// RawHidOutput.cs 355-368 at bb59658c8). On the box that length is
        /// never known (model/lines.json, RawHidOutput.cs), so it is held
        /// here for these wheels. Only a wheel in PS4 mode is sent reports
        /// longer than its own, the 39 bytes of a condition and the 33 of a
        /// wave, and its first 32 bytes go out: hid-tmff2 sends 31 bytes of
        /// its buffer and the ID (hid-tmt300rs.c 475-478 and 1452-1457), and
        /// Windows' HID class hands the device a report's own length of a
        /// longer write (Wine's dlls/hidclass.sys/device.c 474-506 at
        /// 2df1ee2). 0, for the length the caller built, for any
        /// other device. A Fanatec wheel's report is the 8 bytes PadForge
        /// builds (hid-fanatecff's hid-ftec.c 173-204 at c16e4ef).</summary>
        static int ReportLengthOf(ushort vendor, ushort product)
            => !ThrustmasterRawHidWriter.IsThrustmasterWheel(vendor, product) ? 0
                : product == 0xB66D ? 32 : 64;

        // The reports that open a wheel for force feedback, which on Windows
        // are the wheel's driver's part and on Linux the kernel driver's.
        // Report 0x60 of a Thrustmaster wheel: 02 and the gain's high byte
        // (t300rs_set_gain, hid-tmt300rs.c 1202-1222), then 01 05
        // (t300rs_send_open, 1265-1276). hid-tmff2 sends the gain at its
        // probe and the open when a program opens the wheel
        // (src/hid-tmff2.c 643-647 and 489-501). The gain here is full, as
        // PadForge sets it on Windows through SDL
        // (SdlDeviceWrapper.cs 1117-1119).
        static readonly byte[][] s_openT300rs =
        {
            new byte[] { 0x60, 0x02, 0xFF },
            new byte[] { 0x60, 0x01, 0x05 },
        };

        // The T248, the TX, the TS-XW and the TS-PC take seven packets first,
        // whose first byte is on the wire as it stands here, and 01 04 before
        // 01 05 (src/tmt248/hid-tmt248.c 9-15, 131-164 and 195-209, with the
        // same bytes in hid-tmtx.c, hid-tmtsxw.c and hid-tmtspc.c).
        static readonly byte[][] s_openT248 =
        {
            new byte[] { 0x42, 0x01 },
            new byte[] { 0x0A, 0x04, 0x90, 0x03 },
            new byte[] { 0x0A, 0x04, 0x00, 0x0C },
            new byte[] { 0x0A, 0x04, 0x12, 0x10 },
            new byte[] { 0x0A, 0x04, 0x00, 0x06 },
            new byte[] { 0x0A, 0x04, 0x00, 0x0E },
            new byte[] { 0x0A, 0x04, 0x00, 0x0E, 0x01 },
            new byte[] { 0x60, 0x02, 0xFF },
            new byte[] { 0x60, 0x01, 0x04 },
            new byte[] { 0x60, 0x01, 0x05 },
        };

        // A Fanatec base's, which hid-fanatecff sends every base before its
        // range (ftecff_init, hid-ftecff.c 1198-1214). It sends some bases
        // report 0xFF first, to read their tuning menu (1183-1196), which
        // PadForge does not show, so those stay out.
        static readonly byte[][] s_openFanatec =
        {
            new byte[] { 0x01, 0xF8, 0x09, 0x01, 0x06, 0xFF, 0x01, 0x00 },
            new byte[] { 0x01, 0xF8, 0x09, 0x01, 0x06, 0xFF, 0x00, 0x00 },
            new byte[] { 0x01, 0xF8, 0x09, 0x01, 0x06, 0xFF, 0x04, 0x00 },
        };

        static byte[][] OpeningOf(ushort vendor, ushort product)
        {
            if (FanatecRawHidWriter.IsFanatecWheel(vendor, product)) return s_openFanatec;
            if (!ThrustmasterRawHidWriter.IsThrustmasterWheel(vendor, product)) return null;
            return product is 0xB66E or 0xB66F or 0xB66D ? s_openT300rs : s_openT248;
        }

        /// <summary>RawHidOutput's CreateFileW: opens the node at
        /// <paramref name="path"/> as <see cref="Write"/> does, and answers a
        /// handle that is its file descriptor, or INVALID_HANDLE_VALUE, -1,
        /// when the open fails or the node is no hidraw node.
        ///
        /// <para>A Thrustmaster or a Fanatec wheel is opened for force
        /// feedback here, before the first report PadForge writes to it. The
        /// handle lasts until the wheel is unplugged or a write to it fails
        /// (RawHidOutput.Write and ResetDevice), so a wheel that comes back
        /// is opened again. An opening report that fails closes the node and
        /// fails the open, and PadForge asks again as it does for a wheel
        /// that is not ready yet
        /// (InputManager.Step2.UpdateInputStates.cs 1870-1874).</para></summary>
        internal static IntPtr OpenHandle(string path)
        {
            if (string.IsNullOrEmpty(path)) return new IntPtr(-1);
            int fd = Open(path);
            if (fd < 0) return new IntPtr(-1);
            var info = new byte[8];
            ushort vendor = 0, product = 0;
            if (ioctl(fd, HIDIOCGRAWINFO, info) >= 0)
            {
                vendor = BitConverter.ToUInt16(info, 4);
                product = BitConverter.ToUInt16(info, 6);
            }
            int length = ReportLengthOf(vendor, product);
            foreach (byte[] report in OpeningOf(vendor, product) ?? Array.Empty<byte[]>())
            {
                byte[] sized = report;
                if (sized.Length < length) Array.Resize(ref sized, length);
                if (write(fd, sized, sized.Length) >= 0) continue;
                int error = Marshal.GetLastPInvokeError();
                Fail(path, "opening report", error);
                close(fd);
                Marshal.SetLastPInvokeError(error);
                return new IntPtr(-1);
            }
            s_handles[fd] = new Held(path, length);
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
        /// WriteOnHandle would wait (RawHidOutput.cs 177-181). A report
        /// shorter than the wheel's reports is filled up with zeroes, and a
        /// longer one is cut (<see cref="ReportLengthOf"/>).</summary>
        internal static unsafe bool WriteHandle(IntPtr handle, IntPtr buffer, uint length, out uint written)
        {
            written = 0;
            if (!s_handles.TryGetValue((int)handle, out Held held)) return Refuse(EBADF);
            nint sent;
            if (held.ReportLength > 0 && length != (uint)held.ReportLength)
            {
                Span<byte> sized = stackalloc byte[held.ReportLength];
                sized.Clear();
                new ReadOnlySpan<byte>((void*)buffer, (int)Math.Min(length, (uint)held.ReportLength)).CopyTo(sized);
                fixed (byte* first = sized) sent = write((int)handle, (IntPtr)first, sized.Length);
            }
            else sent = write((int)handle, buffer, (nint)length);
            if (sent < 0)
            {
                int error = Marshal.GetLastPInvokeError();
                Fail(held.Path, "write", error);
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
            if (!s_handles.TryGetValue((int)handle, out Held held)) return Refuse(EBADF);
            if (report == null || length > report.Length || length > MaxRequestSize) return Refuse(EINVAL);
            for (int attempt = 1; ; attempt++)
            {
                if (ioctl((int)handle, HidiocSFeature(length), report) >= 0) return true;
                int error = Marshal.GetLastPInvokeError();
                if (error == EPIPE && attempt < 50) continue;
                Fail(held.Path, "feature report", error);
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
}
