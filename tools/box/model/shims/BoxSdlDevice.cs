using PadForge.Engine;

// SDL's device as the box opens it. PadForge gives a pad's row its voice
// phrases when PadForge reads the pad's own microphone, and it tells a
// DualShock 4 on Bluetooth by the service class in its Windows path
// (UserDevice.HasVoicePhrases, UserDevice.cs 446-450), which a hidraw path has
// not. That property lives in the Engine, which the box takes compiled. It
// asks the record's device first (ISdlInputDevice.OwnerHasVoicePhrases,
// 116-117), as it does for a Remote Link copy, so the box answers there from
// the node's own bus. The three places that open an SDL device make this one
// (model/lines.json: InputManager.Step1.UpdateDevices.cs 413,
// InputManager.BlissBox.cs 202 and InputManager.ControllerDatabase.cs 250).
namespace PadForge.Common.Input
{
    internal sealed class BoxSdlDevice : SdlDeviceWrapper, ISdlInputDevice
    {
        // The answer holds for as long as the device is open: a wrapper opens
        // one node, and the bus of a node does not change. A node that cannot
        // be read, since the pad has just left, is asked again.
        private bool? _onBluetooth;

        /// <summary>For a DualShock 4 on a hidraw node, whether it is on
        /// Bluetooth while PadForge reads that microphone at all, the record's
        /// own two conditions. Null for every other device, which leaves the
        /// answer to the record.</summary>
        bool? ISdlInputDevice.OwnerHasVoicePhrases
        {
            get
            {
                if (VendorId != 0x054C || ProductId is not (0x05C4 or 0x09CC)) return null;
                _onBluetooth ??= BoundaryHidWrite.BusOf(DevicePath) is int bus ? bus == BoundaryHidWrite.BUS_BLUETOOTH : null;
                return _onBluetooth is bool bluetooth ? bluetooth && AudioPassthroughService.EnableDs4BtMic : null;
            }
        }
    }
}
