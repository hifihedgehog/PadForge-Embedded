// The box's Bluetooth, which the page drives in place of Windows' Bluetooth
// settings. PadForge sends Pair a Bluetooth
// controller to its Devices page (MainWindow.xaml.cs 2418 at bb59658c8), whose Pair
// dialog pairs the families Windows cannot find by itself
// (PairDeviceDialog.xaml 12-20) and leaves every other controller to
// Windows. The box pairs through BlueZ, Linux's Bluetooth daemon, over D-Bus
// (bluez doc/org.bluez.Adapter.rst, Device.rst, Agent.rst and
// AgentManager.rst at tag 5.82, the box's version), with Tmds.DBus.Protocol
// 0.95.2 (MIT, tag rel/0.95.2). Its steps follow Batocera's agent for a
// machine with no screen (batocera.linux 67e23a7,
// package/batocera/core/batocera-scripts/scripts/bluetooth/
// batocera-bluetooth-agent 70-181 and 548-700): the adapter powered and
// pairable, an agent registered as the default one, a device paired, then
// trusted, then connected with up to five tries while discovery waits.
// Batocera's agent says yes to every request. The box's holds each one
// until the page answers it, as Windows asks its user.
//
// The page never gets an address. A device's object path carries one
// (dev_XX_XX_XX_XX_XX_XX), so the page gets names and states, and the box's
// log gets counts and BlueZ's error names.
using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Linq;
using System.Threading.Tasks;
using CommunityToolkit.Mvvm.ComponentModel;
using PadForge.Resources.Strings;
using Tmds.DBus.Protocol;

namespace BoxModel;

/// <summary>The box's Bluetooth as the page reads it: whether BlueZ and a
/// radio are up, whether a search runs, the named devices found and not
/// paired, the paired ones, and the request the agent holds.</summary>
public sealed class BluetoothRoot : ObservableObject
{
    bool _isAvailable, _isSearching, _pairOpen;
    BluetoothPrompt _prompt;

    /// <summary>The Devices page's Pair dialog is open, which PadForge's
    /// PairCommand opens (DevicesViewModel.cs 1250-1252, MainWindow.xaml.cs
    /// 1005-1009). The page shows it while this holds.</summary>
    public bool PairOpen { get => _pairOpen; internal set => SetProperty(ref _pairOpen, value); }

    /// <summary>The box's words for its part of the dialog.</summary>
    public BluetoothWords Words { get; } = new();

    /// <summary>BlueZ runs and has a radio, and the box's agent is
    /// registered.</summary>
    public bool IsAvailable { get => _isAvailable; internal set => SetProperty(ref _isAvailable, value); }

    /// <summary>The page's search runs.</summary>
    public bool IsSearching { get => _isSearching; internal set => SetProperty(ref _isSearching, value); }

    /// <summary>The devices BlueZ holds that have a name and are not
    /// paired, controllers and other input devices first, then in the order
    /// found.</summary>
    public ObservableCollection<BluetoothDevice> Found { get; } = new();

    /// <summary>The paired devices, by name.</summary>
    public ObservableCollection<BluetoothDevice> Paired { get; } = new();

    /// <summary>The agent's open request, or null while none is open.</summary>
    public BluetoothPrompt Prompt { get => _prompt; internal set => SetProperty(ref _prompt, value); }
}

/// <summary>The box's words for the pairing that Windows does for PadForge
/// on a PC. PadForge has none for it, since
/// Windows draws that part. The page shows these, and PadForge's own where
/// the two share a part: Controller Family, Found Controllers, Pair, the
/// paired line and the missing radio's line (WiiPair_*), and Cancel and
/// Remove (Common_*), Unnamed device, Allow and Reject. All are in the
/// interface's language, the box's own from its word list
/// (PlatformWords.cs).</summary>
public sealed class BluetoothWords : ObservableObject
{
    /// <summary>Follows the interface's language. Strings holds this weakly
    /// (Strings.Designer.cs 46, 71), and the page's root holds it.</summary>
    public BluetoothWords() => Strings.CultureChanged += Reword;

    // Every text changes with the language, and an empty name says so.
    void Reword() => OnPropertyChanged("");

    static string Of(string name) => Strings.Get("Box_Bluetooth_" + name);

    /// <summary>The family in the dialog's Controller Family list.</summary>
    public string Family => Of("Family");
    public string Title => Of("Title");
    public string Instructions => Of("Instructions");
    public string Searching => Of("Searching");
    public string NothingYet => Of("NothingYet");
    public string PairingFormat => Of("Pairing_Format");
    public string ConnectingFormat => Of("Connecting_Format");
    public string FailedFormat => Of("Failed_Format");
    public string NotConnectedFormat => Of("NotConnected_Format");
    public string PairedHead => Of("PairedHead");
    /// <summary>The name a device that has sent none goes by, PadForge's
    /// own (Strings.resx, Answer_Device_Unnamed).</summary>
    public string Unnamed => Strings.Get("Answer_Device_Unnamed");
    public string ConfirmTitleFormat => Of("Confirm_Format");
    public string ConfirmLine => Of("ConfirmLine");
    public string PinTitleFormat => Of("Pin_Format");
    public string PinLine => Of("PinLine");
    public string PasskeyTitleFormat => Of("Passkey_Format");
    public string ShowTitleFormat => Of("Show_Format");
    public string ShowLine => Of("ShowLine");
    public string AuthorizeTitleFormat => Of("PairAsk_Format");
    public string ServiceTitleFormat => Of("ConnectAsk_Format");
    /// <summary>The two answers, PadForge's own words for them
    /// (Automation_Request_Allow and RemoteLink_Reject).</summary>
    public string Allow => Strings.Get("Automation_Request_Allow");
    public string Reject => Strings.Get("RemoteLink_Reject");
}

