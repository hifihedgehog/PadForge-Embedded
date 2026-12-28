// PlayStationEffectWriter.cs's kernel32 imports and its two Windows write
// methods, WriteReport and WriteOnHandle, stay out of the box
// (model/lines.json), and the box's WriteReport calls this file. Its
// IsBluetoothPath asks BusOf first, since a hidraw path's text does not
// name the transport. DeviceTransport.LinkOf asks LinkOf for a hidraw
// path, which names no node in the Windows device tree it walks.
// RawHidOutput.cs's kernel32 and hid.dll imports are methods of the same
// names on the box (model/lines.json), which open a hidraw node, write to
// it, send it feature reports and close it through OpenHandle, WriteHandle,
// WaitWrite, WriteResult, SetFeature and CloseHandle here, and start a report
// they do not wait for through NewEvent, StartHandle, GiveUp and
// StartedResult.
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
    /// which PadForge's vendor writers open (RawHidOutput.cs 107-114). Such a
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
    /// gives up after 1000 ms (PlayStationEffectWriter.cs 391).
    /// <see cref="Write"/> takes the kernel's time, and RawHidOutput's writes
    /// end when PadForge gives up on them (<see cref="Held"/>).</para>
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

        // include/uapi/asm-generic/errno-base.h 13, 17, 20, 23, 26 and 36,
        // and errno.h 93.
        const int EBADF = 9;
        const int EACCES = 13;
        const int EBUSY = 16;
        const int ENODEV = 19;
        const int EINVAL = 22;
        const int EPIPE = 32;
        const int ETIMEDOUT = 110;

        /// <summary>HIDIOCSFEATURE(len), _IOC(_IOC_WRITE|_IOC_READ, 'H',
        /// 0x06, len) (include/uapi/linux/hidraw.h 40): direction 3 shifted
        /// left by 30, size len by 16, type 'H' by 8, number 6. The size takes
        /// 14 bits (include/uapi/asm-generic/ioctl.h 32), so a length up to
        /// 16383 can be asked for.</summary>
        static ulong HidiocSFeature(uint length) => 0xC0004806UL | ((ulong)length << 16);
        const uint MaxRequestSize = (1 << 14) - 1;

        static readonly HashSet<(string Path, string Step, int Error)> s_said = new();

        /// <summary>The nodes RawHidOutput holds open, by handle. A handle is
        /// a number of its own and never comes again, so one that was closed
        /// names no node opened later.</summary>
        static readonly ConcurrentDictionary<nint, Held> s_handles = new();
        static long s_lastHandle;

        /// <summary>The events RawHidOutput made, by handle, each with the
        /// node whose started report it tells of, or null while there is
        /// none.</summary>
        static readonly ConcurrentDictionary<nint, Held> s_events = new();

        // include/uapi/linux/input.h 256, 258 and 269.
        internal const int BUS_USB = 0x03;
        internal const int BUS_BLUETOOTH = 0x05;
        internal const int BUS_I2C = 0x18;

        /// <summary>What the path of one of a node's top-level collections
        /// has after the node's: the collection's place in the node, from 1, in
        /// two hex digits, as Windows writes it in a collection's path
        /// (BoxHidDevices.PresentCollections).</summary>
        internal const string Collection = "&col";

        /// <summary>The number of a hidraw node's path, /dev/hidraw and its
        /// digits, or of one of the node's collections, read from the text
        /// alone. Null for any other path.</summary>
        static string NumberOf(string path)
        {
            const string Node = "/dev/hidraw";
            if (path == null || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            int end = path.IndexOf(Collection, StringComparison.Ordinal);
            if (end < 0) end = path.Length;
            else if (!uint.TryParse(path.AsSpan(end + Collection.Length), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out _)) return null;
            if (end == Node.Length) return null;
            string number = path.Substring(Node.Length, end - Node.Length);
            foreach (char c in number)
                if (c < '0' || c > '9') return null;
            return number;
        }

        /// <summary>The node a path of <see cref="IsHidrawPath"/> names,
        /// hidraw and its number, or null for any other path.</summary>
        internal static string NodeNameOf(string path) => NumberOf(path) is string number ? "hidraw" + number : null;

        /// <summary>True for the path of a hidraw node or of one of its
        /// collections, whether the node is there now or not.</summary>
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
        /// none on Windows (DeviceTransport.cs 216-218 at 87cb34a07). Nor does a node that
        /// is gone, nor any other bus. An event node is asked the same way: a
        /// wired Xbox controller has no other, and neither have some keyboards
        /// and mice.</summary>
        internal static DeviceLink LinkOf(string path)
        {
            string node = DeviceNodeOf(path);
            switch (BusOf(node))
            {
                case BUS_BLUETOOTH: return DeviceLink.Bluetooth;
                case BUS_I2C: return DeviceLink.I2c;
                case BUS_USB: return HasUsbDeviceAbove(node) ? DeviceLink.Usb : DeviceLink.None;
                default: return DeviceLink.None;
            }
        }

        /// <summary>The bus of the device that a row or a controller names by
        /// <paramref name="path"/>, or null for a path that names no node.
        /// SDL's GUID tells it where it names USB or Bluetooth, since SDL took
        /// it from the same bus as the controller came
        /// (SDL_hidapijoystick.c 1154-1159 and linux/SDL_sysjoystick.c 345 at
        /// 7bd9f13988). The node cannot tell for a controller that is away:
        /// the kernel gives its number to the next device.</summary>
        internal static int? BusOf(string path, string sdlGuid)
        {
            string node = DeviceNodeOf(path);
            if (node == null) return null;
            int bus = Recording.RecorderReaderPlan.Bus(sdlGuid);
            return bus == BUS_USB || bus == BUS_BLUETOOTH ? bus : BusOf(node);
        }

        /// <summary>The link of such a device. A controller that SDL found on
        /// USB stays there when its node is gone or is a wireless device's
        /// now.</summary>
        internal static DeviceLink LinkOf(string path, string sdlGuid)
        {
            int? now = BusOf(DeviceNodeOf(path));
            bool notItsOwn = now == null || now == BUS_BLUETOOTH;
            return notItsOwn && Recording.RecorderReaderPlan.Bus(sdlGuid) == BUS_USB ? DeviceLink.Usb : LinkOf(path);
        }

        /// <summary>The node in /dev that a path names: a hidraw or an event
        /// node itself, and for the Windows path of one of the box's keyboards
        /// and mice the node behind it. Null for any other path.</summary>
        internal static string DeviceNodeOf(string path)
        {
            if (path != null && path.StartsWith(@"\\?\HID#", StringComparison.OrdinalIgnoreCase)) path = BoxHidDevices.RawInputNodeOf(path);
            return IsHidrawPath(path) || BoxHidDevices.EventName(path) != null ? path : null;
        }

        /// <summary>Whether a USB device is above a hidraw or an event node
        /// in sysfs, found as udev finds the parent
        /// hidapi asks for (systemd v252, src/libsystemd/sd-device/sd-device.c
        /// 1198-1229). The walk starts at the folder above the node's own,
        /// which its class link names, and climbs to /sys (1025-1053). A
        /// folder there is a device when it holds a uevent file (185-202). A
        /// device's subsystem is the last part of its subsystem link's target
        /// (1131-1178, src/basic/fs-util.c 157-176), and its type is the
        /// DEVTYPE line of its uevent (686-687 and 1180-1196). The first
        /// device in the usb subsystem whose type is usb_device
        /// answers.</summary>
        static bool HasUsbDeviceAbove(string path)
        {
            string link = NodeNameOf(path) is { } hidraw ? BoxHidDevices.HidrawClass + "/" + hidraw
                : BoxHidDevices.EventName(path) is { } input ? BoxHidDevices.InputClass + "/" + input : null;
            if (link == null) return false;
            try
            {
                string node = Directory.ResolveLinkTarget(link, true)?.FullName;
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
                    foreach (string line in File.ReadAllText(BoxHidDevices.HidrawClass + "/hidraw" + number + "/device/uevent").Split('\n'))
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
            try { return File.ReadAllText(BoxHidDevices.InputClass + "/event" + path.Substring(Node.Length) + "/device/" + file).TrimEnd('\n'); }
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
            try { uevent = File.ReadAllText(BoxHidDevices.HidrawClass + "/hidraw" + number + "/device/uevent"); }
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

        /// <summary>Opens <paramref name="node"/> read and write
        /// and checks that it answers hidraw's request for its report
        /// descriptor's size, as hidapi's Linux backend opens a device: an open
        /// refused with EACCES is asked again 1 ms later, 50 times in all,
        /// since udev may still be setting the node's permissions (1198-1207),
        /// and then the size is asked (1213-1219). The file descriptor, or -1
        /// when either step fails, with the step and its errno.</summary>
        static int Open(string node, out string step, out int error)
        {
            step = "open";
            error = 0;
            int fd = -1;
            for (int attempt = 1; attempt <= 50; attempt++)
            {
                fd = open(node, O_RDWR | O_CLOEXEC);
                if (fd >= 0) break;
                error = Marshal.GetLastPInvokeError();
                if (error != EACCES) break;
                Thread.Sleep(1);
            }
            if (fd < 0) return -1;
            error = 0;
            step = "descriptor size";
            if (ioctl(fd, HIDIOCGRDESCSIZE, out _) < 0)
            {
                error = Marshal.GetLastPInvokeError();
                close(fd);
                return -1;
            }
            return fd;
        }

        /// <summary>The hidraw node a path opens: a hidraw node's own, for
        /// one of its collections the node, or for an input event node's the
        /// one of the same HID device
        /// (<see cref="HidrawOf"/>). A path that is neither fails here, with
        /// ENODEV and unopened (see the class's notes), and gives
        /// null.</summary>
        static string NodeOf(string path)
        {
            string node = NodeNameOf(path) is string name ? "/dev/" + name : HidrawOf(path);
            if (node != null) return node;
            Fail(path, "hidraw path", ENODEV);
            Marshal.SetLastPInvokeError(ENODEV);
            return null;
        }

        /// <summary>Writes <paramref name="report"/>, its report ID first, to
        /// the hidraw node at <paramref name="path"/>. True when the write
        /// succeeds, whatever count the kernel answers, as hid_write hands its
        /// caller the count (1244-1247) and PadForge's Windows write takes any
        /// completed write (PlayStationEffectWriter.cs 405).</summary>
        internal static bool Write(string path, byte[] report)
        {
            if (string.IsNullOrEmpty(path) || report == null || report.Length == 0) return false;
            string node = NodeOf(path);
            if (node == null) return false;
            int fd = Open(node, out string step, out int error);
            if (fd < 0) return Fail(path, step, error);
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
        // (SdlDeviceWrapper.cs 1117-1119 at 7c6027999).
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

        /// <summary>How long the caller of <see cref="OpenHandle"/> waits for
        /// a node to open, and for a wheel's opening reports with it: the time
        /// PadForge gives a write (RawHidOutput.cs 304).</summary>
        const uint OpenLimitMs = 1000;

        /// <summary>One node RawHidOutput holds open, and every call on it
        /// that can wait in the kernel, which a thread of this file makes
        /// (<see cref="Writers"/>), so PadForge's thread waits no longer than
        /// it means to.
        ///
        /// <para>On Windows PadForge writes with an OVERLAPPED, waits up to a
        /// second and takes the write back with CancelIo (RawHidOutput.cs
        /// 304-337). A hidraw write has no such form. hidraw_write sends the
        /// report before it returns (drivers/hid/hidraw.c 170-181), usbhid
        /// waits for the transfer up to USB_CTRL_SET_TIMEOUT, 5000 ms
        /// (drivers/hid/usbhid/hid-core.c 958-960), and no signal ends that
        /// wait (drivers/usb/core/message.c 66-72). hidraw holds one lock for
        /// all of its nodes meanwhile, which opening and closing any of them
        /// needs for itself (hidraw.c 174, 294 and 372). So the open, the
        /// opening reports, each write and the close are all made on the
        /// thread.</para>
        ///
        /// <para>The thread alone closes the descriptor, after its last call
        /// has returned, so the kernel cannot give the number to another
        /// device while a report may still go out on it. A report whose
        /// handle is closed before the thread began to write it is dropped.
        /// One that is in the kernel by then cannot be taken back, and goes
        /// out if the device answers again within the kernel's 5 s. Until it
        /// has ended the node is in <see cref="s_stuck"/> and is not opened
        /// again, so nothing passes it and PadForge's thread is not held a
        /// second time.</para></summary>
        sealed class Held
        {
            readonly object _gate = new();
            int _fd = -1;
            string _step;
            byte[] _report = Array.Empty<byte>();
            int _reportLength;
            int _length;
            int _writes;
            bool _asked;     // a report waits for the thread
            bool _calling;   // the thread is in the open or in a write
            bool _ended;     // the open or the last write has returned
            bool _late;      // the caller gave up on it before it did
            bool _closed;    // the caller is done with the node
            nint _sent;
            int _error;

            internal Held(string path, string node)
            {
                Path = path;
                Node = node;
                _calling = true;
            }

            /// <summary>The path the node was opened by.</summary>
            internal string Path { get; }

            /// <summary>The hidraw node behind it.</summary>
            internal string Node { get; }

            internal int Descriptor => _fd;

            /// <summary>The thread's part: opens the node, writes each report
            /// it is given and closes the node once the caller is done with
            /// it. It makes the calls and notes how they ended, and the
            /// caller prints a failure.</summary>
            internal void Run()
            {
                int fd = OpenNode(out int error);
                nint sent = fd;
                while (Next(sent, error))
                {
                    sent = write(fd, _report, _length);
                    error = sent < 0 ? Marshal.GetLastPInvokeError() : 0;
                }
                if (fd >= 0) close(fd);
            }

            /// <summary>Notes how the thread's call ended and waits for a
            /// report to write. False once the caller is done with the node,
            /// or when it did not open.</summary>
            bool Next(nint sent, int error)
            {
                lock (_gate)
                {
                    _sent = sent;
                    _error = error;
                    _calling = false;
                    _ended = true;
                    lock (s_stuck) s_stuck.Remove(this);
                    Monitor.PulseAll(_gate);
                    if (_fd < 0) return false;
                    while (!_asked && !_closed) Monitor.Wait(_gate);
                    if (_closed) return false;
                    _asked = false;
                    _calling = true;
                    return true;
                }
            }

            /// <summary>Opens the node and sends a wheel its opening reports
            /// (<see cref="OpeningOf"/>), each at the wheel's length, and no
            /// further one once the caller is done with the node. The
            /// descriptor, or -1 with the errno.</summary>
            int OpenNode(out int error)
            {
                int fd = Open(Node, out string step, out error);
                if (fd >= 0)
                {
                    step = "opening report";
                    var info = new byte[8];
                    ushort vendor = 0, product = 0;
                    if (ioctl(fd, HIDIOCGRAWINFO, info) >= 0)
                    {
                        vendor = BitConverter.ToUInt16(info, 4);
                        product = BitConverter.ToUInt16(info, 6);
                    }
                    _reportLength = ReportLengthOf(vendor, product);
                    foreach (byte[] report in OpeningOf(vendor, product) ?? Array.Empty<byte[]>())
                    {
                        byte[] sized = report;
                        if (sized.Length < _reportLength) Array.Resize(ref sized, _reportLength);
                        lock (_gate) error = _closed ? ETIMEDOUT : 0;
                        if (error == 0 && write(fd, sized, sized.Length) < 0) error = Marshal.GetLastPInvokeError();
                        if (error == 0) continue;
                        close(fd);
                        fd = -1;
                        break;
                    }
                }
                lock (_gate)
                {
                    _fd = fd;
                    _step = step;
                }
                return fd;
            }

            /// <summary>Gives the thread a copy of a report, filled up with
            /// zeroes or cut to the wheel's length. False while it has
            /// one.</summary>
            internal bool Ask(ReadOnlySpan<byte> report)
            {
                lock (_gate)
                {
                    if (_closed || _asked || _calling) return false;
                    _length = _reportLength > 0 ? _reportLength : report.Length;
                    if (_report.Length < _length) _report = new byte[_length];
                    report = report.Slice(0, Math.Min(report.Length, _length));
                    report.CopyTo(_report);
                    _report.AsSpan(report.Length, _length - report.Length).Clear();
                    _writes++;
                    _asked = true;
                    _ended = false;
                    _late = false;
                    Monitor.PulseAll(_gate);
                    return true;
                }
            }

            /// <summary>Waits up to <paramref name="ms"/> for the open or the
            /// write to end. False once the time is up, and from then on it
            /// has failed for the caller, however it ends. A report the thread
            /// has not begun to write is dropped, and a call that is in the
            /// kernel keeps the node in <see cref="s_stuck"/> until it
            /// returns. <paramref name="again"/> says that the report may
            /// still go out and that the caller will open the node and send it
            /// again: RawHidOutput.Write does so when a handle it kept fails,
            /// one that has written before, and not when a new one does
            /// (93-139).</summary>
            internal bool Wait(uint ms, out bool again)
            {
                again = false;
                long until = Environment.TickCount64 + ms;
                lock (_gate)
                {
                    while (!_ended)
                    {
                        long left = until - Environment.TickCount64;
                        if (left > 0)
                        {
                            Monitor.Wait(_gate, (int)Math.Min(left, int.MaxValue));
                            continue;
                        }
                        LetGo();
                        again = _calling && _writes > 1;
                        return false;
                    }
                    return true;
                }
            }

            /// <summary>The open or the write has failed for the caller,
            /// however it ends. The caller holds the gate.</summary>
            void LetGo()
            {
                _late = true;
                _asked = false;
                if (!_calling) return;
                lock (s_stuck) s_stuck.Add(this);
            }

            /// <summary>Whether the write has ended, after up to
            /// <paramref name="ms"/>. Unlike <see cref="Wait"/> it only looks:
            /// a report that is still on its way stays so.</summary>
            internal bool Arrived(uint ms)
            {
                long until = Environment.TickCount64 + ms;
                lock (_gate)
                {
                    while (!_ended)
                    {
                        long left = until - Environment.TickCount64;
                        if (left <= 0) return false;
                        Monitor.Wait(_gate, (int)Math.Min(left, int.MaxValue));
                    }
                    return true;
                }
            }

            /// <summary>Gives up a write that has not ended, as
            /// <see cref="Wait"/> does once its time is over.</summary>
            internal bool GiveUp()
            {
                lock (_gate)
                {
                    if (_ended) return false;
                    LetGo();
                    return true;
                }
            }

            /// <summary>How the open or the last write ended for the caller: 0
            /// and what the call answered, or its errno, ETIMEDOUT when
            /// <see cref="Wait"/> gave up on it.</summary>
            internal int Result(out nint sent, out string step)
            {
                lock (_gate)
                {
                    sent = _sent;
                    step = _writes > 0 ? "write" : _step ?? "open";
                    return _late ? ETIMEDOUT : _error;
                }
            }

            /// <summary>The caller is done with the node. The thread closes it
            /// once it is out of the kernel, so this never waits.</summary>
            internal void Close()
            {
                lock (_gate)
                {
                    _closed = true;
                    _asked = false;
                    Monitor.PulseAll(_gate);
                }
            }
        }

        /// <summary>The nodes whose open or write was given up while the
        /// kernel has it still.</summary>
        static readonly HashSet<Held> s_stuck = new();

        static bool Stuck(string node)
        {
            lock (s_stuck)
            {
                foreach (Held held in s_stuck)
                    if (held.Node == node) return true;
                return false;
            }
        }

        /// <summary>The threads that serve the open nodes, one node each from
        /// its open to its close. A thread waits a while for another node
        /// after that, since the DualSense relay opens and closes one for
        /// each report (RawHidOutput.WriteOnce). The input loop and the threads
        /// that pace sound and vibration run ahead of the ordinary ones, and
        /// they wait here for a write to end. So these threads run ahead too,
        /// or on a busy processor the caller would wait behind every ordinary
        /// thread, which it did not when it made the write itself.</summary>
        static class Writers
        {
            /// <summary>The call by which PadForge's own loops ask for their
            /// turn, answered by timeBeginPeriod in winshim.c. The thread ends
            /// ahead, so the request is never taken back.</summary>
            [DllImport("winmm.dll")]
            static extern uint timeBeginPeriod(uint uPeriod);

            const int IdleMs = 10000;
            static readonly Queue<Held> s_waiting = new();
            static int s_free;

            internal static void Serve(Held held)
            {
                lock (s_waiting)
                {
                    s_waiting.Enqueue(held);
                    if (s_free >= s_waiting.Count)
                    {
                        Monitor.Pulse(s_waiting);
                        return;
                    }
                }
                new Thread(Work) { IsBackground = true, Name = "HID writer" }.Start();
            }

            static void Work()
            {
                // Without the stand-in for Windows' libraries no thread runs
                // ahead, the caller's included.
                try { timeBeginPeriod(1); }
                catch (DllNotFoundException) { }
                for (;;)
                {
                    Held held;
                    lock (s_waiting)
                    {
                        s_free++;
                        bool time = true;
                        while (s_waiting.Count == 0 && time) time = Monitor.Wait(s_waiting, IdleMs);
                        s_free--;
                        if (s_waiting.Count == 0) return;
                        held = s_waiting.Dequeue();
                    }
                    held.Run();
                }
            }
        }

        /// <summary>The open node whose report this thread has given up or
        /// waits for, between WriteFile and GetOverlappedResult, which
        /// WriteOnHandle calls on one thread (RawHidOutput.cs 318-334).</summary>
        [ThreadStatic] static Held t_write;

        /// <summary>The node whose report this thread gave up on a handle
        /// PadForge had kept, until the thread opens a node again.</summary>
        [ThreadStatic] static string t_again;

        /// <summary>RawHidOutput's CreateFileW: opens the node at
        /// <paramref name="path"/> as <see cref="Write"/> does, and answers a
        /// handle, or INVALID_HANDLE_VALUE, -1, when the open fails or the
        /// node is no hidraw node.
        ///
        /// <para>A Thrustmaster or a Fanatec wheel is opened for force
        /// feedback here, before the first report PadForge writes to it. The
        /// handle lasts until the wheel is unplugged or a write to it fails
        /// (RawHidOutput.Write and ResetDevice), so a wheel that comes back
        /// is opened again. An opening report that fails closes the node and
        /// fails the open, and PadForge asks again as it does for a wheel
        /// that is not ready yet
        /// (InputManager.Step2.UpdateInputStates.cs 1870-1874 at 7c6027999). So does an
        /// open that takes longer than <see cref="OpenLimitMs"/>, the opening
        /// reports counted in.</para>
        ///
        /// <para>Two opens are refused at once, with EBUSY. A node whose last
        /// call was given up stays shut until the kernel lets go of it. And
        /// the open with which RawHidOutput.Write tries a report again, after
        /// its kept handle ran out of time (93-129), is refused even when the
        /// call has just ended: the report may have reached the wheel by
        /// then, and would go out twice.</para></summary>
        internal static IntPtr OpenHandle(string path)
        {
            string again = t_again;
            t_again = null;
            if (string.IsNullOrEmpty(path)) return new IntPtr(-1);
            string node = NodeOf(path);
            if (node == null) return new IntPtr(-1);
            if (node == again || Stuck(node))
            {
                Marshal.SetLastPInvokeError(EBUSY);
                return new IntPtr(-1);
            }
            var held = new Held(path, node);
            Writers.Serve(held);
            held.Wait(OpenLimitMs, out _);
            int error = held.Result(out _, out string step);
            if (error != 0)
            {
                held.Close();
                Fail(path, step, error);
                Marshal.SetLastPInvokeError(error);
                return new IntPtr(-1);
            }
            nint handle = (nint)Interlocked.Increment(ref s_lastHandle);
            s_handles[handle] = held;
            return handle;
        }

        // Win32's ERROR_IO_PENDING (RawHidOutput.cs 531).
        const int ERROR_IO_PENDING = 997;

        /// <summary>RawHidOutput's WriteFile: hands the
        /// <paramref name="length"/> bytes at <paramref name="buffer"/>, the
        /// report ID first, to the thread that writes to the node behind
        /// <paramref name="handle"/> as hid_write does (1234-1248). As
        /// Windows answers an overlapped write that is under way, it is false
        /// with the last error ERROR_IO_PENDING, on which WriteOnHandle waits
        /// with <see cref="WaitWrite"/> (RawHidOutput.cs 318-323). The bytes
        /// are copied, so the caller's buffer is free again at once. A report
        /// shorter than the wheel's reports is filled up with zeroes, and a
        /// longer one is cut (<see cref="ReportLengthOf"/>).</summary>
        internal static unsafe bool WriteHandle(IntPtr handle, IntPtr buffer, uint length)
        {
            if (!s_handles.TryGetValue(handle, out Held held)) return Refuse(EBADF);
            if (!held.Ask(new ReadOnlySpan<byte>((void*)buffer, (int)length))) return Refuse(EBUSY);
            t_write = held;
            return Refuse(ERROR_IO_PENDING);
        }

        /// <summary>RawHidOutput's CreateEventW: a handle by which any thread
        /// asks after a report that was started (<see cref="StartHandle"/>).
        /// A write that is waited for needs none, since one thread begins it
        /// and waits.</summary>
        internal static IntPtr NewEvent()
        {
            nint made = (nint)Interlocked.Increment(ref s_lastHandle);
            s_events[made] = null;
            return made;
        }

        /// <summary>RawHidOutput's WriteFile for a report nobody waits for
        /// (RawHidOutput.Start): <see cref="WriteHandle"/>, and
        /// <paramref name="told"/> is the event that tells when the node's
        /// thread has written it. PadForge starts one report for each device
        /// at a time.</summary>
        internal static unsafe bool StartHandle(IntPtr handle, IntPtr buffer, uint length, IntPtr told)
        {
            if (!s_handles.TryGetValue(handle, out Held held)) return Refuse(EBADF);
            if (!held.Ask(new ReadOnlySpan<byte>((void*)buffer, (int)length))) return Refuse(EBUSY);
            s_events[told] = held;
            return Refuse(ERROR_IO_PENDING);
        }

        /// <summary>RawHidOutput's CancelIoEx, on the report started on
        /// <paramref name="handle"/>. The kernel gives a report it has begun to
        /// send back to nobody (<see cref="Held"/>), so the node stays shut
        /// until it has ended.</summary>
        internal static bool GiveUp(IntPtr handle) => s_handles.TryGetValue(handle, out Held held) && held.GiveUp();

        /// <summary>RawHidOutput's GetOverlappedResult, on the report
        /// <paramref name="told"/> tells of, which has ended or was given up:
        /// <see cref="WriteResult"/>'s answer, on any thread.</summary>
        internal static bool StartedResult(IntPtr told, out uint written)
        {
            written = 0;
            if (!s_events.TryGetValue(told, out Held held) || held == null) return Refuse(EBADF);
            s_events[told] = null;
            return Ended(held, out written);
        }

        /// <summary>RawHidOutput's WaitForSingleObject. On the event of a
        /// started report it is <see cref="Held.Arrived"/>. Otherwise it waits
        /// for the write this thread began: true once it has ended, and false
        /// after <paramref name="ms"/>. The write is given up then and there,
        /// where Windows takes it back in CancelIo, so it cannot end well
        /// between the two calls and be sent again.</summary>
        internal static bool WaitWrite(IntPtr told, uint ms)
        {
            if (s_events.TryGetValue(told, out Held started) && started != null) return started.Arrived(ms);
            Held held = t_write;
            if (held == null || held.Wait(ms, out bool again)) return true;
            if (again) t_again = held.Node;
            return false;
        }

        /// <summary>RawHidOutput's GetOverlappedResult, on the write this
        /// thread began: the count the kernel took. A write succeeds whatever
        /// its count, as hid_write's does (1244-1247) and as WriteOnHandle
        /// takes any completed write (RawHidOutput.cs 334). A write that failed
        /// gives its errno as the last error, and one that was given up
        /// ETIMEDOUT, without waiting for it: the thread has a copy of the
        /// report, so nothing of the caller's is in use.</summary>
        internal static bool WriteResult(out uint written)
        {
            written = 0;
            Held held = t_write;
            t_write = null;
            return held == null ? Refuse(EBADF) : Ended(held, out written);
        }

        static bool Ended(Held held, out uint written)
        {
            written = 0;
            int error = held.Result(out nint sent, out string step);
            if (error != 0)
            {
                Fail(held.Path, step, error);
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
            if (!s_handles.TryGetValue(handle, out Held held)) return Refuse(EBADF);
            if (report == null || length > report.Length || length > MaxRequestSize) return Refuse(EINVAL);
            for (int attempt = 1; ; attempt++)
            {
                if (ioctl(held.Descriptor, HidiocSFeature(length), report) >= 0) return true;
                int error = Marshal.GetLastPInvokeError();
                if (error == EPIPE && attempt < 50) continue;
                Fail(held.Path, "feature report", error);
                return Refuse(error);
            }
        }

        /// <summary>RawHidOutput's CloseHandle for a node
        /// <see cref="OpenHandle"/> opened and for an event
        /// (<see cref="NewEvent"/>). The node's thread closes the descriptor
        /// (<see cref="Held.Close"/>), so a caller never waits here. False for
        /// any other handle, which this file leaves alone.</summary>
        internal static bool CloseHandle(IntPtr handle)
        {
            if (s_events.TryRemove(handle, out _)) return true;
            if (!s_handles.TryRemove(handle, out Held held)) return false;
            held.Close();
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
