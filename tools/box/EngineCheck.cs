// The engine's check: PadForge's pass for the box's slot with no controller,
// no USB device and no socket, on any machine.
//
// A stand-in reading of the box's pad at rest takes the controller's place,
// with what SDL answers at the pad's open (PadFacts). The page's device facts
// (SelectedDeviceCaps) and the slot's motion rows are checked against them.
// With "dualsense", a pad with a gyroscope, an accelerometer and a touchpad
// stands in.
// A thread runs the engine's pass on it every millisecond, as the reader does
// (Reader.cs). Each frame the engine sends goes to an IdentityFeed on
// HIDMaestro's offline controller of the identity (OfflineController), as the
// identity process hands a frame to its controller (Identity.cs, Feeder). The
// report HIDMaestro builds is read back, and its buttons, triggers and sticks
// are decoded as the Xbox 360 pad's input report carries them
// (HIDAPI_DriverXbox360_HandleStatePacket, SDL_hidapi_xbox360.c 356-422),
// which are the values XInput reports.
//
// The page's channel then sets the sticks' dead zones in phases, as the box's
// own dead-zone check does (output-check/dzcheck_box.py): base, both at 30,
// both at 0, both at 30 and at 0 again, the left at the 6.4 percent the box's
// saved settings hold with the right at 0, and the original values, which go
// out just before the page's session closes. The right stick's values go out
// two of the model thread's passes after the left's, as a page sends one
// value at a time, so the frames carry the left's values first. A fresh
// session reads the values back. The time from a phase's first set to the
// first frame that changes, and from its last set to the first frame with the
// final value, is taken on the box's side of the frame, where the engine hands
// it to the wire. From that frame on, every frame carries the final value.
//
// The output cards are then set through the channel as the page's cards set
// them: Keep Controller Awake on the left X at 20 percent and the right Y at
// 10, then with Add Motion, and a SOCD pair on A and B in each mode the card
// offers. The frames show Step 5's results, and the
// engine serves every pass.
//
// Then every SDL button, and each trigger at full pull, is held in turn and
// the engine's report compared with the route's report for the same reading
// (Route.Submit on a second offline controller, as Encode.Frame does). The
// sweep only reports.
//
// The identity then presents xbox-series-xs, xbox-series-xs-bt on its cable
// model, xbox-one-s-full and xbox-360-wired again, each on an offline
// controller of its own:
// the slot's preset follows (Host.Presented), the engine is built again, its
// frames reach the identity, and a left dead zone set before the switches
// still holds and shows in the frames.
//
// A fresh page then measures what the picture's members add to its graph
// and to its changes, at rest and while the stand-in sticks circle once a
// second, and holds three poses, in which the members the picture reads must
// match the frame the identity gets.
//
// Last, the left stick's dead zones are set to 12.5, or to 7.5 when the run
// started from 10 or more, and the check waits for the settings push to save
// them to DIR's settings file once 2 s pass with no edit (SettingsPush). Then
// they are set half a point higher and the run stops at once, so the model's
// closing save writes them (Host.Run). The run leaves them there. A run that
// starts with that file checks that the slot loaded it: the page reads the
// file's dead zones back, and the base phase's frames show the left stick
// centered by them. So two runs in one DIR check a stop and a start.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using BoxModel;
using HIDMaestro;

namespace BoxBridge;

static class EngineCheck
{
    const string ProfileId = "xbox-360-wired";

    // The box's pad, an Xbox Series X controller read through SDL, as the
    // reader names it and its IDs and what SDL answers at its open
    // (PadFacts), and a reading of it at rest in SDL's terms, Y down positive
    // (PadReading). With "dualsense", a pad with a gyroscope, an
    // accelerometer and a touchpad takes its place, at the same rest.
    static readonly PadIdentity XboxPad = new("Xbox Series X Controller", 0x045e, 0x0b12,
        new PadFacts(true, true, false, false, false, false, 0, ""));
    static readonly PadIdentity DualSensePad = new("DualSense Wireless Controller", 0x054c, 0x0ce6,
        new PadFacts(true, false, true, true, false, false, 1, ""));
    static PadIdentity Pad = XboxPad;
    const short RestLx = 854, RestLy = -209, RestRx = 1411, RestRy = 65;

    /// <summary>A set reaches the frames within this time, or the phase
    /// fails. The model thread's sync runs every 33 ms (Host.PassMs) and the
    /// pass every millisecond. The tier-1 push runs every 250 ms
    /// (SettingsPush), so a set it alone carried would take longer.</summary>
    const double SetToFrameLimitMs = 150;

    /// <summary>One report as XInput reads it: wButtons, the triggers and
    /// the sticks, Y up positive. At is the Stopwatch time the engine handed
    /// the frame to the wire.</summary>
    readonly record struct Report(long At, int Buttons, int Lt, int Rt, short Lx, short Ly, short Rx, short Ry)
    {
        public (short, short, short, short) Sticks => (Lx, Ly, Rx, Ry);
        public string SticksText => $"LX {Lx} LY {Ly} RX {Rx} RY {Ry}";
        public string ButtonsText => $"buttons {Buttons:x4} LT {Lt} RT {Rt}";
    }

    /// <summary>The Xbox 360 pad's input report (SDL_hidapi_xbox360.c 445
    /// and 369-419): 0x00, its length 0x14, the buttons in bytes 2 and 3,
    /// the triggers in bytes 4 and 5, then LX, LY, RX and RY as little-endian
    /// int16 with Y up positive. Null for any other report.</summary>
    static Report? Decode(byte[] r, int n, long at)
    {
        if (n < 14 || r[0] != 0x00 || r[1] != 0x14) return null;
        return new Report(at, r[2] | r[3] << 8, r[4], r[5],
            (short)(r[6] | r[7] << 8), (short)(r[8] | r[9] << 8),
            (short)(r[10] | r[11] << 8), (short)(r[12] | r[13] << 8));
    }

