using System.Runtime.InteropServices;

namespace BoxBridge;

/// <summary>The feed command: the controller reader (PadReader) in the
/// foreground, logging to standard output, until SIGTERM or Ctrl+C.</summary>
static class Feed
{
    public static int Run(string statePath, string? padText, string sdlPath)
    {
        var reader = new PadReader(statePath, padText, sdlPath, Console.Out);
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; reader.Stop(); };
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; reader.Stop(); });
        reader.Run();
        return 0;
    }
}
