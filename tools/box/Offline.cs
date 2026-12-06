using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using HIDMaestro;
using HIDMaestro.Internal;
using HIDMaestro.Internal.Usbip;

namespace BoxBridge;

/// <summary>HIDMaestro's own controller on process memory, and the wire report
/// read back from it.
///
/// The controller is built the way HIDMaestro's checks build one
/// (test/probes/arith_roundtrip_check/Nan.cs, Frame): the input section is
/// process memory placed in SharedMemoryIO's view cache, the output view is
/// zero, so the output reader returns at once (HMController.OutputPoll), and
/// the profile's stream and idle frames are off, so no Windows timer starts.
/// SubmitState then runs HIDMaestro's whole encoder (HMController.SubmitStateCore).
///
/// The device runs the profile's USB/IP form, as HMContext.CreateAtSlot picks
/// it (HMContext.cs 864-881, HMProfile.FormOn): a Bluetooth pad that reaches
/// XInput through xinputhid presents its bluetoothHid device, a wired one its
/// GIP function, and every other profile itself. The controller gets both,
/// the profile whose slots the consumer fills and the form it encodes
/// (HMContext.cs 1083, HMController.cs 714-772).
///
/// A USB/IP device sets a few of the controller's fields from its device
/// handle, which a check never has. They are set here the same way, from the
/// same presentation (HMController.cs 781 and 832-846): no GIP slice, and for
/// a device with no HID interface, the XUSB or GIP function's own report.
///
/// The wire report is read back as UsbipEmulatedDevice.TryReadInputFrame
/// reads the section (UsbipEmulatedDevice.cs 908-1004).
///
/// The constructor turns off the stream and idle frames on the profile
/// objects it is given, which HIDMaestro's catalog load shares
/// (ProfileDatabase.LoadEmbedded caches one database per process). A process
/// that also presents the profile must load it in a process of its own, as
/// the box runs its identity.
///
/// Dispose frees the section's memory and takes it out of SharedMemoryIO's
/// caches. The controller is not disposed: its Dispose tears down a Windows
/// device this controller never had, and HIDMaestro's core assembly has no
/// finalizer, so the dropped controller frees nothing native.</summary>
sealed class OfflineController : IDisposable
{
    const BindingFlags Inst = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
    const BindingFlags Stat = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
    static int s_nextIndex = 100;

    /// <summary>The profile as the catalog has it. Its slots are the ones
    /// the state fills.</summary>
    public ControllerProfile Profile { get; }
    public HMProfile HmProfile { get; }

    /// <summary>The form the device presents and the controller encodes.</summary>
    public ControllerProfile Presented { get; }

    /// <summary>Which form: "-" for the profile itself, "bluetoothHid" or "gip".</summary>
    public string Form { get; }

    public HMController Controller { get; }
    public UsbPresentation Presentation { get; }
    public UsbDescriptorSet Descriptors { get; }
    public HidReportBuilder Builder { get; }

    /// <summary>The extended report the controller sends, as
    /// HMController.cs 832-834 picks it, or null.</summary>
    public ExtendedReportSpec? ExtSpec { get; }

    /// <summary>The report of a device with no HID interface: its whole frame
    /// (UsbipEmulatedDevice.cs 510).</summary>
    public int OwnReportSize { get; }

    readonly int _index;
    IntPtr _view, _wide;
    readonly int _dataReportLength;
    readonly byte _dataReportId;
    uint _lastSeq;

    public void Dispose()
    {
        if (_view == IntPtr.Zero) return;
        Cache("s_inputViews").Remove(_index);
        Cache("s_outputViews").Remove(_index);
        Cache("s_wideViews").Remove(_index);
        Marshal.FreeHGlobal(_view);
        Marshal.FreeHGlobal(_wide);
        _view = _wide = IntPtr.Zero;
    }

