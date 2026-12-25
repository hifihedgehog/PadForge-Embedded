// PadForge's Pair dialog (PairDevice.cs), which the box opens while the
// Devices page's Pair holds the box's Pair dialog open
// (PageRoot.Bluetooth.cs), and which the page shows as that dialog's
// PadForge families.
using System;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    PairDeviceDialog _pairDevice;

    /// <summary>PadForge's Pair dialog while the box's Pair dialog is open,
    /// or null.</summary>
    public PairDeviceDialog PairDevice
    {
        get => _pairDevice;
        private set
        {
            if (ReferenceEquals(_pairDevice, value)) return;
            _pairDevice = value;
            Raise(nameof(PairDevice));
        }
    }

    BluetoothPrompt _pairQuestion;

    /// <summary>BlueZ's question to allow a pad on its cable, the sixaxis
    /// plugin's request for the HID service as the pad is plugged in
    /// (sixaxis.c 372-374), while PadForge's dialog shows the DualShock 3
    /// or the Move family. That family's Pair answers it (AllowCable), as
    /// PadForge's Pair writes the pad itself on Windows (RunPairingCore
    /// 608-657), so the page leaves the question undrawn and the dialog
    /// stays on top. Null otherwise.</summary>
    public BluetoothPrompt PairQuestion
    {
        get => _pairQuestion;
        private set
        {
            if (ReferenceEquals(_pairQuestion, value)) return;
            _pairQuestion = value;
            Raise(nameof(PairQuestion));
        }
    }

    /// <summary>Names the question again as the request, the dialog or its
    /// family changes. A question the dialog held that BlueZ still holds
    /// once the dialog has closed or shows another family is answered no:
    /// PadForge writes nothing to a pad unless Pair is pressed, and BlueZ's
    /// plugin drops the pad it made for the question on a no
    /// (sixaxis.c 266-320).</summary>
    void FollowPairQuestion()
    {
        var was = _pairQuestion;
        PairQuestion = Bluetooth.Prompt is { Kind: "service" } p
            && string.Equals(p.Code, PairBus.HidUuid, StringComparison.OrdinalIgnoreCase)
            && _pairDevice is { Shut: false, BoxFamily: false, Family: 1 or 2 }
            ? p : null;
        if (was != null && _pairQuestion == null && ReferenceEquals(Bluetooth.Prompt, was))
        {
            BoxCore.Line("pair: the cable question went unanswered by Pair, answered no");
            _bluetooth?.Answer(was, false, null);
        }
    }

    /// <summary>Follows the box's Pair dialog from the constructor: as it
    /// opens, PadForge's dialog is made as MainWindow makes it
    /// (MainWindow.xaml.cs 1016), and as it closes by another way, such
    /// as the box's Cancel, PadForge's closes too.</summary>
    void StartPairDevice()
    {
        BoxDs3Pairing.AllowCable = AllowCable;
        Bluetooth.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(BluetoothRoot.Prompt)) FollowPairQuestion();
            if (e.PropertyName != nameof(BluetoothRoot.PairOpen)) return;
            if (Bluetooth.PairOpen) OpenPairDevice();
            else if (_pairDevice is { Shut: false } d) d.Close();
        };
    }

    void OpenPairDevice()
    {
        if (_pairDevice != null) return;
        var d = new PairDeviceDialog(_main.Settings);
        // The lines after ShowDialog (MainWindow.xaml.cs 1018-1029): a Wii
        // pairing that landed has SDL open the remote again, then the box's
        // Pair dialog closes, which reads the device list again
        // (ClosePair).
        d.Closed += (_, _) =>
        {
            d.Shut = true;
            d.StopFollowing();
            if (ReferenceEquals(_pairDevice, d)) PairDevice = null;
            FollowPairQuestion();
            if (d.PairedWii) _core.Input?.RescanWiiControllers();
            ClosePair();
        };
        d.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName is nameof(PairDeviceDialog.BoxFamily) or nameof(PairDeviceDialog.Family)) FollowPairQuestion();
        };
        d.ShowAsDialog();
        d.StartFollowing();
        PairDevice = d;
        FollowPairQuestion();
    }

    /// <summary>The DualShock 3 family's write (BoxDs3Pairing.Sixaxis): BlueZ's
    /// sixaxis plugin asks the agent to allow the pad on its cable, for the
    /// HID service, as the pad is plugged in (sixaxis.c 372-374), and the
    /// box's agent holds the question for the page (BoxBluetooth.cs,
    /// AuthorizeService). Pair answers it yes. Called from the pairing's
    /// worker thread, it answers on the dispatcher and waits up to 2 s for
    /// that.</summary>
    bool AllowCable(byte[] pad)
    {
        string tail = "/dev_" + string.Join("_", Array.ConvertAll(pad, b => b.ToString("X2")));
        var done = new System.Threading.Tasks.TaskCompletionSource<bool>();
        _core.Post(() =>
        {
            bool held = Bluetooth.Prompt is { Kind: "service" } p
                && p.DevicePath.EndsWith(tail, StringComparison.Ordinal)
                && string.Equals(p.Code, PairBus.HidUuid, StringComparison.OrdinalIgnoreCase);
            if (held) _bluetooth?.Answer(Bluetooth.Prompt, true, null);
            done.TrySetResult(held);
        });
        return done.Task.Wait(2000) && done.Task.Result;
    }

    partial void ConfigurePairDevice(GraphWriter gw)
    {
        gw.Only[typeof(PairDeviceDialog)] = PairDeviceDialog.PageMembers;
        // A pick in the family list. arg: {"index": -1 for the box's
        // family, 0 Wii, 1 DualShock 3, 2 Move and Navigation, 3 Serial
        // Controller, 4 DJI}.
        Add(gw, typeof(PairDeviceDialog), "PickFamily", (o, a, _) =>
            ((PairDeviceDialog)o).PickFamily(a.ValueKind == System.Text.Json.JsonValueKind.Object
                && a.TryGetProperty("index", out var i) && i.TryGetInt32(out int n) ? n : int.MinValue));
        // Pair (42-44). No arg.
        Add(gw, typeof(PairDeviceDialog), "Pair_Click", (o, _, _) => ((PairDeviceDialog)o).PressPair());
        // Cancel or Done (39-41), and Escape. No arg.
        Add(gw, typeof(PairDeviceDialog), "Dismiss_Click", (o, _, _) => ((PairDeviceDialog)o).PressDismiss());
        // The family's reset (61). arg: {"tag": "Family"}. The serial port's
        // and its controller's (107 and 115). arg: {"tag": "SerialPort"} or
        // {"tag": "SerialController"}. The DJI address's (128). arg:
        // {"tag": "DjiAddress"}.
        Add(gw, typeof(PairDeviceDialog), "ResetSetting_Click", (o, a, _) =>
            ((PairDeviceDialog)o).PressReset(StringOf(a, "tag")));
        // The serial port list opened (105). No arg.
        Add(gw, typeof(PairDeviceDialog), "PortCombo_DropDownOpened", (o, _, _) => ((PairDeviceDialog)o).OpenPorts());
        // A pick in it. arg: {"name": a line of SerialPorts}.
        Add(gw, typeof(PairDeviceDialog), "PickPort", (o, a, _) => ((PairDeviceDialog)o).PickPort(StringOf(a, "name")));
        // A pick in the controller list. arg: {"index": a line of SerialNames}.
        Add(gw, typeof(PairDeviceDialog), "PickController", (o, a, _) =>
            ((PairDeviceDialog)o).PickController(a.ValueKind == System.Text.Json.JsonValueKind.Object
                && a.TryGetProperty("index", out var i) && i.TryGetInt32(out int n) ? n : -1));
        // An added serial controller's Remove (184-186). arg: {"tag": its
        // line of SerialAddedNames}.
        Add(gw, typeof(PairDeviceDialog), "SerialRemove_Click", (o, a, _) =>
            ((PairDeviceDialog)o).PressSerialRemove(StringOf(a, "tag")));
        // An added DJI remote's Remove (212-214). arg: {"tag": its address}.
        // The page sets DjiAddressText as the focus leaves the address box.
        Add(gw, typeof(PairDeviceDialog), "DjiRemove_Click", (o, a, _) =>
            ((PairDeviceDialog)o).PressDjiRemove(StringOf(a, "tag")));
    }
}
