using System.Reflection;
using System.Runtime.InteropServices;
using HIDMaestro;

namespace BoxBridge;

/// <summary>Where this program's own native libraries are: SDL3 and the
/// Windows stand-in library. One resolver serves the assembly, since .NET
/// takes only one per assembly.</summary>
static class Native
{
    static readonly Dictionary<string, string> s_paths = new();
    static bool s_installed;

    public static void Map(string name, string path)
    {
        lock (s_paths)
        {
            s_paths[name] = path;
            if (s_installed) return;
            NativeLibrary.SetDllImportResolver(typeof(Native).Assembly, Resolve);
            s_installed = true;
        }
    }

    static IntPtr Resolve(string name, Assembly assembly, DllImportSearchPath? search)
    {
        string? path;
        lock (s_paths) s_paths.TryGetValue(name, out path);
        return path != null ? NativeLibrary.Load(path) : IntPtr.Zero;
    }
}

/// <summary>Points HIDMaestro.Core's calls into kernel32.dll, advapi32.dll
/// and cfgmgr32.dll at the stand-in library (winshim/winshim.c). Calls into
/// any other Windows library stay unresolved and throw
/// DllNotFoundException, so a path that needs more than the stand-ins
/// shows itself.</summary>
static class WinShim
{
    const string Lib = "winshim";
    static readonly string[] s_stands = { "kernel32.dll", "advapi32.dll", "cfgmgr32.dll" };

    public static void Install(string path)
    {
        Native.Map(Lib, path);
        IntPtr lib = NativeLibrary.Load(path);
        NativeLibrary.SetDllImportResolver(typeof(HMController).Assembly, (name, assembly, search) =>
            Array.Exists(s_stands, s => s.Equals(name, StringComparison.OrdinalIgnoreCase)) ? lib : IntPtr.Zero);

        // HIDMaestro reads Win32 errors after its calls, such as
        // ERROR_ALREADY_EXISTS after a create (SharedMemoryIO.cs 1939). On
        // Unix .NET takes errno as the last error of a SetLastError call.
        Marshal.SetLastPInvokeError(0);
        winshim_set_errno(183);
        int got = Marshal.GetLastPInvokeError();
        if (got != 183)
            throw new InvalidOperationException($"the stand-in library's error code did not reach .NET: set 183, read {got}");
    }

    [DllImport(Lib, SetLastError = true)]
    static extern int winshim_set_errno(int value);
}