/// <summary>A device BlueZ holds (Device1). Its object path stays on the
/// box.</summary>
public sealed class BluetoothDevice : ObservableObject
{
    string _name = "", _kind = "", _state = "", _problem = "";
    bool _isPaired, _isConnected;

    internal BluetoothDevice(string path, int seen)
    {
        Path = path;
        Seen = seen;
    }

    internal string Path { get; }
    internal int Seen { get; }
    internal bool Trusted;
    /// <summary>What the device is, by its maker's numbers (Device1.Modalias),
    /// such as usb:v054Cp0268d0000, or empty.</summary>
    internal string Modalias = "";

    /// <summary>The name the device gives (Device1.Name), or empty while it
    /// gives none.</summary>
    public string Name { get => _name; internal set => SetProperty(ref _name, value ?? ""); }

    /// <summary>What BlueZ takes it for (Device1.Icon), such as input-gaming,
    /// input-keyboard or computer, or empty.</summary>
    public string Kind { get => _kind; internal set => SetProperty(ref _kind, value ?? ""); }

    public bool IsPaired { get => _isPaired; internal set => SetProperty(ref _isPaired, value); }

    public bool IsConnected { get => _isConnected; internal set => SetProperty(ref _isConnected, value); }

    /// <summary>What the box is doing with it: pairing, connecting, removing,
    /// or empty.</summary>
    public string State { get => _state; internal set => SetProperty(ref _state, value ?? ""); }

    /// <summary>Why the last step failed, BlueZ's error name without its
    /// prefix (Device.rst 102-127), such as AuthenticationFailed, or
    /// empty.</summary>
    public string Problem { get => _problem; internal set => SetProperty(ref _problem, value ?? ""); }
}

/// <summary>A request of BlueZ's agent interface (Agent.rst): a code to
/// confirm, a PIN or a passkey to type, a pairing or a service to allow, or
/// a code to show while the other device takes it.</summary>
public sealed class BluetoothPrompt : ObservableObject
{
    internal BluetoothPrompt(string kind, string devicePath, string deviceName, string code)
    {
        Kind = kind;
        DevicePath = devicePath;
        DeviceName = deviceName ?? "";
        Code = code ?? "";
    }

    internal string DevicePath { get; }

    /// <summary>The request held for the page's answer, or null for a code
    /// the box shows, which is answered as it comes.</summary>
    internal MethodContext Context;

    /// <summary>confirm (RequestConfirmation), pin (RequestPinCode), passkey
    /// (RequestPasskey), authorize (RequestAuthorization), service
    /// (AuthorizeService), show-pin (DisplayPinCode) or show-passkey
    /// (DisplayPasskey).</summary>
    public string Kind { get; }

    public string DeviceName { get; }

    /// <summary>The six digits to confirm or show, zero-padded as Agent.rst
    /// asks, the PIN to show, or for service the service's UUID.</summary>
    public string Code { get; }
}

/// <summary>The box's side of BlueZ: one connection to the system bus, the
/// objects BlueZ holds, the box's calls on them, and the agent. Every change
/// to <see cref="BluetoothRoot"/> runs on the dispatcher: the connection is
/// opened there, so replies and signals come back there, and the agent's
/// calls and the changes of BlueZ's objects, which come on the connection's
/// own thread, are posted.</summary>
internal sealed class BoxBluetooth : IPathMethodHandler, IDisposable
{
    const string Bluez = "org.bluez";
    const string AdapterIface = "org.bluez.Adapter1";
    const string DeviceIface = "org.bluez.Device1";
    const string AgentIface = "org.bluez.Agent1";
    const string Props = "org.freedesktop.DBus.Properties";
    const string Objects = "org.freedesktop.DBus.ObjectManager";
    const string Rejected = "org.bluez.Error.Rejected";
    const string Canceled = "org.bluez.Error.Canceled";
    const string AgentPath = "/org/padforge/embedded/agent";

    // The capability Windows has: it shows a code and takes one typed
    // (AgentManager.rst, RegisterAgent).
    const string Capability = "KeyboardDisplay";

    static ReadOnlyMemory<byte> AgentXml { get; } =
        """
        <interface name="org.bluez.Agent1">
          <method name="Release"/>
          <method name="RequestPinCode"><arg direction="in" type="o"/><arg direction="out" type="s"/></method>
          <method name="DisplayPinCode"><arg direction="in" type="o"/><arg direction="in" type="s"/></method>
          <method name="RequestPasskey"><arg direction="in" type="o"/><arg direction="out" type="u"/></method>
          <method name="DisplayPasskey"><arg direction="in" type="o"/><arg direction="in" type="u"/><arg direction="in" type="q"/></method>
          <method name="RequestConfirmation"><arg direction="in" type="o"/><arg direction="in" type="u"/></method>
          <method name="RequestAuthorization"><arg direction="in" type="o"/></method>
          <method name="AuthorizeService"><arg direction="in" type="o"/><arg direction="in" type="s"/></method>
          <method name="Cancel"/>
        </interface>
        """u8.ToArray();

