// CoreCheck --hid SDL_LIBRARY KIND PATH: PadForge's readers of a HID report
// descriptor on the box, against the hidraw node at PATH, in a process readied
// as the box readies its own (BoxCore.Prepare). KIND is one of:
//
// headset  SonyHeadsetMotionRuntime.Enumerate lists the head trackers among the
//          box's nodes, SonyHeadsetMotionDevice opens the one at PATH, which
//          sends its feature reports, and a second later the check prints the
//          motion the device gives, raw and as PadForge maps it.
// lamps    LampArrayDescriptors.Read checks the descriptor of a lamp array,
//          and AttributesAgree compares the parser's reading of the attributes
//          report the device answers with PadForge's own.
// pad      RecorderReaders.WindowsReaders makes the layout of a proven pad
//          read through HIDAPI over USB, watches its reports for two seconds
//          and prints each compared control the pad gives and its value, then
//          whether the box let the node go once the watch lapsed.
// write    RawHidOutput.Write sends a stand-in wheel COUNT reports of 8 bytes,
//          10000 when no count is given, with their number in the last four.
//          PATH may name several nodes with commas between them, and each is
//          written to by a thread of its own at the same time. The check
//          prints how long a write took, each one that took 100 ms or more or
//          changed the answer, and the threads and the open nodes left a
//          second after ResetDevice. It writes with the priority the input
//          loop has, and as an ordinary thread where the process may not run
//          ahead of others. Never point it at a real wheel.
// start    RawHidOutput.Start sends the stand-in COUNT such reports, 1,000 when
//          no count is given, one every 2 ms, as the input loop sends a wave's
//          levels, and Write sends one more at the end. The check prints how
//          many went out, how many were left out while the one before was on
//          its way, how many were refused or did not arrive, and how long a
//          call held this thread. The stand-in's log has to show the numbers
//          that went out in their order, and Write's last. Never point it at a
//          real wheel either.
//
// A device made through /dev/uhid can stand in for each, and shows the feature
// reports it gets.
using System.Globalization;
using System.Runtime.InteropServices;
using PadForge.Common.Input;
using PadForge.Common.Input.Peripherals;
using PadForge.Common.Recording;

static class HidCheck
{
    static string s_winshim;

