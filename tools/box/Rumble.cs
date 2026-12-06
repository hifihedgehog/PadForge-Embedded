using HIDMaestro;
using HIDMaestro.Internal;

namespace BoxBridge;

/// <summary>The motor speeds a host's output asks for, decided by PadForge's
/// rules (PadForge.App/Common/Input/HMaestroVirtualController.cs): the
/// decoded leftMotor and rightMotor pair (lines 1786-1876), trusted on a Sony
/// profile only behind its validity gate and taken as a stop when a
/// DualSense frame clears every rumble bit, the DualShock 3 pair (1881-1888),
/// and the XInput SET_STATE packet's bytes 2 and 3 (1971 on). The helpers
/// are PadForge's (lines 2275-2340). Speeds are 0 to 65535, a byte times
/// 257, as PadForge writes them.</summary>
sealed class RumbleDecoder
{
    const ushort SonyVid = 0x054C, DualSensePid = 0x0CE6, DualSenseEdgePid = 0x0DF2;

    readonly ushort _vendorId;
    readonly bool _dualSense;
    readonly int _declaredSize;

    /// <summary>Raised with the large and small motor speeds.</summary>
    public event Action<ushort, ushort>? Motors;

    public RumbleDecoder(ControllerProfile profile)
    {
        _vendorId = profile.VendorId;
        _dualSense = profile.VendorId == SonyVid && (profile.ProductId == DualSensePid || profile.ProductId == DualSenseEdgePid);
        _declaredSize = profile.ExtendedOutputReport?.Size ?? -1;
    }

    public void OnDecoded(HMOutputDecodedEventArgs e)
    {
        int raw = e.RawBytes.Length;
        if (e.Fields.TryGetValue("leftMotor", out var l) && l is byte left
            && e.Fields.TryGetValue("rightMotor", out var r) && r is byte right)
        {
            byte mask = _dualSense ? (byte)0x03 : (byte)0x01;
            e.Fields.TryGetValue("validFlag0", out var vf0);
            object? vf2 = null;
            if (_dualSense) e.Fields.TryGetValue("validFlag2", out vf2);
            bool frameValid = SonyFrameValid(raw, _declaredSize, e.CrcValid);
            bool motorsValid = frameValid && SonyRumbleClaimed(vf0, mask, vf2);
            bool release = _dualSense && frameValid && !motorsValid;
            if (_vendorId != SonyVid || motorsValid || release)
                Motors?.Invoke((ushort)((release ? 0 : left) * 257), (ushort)((release ? 0 : right) * 257));
            return;
        }
        if (_declaredSize > 0 && raw >= _declaredSize
            && e.Fields.TryGetValue("leftMotorForce", out var f) && f is byte force
            && e.Fields.TryGetValue("rightMotorOn", out var o) && o is byte on)
            Motors?.Invoke((ushort)(force * 257), on != 0 ? ushort.MaxValue : (ushort)0);
    }

    public void OnPacket(HMOutputPacket packet)
    {
        // IOCTL_XUSB_SET_STATE: device index, LED state, left motor, right
        // motor, flags (OpenXInput InSetState_t). A USB/IP XUSB or GIP pad's
        // rumble reaches the ring in this form (UsbipEmulatedDevice
        // ApplyOutputRule).
        var data = packet.Data.Span;
        if (packet.Source == HMOutputSource.XInput && data.Length >= 4)
            Motors?.Invoke((ushort)(data[2] * 257), (ushort)(data[3] * 257));
    }

    static bool SonyFrameValid(int rawByteCount, int declaredSize, bool crcValid)
        => declaredSize > 0 && rawByteCount >= declaredSize && crcValid;

    static bool SonyRumbleClaimed(object? validFlag0, byte motorMask, object? validFlag2)
        => (validFlag0 is byte vf && (vf & motorMask) != 0)
        || (validFlag2 is byte vf2 && (vf2 & 0x04) != 0);
}
