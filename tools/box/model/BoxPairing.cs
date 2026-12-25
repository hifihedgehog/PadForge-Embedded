// The box's side of the Pair dialog's PadForge families (PairDeviceDialog
// .xaml.cs at bb59658c8): Wii, DualShock 3, and Move and Navigation.
// PadForge pairs them through Windows' Bluetooth API and its own USB
// driver. The Wii family runs PadForge's own WiiPairingService on the box
// (lines.json WiiPairingService.cs), and BoxWii answers its Win32 Bluetooth
// calls through BlueZ, Linux's Bluetooth daemon, over D-Bus
// (doc/org.bluez.Adapter.rst and org.bluez.Device.rst at tag 5.82, the
// boards' version). The DualShock 3 and Move families run BoxDs3Pairing:
// the steps of PadForge's Ds3PairingService (RunPairingCore 525-784 and
// RunMovePairingCore 1435-1574), with Linux's parts where Windows' were.
//
// On Linux, BlueZ's sixaxis plugin, built into the boards' bluetoothd,
// pairs a DualShock 3 and a Navigation controller on their cable. When one
// is plugged in, the plugin reads the pad's address, makes a record for it
// and asks the agent to allow it, and on a yes writes this radio's address
// into the pad and keeps the record (plugins/sixaxis.c at 5.82,
// device_added 415-453, setup_device 322-385, agent_auth_cb 266-320). The
// box's agent holds that question for the page (BoxBluetooth.cs), and Pair
// answers it. BlueZ 5.82 lists no Move (profiles/input/sixaxis.h 31-91),
// so the box writes a Move's host address itself with PadForge's reports
// (MoveSixpair 1582-1658), and BlueZ keeps no record of it.
//
// No address reaches the page or the box's log from here. PadForge's own
// pairing lines go to its diagnostics ring, as on Windows, and the box
// leaves the Wii's, which name every Bluetooth device near it with its
// address, out of its journal (BoxCore.Prepare).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Resources.Strings;
using PadForge.Services;
using Tmds.DBus.Protocol;

namespace BoxModel;

/// <summary>BlueZ for the pairing families, on a connection of its own. A
/// pairing runs on the dialog's worker thread (PairDeviceDialog.xaml.cs 144
/// and 257), so each call here waits for BlueZ's reply on that thread. A
/// search started here is this connection's own: BlueZ searches while any
/// client asks it to, and StopDiscovery ends only this client's session
/// (Adapter.rst 24-52).</summary>
internal static class PairBus
{
    const string Bluez = "org.bluez";
    internal const string AdapterIface = "org.bluez.Adapter1";
    internal const string DeviceIface = "org.bluez.Device1";
    const string ServiceIface = "org.bluez.GattService1";
    const string CharacteristicIface = "org.bluez.GattCharacteristic1";
    const string Props = "org.freedesktop.DBus.Properties";
    const string Objects = "org.freedesktop.DBus.ObjectManager";

    /// <summary>The HID service (Bluetooth Assigned Numbers, 0x1124), as
    /// BlueZ writes a UUID.</summary>
    internal const string HidUuid = "00001124-0000-1000-8000-00805f9b34fb";

    static readonly object s_gate = new();
    static DBusConnection s_bus;

    internal readonly record struct Device(string Path, string Address, uint Class, string Name,
        bool Paired, bool Trusted, bool Connected, string[] Uuids);

    /// <summary>The connection, opened on first use and again after it
    /// fails.</summary>
    static DBusConnection Bus()
    {
        lock (s_gate)
        {
            if (s_bus != null) return s_bus;
            var bus = new DBusConnection(DBusAddress.System!);
            try
            {
                Wait(bus.ConnectAsync().AsTask(), 5000);
            }
            catch
            {
                bus.Dispose();
                throw;
            }
            s_bus = bus;
            return bus;
        }
    }

    static void Drop(DBusConnection bus)
    {
        lock (s_gate)
        {
            if (!ReferenceEquals(s_bus, bus)) return;
            s_bus = null;
        }
        bus.Dispose();
    }

