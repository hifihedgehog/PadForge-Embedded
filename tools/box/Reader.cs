using System.Buffers.Binary;
using System.Diagnostics;
using System.Net.Sockets;
using PadForge.Common.Input;

namespace BoxBridge;

/// <summary>Reads the controller plugged into the board through the SDL
/// fork and sends each new reading to the identity's state socket
/// (Identity.cs), one PadWire datagram per reading. The motor speeds the
/// identity sends back go to the controller through SDL_RumbleGamepad, and
/// the trigger motor speeds through SDL_RumbleGamepadTriggers, with no end
/// time: the fork keeps a rumble with a duration of 0 running until the next
/// call (SDL_joystick.c, SDL_RumbleJoystick), as XInput keeps a vibration.
///
/// The reading is polled 1000 times a second, on PadForge's own pass
/// schedule (PollSchedule). A reading goes out when it changes, and again
/// each second, so an identity started later gets the state. Every SDL call is made on the thread that runs <see cref="Run"/>,
/// and other threads see the pad through <see cref="Snapshot"/>.
///
/// With an engine port, each pass also hands the reading to the box's engine
/// (BoxModel.EnginePort), which takes it into the slot's device and, while
/// the identity presents the engine's profile, runs PadForge's pass and sends
/// the frame through this reader's socket (<see cref="SendFrame"/>). While
/// the engine serves the slot, the readings stay home, the resend each second
/// too, and the first pass it does not serve sends the reading at
/// once.</summary>
sealed class PadReader
{
    /// <summary>The controller SDL opened: its name, IDs and SDL gamepad
    /// type (SDL_GamepadType, SDL3/SDL_gamepad.h).</summary>
    public sealed record PadInfo(string Name, ushort Vendor, ushort Product, int Type, BoxModel.PadFacts? Facts = null);

    /// <summary>What the reader has now: the open controller, or null, its
    /// latest reading, a count that grows with every reading taken, the
    /// motor and trigger motor speeds last applied, and the passes a second
    /// the reader ran in the last whole second it measured while a
    /// controller was open, or 0 without one.</summary>
    public readonly record struct State(PadInfo? Pad, PadInput Reading, long Sequence,
        ushort Large, ushort Small, ushort LeftTrigger, ushort RightTrigger, double Frequency);

    /// <summary>The reader's passes a second: PadForge's default polling
    /// rate (InputManager.DefaultPollingRateHz, InputManager.cs 41).</summary>
    public const int PollHz = 1000;

    /// <summary>A pass schedule made as PadForge's engine makes its own
    /// (InputManager.cs 2351-2352), its first pass due now. Its grid, the
    /// time between two wakes the system can give, is the millisecond
    /// PadForge takes where Windows gives none (InputManager.TimerGrid,
    /// 2708-2717).</summary>
    public static PollSchedule NewSchedule() =>
        new(Stopwatch.Frequency, Stopwatch.Frequency / 1000, PollHz, Stopwatch.GetTimestamp());

    readonly string _statePath;
    readonly string? _padText;
    readonly string _sdlPath;
    readonly TextWriter _log;
    readonly bool _verbose;
    readonly BoxModel.EnginePort? _port;
    readonly object _lock = new();
    // The socket's sends: the readings on this thread, the engine's frames
    // on this thread or on its virtual controller's lane.
    readonly object _sendLock = new();
    Socket? _sock;
    UnixDomainSocketEndPoint? _peer;
    State _state;
    volatile bool _stop;
    int _zero;
    Thread? _thread;

    /// <summary>With <paramref name="verbose"/> the log gets a line for each
    /// change, 20 a second at most, and one for each motor setting. Without
    /// it, only the controller coming and going and the motors stopping.
    /// With <paramref name="port"/> each pass hands the reading to the box's
    /// engine.</summary>
    public PadReader(string statePath, string? padText, string sdlPath, TextWriter log, bool verbose = true,
        BoxModel.EnginePort? port = null)
    {
        _statePath = statePath;
        _padText = padText;
        _sdlPath = sdlPath;
        _log = log;
        _verbose = verbose;
        _port = port;
    }

    /// <summary>Sends one engine frame to the identity through the reader's
    /// socket (BoxModel.WireSend). False while the reader has no socket or
    /// when the send failed.</summary>
    public bool SendFrame(ReadOnlySpan<byte> datagram)
    {
        lock (_sendLock)
        {
            if (_sock == null || _peer == null) return false;
            try
            {
                _sock.SendTo(datagram, SocketFlags.None, _peer);
                return true;
            }
            catch (SocketException) { return false; }
            catch (ObjectDisposedException) { return false; }
        }
    }

