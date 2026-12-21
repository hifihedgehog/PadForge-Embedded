// A Logitech G19's color screen on the box. PadForge reaches it through
// WinUSB on interface 0 of 046D:C229, which it binds with a driver package
// (G19UsbScreen.cs). Linux needs no package: a program with write access to
// the USB device's node asks the kernel for the interface, as gnome15 does
// with the same screen (gnome15 1077c89, src/pylibg19/g19/g19.py 352-376).
// model/lines.json puts PresentNodes in place of the walk of Windows' USB
// tree, and FindPath and Open in place of the WinUSB pair. The looks, the
// frames, the key reader and the screen's states are PadForge's.
//
// 70-padforge-embedded.rules gives the box's group the device's node, and
// libusb-1.0-0 is one of the box's packages. SDL has libusb open in the same
// process, each user with a context of its own.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using PadForge.Services;

namespace PadForge.Common.Input.KeyboardScreens
{
    internal static class BoxG19
    {
        const string UsbDevices = "/sys/bus/usb/devices";

        /// <summary>Every interface of each G19 plugged in, as the node
        /// PadForge's look reads (G19UsbScreens.Step). The kernel lists each
        /// interface under its bus, the ports that lead to its device, the
        /// configuration and its number, such as 1-1.2:1.0
        /// (drivers/usb/core/message.c 2225-2226 at raspberrypi-linux
        /// c9052a6), so a node keeps its name, and the screen its row, while
        /// the G19 stays on the same port. The service reads WINUSB: the look
        /// opens such an interface and binds none (G19UsbScreen.Look). Empty
        /// with no USB, and null when the folder could not be read.</summary>
        internal static List<VendorUsbDriverInstaller.UsbNode> PresentNodes()
        {
            var nodes = new List<VendorUsbDriverInstaller.UsbNode>();
            try
            {
                if (!Directory.Exists(UsbDevices)) return nodes;
                foreach (string entry in Directory.EnumerateFileSystemEntries(UsbDevices))
                {
                    string name = Path.GetFileName(entry);
                    int colon = name.IndexOf(':');
                    if (colon < 0) continue;
                    // A root hub's interface, such as 3-0:1.0, has no folder
                    // of its device's name: the hub's own is usb3.
                    string device = UsbDevices + "/" + name.Substring(0, colon);
                    if (!Directory.Exists(device)) continue;
                    if (Hex(device + "/idVendor") != G19UsbScreen.Vid || Hex(device + "/idProduct") != G19UsbScreen.Pid
                        || Hex(entry + "/bInterfaceNumber") is not int number) continue;
                    nodes.Add(new VendorUsbDriverInstaller.UsbNode(name, G19UsbScreen.Vid, G19UsbScreen.Pid, number, "WINUSB",
                        Array.Empty<string>(), Array.Empty<string>()));
                }
            }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            return nodes;
        }

        /// <summary>The interface's folder in sysfs, which LibUsbG19Link
        /// opens the G19 by.</summary>
        internal static string PathOf(string node) => UsbDevices + "/" + node;

        /// <summary>A sysfs attribute's number, written in hex, or null when
        /// it is not there.</summary>
        internal static int? Hex(string file) => Number(file, NumberStyles.AllowHexSpecifier);

        /// <summary>The same for one written in decimal.</summary>
        internal static int? Decimal(string file) => Number(file, NumberStyles.None);

        static int? Number(string file, NumberStyles style)
            => Text(file) is string text && int.TryParse(text, style, CultureInfo.InvariantCulture, out int value) ? value : null;

        /// <summary>A sysfs attribute's text, or null when it is not there. A
        /// device that leaves while its folder is read takes the file with
        /// it.</summary>
        internal static string Text(string file)
        {
            try { return File.ReadAllText(file).Trim(); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }
    }

    /// <summary>
    /// A G19's interface 0 opened through libusb, in WinUsbG19Link's place:
    /// the frames to bulk endpoint 0x02 and the keys from interrupt endpoint
    /// 0x81, with that class's 1000 ms and 100 ms.
    /// </summary>
    internal sealed class LibUsbG19Link : IG19Link
    {
        const string Lib = "libusb-1.0.so.0";
        const byte FramePipe = 0x02, KeyPipe = 0x81;
        const int LIBUSB_ERROR_TIMEOUT = -7;

        IntPtr _context, _device;

        LibUsbG19Link(IntPtr context, IntPtr device, int keyPacket)
        {
            _context = context;
            _device = device;
            HasKeys = keyPacket > 0;
            KeyPacket = Math.Max(keyPacket, 2);
        }

        public bool HasKeys { get; }
        public int KeyPacket { get; }

