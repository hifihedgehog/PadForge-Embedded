// Whether a controller is plugged into the box, for the way in that somebody who
// stands there has (AtBox.cs). The proof is the kernel's own tree under /sys. A
// controller may give any name and any number, and so may a program that makes one
// up, but neither chooses where the kernel hangs it.
//
// Above a controller's node stand its input and HID devices, the USB interface
// they belong to, the hubs, and the USB host (drivers/hid/hidraw.c 628,
// drivers/input/evdev.c 1380, drivers/hid/usbhid/hid-core.c 1400,
// drivers/input/joystick/xpad.c 2003 and drivers/usb/core/usb.c 696 and 724 in
// raspberrypi-linux at 0ee8ea6). Any other controller hangs elsewhere:
//
//   over Bluetooth      below the adapter's own device, which an adapter on a USB
//                       port has as well (net/bluetooth/hidp/core.c 722 and 812),
//                       or below uhid when the Bluetooth service makes it
//                       (drivers/hid/uhid.c 531)
//   made by a program   below /sys/devices/virtual, where uinput and uhid are
//   of another computer below a host that vhci_hcd makes up for it
//                       (drivers/usb/usbip/vhci_hcd.c 1555)
//   PadForge's own      below BoxGadget.OwnHost, on a board whose port is wired to
//                       itself
using System.IO;
using System.Text.RegularExpressions;
using PadForge.Common.Input;

namespace BoxModel;

internal static class OwnUsb
{
    /// <summary>The kernel's tree. A check names one it laid out
    /// itself.</summary>
    internal static string Sys = "/sys";

    /// <summary>A USB interface by its bus, its ports, its configuration and its
    /// number, as the kernel names its folder and libusb's readers name a
    /// controller: 1-1.2:1.0.</summary>
    static readonly Regex s_interface = new(@"^[0-9]+-[0-9]+(\.[0-9]+)*:[0-9]+\.[0-9]+\z", RegexOptions.CultureInvariant);

    /// <summary>Whether a controller is on one of the box's own USB ports, by the
    /// path that SDL or one of the box's readers opened: its hidraw node, its
    /// event node or its USB interface. False for any other path, for a controller
    /// that is gone, and when the tree cannot be read. A receiver on a USB port is
    /// the device that the tree shows, so the controllers that belong to it count
    /// as well.</summary>
    internal static bool Has(string path) => Has(path, BoxGadget.OwnHost);

    internal static bool Has(string path, string ownHost)
    {
        try
        {
            string at = LinkOf(path) is { } link ? Directory.ResolveLinkTarget(Sys + link, true)?.FullName : null;
            while (at != null && KindOf(at) is "hidraw" or "input" or "hid") at = Above(at);
            if (at == null || KindOf(at) != "usb") return false;
            while (at != null && KindOf(at) == "usb") at = Above(at);
            if (at == null || at == ownHost) return false;
            // A host that is a part of the board is on its PCI bus or in its
            // device tree, by itself or through the part it stands in
            // (drivers/base/core.c 3495). The walk ends at the folder of all
            // platform devices, which is no part and has no subsystem
            // (drivers/base/platform.c 42 and 1489).
            for (string part = at; part != null && KindOf(part) is { } kind; part = Above(part))
                if (kind == "pci" || new FileInfo(part + "/of_node").LinkTarget != null) return true;
            // One more is made up: dummy_hcd's, with which a board shows USB
            // controllers to itself for a test. Raspberry Pi's kernels come
            // without that module, and only root loads one.
            return Path.GetFileName(at).StartsWith("dummy_hcd.", StringComparison.Ordinal);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>The link in the kernel's tree that leads to the device behind a
    /// path, or null for a path that names none.</summary>
    static string LinkOf(string path)
    {
        const string Input = "/dev/input/", Event = Input + "event";
        if (string.IsNullOrEmpty(path)) return null;
        if (BoundaryHidWrite.NodeNameOf(path) is { } node) return "/class/hidraw/" + node;
        if (path.StartsWith(Event, StringComparison.Ordinal))
            return path.Length > Event.Length && path.Skip(Event.Length).All(char.IsAsciiDigit) ? "/class/input/" + path[Input.Length..] : null;
        return s_interface.IsMatch(path) ? "/bus/usb/devices/" + path : null;
    }

    /// <summary>The kernel's subsystem of a device, or null when it has
    /// none.</summary>
    static string KindOf(string device) => Path.GetFileName(new FileInfo(device + "/subsystem").LinkTarget);

    /// <summary>The nearest device above another, or null at the top. A folder is
    /// a device when it holds a uevent file, as udev tells one
    /// (BoxHidDevices.Above).</summary>
    static string Above(string device)
    {
        string top = Sys + "/devices";
        for (string folder = Path.GetDirectoryName(device); folder != null && folder.Length > top.Length; folder = Path.GetDirectoryName(folder))
            if (File.Exists(folder + "/uevent")) return folder;
        return null;
    }
}