    public State Snapshot()
    {
        lock (_lock) return _state;
    }

    /// <summary>Runs the reader on a thread of its own.</summary>
    public void Start()
    {
        _thread = new Thread(Run) { IsBackground = true, Name = "pad" };
        _thread.Start();
    }

    /// <summary>Runs <see cref="StandIn"/> on a thread of its own, in place
    /// of the reader.</summary>
    public void StartStandIn()
    {
        _thread = new Thread(StandIn) { IsBackground = true, Name = "pad" };
        _thread.Start();
    }

    /// <summary>A stand-in for the reader, for tests of the box's page path
    /// on a machine with no controller: no SDL and no socket, the reader's
    /// pass schedule and rate meter, and a wired Xbox 360 pad whose left
    /// stick goes round a circle at 60 percent of its travel once every two
    /// seconds, with the left trigger pulled from rest to full over the same
    /// two seconds and the right stick held at half travel to the right. A
    /// test can tell each reading from the time since start.</summary>
    public void StandIn()
    {
        var info = new PadInfo("Stand-in pad", 0x045e, 0x028e, Sdl.TypeXbox360);
        Line("stand-in reader: no SDL, a stand-in Xbox 360 pad");
        var clock = Stopwatch.StartNew();
        var meter = new PollRateMeter();
        var schedule = NewSchedule();
        PadInput before = default;
        bool haveReading = false;
        long sequence = 0;
        double frequency = 0;
        while (!_stop)
        {
            double turn = clock.Elapsed.TotalSeconds / 2.0 % 1.0;
            var reading = new PadInput
            {
                LeftX = (short)Math.Round(Math.Cos(2 * Math.PI * turn) * 0.6 * 32767),
                LeftY = (short)Math.Round(Math.Sin(2 * Math.PI * turn) * 0.6 * 32767),
                RightX = 16384,
                LeftTrigger = (short)Math.Round(turn * 32767),
                XboxMisc1 = true,
            };
            if (!haveReading || !Same(reading, before))
            {
                before = reading;
                haveReading = true;
                sequence++;
            }
            if (meter.TryPass(schedule.Due, Stopwatch.Frequency, out double passRate))
                frequency = passRate;
            lock (_lock) _state = new State(info, reading, sequence, 0, 0, 0, 0, frequency);
            long tsWait = Stopwatch.GetTimestamp();
            long sleepUntil = schedule.Next(tsWait);
            if (sleepUntil != 0)
            {
                Pause.For(sleepUntil - tsWait);
                schedule.Woke(Stopwatch.GetTimestamp());
            }
        }
    }

    /// <summary>Ends <see cref="Run"/>, which stops the motors on its way
    /// out, and waits up to two seconds for it.</summary>
    public void Stop()
    {
        _stop = true;
        _thread?.Join(2000);
    }

    /// <summary>Asks the reader to stop the motors and the trigger motors,
    /// as when the identity that set them goes away.</summary>
    public void StopMotors() => Interlocked.Exchange(ref _zero, 1);

    void Line(string text)
    {
        lock (_log) _log.WriteLine(text);
    }

