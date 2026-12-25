// The box's side of ending a Bluetooth controller's link. PadForge's
// BluetoothLinkHelper (PadForge.App/Common/Input/BluetoothLinkHelper.cs at
// bb59658c8) does it for the idle countdown, Quick Charge, a macro's
// Disconnect Controller step and the sound's drop of a second link. The box
// runs that file (model/lines.json), and this one answers its two Windows
// parts through BlueZ over D-Bus (doc/org.bluez.Device.rst at tag 5.82, the
// boards' version):
//
// - The radio's request IOCTL_BTH_DISCONNECT_DEVICE (707-756) is BlueZ's
//   Device1.Disconnect.
// - The device node of a Bluetooth Low Energy pad, which PadForge disables
//   for 30 s (180-265), is BlueZ's Blocked property.
//
// PadForge calls both from a worker thread and never from the one that polls
// the controllers (InputManager.Step2.UpdateInputStates.cs 843-845 and
// 899-907, InputManager.Step4b.EvaluateMacros.cs 4490-4503,
// AudioPassthroughService.cs 3771), so each waits for BlueZ's reply there.
//
// The box's log never gets an address from here.
using System;
using System.Collections.Generic;
using System.Linq;
using PadForge.Common.Input;

namespace BoxModel;

/// <summary>The Windows calls of PadForge's BluetoothLinkHelper that end a
/// link, as BlueZ answers them.</summary>
internal static class BoxLink
{
    // cfgmgr32.h.
    const int CR_SUCCESS = 0;
    const int CR_NO_SUCH_DEVNODE = 0x0D;
    const int CR_FAILURE = 0x13;

    /// <summary>The HID service of Bluetooth Low Energy (Bluetooth Assigned
    /// Numbers, 0x1812), as BlueZ writes a UUID.</summary>
    const string HidOverGattUuid = "00001812-0000-1000-8000-00805f9b34fb";

    /// <summary>How long a Disconnect may take. BlueZ ends the pad's
    /// services, gives it 2 s to close the link itself, then has the radio
    /// end it, and answers once the link is gone (src/device.c 70,
    /// 1890-1948 and 3616-3700 at 5.82). A pad that no longer answers is
    /// given up on by the radio's own timers, which this is well
    /// past.</summary>
    const int DisconnectMs = 45000;

    /// <summary>The address to end a pad's link by: the serial SDL gave,
    /// when it is one, and else the address the kernel holds for the pad at
    /// <paramref name="devicePath"/>, when that is on Bluetooth. A pad SDL
    /// reads through evdev has udev's ID_SERIAL_SHORT for a serial (the SDL
    /// fork's src/joystick/linux/SDL_sysjoystick.c 1585, SDL_udev.c
    /// 321-358), which a Bluetooth pad has none of, where Windows' HID
    /// serial string is the pad's address on any of SDL's
    /// drivers.</summary>
    internal static string SerialOf(string devicePath, string serial)
    {
        if (BluetoothLinkHelper.TryParseAddress(serial, out _) || (serial != null && serial.Contains(','))) return serial;
        return BoundaryHidWrite.BusOf(devicePath) == BoundaryHidWrite.BUS_BLUETOOTH ? BoundaryHidWrite.UniqOf(devicePath) ?? serial : serial;
    }

    /// <summary>The walk of the PC's radios with IOCTL_BTH_DISCONNECT_DEVICE
    /// (BluetoothLinkHelper.cs 723-755): the link of the device with
    /// <paramref name="address"/>, on whichever adapter holds it, ended by
    /// Device1.Disconnect. True once it is gone. False when BlueZ holds no
    /// such device, when its link is down, when BlueZ does not answer, and
    /// for a Low Energy pad, whose link the radio's request does not reach
    /// on Windows (54-65). BlueZ 5.82 answers a Disconnect for a device that
    /// is not connected with success, though its page says NotConnected,
    /// and cancels a pairing or a connect under way with it (src/device.c
    /// 1890-1943), so nothing is asked of a link that is down.</summary>
    internal static bool Disconnect(long address)
    {
        try
        {
            foreach (var d in Connected(address))
            {
                if (LowEnergy(d)) continue;
                PairBus.Invoke(d.Path, PairBus.DeviceIface, "Disconnect", DisconnectMs);
                BoxCore.Line("link: ended a controller's Bluetooth link");
                return true;
            }
        }
        catch (Exception e)
        {
            BoxCore.Line("link: Disconnect, " + PairBus.Why(e));
        }
        return false;
    }

    static IEnumerable<PairBus.Device> Connected(long address)
        => PairBus.AllDevices().Where(d => d.Connected && PairBus.Bytes(d.Address) is { } b && unchecked((long)BoxWii.Value(b)) == address);

