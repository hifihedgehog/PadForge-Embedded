using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace PadForge.Engine.RemotePlay.Media;

/// <summary>
/// One thread's wait for a moment on the media clock, which any other thread
/// can cut short, as PadForge's RemotePlay/Media/MediaWait.cs, whose place
/// this file takes. That one waits on a timer of kernel32 through .NET's own
/// wait handles, and .NET on Linux knows no handle it did not make itself.
///
/// The wait is ppoll on an event descriptor. Its time counts nanoseconds. A
/// wait in whole milliseconds would be too coarse, because PacketLine.cs lets
/// at most half a millisecond's bytes gather (its Step), so a longer one
/// would slow a fast viewer's picture down.
/// </summary>
public sealed class MediaWait : IDisposable
{
    // include/uapi/asm-generic/poll.h 6 and fcntl.h 38 and 62, with
    // include/uapi/linux/eventfd.h 8-9, at raspberrypi-linux c9052a6.
    private const short PollIn = 1;
    private const int NonBlocking = 0x800, CloseOnExec = 0x80000;

    private readonly SafeFileHandle _woken = new(eventfd(0, NonBlocking | CloseOnExec), true);

    public MediaWait()
    {
        // Without it Rest would never end. .NET's event throws too when Windows gives it none.
        if (_woken.IsInvalid) throw new IOException("eventfd: error " + Marshal.GetLastPInvokeError());
    }

    /// <summary>Ends the wait that runs, or the next one.</summary>
    public void Wake()
    {
        ulong one = 1;
        try { write(_woken, in one, sizeof(ulong)); }
        catch (ObjectDisposedException) { }                            // the thread that waited has ended
    }

    /// <summary>Returns at that moment, or sooner when somebody wakes it.</summary>
    public void Until(long time)
    {
        long left = time - MediaClock.Now;
        if (left > 0) Wait(new TimeSpec { Seconds = (nint)(left / MediaClock.Second), Nanoseconds = (nint)(left % MediaClock.Second * 100) });
    }

    /// <summary>Returns when somebody wakes it.</summary>
    public void Rest()
    {
        while (!Wait(new TimeSpec { Seconds = 3600 })) { }
    }

    /// <summary>Returns when somebody wakes it, or after that long.</summary>
    public void Rest(int milliseconds) => Wait(new TimeSpec { Seconds = milliseconds / 1000, Nanoseconds = milliseconds % 1000 * 1_000_000 });

    /// <summary>Whether somebody woke it in that time. A signal ends it early.</summary>
    private bool Wait(TimeSpec most)
    {
        bool held = false;
        try
        {
            _woken.DangerousAddRef(ref held);
            var asked = new PollFd { Descriptor = (int)_woken.DangerousGetHandle(), Events = PollIn };
            if (ppoll(ref asked, 1, in most, 0) <= 0) return false;
            // A read sets the count back to zero, as an auto-reset event's wait does.
            read(_woken, out _, sizeof(ulong));
            return true;
        }
        finally
        {
            if (held) _woken.DangerousRelease();
        }
    }

    public void Dispose() => _woken.Dispose();

    [StructLayout(LayoutKind.Sequential)]
    private struct PollFd
    {
        public int Descriptor;
        public short Events, Found;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct TimeSpec
    {
        public nint Seconds, Nanoseconds;
    }

    [DllImport("libc", SetLastError = true)] private static extern int eventfd(uint initial, int flags);
    [DllImport("libc")] private static extern nint write(SafeFileHandle descriptor, in ulong value, nuint count);
    [DllImport("libc")] private static extern nint read(SafeFileHandle descriptor, out ulong value, nuint count);
    [DllImport("libc")] private static extern int ppoll(ref PollFd asked, nuint count, in TimeSpec most, nint signals);
}