    public void Run()
    {
        Sdl.Load(_sdlPath);
        if (!Sdl.SDL_Init(Sdl.INIT_GAMEPAD)) throw new InvalidOperationException("SDL_Init: " + Sdl.Error);

        using var sock = new Socket(AddressFamily.Unix, SocketType.Dgram, ProtocolType.Unspecified);
        string mine = _statePath + ".feed";
        File.Delete(mine);
        sock.Bind(new UnixDomainSocketEndPoint(mine));
        sock.Blocking = false;
        var peer = new UnixDomainSocketEndPoint(_statePath);
        lock (_sendLock)
        {
            _sock = sock;
            _peer = peer;
        }

        IntPtr pad = IntPtr.Zero;
        PadInfo? info = null;
        bool xbox = false;
        int touchpads = 0;
        var wire = new byte[PadWire.Size];
        var inbox = new byte[256];
        PadInput before = default;
        bool haveReading = false, sendFailed = false, engineServed = false;
        string? lastSeen = null;
        long lastSend = 0, lastLook = 0, lastLine = 0, sequence = 0;
        int sent = 0, changes = 0, motors = 0;
        ushort large = 0, small = 0, left = 0, right = 0;
        var clock = Stopwatch.StartNew();
        var meter = new PollRateMeter();
        double frequency = 0;
        var schedule = NewSchedule();

        while (!_stop)
        {
            Sdl.SDL_PumpEvents();
            long now = clock.ElapsedMilliseconds;
            if (pad != IntPtr.Zero && !Sdl.SDL_GamepadConnected(pad))
            {
                Line($"{now / 1000.0:F3} the controller went away");
                Sdl.SDL_CloseGamepad(pad);
                pad = IntPtr.Zero;
                info = null;
                large = small = left = right = 0;
            }
            if (pad == IntPtr.Zero && now - lastLook >= 500)
            {
                lastLook = now;
                var ids = Sdl.Gamepads();
                foreach (uint id in ids)
                {
                    string name = Sdl.Describe(id);
                    if (_padText != null && !name.Contains(_padText, StringComparison.OrdinalIgnoreCase)) continue;
                    pad = Sdl.SDL_OpenGamepad(id);
                    if (pad == IntPtr.Zero) continue;
                    int type = Sdl.SDL_GetGamepadType(pad);
                    xbox = type is Sdl.TypeXbox360 or Sdl.TypeXboxOne;
                    touchpads = Math.Max(Sdl.SDL_GetNumGamepadTouchpads(pad), 0);
                    // What PadForge's SdlDeviceWrapper reads at its open of a
                    // gamepad (SdlDeviceWrapper.cs 670-671, 724, 750,
                    // 756-757, 767, 772 and 788), for the model's device row
                    // (BoxModel.PadFacts). The box reads no sensor, so it
                    // turns none on (758-759).
                    uint props = Sdl.SDL_GetGamepadProperties(pad);
                    var facts = new BoxModel.PadFacts(
                        props != 0 && Sdl.SDL_GetBooleanProperty(props, Sdl.PropCapRumble, false),
                        props != 0 && Sdl.SDL_GetBooleanProperty(props, Sdl.PropCapTriggerRumble, false),
                        Sdl.SDL_GamepadHasSensor(pad, Sdl.SensorGyro), Sdl.SDL_GamepadHasSensor(pad, Sdl.SensorAccel),
                        Sdl.SDL_GamepadHasSensor(pad, Sdl.SensorAccelL), Sdl.SDL_GamepadHasSensor(pad, Sdl.SensorGyroL),
                        touchpads, Sdl.Text(Sdl.SDL_GetGamepadPath(pad)));
                    info = new PadInfo(Sdl.Text(Sdl.SDL_GetGamepadName(pad)), Sdl.SDL_GetGamepadVendor(pad),
                        Sdl.SDL_GetGamepadProduct(pad), type, facts);
                    Line($"{now / 1000.0:F3} reading {name}, {info.Vendor:x4}:{info.Product:x4}, SDL type {type}, " +
                         $"{touchpads} touchpad{(touchpads == 1 ? "" : "s")}, gyro {facts.HasGyro}, accel {facts.HasAccel}, " +
                         $"rumble {facts.RumbleProperty}, trigger rumble {facts.TriggerRumbleProperty}");
                    haveReading = false;
                    break;
                }
                string seen = string.Join("; ", ids.Select(Sdl.Describe));
                if (pad == IntPtr.Zero && seen != lastSeen)
                {
                    Line($"{now / 1000.0:F3} no gamepad matches. SDL has {(ids.Length == 0 ? "none" : seen)}");
                    lastSeen = seen;
                }
            }

            PadInput reading = pad != IntPtr.Zero ? Sdl.Read(pad, xbox, touchpads) : default;
            bool changed = !haveReading || !Same(reading, before);
            if (changed)
            {
                if (haveReading) changes++;
                if (_verbose && now - lastLine >= 50)
                {
                    lastLine = now;
                    Line($"{now / 1000.0:F3} buttons {reading.Buttons:x7} sticks {reading.LeftX} {reading.LeftY} " +
                         $"{reading.RightX} {reading.RightY} triggers {reading.LeftTrigger} {reading.RightTrigger}");
                }
                before = reading;
                haveReading = true;
                sequence++;
            }
            bool served = info != null && _port != null
                && _port.Pass(new BoxModel.PadReading(info.Name, info.Vendor, info.Product, sequence,
                    reading.LeftX, reading.LeftY, reading.RightX, reading.RightY, reading.LeftTrigger, reading.RightTrigger,
                    reading.Buttons, reading.Touchpads, info.Facts));
            if (served)
            {
                engineServed = true;
            }
            else if (changed || engineServed || now - lastSend >= 1000)
            {
                engineServed = false;
                PadWire.Write(reading, wire);
                try
                {
                    lock (_sendLock) sock.SendTo(wire, peer);
                    sent++;
                    if (sendFailed) Line($"{now / 1000.0:F3} the identity takes readings again");
                    sendFailed = false;
                }
                catch (SocketException e)
                {
                    if (!sendFailed) Line($"{now / 1000.0:F3} the identity is not taking readings: {e.SocketErrorCode}");
                    sendFailed = true;
                }
                lastSend = now;
            }

            while (sock.Available > 0)
            {
                int n = sock.Receive(inbox);
                if (n == 5 && inbox[0] is (byte)'R' or (byte)'T')
                {
                    ushort a = BinaryPrimitives.ReadUInt16LittleEndian(inbox.AsSpan(1));
                    ushort b = BinaryPrimitives.ReadUInt16LittleEndian(inbox.AsSpan(3));
                    bool body = inbox[0] == (byte)'R';
                    motors++;
                    bool ok = pad != IntPtr.Zero
                              && (body ? Sdl.SDL_RumbleGamepad(pad, a, b, 0) : Sdl.SDL_RumbleGamepadTriggers(pad, a, b, 0));
                    if (body) { large = a; small = b; }
                    else { left = a; right = b; }
                    if (_verbose || (!ok && pad != IntPtr.Zero))
                        Line($"{now / 1000.0:F3} {(body ? "motors" : "trigger motors")} {a:x4} {b:x4}" +
                             $"{(ok ? "" : pad == IntPtr.Zero ? ", no controller" : ", rumble failed: " + Sdl.Error)}");
                }
            }

            if (Interlocked.Exchange(ref _zero, 0) != 0 && (large | small | left | right) != 0)
            {
                if (pad != IntPtr.Zero)
                {
                    Sdl.SDL_RumbleGamepad(pad, 0, 0, 0);
                    Sdl.SDL_RumbleGamepadTriggers(pad, 0, 0, 0);
                }
                large = small = left = right = 0;
                Line($"{now / 1000.0:F3} motors stopped: the identity or the host went away");
            }

            // The passes a second while a controller is open, counted at the
            // time each was due, as PadForge's engine measures its own
            // (InputManager.cs 2647-2653), and none without one, as
            // PadForge's engine gives none while it idles (2470-2471).
            if (pad == IntPtr.Zero)
            {
                frequency = 0;
                meter.Reset();
            }
            else if (meter.TryPass(schedule.Due, Stopwatch.Frequency, out double passRate))
            {
                frequency = passRate;
            }

            lock (_lock) _state = new State(info, reading, sequence, large, small, left, right, frequency);

            // Until the next pass is due, as PadForge's loop waits
            // (InputManager.cs 2668-2681): the schedule answers 0 while a
            // pass is owed, and bounds how long owed passes run back to back.
            long tsWait = Stopwatch.GetTimestamp();
            long sleepUntil = schedule.Next(tsWait);
            if (sleepUntil != 0)
            {
                Pause.For(sleepUntil - tsWait);
                schedule.Woke(Stopwatch.GetTimestamp());
            }
        }
        Line($"stop: {changes} changes, {sent} readings sent, {motors} motor settings");
        if (pad != IntPtr.Zero)
        {
            Sdl.SDL_RumbleGamepad(pad, 0, 0, 0);
            Sdl.SDL_RumbleGamepadTriggers(pad, 0, 0, 0);
            Sdl.SDL_CloseGamepad(pad);
        }
        Sdl.SDL_Quit();
        lock (_sendLock)
        {
            _sock = null;
            _peer = null;
        }
        File.Delete(mine);
    }

    static bool Same(in PadInput a, in PadInput b) =>
        a.LeftX == b.LeftX && a.LeftY == b.LeftY && a.RightX == b.RightX && a.RightY == b.RightY
        && a.LeftTrigger == b.LeftTrigger && a.RightTrigger == b.RightTrigger && a.Buttons == b.Buttons
        && a.XboxMisc1 == b.XboxMisc1 && a.Touchpads == b.Touchpads;
}
