using System.Buffers.Binary;
using System.Diagnostics;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace BoxBridge;

/// <summary>Reads the controller plugged into the board through the SDL fork
/// and sends each new reading to the identity's state socket (Identity.cs),
/// one PadWire datagram per reading. The motor speeds the identity sends
/// back go to the controller through SDL_RumbleGamepad, and the trigger
/// motor speeds through SDL_RumbleGamepadTriggers, with no end time: the
/// fork keeps a rumble with a duration of 0 running until the next call
/// (SDL_joystick.c, SDL_RumbleJoystick), as XInput keeps a vibration.
///
/// The reading is polled each millisecond. A reading goes out when it
/// changes, and again each second, so an identity started later gets the
/// state.</summary>
static class Feed
{
    public static int Run(string statePath, string? padText, string sdlPath)
    {
        Sdl.Load(sdlPath);
        if (!Sdl.SDL_Init(Sdl.INIT_GAMEPAD)) throw new InvalidOperationException("SDL_Init: " + Sdl.Error);

        using var sock = new Socket(AddressFamily.Unix, SocketType.Dgram, ProtocolType.Unspecified);
        string mine = statePath + ".feed";
        File.Delete(mine);
        sock.Bind(new UnixDomainSocketEndPoint(mine));
        sock.Blocking = false;
        var peer = new UnixDomainSocketEndPoint(statePath);

        bool stop = false;
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop = true; };
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; stop = true; });

        IntPtr pad = IntPtr.Zero;
        bool xbox = false;
        var wire = new byte[PadWire.Size];
        var inbox = new byte[256];
        PadInput before = default;
        bool haveReading = false, sendFailed = false;
        string? lastSeen = null;
        long lastSend = 0, lastLook = 0, lastLine = 0;
        int sent = 0, changes = 0, motors = 0;
        var clock = Stopwatch.StartNew();

        while (!stop)
        {
            Sdl.SDL_PumpEvents();
            long now = clock.ElapsedMilliseconds;
            if (pad != IntPtr.Zero && !Sdl.SDL_GamepadConnected(pad))
            {
                Console.WriteLine($"{now / 1000.0:F3} the controller went away");
                Sdl.SDL_CloseGamepad(pad);
                pad = IntPtr.Zero;
            }
            if (pad == IntPtr.Zero && now - lastLook >= 500)
            {
                lastLook = now;
                var ids = Sdl.Gamepads();
                foreach (uint id in ids)
                {
                    string name = Sdl.Describe(id);
                    if (padText != null && !name.Contains(padText, StringComparison.OrdinalIgnoreCase)) continue;
                    pad = Sdl.SDL_OpenGamepad(id);
                    if (pad == IntPtr.Zero) continue;
                    int type = Sdl.SDL_GetGamepadType(pad);
                    xbox = type is Sdl.TypeXbox360 or Sdl.TypeXboxOne;
                    Console.WriteLine($"{now / 1000.0:F3} reading {name}, " +
                                      $"{Sdl.SDL_GetGamepadVendor(pad):x4}:{Sdl.SDL_GetGamepadProduct(pad):x4}, SDL type {type}");
                    haveReading = false;
                    break;
                }
                string seen = string.Join("; ", ids.Select(Sdl.Describe));
                if (pad == IntPtr.Zero && seen != lastSeen)
                {
                    Console.WriteLine($"{now / 1000.0:F3} no gamepad matches. SDL has {(ids.Length == 0 ? "none" : seen)}");
                    lastSeen = seen;
                }
            }

            PadInput reading = pad != IntPtr.Zero ? Sdl.Read(pad, xbox) : default;
            bool changed = !haveReading || !Same(reading, before);
            if (changed || now - lastSend >= 1000)
            {
                if (changed)
                {
                    if (haveReading) changes++;
                    if (now - lastLine >= 50)
                    {
                        lastLine = now;
                        Console.WriteLine($"{now / 1000.0:F3} buttons {reading.Buttons:x7} sticks {reading.LeftX} {reading.LeftY} " +
                                          $"{reading.RightX} {reading.RightY} triggers {reading.LeftTrigger} {reading.RightTrigger}");
                    }
                    before = reading;
                    haveReading = true;
                }
                PadWire.Write(reading, wire);
                try
                {
                    sock.SendTo(wire, peer);
                    sent++;
                    if (sendFailed) Console.WriteLine($"{now / 1000.0:F3} the identity takes readings again");
                    sendFailed = false;
                }
                catch (SocketException e)
                {
                    if (!sendFailed) Console.WriteLine($"{now / 1000.0:F3} the identity is not taking readings: {e.SocketErrorCode}");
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
                    Console.WriteLine($"{now / 1000.0:F3} {(body ? "motors" : "trigger motors")} {a:x4} {b:x4}" +
                                      $"{(ok ? "" : pad == IntPtr.Zero ? ", no controller" : ", rumble failed: " + Sdl.Error)}");
                }
            }
            Thread.Sleep(1);
        }
        Console.WriteLine($"stop: {changes} changes, {sent} readings sent, {motors} motor settings");
        if (pad != IntPtr.Zero)
        {
            Sdl.SDL_RumbleGamepad(pad, 0, 0, 0);
            Sdl.SDL_CloseGamepad(pad);
        }
        Sdl.SDL_Quit();
        File.Delete(mine);
        return 0;
    }

    static bool Same(in PadInput a, in PadInput b) =>
        a.LeftX == b.LeftX && a.LeftY == b.LeftY && a.RightX == b.RightX && a.RightY == b.RightY
        && a.LeftTrigger == b.LeftTrigger && a.RightTrigger == b.RightTrigger && a.Buttons == b.Buttons;
}
