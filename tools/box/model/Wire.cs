// The engine's frames between the box and its identity process.
//
// The box runs PadForge's pass for its slot (InputManager.BoxPass.cs), and the
// slot's virtual controller has no HIDMaestro controller behind it: HIDMaestro
// runs the device in the identity process (Identity.cs). So the controller's
// frames go to a WireTarget, which writes each one as a datagram to the
// identity's state socket, and the identity hands each datagram to an
// IdentityFeed. The feed gives the frame to HIDMaestro's controller through
// the target, lane and latch PadForge's connect builds around a controller
// (HMaestroVirtualController.FinishConnect, HMaestroVirtualController.cs
// 594-625).
//
// A datagram is one frame: a kind byte, the length and UTF-8 bytes of the id
// of the profile the frame was made for, then the frame. 'S' is a state, with
// every field of HMGamepadState, 'W' a raw report (SubmitRawReport) and 'X' a
// raw extended report (SubmitRawExtendedReport), whose bytes follow as they
// are. Numbers are little-endian. The identity drops a frame made for another
// profile, as one the box made before a switch.
using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Text;
using HIDMaestro;
using PadForge.Common.Input;

namespace BoxModel;

/// <summary>Sends one datagram to the identity. Returns false when the send
/// failed. Never throws.</summary>
public delegate bool WireSend(ReadOnlySpan<byte> datagram);

/// <summary>The engine frames' datagram format.</summary>
public static class EngineWire
{
    public const byte State = (byte)'S';
    public const byte Raw = (byte)'W';
    public const byte RawExtended = (byte)'X';

    /// <summary>The longest datagram either end handles.</summary>
    public const int MaxSize = 4096;

    /// <summary>The fields a state frame carries, in its order:
    /// HMGamepadState's public fields (HMGamepadState.cs 40-271). The
    /// round-trip check sets every public field and compares, and checks the
    /// struct has no field this list lacks.</summary>
    public static readonly string[] StateFields =
    {
        "Axes", "Buttons", "Hat", "HatDegrees", "HatHundredths", "HatRaw",
        "TouchpadFinger0Active", "TouchpadFinger0X", "TouchpadFinger0Y", "TouchpadFinger0Id",
        "TouchpadFinger1Active", "TouchpadFinger1X", "TouchpadFinger1Y", "TouchpadFinger1Id",
        "TouchpadFinger0Pressure", "TouchpadFinger1Pressure", "TouchpadPacketCounter",
        "GyroPitch", "GyroYaw", "GyroRoll", "AccelX", "AccelY", "AccelZ", "SensorTimestamp",
        "AccelGX", "AccelGY", "AccelGZ", "GyroDpsX", "GyroDpsY", "GyroDpsZ",
        "PressureA", "PressureB", "PressureX", "PressureY", "PressureLeftBumper", "PressureRightBumper",
        "PressureDpadUp", "PressureDpadRight", "PressureDpadDown", "PressureDpadLeft",
        "BatteryLevel", "BatteryCharging", "BatteryFull", "MicMuted", "HeadphonesConnected",
    };

    /// <summary>True when <paramref name="datagram"/> starts as an engine
    /// frame does. PadWire's readings start with 'P' (StateMapper.cs).</summary>
    public static bool IsFrame(ReadOnlySpan<byte> datagram) =>
        datagram.Length >= 2 && datagram[0] is State or Raw or RawExtended;

    /// <summary>Splits a datagram into its kind, its profile id's bytes and
    /// its frame. False when it is not a whole engine frame.</summary>
    public static bool TryRead(ReadOnlySpan<byte> datagram, out byte kind, out ReadOnlySpan<byte> tag,
        out ReadOnlySpan<byte> body)
    {
        kind = 0;
        tag = body = default;
        if (!IsFrame(datagram)) return false;
        int tagLength = datagram[1];
        if (datagram.Length < 2 + tagLength) return false;
        kind = datagram[0];
        tag = datagram.Slice(2, tagLength);
        body = datagram[(2 + tagLength)..];
        return true;
    }