    public static int Run(string dir, string? standIn = null)
    {
        if (standIn is not (null or "dualsense"))
        {
            Console.Error.WriteLine("engine-check takes a folder and, for a DualSense-like pad, dualsense");
            return 2;
        }
        Pad = standIn == "dualsense" ? DualSensePad : XboxPad;
        Directory.CreateDirectory(dir);
        var clock = Stopwatch.StartNew();
        int failed = 0;
        void Line(string s)
        {
            lock (clock) Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{clock.Elapsed.TotalSeconds:F3} {s}"));
        }
        void Check(bool ok, string what)
        {
            if (!ok) failed++;
            Line((ok ? "PASS " : "FAIL ") + what);
        }
        static double Ms(long from, long to) => (to - from) * 1000.0 / Stopwatch.Frequency;

        WireRoundTrip(Line, Check);

        // The identity's controller and the route's reports, all made before
        // any thread starts: HIDMaestro keeps its section views in
        // dictionaries the process shares (OfflineController, Box.Probe).
        var entry = Catalog.Find(ProfileId) ?? throw new InvalidOperationException($"no profile '{ProfileId}' in the catalog");
        using var identity = new OfflineController(entry.Profile);
        using var reference = new OfflineController(entry.Profile);
        // The page's poses as the box sends them (Box.InputPose and
        // Box.OutputPose's engine branch), with the identity's button probe.
        using var probe = Box.Probe.Open(entry, s => Line("probe: " + s));
        Line($"identity {ProfileId}: form {identity.Form}, HID interface {identity.Descriptors.HasHidInterface}, "
             + $"own report {identity.OwnReportSize} bytes");
        var route = new Route(reference.HmProfile);
        var refBuffer = new byte[reference.Capacity];
        Report? RouteReport(in PadInput p)
        {
            route.Submit(reference.Controller, p, frozen: true);
            int n = reference.ReadFrame(refBuffer, out _);
            return n > 0 ? Decode(refBuffer, n, 0) : null;
        }
        static PadInput Input(uint buttons, short lt, short rt) => new()
        {
            LeftX = RestLx, LeftY = RestLy, RightX = RestRx, RightY = RestRy,
            LeftTrigger = lt, RightTrigger = rt, Buttons = buttons, XboxMisc1 = true,
        };
        var cases = new List<(string Name, uint Buttons, short Lt, short Rt)>();
        for (int b = 0; b < 26; b++) cases.Add(($"SDL button {b}", 1u << b, 0, 0));
        cases.Add(("left trigger full", 0, 32767, 0));
        cases.Add(("right trigger full", 0, 0, 32767));
        var routeRest = RouteReport(Input(0, 0, 0));
        var routeCases = cases.Select(c => RouteReport(Input(c.Buttons, c.Lt, c.Rt))).ToArray();
        if (routeRest is not { } rr)
        {
            Check(false, "the route's report at rest decodes as an Xbox 360 report");
            return 1;
        }
        Line($"route at rest: {rr.SticksText}, {rr.ButtonsText}");

        // The identity's end of the wire.
        using var feed = new IdentityFeed(identity.Controller, identity.HmProfile);
        Line($"identity feed lane {feed.Lane}");
        var reports = new List<Report>();
        var report = new byte[identity.Capacity];
        int reportLength = 0;
        long frames = 0, undecoded = 0, feedErrors = 0;
        string? feedError = null;
        // Another preset's identity, while the preset phase presents one.
        OtherIdentity? otherIdentity = null;
        bool Send(ReadOnlySpan<byte> datagram)
        {
            long at = Stopwatch.GetTimestamp();
            frames++;
            if (Volatile.Read(ref otherIdentity) is { } other)
            {
                try { other.Take(datagram); }
                catch (Exception e)
                {
                    feedErrors++;
                    feedError ??= $"{e.GetType().Name}: {e.Message}";
                }
                return true;
            }
            try { feed.Take(datagram); }
            catch (Exception e)
            {
                feedErrors++;
                feedError ??= $"{e.GetType().Name}: {e.Message}";
                return true;
            }
            int n = identity.ReadFrame(report, out _);
            lock (reports)
            {
                if (n > 0) reportLength = n;
                if (Decode(report, reportLength, at) is { } r) reports.Add(r);
                else undecoded++;
            }
            return true;
        }

        // The model and the pad thread.
        long sequence = 1;
        object reading = new PadReading(Pad.Name, Pad.Vendor, Pad.Product, sequence,
            RestLx, RestLy, RestRx, RestRy, 0, 0, 0, Pad.Facts.Touchpads, Pad.Facts);
        short stickLx = RestLx, stickLy = RestLy, stickRx = RestRx, stickRy = RestRy, heldLt = 0, heldRt = 0;
        uint heldButtons = 0;
        void Publish() => Volatile.Write(ref reading, new PadReading(Pad.Name, Pad.Vendor, Pad.Product, ++sequence,
            stickLx, stickLy, stickRx, stickRy, heldLt, heldRt, heldButtons, Pad.Facts.Touchpads, Pad.Facts));
        void SetReading(uint buttons, short lt, short rt)
        {
            (heldButtons, heldLt, heldRt) = (buttons, lt, rt);
            Publish();
        }
        void SetSticks(short lx, short ly, short rx, short ry)
        {
            (stickLx, stickLy, stickRx, stickRy) = (lx, ly, rx, ry);
            Publish();
        }
        // The box's lines, the port's and the model's, kept for the checks.
        var boxLog = new List<string>();
        void BoxLine(string s)
        {
            lock (boxLog) boxLog.Add(s);
            Line("box: " + s);
        }
        int BoxLines(string text)
        {
            lock (boxLog) return boxLog.Count(l => l == text);
        }
        bool BoxSaid(string part) => BoxCount(part) > 0;
        int BoxCount(string part)
        {
            lock (boxLog) return boxLog.Count(l => l.Contains(part, StringComparison.Ordinal));
        }
        List<string> BoxLog()
        {
            lock (boxLog) return boxLog.ToList();
        }
        // The slot's settings file as the last run left it.
        string settingsFile = Path.Combine(dir, "settings.xml");
        var fileBefore = FileDeadZones(settingsFile);
        Line(fileBefore is { } fb0
            ? string.Create(CultureInfo.InvariantCulture, $"settings file at the start: left stick DeadZoneX {fb0.X} DeadZoneY {fb0.Y}")
            : "no settings file at the start");
        var port = new EnginePort(BoxLine);
        port.Presenting(ProfileId);
        var host = new Host(settingsFile, () => (PadReading)Volatile.Read(ref reading),
            BoxLine, port, Box.Probe.DeliversEveryReport, Send);
        // The identity presents its profile before the slot is built, as the
        // box's first switch does (Box.cs, Supervisor.Presented).
        host.Presented(ProfileId);
        host.Start();
        bool stop = false;
        long passes = 0, served = 0;
        var pad = new Thread(() =>
        {
            while (!Volatile.Read(ref stop))
            {
                var r = (PadReading)Volatile.Read(ref reading);
                if (port.Pass(in r)) served++;
                passes++;
                Thread.Sleep(1);
            }
        }) { IsBackground = true, Name = "pad" };
        pad.Start();

        Session? session = null;
        double? closing = null;
        try
        {
            var inbox = new BlockingCollection<string>();
            session = host.Open(m => { inbox.Add(m); return true; });
            var sticks = Graph(inbox, 20000);
            Check(sticks.Count == 2, $"the graph holds both sticks' StickConfigItems ({sticks.Count})");
            if (sticks.Count == 0) return 1;
            foreach (var (id, s) in sticks)
                Line($"stick #{id}: {string.Join(", ", s.Select(kv => kv.Key + " " + kv.Value))}");

            Report Last()
            {
                lock (reports) return reports[^1];
            }
            JsonObject? EngineOutputPose()
            {
                var frameBytes = new byte[EngineWire.MaxSize];
                if (!port.TryOutput(out var engineOutput, frameBytes, out int frameLength)) return null;
                return Box.EnginePose(engineOutput,
                    probe?.HidOfFrame(frameBytes.AsSpan(0, frameLength)) ?? Array.Empty<int>());
            }
            JsonObject InputPoseNow()
            {
                var r = (PadReading)Volatile.Read(ref reading);
                var input = new PadInput
                {
                    LeftX = r.LeftX, LeftY = r.LeftY, RightX = r.RightX, RightY = r.RightY,
                    LeftTrigger = r.LeftTrigger, RightTrigger = r.RightTrigger, Buttons = r.Buttons, Touchpads = r.Touchpads,
                };
                return Box.InputPose(new PadReader.State(new PadReader.PadInfo(r.Name, r.Vendor, r.Product, Sdl.TypeXboxOne),
                    input, r.Sequence, 0, 0, 0, 0, 0));
            }
            int Count()
            {
                lock (reports) return reports.Count;
            }
            List<Report> Since(int from)
            {
                lock (reports) return reports.GetRange(from, reports.Count - from);
            }
            void Set(long id, string prop, string value) =>
                session!.Receive($"{{\"op\":\"set\",\"id\":{id},\"prop\":\"{prop}\",\"value\":{value}}}");

            var waited = Stopwatch.StartNew();
            while (Count() == 0 && waited.ElapsedMilliseconds < 20000) Thread.Sleep(10);
            Check(Count() > 0, "the engine serves the slot and its frames reach the identity");
            if (Count() == 0) return 1;
            Thread.Sleep(300);

            // The device row's facts (Slot.FillDevice): what the pad page's
            // groups are shown and hidden by (SelectedDeviceCaps), and the
            // motion rows a filled row could give the slot. PadForge adds a
            // Motion Gyro or Motion Accel row only on a PlayStation or
            // Nintendo slot, or an Extended slot on a Valve profile
            // (MappingSetMigrator.cs 769-782, from SettingsService.cs 711-759),
            // and the pass hands a slot with one to the route
            // (InputManager.BoxPassRefusal).
            var inbox6 = new BlockingCollection<string>();
            using (var factsPage = host.Open(m => { inbox6.Add(m); return true; }))
            {
                string? factsGraph = null;
                var factsWait = Stopwatch.StartNew();
                while (factsGraph == null && factsWait.ElapsedMilliseconds < 10000)
                {
                    if (!inbox6.TryTake(out var m, 100)) continue;
                    if (m.Contains("\"op\":\"graph\"", StringComparison.Ordinal)) factsGraph = m;
                }
                Check(factsGraph != null, "facts: a fresh page gets the graph");
                if (factsGraph != null)
                {
                    using var factsDoc = JsonDocument.Parse(factsGraph);
                    var root = factsDoc.RootElement.GetProperty("root");
                    var capsObjects = new Dictionary<long, Dictionary<string, string>>();
                    Walk(root, capsObjects, "SelectedDeviceCaps");
                    var caps = capsObjects.Values.FirstOrDefault() ?? new Dictionary<string, string>();
                    string Cap(string n) => caps.GetValueOrDefault(n, "missing");
                    Line("FACTS SelectedDeviceCaps: " + string.Join(", ", caps.Where(kv => !kv.Key.StartsWith("$"))
                        .Select(kv => kv.Key + " " + kv.Value)));
                    if (Pad.Facts.HasGyro)
                        Check(Cap("hasGyro") == "true" && Cap("hasTouchpad") == "true",
                            $"facts: the pad's gyroscope and touchpad read true (hasGyro {Cap("hasGyro")}, "
                            + $"hasGyroRate {Cap("hasGyroRate")}, hasTouchpad {Cap("hasTouchpad")})");
                    else
                        Check(Cap("hasGyro") == "false" && Cap("hasGyroRate") == "false" && Cap("hasTouchpad") == "false",
                            $"facts: no gyroscope, gyro rate or touchpad, each a known false (hasGyro {Cap("hasGyro")}, "
                            + $"hasGyroRate {Cap("hasGyroRate")}, hasTouchpad {Cap("hasTouchpad")})");
                    var motionRows = MotionRows(root);
                    Line("FACTS the slot's motion rows: " + (motionRows.Count == 0 ? "none" : string.Join(", ", motionRows)));
                    Check(motionRows.Count == 0 && BoxCount("so the route serves the slot") == 0,
                        "facts: the slot has no motion row, and nothing hands it to the route");
                }
            }

            // The left and right sticks' items, by the item's Index.
            long leftId = sticks.First(kv => kv.Value.GetValueOrDefault("Index") == "0").Key;
            long rightId = sticks.First(kv => kv.Value.GetValueOrDefault("Index") == "1").Key;
            static bool Same(string json, double v) =>
                double.TryParse(json, NumberStyles.Float, CultureInfo.InvariantCulture, out double d) && Math.Abs(d - v) < 1e-9;
            if (fileBefore is { } fb)
            {
                Check(BoxSaid("Settings loaded from " + settingsFile), "a start with a settings file loads it");
                Check(Same(sticks[leftId]["DeadZoneX"], fb.X) && Same(sticks[leftId]["DeadZoneY"], fb.Y),
                    $"the left stick reads the file's dead zones back (DeadZoneX {sticks[leftId]["DeadZoneX"]} DeadZoneY {sticks[leftId]["DeadZoneY"]})");
            }
            else
                Check(BoxSaid("Settings of a fresh install, written to " + settingsFile), "a start with no settings file takes a fresh install's");
            var steady = new Dictionary<string, Report>();
            // Each phase's values for the left and the right stick, both
            // axes, or null to leave them. "box" is the left dead zone the
            // box's saved settings hold, 6.4 percent, with the right at 0.
            // "restore" writes the original values back, and the page's
            // session closes right after.
            var phases = new (string Name, string? Left, string? Right, int HoldMs)[]
            {
                ("base", null, null, 1000), ("dz30", "30", "30", 1500), ("dz0", "0", "0", 1500),
                ("dz30 again", "30", "30", 1500), ("dz0 again", "0", "0", 1500),
                ("box", "6.4", "0", 1500), ("restore", "orig", "orig", 1500),
            };
            foreach (var (name, left, right, hold) in phases)
            {
                var before = Last();
                int from = Count();
                long setAt = Stopwatch.GetTimestamp(), lastSetAt = setAt;
                bool firstStick = true;
                foreach (var (id, value) in new[] { (leftId, left), (rightId, right) })
                {
                    if (value == null) continue;
                    // The right stick's values go out two of the model
                    // thread's passes after the left's (Host.PassMs), as a
                    // page sends one value at a time, so a sync carries the
                    // left's before the right's and the frames show both
                    // steps.
                    if (!firstStick) Thread.Sleep(2 * Host.PassMs);
                    firstStick = false;
                    foreach (string prop in new[] { "DeadZoneX", "DeadZoneY" })
                        Set(id, prop, value == "orig" ? sticks[id][prop] : value);
                    lastSetAt = Stopwatch.GetTimestamp();
                }
                if (left == "orig")
                {
                    session!.Dispose();
                    session = null;
                }
                Thread.Sleep(hold);
                var seen = Since(from);
                var end = seen.Count > 0 ? seen[^1] : before;
                steady[name] = end;
                int firstChange = seen.FindIndex(r => r.Sticks != before.Sticks);
                int firstFinal = seen.FindIndex(r => r.Sticks == end.Sticks);
                double maxGap = 0;
                for (int i = 1; i < seen.Count; i++) maxGap = Math.Max(maxGap, Ms(seen[i - 1].At, seen[i].At));
                // Frames between the first change and the final value carry
                // what the sets made so far give. From the first frame with
                // the final value on, every frame carries it.
                int flaps = firstFinal < 0 ? 0 : seen.Skip(firstFinal).Count(r => r.Sticks != end.Sticks);
                var onTheWay = firstChange < 0 || firstFinal <= firstChange
                    ? new List<Report>() : seen.GetRange(firstChange, firstFinal - firstChange);
                string timing = firstChange < 0 ? "no change" : string.Create(CultureInfo.InvariantCulture,
                    $"first change {Ms(setAt, seen[firstChange].At):F1} ms and final value "
                    + $"{Ms(setAt, seen[firstFinal].At):F1} ms after the first set");
                string steps = onTheWay.Count == 0 ? "" : ", on the way " + string.Join(", ",
                    onTheWay.GroupBy(r => r.Sticks).Select(g => $"{g.First().SticksText} ({g.Count()} frames)"));
                Line(string.Create(CultureInfo.InvariantCulture,
                    $"PHASE {name}: {end.SticksText}, {seen.Count} frames in {hold} ms, longest gap {maxGap:F1} ms, {timing}{steps}, "
                    + $"{flaps} frames off the final value after it"));
                // A set whose values the frames already carried changes
                // nothing to time. The value checks below catch a set that
                // never arrived.
                if (left != null && end.Sticks != before.Sticks)
                {
                    bool inTime = firstChange >= 0 && Ms(setAt, seen[firstChange].At) <= SetToFrameLimitMs;
                    Check(inTime, $"{name}: the first set reaches the frames within {SetToFrameLimitMs} ms");
                    // A final value the left's set already gave arrived
                    // before the last set, which is in time.
                    bool finalInTime = firstFinal >= 0 && Ms(lastSetAt, seen[firstFinal].At) <= SetToFrameLimitMs;
                    Check(finalInTime, $"{name}: the final value reaches the frames within {SetToFrameLimitMs} ms of the last set");
                }
                Check(flaps == 0, $"{name}: every frame from the first with the final value on carries it");

                // The page's poses at the phase's end: the output pose from
                // the engine's combined output (Box.OutputPose), the input
                // pose from the reading (Box.InputPose). With the dead zones
                // at 30 the output pose reads both sticks centered and the
                // input pose the reading at rest. At 0 the two agree.
                if (name is "dz30" or "dz0")
                {
                    var outPose = EngineOutputPose();
                    var inPose = InputPoseNow();
                    string Sticks(JsonObject? o) => o == null ? "none"
                        : string.Join(" ", new[] { "lx", "ly", "rx", "ry" }.Select(k => $"{k} {o[k]}"));
                    Line($"POSES {name}: output {Sticks(outPose)}, input {Sticks(inPose)}");
                    bool restIn = inPose["lx"]!.GetValue<double>() == Math.Round(RestLx / 32767.0, 3)
                        && inPose["ly"]!.GetValue<double>() == Math.Round(-RestLy / 32767.0, 3)
                        && inPose["rx"]!.GetValue<double>() == Math.Round(RestRx / 32767.0, 3)
                        && inPose["ry"]!.GetValue<double>() == Math.Round(-RestRy / 32767.0, 3);
                    bool outOk = outPose != null && (name == "dz30"
                        ? new[] { "lx", "ly", "rx", "ry" }.All(k => outPose[k]!.GetValue<double>() == 0)
                        : new[] { "lx", "ly", "rx", "ry" }.All(k => Math.Abs(outPose[k]!.GetValue<double>() - inPose[k]!.GetValue<double>()) <= 0.001));
                    Check(restIn && outOk, name == "dz30"
                        ? "dz30: the output pose reads both sticks centered, the input pose the reading at rest"
                        : "dz0: the output pose reads the reading's sticks, within the pass's rounding");
                    var keys = outPose == null ? "" : string.Join(",", outPose.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal));
                    Check(keys == "hid,lit,lt,lx,ly,rt,rx,ry,type",
                        $"{name}: the engine's output pose has the route's members ({keys})");
                }
            }

            // A stick at rest inside its dead zone leaves Step 3 centered, 0
            // on both axes (ApplyPostDeadZone, InputManager.Step3.
            // UpdateOutputStates.cs 2068-2069, and ApplySingleDeadZone).
            // PadForge hands a centered X to HIDMaestro as (0 + 32768) / 65535
            // and a centered Y as (32768 - 0) / 65535
            // (HMaestroVirtualController.cs 1045-1048), and HIDMaestro writes
            // min + RoundHalfEven(c x 65535) with c = 1 - v on the report's
            // inverted Y (WireArith.Linear, WireArith.cs 36-46): X 0, Y -1.
            const short CenterX = 0, CenterY = -1;
            var b = steady["base"];
            var z = steady["dz0"];
            var big = steady["dz30"];
            var box = steady["box"];
            Check(Math.Abs(z.Lx - rr.Lx) <= 1 && Math.Abs(z.Ly - rr.Ly) <= 1 && Math.Abs(z.Rx - rr.Rx) <= 1 && Math.Abs(z.Ry - rr.Ry) <= 1,
                $"dz0: both sticks within 1 of the route's values ({z.SticksText} against {rr.SticksText})");
            Check(big.Sticks == (CenterX, CenterY, CenterX, CenterY), $"dz30: both sticks centered ({big.SticksText})");
            Check(steady["dz30 again"].Sticks == big.Sticks && steady["dz0 again"].Sticks == z.Sticks,
                $"dz30 again and dz0 again: the values of dz30 and dz0 ({steady["dz30 again"].SticksText}, {steady["dz0 again"].SticksText})");
            Check(box.Lx == CenterX && box.Ly == CenterY && box.Rx == z.Rx && box.Ry == z.Ry,
                $"box: the left stick centered, the right as in dz0 ({box.SticksText})");
            Check(steady["restore"].Sticks == b.Sticks, $"restore: the same values as base ({steady["restore"].SticksText})");
            // The rest point lies at 2.6 percent on X and 0.6 on Y, inside any
            // left dead zone of 5 percent or more.
            if (fileBefore is { X: >= 5, Y: >= 5 })
                Check(b.Lx == CenterX && b.Ly == CenterY, $"base: the loaded left dead zones center the left stick ({b.SticksText})");
            bool originalsZero = sticks.Values.All(s => s["DeadZoneX"] == "0" && s["DeadZoneY"] == "0");
            if (originalsZero)
                Check(b.Sticks == z.Sticks, "base: the sticks, whose dead zones are 0, read as in dz0");
            else
                Line($"base: {b.SticksText}");

            // A fresh session reads the original values back.
            Thread.Sleep(300);
            var inbox2 = new BlockingCollection<string>();
            using (var again = host.Open(m => { inbox2.Add(m); return true; }))
            {
                var after = Graph(inbox2, 10000);
                foreach (var (id, s) in sticks)
                {
                    after.TryGetValue(id, out var a);
                    string got = a == null ? "missing" : $"DeadZoneX {a["DeadZoneX"]} DeadZoneY {a["DeadZoneY"]}";
                    Check(a != null && a["DeadZoneX"] == s["DeadZoneX"] && a["DeadZoneY"] == s["DeadZoneY"],
                        $"restore: stick #{id} reads back {got} on a fresh session");
                }
            }

            // The output cards under the pad's picture (PadViewModel.cs
            // 7969-8345), set through the page's channel as the cards send
            // their sets and commands. Step 5
            // runs both on the slot's final output (Step5 2550-2584), so the
            // engine serves the slot all along and no line hands it to the
            // route.
            var inbox4 = new BlockingCollection<string>();
            using (var cards = host.Open(m => { inbox4.Add(m); return true; }))
            {
                var pads = Graph(inbox4, 10000, "PadViewModel");
                Check(pads.Count == 1, $"the graph holds the slot's PadViewModel ({pads.Count})");
                if (pads.Count == 1)
                {
                    var (padId, padMembers) = pads.First();
                    Check(padMembers.GetValueOrDefault("KeepAwakeCardVisible") == "true"
                          && padMembers.GetValueOrDefault("SocdCardVisible") == "true",
                        "the pad shows the Keep Controller Awake and SOCD cards");
                    void PadSet(string prop, string json) => cards.Receive(
                        $"{{\"op\":\"set\",\"id\":{padId},\"prop\":\"{prop}\",\"value\":{json}}}");
                    void PadInvoke(string command) => cards.Receive(
                        $"{{\"op\":\"invoke\",\"id\":{padId},\"command\":\"{command}\",\"arg\":null}}");
                    int routeLines = BoxCount("so the route serves the slot");
                    long servedFrom = Volatile.Read(ref served), passesFrom = Volatile.Read(ref passes);

                    // Keep Controller Awake: the held axis at the level of its
                    // deflection while the stick rests (ApplyKeepAwake, Step5
                    // 203-223, and KeepAwakeLevel, 256-275). The report's X
                    // carries the level and its Y the level less 1, as a
                    // centered Y reads -1 (CenterY below).
                    var rest = Last();
                    foreach (var (axis, pct) in new[] { ("LX", 20), ("RY", 10) })
                    {
                        PadSet("KeepAwakeAxis", $"\"{axis}\"");
                        PadSet("KeepAwakeDeflection", pct.ToString(CultureInfo.InvariantCulture));
                        PadSet("KeepAwakeEnabled", "true");
                        Thread.Sleep(300);
                        var held = Last();
                        int level = 32767 * pct / 100;
                        bool ok = axis == "LX"
                            ? held.Lx == level && held.Ly == rest.Ly && held.Rx == rest.Rx && held.Ry == rest.Ry
                            : held.Ry == level - 1 && held.Lx == rest.Lx && held.Ly == rest.Ly && held.Rx == rest.Rx;
                        Line($"PHASE keep awake {axis} at {pct} percent: {held.SticksText}");
                        Check(ok, $"keep awake {axis} at {pct} percent: {axis} holds {(axis == "LX" ? level : level - 1)} and the other axes rest");
                    }
                    PadSet("KeepAwakeAxis", "\"LX\"");
                    PadSet("KeepAwakeDeflection", "20");
                    PadSet("KeepAwakeMotion", "true");
                    Thread.Sleep(100);
                    int motionFrom = Count();
                    Thread.Sleep(1000);
                    var swept = Since(motionFrom).Select(r => (int)r.Lx).ToList();
                    int motionLevel = 32767 * 20 / 100, band = motionLevel / 4, lo = motionLevel - band / 2, hi = lo + band;
                    int min = swept.Count > 0 ? swept.Min() : 0, max = swept.Count > 0 ? swept.Max() : 0;
                    Line($"PHASE keep awake motion: {swept.Count} frames in 1000 ms, LX {min} to {max}, {swept.Distinct().Count()} values");
                    Check(swept.Count > 0 && min >= lo && max <= hi && min <= lo + 100 && max >= hi - 100,
                        $"keep awake motion: LX sweeps the band {lo} to {hi}");
                    PadSet("KeepAwakeMotion", "false");
                    PadSet("KeepAwakeEnabled", "false");
                    Thread.Sleep(300);
                    Check(Last().Sticks == rest.Sticks, $"keep awake off: the sticks rest again ({Last().SticksText})");

                    // Button SOCD: the card adds a DPadLeft:DPadRight pair
                    // (PadViewModel.cs 8308-8322). An SDL gamepad's D-pad
                    // reaches the engine as one POV (SdlDeviceWrapper.cs
                    // 2183-2189), which cannot hold left and right at once,
                    // so the check sets the pair's buttons to A and B
                    // (SlotSocdPairItem, 8387-8410). Each mode the card offers
                    // (8126-8139) then cleans the pair as SocdCleaner.StepPair
                    // rules (SocdCleaner.cs 120-168). SDL's South and East are
                    // buttons 0 and 1, XInput's A and B 0x1000 and 0x2000.
                    PadInvoke("AddSocdPairCommand");
                    long pairId = -1;
                    var waitPair = Stopwatch.StartNew();
                    while (pairId < 0 && waitPair.ElapsedMilliseconds < 5000)
                    {
                        if (!inbox4.TryTake(out var m, 100)) continue;
                        using var doc = JsonDocument.Parse(m);
                        var msg = doc.RootElement;
                        if (msg.ValueKind == JsonValueKind.Object
                            && msg.TryGetProperty("op", out var op) && op.GetString() == "change"
                            && msg.TryGetProperty("prop", out var prop) && prop.GetString() == "SocdPairItems"
                            && msg.TryGetProperty("value", out var items) && items.ValueKind == JsonValueKind.Array
                            && items.GetArrayLength() > 0)
                        {
                            var newest = items[items.GetArrayLength() - 1];
                            if (newest.TryGetProperty("$id", out var pid) || newest.TryGetProperty("$ref", out pid))
                                pairId = pid.GetInt64();
                        }
                    }
                    Check(pairId >= 0, "socd: the card's new pair reaches the page");
                    foreach (var (member, target) in new[] { ("TargetA", "ButtonA"), ("TargetB", "ButtonB") })
                        cards.Receive($"{{\"op\":\"set\",\"id\":{pairId},\"prop\":\"{member}\",\"value\":\"{target}\"}}");
                    const uint SdlA = 1u << 0, SdlB = 1u << 1;
                    const int XA = 0x1000, XB = 0x2000;
                    var steps = new (string Name, uint Held)[]
                    {
                        ("A", SdlA), ("then B", SdlA | SdlB), ("A let go", SdlB),
                        ("then A", SdlA | SdlB), ("both let go", 0),
                    };
                    var expected = new Dictionary<string, int[]>
                    {
                        ["LastWins"] = new[] { XA, XB, XB, XA, 0 },
                        ["Neutral"] = new[] { XA, 0, XB, 0, 0 },
                        ["FirstWins"] = new[] { XA, XA, XB, XB, 0 },
                        [""] = new[] { XA, XA | XB, XB, XA | XB, 0 },
                    };
                    foreach (string mode in new[] { "LastWins", "Neutral", "FirstWins", "" })
                    {
                        PadSet("SocdMode", $"\"{mode}\"");
                        Thread.Sleep(100);
                        var got = steps.Select(st => Sweep(st.Held, 0, 0).Buttons & (XA | XB)).ToArray();
                        string name = mode.Length == 0 ? "off" : mode;
                        Line($"PHASE socd {name}: " + string.Join(", ", steps.Select((st, i) => $"{st.Name} {got[i]:x4}")));
                        Check(got.SequenceEqual(expected[mode]), $"socd {name}: A and B as StepPair gives them ("
                            + string.Join(" ", expected[mode].Select(v => v.ToString("x4", CultureInfo.InvariantCulture))) + ")");
                    }
                    PadInvoke("ResetSocdCardCommand");
                    PadInvoke("ResetKeepAwakeCardCommand");
                    Thread.Sleep(100);

                    long servedDelta = Volatile.Read(ref served) - servedFrom, passesDelta = Volatile.Read(ref passes) - passesFrom;
                    Line($"PHASE cards: {passesDelta} passes of the pad thread, {servedDelta} served by the engine");
                    Check(BoxCount("so the route serves the slot") == routeLines && passesDelta - servedDelta <= 2,
                        "cards: the engine serves every pass, and nothing hands the slot to the route");
                }
            }

            // The sweep: each control against the route, report only.
            int same = 0;
            var different = new List<string>();
            for (int i = 0; i < cases.Count; i++)
            {
                var c = cases[i];
                var held = Sweep(c.Buttons, c.Lt, c.Rt);
                Sweep(0, 0, 0);
                var want = routeCases[i];
                string engineText = held.ButtonsText;
                string routeText = want?.ButtonsText ?? "no report";
                if (want is { } w && w.Buttons == held.Buttons && w.Lt == held.Lt && w.Rt == held.Rt) same++;
                else different.Add($"{c.Name}: engine {engineText}, route {routeText}");
            }
            Line($"SWEEP {same} of {cases.Count} controls give the route's buttons and triggers");
            foreach (string d in different) Line("SWEEP differs, " + d);

            // The pad's picture: the members it reads (PadGraphMembers.Pad,
            // PadViewModel.cs 2018-2183 and 8728), mirrored from the engine's
            // combined output on each pass of the model thread
            // (InputService.MirrorPad, InputService.cs 3242, 3247 and 3257).
            // The check measures what they add to a page's graph and to its
            // changes while the stand-in sticks move, and compares what the
            // picture would read with the frame the identity gets.
            var inbox5 = new BlockingCollection<string>();
            using (var picture = host.Open(m => { inbox5.Add(m); return true; }))
            {
                string? graphText = null;
                var graphWait = Stopwatch.StartNew();
                while (graphText == null && graphWait.ElapsedMilliseconds < 10000)
                {
                    if (!inbox5.TryTake(out var m, 100)) continue;
                    if (m.Contains("\"op\":\"graph\"", StringComparison.Ordinal)) graphText = m;
                }
                Check(graphText != null, "picture: a fresh page gets the graph");
                if (graphText != null)
                {
                    using var graphDoc = JsonDocument.Parse(graphText);
                    var padObjects = new Dictionary<long, Dictionary<string, string>>();
                    Walk(graphDoc.RootElement.GetProperty("root"), padObjects, "PadViewModel");
                    var (picId, values) = padObjects.First();
                    var missing = PictureMembers.Where(n => !values.ContainsKey(n)).ToList();
                    Check(missing.Count == 0, $"picture: the pad carries the picture's {PictureMembers.Length} members"
                        + (missing.Count > 0 ? " (missing " + string.Join(", ", missing) + ")" : ""));
                    // What the members add to the graph: each one's name and
                    // value as the graph writes them, with its comma.
                    int added = PictureMembers.Where(values.ContainsKey)
                        .Sum(n => n.Length + 3 + values[n].Length + 1);
                    Line($"PHASE picture graph: {graphText.Length:N0} characters, {added:N0} of them the picture's members");

                    long msgs = 0, chars = 0, padChanges = 0, padChars = 0;
                    void Drain()
                    {
                        while (inbox5.TryTake(out var m, 0))
                        {
                            msgs++;
                            chars += m.Length;
                            if (!m.StartsWith("{\"op\":\"change\"", StringComparison.Ordinal)) continue;
                            using var doc = JsonDocument.Parse(m);
                            var msg = doc.RootElement;
                            if (msg.GetProperty("id").GetInt64() != picId) continue;
                            string prop = msg.GetProperty("prop").GetString()!;
                            if (Array.IndexOf(PictureMembers, prop) < 0) continue;
                            padChanges++;
                            padChars += m.Length;
                            values[prop] = msg.GetProperty("value").GetRawText();
                        }
                    }
                    (double Msgs, double Chars, double Pad, double PadChars) Rate(Action during, int ms)
                    {
                        Drain();
                        msgs = chars = padChanges = padChars = 0;
                        var w = Stopwatch.StartNew();
                        while (w.ElapsedMilliseconds < ms) { during(); Thread.Sleep(10); }
                        Drain();
                        double s = w.Elapsed.TotalSeconds;
                        return (msgs / s, chars / s, padChanges / s, padChars / s);
                    }
                    var still = Rate(() => { }, 3000);
                    var circle = Stopwatch.StartNew();
                    var moving = Rate(() =>
                    {
                        double a = circle.Elapsed.TotalSeconds * 2 * Math.PI;
                        SetSticks((short)(24000 * Math.Cos(a)), (short)(24000 * Math.Sin(a)),
                            (short)(24000 * Math.Sin(a)), (short)(24000 * Math.Cos(a)));
                    }, 3000);
                    Line(string.Create(CultureInfo.InvariantCulture,
                        $"PHASE picture rate: at rest {still.Msgs:F1} messages and {still.Chars:F0} characters a second, "
                        + $"{still.Pad:F1} picture changes; sticks circling once a second {moving.Msgs:F1} messages and "
                        + $"{moving.Chars:F0} characters a second, of them {moving.Pad:F1} picture changes and {moving.PadChars:F0} characters"));
                    Check(moving.Pad > still.Pad, "picture: the circling sticks change the picture's members");

                    // Held poses: what the picture would read against the
                    // frame. X carries the raw value, Y the raw value less 1
                    // (CenterY below), a trigger its share of 255, and each
                    // button its XInput bit (SDL_hidapi_xbox360.c 369-419).
                    var poses = new (string Name, short Lx, short Ly, short Rx, short Ry, uint Buttons, short Lt, short Rt)[]
                    {
                        ("pose 1", 20000, -15000, -25000, 10000, (1u << 0) | (1u << 10), 32767, 0),
                        ("pose 2", -30000, 30000, 5000, -28000, (1u << 3) | (1u << 11) | (1u << 6), 0, 16000),
                        ("pose 3", 0, 0, 0, 0, (1u << 1) | (1u << 9) | (1u << 14), 8000, 32767),
                    };
                    var bits = new (string Member, int Bit)[]
                    {
                        ("ButtonA", 0x1000), ("ButtonB", 0x2000), ("ButtonX", 0x4000), ("ButtonY", 0x8000),
                        ("LeftShoulder", 0x0100), ("RightShoulder", 0x0200), ("ButtonBack", 0x0020),
                        ("ButtonStart", 0x0010), ("LeftThumbButton", 0x0040), ("RightThumbButton", 0x0080),
                        ("ButtonGuide", 0x0400), ("DPadUp", 0x0001), ("DPadDown", 0x0002),
                        ("DPadLeft", 0x0004), ("DPadRight", 0x0008),
                    };
                    foreach (var pose in poses)
                    {
                        SetSticks(pose.Lx, pose.Ly, pose.Rx, pose.Ry);
                        SetReading(pose.Buttons, pose.Lt, pose.Rt);
                        Thread.Sleep(300);
                        Drain();
                        var frame = Last();
                        int Int(string n) => int.Parse(values[n], CultureInfo.InvariantCulture);
                        double Dbl(string n) => double.Parse(values[n], NumberStyles.Float, CultureInfo.InvariantCulture);
                        int pressed = bits.Where(b => values[b.Member] == "true").Sum(b => b.Bit);
                        bool sticksMatch = frame.Lx == Int("RawThumbLX") && frame.Ly == Math.Max(-32768, Int("RawThumbLY") - 1)
                            && frame.Rx == Int("RawThumbRX") && frame.Ry == Math.Max(-32768, Int("RawThumbRY") - 1);
                        bool triggersMatch = Math.Abs(frame.Lt - Dbl("LeftTrigger") * 255) <= 1
                            && Math.Abs(frame.Rt - Dbl("RightTrigger") * 255) <= 1;
                        Line(string.Create(CultureInfo.InvariantCulture,
                            $"PHASE picture {pose.Name}: picture LX {values["RawThumbLX"]} LY {values["RawThumbLY"]} "
                            + $"RX {values["RawThumbRX"]} RY {values["RawThumbRY"]} LT {Dbl("LeftTrigger"):F4} RT {Dbl("RightTrigger"):F4} "
                            + $"buttons {pressed:x4}; frame {frame.SticksText}, {frame.ButtonsText}"));
                        Check(sticksMatch && triggersMatch && pressed == frame.Buttons,
                            $"picture {pose.Name}: the picture reads what the frame carries");
                        // The output pose's held descriptor buttons come from
                        // the engine's frame. With the default rows they are
                        // the route's for the same reading.
                        var outPose = EngineOutputPose();
                        var r = (PadReading)Volatile.Read(ref reading);
                        var routeHid = probe?.Hid(new PadInput
                        {
                            LeftX = r.LeftX, LeftY = r.LeftY, RightX = r.RightX, RightY = r.RightY,
                            LeftTrigger = r.LeftTrigger, RightTrigger = r.RightTrigger, Buttons = r.Buttons,
                            Touchpads = r.Touchpads, XboxMisc1 = true,
                        }) ?? Array.Empty<int>();
                        string engineHid = outPose?["hid"]?.ToJsonString() ?? "none";
                        string lit = outPose?["lit"]?.ToJsonString() ?? "none";
                        Line($"POSES picture {pose.Name}: output lit {lit} hid {engineHid}, the route's hid [{string.Join(",", routeHid)}]");
                        // An identity with no HID interface has no probe
                        // (Box.Probe.Open), and the host reads no descriptor
                        // button from either.
                        Check(outPose != null && engineHid == "[" + string.Join(",", routeHid) + "]" && (probe == null || routeHid.Length > 0),
                            probe == null
                                ? $"picture {pose.Name}: the identity has no HID interface, so neither pose reads a descriptor button"
                                : $"picture {pose.Name}: the output pose's descriptor buttons come from the engine's frame and match the route's");
                    }
                    SetSticks(RestLx, RestLy, RestRx, RestRy);
                    SetReading(0, 0, 0);
                    Thread.Sleep(200);
                }
            }

            // Presets: the identity presents another profile, the slot's
            // preset follows it (Host.Presented, PadViewModel.cs 355-497) and
            // the engine is built again for it (AnySlotRetiring's rule). A
            // choice of a wireless model presents its cable model
            // (Catalog.Entry.Cable), as the box does. The left stick's dead
            // zone, set before the switches, must hold after each, since a
            // preset of the same type keeps the dead zones.
            var presetInbox = new BlockingCollection<string>();
            using (var presetPage = host.Open(m => { presetInbox.Add(m); return true; }))
            {
                var presetSticks = Graph(presetInbox, 10000);
                long presetLeft = presetSticks.First(kv => kv.Value.GetValueOrDefault("Index") == "0").Key;
                var leftBefore = presetSticks[presetLeft];
                void SetLeftDz(string x, string y)
                {
                    presetPage.Receive($"{{\"op\":\"set\",\"id\":{presetLeft},\"prop\":\"DeadZoneX\",\"value\":{x}}}");
                    presetPage.Receive($"{{\"op\":\"set\",\"id\":{presetLeft},\"prop\":\"DeadZoneY\",\"value\":{y}}}");
                }
                byte[] FrameNow()
                {
                    var o = Volatile.Read(ref otherIdentity);
                    if (o != null) lock (o) return o.Frame.AsSpan(0, o.Length).ToArray();
                    lock (reports) return report.AsSpan(0, reportLength).ToArray();
                }
                long TakenNow() => Volatile.Read(ref otherIdentity)?.Feed.Taken ?? feed.Taken;
                SetLeftDz("25", "25");
                Thread.Sleep(400);
                bool firstSwitch = true;
                foreach (string choice in new[] { "xbox-series-xs", "xbox-series-xs-bt", "xbox-one-s-full", "xbox-360-wired" })
                {
                    string cable = Catalog.Find(choice)?.Cable ?? choice;
                    int switching = BoxCount("the identity is switching, so the route serves the slot");
                    port.Presenting(null);
                    var next = cable == ProfileId ? null : new OtherIdentity(Catalog.Find(cable)!.Profile);
                    var prev = Interlocked.Exchange(ref otherIdentity, next);
                    Thread.Sleep(50);
                    prev?.Dispose();
                    host.Presented(cable);
                    port.Presenting(cable);
                    var wait = Stopwatch.StartNew();
                    while (!BoxSaid("PadForge's pass serves the slot, profile " + cable + ",") && wait.ElapsedMilliseconds < 5000)
                        Thread.Sleep(10);
                    Thread.Sleep(300);
                    long taken0 = TakenNow();
                    Thread.Sleep(300);
                    long taken1 = TakenNow();
                    var pose25 = EngineOutputPose();
                    var bytes25 = FrameNow();
                    SetLeftDz("0", "0");
                    Thread.Sleep(400);
                    var pose0 = EngineOutputPose();
                    var bytes0 = FrameNow();
                    SetLeftDz("25", "25");
                    Thread.Sleep(400);
                    bool presetServed = BoxSaid("PadForge's pass serves the slot, profile " + cable + ",");
                    bool held = pose25 != null && pose25["lx"]!.GetValue<double>() == 0 && pose25["ly"]!.GetValue<double>() == 0;
                    bool raw = pose0 != null && pose0["lx"]!.GetValue<double>() == Math.Round(RestLx / 32767.0, 3);
                    bool inFrames = bytes25.Length > 0 && !bytes25.AsSpan().SequenceEqual(bytes0);
                    string lane = BoxLog().LastOrDefault(l => l.Contains("built for the Xbox slot with preset " + cable + ",", StringComparison.Ordinal)) ?? "no build line";
                    Line($"PRESET {choice} as {cable}: {taken1 - taken0} frames taken in 300 ms, output pose at 25 {PoseSticks(pose25)}, "
                         + $"at 0 {PoseSticks(pose0)}, frame {bytes25.Length} bytes, the dead zone changes it {inFrames}. Box: {lane}");
                    Check(presetServed && taken1 > taken0, $"preset {choice}: the engine serves the identity's {cable} and its frames reach it");
                    Check(held && raw && inFrames, $"preset {choice}: the dead zone set before the switch holds, and 25 against 0 shows in the frames");
                    if (firstSwitch)
                        Check(BoxCount("the identity is switching, so the route serves the slot") > switching
                              && BoxSaid("the identity presents " + cable + ", not the slot's preset " + ProfileId),
                            "the port says when the identity switches and when it presents another preset");
                    firstSwitch = false;
                }
                SetLeftDz(leftBefore["DeadZoneX"], leftBefore["DeadZoneY"]);
                Thread.Sleep(300);
            }

            // Tier 2: the left stick's dead zones set on a page reach the
            // settings file once the quiet time passes with no edit.
            double keep = fileBefore is { X: >= 10 } ? 7.5 : 12.5;
            string savedLine = "model: Settings saved to " + Path.GetFileName(settingsFile) + ".";
            int saves = BoxLines(savedLine);
            var inbox3 = new BlockingCollection<string>();
            using (var keeper = host.Open(m => { inbox3.Add(m); return true; }))
            {
                Graph(inbox3, 10000);
                foreach (string prop in new[] { "DeadZoneX", "DeadZoneY" })
                    keeper.Receive(string.Create(CultureInfo.InvariantCulture,
                        $"{{\"op\":\"set\",\"id\":{leftId},\"prop\":\"{prop}\",\"value\":{keep}}}"));
                var since = Stopwatch.StartNew();
                while (BoxLines(savedLine) == saves && since.ElapsedMilliseconds < 6000) Thread.Sleep(5);
                double savedMs = since.Elapsed.TotalMilliseconds;
                bool saved = BoxLines(savedLine) > saves;
                var after = FileDeadZones(settingsFile);
                Line(string.Create(CultureInfo.InvariantCulture,
                    $"PHASE persist: left stick at {keep}, {(saved ? $"saved {savedMs:F0} ms after the set" : "not saved in 6000 ms")}, "
                    + $"the file holds {(after is { } a0 ? $"DeadZoneX {a0.X} DeadZoneY {a0.Y}" : "nothing")}"));
                Check(saved && savedMs >= SettingsPush.QuietMs, $"persist: the save comes once {SettingsPush.QuietMs} ms pass with no edit");
                Check(after is { } a && a.X == keep && a.Y == keep, "persist: the file holds the set dead zones");

                // The closing save's edit. The model thread applies the sets
                // in the 300 ms before the stop, and the quiet time is 2 s.
                closing = keep + 0.5;
                foreach (string prop in new[] { "DeadZoneX", "DeadZoneY" })
                    keeper.Receive(string.Create(CultureInfo.InvariantCulture,
                        $"{{\"op\":\"set\",\"id\":{leftId},\"prop\":\"{prop}\",\"value\":{closing}}}"));
                Thread.Sleep(300);
            }

            Report Sweep(uint buttons, short lt, short rt)
            {
                var before = Last();
                int from = Count();
                SetReading(buttons, lt, rt);
                var w = Stopwatch.StartNew();
                while (w.ElapsedMilliseconds < 120)
                {
                    var seen = Since(from);
                    if (seen.Exists(r => r.Buttons != before.Buttons || r.Lt != before.Lt || r.Rt != before.Rt)) break;
                    Thread.Sleep(2);
                }
                Thread.Sleep(40);
                return Last();
            }
        }
        finally
        {
            session?.Dispose();
            Volatile.Write(ref stop, true);
            pad.Join(2000);
            host.Stop();
        }