    readonly BluetoothRoot _root;
    readonly Action<Action> _post;
    readonly Dictionary<string, BluetoothDevice> _devices = new(StringComparer.Ordinal);
    DBusConnection _bus;
    string _adapter;
    int _seen;
    bool _wanted, _running, _discovering, _disposed;
    int _pauses;
    // The latest TakeAsync by number, and how many run.
    int _take, _taking;

    // The three signals of BlueZ's objects, as read off the bus.
    readonly record struct Added(string Path, Dictionary<string, Dictionary<string, VariantValue>> Ifaces);
    readonly record struct Gone(string Path, string[] Ifaces);
    readonly record struct Change(string Path, string Iface, Dictionary<string, VariantValue> Props);

    /// <param name="post">Runs work on the dispatcher, from any
    /// thread.</param>
    internal BoxBluetooth(BluetoothRoot root, Action<Action> post)
    {
        _root = root;
        _post = post;
    }

    public string Path => AgentPath;
    public bool HandlesChildPaths => false;

    /// <summary>Opens the connection, follows BlueZ's name and objects, and
    /// takes them now if BlueZ runs. Call it on the dispatcher.</summary>
    internal async Task StartAsync()
    {
        try
        {
            _bus = new DBusConnection(DBusAddress.System!);
            await _bus.ConnectAsync();
            _bus.AddMethodHandler(this);
            // BlueZ's name: a new owner is a bluetoothd that started, which
            // holds no agent, so its objects are taken and the agent
            // registered again. No owner is a bluetoothd that stopped.
            await _bus.AddMatchAsync<string>(
                new MatchRule { Type = MessageType.Signal, Sender = "org.freedesktop.DBus", Interface = "org.freedesktop.DBus", Member = "NameOwnerChanged", Arg0 = Bluez },
                (m, _) =>
                {
                    var r = m.GetBodyReader();
                    r.ReadString();
                    r.ReadString();
                    return r.ReadString();
                },
                n =>
                {
                    if (n.HasValue) _ = OwnerChangedAsync(n.Value);
                });
            await _bus.AddMatchAsync<Added>(
                new MatchRule { Type = MessageType.Signal, Sender = Bluez, Interface = Objects, Member = "InterfacesAdded" },
                (m, _) =>
                {
                    var r = m.GetBodyReader();
                    var path = r.ReadObjectPathAsString();
                    return new Added(path, ReadInterfaces(ref r));
                },
                n =>
                {
                    if (n.HasValue) OnAdded(n.Value.Path, n.Value.Ifaces);
                });
            await _bus.AddMatchAsync<Gone>(
                new MatchRule { Type = MessageType.Signal, Sender = Bluez, Interface = Objects, Member = "InterfacesRemoved" },
                (m, _) =>
                {
                    var r = m.GetBodyReader();
                    var path = r.ReadObjectPathAsString();
                    return new Gone(path, r.ReadArrayOfString());
                },
                n =>
                {
                    if (n.HasValue) OnRemoved(n.Value.Path, n.Value.Ifaces);
                });
            await _bus.AddMatchAsync<Change>(
                new MatchRule { Type = MessageType.Signal, Sender = Bluez, Interface = Props, Member = "PropertiesChanged", PathNamespace = "/org/bluez" },
                (m, _) =>
                {
                    var r = m.GetBodyReader();
                    var iface = r.ReadString();
                    return new Change(m.PathAsString ?? "", iface, r.ReadDictionaryOfStringToVariantValue());
                },
                n =>
                {
                    // On the connection's thread. A radio that searches hears
                    // every device nearby, and most of what changes is the
                    // strength of a signal.
                    if (n.HasValue && Wanted(n.Value.Iface, n.Value.Props)) _post(() => OnChanged(n.Value.Path, n.Value.Iface, n.Value.Props));
                    else if (n.IsCompletion) _post(() => Lost("the bus connection closed"));
                }, emitOnCapturedContext: false);
            await TakeAsync();
        }
        catch (Exception e)
        {
            Lost(Why(e));
        }
    }

    async Task OwnerChangedAsync(string owner)
    {
        if (_disposed) return;
        if (string.IsNullOrEmpty(owner))
        {
            Lost("bluetoothd stopped");
            return;
        }
        await TakeAsync();
    }