    /// <summary>Waits up to <paramref name="ms"/> for a call, and throws
    /// what the call threw, a BlueZ error among them, or TimeoutException
    /// when no reply came.</summary>
    internal static void Wait(Task t, int ms)
    {
        try
        {
            if (!t.Wait(ms)) throw new TimeoutException();
        }
        catch (AggregateException e) when (e.InnerException != null)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e.InnerException).Throw();
        }
    }

    static T Wait<T>(Task<T> t, int ms)
    {
        Wait((Task)t, ms);
        return t.Result;
    }

    /// <summary>Writes a call's body. MessageWriter is a ref struct and
    /// keeps its own count of the bytes written, which CreateMessage
    /// commits (Tmds.DBus.Protocol MessageWriter.cs 159-168), so the
    /// writer goes by reference. Written through a copy, the body is
    /// left out of the message, and the bus closes the connection on a
    /// message whose body is shorter than its signature.</summary>
    internal delegate void BodyWriter(ref MessageWriter w);

    static MessageBuffer Call(DBusConnection bus, string path, string iface, string member, string signature = null,
        BodyWriter args = null)
    {
        var w = bus.GetMessageWriter();
        w.WriteMethodCallHeader(destination: Bluez, path: path, @interface: iface, member: member, signature: signature);
        args?.Invoke(ref w);
        var m = w.CreateMessage();
        w.Dispose();
        return m;
    }

    /// <summary>A call with no reply body, waited for up to
    /// <paramref name="ms"/>.</summary>
    internal static void Invoke(string path, string iface, string member, int ms = 10000, string signature = null,
        BodyWriter args = null)
    {
        var bus = Bus();
        try
        {
            Wait(bus.CallMethodAsync(Call(bus, path, iface, member, signature, args)), ms);
        }
        catch (Exception e) when (e is not DBusErrorReplyException)
        {
            Drop(bus);
            throw;
        }
    }

    internal static void SetBool(string path, string iface, string name, bool value)
        => Invoke(path, Props, "Set", 5000, "ssv", (ref MessageWriter w) =>
        {
            w.WriteString(iface);
            w.WriteString(name);
            w.WriteVariantBool(value);
        });

    /// <summary>BlueZ's objects by path, each with its interfaces and their
    /// properties (GetManagedObjects).</summary>
    static Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>> All()
    {
        var bus = Bus();
        try
        {
            return Wait(bus.CallMethodAsync(Call(bus, "/", Objects, "GetManagedObjects"), (m, _) =>
            {
                var r = m.GetBodyReader();
                var objects = new Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>>(StringComparer.Ordinal);
                ArrayEnd end = r.ReadDictionaryStart();
                while (r.HasNext(end))
                {
                    var path = r.ReadObjectPathAsString();
                    var ifaces = new Dictionary<string, Dictionary<string, VariantValue>>(StringComparer.Ordinal);
                    ArrayEnd inner = r.ReadDictionaryStart();
                    while (r.HasNext(inner))
                    {
                        var name = r.ReadString();
                        ifaces[name] = r.ReadDictionaryOfStringToVariantValue();
                    }
                    objects[path] = ifaces;
                }
                return objects;
            }), 5000);
        }
        catch (Exception e) when (e is not DBusErrorReplyException)
        {
            Drop(bus);
            throw;
        }
    }

    /// <summary>The first adapter, as BoxBluetooth takes it (TakeAsync), with
    /// its address and whether it is powered, and its devices. Null when
    /// BlueZ has no adapter.</summary>
    internal static (string Path, string Address, string Name, bool Powered, List<Device> Devices)? Snapshot()
    {
        var all = All();
        string adapter = AdaptersOf(all).FirstOrDefault();
        if (adapter == null) return null;
        var a = all[adapter][AdapterIface];
        return (adapter, Text(a, "Address"), Text(a, "Alias") is { Length: > 0 } alias ? alias : Text(a, "Name"), Flag(a, "Powered"),
            DevicesOf(adapter, all));
    }

    /// <summary>The devices of every adapter, the first adapter's
    /// first.</summary>
    internal static List<Device> AllDevices()
    {
        var all = All();
        return AdaptersOf(all).SelectMany(adapter => DevicesOf(adapter, all)).ToList();
    }

    static IEnumerable<string> AdaptersOf(Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>> all)
        => all.Where(o => o.Value.ContainsKey(AdapterIface)).Select(o => o.Key).OrderBy(p => p, StringComparer.Ordinal);

    static List<Device> DevicesOf(string adapter, Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>> all)
    {
        var devices = new List<Device>();
        foreach (var (path, ifaces) in all)
        {
            if (!path.StartsWith(adapter + "/", StringComparison.Ordinal) || !ifaces.TryGetValue(DeviceIface, out var p)) continue;
            devices.Add(new Device(path, Text(p, "Address"), p.TryGetValue("Class", out var c) && c.Type == VariantValueType.UInt32 ? c.GetUInt32() : 0,
                Text(p, "Name"), Flag(p, "Paired"), Flag(p, "Trusted"), Flag(p, "Connected"),
                p.TryGetValue("UUIDs", out var u) && u.Type == VariantValueType.Array ? u.GetArray<string>() : Array.Empty<string>()));
        }
        return devices;
    }

    /// <summary>What a device answers for one characteristic of one of its
    /// services, read from the device (GattCharacteristic.rst, ReadValue).
    /// BlueZ uses the Device Information service itself and lets other
    /// programs read it (main.conf, ExportClaimedServices). Null when the
    /// device has no such service, which is final. It is not final while the
    /// device is not connected or BlueZ still reads its services
    /// (Device.rst, ServicesResolved).</summary>
    internal static (byte[] Value, bool Final) ReadCharacteristic(ulong address, Guid service, Guid characteristic, int ms)
    {
        if (address == 0) return (null, true);
        var all = All();
        var (device, p) = all.Where(o => o.Value.TryGetValue(DeviceIface, out var d)
                && PadForge.Common.Input.BluetoothFirmwareService.ParseAddress(Text(d, "Address")) == address)
            .Select(o => (o.Key, o.Value[DeviceIface])).OrderByDescending(o => Flag(o.Item2, "Connected")).FirstOrDefault();
        if (device == null) return (null, true);
        if (!Flag(p, "Connected") || !Flag(p, "ServicesResolved")) return (null, false);
        string at = Under(all, device, ServiceIface, service);
        if (at != null) at = Under(all, at, CharacteristicIface, characteristic);
        if (at == null) return (null, true);
        var bus = Bus();
        try
        {
            return (Wait(bus.CallMethodAsync(Call(bus, at, CharacteristicIface, "ReadValue", "a{sv}",
                (ref MessageWriter w) => w.WriteDictionary(new Dictionary<string, VariantValue>())),
                (m, _) => m.GetBodyReader().ReadArrayOfByte()), ms), true);
        }
        catch (Exception e) when (e is not DBusErrorReplyException)
        {
            Drop(bus);
            throw;
        }
    }

    /// <summary>The object right under <paramref name="parent"/> that has the
    /// interface and the UUID, or null.</summary>
    static string Under(Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>> all, string parent, string iface, Guid uuid)
        => all.Where(o => o.Key.StartsWith(parent + "/", StringComparison.Ordinal) && o.Value.TryGetValue(iface, out var p)
                && string.Equals(Text(p, "UUID"), uuid.ToString(), StringComparison.OrdinalIgnoreCase))
            .Select(o => o.Key).OrderBy(k => k, StringComparer.Ordinal).FirstOrDefault();

    static string Text(Dictionary<string, VariantValue> p, string name)
        => p.TryGetValue(name, out var v) && v.Type == VariantValueType.String ? v.GetString() : "";

    static bool Flag(Dictionary<string, VariantValue> p, string name)
        => p.TryGetValue(name, out var v) && v.Type == VariantValueType.Bool && v.GetBool();

    /// <summary>An address as BlueZ writes it, six pairs of hex digits
    /// with a colon between each pair, as six bytes in that order, the order
    /// a person reads, or null.</summary>
    internal static byte[] Bytes(string address)
    {
        var parts = (address ?? "").Split(':');
        if (parts.Length != 6) return null;
        var b = new byte[6];
        for (int i = 0; i < 6; i++)
            if (!byte.TryParse(parts[i], NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out b[i])) return null;
        return b;
    }

    /// <summary>The object path BlueZ gives a device of the first adapter,
    /// its address with _ for : after dev_ (src/device.c, device_create's
    /// path).</summary>
    internal static string PathOf(string adapter, byte[] address)
        => adapter + "/dev_" + string.Join("_", address.Select(x => x.ToString("X2", CultureInfo.InvariantCulture)));

    /// <summary>BlueZ's error name without its prefix, for the box's
    /// log.</summary>
    internal static string Why(Exception e)
    {
        if (e is DBusErrorReplyException d)
        {
            int dot = d.ErrorName.LastIndexOf('.');
            return dot >= 0 ? d.ErrorName[(dot + 1)..] : d.ErrorName;
        }
        return e.GetType().Name;
    }
}

