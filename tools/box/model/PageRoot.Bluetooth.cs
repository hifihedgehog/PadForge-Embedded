// The box's Bluetooth, which the page drives in place of Windows' Bluetooth
// settings (BoxBluetooth.cs): the search, pairing, connecting and removing a
// device, and the agent's requests.
using BoxModel.Channel;

namespace BoxModel;

public sealed partial class PageRoot
{
    BoxBluetooth _bluetooth;

    /// <summary>The box's Bluetooth as the page reads it.</summary>
    public BluetoothRoot Bluetooth { get; } = new();

    /// <summary>Opens the box's side of BlueZ on the dispatcher, from the
    /// constructor. A box with no BlueZ says so in its log, and the page
    /// reads IsAvailable false.</summary>
    void StartBluetooth()
    {
        _bluetooth = new BoxBluetooth(Bluetooth, work => _core.Post(work));
        _ = _bluetooth.StartAsync();
    }

    /// <summary>Closes it as the box stops. Call it on the
    /// dispatcher.</summary>
    internal void StopBluetooth() => _bluetooth?.Dispose();

    partial void ConfigureBluetooth(GraphWriter gw)
    {
        gw.Only[typeof(BluetoothRoot)] = new[] { "IsAvailable", "IsPowered", "IsSearching", "Found", "Paired", "Prompt" };
        gw.Only[typeof(BluetoothDevice)] = new[] { "Name", "Kind", "IsPaired", "IsConnected", "State", "Problem" };
        gw.Only[typeof(BluetoothPrompt)] = new[] { "Kind", "DeviceName", "Code", "Entered" };
        // The search, while the page shows the pairing part. arg: true to
        // search, false to stop.
        Add(gw, typeof(BluetoothRoot), "Search", (_, a, _) => _bluetooth?.Search(a.ValueKind == System.Text.Json.JsonValueKind.True));
        // A found device's Pair, which pairs, trusts and connects it. No
        // arg.
        Add(gw, typeof(BluetoothDevice), "Pair", (o, _, _) => _ = _bluetooth?.PairAsync((BluetoothDevice)o));
        // A paired device's Connect, Disconnect and Remove. No arg.
        Add(gw, typeof(BluetoothDevice), "Connect", (o, _, _) => _ = _bluetooth?.ConnectAsync((BluetoothDevice)o));
        Add(gw, typeof(BluetoothDevice), "Disconnect", (o, _, _) => _ = _bluetooth?.DisconnectAsync((BluetoothDevice)o));
        Add(gw, typeof(BluetoothDevice), "Remove", (o, _, _) => _ = _bluetooth?.RemoveAsync((BluetoothDevice)o));
        // The agent's request: yes, no, or a PIN or passkey typed. Submit's
        // arg: {"text": what was typed}. The others take none.
        Add(gw, typeof(BluetoothPrompt), "Accept", (o, _, _) => _bluetooth?.Answer((BluetoothPrompt)o, true, null));
        Add(gw, typeof(BluetoothPrompt), "Reject", (o, _, _) => _bluetooth?.Answer((BluetoothPrompt)o, false, null));
        Add(gw, typeof(BluetoothPrompt), "Submit", (o, a, _) => _bluetooth?.Answer((BluetoothPrompt)o, true, StringOf(a, "text")));
    }
}