    /// <summary>BlueZ's objects (GetManagedObjects), the first adapter
    /// powered and pairable, and the agent registered as the default one,
    /// as Batocera's bind_adapter and register_agent do (617-634 and
    /// 648-654). An adapter that cannot be set up is let go, and taken again
    /// once it says that it is on (OnChanged). D-Bus starts bluetoothd for a
    /// call that finds none. The call for the objects asks it not to, because
    /// a bluetoothd that somebody stops says that its adapter goes just before
    /// it leaves the bus (src/main.c 1545 and 1558 at 5.82), and the call that
    /// follows would start it again.</summary>
    async Task TakeAsync()
    {
        int take = ++_take;
        _taking++;
        try
        {
            var objects = await _bus.CallMethodAsync(Call("/", Objects, "GetManagedObjects", MessageFlags.NoAutoStart), (m, _) =>
            {
                var r = m.GetBodyReader();
                var all = new Dictionary<string, Dictionary<string, Dictionary<string, VariantValue>>>(StringComparer.Ordinal);
                ArrayEnd end = r.ReadDictionaryStart();
                while (r.HasNext(end))
                {
                    var path = r.ReadObjectPathAsString();
                    all[path] = ReadInterfaces(ref r);
                }
                return all;
            });
            _adapter = objects.Where(o => o.Value.ContainsKey(AdapterIface)).Select(o => o.Key).OrderBy(p => p, StringComparer.Ordinal).FirstOrDefault();
            Clear();
            if (_adapter == null)
            {
                Lost("BlueZ has no adapter");
                return;
            }
            string radio = _adapter;
            var adapter = objects[radio][AdapterIface];
            AdapterChanged(adapter);
            foreach (var (path, ifaces) in objects)
                if (ifaces.TryGetValue(DeviceIface, out var props) && OnAdapter(path))
                    DeviceChanged(path, props);
            if (!Bool(adapter, "Powered")) await TurnOnAsync(radio, "Powered");
            if (!Bool(adapter, "Pairable")) await TurnOnAsync(radio, "Pairable");
            // It went meanwhile, and a later one is at work.
            if (take != _take) return;
            // A Low Energy pad a box held off as it ended (BoxLink.cs).
            foreach (var (path, ifaces) in objects)
                if (ifaces.TryGetValue(DeviceIface, out var props) && BoxLink.LeftBlocked(Bool(props, "Blocked"), Bool(props, "Paired"),
                    Bool(props, "Trusted"), props.TryGetValue("UUIDs", out var u) && u.Type == VariantValueType.Array ? u.GetArray<string>() : null))
                    await UnblockAsync(path);
            try
            {
                await _bus.CallMethodAsync(Call("/org/bluez", "org.bluez.AgentManager1", "RegisterAgent", "os", AgentPath, Capability));
            }
            catch (DBusErrorReplyException e) when (e.ErrorName == "org.bluez.Error.AlreadyExists")
            {
            }
            await _bus.CallMethodAsync(Call("/org/bluez", "org.bluez.AgentManager1", "RequestDefaultAgent", "o", AgentPath));
            _running = false;
            _root.IsAvailable = true;
            BoxCore.Line("bluetooth: up, the default agent, " + _root.Paired.Count + " paired");
            await ApplySearchAsync();
        }
        catch (Exception e)
        {
            // A later one has the adapter now.
            if (take != _take) return;
            _adapter = null;
            Lost(Why(e));
        }
        finally
        {
            _taking--;
        }
    }

    async Task UnblockAsync(string path)
    {
        try
        {
            await SetAsync(path, DeviceIface, "Blocked", false);
            BoxCore.Line("bluetooth: a Low Energy controller may connect again");
        }
        catch (DBusErrorReplyException e)
        {
            BoxCore.Line("bluetooth: Blocked off, " + Word(e.ErrorName));
        }
    }

    /// <summary>Turns one of the adapter's settings on. BlueZ powers an
    /// adapter itself as it starts (plugins/policy.c 898-899 at 5.82), and
    /// it answers Busy to a setting while it is changing it (src/adapter.c
    /// 3111-3115). A box that starts with BlueZ, or sees BlueZ start again,
    /// asks in that time, so it asks again until the change is done. BlueZ
    /// then answers a setting that is on with success (3122-3125).</summary>
    async Task TurnOnAsync(string adapter, string name)
    {
        for (int i = 0; ; i++)
        {
            try
            {
                await SetAsync(adapter, AdapterIface, name, true);
                return;
            }
            catch (DBusErrorReplyException e) when (e.ErrorName == "org.bluez.Error.Busy" && i < 40)
            {
                await Task.Delay(250);
            }
        }
    }

    void Lost(string why)
    {
        if (_disposed) return;
        if (_root.IsAvailable || _devices.Count > 0) BoxCore.Line("bluetooth: down, " + why);
        else BoxCore.Line("bluetooth: not up, " + why);
        _root.IsAvailable = false;
        _running = _discovering = false;
        ShowSearch();
        Clear();
        Close(Canceled);
    }

    void Clear()
    {
        _devices.Clear();
        _root.Found.Clear();
        _root.Paired.Clear();
    }

    bool OnAdapter(string path) => _adapter != null && path.StartsWith(_adapter + "/", StringComparison.Ordinal);

    void OnAdded(string path, Dictionary<string, Dictionary<string, VariantValue>> ifaces)
    {
        if (_disposed) return;
        if (ifaces.TryGetValue(DeviceIface, out var props) && OnAdapter(path)) DeviceChanged(path, props);
        else if (ifaces.ContainsKey(AdapterIface) && _adapter == null) _ = TakeAsync();
    }

    void OnRemoved(string path, string[] ifaces)
    {
        if (_disposed) return;
        if (ifaces.Contains(DeviceIface) && _devices.Remove(path, out var d))
        {
            _root.Found.Remove(d);
            _root.Paired.Remove(d);
            if (_root.Prompt is { } p && p.DevicePath == path) Close(Canceled);
        }
        else if (path == _adapter && ifaces.Contains(AdapterIface))
        {
            _adapter = null;
            Lost("the adapter went");
            // Another one may have been there all along.
            _ = TakeAsync();
        }
    }