/// <summary>The Win32 Bluetooth calls of PadForge's WiiPairingService
/// (WiiPairingService.cs 459-502), as BlueZ answers them. Each returns what
/// the Win32 call returns, and an error sets the thread's last error as
/// the call's SetLastError does, which the service's log line reads.</summary>
internal static class BoxWii
{
    // winerror.h.
    internal const uint ERROR_SUCCESS = 0;
    internal const uint ERROR_GEN_FAILURE = 31;
    internal const uint ERROR_NOT_SUPPORTED = 50;
    internal const uint ERROR_MORE_DATA = 234;
    internal const uint ERROR_NO_MORE_ITEMS = 259;
    internal const uint ERROR_NOT_FOUND = 1168;
    internal const uint ERROR_NOT_AUTHENTICATED = 1244;
    internal const uint ERROR_TIMEOUT = 1460;

    // The handles the calls give, which name nothing on the box: one radio,
    // and one list of devices for each FindFirstDevice.
    internal static readonly IntPtr RadioFind = 1, Radio = 2;
    static long s_next = 16;
    static readonly Dictionary<IntPtr, Queue<PairBus.Device>> s_lists = new();
    static readonly object s_gate = new();

    // The search, which one inquiry after another keeps going. BlueZ finds
    // a device by its inquiry and then asks its name (the kernel's
    // discovery, net/bluetooth/hci_event.c, hci_inquiry_complete_evt and
    // the name requests after it), so a search stopped after each pass's
    // 2.56 s would end before most names come. It runs on from the first
    // pass and stops 5 s after the last one, which is the scan's end. Each
    // pass asks for it again. BlueZ answers InProgress while this
    // connection's search runs (src/adapter.c 2503-2510 at 5.82), and a
    // search that ended with the connection, or with BlueZ started again,
    // comes back on.
    static Timer s_lease;
    static bool s_searching;
    static string s_adapter;

    /// <summary>BluetoothFindFirstRadio: the first adapter, when BlueZ has
    /// one and it is powered. Else no handle, and the last error
    /// ERROR_NO_MORE_ITEMS, as Windows answers for a PC with no
    /// radio.</summary>
    internal static IntPtr FindFirstRadio(out IntPtr radio)
    {
        radio = IntPtr.Zero;
        try
        {
            if (PairBus.Snapshot() is not { Powered: true } a)
            {
                Marshal.SetLastPInvokeError((int)ERROR_NO_MORE_ITEMS);
                return IntPtr.Zero;
            }
            s_adapter = a.Path;
            radio = Radio;
            return RadioFind;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: no radio, " + PairBus.Why(e));
            Marshal.SetLastPInvokeError((int)ERROR_GEN_FAILURE);
            return IntPtr.Zero;
        }
    }

    /// <summary>BluetoothGetRadioInfo: the adapter's address, low byte first
    /// in the 64-bit value as BLUETOOTH_ADDRESS holds it, and its
    /// name.</summary>
    internal static uint RadioInfo(out ulong address, out string name)
    {
        address = 0;
        name = "";
        try
        {
            if (PairBus.Snapshot() is not { } a || PairBus.Bytes(a.Address) is not { } b) return ERROR_NOT_FOUND;
            address = Value(b);
            name = a.Name;
            return ERROR_SUCCESS;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: radio info, " + PairBus.Why(e));
            return ERROR_GEN_FAILURE;
        }
    }

    /// <summary>The 64-bit value of an address read in a person's order.
    /// Its first byte is the high one.</summary>
    internal static ulong Value(byte[] b)
    {
        ulong v = 0;
        foreach (byte x in b) v = (v << 8) | x;
        return v;
    }

    static byte[] BytesOf(ulong v)
    {
        var b = new byte[6];
        for (int i = 0; i < 6; i++) b[i] = (byte)(v >> (8 * (5 - i)));
        return b;
    }

    /// <summary>BluetoothFindFirstDevice with an inquiry: the search runs
    /// for 1.28 s for each unit of the timeout multiplier, as Windows'
    /// inquiry does (bluetoothapis.h, BLUETOOTH_DEVICE_SEARCH_PARAMS), then
    /// the devices BlueZ holds are listed: the ones the search found and the
    /// paired ones, with each state the search asks for. The ones not yet
    /// paired come first: a paired remote that is away holds the pass while
    /// BlueZ pages it (EnableService), and a remote in SYNC waits about 20 s.
    /// No handle, and ERROR_NO_MORE_ITEMS, when there are none.</summary>
    internal static IntPtr FindFirstDevice(bool inquiry, int multiplier, bool authenticated, bool remembered, bool unknown,
        bool connected, out PairBus.Device first)
    {
        first = default;
        try
        {
            if (inquiry)
            {
                Search(Math.Clamp(multiplier, 1, 48) * 1280 + 5000);
                Thread.Sleep(Math.Clamp(multiplier, 1, 48) * 1280);
            }
            if (PairBus.Snapshot() is not { } a)
            {
                Marshal.SetLastPInvokeError((int)ERROR_NO_MORE_ITEMS);
                return IntPtr.Zero;
            }
            var list = new Queue<PairBus.Device>(a.Devices.Where(d =>
                (d.Connected && connected) || (d.Paired && authenticated) || (Remembered(d) && remembered)
                || (!Remembered(d) && unknown)).OrderBy(d => d.Paired));
            if (list.Count == 0)
            {
                Marshal.SetLastPInvokeError((int)ERROR_NO_MORE_ITEMS);
                return IntPtr.Zero;
            }
            first = list.Dequeue();
            lock (s_gate)
            {
                var h = (IntPtr)Interlocked.Increment(ref s_next);
                s_lists[h] = list;
                return h;
            }
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: inquiry, " + PairBus.Why(e));
            Marshal.SetLastPInvokeError((int)ERROR_GEN_FAILURE);
            return IntPtr.Zero;
        }
    }

