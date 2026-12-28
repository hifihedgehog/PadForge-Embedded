// A Flydigi Apex 4's Controller Screen on the box. Its screen takes a
// picture only in Xbox mode over USB, so PadForge's send switches the pad,
// looks for it among Windows' USB nodes, moves it to WinUSB, writes the
// picture through its interrupt pipes and gives it back to Windows' Xbox
// driver (FlydigiScreenSender.cs 350-604). On Linux the kernel lists the
// USB devices in sysfs, its xpad driver holds a pad in Xbox mode, and a
// program with write access to the device's node asks the kernel for the
// interface and gives it back, as flydigi-linux does with the same pad
// (flydigi-linux d45e378, lib/flydigi/usb_transport.py 52-117). The send,
// its packets, its waits and its words are PadForge's.
//
// 70-padforge-embedded.rules gives the box's group the pad's node, and
// libusb-1.0-0 is one of the box's packages.
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using PadForge.Common.Input.Flydigi;
using PadForge.Common.Input.KeyboardScreens;
using PadForge.Services;

namespace BoxModel;

internal static class BoxApex4
{
    const string UsbDevices = "/sys/bus/usb/devices/";
    const ushort Vid = 0x045E, Pid = 0x028E;

    /// <summary>What a node's ID starts with, as Windows writes it. The port
    /// the pad is on follows, such as 1-1.2, and the node goes on
    /// FlydigiScreenBindings' record under it.</summary>
    const string NodeId = @"USB\VID_045E&PID_028E\";

    /// <summary>How long the send asks for a pad it has just found. The
    /// kernel lists a device before its interface, and udev opens its node to
    /// the box later still (sdlbox/usio.c waits the same for a
    /// board's).</summary>
    const int NodeMs = 2000;

    /// <summary>How long a give-back asks the kernel again, or waits for the
    /// pad to leave for DInput mode.</summary>
    const int GiveBackMs = 5000;

    /// <summary>Sets the seams PadForge's send has for its USB steps
    /// (FlydigiScreenSender.cs 374-380). Linux has no driver to move before
    /// the pad is opened: the open takes the interface from xpad, so the
    /// bind is the open, and one that fails ends the send with the bind's
    /// words (433).</summary>
    internal static void Wire()
    {
        FlydigiScreenSender.UsbNodes = XboxPads;
        FlydigiScreenSender.ProductStringOf = id => BoxG19.Text(Folder(id) + "/product");
        FlydigiScreenSender.BindWinUsb = (_, _, _, _) => true;
        FlydigiScreenSender.OpenXbox = Open;
        FlydigiScreenSender.RestoreDriver = (id, ct) => GiveBack(id, Log, ct);
    }

    static void Log(string line) => PadForge.Engine.SdlDiagLog.WriteLine("FLYDIGI screen: " + line);

    /// <summary>The Xbox 360 pads on USB, each as the node of its whole
    /// device, which is all the send reads of the list
    /// (FlydigiScreenSender.cs 384-386). A folder that cannot be read throws,
    /// so a send that could not find the pad again ends before it writes to
    /// it.</summary>
    static IReadOnlyList<VendorUsbDriverInstaller.UsbNode> XboxPads()
    {
        var pads = new List<VendorUsbDriverInstaller.UsbNode>();
        foreach (string entry in Directory.EnumerateFileSystemEntries(UsbDevices))
        {
            // An interface's name has a colon, such as 1-1.2:1.0.
            string port = Path.GetFileName(entry);
            if (port.Contains(':') || !IsPad(entry)) continue;
            pads.Add(new VendorUsbDriverInstaller.UsbNode(NodeId + port, Vid, Pid, -1, DriverOf(entry) ?? "",
                Array.Empty<string>(), Array.Empty<string>()));
        }
        return pads;
    }

    static string Folder(string id) => UsbDevices + id.Substring(id.LastIndexOf('\\') + 1);

    /// <summary>The folder of the pad's interface 0, the one that takes the
    /// picture (Space Station for Mac 649b9f3, its protocol notes,
    /// section 2).</summary>
    static string Face(string folder) => folder + "/" + Path.GetFileName(folder) + ":1.0";

    static bool IsPad(string folder) => BoxG19.Hex(folder + "/idVendor") == Vid && BoxG19.Hex(folder + "/idProduct") == Pid;

