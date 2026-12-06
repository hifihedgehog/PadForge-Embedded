using System.Diagnostics;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using HIDMaestro;
using HIDMaestro.Internal;

namespace BoxBridge;

/// <summary>The live feed for persona (tools/usb-gadget/persona.c): reads the
/// controller plugged into the board through the SDL fork, fills HIDMaestro's
/// state from it by PadForge's rules (StateMapper), has HIDMaestro's
/// controller encode the profile's report (OfflineController), and sends each
/// new report to persona's feed socket. persona streams it to the host. The
/// output persona passes back, such as rumble, is printed in hex.
///
/// The reading is polled each millisecond. A report goes out when the reading
/// changes, and again each second, so a persona started later gets the state.</summary>
static class Feed
{
    public static int Run(string profileId, string feedPath, string? padText, string sdlPath)
    {
        var db = ProfileDatabase.LoadEmbedded();
        var profile = db.All.FirstOrDefault(p => p.Id == profileId)
            ?? throw new ArgumentException($"no profile '{profileId}' in the catalog");
        var oc = new OfflineController(profile);
        var mapper = new StateMapper(oc.HmProfile);
        Console.WriteLine($"profile {profile.Id}: {oc.Presentation.Kind}, form {oc.Form}, " +
                          $"{oc.Descriptors.VendorId:x4}:{oc.Descriptors.ProductId:x4}, extended report {oc.ExtMode}");

        Sdl.Load(sdlPath);
        if (!Sdl.SDL_Init(Sdl.INIT_GAMEPAD)) throw new InvalidOperationException("SDL_Init: " + Sdl.Error);

        using var sock = new Socket(AddressFamily.Unix, SocketType.Dgram, ProtocolType.Unspecified);
        string mine = feedPath + ".padforge";
        File.Delete(mine);
        sock.Bind(new UnixDomainSocketEndPoint(mine));
        sock.Blocking = false;
        var peer = new UnixDomainSocketEndPoint(feedPath);

        bool stop = false;
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop = true; };
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; stop = true; });

        IntPtr pad = IntPtr.Zero;
        bool xbox = false;
        var report = new byte[oc.Capacity];
        var last = Array.Empty<byte>();
        var inbox = new byte[2048];
        PadInput before = default;
        bool haveReading = false, sendFailed = false;
        string? lastSeen = null;
        long lastSend = 0, lastLook = 0, lastLine = 0;
        int sent = 0, changes = 0, outputs = 0;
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
                    oc.Controller.SubmitState(mapper.Map(reading));
                    int n = oc.ReadFrame(report, out _);
                    if (n > 0) last = report[..n];
                    if (haveReading) changes++;
                    if (now - lastLine >= 50)
                    {
                        lastLine = now;
                        Console.WriteLine($"{now / 1000.0:F3} buttons {reading.Buttons:x7} sticks {reading.LeftX} {reading.LeftY} " +
                                          $"{reading.RightX} {reading.RightY} triggers {reading.LeftTrigger} {reading.RightTrigger} " +
                                          $"report {Convert.ToHexString(last)}");
                    }
                    before = reading;
                    haveReading = true;
                }
                if (last.Length > 0)
                {
                    try
                    {
                        sock.SendTo(last, peer);
                        sent++;
                        if (sendFailed) Console.WriteLine($"{now / 1000.0:F3} persona takes reports again");
                        sendFailed = false;
                    }
                    catch (SocketException e)
                    {
                        if (!sendFailed) Console.WriteLine($"{now / 1000.0:F3} persona not taking reports: {e.SocketErrorCode}");
                        sendFailed = true;
                    }
                }
                lastSend = now;
            }

            while (sock.Available > 0)
            {
                int n = sock.Receive(inbox);
                outputs++;
                Console.WriteLine($"{now / 1000.0:F3} output {(char)inbox[0]} {inbox[1]:x2} {inbox[2]:x2}: {Convert.ToHexString(inbox, 3, Math.Max(0, n - 3))}");
            }
            Thread.Sleep(1);
        }
        Console.WriteLine($"stop: {changes} changes, {sent} reports sent, {outputs} outputs received");
        if (pad != IntPtr.Zero) Sdl.SDL_CloseGamepad(pad);
        Sdl.SDL_Quit();
        File.Delete(mine);
        return 0;
    }

    static bool Same(in PadInput a, in PadInput b) =>
        a.LeftX == b.LeftX && a.LeftY == b.LeftY && a.RightX == b.RightX && a.RightY == b.RightY
        && a.LeftTrigger == b.LeftTrigger && a.RightTrigger == b.RightTrigger && a.Buttons == b.Buttons;
}