    /// <summary>Windows remembers a device it has paired with or been told
    /// to keep. BlueZ keeps a device it has paired with or trusts, and
    /// forgets the others a while after the search last saw them
    /// (Device.rst 216-240).</summary>
    internal static bool Remembered(PairBus.Device d) => d.Paired || d.Trusted;

    internal static bool FindNextDevice(IntPtr find, out PairBus.Device next)
    {
        next = default;
        lock (s_gate)
        {
            if (!s_lists.TryGetValue(find, out var list) || list.Count == 0)
            {
                Marshal.SetLastPInvokeError((int)ERROR_NO_MORE_ITEMS);
                return false;
            }
            next = list.Dequeue();
            return true;
        }
    }

    internal static bool FindDeviceClose(IntPtr find)
    {
        lock (s_gate) return s_lists.Remove(find);
    }

    static void Search(int leaseMs)
    {
        lock (s_gate)
        {
            if (s_adapter != null)
            {
                try
                {
                    PairBus.Invoke(s_adapter, PairBus.AdapterIface, "StartDiscovery");
                    s_searching = true;
                    BoxCore.Line("pair: search on");
                }
                catch (Exception e) when (PairBus.Why(e) == "InProgress")
                {
                    s_searching = true;
                }
                catch (Exception e)
                {
                    BoxCore.Line("pair: StartDiscovery, " + PairBus.Why(e));
                }
            }
            s_lease ??= new Timer(_ => EndSearch());
            s_lease.Change(leaseMs, Timeout.Infinite);
        }
    }

    static void EndSearch()
    {
        lock (s_gate)
        {
            if (!s_searching || s_adapter == null) return;
            s_searching = false;
            try
            {
                PairBus.Invoke(s_adapter, PairBus.AdapterIface, "StopDiscovery");
                BoxCore.Line("pair: search off");
            }
            catch (Exception e)
            {
                BoxCore.Line("pair: StopDiscovery, " + PairBus.Why(e));
            }
        }
    }

    static PairBus.Device? Find(ulong address)
    {
        string want = string.Join(":", BytesOf(address).Select(x => x.ToString("X2", CultureInfo.InvariantCulture)));
        return PairBus.Snapshot() is { } a
            ? a.Devices.Where(d => string.Equals(d.Address, want, StringComparison.OrdinalIgnoreCase)).Cast<PairBus.Device?>().FirstOrDefault()
            : null;
    }

    /// <summary>BluetoothRemoveDevice: BlueZ forgets the device, its pairing
    /// and its keys (Adapter.rst 60).</summary>
    internal static uint RemoveDevice(ulong address)
    {
        try
        {
            if (Find(address) is not { } d) return ERROR_NOT_FOUND;
            PairBus.Invoke(s_adapter, PairBus.AdapterIface, "RemoveDevice", 10000, "o",
                (ref MessageWriter w) => w.WriteObjectPath(d.Path));
            BoxCore.Line("pair: removed a remembered remote");
            return ERROR_SUCCESS;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: RemoveDevice, " + PairBus.Why(e));
            return ERROR_GEN_FAILURE;
        }
    }

    /// <summary>BluetoothAuthenticateDevice with a PIN, for a remote's SYNC
    /// pairing, whose PIN is this radio's address, low byte first
    /// (WiiPairingService.cs 253 and 323-328). BlueZ's autopair plugin
    /// answers a Wii Remote's PIN request with exactly those six bytes on
    /// the first try (plugins/autopair.c at 5.82, 33-53 and 68-105), so the
    /// box asks BlueZ to pair (Device.rst 102) and the plugin gives the PIN.
    /// The 1+2 pairing's PIN is the remote's own address, which no agent can
    /// send: an agent's PIN is a D-Bus string, valid UTF-8 and ended by its
    /// first zero byte (src/agent.c 491-493 at 5.82), and the plugin answers
    /// the first try with the radio's address anyway. Such a PIN is refused
    /// with ERROR_NOT_SUPPORTED.</summary>
    internal static uint Authenticate(ulong device, char[] passkey, uint length)
    {
        try
        {
            if (PairBus.Snapshot() is not { } a || PairBus.Bytes(a.Address) is not { } radio) return ERROR_NOT_FOUND;
            bool sync = passkey != null && length == 6 && passkey.Length >= 6;
            for (int i = 0; sync && i < 6; i++) sync = passkey[i] == radio[5 - i];
            if (!sync)
            {
                BoxCore.Line("pair: a PIN that is not this radio's address, which BlueZ cannot send");
                return ERROR_NOT_SUPPORTED;
            }
            if (Find(device) is not { } d) return ERROR_NOT_FOUND;
            if (d.Paired) return ERROR_SUCCESS;
            try
            {
                PairBus.Invoke(d.Path, PairBus.DeviceIface, "Pair", 30000);
            }
            catch (TimeoutException)
            {
                try { PairBus.Invoke(d.Path, PairBus.DeviceIface, "CancelPairing", 5000); } catch (Exception) { }
                BoxCore.Line("pair: Pair timed out");
                return ERROR_TIMEOUT;
            }
            BoxCore.Line("pair: paired a remote");
            return ERROR_SUCCESS;
        }
        catch (Exception e)
        {
            string why = PairBus.Why(e);
            BoxCore.Line("pair: Pair answered " + why);
            return why switch
            {
                "AlreadyExists" => ERROR_SUCCESS,
                "AuthenticationFailed" or "AuthenticationRejected" or "AuthenticationCanceled" => ERROR_NOT_AUTHENTICATED,
                "AuthenticationTimeout" or "ConnectionAttemptFailed" => ERROR_TIMEOUT,
                _ => ERROR_GEN_FAILURE,
            };
        }
    }

