// The box's controller as PadForge's engine holds an open SDL gamepad: the
// facts SdlDeviceWrapper reads when it opens one, which the box's reader reads
// with the same SDL calls on its own open of the pad (Reader.cs), and the
// device object a row holds while its device is open (UserDevice.Device,
// UserDevice.cs 1146).
using System;
using PadForge.Engine;

namespace BoxModel;

/// <summary>What SdlDeviceWrapper reads from an SDL gamepad as it opens it,
/// read by the box's reader from its own open of the pad: SDL's rumble and
/// trigger rumble properties (SdlDeviceWrapper.cs 724 and 750), the
/// gyroscope and the accelerometers (756-757, 767 and 772), the touchpad
/// count (788) and the path (670-671).</summary>
public sealed record PadFacts(bool RumbleProperty, bool TriggerRumbleProperty, bool HasGyro, bool HasAccel,
    bool HasAccelAux, bool HasGyroAux, int Touchpads, string Path);

/// <summary>The row's device object for the box's controller. It answers
/// what SdlDeviceWrapper answers from the facts it read at the open, and
/// nothing reads the pad through it: the box's reader reads the pad (Reader.cs)
/// and the model takes its readings (Slot.ReadInto), and the box's motors take
/// rumble through the route (Rumble.cs). So it holds no SDL handle, and its
/// state, object and rumble calls throw.</summary>
public sealed class BoxSdlDevice : ISdlInputDevice
{
    readonly PadFacts _facts;

    public BoxSdlDevice(PadIdentity pad, Guid instance, Guid product)
    {
        ArgumentNullException.ThrowIfNull(pad);
        _facts = pad.Facts ?? throw new ArgumentException("the pad has no facts", nameof(pad));
        Name = pad.Name;
        VendorId = pad.Vendor;
        ProductId = pad.Product;
        InstanceGuid = instance;
        ProductGuid = product;
    }

    /// <summary>The reader's SDL instance is in the reader's process state,
    /// not here.</summary>
    public uint SdlInstanceId => 0;
    public string Name { get; }
    // A gamepad through SDL with the eleven standard buttons, the counts the
    // row is listed with (Slot.FillDevice).
    public int NumAxes => 6;
    public int NumButtons => 11;
    public int RawButtonCount => 11;
    public int NumHats => 1;
    /// <summary>Null, "the wrapper does not gate" (UserDevice.cs 1009-1014),
    /// as the box's reader keeps no list of the buttons SDL gates.</summary>
    public int[] SupportedButtonIndices => null;
    /// <summary>No SDL handle in this object: PadForge's code here never
    /// calls SDL on the reader's pad.</summary>
    public IntPtr GamepadHandle => IntPtr.Zero;
    /// <summary>SdlDeviceWrapper.cs 724-733: SDL's rumble property, or a
    /// Padix PlayStation converter.</summary>
    public bool HasRumble => _facts.RumbleProperty || PadixConverterIdentity.IsPlayStationConverter(VendorId, ProductId);
    /// <summary>SdlDeviceWrapper.cs 749-751: SDL's trigger rumble property,
    /// or a pad with impulse trigger motors.</summary>
    public bool HasRumbleTriggers => _facts.TriggerRumbleProperty
        || XboxControllerIdentity.IsImpulseTriggerDevice(VendorId, ProductId);
    /// <summary>SdlDeviceWrapper.cs 141: an open SDL haptic, which the box's
    /// reader does not open.</summary>
    public bool HasHaptic => false;
    public bool HasGyro => _facts.HasGyro;
    public bool HasAccel => _facts.HasAccel;
    public bool HasAccelAux => _facts.HasAccelAux;
    public bool HasGyroAux => _facts.HasGyroAux;
    /// <summary>SdlDeviceWrapper.cs 788-789 and 352.</summary>
    public bool HasTouchpad => _facts.Touchpads > 0;
    public int NumTouchpads => Math.Max(_facts.Touchpads, 0);
    public HapticEffectStrategy HapticStrategy => default;
    public IntPtr HapticHandle => IntPtr.Zero;
    public uint HapticFeatures => 0;
    public int NumHapticAxes => 0;
    public bool IsAttached => true;
    public ushort VendorId { get; }
    public ushort ProductId { get; }
    public Guid InstanceGuid { get; }
    public Guid ProductGuid { get; }
    public string DevicePath => _facts.Path ?? string.Empty;
    /// <summary>The box's reader reads no serial, and none goes into the
    /// box's files.</summary>
    public string SerialNumber => string.Empty;
    public string SdlGuid => string.Empty;

    public CustomInputState GetCurrentState(bool forceRaw = false) =>
        throw new NotSupportedException("The box's reader reads this pad (Reader.cs).");
    public DeviceObjectItem[] GetDeviceObjects() =>
        throw new NotSupportedException("The box lists this pad's objects by its counts (Slot.FillDevice).");
    public int GetInputDeviceType() => InputDeviceType.Gamepad;
    public bool SetRumble(ushort low, ushort high, uint durationMs = uint.MaxValue) =>
        throw new NotSupportedException("The box's motors take rumble through the route (Rumble.cs).");
    public bool StopRumble() =>
        throw new NotSupportedException("The box's motors take rumble through the route (Rumble.cs).");

    /// <summary>The reader owns the pad's SDL handle and closes it.</summary>
    public void Dispose() { }
}