    // What OnChanged, AdapterChanged and DeviceChanged read.
    static readonly string[] s_adapterReads = { "Powered", "Discovering" };
    static readonly string[] s_deviceReads = { "Name", "Icon", "Paired", "Connected", "Trusted", "Modalias" };

    /// <summary>Whether a change is one the box reads.</summary>
    static bool Wanted(string iface, Dictionary<string, VariantValue> changed)
        => Array.Exists(iface == DeviceIface ? s_deviceReads : iface == AdapterIface ? s_adapterReads : Array.Empty<string>(), changed.ContainsKey);

    void OnChanged(string path, string iface, Dictionary<string, VariantValue> changed)
    {
        if (_disposed) return;
        if (_adapter == null)
        {
            // One that could not be set up is on after all, as after rfkill.
            if (iface == AdapterIface && Bool(changed, "Powered") && _taking == 0) _ = TakeAsync();
            return;
        }
        if (iface == DeviceIface && OnAdapter(path)) DeviceChanged(path, changed);
        else if (iface == AdapterIface && path == _adapter) AdapterChanged(changed);
    }

    void AdapterChanged(Dictionary<string, VariantValue> props)
    {
        if (props.ContainsKey("Discovering")) _discovering = Bool(props, "Discovering");
        ShowSearch();
    }

    /// <summary>The page shows its own search alone. The radio also searches
    /// for the Bluetooth LE controllers the box reads itself (sdlble/bus.c),
    /// and says so in the same property.</summary>
    void ShowSearch() => _root.IsSearching = _running && _discovering;

    /// <summary>A device's properties, all or the ones that changed. RSSI and
    /// the advertising data change often while the radio searches, and a
    /// change of those alone does not come this far (Wanted).</summary>
    void DeviceChanged(string path, Dictionary<string, VariantValue> props)
    {
        if (!_devices.TryGetValue(path, out var d))
        {
            d = new BluetoothDevice(path, ++_seen);
            _devices[path] = d;
        }
        bool place = false;
        if (props.TryGetValue("Name", out var v) && v.Type == VariantValueType.String)
        {
            place |= d.Name != v.GetString();
            d.Name = v.GetString();
        }
        if (props.TryGetValue("Icon", out v) && v.Type == VariantValueType.String)
        {
            place |= d.Kind != v.GetString();
            d.Kind = v.GetString();
        }
        if (props.TryGetValue("Paired", out v) && v.Type == VariantValueType.Bool)
        {
            place |= d.IsPaired != v.GetBool();
            d.IsPaired = v.GetBool();
            if (d.IsPaired && _root.Prompt is { Context: null } shown && shown.DevicePath == path) Close(null);
        }
        if (props.TryGetValue("Connected", out v) && v.Type == VariantValueType.Bool) d.IsConnected = v.GetBool();
        if (props.TryGetValue("Trusted", out v) && v.Type == VariantValueType.Bool) d.Trusted = v.GetBool();
        if (props.TryGetValue("Modalias", out v) && v.Type == VariantValueType.String) d.Modalias = v.GetString();
        if (place || (!_root.Found.Contains(d) && !_root.Paired.Contains(d))) Place(d);
    }

    /// <summary>Puts a device in the list it belongs in: Paired when paired,
    /// Found when it has a name and is not paired, neither while it has no
    /// name, as the many devices that only advertise have none.</summary>
    void Place(BluetoothDevice d)
    {
        PlaceIn(_root.Paired, d, d.IsPaired, (a, b) =>
        {
            int c = string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
            return c != 0 ? c : a.Seen.CompareTo(b.Seen);
        });
        PlaceIn(_root.Found, d, !d.IsPaired && d.Name != "", (a, b) =>
        {
            int c = Input(b).CompareTo(Input(a));
            return c != 0 ? c : a.Seen.CompareTo(b.Seen);
        });
    }

    static bool Input(BluetoothDevice d) => d.Kind.StartsWith("input-", StringComparison.Ordinal);

    static void PlaceIn(ObservableCollection<BluetoothDevice> list, BluetoothDevice d, bool belongs, Comparison<BluetoothDevice> order)
    {
        int at = list.IndexOf(d);
        if (!belongs)
        {
            if (at >= 0) list.RemoveAt(at);
            return;
        }
        int to = 0;
        while (to < list.Count && (ReferenceEquals(list[to], d) || order(list[to], d) < 0)) to++;
        if (at >= 0 && at < to) to--;
        if (at == to) return;
        if (at >= 0) list.Move(at, to);
        else list.Insert(to, d);
    }

    // -- The page's calls --

    /// <summary>The page's search: it runs while the page shows the pairing
    /// part and stops when it closes or the last page goes. A connect pauses
    /// it, as Batocera's doConnect does (147-181).</summary>
    internal void Search(bool on)
    {
        _wanted = on;
        _ = ApplySearchAsync();
    }