    public OfflineController(ControllerProfile profile)
    {
        Profile = profile;
        HmProfile = new HMProfile(profile);
        var presented = HmProfile.FormOn(HMBackend.Usbip);
        Presented = presented.Inner;
        Form = ReferenceEquals(presented, HmProfile) ? "-" : profile.PresentsBluetoothHid ? "bluetoothHid" : "gip";

        Presentation = UsbPresentation.Resolve(Presented);
        Descriptors = new UsbDescriptorSet(Presented, 0, null);
        Builder = Presented.GetOrBuildReportBuilder();
        OwnReportSize = !Descriptors.HasHidInterface && Presentation.Report is { Size: > 0 } sized ? sized.Size : 0;
        ExtSpec = !Descriptors.HasHidInterface ? Presentation.Report : Presented.ExtendedReport;
        if (Presentation.Derived)
        {
            var (id, length, _) = DeviceOrchestrator.DriverInputReport(Presented);
            _dataReportId = id;
            _dataReportLength = length;
        }

        // The codec programs compile from the specs as the catalog has them,
        // before the stream and idle frames go off below, since the program
        // reads the idle interval (VendorBlobProgram.cs 736, 837).
        foreach (var spec in new[] { profile.ExtendedReport, Presented.ExtendedReport, Presentation.Report })
            if (spec != null) VendorBlobProgram.Get(spec);
        // As Nan.cs Frame: no stream, no idle frames, so no device clock. The
        // controller compiles its clock from the presented form
        // (HMController.cs 901), so both lose them.
        foreach (var p in new[] { profile, Presented })
        {
            if (p.ExtendedReport != null) p.ExtendedReport.IdleFrameIntervalMs = 0;
            p.Stream = null;
        }

        _index = Interlocked.Increment(ref s_nextIndex);
        _view = Marshal.AllocHGlobal(SharedMemoryIO.SHARED_INPUT_SIZE);
        _wide = Marshal.AllocHGlobal(SharedMemoryIO.WIDE_SIZE);
        unsafe
        {
            new Span<byte>((void*)_view, SharedMemoryIO.SHARED_INPUT_SIZE).Clear();
            new Span<byte>((void*)_wide, SharedMemoryIO.WIDE_SIZE).Clear();
        }
        Cache("s_inputViews")[_index] = _view;
        Cache("s_outputViews")[_index] = IntPtr.Zero;
        Cache("s_wideViews")[_index] = _wide;

        // HMController.cs 714: the constructor that takes the presented form.
        var ctor = typeof(HMController).GetConstructor(Inst, new[]
        {
            typeof(HMContext), typeof(int), typeof(HMProfile), typeof(string), typeof(UsbipBackendHandle), typeof(string),
            typeof(HMProfile),
        }) ?? throw new MissingMethodException("HMController's private constructor changed.");
        var context = (HMContext)RuntimeHelpers.GetUninitializedObject(typeof(HMContext));
        Controller = (HMController)ctor.Invoke(new object?[] { context, _index, HmProfile, null, null, null, presented });

        // Nan.cs Frame: every frame stands alone.
        Set("_deliverEvery", false);
        // HMController.cs 781: a USB/IP controller packs no GIP slice.
        Set("_packsGipBuffer", false);
        // HMController.cs 832-846, the branch a device with no HID interface
        // takes: its presentation's report is the one it sends.
        if (!Descriptors.HasHidInterface)
        {
            var spec = Presentation.Report;
            Set("_extSpec", spec);
            Set("_rawFrameLength", OwnReportSize);
            bool alwaysArmed = spec?.AlwaysArmed == true;
            byte rawId = spec?.ReportIdByte ?? 0;
            Set("_rawVerbatimReportId", rawId);
            Set("_rawEmitsVerbatim", alwaysArmed && rawId != 0);
            bool armOnDeclared = spec?.ArmOn is { Count: > 0 };
            if (spec != null && (armOnDeclared || alwaysArmed))
            {
                Set("_extendedReportBuffer", new byte[spec.Size]);
                Set("_extEncoderState", new VendorBlobCodec.EncoderState());
                Set("_extendedModeArmed", alwaysArmed);
            }
            else
            {
                Set("_extendedReportBuffer", null);
                Set("_extEncoderState", null);
                Set("_extendedModeArmed", false);
            }
        }
    }

    /// <summary>How the extended report runs: "-" with none, else any of
    /// "always" (always armed), "armOn" (armed by a host read), "clock"
    /// (sent on the device's clock), or "meta" when it never runs.</summary>
    public string ExtMode
    {
        get
        {
            if (ExtSpec is not { } s) return "-";
            var parts = new List<string>();
            if (s.AlwaysArmed) parts.Add("always");
            if (s.ArmOn is { Count: > 0 }) parts.Add("armOn");
            if (s.SendsOnClock) parts.Add("clock");
            return parts.Count == 0 ? "meta" : string.Join("+", parts);
        }
    }