    /// <summary>Writes a frame's head: the kind and the profile id. Returns
    /// its length, or -1 when it does not fit.</summary>
    static int WriteHead(Span<byte> d, byte kind, ReadOnlySpan<byte> tag)
    {
        if (tag.Length > byte.MaxValue || d.Length < 2 + tag.Length) return -1;
        d[0] = kind;
        d[1] = (byte)tag.Length;
        tag.CopyTo(d[2..]);
        return 2 + tag.Length;
    }

    /// <summary>Writes a raw report's frame. Returns its length, or -1 when
    /// it does not fit.</summary>
    public static int WriteRaw(Span<byte> d, byte kind, ReadOnlySpan<byte> tag, ReadOnlySpan<byte> report)
    {
        int at = WriteHead(d, kind, tag);
        if (at < 0 || d.Length - at < report.Length) return -1;
        report.CopyTo(d[at..]);
        return at + report.Length;
    }

    /// <summary>Writes a state's frame. Returns its length, or -1 when it
    /// does not fit.</summary>
    public static int WriteState(Span<byte> d, ReadOnlySpan<byte> tag, in HMGamepadState s)
    {
        int at = WriteHead(d, State, tag);
        if (at < 0) return -1;
        var w = new Writer(d, at);
        var axes = s.Axes;
        if (axes == null) w.U16(ushort.MaxValue);
        else
        {
            if (axes.Count >= ushort.MaxValue) return -1;
            w.U16((ushort)axes.Count);
            foreach (var a in axes)
            {
                w.U16((ushort)a.Key);
                w.F32(a.Value);
            }
        }
        w.U32((uint)s.Buttons);
        w.U8((byte)s.Hat);
        w.U8(s.HatDegrees.HasValue ? (byte)1 : (byte)0);
        w.F32(s.HatDegrees ?? 0);
        w.U8(s.HatHundredths.HasValue ? (byte)1 : (byte)0);
        w.I32(s.HatHundredths ?? 0);
        w.U8(s.HatRaw.HasValue ? (byte)1 : (byte)0);
        w.U16(s.HatRaw ?? 0);
        w.Bool(s.TouchpadFinger0Active);
        w.U16(s.TouchpadFinger0X);
        w.U16(s.TouchpadFinger0Y);
        w.U8(s.TouchpadFinger0Id);
        w.Bool(s.TouchpadFinger1Active);
        w.U16(s.TouchpadFinger1X);
        w.U16(s.TouchpadFinger1Y);
        w.U8(s.TouchpadFinger1Id);
        w.F32(s.TouchpadFinger0Pressure);
        w.F32(s.TouchpadFinger1Pressure);
        w.U8(s.TouchpadPacketCounter);
        w.I16(s.GyroPitch);
        w.I16(s.GyroYaw);
        w.I16(s.GyroRoll);
        w.I16(s.AccelX);
        w.I16(s.AccelY);
        w.I16(s.AccelZ);
        w.U32(s.SensorTimestamp);
        w.F32(s.AccelGX);
        w.F32(s.AccelGY);
        w.F32(s.AccelGZ);
        w.F32(s.GyroDpsX);
        w.F32(s.GyroDpsY);
        w.F32(s.GyroDpsZ);
        w.U8(s.PressureA);
        w.U8(s.PressureB);
        w.U8(s.PressureX);
        w.U8(s.PressureY);
        w.U8(s.PressureLeftBumper);
        w.U8(s.PressureRightBumper);
        w.U8(s.PressureDpadUp);
        w.U8(s.PressureDpadRight);
        w.U8(s.PressureDpadDown);
        w.U8(s.PressureDpadLeft);
        w.U8(s.BatteryLevel);
        w.Bool(s.BatteryCharging);
        w.Bool(s.BatteryFull);
        w.Bool(s.MicMuted);
        w.Bool(s.HeadphonesConnected);
        return w.Failed ? -1 : w.At;
    }