    async Task ApplySearchAsync()
    {
        bool want = _wanted && _pauses == 0 && _adapter != null && !_disposed && _root.IsAvailable;
        if (want == _running) return;
        _running = want;
        try
        {
            await _bus.CallMethodAsync(Call(_adapter, AdapterIface, want ? "StartDiscovery" : "StopDiscovery"));
        }
        catch (DBusErrorReplyException e)
        {
            BoxCore.Line("bluetooth: " + (want ? "StartDiscovery" : "StopDiscovery") + " answered " + e.ErrorName);
            if (want) _running = false;
        }
        catch (Exception e)
        {
            BoxCore.Line("bluetooth: discovery, " + Why(e));
            if (want) _running = false;
        }
        // A search that joins one the radio already runs brings no signal.
        ShowSearch();
    }

    /// <summary>Pair, then trust, then connect (Batocera's connect_device and
    /// doPairing, 70-145). A device paired already goes on to trust and
    /// connect. Trust lets it reconnect with no question to the agent
    /// (Device.rst 235-240, AuthorizeService).</summary>
    internal async Task PairAsync(BluetoothDevice d)
    {
        if (!Ready(d)) return;
        d.Problem = "";
        d.State = "pairing";
        try
        {
            if (!d.IsPaired)
            {
                try
                {
                    await PairCallAsync(d);
                }
                catch (DBusErrorReplyException e) when (e.ErrorName == "org.bluez.Error.AlreadyExists")
                {
                }
            }
            if (!d.Trusted) await SetAsync(d.Path, DeviceIface, "Trusted", true);
            d.State = "connecting";
            await ConnectTriesAsync(d);
            BoxCore.Line("bluetooth: paired and connected");
        }
        catch (DBusErrorReplyException e)
        {
            d.Problem = Word(e.ErrorName);
            BoxCore.Line("bluetooth: " + (d.IsPaired ? "connect" : "pairing") + " failed, " + e.ErrorName);
        }
        catch (TimeoutException)
        {
            // BlueZ's name for it (src/device.c 3235-3238 at 5.82).
            d.Problem = "AuthenticationTimeout";
        }
        catch (Exception e)
        {
            d.Problem = "Failed";
            BoxCore.Line("bluetooth: pairing failed, " + Why(e));
        }
        finally
        {
            d.State = "";
        }
    }

    // A pairing that moves gives a sign sooner: a link has 20 s to come up
    // (HCI_LE_CONN_TIMEOUT and HCI_ACL_CONN_TIMEOUT, Linux 7.2-rc2,
    // include/net/bluetooth/hci.h 487-488) and a Low Energy pairing 30 s for
    // each step (SMP_TIMEOUT, net/bluetooth/smp.c 55).
    const int PairQuietMs = 35_000, CancelWaitMs = 5_000;

    /// <summary>Device1's Pair, which BlueZ answers when the pairing has
    /// ended. The kernel can leave one open for good, and BlueZ then gives it
    /// up after two minutes (src/adapter.c 80 and 8496-8503 at 5.82). Here it
    /// ends once <see cref="PairQuietMs"/> have gone by with no answer, no
    /// link that came or went and no request of the device open on the page.
    /// The box then cancels it, as the pairing script in BlueZ's test folder
    /// does after a minute, so another press starts anew.</summary>
    async Task PairCallAsync(BluetoothDevice d)
    {
        var pair = _bus.CallMethodAsync(Call(d.Path, DeviceIface, "Pair"));
        bool linked = d.IsConnected;
        long since = Environment.TickCount64;
        while (await Task.WhenAny(pair, Task.Delay(500)) != pair)
        {
            if (d.IsConnected != linked || _root.Prompt?.DevicePath == d.Path)
            {
                linked = d.IsConnected;
                since = Environment.TickCount64;
            }
            if (Environment.TickCount64 - since < PairQuietMs) continue;
            BoxCore.Line("bluetooth: pairing got no answer in " + PairQuietMs / 1000 + " s, canceled");
            // BlueZ answers the pairing as it takes the cancel
            // (src/device.c 3261-3281), and a BlueZ that hangs answers
            // neither.
            _ = LetGoAsync(pair);
            _ = LetGoAsync(_bus.CallMethodAsync(Call(d.Path, DeviceIface, "CancelPairing")));
            await Task.WhenAny(pair, Task.Delay(CancelWaitMs));
            if (!pair.IsCompletedSuccessfully) throw new TimeoutException();
        }
        await pair;
    }

    /// <summary>Takes a call's error where nobody waits for its
    /// answer.</summary>
    static async Task LetGoAsync(Task call)
    {
        try
        {
            await call;
        }
        catch (Exception)
        {
        }
    }

    /// <summary>Batocera's doConnect (147-181): the search waits, up to five
    /// tries a second apart, and the search goes on after.</summary>
    async Task ConnectTriesAsync(BluetoothDevice d)
    {
        _pauses++;
        await ApplySearchAsync();
        try
        {
            for (int i = 1; ; i++)
            {
                try
                {
                    await _bus.CallMethodAsync(Call(d.Path, DeviceIface, "Connect"));
                    return;
                }
                catch (DBusErrorReplyException e) when (e.ErrorName == "org.bluez.Error.AlreadyConnected")
                {
                    return;
                }
                catch (DBusErrorReplyException) when (i < 5 && !_disposed && _devices.ContainsKey(d.Path))
                {
                    await Task.Delay(1000);
                }
            }
        }
        finally
        {
            _pauses--;
            await ApplySearchAsync();
        }
    }

