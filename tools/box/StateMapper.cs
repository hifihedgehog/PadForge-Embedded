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
    /// button. The output does not depend on it: PadForge routes MISC1 by
    /// the identity's family (Route).</summary>
    public bool XboxMisc1;
    /// <summary>How many touchpads the input pad has
    /// (SDL_GetNumGamepadTouchpads), 0 to 3. PadForge's auto map binds the
    /// touchpad clicks only from a pad that has them.</summary>
    public int Touchpads;
}

/// <summary>A reading as one datagram from the feed to the identity: 'P', a
/// flags byte (bit 0 XboxMisc1, bits 1 and 2 the touchpad count), the six
/// analog values in PadInput's order as little-endian int16, and the buttons
/// as a little-endian uint32.</summary>
static class PadWire
{
    public const int Size = 18;

    public static void Write(in PadInput p, Span<byte> b)
    {
        b[0] = (byte)'P';
        b[1] = (byte)((p.XboxMisc1 ? 1 : 0) | (Math.Clamp(p.Touchpads, 0, 3) << 1));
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
        p.Touchpads = (b[1] >> 1) & 3;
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
        Touchpad = 20, Misc2 = 21, Misc3 = 22, Misc4 = 23, Misc5 = 24, Misc6 = 25, Count = 26;
}

/// <summary>The axes of the HMGamepadState an Xbox or PlayStation slot hands
/// HIDMaestro, by PadForge's rules (PadForge.App/Common/Input/
/// HMaestroVirtualController.cs): each of the six analog slots goes to the
/// axis the profile's axis map names for its role, else the profile's own
/// stick axes, else the XInput convention (constructor, lines 330-377). A
/// trigger never lands on an axis a stick holds (HeldByStick). A trigger is
/// also written to the profile's own trigger field when that differs (lines
/// 404-410). Every axis the profile declares starts at rest: 0 for a trigger,
/// 0.5 for anything else (lines 418-427). Values are 0 to 1, sticks 0.5 at
/// center with down as 1 (lines 1021-1052). The buttons and the hat come from
/// the route (Route), which binds them by the identity's family. A route on
/// the raw path takes from here each declared axis that PadForge's Extended
/// auto map leaves unbound (Route.RawState).</summary>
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
        Rest = _axes.Select(kv => (kv.Key, kv.Value)).ToArray();
    }

    /// <summary>Every axis the profile declares at its rest value, as the
    /// constructor seeds them: 0 for a trigger, 0.5 for anything
    /// else.</summary>
    public (HMAxis Axis, float Value)[] Rest { get; }

    /// <summary>The axis the left trigger's role resolves to, HMAxis.None
    /// when a stick holds it. A Switch 2 Pro's ZL goes there as 0 or 1
    /// (HMaestroVirtualController.cs 1522-1529).</summary>
    public HMAxis LeftTriggerAxis => _lt;

    /// <summary>The same for the right trigger, a Switch 2 Pro's ZR.</summary>
    public HMAxis RightTriggerAxis => _rt;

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

    /// <summary>The state for one reading, with the buttons and hat the route
    /// built. The axis dictionary is this mapper's own and is rewritten by
    /// the next call, as PadForge reuses its scratch dictionary.</summary>
    public HMGamepadState Map(in PadInput p, HMButton buttons, HMHat hat)
    {
        if (_lx != HMAxis.None) _axes[_lx] = Stick(p.LeftX);
        if (_ly != HMAxis.None) _axes[_ly] = Stick(p.LeftY);
        if (_rx != HMAxis.None) _axes[_rx] = Stick(p.RightX);
        if (_ry != HMAxis.None) _axes[_ry] = Stick(p.RightY);
        if (_lt != HMAxis.None) _axes[_lt] = Trigger(p.LeftTrigger);
        if (_rt != HMAxis.None) _axes[_rt] = Trigger(p.RightTrigger);
        if (_ltField != HMAxis.None) _axes[_ltField] = Trigger(p.LeftTrigger);
        if (_rtField != HMAxis.None) _axes[_rtField] = Trigger(p.RightTrigger);
        return new HMGamepadState { Axes = _axes, Buttons = buttons, Hat = hat };
    }

    /// <summary>One analog value of a reading on HIDMaestro's 0 to 1 scale,
    /// by its short name (lx, ly, rx, ry, lt, rt), as Map writes it.</summary>
    public static float Value(in PadInput p, string slot) => slot switch
    {
        "lx" => Stick(p.LeftX),
        "ly" => Stick(p.LeftY),
        "rx" => Stick(p.RightX),
        "ry" => Stick(p.RightY),
        "lt" => Trigger(p.LeftTrigger),
        "rt" => Trigger(p.RightTrigger),
        _ => 0.5f,
    };

    // SDL's sticks run down positive, which is HIDMaestro's direction, so
    // both axes shift the same way. PadForge's source is XInput, up
    // positive, which it flips on Y (lines 1045-1048).
    static float Stick(short v) => (v + 32768f) / 65535f;

    // A trigger reaches PadForge's gamepad as 0 to 65535, scaled from SDL's
    // 0 to 32767 in whole steps (SdlDeviceWrapper.ReadSnapshotControls), and
    // the wrapper divides by 65535 (lines 1049-1052).
    static float Trigger(short v) => (int)(Math.Max((int)v, 0) * 65535L / 32767) / 65535f;
}