    /// <summary>Whether a device's HID service is Low Energy's alone. BlueZ
    /// 5.82 gives no property that names the link in use, and a device that
    /// has the classic service too is taken as classic.</summary>
    static bool LowEnergy(PairBus.Device d) => Has(d, HidOverGattUuid) && !Has(d, PairBus.HidUuid);

    static bool Has(PairBus.Device d, string uuid)
        => d.Uuids.Any(u => string.Equals(u, uuid, StringComparison.OrdinalIgnoreCase));

    // -- A Low Energy pad's device node --

    // A Low Energy pad that loses its link asks for it again at once, and
    // the kernel gives it back: BlueZ adds a paired one to the kernel's list
    // with the action that connects it whenever it is heard (src/adapter.c
    // 5680, net/bluetooth/mgmt.c 7911-7912, hci_event.c 3481-3506 at
    // rpi-6.18.y c9052a6). PadForge met the same on Windows and disables the
    // pad's BTHLEDEVICE node for 30 s, in which the pad gives up and turns
    // itself off (BluetoothLinkHelper.cs 180-187). Blocked is that switch on
    // BlueZ: it ends the link at once, takes the device's drivers away and
    // has the kernel refuse its connections until it is cleared
    // (Device.rst, Blocked, src/device.c 1788-1866, hci_event.c 6157-6160).
    const string NodePrefix = @"BTHLEDEVICE\";
    static readonly List<string> s_nodes = new();

    /// <summary>The node PadForge's cycle takes for a connected Low Energy
    /// pad (TryCycleBthDevNodes, 202-236), or <paramref name="ids"/>, the
    /// ids PadForge holds, when the pad is no such pad.</summary>
    internal static IReadOnlyList<string> LowEnergyNodes(string serial, IReadOnlyList<string> ids)
    {
        if (!BluetoothLinkHelper.TryParseAddress(serial, out long address) || address == 0) return ids;
        try
        {
            var pads = Connected(address).Where(LowEnergy).Select(d => NodePrefix + d.Path).ToArray();
            if (pads.Length > 0) return pads;
        }
        catch (Exception e)
        {
            BoxCore.Line("link: a Low Energy pad's record, " + PairBus.Why(e));
        }
        return ids;
    }

    /// <summary>CM_Locate_DevNodeW for a node <see cref="LowEnergyNodes"/>
    /// named. Any other id has none on the box.</summary>
    internal static int LocateNode(out uint node, string id)
    {
        node = 0;
        if (id == null || !id.StartsWith(NodePrefix, StringComparison.Ordinal)) return CR_NO_SUCH_DEVNODE;
        string path = id.Substring(NodePrefix.Length);
        if (!path.StartsWith("/org/bluez/", StringComparison.Ordinal)) return CR_NO_SUCH_DEVNODE;
        lock (s_nodes)
        {
            int at = s_nodes.IndexOf(path);
            if (at < 0)
            {
                at = s_nodes.Count;
                s_nodes.Add(path);
            }
            node = (uint)at + 1;
        }
        return CR_SUCCESS;
    }

    /// <summary>CM_Disable_DevNode.</summary>
    internal static int DisableNode(uint node) => Block(node, true);

    /// <summary>CM_Enable_DevNode.</summary>
    internal static int EnableNode(uint node) => Block(node, false);

    static int Block(uint node, bool on)
    {
        string path;
        lock (s_nodes)
        {
            if (node == 0 || node > s_nodes.Count) return CR_NO_SUCH_DEVNODE;
            path = s_nodes[(int)node - 1];
        }
        try
        {
            PairBus.SetBool(path, PairBus.DeviceIface, "Blocked", on);
            BoxCore.Line(on ? "link: ended a Low Energy controller's link and holds it off" : "link: lets a Low Energy controller connect again");
            return CR_SUCCESS;
        }
        catch (Exception e)
        {
            BoxCore.Line("link: Blocked, " + PairBus.Why(e));
            return CR_FAILURE;
        }
    }

    /// <summary>Whether a device BlueZ holds is one a box that ended within
    /// those 30 s left blocked, since BlueZ keeps the property on disk
    /// (src/device.c 1821-1823 and 4060-4062): a Low Energy pad that the
    /// box paired, which it trusts, and that is blocked.</summary>
    internal static bool LeftBlocked(bool blocked, bool paired, bool trusted, string[] uuids)
        => blocked && paired && trusted && uuids != null
            && uuids.Contains(HidOverGattUuid, StringComparer.OrdinalIgnoreCase);
}