    /// <summary>The kernel driver that holds interface 0, usbfs for a
    /// program, or null for none.</summary>
    static string DriverOf(string folder)
    {
        try { return Path.GetFileName(new FileInfo(Face(folder) + "/driver").LinkTarget); }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
    }

    /// <summary>Whether the node's pad is still there in Xbox mode with no
    /// kernel driver on it, as a send that was cut off leaves it.</summary>
    internal static bool IsLoose(string id)
    {
        string folder = Folder(id);
        return IsPad(folder) && Directory.Exists(Face(folder)) && DriverOf(folder) is null or "usbfs";
    }

    /// <summary>Hands the node's pad back to the kernel's driver, and
    /// answers whether nothing is owed any more: a driver holds it, or it
    /// left the port, since the kernel finds a driver for whatever comes
    /// back there. A pad on its way to DInput mode refuses until it is
    /// gone.</summary>
    internal static bool GiveBack(string id, Action<string> log, CancellationToken ct)
    {
        for (int waited = 0; ; waited += 250)
        {
            if (!IsLoose(id)) return true;
            int answer = Link.Attach(Folder(id));
            if (!IsLoose(id)) return true;
            if (waited >= GiveBackMs)
            {
                log($"{id} has no driver, libusb answered {answer.ToString(CultureInfo.InvariantCulture)}");
                return false;
            }
            if (ct.WaitHandle.WaitOne(250)) return false;
        }
    }

    /// <summary>Gives each pad of <paramref name="ids"/> back before the
    /// engine opens SDL, whose first scan claims an Xbox 360 pad that has no
    /// driver. The kernel gives no driver to a pad that a program holds, so
    /// the give-back after the start would come too late for it. A pad that
    /// refuses costs the start a second at the most.</summary>
    internal static void GiveBackBeforeSdl(IEnumerable<string> ids)
    {
        using var limit = new CancellationTokenSource(1000);
        foreach (string id in ids) GiveBack(id, Log, limit.Token);
    }

    /// <summary>The pad's interrupt pipes, taken from xpad, or null.</summary>
    static FlydigiScreenSender.IXboxPipe Open(string id)
    {
        for (int waited = 0; ; waited += 100)
        {
            int answer = Link.Take(Folder(id), out Link link);
            if (answer == 0) return link;
            if (waited >= NodeMs)
            {
                Log($"{id} did not open, libusb answered {answer.ToString(CultureInfo.InvariantCulture)}");
                return null;
            }
            Thread.Sleep(100);
        }
    }

    // libusb.h's errors.
    const int LIBUSB_ERROR_NO_DEVICE = -4, LIBUSB_ERROR_NOT_FOUND = -5, LIBUSB_ERROR_TIMEOUT = -7, LIBUSB_ERROR_NOT_SUPPORTED = -12;

    /// <summary>
    /// The pad's interface 0 through libusb, in WinUsbXboxPipe's place
    /// (FlydigiScreenSender.cs 577-603), with that class's 1000 ms for a
    /// write.
    /// </summary>
    sealed class Link : FlydigiScreenSender.IXboxPipe
    {
        const string Lib = "libusb-1.0.so.0";

        IntPtr _context, _device;
        byte _in, _out;

        /// <summary>Opens the pad in <paramref name="folder"/> and takes
        /// interface 0, and answers libusb's error or 0. libusb takes it from
        /// the kernel's driver in the same call to the kernel that claims it,
        /// and asks the kernel for the driver again when the interface is
        /// released (os/linux_usbfs.c 2025-2081 at libusb a45bb16). The pipes
        /// are the interface's first interrupt endpoint each way, as
        /// TouchSenseWinUsb.cs 62-73 finds them, from the attributes the
        /// kernel writes for each (drivers/usb/core/endpoint.c 52-81 at
        /// raspberrypi-linux c9052a6).</summary>
        internal static int Take(string folder, out Link link)
        {
            link = null;
            var found = new Link();
            bool kept = false;
            try
            {
                int answer = found.OpenDevice(folder);
                if (answer < 0) return answer;
                found._in = Endpoint(folder, "in");
                found._out = Endpoint(folder, "out");
                if (found._in == 0 || found._out == 0) return LIBUSB_ERROR_NOT_FOUND;
                libusb_set_auto_detach_kernel_driver(found._device, 1);
                answer = libusb_claim_interface(found._device, 0);
                if (answer < 0) return answer;
                link = found;
                kept = true;
                return 0;
            }
            catch (DllNotFoundException) { return LIBUSB_ERROR_NOT_SUPPORTED; }
            finally
            {
                if (!kept) found.Close();
            }
        }