    /// <summary>BluetoothEnumerateInstalledServices, asked for the count
    /// alone: the services BlueZ read from the device, which it reads as it
    /// pairs, before Pair returns (src/device.c, device_bonding_complete and
    /// device_browse_sdp). ERROR_MORE_DATA when there are any, as Windows
    /// answers a count asked with no room for the list.</summary>
    internal static uint InstalledServices(ulong device, out uint count)
    {
        count = 0;
        try
        {
            if (Find(device) is not { } d) return ERROR_NOT_FOUND;
            count = (uint)d.Uuids.Length;
            return count > 0 ? ERROR_MORE_DATA : ERROR_SUCCESS;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: services, " + PairBus.Why(e));
            return ERROR_GEN_FAILURE;
        }
    }

    /// <summary>BluetoothSetServiceState enabling a service: BlueZ trusts
    /// the device, so it reconnects with no question to the agent, as the
    /// box's own pairing does (BoxBluetooth.PairAsync, Device.rst 235-240),
    /// and connects the service (Device.rst 72). A Wii Remote paired by its
    /// SYNC button reconnects by itself once its input service has been
    /// connected (plugins/autopair.c 33-53).</summary>
    internal static uint EnableService(ulong device, Guid service)
    {
        try
        {
            if (Find(device) is not { } d) return ERROR_NOT_FOUND;
            if (!d.Trusted) PairBus.SetBool(d.Path, PairBus.DeviceIface, "Trusted", true);
            try
            {
                PairBus.Invoke(d.Path, PairBus.DeviceIface, "ConnectProfile", 20000, "s",
                    (ref MessageWriter w) => w.WriteString(service.ToString("D", CultureInfo.InvariantCulture)));
            }
            catch (Exception e) when (PairBus.Why(e) == "AlreadyConnected")
            {
            }
            BoxCore.Line("pair: the remote's service connected");
            return ERROR_SUCCESS;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: ConnectProfile answered " + PairBus.Why(e));
            return ERROR_GEN_FAILURE;
        }
    }
}

/// <summary>The DualShock 3, Navigation and Move pairings of PadForge's
/// Ds3PairingService (RunPairing 480 and RunMovePairing 1165), with Linux's
/// parts: the pad is found and opened through its hidraw node, and BlueZ's
/// sixaxis plugin writes and keeps a DualShock 3 or Navigation controller's
/// pairing once allowed. The step lines and the result's codes are
/// PadForge's, so the dialog says what it says on Windows. The steps that
/// have nothing to do on Linux are left out: the drivers step (485-492 and
/// 1169-1176), since the box's image carries hid-sony and BlueZ, and the
/// radio restart (682 and 1529), which reloads Windows' Bluetooth driver.
/// The pad's address goes on its device row (StampLinkAddress, 606 and
/// 1514), and a Move's motion calibration is read on its cable and kept in
/// PadForge's settings (TryCaptureCalibration, 1511), as on Windows.</summary>
internal sealed class BoxDs3Pairing
{
    readonly Action<string> _step;

    /// <summary>Answers BlueZ's held request to allow a pad on its cable
    /// (AuthorizeService, the sixaxis plugin's question) for the pad of the
    /// address given in a person's order: true when one was held and has
    /// been allowed. The page root sets it (PageRoot.PairDevice.cs), and it
    /// runs the answer on the dispatcher, where the agent's requests
    /// are.</summary>
    internal static Func<byte[], bool> AllowCable;

    static bool? s_radioTakesThem;

    /// <summary>Whether BlueZ lets a controller that was paired on its cable
    /// connect by radio afterward. These controllers keep no link key, and
    /// BlueZ takes them without one from 5.83 on (its commit ba101f47d).
    /// Debian 13 has 5.82.</summary>
    internal static bool RadioTakesThem
    {
        get => s_radioTakesThem ??= TakesThem(File.Exists(Packages) ? File.ReadLines(Packages) : []);
        set => s_radioTakesThem = value;
    }

    const string Packages = "/var/lib/dpkg/status";

    /// <summary>Whether BlueZ's sixaxis plugin writes this one's pairing on
    /// its cable: a DualShock 3 or a Navigation controller, by the numbers
    /// the plugin gives it (profiles/input/sixaxis.h 34-58 at 5.82).</summary>
    internal static bool PairsOnItsCable(string modalias) =>
        modalias.StartsWith("usb:v054Cp0268", StringComparison.OrdinalIgnoreCase) || modalias.StartsWith("usb:v054Cp042F", StringComparison.OrdinalIgnoreCase);

    /// <summary>Reads the version of BlueZ from Debian's list of
    /// packages.</summary>
    internal static bool TakesThem(IEnumerable<string> packages)
    {
        bool bluez = false;
        foreach (string line in packages)
        {
            if (line.Length == 0) bluez = false;
            else if (line == "Package: bluez") bluez = true;
            else if (bluez && line.StartsWith("Version: ", StringComparison.Ordinal))
                return Version.TryParse(new string(line[(line.LastIndexOfAny([' ', ':']) + 1)..].TakeWhile(c => char.IsAsciiDigit(c) || c == '.').ToArray()), out var v)
                    && v >= new Version(5, 83);
        }
        return false;
    }