        Line($"pad thread: {passes} passes, {served} served by the engine. Engine frames {frames}, "
             + $"{undecoded} not an Xbox 360 report. Identity feed: {feed.Taken} taken, {feed.OtherProfile} for another profile, "
             + $"{feed.Malformed} malformed, {feedErrors} failed{(feedError != null ? " (" + feedError + ")" : "")}");
        Check(feed.OtherProfile == 0 && feed.Malformed == 0 && feedErrors == 0 && undecoded == 0,
            "every frame reached the identity's controller and decoded");
        if (closing is { } closed)
        {
            var atStop = FileDeadZones(settingsFile);
            Line(string.Create(CultureInfo.InvariantCulture,
                $"stop: the file holds {(atStop is { } s0 ? $"DeadZoneX {s0.X} DeadZoneY {s0.Y}" : "nothing")}"));
            Check(atStop is { } s1 && s1.X == closed && s1.Y == closed,
                string.Create(CultureInfo.InvariantCulture, $"stop: the closing save writes the left stick's {closed}, which the quiet time had not saved"));
        }
        Line($"GC: {GC.CollectionCount(0)} gen0, {GC.CollectionCount(1)} gen1, {GC.CollectionCount(2)} gen2, "
             + string.Create(CultureInfo.InvariantCulture, $"paused {GC.GetTotalPauseDuration().TotalMilliseconds:F1} ms"));
        Line(failed == 0 ? "RESULT pass" : $"RESULT {failed} failed");
        return failed == 0 ? 0 : 1;
    }

    /// <summary>The left stick's dead zones the settings file's PadSetting
    /// holds (PadSetting.LeftThumbDeadZoneX and Y, PadSetting.cs 166 and
    /// 169), or null with no file.</summary>
    static (double X, double Y)? FileDeadZones(string path)
    {
        if (!File.Exists(path)) return null;
        var ps = System.Xml.Linq.XDocument.Load(path).Descendants("PadSetting").FirstOrDefault();
        if (ps == null) return null;
        double Read(string name) => ps.Element(name) is { } e
            ? double.Parse(e.Value, NumberStyles.Float, CultureInfo.InvariantCulture) : double.NaN;
        return (Read("LeftThumbDeadZoneX"), Read("LeftThumbDeadZoneY"));
    }

    /// <summary>The saved rows of a graph's MappingSets that carry motion:
    /// a Motion Gyro or Motion Accel row (MappingSetMigrator.cs 92-93), and a
    /// Pitch, Yaw or Roll row with a source (152-159), as the pass's refusal
    /// tests them (InputManager.BoxPass.cs and InputManager.MotionRows.cs
    /// 104-123).</summary>
    static List<string> MotionRows(JsonElement root)
    {
        var rows = new Dictionary<long, JsonElement>();
        void Find(JsonElement e)
        {
            if (e.ValueKind == JsonValueKind.Object)
            {
                if (e.TryGetProperty("$type", out var t) && t.GetString() == "MappingRow" && e.TryGetProperty("$id", out var id))
                    rows[id.GetInt64()] = e;
                foreach (var p in e.EnumerateObject()) Find(p.Value);
            }
            else if (e.ValueKind == JsonValueKind.Array)
                foreach (var v in e.EnumerateArray()) Find(v);
        }
        Find(root);
        var found = new List<string>();
        foreach (var row in rows.Values)
        {
            string target = row.TryGetProperty("Target", out var t) ? t.GetString() ?? "" : "";
            int sources = row.TryGetProperty("Sources", out var s) && s.ValueKind == JsonValueKind.Array ? s.GetArrayLength() : 0;
            if (target is "MotionGyro" or "MotionAccel" || (target is "MotionPitch" or "MotionYaw" or "MotionRoll" && sources > 0))
                found.Add($"{target} ({sources} sources)");
        }
        return found;
    }

    static string PoseSticks(JsonObject? o) => o == null ? "none"
        : string.Join(" ", new[] { "lx", "ly", "rx", "ry" }.Select(k => $"{k} {o[k]}"));

    /// <summary>An identity of another preset: its offline controller, its
    /// feed and the last frame it holds, as the identity process takes the
    /// engine's frames (Identity.cs 273-288).</summary>
    sealed class OtherIdentity : IDisposable
    {
        readonly OfflineController _oc;
        public readonly IdentityFeed Feed;
        public readonly byte[] Frame;
        public int Length;

        public OtherIdentity(HIDMaestro.Internal.ControllerProfile profile)
        {
            _oc = new OfflineController(profile);
            Feed = new IdentityFeed(_oc.Controller, _oc.HmProfile);
            Frame = new byte[_oc.Capacity];
        }

        public void Take(ReadOnlySpan<byte> datagram)
        {
            Feed.Take(datagram);
            lock (this)
            {
                int n = _oc.ReadFrame(Frame, out _);
                if (n > 0) Length = n;
            }
        }

        public void Dispose()
        {
            lock (this)
            {
                Feed.Dispose();
                _oc.Dispose();
            }
        }
    }

    /// <summary>The PadViewModel members the pad's picture reads, as
    /// PadGraphMembers.Pad lists them after the output cards'.</summary>
    static readonly string[] PictureMembers =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart", "LeftThumbButton", "RightThumbButton", "ButtonGuide",
        "ButtonShare", "ButtonMute", "LeftFunction", "RightFunction", "ButtonC",
        "LeftPaddle", "RightPaddle", "ButtonQuickAccess", "Paddle1", "Paddle2", "Paddle3",
        "Paddle4", "LeftGrip", "RightGrip", "LeftTouchpadClick", "RightTouchpadClick",
        "LeftStickTouch", "RightStickTouch", "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftTrigger", "RightTrigger", "RawThumbLX", "RawThumbLY", "RawThumbRX", "RawThumbRY",
        "TouchpadFinger0X", "TouchpadFinger0Y", "TouchpadFinger0Down", "TouchpadFinger1X",
        "TouchpadFinger1Y", "TouchpadFinger1Down", "TouchpadClickPressed", "CurrentRecordingTarget",
    };

    /// <summary>Waits for a graph on the session and returns its objects of
    /// <paramref name="type"/> by id, each member that is no object or array
    /// as its JSON text, as dzcheck_box.py's sticks_in finds the
    /// StickConfigItems.</summary>
    static Dictionary<long, Dictionary<string, string>> Graph(BlockingCollection<string> inbox, int timeoutMs,
        string type = "StickConfigItem")
    {
        var found = new Dictionary<long, Dictionary<string, string>>();
        var w = Stopwatch.StartNew();
        while (w.ElapsedMilliseconds < timeoutMs)
        {
            if (!inbox.TryTake(out var m, 100)) continue;
            using var doc = JsonDocument.Parse(m);
            if (!doc.RootElement.TryGetProperty("op", out var op) || op.GetString() != "graph") continue;
            Walk(doc.RootElement.GetProperty("root"), found, type);
            return found;
        }
        return found;
    }

    static void Walk(JsonElement e, Dictionary<long, Dictionary<string, string>> found, string type)
    {
        if (e.ValueKind == JsonValueKind.Object)
        {
            if (e.TryGetProperty("$type", out var t) && t.ValueKind == JsonValueKind.String && t.GetString() == type
                && e.TryGetProperty("$id", out var id))
            {
                var members = new Dictionary<string, string>();
                foreach (var p in e.EnumerateObject())
                    if (p.Value.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array)) members[p.Name] = p.Value.GetRawText();
                found[id.GetInt64()] = members;
            }
            foreach (var p in e.EnumerateObject()) Walk(p.Value, found, type);
        }
        else if (e.ValueKind == JsonValueKind.Array)
            foreach (var v in e.EnumerateArray()) Walk(v, found, type);
    }

    /// <summary>Every public field of HMGamepadState set to a value unlike
    /// its default, written as a state frame, read back and compared, and
    /// the wire's field list compared with the struct's.</summary>
    static void WireRoundTrip(Action<string> line, Action<bool, string> check)
    {
        var fields = typeof(HMGamepadState).GetFields(BindingFlags.Public | BindingFlags.Instance);
        var names = fields.Select(f => f.Name).OrderBy(n => n, StringComparer.Ordinal).ToArray();
        var listed = EngineWire.StateFields.OrderBy(n => n, StringComparer.Ordinal).ToArray();
        check(names.SequenceEqual(listed),
            $"the wire lists HMGamepadState's {names.Length} public fields ({EngineWire.StateFields.Length} listed)");

        object boxed = default(HMGamepadState);
        int k = 0;
        foreach (var f in fields)
        {
            k++;
            object v = f.FieldType switch
            {
                var t when t == typeof(Dictionary<HMAxis, float>) => new Dictionary<HMAxis, float>
                    { [HMAxis.X] = 0.25f, [HMAxis.Y] = -0.5f, [HMAxis.Rx] = 1f },
                var t when t == typeof(HMButton) => (HMButton)0x80000101u,
                var t when t == typeof(HMHat) => (HMHat)3,
                var t when t == typeof(float?) => (float?)(k + 0.5f),
                var t when t == typeof(int?) => (int?)(1000 + k),
                var t when t == typeof(ushort?) => (ushort?)(2000 + k),
                var t when t == typeof(bool) => true,
                var t when t == typeof(ushort) => (ushort)(3000 + k),
                var t when t == typeof(byte) => (byte)(100 + k),
                var t when t == typeof(float) => k + 0.25f,
                var t when t == typeof(short) => (short)(-100 * k),
                var t when t == typeof(uint) => 0xdead0000u + (uint)k,
                var t => throw new NotSupportedException($"HMGamepadState.{f.Name} is a {t.Name}, which the check has no value for"),
            };
            f.SetValue(boxed, v);
        }
        var s = (HMGamepadState)boxed;
        var buffer = new byte[EngineWire.MaxSize];
        int n = EngineWire.WriteState(buffer, Encoding.UTF8.GetBytes(ProfileId), in s);
        var back = default(HMGamepadState);
        bool read = n > 0 && EngineWire.TryRead(buffer.AsSpan(0, n), out byte kind, out var tag, out var body)
            && kind == EngineWire.State && Encoding.UTF8.GetString(tag) == ProfileId
            && EngineWire.TryReadState(body, ref back, new Dictionary<HMAxis, float>());
        var wrong = new List<string>();
        object backBoxed = back;
        foreach (var f in fields)
        {
            object? a = f.GetValue(boxed), b = f.GetValue(backBoxed);
            bool equal = a is Dictionary<HMAxis, float> da && b is Dictionary<HMAxis, float> db
                ? da.Count == db.Count && da.All(kv => db.TryGetValue(kv.Key, out float x) && x == kv.Value)
                : Equals(a, b);
            if (!equal) wrong.Add(f.Name);
        }
        line($"wire: a state frame of {n} bytes");
        check(read && wrong.Count == 0,
            $"the wire carries every field of a state ({(read ? "read" : "not read")}, {wrong.Count} differ{(wrong.Count > 0 ? ": " + string.Join(", ", wrong) : "")})");
    }
}