    /// <summary>Reads a state frame's body into <paramref name="s"/>, its
    /// axes into <paramref name="axes"/>, which it then holds, or null when
    /// the frame carried none. False when the body is short or long.</summary>
    public static bool TryReadState(ReadOnlySpan<byte> body, ref HMGamepadState s, Dictionary<HMAxis, float> axes)
    {
        var r = new Reader(body);
        ushort count = r.U16();
        axes.Clear();
        if (count == ushort.MaxValue) s.Axes = null;
        else
        {
            for (int i = 0; i < count && !r.Failed; i++)
            {
                var key = (HMAxis)r.U16();
                axes[key] = r.F32();
            }
            s.Axes = axes;
        }
        s.Buttons = (HMButton)r.U32();
        s.Hat = (HMHat)r.U8();
        bool hasDegrees = r.U8() != 0;
        float degrees = r.F32();
        s.HatDegrees = hasDegrees ? degrees : null;
        bool hasHundredths = r.U8() != 0;
        int hundredths = r.I32();
        s.HatHundredths = hasHundredths ? hundredths : null;
        bool hasRaw = r.U8() != 0;
        ushort raw = r.U16();
        s.HatRaw = hasRaw ? raw : null;
        s.TouchpadFinger0Active = r.Bool();
        s.TouchpadFinger0X = r.U16();
        s.TouchpadFinger0Y = r.U16();
        s.TouchpadFinger0Id = r.U8();
        s.TouchpadFinger1Active = r.Bool();
        s.TouchpadFinger1X = r.U16();
        s.TouchpadFinger1Y = r.U16();
        s.TouchpadFinger1Id = r.U8();
        s.TouchpadFinger0Pressure = r.F32();
        s.TouchpadFinger1Pressure = r.F32();
        s.TouchpadPacketCounter = r.U8();
        s.GyroPitch = r.I16();
        s.GyroYaw = r.I16();
        s.GyroRoll = r.I16();
        s.AccelX = r.I16();
        s.AccelY = r.I16();
        s.AccelZ = r.I16();
        s.SensorTimestamp = r.U32();
        s.AccelGX = r.F32();
        s.AccelGY = r.F32();
        s.AccelGZ = r.F32();
        s.GyroDpsX = r.F32();
        s.GyroDpsY = r.F32();
        s.GyroDpsZ = r.F32();
        s.PressureA = r.U8();
        s.PressureB = r.U8();
        s.PressureX = r.U8();
        s.PressureY = r.U8();
        s.PressureLeftBumper = r.U8();
        s.PressureRightBumper = r.U8();
        s.PressureDpadUp = r.U8();
        s.PressureDpadRight = r.U8();
        s.PressureDpadDown = r.U8();
        s.PressureDpadLeft = r.U8();
        s.BatteryLevel = r.U8();
        s.BatteryCharging = r.Bool();
        s.BatteryFull = r.Bool();
        s.MicMuted = r.Bool();
        s.HeadphonesConnected = r.Bool();
        return !r.Failed && r.AtEnd;
    }

    ref struct Writer
    {
        readonly Span<byte> _d;
        public int At;
        public bool Failed;

        public Writer(Span<byte> d, int at)
        {
            _d = d;
            At = at;
            Failed = false;
        }

        Span<byte> Take(int n)
        {
            if (Failed || _d.Length - At < n)
            {
                Failed = true;
                return Span<byte>.Empty;
            }
            var s = _d.Slice(At, n);
            At += n;
            return s;
        }

        public void U8(byte v) { var s = Take(1); if (!Failed) s[0] = v; }
        public void Bool(bool v) => U8(v ? (byte)1 : (byte)0);
        public void U16(ushort v) { var s = Take(2); if (!Failed) BinaryPrimitives.WriteUInt16LittleEndian(s, v); }
        public void I16(short v) { var s = Take(2); if (!Failed) BinaryPrimitives.WriteInt16LittleEndian(s, v); }
        public void U32(uint v) { var s = Take(4); if (!Failed) BinaryPrimitives.WriteUInt32LittleEndian(s, v); }
        public void I32(int v) { var s = Take(4); if (!Failed) BinaryPrimitives.WriteInt32LittleEndian(s, v); }
        public void F32(float v) { var s = Take(4); if (!Failed) BinaryPrimitives.WriteSingleLittleEndian(s, v); }
    }

