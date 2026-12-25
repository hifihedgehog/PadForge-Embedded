using System;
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
// A game's packets for a DualSense ask the bus as well, each of them
// (DualSensePassthroughDispatcher.cs 1368 at b09a9a31c), and get the same kept answer.
namespace PadForge.Common.Input
{
    internal sealed class BoxSdlDevice : SdlDeviceWrapper, ISdlInputDevice
    {
        // The answer holds for as long as the device is open: a wrapper opens
        // one node, and the bus of a node does not change. A node that cannot
        // be read, since the pad has just left, is asked again.
        // Held as one int, since several threads ask: 0 not read, 1 another
        // link, 2 Bluetooth.
        private int _link;

        /// <summary>Whether the open device is on Bluetooth, or null when its
        /// node cannot be read.</summary>
        internal bool? OnBluetooth
        {
            get
            {
                if (_link == 0 && BoundaryHidWrite.BusOf(DevicePath) is int bus)
                    _link = bus == BoundaryHidWrite.BUS_BLUETOOTH ? 2 : 1;
                int link = _link;
                return link == 0 ? null : link == 2;
            }
        }

        /// <summary>The product by which PadForge looks for the row of a
        /// controller it has not met (FindOrCreateUserDevice). It takes the first
        /// row of that product that is offline, with all that is assigned to it,
        /// since nobody knows which of two equal controllers they took out of the
        /// drawer. A controller that came by itself may be a neighbor's, so it
        /// names no product. Its own row is found by the address of its radio,
        /// and a new one has nothing assigned.</summary>
        internal Guid RowProduct
            => InputManager.CameByItself(DevicePath, VendorId, ProductId) ? Guid.Empty : ProductGuid;

        /// <summary>For a DualShock 4 on a hidraw node, whether it is on
        /// Bluetooth while PadForge reads that microphone at all, the record's
        /// own two conditions. Null for every other device, which leaves the
        /// answer to the record.</summary>
        bool? ISdlInputDevice.OwnerHasVoicePhrases
        {
            get
            {
                if (VendorId != 0x054C || ProductId is not (0x05C4 or 0x09CC)) return null;
                return OnBluetooth is bool blue ? blue && AudioPassthroughService.EnableDs4BtMic : null;
            }
        }
    }
}