    internal BoxDs3Pairing(Action<string> step = null)
    {
        _step = line =>
        {
            PadForge.Engine.SdlDiagLog.WriteLine("DS3PAIR step: " + line);
            step?.Invoke(line);
        };
    }

    const ushort Sony = 0x054C;

    /// <summary>A DualShock 3 on its cable.</summary>
    internal Ds3PairingService.PairResult RunPairing(CancellationToken ct = default)
    {
        var r = new Ds3PairingService.PairResult();
        if (Radio(r) is not { } radio) return r;
        _step(Strings.Instance.Ds3Pair_Step_Usb);
        string node = Hidraw(Sony, Ds3PairingService.DS3_PID);
        if (node == null)
        {
            BoxCore.Line("pair: no DualShock 3 on USB");
            r.Error = "no-ds3-usb";
            return r;
        }
        return Sixaxis(r, node, radio, Ds3PairingService.DS3_PID, "no-ds3-usb", ct);
    }

    /// <summary>A Move or a Navigation controller on its cable. A Navigation
    /// controller pairs as a DualShock 3 does, and BlueZ lists it
    /// (profiles/input/sixaxis.h 51-58). A Move wins over a Navigation
    /// controller when both are on cables, as PadForge's does
    /// (1462-1465).</summary>
    internal Ds3PairingService.PairResult RunMovePairing(CancellationToken ct = default)
    {
        var r = new Ds3PairingService.PairResult();
        if (Radio(r) is not { } radio) return r;
        if (ct.IsCancellationRequested) { r.Error = "canceled"; return r; }
        _step(Strings.Instance.Ds3Pair_Step_Usb);
        string move = Hidraw(Sony, Ds3PairingService.MOVE_PID);
        bool zcm2 = false;
        if (move == null && Hidraw(Sony, Ds3PairingService.MOVE_ZCM2_USB_PID) is { } second)
        {
            // The second Move model, whose calibration comes in two parts
            // (1467).
            move = second;
            zcm2 = true;
        }
        if (move == null)
        {
            string nav = Hidraw(Sony, Ds3PairingService.NAV_PID);
            if (nav == null)
            {
                BoxCore.Line("pair: no Move or Navigation controller on USB");
                r.Error = "no-move-usb";
                return r;
            }
            return Sixaxis(r, nav, radio, Ds3PairingService.NAV_PID, "no-move-usb", ct);
        }
        if (!MoveSixpair(move, radio, out string mac, out string error))
        {
            r.Error = error;
            return r;
        }
        // The calibration rides the same cable, and its failure is logged,
        // never fatal (1506-1511). Then the address goes on the Move's row
        // (1514).
        CaptureCalibration(move, mac, zcm2);
        r.Ds3Mac = mac;
        Ds3PairingService.StampLinkAddress(Ds3PairingService.DS3_VID, Ds3PairingService.MOVE_PID, mac);
        if (ct.IsCancellationRequested) { r.Error = "canceled"; return r; }
        // PadForge writes the Move's record into Windows' Bluetooth
        // settings here (WriteRememberedDeviceRecord, 1524-1527). BlueZ 5.82
        // keeps a cable-paired pad's record only through its sixaxis
        // plugin, which lists no Move, and no D-Bus call makes a record for
        // a device it has not found (Adapter.rst 184, ConnectDevice, is
        // experimental and off in the boards' bluetoothd).
        _step(Strings.Instance.Ds3Pair_Step_Register);
        BoxCore.Line("pair: BlueZ keeps no record of a Move");
        r.Error = "identity-inject-failed";
        return r;
    }

    /// <summary>Step 1, this radio's address (RunPairingCore 527-532):
    /// BlueZ's first adapter, powered.</summary>
    byte[] Radio(Ds3PairingService.PairResult r)
    {
        _step(Strings.Instance.Ds3Pair_Step_Radio);
        try
        {
            if (PairBus.Snapshot() is { Powered: true } a && PairBus.Bytes(a.Address) is { } b)
            {
                r.RadioMac = b;
                return b;
            }
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: radio, " + PairBus.Why(e));
        }
        BoxCore.Line("pair: no Bluetooth radio");
        r.Error = "no-radio";
        return null;
    }