        /// <summary>Asks the kernel for interface 0's driver, and answers
        /// libusb's error or 0.</summary>
        internal static int Attach(string folder)
        {
            var pad = new Link();
            try
            {
                int answer = pad.OpenDevice(folder);
                return answer < 0 ? answer : libusb_attach_kernel_driver(pad._device, 0);
            }
            catch (DllNotFoundException) { return LIBUSB_ERROR_NOT_SUPPORTED; }
            finally { pad.Close(); }
        }

        static byte Endpoint(string folder, string direction)
        {
            try
            {
                foreach (string end in Directory.EnumerateDirectories(Face(folder), "ep_*").Order(StringComparer.Ordinal))
                    if (BoxG19.Text(end + "/type") == "Interrupt" && BoxG19.Text(end + "/direction") == direction)
                        return (byte)(BoxG19.Hex(end + "/bEndpointAddress") ?? 0);
            }
            catch (IOException) { }
            return 0;
        }

        int OpenDevice(string folder)
        {
            if (BoxG19.Decimal(folder + "/busnum") is not int bus || BoxG19.Decimal(folder + "/devnum") is not int address)
                return LIBUSB_ERROR_NO_DEVICE;
            int answer = libusb_init(out _context);
            if (answer < 0) return answer;
            nint count = libusb_get_device_list(_context, out IntPtr list);
            if (count < 0) return (int)count;
            try
            {
                for (int i = 0; i < count; i++)
                {
                    IntPtr device = Marshal.ReadIntPtr(list, i * IntPtr.Size);
                    if (libusb_get_bus_number(device) == bus && libusb_get_device_address(device) == address)
                        return libusb_open(device, out _device);
                }
                return LIBUSB_ERROR_NO_DEVICE;
            }
            finally { libusb_free_device_list(list, 1); }
        }

        public bool Write(byte[] packet)
            => libusb_interrupt_transfer(_device, _out, packet, packet.Length, out int moved, 1000) == 0 && moved == packet.Length;

        /// <summary>One report. Bytes that came before the time ran out are a
        /// report as well (sync.c 308-313).</summary>
        public int Read(byte[] buffer, int timeoutMs)
        {
            int answer = libusb_interrupt_transfer(_device, _in, buffer, buffer.Length, out int got, (uint)timeoutMs);
            if (answer == 0 || (answer == LIBUSB_ERROR_TIMEOUT && got > 0)) return got;
            return answer == LIBUSB_ERROR_TIMEOUT ? 0 : -1;
        }

        public void Dispose()
        {
            if (_device != IntPtr.Zero) libusb_release_interface(_device, 0);
            Close();
        }

        void Close()
        {
            if (_device != IntPtr.Zero) libusb_close(_device);
            if (_context != IntPtr.Zero) libusb_exit(_context);
            _device = _context = IntPtr.Zero;
        }

        // libusb.h's declarations.
        [DllImport(Lib)] static extern int libusb_init(out IntPtr context);
        [DllImport(Lib)] static extern void libusb_exit(IntPtr context);
        [DllImport(Lib)] static extern nint libusb_get_device_list(IntPtr context, out IntPtr list);
        [DllImport(Lib)] static extern void libusb_free_device_list(IntPtr list, int unreference);
        [DllImport(Lib)] static extern byte libusb_get_bus_number(IntPtr device);
        [DllImport(Lib)] static extern byte libusb_get_device_address(IntPtr device);
        [DllImport(Lib)] static extern int libusb_open(IntPtr device, out IntPtr handle);
        [DllImport(Lib)] static extern void libusb_close(IntPtr handle);
        [DllImport(Lib)] static extern int libusb_set_auto_detach_kernel_driver(IntPtr handle, int enable);
        [DllImport(Lib)] static extern int libusb_claim_interface(IntPtr handle, int number);
        [DllImport(Lib)] static extern int libusb_release_interface(IntPtr handle, int number);
        [DllImport(Lib)] static extern int libusb_attach_kernel_driver(IntPtr handle, int number);
        [DllImport(Lib)]
        static extern int libusb_interrupt_transfer(IntPtr handle, byte endpoint, byte[] data, int length, out int moved, uint timeout);
    }
}