    ref struct Reader
    {
        readonly ReadOnlySpan<byte> _d;
        int _at;
        public bool Failed;

        public Reader(ReadOnlySpan<byte> d)
        {
            _d = d;
            _at = 0;
            Failed = false;
        }

        public bool AtEnd => _at == _d.Length;

        ReadOnlySpan<byte> Take(int n)
        {
            if (Failed || _d.Length - _at < n)
            {
                Failed = true;
                return new byte[n];
            }
            var s = _d.Slice(_at, n);
            _at += n;
            return s;
        }

        public byte U8() => Take(1)[0];
        public bool Bool() => U8() != 0;
        public ushort U16() => BinaryPrimitives.ReadUInt16LittleEndian(Take(2));
        public short I16() => BinaryPrimitives.ReadInt16LittleEndian(Take(2));
        public uint U32() => BinaryPrimitives.ReadUInt32LittleEndian(Take(4));
        public int I32() => BinaryPrimitives.ReadInt32LittleEndian(Take(4));
        public float F32() => BinaryPrimitives.ReadSingleLittleEndian(Take(4));
    }
}

/// <summary>Where the box's virtual controller sends its frames: each one
/// as a datagram to the identity (EngineWire). It stands where PadForge's
/// connect puts HMControllerSubmitTarget (HMaestroVirtualController.cs
/// 598-599), inside the lane and latch the connect builds. A send that fails
/// is counted and dropped, and nothing here throws, so the latch, which
/// stops a controller's submits for good on NotSupportedException
/// (HMaestroSubmitLane.cs 42-84), never closes on the wire.</summary>
internal sealed class WireTarget : IHMaestroSubmitTarget
{
    readonly WireSend _send;
    readonly byte[] _tag;
    readonly byte[] _buffer = new byte[EngineWire.MaxSize];
    readonly object _lock = new();
    long _sent, _failed;
    int _length;

    public WireTarget(string profileId, WireSend send)
    {
        _send = send ?? throw new ArgumentNullException(nameof(send));
        _tag = Encoding.UTF8.GetBytes(profileId ?? throw new ArgumentNullException(nameof(profileId)));
    }

    /// <summary>Frames sent and frames that failed to go out.</summary>
    public long Sent => Interlocked.Read(ref _sent);
    public long Failed => Interlocked.Read(ref _failed);

    public void SubmitState(in HMGamepadState state)
    {
        lock (_lock) Send(EngineWire.WriteState(_buffer, _tag, in state));
    }

    public void SubmitRawReport(ReadOnlySpan<byte> report)
    {
        lock (_lock) Send(EngineWire.WriteRaw(_buffer, EngineWire.Raw, _tag, report));
    }

    public void SubmitRawExtendedReport(ReadOnlySpan<byte> report)
    {
        lock (_lock) Send(EngineWire.WriteRaw(_buffer, EngineWire.RawExtended, _tag, report));
    }

    /// <summary>The last frame written, copied into <paramref name="into"/>.
    /// Its length, or 0 before the first or when it does not fit.</summary>
    public int CopyLast(Span<byte> into)
    {
        lock (_lock)
        {
            if (_length <= 0 || _length > into.Length) return 0;
            _buffer.AsSpan(0, _length).CopyTo(into);
            return _length;
        }
    }