    /// <summary>The steps from the pad's address on, for a pad BlueZ's
    /// sixaxis plugin pairs: its address read from feature report 0xF2,
    /// bytes 4-9 (RunPairingCore 580-603, sixaxis.c 90-109), then the write:
    /// the plugin's held request allowed, after which it writes this radio's
    /// address into report 0xF5 when the pad holds another (sixaxis.c
    /// 286-294), and the report read back, as PadForge reads it back to
    /// confirm the pad stored it (609-657). The plugin asks about every pad
    /// BlueZ keeps no trusted record of, one that holds this radio's address
    /// already included (334-345). A request left held is answered no as the
    /// dialog closes, and BlueZ then removes the pad's record (281-284, 296),
    /// so a request is allowed whatever the pad holds. It asks nothing about
    /// a pad BlueZ keeps, so the box writes report 0xF5 itself when such a
    /// pad has been to another host since. Then the record: the plugin
    /// keeps it and gives it the pad's HID service (296-301), which the
    /// device's UUIDs then show (Device.rst 211). The address goes on the
    /// pad's device row once read for a DualShock 3 (606), and once the
    /// pad holds this radio for a Navigation controller (1514).</summary>
    Ds3PairingService.PairResult Sixaxis(Ds3PairingService.PairResult r, string node, byte[] radio, ushort pid,
        string noUsb, CancellationToken ct)
    {
        int fd = Hid.Open(node);
        if (fd < 0)
        {
            BoxCore.Line("pair: the pad's hidraw node did not open, errno " + Marshal.GetLastPInvokeError());
            r.Error = noUsb;
            return r;
        }
        try
        {
            var f2 = new byte[18];
            f2[0] = 0xF2;
            if (!Hid.GetFeature(fd, f2))
            {
                Thread.Sleep(300);
                if (!Hid.GetFeature(fd, f2))
                {
                    BoxCore.Line("pair: the pad's address did not read");
                    r.Error = "sixpair-failed";
                    return r;
                }
            }
            byte[] mac = f2[4..10];
            r.Ds3Mac = Convert.ToHexString(mac).ToLowerInvariant();
            if (pid == Ds3PairingService.DS3_PID)
                Ds3PairingService.StampLinkAddress(Ds3PairingService.DS3_VID, pid, r.Ds3Mac);
            if (ct.IsCancellationRequested) { r.Error = "canceled"; return r; }

            _step(Strings.Instance.Ds3Pair_Step_Write);
            bool allowed = false;
            if (Record(mac) is not { Trusted: true })
            {
                for (int i = 0; i < 12 && !allowed && !ct.IsCancellationRequested; i++)
                {
                    allowed = AllowCable?.Invoke(mac) == true;
                    if (!allowed) Thread.Sleep(250);
                }
                if (ct.IsCancellationRequested) { r.Error = "canceled"; return r; }
                if (!allowed && Record(mac) == null)
                {
                    // The plugin asks once, as the pad is plugged in, and BlueZ
                    // drops the question after 60 s (src/agent.c 40 at 5.82).
                    // The pad then has to be plugged in again, which is what
                    // PadForge's line for no pad on USB asks for.
                    BoxCore.Line("pair: BlueZ held no request for the pad");
                    r.Error = noUsb;
                    return r;
                }
            }
            bool stored = HoldsRadio(fd, radio);
            if (!stored && !allowed && !WriteRadio(fd, radio))
            {
                BoxCore.Line("pair: this radio's address did not write, errno " + Marshal.GetLastPInvokeError());
                r.Error = "sixpair-failed";
                return r;
            }
            for (int i = 0; i < 20 && !stored; i++)
            {
                Thread.Sleep(250);
                stored = HoldsRadio(fd, radio);
            }
            if (!stored)
            {
                BoxCore.Line("pair: the pad did not store this radio's address");
                r.Error = "sixpair-not-committed";
                return r;
            }
            BoxCore.Line("pair: the pad holds this radio's address");
        }
        finally
        {
            Hid.Close(fd);
        }
        if (pid == Ds3PairingService.NAV_PID)
            Ds3PairingService.StampLinkAddress(Ds3PairingService.DS3_VID, pid, r.Ds3Mac);
        if (ct.IsCancellationRequested) { r.Error = "canceled"; return r; }

        _step(Strings.Instance.Ds3Pair_Step_Register);
        byte[] pad = Convert.FromHexString(r.Ds3Mac);
        for (int i = 0; i < 20; i++)
        {
            if (Record(pad) is { } d)
            {
                try
                {
                    if (!d.Trusted) PairBus.SetBool(d.Path, PairBus.DeviceIface, "Trusted", true);
                    BoxCore.Line("pair: BlueZ keeps the pad's record");
                    r.Success = true;
                    r.Error = "ok";
                    return r;
                }
                catch (Exception e)
                {
                    BoxCore.Line("pair: record, " + PairBus.Why(e));
                }
            }
            Thread.Sleep(250);
        }
        BoxCore.Line("pair: BlueZ has no record for the pad");
        r.Error = "identity-inject-failed";
        return r;
    }

    /// <summary>BlueZ's record of the pad, once the plugin has given it the
    /// HID service (sixaxis.c 299-301). Null when BlueZ keeps none, or only
    /// the temporary device it makes to ask about the pad.</summary>
    static PairBus.Device? Record(byte[] pad)
    {
        try
        {
            if (PairBus.Snapshot() is not { } a) return null;
            string path = PairBus.PathOf(a.Path, pad);
            foreach (var d in a.Devices)
                if (d.Path == path && d.Uuids.Contains(PairBus.HidUuid, StringComparer.OrdinalIgnoreCase)) return d;
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: record, " + PairBus.Why(e));
        }
        return null;
    }

    /// <summary>Whether feature report 0xF5 holds this radio's address,
    /// bytes 2-7 in a person's order (sixaxis.c 142-161, RunPairingCore
    /// 625-636).</summary>
    static bool HoldsRadio(int fd, byte[] radio)
    {
        var f5 = new byte[8];
        f5[0] = 0xF5;
        return Hid.GetFeature(fd, f5) && f5.AsSpan(2, 6).SequenceEqual(radio);
    }

    /// <summary>Writes this radio's address into feature report 0xF5, as
    /// the plugin writes it (sixaxis.c 194-210) and as PadForge writes it to
    /// every pad it pairs (RunPairingCore 620-623).</summary>
    static bool WriteRadio(int fd, byte[] radio)
    {
        var f5 = new byte[8];
        f5[0] = 0xF5;
        f5[1] = 0x01;
        radio.CopyTo(f5, 2);
        return Hid.SetFeature(fd, f5);
    }

    /// <summary>PadForge's MoveSixpair (1582-1658) through hidraw: the
    /// Move's address from feature report 0x04, bytes 1-6 low byte first,
    /// this radio's address written into report 0x05, bytes 1-6 low byte
    /// first in 23 bytes, and report 0x04 read back, whose bytes 10-15 hold
    /// the host's address low byte first.</summary>
    static bool MoveSixpair(string node, byte[] radio, out string macHex, out string error)
    {
        macHex = null;
        error = null;
        int fd = Hid.Open(node);
        if (fd < 0)
        {
            BoxCore.Line("pair: the Move's hidraw node did not open, errno " + Marshal.GetLastPInvokeError());
            error = "no-move-usb";
            return false;
        }
        try
        {
            var btg = new byte[16];
            btg[0] = 0x04;
            if (!Hid.GetFeature(fd, btg))
            {
                BoxCore.Line("pair: the Move's address did not read");
                error = "sixpair-failed";
                return false;
            }
            var macBe = new byte[6];
            for (int i = 0; i < 6; i++) macBe[i] = btg[6 - i];
            macHex = Convert.ToHexString(macBe).ToLowerInvariant();

            var bts = new byte[23];
            bts[0] = 0x05;
            for (int i = 0; i < 6; i++) bts[1 + i] = radio[5 - i];
            if (!Hid.SetFeature(fd, bts))
            {
                BoxCore.Line("pair: the Move's host address did not write");
                error = "sixpair-failed";
                return false;
            }

            var back = new byte[16];
            back[0] = 0x04;
            if (!Hid.GetFeature(fd, back))
            {
                BoxCore.Line("pair: the Move's host address did not read back");
                error = "sixpair-not-committed";
                return false;
            }
            var hostAfter = new byte[6];
            for (int i = 0; i < 6; i++) hostAfter[i] = back[15 - i];
            if (!hostAfter.AsSpan().SequenceEqual(radio))
            {
                BoxCore.Line("pair: the Move did not store this radio's address");
                error = "sixpair-not-committed";
                return false;
            }
            BoxCore.Line("pair: the Move holds this radio's address");
            return true;
        }
        finally
        {
            Hid.Close(fd);
        }
    }

