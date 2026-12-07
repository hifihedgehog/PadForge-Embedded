using System.Diagnostics;
using System.Runtime.InteropServices;
using PadForge.Common.Input;

namespace BoxBridge;

/// <summary>Sleeps a thread for a span of <see cref="Stopwatch"/> time, as
/// PadForge's poll loop sleeps between its passes on a high-resolution timer
/// (InputManager.SleepOnTimer, PadForge.App/Common/Input/InputManager.cs
/// 2754-2771, bb59658c8). Linux has no such timer object, and .NET's
/// Thread.Sleep takes whole milliseconds and wakes late, which held the
/// reader to about 875 passes a second. So this calls nanosleep, and when a
/// signal ends the sleep early it sleeps the time left, as SDL's Unix delay
/// does (src/timer/unix/SDL_systimer.c, SDL_SYS_DelayNS 130-178). Where
/// nanosleep is missing or fails another way, the thread sleeps a whole
/// millisecond, so it still gives the processor up, as PadForge's loop does
/// without its timer (InputManager.cs 2768-2770).</summary>
static class Pause
{
    [StructLayout(LayoutKind.Sequential)]
    struct Timespec
    {
        public long Seconds;
        public long Nanoseconds;
    }

    const int EINTR = 4;
    static bool s_noNanosleep;

    [DllImport("libc", SetLastError = true)]
    static extern int nanosleep(ref Timespec request, out Timespec remaining);

    /// <summary>Sleeps for <paramref name="ticks"/> of Stopwatch time, at
    /// least 100 ns, as PadForge's timer is never set for less
    /// (InputManager.cs 2760-2761).</summary>
    public static void For(long ticks)
    {
        long ns = Math.Max(100, (long)(ticks * (1e9 / Stopwatch.Frequency)));
        if (!s_noNanosleep)
        {
            try
            {
                var request = new Timespec { Seconds = ns / 1_000_000_000, Nanoseconds = ns % 1_000_000_000 };
                while (true)
                {
                    if (nanosleep(ref request, out var remaining) == 0) return;
                    if (Marshal.GetLastPInvokeError() != EINTR) break;
                    request = remaining;
                }
            }
            catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException)
            {
                s_noNanosleep = true;
            }
        }
        Thread.Sleep((int)Math.Max(1, ticks * 1000 / Stopwatch.Frequency));
    }

    /// <summary>Runs the reader's pass schedule for <paramref name="seconds"/>
    /// with nothing in the passes, and prints, for each second of the clock,
    /// the passes that ran, the rate PadForge's meter gave last and the
    /// processor time the process used. The meter counts the schedule's own
    /// time, so these lines check the pacing apart from it.</summary>
    public static int Test(int seconds)
    {
        var schedule = PadReader.NewSchedule();
        var meter = new PollRateMeter();
        using var me = Process.GetCurrentProcess();
        long second = Stopwatch.Frequency, start = Stopwatch.GetTimestamp(), mark = start;
        TimeSpan cpu = me.TotalProcessorTime;
        int passes = 0;
        double rate = 0;
        Console.WriteLine($"pacing {PadReader.PollHz} passes a second for {seconds} s");
        while (true)
        {
            passes++;
            if (meter.TryPass(schedule.Due, Stopwatch.Frequency, out double r)) rate = r;
            long now = Stopwatch.GetTimestamp();
            if (now - mark >= second)
            {
                me.Refresh();
                TimeSpan used = me.TotalProcessorTime - cpu;
                cpu = me.TotalProcessorTime;
                Console.WriteLine($"{(now - start) / (double)second:F2} s: {passes} passes in " +
                                  $"{(now - mark) * 1000.0 / second:F1} ms, meter {rate:F0} Hz, " +
                                  $"processor {used.TotalMilliseconds:F1} ms" +
                                  (s_noNanosleep ? ", no nanosleep: whole milliseconds" : ""));
                passes = 0;
                mark = now;
                if (now - start >= seconds * second) return 0;
            }
            long tsWait = Stopwatch.GetTimestamp();
            long sleepUntil = schedule.Next(tsWait);
            if (sleepUntil != 0)
            {
                For(sleepUntil - tsWait);
                schedule.Woke(Stopwatch.GetTimestamp());
            }
        }
    }
}