    /// <summary>Remove: the device, its pairing and its keys go
    /// (Adapter.rst, RemoveDevice), and InterfacesRemoved takes it off the
    /// lists.</summary>
    internal async Task RemoveAsync(BluetoothDevice d)
    {
        if (!Ready(d)) return;
        d.Problem = "";
        d.State = "removing";
        try
        {
            await _bus.CallMethodAsync(Call(_adapter, AdapterIface, "RemoveDevice", "o", d.Path));
            BoxCore.Line("bluetooth: removed a device");
        }
        catch (DBusErrorReplyException e)
        {
            d.Problem = Word(e.ErrorName);
            BoxCore.Line("bluetooth: remove failed, " + e.ErrorName);
        }
        finally
        {
            d.State = "";
        }
    }

    bool Ready(BluetoothDevice d)
        => !_disposed && _bus != null && _adapter != null && d != null && d.State == "" && _devices.TryGetValue(d.Path, out var known) && ReferenceEquals(known, d);

    /// <summary>The page's answer to the open request: yes, with the text
    /// typed for pin and passkey, or no. A request the box shows closes on
    /// either, as it was answered when it came.</summary>
    internal void Answer(BluetoothPrompt p, bool yes, string text)
    {
        if (p == null || !ReferenceEquals(_root.Prompt, p)) return;
        var c = p.Context;
        p.Context = null;
        _root.Prompt = null;
        if (c == null) return;
        using (c)
        {
            if (!yes)
            {
                c.ReplyError(Rejected, "The page rejected it.");
                return;
            }
            switch (p.Kind)
            {
                case "pin":
                    // A string of 1-16 characters (Agent.rst, RequestPinCode).
                    if (string.IsNullOrEmpty(text) || text.Length > 16)
                    {
                        c.ReplyError(Rejected, "No PIN.");
                        return;
                    }
                    var pin = c.CreateReplyWriter("s");
                    pin.WriteString(text);
                    c.Reply(pin.CreateMessage());
                    pin.Dispose();
                    return;
                case "passkey":
                    // A number 0-999999 (RequestPasskey).
                    if (!uint.TryParse(text, out var key) || key > 999999)
                    {
                        c.ReplyError(Rejected, "No passkey.");
                        return;
                    }
                    var passkey = c.CreateReplyWriter("u");
                    passkey.WriteUInt32(key);
                    c.Reply(passkey.CreateMessage());
                    passkey.Dispose();
                    return;
                default:
                    var empty = c.CreateReplyWriter(null);
                    c.Reply(empty.CreateMessage());
                    empty.Dispose();
                    return;
            }
        }
    }

    /// <summary>Closes the open request: a held one is answered with
    /// <paramref name="error"/>, a shown one just goes.</summary>
    void Close(string error)
    {
        if (_root.Prompt is not { } p) return;
        _root.Prompt = null;
        if (p.Context is not { } c) return;
        p.Context = null;
        using (c) c.ReplyError(error ?? Canceled, "Closed.");
    }

    // -- The agent (Agent.rst) --

    /// <summary>The agent's calls, which come on the connection's thread. A
    /// request for an answer is held for the page and posted to the
    /// dispatcher. BlueZ holds one request at a time and cancels it after
    /// 60 s with Cancel (src/agent.c 40, 307-321 and 344-350). A code to show
    /// is answered at once and shown until Cancel, or until the device is
    /// paired.</summary>
    public ValueTask HandleMethodAsync(MethodContext context)
    {
        if (context.IsDBusIntrospectRequest)
        {
            context.ReplyIntrospectXml([AgentXml]);
            return default;
        }
        var request = context.Request;
        if (request.InterfaceAsString != AgentIface)
        {
            context.ReplyUnknownMethodError();
            return default;
        }
        var r = request.GetBodyReader();
        switch ((request.MemberAsString, request.SignatureAsString))
        {
            case ("Release", ""):
                ReplyEmpty(context);
                _post(() =>
                {
                    Close(Canceled);
                    if (!_disposed) BoxCore.Line("bluetooth: BlueZ released the agent");
                });
                break;
            case ("Cancel", ""):
                ReplyEmpty(context);
                _post(() => Close(Canceled));
                break;
            case ("RequestPinCode", "o"):
                Hold(context, "pin", r.ReadObjectPathAsString(), null);
                break;
            case ("RequestPasskey", "o"):
                Hold(context, "passkey", r.ReadObjectPathAsString(), null);
                break;
            case ("RequestConfirmation", "ou"):
            {
                var path = r.ReadObjectPathAsString();
                Hold(context, "confirm", path, r.ReadUInt32().ToString("D6"));
                break;
            }
            case ("RequestAuthorization", "o"):
                Hold(context, "authorize", r.ReadObjectPathAsString(), null);
                break;
            case ("AuthorizeService", "os"):
            {
                var path = r.ReadObjectPathAsString();
                Hold(context, "service", path, r.ReadString());
                break;
            }
            case ("DisplayPinCode", "os"):
            {
                var path = r.ReadObjectPathAsString();
                var pin = r.ReadString();
                ReplyEmpty(context);
                _post(() => Show("show-pin", path, pin));
                break;
            }
            case ("DisplayPasskey", "ouq"):
            {
                var path = r.ReadObjectPathAsString();
                var key = r.ReadUInt32().ToString("D6");
                ReplyEmpty(context);
                _post(() => Show("show-passkey", path, key));
                break;
            }
            default:
                context.ReplyUnknownMethodError();
                break;
        }
        return default;
    }