    /// <summary>Sends the frame written into the buffer. Caller holds _lock.</summary>
    void Send(int length)
    {
        _length = length;
        bool ok;
        try { ok = length > 0 && _send(new ReadOnlySpan<byte>(_buffer, 0, length)); }
        catch (Exception) { ok = false; }
        if (ok) Interlocked.Increment(ref _sent);
        else Interlocked.Increment(ref _failed);
    }
}

/// <summary>The identity's end of the engine's frames: hands each frame to
/// HIDMaestro's controller as PadForge's connect hands a virtual controller's
/// frames to it (HMaestroVirtualController.FinishConnect, lines 598-614): to
/// the controller's target, on a lane of its own when the profile's submit
/// can wait (HMaestroSubmitLane.SubmitCanWait) or the controller delivers
/// every report (HMController.DeliversEveryReport), ordered for the latter
/// and keeping every state on a descriptor with relative input, all behind
/// the refusal latch. The decoded state reuses one axes dictionary: the
/// controller's submit reads it before it returns, and the lane copies it
/// into its own frame (HMaestroSubmitLane.cs 211-228).</summary>
public sealed class IdentityFeed : IDisposable
{
    readonly IHMaestroSubmitTarget _target;
    readonly HMaestroSubmitLane _lane;
    readonly byte[] _tag;
    readonly Dictionary<HMAxis, float> _axes = new();
    HMGamepadState _state;

    /// <summary>The profile the controller runs.</summary>
    public string ProfileId { get; }

    /// <summary>How the frames go out: "none" with no lane, "newest" on a
    /// lane that keeps the newest frame, "ordered" on one that keeps every
    /// frame in order.</summary>
    public string Lane => _lane == null ? "none" : _lane.Ordered ? "ordered" : "newest";

    /// <summary>Frames handed over, frames made for another profile and
    /// dropped, and frames that did not parse.</summary>
    public long Taken, OtherProfile, Malformed;

    public IdentityFeed(HMController controller, HMProfile profile)
    {
        ArgumentNullException.ThrowIfNull(controller);
        ArgumentNullException.ThrowIfNull(profile);
        ProfileId = profile.Id;
        _tag = Encoding.UTF8.GetBytes(profile.Id);
        IHMaestroSubmitTarget target = new HMControllerSubmitTarget(controller);
        bool delivers = controller.DeliversEveryReport;
        if (HMaestroSubmitLane.SubmitCanWait(profile) || delivers)
            target = _lane = new HMaestroSubmitLane(target, profile.Id, ordered: delivers,
                mergeStates: !HMaestroProfileCatalog.DeclaresRelativeInput(profile));
        _target = new HMaestroRefusalLatch(target, profile.Id);
    }

    /// <summary>Takes one datagram. False when it is no engine frame. A
    /// frame for another profile, or one that does not parse, is counted and
    /// dropped. Throws what the controller's submit threw, as the poll thread
    /// meets a submit's throw in PadForge.</summary>
    public bool Take(ReadOnlySpan<byte> datagram)
    {
        if (!EngineWire.TryRead(datagram, out byte kind, out var tag, out var body)) return false;
        if (!tag.SequenceEqual(_tag))
        {
            OtherProfile++;
            return true;
        }
        switch (kind)
        {
            case EngineWire.State:
                if (!EngineWire.TryReadState(body, ref _state, _axes))
                {
                    Malformed++;
                    return true;
                }
                _target.SubmitState(in _state);
                break;
            case EngineWire.Raw:
                _target.SubmitRawReport(body);
                break;
            case EngineWire.RawExtended:
                _target.SubmitRawExtendedReport(body);
                break;
        }
        Taken++;
        return true;
    }

    /// <summary>Stops the lane, as the virtual controller's disconnect
    /// does.</summary>
    public void Dispose() => _lane?.Dispose();
}
