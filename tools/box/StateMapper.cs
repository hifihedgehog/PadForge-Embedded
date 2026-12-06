using HIDMaestro;

namespace BoxBridge;

/// <summary>One reading of the input controller in SDL's gamepad terms:
/// sticks -32768 to 32767 with down positive, triggers 0 to 32767, and one bit
/// per SDL_GamepadButton (SDL3/SDL_gamepad.h).</summary>
struct PadInput
{
    public short LeftX, LeftY, RightX, RightY, LeftTrigger, RightTrigger;
    public uint Buttons;
    /// <summary>True when SDL calls the input an Xbox pad, whose MISC1 is
    /// its Share button. On other pads MISC1 is a microphone or capture
    /// button.</summary>
    public bool XboxMisc1;
}

/// <summary>A reading as one datagram from the feed to the identity: 'P', a
/// flags byte (1 for XboxMisc1), the six analog values in PadInput's order as
/// little-endian int16, and the buttons as a little-endian uint32.</summary>
static class PadWire
{
    public const int Size = 18;

    public static void Write(in PadInput p, Span<byte> b)
    {
        b[0] = (byte)'P';
        b[1] = (byte)(p.XboxMisc1 ? 1 : 0);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[2..], p.LeftX);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[4..], p.LeftY);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[6..], p.RightX);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[8..], p.RightY);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[10..], p.LeftTrigger);
        System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(b[12..], p.RightTrigger);
        System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(b[14..], p.Buttons);
    }

    public static bool TryRead(ReadOnlySpan<byte> b, out PadInput p)
    {
        p = default;
        if (b.Length != Size || b[0] != (byte)'P') return false;
        p.XboxMisc1 = (b[1] & 1) != 0;
        p.LeftX = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[2..]);
        p.LeftY = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[4..]);
        p.RightX = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[6..]);
        p.RightY = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[8..]);
        p.LeftTrigger = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[10..]);
        p.RightTrigger = System.Buffers.Binary.BinaryPrimitives.ReadInt16LittleEndian(b[12..]);
        p.Buttons = System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(b[14..]);
        return true;
    }
}

/// <summary>SDL_GamepadButton values, as SDL3/SDL_gamepad.h numbers them.</summary>
static class SdlButton
{
    public const int South = 0, East = 1, West = 2, North = 3, Back = 4, Guide = 5, Start = 6,
        LeftStick = 7, RightStick = 8, LeftShoulder = 9, RightShoulder = 10,
        DpadUp = 11, DpadDown = 12, DpadLeft = 13, DpadRight = 14, Misc1 = 15,
        RightPaddle1 = 16, LeftPaddle1 = 17, RightPaddle2 = 18, LeftPaddle2 = 19,
        Touchpad = 20, Misc2 = 21, Count = 26;
}

/// <summary>Turns a reading into the HMGamepadState HIDMaestro encodes, by
/// PadForge's rules (PadForge.App/Common/Input/HMaestroVirtualController.cs):
/// each of the six analog slots goes to the axis the profile's axis map names
/// for its role, else the profile's own stick axes, else the XInput convention
/// (constructor, lines 330-377). A trigger never lands on an axis a stick holds
/// (HeldByStick). A trigger is also written to the profile's own trigger field
/// when that differs (lines 404-410). Every axis the profile declares starts at
/// rest: 0 for a trigger, 0.5 for anything else (lines 418-427). Values are
/// 0 to 1, sticks 0.5 at center with down as 1 (lines 1021-1052).</summary>
sealed class StateMapper
{
    readonly HMProfile _profile;
    readonly HMAxis _lx, _ly, _rx, _ry, _lt, _rt, _ltField, _rtField;
    readonly Dictionary<HMAxis, float> _axes = new();

    public StateMapper(HMProfile profile)
    {
        _profile = profile;
        var axisMap = profile.AxisMap;
        HMAxis ByRole(string role, HMAxis fallback)
        {
            if (axisMap == null) return fallback;
            foreach (var kv in axisMap)
            {
                if (!string.Equals(kv.Value, role, StringComparison.OrdinalIgnoreCase)) continue;
                string hex = kv.Key ?? "";
                if (hex.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) hex = hex[2..];
                if (!int.TryParse(hex, System.Globalization.NumberStyles.HexNumber,
                        System.Globalization.CultureInfo.InvariantCulture, out int code)) continue;
                if (code <= 0xFF) code |= 0x0100;
                return (HMAxis)code;
            }
            return fallback;
        }
        var sticks = profile.Sticks;
        HMAxis Stick(int stick, bool y, HMAxis convention)
        {
            if (sticks == null || stick >= sticks.Count) return convention;
            return y ? sticks[stick].YAxis : sticks[stick].XAxis;
        }
        _lx = ByRole("leftStickX", Stick(0, false, HMAxis.X));
        _ly = ByRole("leftStickY", Stick(0, true, HMAxis.Y));
        _rx = ByRole("rightStickX", Stick(1, false, HMAxis.Rx));
        _ry = ByRole("rightStickY", Stick(1, true, HMAxis.Ry));
        _lt = ByRole("leftTrigger", HMAxis.Z);
        _rt = ByRole("rightTrigger", HMAxis.Rz);
        if (HeldByStick(_lt)) _lt = HMAxis.None;
        if (HeldByStick(_rt)) _rt = HMAxis.None;
        var triggers = profile.Triggers;
        _ltField = triggers != null && triggers.Count > 0 ? triggers[0].Axis : HMAxis.None;
        _rtField = triggers != null && triggers.Count > 1 ? triggers[1].Axis : HMAxis.None;
        if (_ltField == _lt || HeldByStick(_ltField)) _ltField = HMAxis.None;
        if (_rtField == _rt || HeldByStick(_rtField)) _rtField = HMAxis.None;
        if (profile.AvailableAxes is { } available)
            foreach (var axis in available)
                _axes[axis] = axis == _lt || axis == _rt || axis == _ltField || axis == _rtField ? 0f : 0.5f;
    }