    void Hold(MethodContext context, string kind, string devicePath, string code)
    {
        context.DisposesAsynchronously = true;
        _post(() =>
        {
            if (_disposed)
            {
                using (context) context.ReplyError(Canceled, "The box is stopping.");
                return;
            }
            // BlueZ asks this as such a controller is plugged in. A yes
            // makes the controller forget the console or the PC it belongs
            // to, and it could not connect here by radio either.
            if (kind == "service" && !BoxDs3Pairing.RadioTakesThem && _devices.TryGetValue(devicePath, out var d) && BoxDs3Pairing.PairsOnItsCable(d.Modalias))
            {
                using (context) context.ReplyError(Rejected, "It stays on its cable.");
                BoxCore.Line("bluetooth: a controller on its cable keeps the address it has");
                return;
            }
            // BlueZ holds one request at a time, so one still open was
            // dropped by BlueZ and is closed.
            Close(Canceled);
            _root.Prompt = new BluetoothPrompt(kind, devicePath, NameOf(devicePath), code) { Context = context };
        });
    }

    /// <summary>Shows a code. BlueZ asks for the same passkey again at each
    /// digit the other device types, and what shows then stays.</summary>
    void Show(string kind, string devicePath, string code)
    {
        if (_disposed) return;
        if (_root.Prompt is { Context: null } p && p.Kind == kind && p.DevicePath == devicePath && p.Code == code) return;
        Close(Canceled);
        _root.Prompt = new BluetoothPrompt(kind, devicePath, NameOf(devicePath), code);
    }

    string NameOf(string path) => _devices.TryGetValue(path, out var d) ? d.Name : "";

    static void ReplyEmpty(MethodContext context)
    {
        var w = context.CreateReplyWriter(null);
        context.Reply(w.CreateMessage());
        w.Dispose();
    }

    // -- Messages --

    MessageBuffer Call(string path, string iface, string member, MessageFlags flags = MessageFlags.None)
    {
        var w = _bus.GetMessageWriter();
        w.WriteMethodCallHeader(destination: Bluez, path: path, @interface: iface, member: member, flags: flags);
        var m = w.CreateMessage();
        w.Dispose();
        return m;
    }

    MessageBuffer Call(string path, string iface, string member, string signature, string objectPath)
    {
        var w = _bus.GetMessageWriter();
        w.WriteMethodCallHeader(destination: Bluez, path: path, @interface: iface, member: member, signature: signature);
        w.WriteObjectPath(objectPath);
        var m = w.CreateMessage();
        w.Dispose();
        return m;
    }

    MessageBuffer Call(string path, string iface, string member, string signature, string objectPath, string text)
    {
        var w = _bus.GetMessageWriter();
        w.WriteMethodCallHeader(destination: Bluez, path: path, @interface: iface, member: member, signature: signature);
        w.WriteObjectPath(objectPath);
        w.WriteString(text);
        var m = w.CreateMessage();
        w.Dispose();
        return m;
    }

    Task SetAsync(string path, string iface, string name, bool value)
    {
        var w = _bus.GetMessageWriter();
        w.WriteMethodCallHeader(destination: Bluez, path: path, @interface: Props, member: "Set", signature: "ssv");
        w.WriteString(iface);
        w.WriteString(name);
        w.WriteVariantBool(value);
        var m = w.CreateMessage();
        w.Dispose();
        return _bus.CallMethodAsync(m);
    }

    static Dictionary<string, Dictionary<string, VariantValue>> ReadInterfaces(ref Reader r)
    {
        var ifaces = new Dictionary<string, Dictionary<string, VariantValue>>(StringComparer.Ordinal);
        ArrayEnd end = r.ReadDictionaryStart();
        while (r.HasNext(end))
        {
            var name = r.ReadString();
            ifaces[name] = r.ReadDictionaryOfStringToVariantValue();
        }
        return ifaces;
    }

    static bool Bool(Dictionary<string, VariantValue> props, string name)
        => props.TryGetValue(name, out var v) && v.Type == VariantValueType.Bool && v.GetBool();

    /// <summary>BlueZ's error name without its prefix, such as
    /// AuthenticationFailed for org.bluez.Error.AuthenticationFailed.</summary>
    static string Word(string errorName)
    {
        if (string.IsNullOrEmpty(errorName)) return "Failed";
        int dot = errorName.LastIndexOf('.');
        return dot >= 0 ? errorName[(dot + 1)..] : errorName;
    }

    /// <summary>What went wrong, by type and D-Bus error name: an exception's
    /// message can carry an object path, which carries an address.</summary>
    static string Why(Exception e) => e is DBusErrorReplyException d ? d.ErrorName : e.GetType().Name;

    /// <summary>Closes the open request and the connection. BlueZ drops the
    /// agent and stops a search the box started when the box's name goes
    /// from the bus. Call it on the dispatcher.</summary>
    public void Dispose()
    {
        if (_disposed) return;
        Close(Canceled);
        _disposed = true;
        _root.IsAvailable = false;
        _bus?.Dispose();
    }
}
