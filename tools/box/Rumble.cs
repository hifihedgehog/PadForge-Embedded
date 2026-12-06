using HIDMaestro;
using HIDMaestro.Internal;

namespace BoxBridge;

/// <summary>The motor speeds a host's output asks for, decided by PadForge's
/// rules (PadForge.App/Common/Input/HMaestroVirtualController.cs): the
/// decoded leftMotor and rightMotor pair (lines 1786-1876), trusted on a Sony
/// profile only behind its validity gate and taken as a stop when a
/// DualSense frame clears every rumble bit, the DualShock 3 pair (1881-1888),
/// the XInput SET_STATE packet's bytes 2 and 3 unless it only sets the LED
/// (1971-2026), a Steam Deck's feature commands 0xEB, 0xEA and 0x8F
/// (2028-2120), and an Xbox profile's HID output report, short with trigger
/// motors or long with the motors at bytes 5 and 6 (2122-2166). The helpers
/// are PadForge's (lines 2275-2340, HMaestroProfileCatalog.IsXboxProfile and
/// HMaestroVirtualController.DecodesDeckFeatureFeedback). Speeds are 0 to
/// 65535, a byte times 257, or a percent times 655, as PadForge writes them.</summary>
sealed class RumbleDecoder
{
    const ushort SonyVid = 0x054C, DualSensePid = 0x0CE6, DualSenseEdgePid = 0x0DF2;

    readonly ushort _vendorId;
    readonly bool _dualSense;
    readonly int _declaredSize;
    readonly bool _xbox;
    readonly bool _deck;
    // Stamped by every Steam Deck command taken, so a pulse train's stop
    // only lands while no newer command came (lines 2079-2091).
    long _generation;

    /// <summary>Raised with the large and small motor speeds.</summary>
    public event Action<ushort, ushort>? Motors;

    /// <summary>Raised with the left and right trigger motor speeds.</summary>
    public event Action<ushort, ushort>? Triggers;

    public RumbleDecoder(ControllerProfile profile)
    {
        _vendorId = profile.VendorId;
        _dualSense = profile.VendorId == SonyVid && (profile.ProductId == DualSensePid || profile.ProductId == DualSenseEdgePid);
        _declaredSize = profile.ExtendedOutputReport?.Size ?? -1;
        _xbox = (profile.Vendor ?? "").StartsWith("Microsoft", StringComparison.OrdinalIgnoreCase)
                && (Contains(profile.Name, "Xbox") || Contains(profile.Id, "xbox"));
        _deck = string.Equals(profile.Id, "steam-deck-composite", StringComparison.OrdinalIgnoreCase);
    }

    static bool Contains(string? s, string token) =>
        !string.IsNullOrEmpty(s) && s.Contains(token, StringComparison.OrdinalIgnoreCase);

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
        var data = packet.Data.Span;
        // IOCTL_XUSB_SET_STATE: device index, LED state, left motor, right
        // motor, flags (OpenXInput InSetState_t), flag 0x01 the LED and 0x02
        // the vibration. A USB/IP XUSB pad's rumble reaches the ring in this
        // form (UsbipEmulatedDevice ApplyOutputRule). A five-byte write that
        // sets only the LED is no motor frame, and this wire has no trigger
        // motors, so a vibration write stops them.
        if (packet.Source == HMOutputSource.XInput && data.Length >= 5)
        {
            if (data.Length == 5 && (data[4] & 0x02) == 0 && (data[4] & 0x01) != 0) return;
            Motors?.Invoke((ushort)(data[2] * 257), (ushort)(data[3] * 257));
            Triggers?.Invoke(0, 0);
            return;
        }
        // A Steam Deck's vendor feature commands, the command byte first:
        // 0xEB the motors as 16-bit speeds at bytes 5 and 7, 0xEA a haptic
        // whose strength is byte 4 plus eight times the signed byte 5, 0x8F
        // a pulse train of a period (bytes 5-6) and a count (bytes 7-8) that
        // stops when it has run.
        if (packet.Source == HMOutputSource.HidFeature && _deck && data.Length >= 1)
        {
            switch (data[0])
            {
                case 0xEB when data.Length >= 9:
                    Interlocked.Increment(ref _generation);
                    Motors?.Invoke((ushort)(data[5] | data[6] << 8), (ushort)(data[7] | data[8] << 8));
                    return;
                case 0xEA when data.Length >= 6:
                {
                    int v = data[4] + unchecked((sbyte)data[5]) * 8;
                    ushort mag = (ushort)(Math.Clamp(v, 0, 255) * 257);
                    Interlocked.Increment(ref _generation);
                    Motors?.Invoke(mag, mag);
                    return;
                }
                case 0x8F when data.Length >= 10:
                {
                    ushort period = (ushort)(data[5] | data[6] << 8);
                    ushort count = (ushort)(data[7] | data[8] << 8);
                    ushort mag = (ushort)(Math.Min(255, count * 16 + data[9]) * 257);
                    Motors?.Invoke(mag, mag);
                    long mine = Interlocked.Increment(ref _generation);
                    int ms = Math.Max(1, (int)Math.Ceiling(period * (long)count / 1000.0));
                    _ = Task.Delay(ms).ContinueWith(_ =>
                    {
                        if (Interlocked.Read(ref _generation) == mine) Motors?.Invoke(0, 0);
                    });
                    return;
                }
            }
            return;
        }
        // An Xbox pad's HID output report. Short: the trigger motors, the
        // motors, duration, delay and loop, each motor 0 to 100, as SDL's
        // Xbox One driver writes it after its two-byte header. Long: the
        // motors at bytes 5 and 6.
        if (_xbox && packet.Source == HMOutputSource.HidOutput && data.Length >= 4)
        {
            if (data.Length < 8)
            {
                Motors?.Invoke((ushort)(data[2] * 655), (ushort)(data[3] * 655));
                Triggers?.Invoke((ushort)(data[0] * 655), (ushort)(data[1] * 655));
            }
            else
                Motors?.Invoke((ushort)(data[5] * 257), (ushort)(data[6] * 257));
        }
    }

    static bool SonyFrameValid(int rawByteCount, int declaredSize, bool crcValid)
        => declaredSize > 0 && rawByteCount >= declaredSize && crcValid;

    static bool SonyRumbleClaimed(object? validFlag0, byte motorMask, object? validFlag2)
        => (validFlag0 is byte vf && (vf & motorMask) != 0)
        || (validFlag2 is byte vf2 && (vf2 & 0x04) != 0);
}
