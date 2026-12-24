using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace PadForge.Engine.Common.AnalogKeyboard;

/// <summary>
/// The handle of a RongYuan session's waitable timer, in place of the
/// SafeWaitHandle in PadForge's RongYuanRoutes.cs (build.sh puts this name
/// there). On Linux .NET closes a SafeWaitHandle in its own runtime
/// (dotnet/runtime e90aefe1, SafeWaitHandle.Unix.cs), which knows only the
/// handles it made itself. kernel32's timer would then stay for good, one for
/// each session. This one is closed by the kernel32 that made it.
/// </summary>
internal sealed class BoxTimerHandle : SafeHandleZeroOrMinusOneIsInvalid
{
    public BoxTimerHandle() : base(true) { }

    protected override bool ReleaseHandle() => CloseHandle(handle);

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);
}