        /// <summary>The last failure written to the log, which gets a line
        /// when it changes: the look asks again every 5 s.</summary>
        static string s_said;

        /// <summary>Opens the G19 whose interface 0 is the sysfs folder
        /// <paramref name="path"/>, or null. The endpoints are found by
        /// address and type, as WinUsbG19Link.TryOpen finds the pipes, from
        /// the attributes the kernel writes for each
        /// (drivers/usb/core/endpoint.c 52-81). libusb takes the interface
        /// from the kernel's driver when one holds it, and gives it back when
        /// the interface is released (core.c 2259-2261 at libusb a45bb16),
        /// so the feature switched off leaves the G19 as it was.</summary>
        internal static IG19Link TryOpen(string path)
        {
            string device = path.Substring(0, path.LastIndexOf(':'));
            if (BoxG19.Decimal(device + "/busnum") is not int bus || BoxG19.Decimal(device + "/devnum") is not int address) return null;
            if (BoxG19.Text(path + "/ep_02/type") != "Bulk") return Failed("it has no bulk endpoint 02", 0);
            int keyPacket = BoxG19.Text(path + "/ep_81/type") == "Interrupt" ? BoxG19.Hex(path + "/ep_81/wMaxPacketSize") ?? 0 : 0;

            IntPtr context = IntPtr.Zero, handle = IntPtr.Zero;
            bool kept = false;
            try
            {
                int answer = libusb_init(out context);
                if (answer < 0) return Failed("libusb would not start", answer);
                answer = Open(context, bus, address, out handle);
                if (answer < 0) return Failed("it would not open", answer);
                libusb_set_auto_detach_kernel_driver(handle, 1);
                answer = libusb_claim_interface(handle, 0);
                if (answer < 0) return Failed("interface 0 is held by another program", answer);
                kept = true;
                s_said = null;
                return new LibUsbG19Link(context, handle, keyPacket);
            }
            catch (DllNotFoundException ex) { return Failed(ex.Message, 0); }
            finally
            {
                if (!kept)
                {
                    if (handle != IntPtr.Zero) libusb_close(handle);
                    if (context != IntPtr.Zero) libusb_exit(context);
                }
            }
        }

        static IG19Link Failed(string why, int answer)
        {
            string said = answer == 0 ? why : why + " (" + answer.ToString(CultureInfo.InvariantCulture) + ")";
            if (said != s_said) PadForge.Engine.SdlDiagLog.WriteLine("G19 screen: not opened, " + said);
            s_said = said;
            return null;
        }

        /// <summary>Opens the device libusb lists at the bus and address, and
        /// answers libusb's error, LIBUSB_ERROR_NO_DEVICE when none is
        /// there.</summary>
        static int Open(IntPtr context, int bus, int address, out IntPtr handle)
        {
            handle = IntPtr.Zero;
            nint count = libusb_get_device_list(context, out IntPtr list);
            if (count < 0) return (int)count;
            try
            {
                for (int i = 0; i < count; i++)
                {
                    IntPtr device = Marshal.ReadIntPtr(list, i * IntPtr.Size);
                    if (libusb_get_bus_number(device) == bus && libusb_get_device_address(device) == address)
                        return libusb_open(device, out handle);
                }
                return -4;
            }
            finally { libusb_free_device_list(list, 1); }
        }

        public bool WriteFrame(byte[] data, out int error)
        {
            error = libusb_bulk_transfer(_device, FramePipe, data, data.Length, out int moved, 1000);
            return error == 0 && moved == data.Length;
        }

        /// <summary>One key report. Bytes that came before the time ran out
        /// are a report as well (sync.c 308-313).</summary>
        public G19Read ReadKeys(byte[] buffer, out int got)
        {
            int answer = libusb_interrupt_transfer(_device, KeyPipe, buffer, buffer.Length, out got, 100);
            if (answer == 0 || (answer == LIBUSB_ERROR_TIMEOUT && got > 0)) return G19Read.Ok;
            return answer == LIBUSB_ERROR_TIMEOUT ? G19Read.Timeout : G19Read.Error;
        }

        public void Dispose()
        {
            if (_device == IntPtr.Zero) return;
            libusb_release_interface(_device, 0);
            libusb_close(_device);
            libusb_exit(_context);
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
        [DllImport(Lib)]
        static extern int libusb_bulk_transfer(IntPtr handle, byte endpoint, byte[] data, int length, out int moved, uint timeout);
        [DllImport(Lib)]
        static extern int libusb_interrupt_transfer(IntPtr handle, byte endpoint, byte[] data, int length, out int moved, uint timeout);
    }
}