    internal static int Run(string[] args)
    {
        if (args.Length < 4)
        {
            Console.WriteLine("usage: CoreCheck --hid SDL_LIBRARY headset|lamps|pad|write|start PATH [COUNT]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        s_winshim = File.Exists(winshim) ? winshim : null;
        BoxModel.BoxCore.Prepare(sdl, s_winshim, Console.WriteLine);
        return args[2] switch
        {
            "headset" => Headset(args[3]),
            "lamps" => Lamps(args[3]),
            "pad" => Pad(args[3]),
            "write" => Write(args[3], args.Length > 4 && int.TryParse(args[4], out int count) ? count : 10000),
            "start" => Start(args[3], args.Length > 4 && int.TryParse(args[4], out int levels) ? levels : 1000),
            _ => 2,
        };
    }

    static string List(float[] values) => string.Join(" ", values.Select(v => v.ToString("F4", CultureInfo.InvariantCulture)));

    static int Headset(string path)
    {
        SonyHeadsetMotionRuntime.Candidate found = null;
        foreach (var c in SonyHeadsetMotionRuntime.Enumerate() ?? new())
        {
            Console.WriteLine($"HEADSET {c.Path} '{c.Name}' {c.VendorId:X4}:{c.ProductId:X4} acceleration {c.HasAccel}");
            if (c.Path == path) found = c;
        }
        if (found == null) return Fail("no head tracker at " + path);
        using var device = new SonyHeadsetMotionDevice(found);
        if (!device.Open()) return Fail("the head tracker did not open");
        Thread.Sleep(1000);
        var state = device.GetCurrentState();
        if (state == null) return Fail("no state");
        Console.WriteLine($"HEADSET gyro {List(state.Gyro)} acceleration {List(state.Accel)}");
        return 0;
    }

    static int Lamps(string path)
    {
        var reader = new LampArrayDescriptors();
        var layout = reader.Read(path, out string rejection);
        if (layout == null) return Fail("no layout: " + (rejection ?? "the collection could not be read"));
        Console.WriteLine($"LAMPS {layout}");
        var report = new byte[layout.FeatureLength];
        report[0] = layout.AttributesId;
        using (var file = SonyHeadsetHid.CreateFile(path, SonyHeadsetHid.GENERIC_READ | SonyHeadsetHid.GENERIC_WRITE,
            SonyHeadsetHid.FILE_SHARE_READ | SonyHeadsetHid.FILE_SHARE_WRITE, IntPtr.Zero, SonyHeadsetHid.OPEN_EXISTING, 0, IntPtr.Zero))
            if (file.IsInvalid || !SonyHeadsetHid.HidD_GetFeature(file, report, (uint)report.Length)) return Fail("the attributes did not come");
        if (!LampArrayProtocol.TryParseAttributes(report, out var attributes)) return Fail("the attributes are too short");
        bool? agree = reader.AttributesAgree(path, layout, report, attributes);
        Console.WriteLine($"LAMPS '{reader.ProductName(path)}' {attributes} agree {agree}");
        return agree == true ? 0 : 1;
    }

    static int Pad(string path)
    {
        IntPtr handle = RecorderReaders.FindCollection(path, out ushort usage, out ushort vendor, out ushort product);
        Console.WriteLine($"PAD handle {handle} usage {usage:X2} {vendor:X4}:{product:X4}");
        // An SDL GUID of a pad read through HIDAPI over USB: bus 3, the IDs
        // and the driver mark h (SDL_joystick.c, SDL_CreateJoystickGUID).
        string guid = $"03000000{Low(vendor)}0000{Low(product)}000000006800";
        var layout = RecorderReaders.WindowsReaders.Make(new RecorderReaders.Facts(null, null, guid, path, vendor, product,
            GamepadLayout: true, GamepadOpened: true, ExtraAxes: false, Touchpad: false, RawAxes: 0, RawButtons: 0, NumAxes: 0, NumHats: 0,
            NumButtons: 0, InstanceId: 0, Hidden: false));
        if (layout?.Plan == null) return Fail("no layout: " + (layout?.Reason ?? "none yet"));
        Console.WriteLine($"PAD {layout.Plan.Controls.Length} controls, reports {string.Join(" ", layout.ReportIds)} of {layout.ReportLength} bytes, {layout.MaxData} data at most");
        var readers = new RecorderReaders.WindowsReaders();
        var reading = new ReaderReading();
        bool any = false;
        for (int look = 0; look < 10; look++)
        {
            readers.Watch(new[] { layout });
            Thread.Sleep(200);
            any = readers.Read(layout, reading);
        }
        if (!any) return Fail("no report came");
        for (int c = 0; c < reading.Values.Length; c++)
            if (reading.Known[c] && (!layout.Plan.Controls[c].IsButton || reading.Values[c] != 0))
                Console.WriteLine($"PAD {layout.Plan.Controls[c]} value {reading.Values[c]}");
        readers.Watch(null);
        Thread.Sleep(2500);
        int open = Directory.GetFileSystemEntries("/proc/self/fd").Count(f => new FileInfo(f).LinkTarget == path);
        Console.WriteLine($"PAD the node is open {open} times 2.5 seconds after the watch");
        return open == 0 ? 0 : 1;
    }

    static int Write(string paths, int count)
    {
        bool taken = true;
        var writers = paths.Split(',').Select(path => new Thread(() => { if (!WriteTo(path, count)) taken = false; })).ToArray();
        foreach (Thread writer in writers) writer.Start();
        foreach (Thread writer in writers) writer.Join();
        Thread.Sleep(1000);
        int open = Directory.GetFileSystemEntries("/proc/self/fd").Count(f => new FileInfo(f).LinkTarget?.StartsWith("/dev/hidraw", StringComparison.Ordinal) == true);
        Console.WriteLine($"WRITE {open} nodes open and {Directory.GetDirectories("/proc/self/task").Length} threads");
        return taken && open == 0 ? 0 : 1;
    }

    static bool WriteTo(string path, int count)
    {
        TakeLoopsTurn();
        string name = Path.GetFileName(path);
        var report = new byte[] { 0x01, 0xF8, 0x09, 0x01, 0, 0, 0, 0 };
        var took = new List<double>(count);
        int refused = 0;
        bool last = true;
        string device = DeviceOf(path);
        for (int n = 1; n <= count; n++)
        {
            // An unplugged device's node number goes to the next device
            // plugged in, which these reports are not for.
            if (DeviceOf(path) is string now && now != device)
            {
                Console.WriteLine($"WRITE {name} is another device since number {n}, which is not sent");
                break;
            }
            System.Buffers.Binary.BinaryPrimitives.WriteInt32BigEndian(report.AsSpan(4), n);
            long from = System.Diagnostics.Stopwatch.GetTimestamp();
            bool ok = RawHidOutput.Write(path, report);
            double ms = System.Diagnostics.Stopwatch.GetElapsedTime(from).TotalMilliseconds;
            if (ms >= 100 || ok != last)
                Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"WRITE {DateTime.Now:HH:mm:ss.fff} {name} number {n} {(ok ? "taken" : "refused")} after {ms:F1} ms"));
            last = ok;
            if (ok) took.Add(ms);
            else
            {
                refused++;
                Thread.Sleep(1);
            }
        }
        took.Sort();
        if (took.Count > 0)
            Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                $"WRITE {name} {took.Count} taken, {refused} refused, median {took[took.Count / 2]:F4} ms, mean {took.Average():F4}, 99 of 100 under {took[took.Count * 99 / 100]:F4}, longest {took[^1]:F4}"));
        RawHidOutput.ResetDevice(path);
        return took.Count > 0;
    }

    static int Start(string path, int count)
    {
        TakeLoopsTurn();
        var report = new byte[] { 0x01, 0xF8, 0x09, 0x01, 0, 0, 0, 0 };
        var took = new List<double>(count);
        int busy = 0, refused = 0, lost = 0;
        var wentOut = new List<int>(count);
        long next = System.Diagnostics.Stopwatch.GetTimestamp();
        for (int n = 1; n <= count; n++)
        {
            System.Buffers.Binary.BinaryPrimitives.WriteInt32BigEndian(report.AsSpan(4), n);
            if (RawHidOutput.StartFailed(path)) lost++;
            long from = System.Diagnostics.Stopwatch.GetTimestamp();
            var start = RawHidOutput.Start(path, report);
            double ms = System.Diagnostics.Stopwatch.GetElapsedTime(from).TotalMilliseconds;
            // The first report opens the node and is waited for.
            if (n > 1) took.Add(ms);
            if (start == RawHidOutput.Started.Taken) wentOut.Add(n);
            else if (start == RawHidOutput.Started.Busy) busy++;
            else refused++;
            next += System.Diagnostics.Stopwatch.Frequency / 500;
            while (System.Diagnostics.Stopwatch.GetTimestamp() < next) Thread.Sleep(1);
        }
        System.Buffers.Binary.BinaryPrimitives.WriteInt32BigEndian(report.AsSpan(4), count + 1);
        bool stopped = RawHidOutput.Write(path, report);
        if (RawHidOutput.StartFailed(path)) lost++;
        RawHidOutput.ResetDevice(path);
        took.Sort();
        Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
            $"START {Path.GetFileName(path)} {wentOut.Count} went out, {busy} left out, {refused} refused, {lost} did not arrive, the last one {(stopped ? "taken" : "refused")}, a call took {took[took.Count / 2]:F4} ms at the median and {took[^1]:F4} at the longest"));
        Console.WriteLine("START numbers " + string.Join(" ", wentOut));
        return stopped && refused == 0 && lost == 0 ? 0 : 1;
    }

    /// <summary>Gives this thread the input loop's turn, by the call the loop
    /// makes at its start (InputManager.PollingLoop).</summary>
    static void TakeLoopsTurn()
    {
        if (s_winshim == null) return;
        IntPtr begin = NativeLibrary.GetExport(NativeLibrary.Load(s_winshim), "timeBeginPeriod");
        Marshal.GetDelegateForFunctionPointer<TimeBeginPeriod>(begin)(1);
    }

    delegate uint TimeBeginPeriod(uint ms);

    /// <summary>The kernel's name for the HID device behind a hidraw node,
    /// whose last part counts up with each device plugged in
    /// (drivers/hid/hid-core.c, hid_add_device), or null when the node is
    /// gone.</summary>
    static string DeviceOf(string path) => Path.GetFileName(new DirectoryInfo($"/sys/class/hidraw/{Path.GetFileName(path)}/device").LinkTarget);

    static string Low(ushort v) => $"{v & 0xFF:x2}{v >> 8:x2}";

    static int Fail(string why)
    {
        Console.WriteLine("FAIL " + why);
        return 1;
    }
}
