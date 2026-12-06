namespace BoxBridge;

static class Program
{
    const string Usage = """
        Usage: BoxBridge COMMAND [options]
          sweep OUTFILE     run every catalog profile through presentation,
                            descriptors, feature table, encoder and report,
                            and write one line per profile to OUTFILE
          feed PROFILE SOCKET [--pad TEXT] [--sdl LIBSDL3]
                            read the plugged-in controller through SDL, encode
                            PROFILE's report with HIDMaestro and send each new
                            report to persona's feed socket. --pad picks the
                            first gamepad whose name holds TEXT. LIBSDL3
                            defaults to ~/build/sdl/libSDL3.so
        """;

    static int Main(string[] args)
    {
        if (args.Length == 0) { Console.Error.WriteLine(Usage); return 2; }
        try
        {
            return args[0] switch
            {
                "sweep" when args.Length == 2 => Sweep.Run(args[1]),
                "feed" when args.Length >= 3 => Feed.Run(args[1], args[2], Option(args, "--pad"),
                    Option(args, "--sdl") ?? Path.Combine(Environment.GetEnvironmentVariable("HOME") ?? "/", "build/sdl/libSDL3.so")),
                _ => Fail(Usage),
            };
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e);
            return 1;
        }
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