    /// <summary>Where each of the reading's analog values goes: the axis the
    /// encoder writes it to, by the slot's short name (lx, ly, rx, ry, lt,
    /// rt). A trigger written to its own trigger field as well appears
    /// twice. A slot that goes nowhere is left out.</summary>
    public IReadOnlyList<(string Slot, HMAxis Axis)> Routes()
    {
        var routes = new List<(string, HMAxis)>();
        foreach (var (slot, axis) in new[] { ("lx", _lx), ("ly", _ly), ("rx", _rx), ("ry", _ry),
                     ("lt", _lt), ("rt", _rt), ("lt", _ltField), ("rt", _rtField) })
            if (axis != HMAxis.None) routes.Add((slot, axis));
        return routes;
    }

    bool HeldByStick(HMAxis axis)
    {
        if (axis == HMAxis.None) return false;
        var sticks = _profile.Sticks;
        if (sticks == null) return false;
        for (int i = 0; i < sticks.Count; i++)
            if (sticks[i].XAxis == axis || sticks[i].YAxis == axis) return true;
        return false;
    }

    /// <summary>The state for one reading. The axis dictionary is this
    /// mapper's own and is rewritten by the next call, as PadForge reuses its
    /// scratch dictionary.</summary>
    public HMGamepadState Map(in PadInput p)
    {
        // SDL's sticks run down positive, which is HIDMaestro's direction, so
        // both axes shift the same way. PadForge's source is XInput, up
        // positive, which it flips on Y (lines 1045-1048).
        static float Stick(short v) => (v + 32768f) / 65535f;
        static float Trigger(short v) => Math.Clamp(v / 32767f, 0f, 1f);
        if (_lx != HMAxis.None) _axes[_lx] = Stick(p.LeftX);
        if (_ly != HMAxis.None) _axes[_ly] = Stick(p.LeftY);
        if (_rx != HMAxis.None) _axes[_rx] = Stick(p.RightX);
        if (_ry != HMAxis.None) _axes[_ry] = Stick(p.RightY);
        if (_lt != HMAxis.None) _axes[_lt] = Trigger(p.LeftTrigger);
        if (_rt != HMAxis.None) _axes[_rt] = Trigger(p.RightTrigger);
        if (_ltField != HMAxis.None) _axes[_ltField] = Trigger(p.LeftTrigger);
        if (_rtField != HMAxis.None) _axes[_rtField] = Trigger(p.RightTrigger);
        return new HMGamepadState { Axes = _axes, Buttons = Buttons(in p), Hat = Hat(p.Buttons) };
    }

    /// <summary>PadForge's MapButtons (lines 2204-2240), from SDL's buttons.</summary>
    internal static HMButton Buttons(in PadInput p)
    {
        uint b = p.Buttons;
        bool On(int button) => (b & (1u << button)) != 0;
        HMButton m = HMButton.None;
        if (On(SdlButton.South)) m |= HMButton.A;
        if (On(SdlButton.East)) m |= HMButton.B;
        if (On(SdlButton.West)) m |= HMButton.X;
        if (On(SdlButton.North)) m |= HMButton.Y;
        if (On(SdlButton.LeftShoulder)) m |= HMButton.LeftBumper;
        if (On(SdlButton.RightShoulder)) m |= HMButton.RightBumper;
        if (On(SdlButton.Back)) m |= HMButton.Back;
        if (On(SdlButton.Start)) m |= HMButton.Start;
        if (On(SdlButton.LeftStick)) m |= HMButton.LeftStick;
        if (On(SdlButton.RightStick)) m |= HMButton.RightStick;
        if (On(SdlButton.Guide)) m |= HMButton.Guide;
        if (On(SdlButton.Touchpad)) m |= HMButton.Touchpad;
        if (On(SdlButton.Misc1)) m |= p.XboxMisc1 ? HMButton.Share : HMButton.Misc1;
        if (On(SdlButton.LeftPaddle1)) m |= HMButton.LeftPaddle;
        if (On(SdlButton.RightPaddle1)) m |= HMButton.RightPaddle;
        if (On(SdlButton.LeftPaddle2)) m |= HMButton.LeftPaddle2;
        if (On(SdlButton.RightPaddle2)) m |= HMButton.RightPaddle2;
        return m;
    }

    /// <summary>PadForge's MapHat (lines 2373-2389).</summary>
    static HMHat Hat(uint b)
    {
        bool up = (b & (1u << SdlButton.DpadUp)) != 0;
        bool down = (b & (1u << SdlButton.DpadDown)) != 0;
        bool left = (b & (1u << SdlButton.DpadLeft)) != 0;
        bool right = (b & (1u << SdlButton.DpadRight)) != 0;
        if (up && right) return HMHat.NorthEast;
        if (up && left) return HMHat.NorthWest;
        if (down && right) return HMHat.SouthEast;
        if (down && left) return HMHat.SouthWest;
        if (up) return HMHat.North;
        if (down) return HMHat.South;
        if (left) return HMHat.West;
        if (right) return HMHat.East;
        return HMHat.None;
    }
}
