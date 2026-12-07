namespace BoxBridge;

static class Program
{
    const string Usage = """
        Usage: BoxBridge COMMAND [options]
          profiles [--backends]
                            print the ID of every catalog profile, one a
                            line. --backends adds whether HIDMaestro deploys
                            it at all and on its UMDF2 and USB/IP backends
          sweep OUTFILE     run every catalog profile through presentation,
                            descriptors, feature table, encoder and report,
                            and write one line per profile to OUTFILE
          encode OUTFILE    write, for every identity the box offers and
                            each control of the input pad, which bits of
                            the identity's report the control sets
          views OUTFILE     write, for every identity the box offers, the
                            slot type, the picture the page shows for it
                            and the schematic's layout, as the status
                            message gives them
          engine-check DIR [dualsense]
                            run PadForge's pass for the box's slot with no
                            controller, USB device or socket: a stand-in
                            reading at the pad's rest, both sticks' dead
                            zones set through the page's channel in phases,
                            Keep Controller Awake switched on and off, and
                            each frame read back through HIDMaestro's
                            encoder. The slot's settings go in DIR. With
                            dualsense, the stand-in pad has a gyroscope, an
                            accelerometer and a touchpad
          identity PROFILE USBIP STATE [--shim LIBWINSHIM]
                            run HIDMaestro's USB/IP device for PROFILE and
                            serve it on the Unix socket USBIP to the Raw
                            Gadget bridge (usbip-gadget). Readings of the
                            input pad arrive on the datagram socket STATE.
                            LIBWINSHIM defaults to ~/bridge/libwinshim.so
          pace SECONDS      run the reader's pass schedule for SECONDS with
                            nothing in the passes, and print each second's
                            passes, the rate PadForge's meter gives and the
                            processor time used
          feed STATE [--pad TEXT] [--sdl LIBSDL3]
                            read the plugged-in controller through SDL and
                            send each new reading to the identity's STATE
                            socket. --pad picks the first gamepad whose name
                            holds TEXT. LIBSDL3 defaults to
                            ~/build/sdl/libSDL3.so
          box [--port N] [--pad TEXT] [--sdl LIBSDL3] [--web DIR]
              [--assets DIR] [--state FILE] [--logs DIR]
              [--gadget SCRIPT] [--trace FILE] [--bind ADDRESS]
              [--model] [--engine on|off] [--stand-in]
                            run the box in one process: read the controller,
                            present the chosen identity on the board's USB
                            port, and serve the page that picks the identity
                            and shows both controllers live, on port N
                            (8080) of every address, or of ADDRESS alone.
                            The address and its access code are printed at
                            start. --model runs the pad page's view models
                            and carries them to the page, with
                            the slot's settings beside the state FILE.
                            --engine on, the default, runs PadForge's pass
                            for the slot and sends its frames to the
                            identity while it presents the slot's preset.
                            --engine off maps each reading with the route,
                            as before the engine. --stand-in reads no
                            controller and presents no identity: a stand-in
                            reading takes the controller's place, for tests
                            on any machine, and runs no engine
        """;

    static int Main(string[] args)
    {
        if (args.Length == 0) { Console.Error.WriteLine(Usage); return 2; }
        string home = Environment.GetEnvironmentVariable("HOME") ?? "/";
        try
        {
            return args[0] switch
            {
                "profiles" when args.Length == 1 => Profiles(false),
                "profiles" when args.Length == 2 && args[1] == "--backends" => Profiles(true),
                "sweep" when args.Length == 2 => Sweep.Run(args[1]),
                "encode" when args.Length == 2 => Encode.Run(args[1]),
                "views" when args.Length == 2 => Box.Views(args[1]),
                "engine-check" when args.Length == 2 => EngineCheck.Run(args[1]),
                "engine-check" when args.Length == 3 => EngineCheck.Run(args[1], args[2]),
                "pace" when args.Length == 2 && int.TryParse(args[1], out int seconds) && seconds > 0 => Pause.Test(seconds),
                "identity" when args.Length >= 4 => Identity.Run(args[1], args[2], args[3],
                    Option(args, "--shim") ?? Path.Combine(home, "bridge/libwinshim.so")),
                "feed" when args.Length >= 2 => Feed.Run(args[1], Option(args, "--pad"),
                    Option(args, "--sdl") ?? Path.Combine(home, "build/sdl/libSDL3.so")),
                "box" => Box.Run(args, home),
                _ => Fail(Usage),
            };
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e);
            return 1;
        }
    }

    // With --backends, each line also carries HIDMaestro's own answers:
    // whether the profile is deployable at all (HMProfile.IsDeployable) and
    // whether its UMDF2 and USB/IP backends take it
    // (HMProfile.SupportsBackend), tab-separated.
    static int Profiles(bool backends)
    {
        foreach (var p in HIDMaestro.Internal.ProfileDatabase.LoadEmbedded().All)
        {
            if (!backends) { Console.WriteLine(p.Id); continue; }
            var hm = new HIDMaestro.HMProfile(p);
            Console.WriteLine($"{p.Id}\tdeployable={hm.IsDeployable}\tumdf2={hm.SupportsBackend(HIDMaestro.HMBackend.Umdf2)}\tusbip={hm.SupportsBackend(HIDMaestro.HMBackend.Usbip)}");
        }
        return 0;
    }

    static string? Option(string[] args, string name)
    {
        int i = Array.IndexOf(args, name);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    static int Fail(string text)
    {
        Console.Error.WriteLine(text);
        return 2;
    }
}