    /// <summary>PadForge's TryCaptureCalibration (1843-1880) through
    /// hidraw: feature report 0x10 read in 49-byte parts, three for the
    /// first Move model stitched by the block ids 0x00, 0x01 and 0x82, two
    /// for the second by 0x00 and 0x81, as psmoveapi reads them through
    /// hidapi (src/psmove.c 982-1012 and 1037-1064 at 97d97e9), and the
    /// blob handed to the store PadForge's settings set (CalibrationStore,
    /// 1075, SettingsService.cs 2551-2552).</summary>
    static void CaptureCalibration(string node, string macHex, bool zcm2)
    {
        var sink = Ds3PairingService.CalibrationStore;
        if (sink == null) return;
        int fd = Hid.Open(node);
        if (fd < 0)
        {
            BoxCore.Line("pair: calibration read, the Move's hidraw node did not open");
            return;
        }
        try
        {
            int parts = zcm2 ? 2 : 3;
            byte[] blob = new byte[zcm2 ? 96 : 143];
            var seen = new HashSet<int>();
            for (int attempt = 0; attempt < parts * 3 && seen.Count < parts; attempt++)
            {
                var cal = new byte[49];
                cal[0] = 0x10;
                if (!Hid.GetFeature(fd, cal))
                {
                    BoxCore.Line("pair: calibration read, feature 0x10 failed");
                    return;
                }
                int destOffset, srcOffset;
                switch (cal[1])
                {
                    case 0x00: destOffset = 0; srcOffset = 0; break;
                    case 0x01 when !zcm2: destOffset = 49; srcOffset = 2; break;
                    case 0x82 when !zcm2: destOffset = 2 * 49 - 2; srcOffset = 2; break;
                    case 0x81 when zcm2: destOffset = 49; srcOffset = 2; break;
                    default: continue;
                }
                Array.Copy(cal, srcOffset, blob, destOffset, 49 - srcOffset);
                seen.Add(cal[1]);
            }
            if (seen.Count < parts)
            {
                BoxCore.Line("pair: calibration read, " + seen.Count + " of " + parts + " blocks answered");
                return;
            }
            sink(macHex, blob);
            BoxCore.Line("pair: calibration captured, " + blob.Length + " bytes");
        }
        catch (Exception e)
        {
            BoxCore.Line("pair: calibration read failed, " + e.GetType().Name);
        }
        finally
        {
            Hid.Close(fd);
        }
    }

    /// <summary>The hidraw node of a HID device on USB with the vendor and
    /// product given, found as hidapi's Linux backend finds one: the
    /// HID_ID line of the node's device in sysfs, bus, vendor and product in
    /// hex (BoundaryHidWrite.BusOf). Null when there is none.</summary>
    static string Hidraw(ushort vendor, ushort product)
    {
        string want = string.Format(CultureInfo.InvariantCulture, "HID_ID={0:X4}:{1:X8}:{2:X8}", 3, vendor, product);
        try
        {
            foreach (string dir in Directory.GetFileSystemEntries("/sys/class/hidraw").OrderBy(d => d, StringComparer.Ordinal))
            {
                string uevent;
                try { uevent = File.ReadAllText(dir + "/device/uevent"); }
                catch (IOException) { continue; }
                catch (UnauthorizedAccessException) { continue; }
                if (uevent.Split('\n').Any(l => string.Equals(l.Trim(), want, StringComparison.OrdinalIgnoreCase)))
                    return "/dev/" + System.IO.Path.GetFileName(dir);
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return null;
    }

    /// <summary>A hidraw node opened read and write, and its feature
    /// reports, as BlueZ's plugin reads and writes them
    /// (sixaxis.c 90-109 and 142-161): the buffer's first byte is the
    /// report's number (include/uapi/linux/hidraw.h 40-41 at
    /// raspberrypi-linux c9052a6).</summary>
    static class Hid
    {
        // include/uapi/asm-generic/fcntl.h 21 and 62.
        const int O_RDWR = 0x2;
        const int O_CLOEXEC = 0x80000;

        [DllImport("libc", SetLastError = true)]
        static extern int open(string path, int flags);

        [DllImport("libc", SetLastError = true)]
        static extern int ioctl(int fd, ulong request, byte[] buffer);

        [DllImport("libc")]
        static extern int close(int fd);

        // _IOC(_IOC_WRITE|_IOC_READ, 'H', 0x06 or 0x07, len): direction
        // 3 << 30, size len << 16, type 'H' << 8, then the number.
        static ulong SFeature(int length) => 0xC0004806UL | ((ulong)length << 16);
        static ulong GFeature(int length) => 0xC0004807UL | ((ulong)length << 16);

        internal static int Open(string node) => open(node, O_RDWR | O_CLOEXEC);

        internal static bool GetFeature(int fd, byte[] report) => ioctl(fd, GFeature(report.Length), report) >= 0;

        internal static bool SetFeature(int fd, byte[] report) => ioctl(fd, SFeature(report.Length), report) >= 0;

        internal static void Close(int fd) => close(fd);
    }
}