    void Set(string field, object? value)
    {
        var f = typeof(HMController).GetField(field, Inst)
                ?? throw new MissingFieldException("HMController", field);
        f.SetValue(Controller, value);
    }

    static Dictionary<int, IntPtr> Cache(string field) =>
        (Dictionary<int, IntPtr>)(typeof(SharedMemoryIO).GetField(field, Stat)
            ?? throw new MissingFieldException("SharedMemoryIO", field)).GetValue(null)!;

    /// <summary>The largest report this device sends.</summary>
    public int Capacity => Math.Max(Math.Max(ExpectedSize, SharedMemoryIO.EXTENDED_DATA_CAPACITY), SharedMemoryIO.WIDE_FRAME_CAP);

    int ExpectedSize => OwnReportSize > 0 ? OwnReportSize
        : _dataReportLength > 0 ? _dataReportLength
        : Builder.InputReportByteSize > 0 ? Builder.InputReportByteSize : 17;

    /// <summary>Reads the newest frame into <paramref name="report"/> as the
    /// USB/IP device's input pump does. Returns the report's length, or 0 when
    /// no new frame was written since the last read.</summary>
    public unsafe int ReadFrame(Span<byte> report, out bool extended)
    {
        extended = false;
        int length = 0;
        int expectedSize = ExpectedSize;
        // UsbipEmulatedDevice.cs 925-928
        byte dataReportId = OwnReportSize > 0 ? (byte)0 : _dataReportLength > 0 ? _dataReportId : Builder.InputReportId;
        bool hasReportId = dataReportId != 0;
        int maxData = hasReportId ? Math.Max(expectedSize - 1, 16) : expectedSize;
        if (hasReportId && expectedSize > 1) maxData = expectedSize - 1;
        uint seq1, seq2;
        int retries = 4;
        byte* v = (byte*)_view;
        do
        {
            seq1 = (uint)Marshal.ReadInt32(_view, 0);
            Thread.MemoryBarrier();
            int extSize = Unsafe.ReadUnaligned<int>(v + SharedMemoryIO.EXTENDED_SIZE_OFFSET);
            if (extSize > 0 && extSize <= SharedMemoryIO.EXTENDED_DATA_CAPACITY)
            {
                new ReadOnlySpan<byte>(v + SharedMemoryIO.EXTENDED_DATA_OFFSET, extSize).CopyTo(report);
                length = extSize;
                extended = true;
            }
            else if (extSize > SharedMemoryIO.EXTENDED_DATA_CAPACITY)
            {
                extended = true;
                if (extSize <= SharedMemoryIO.WIDE_FRAME_CAP && extSize <= report.Length)
                {
                    new ReadOnlySpan<byte>((byte*)_wide + SharedMemoryIO.WIDE_OFFSET_INPUT, extSize).CopyTo(report);
                    length = extSize;
                }
                else length = 0;
            }
            else
            {
                extended = false;
                int dataLen = Unsafe.ReadUnaligned<int>(v + 4);
                if (dataLen > maxData) dataLen = maxData;
                if (dataLen > SharedMemoryIO.DATA_CAPACITY) dataLen = SharedMemoryIO.DATA_CAPACITY;
                if (dataLen < 0) dataLen = 0;
                var r = report[..expectedSize];
                r.Clear();
                var data = new ReadOnlySpan<byte>(v + SharedMemoryIO.DATA_OFFSET, dataLen);
                if (hasReportId)
                {
                    r[0] = dataReportId;
                    data[..Math.Min(dataLen, expectedSize - 1)].CopyTo(r[1..]);
                }
                else data.CopyTo(r);
                length = expectedSize;
            }
            Thread.MemoryBarrier();
            seq2 = (uint)Marshal.ReadInt32(_view, 0);
        } while ((seq1 != seq2 || (seq1 & 1) != 0) && --retries > 0);
        if (seq1 != seq2 || (seq1 & 1) != 0) return 0;
        if (seq1 == _lastSeq) return 0;
        _lastSeq = seq1;
        return length;
    }
}
