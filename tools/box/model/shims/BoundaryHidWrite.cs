// PlayStationEffectWriter.cs's kernel32 imports and its two Windows write
// methods, WriteReport and WriteOnHandle, stay out of the box
// (model/lines.json), and the box's WriteReport calls this file. Its
// IsBluetoothPath asks BusOf first, since a hidraw path's text does not
// name the transport.
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

namespace PadForge.Common.Input
{
    /// <summary>One output report to a HID device's hidraw node. On Windows
    /// PlayStationEffectWriter opens the pad's HID path, writes the report
    /// and closes the handle, once for each report
    /// (PlayStationEffectWriter.cs 338-372). On Linux SDL's HIDAPI drivers
    /// read a pad through its hidraw node, which is then the path SDL gives
    /// the pad, and this writes the report the way hidapi's Linux backend
    /// does (the SDL fork's src/hidapi/linux/hid.c): it opens the node read
    /// and write (1201), checks that the node answers hidraw's request for
    /// its report descriptor's size (1213-1219), writes the report (1244)
    /// and closes the node. Like hid_write (1238-1242) it refuses an empty
    /// report.
    ///
    /// <para>The check keeps event nodes out. SDL gives a pad it reads
    /// through evdev a path such as /dev/input/event6, which the box's user
    /// can open, and a write there reaches the kernel's input layer as input
    /// events. An event node answers the request with EINVAL, so the write
    /// fails, as a write to a path that is no HID device fails on
    /// Windows.</para>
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

        [DllImport("libc")]
        static extern int close(int fd);

        static readonly HashSet<string> s_said = new();

        // include/uapi/linux/input.h 258.
        internal const int BUS_BLUETOOTH = 0x05;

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
            const string Node = "/dev/hidraw";
            if (path == null || path.Length == Node.Length || !path.StartsWith(Node, StringComparison.Ordinal)) return null;
            string number = path.Substring(Node.Length);
            foreach (char c in number)
                if (c < '0' || c > '9') return null;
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

        /// <summary>Writes <paramref name="report"/>, its report ID first, to
        /// the hidraw node at <paramref name="path"/>. True when the kernel
        /// took the whole report.</summary>
        internal static bool Write(string path, byte[] report)
        {
            if (string.IsNullOrEmpty(path) || report == null || report.Length == 0) return false;
            int fd = open(path, O_RDWR | O_CLOEXEC);
            if (fd < 0) return Fail(path, "open", Marshal.GetLastPInvokeError());
            try
            {
                if (ioctl(fd, HIDIOCGRDESCSIZE, out _) < 0)
                    return Fail(path, "descriptor size", Marshal.GetLastPInvokeError());
                nint sent = write(fd, report, report.Length);
                if (sent < 0) return Fail(path, "write", Marshal.GetLastPInvokeError());
                if (sent != report.Length) return Fail(path, $"write of {sent} of {report.Length} bytes", 0);
                return true;
            }
            finally
            {
                close(fd);
            }
        }

        static bool Fail(string path, string step, int error)
        {
            bool first;
            lock (s_said) first = s_said.Add($"{path} {step} {error}");
            if (first) PadForge.Engine.SdlDiagLog.WriteLine($"HIDWRITE {step} failed on {path}, errno {error}");
            return false;
        }
    }
}
