// Measurements beside the running box (--serve): a linked PC's screen on the
// board's display without anybody asking for it, the way of each picture, and
// the input loop's times with and without the picture.
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Common.Input.OnScreenKeyboard;

static class StreamTry
{
    const int LineSeconds = 10;

    /// <summary>--watch ID: once the linked PC whose fingerprint starts with
    /// <paramref name="id"/> is connected, or the first one for "any", its
    /// screen goes to the board's display. A line every ten seconds says how
    /// the stream runs.</summary>
    internal static void Watch(CoreHost host, string id, Action<string> line)
        => new Thread(() =>
        {
            string pc = null;
            while (true)
            {
                Thread.Sleep(pc == null ? 500 : LineSeconds * 1000);
                if (pc == null)
                {
                    var link = host.Input?.LinkForPlay;
                    pc = link?.ConnectedFingerprints().Where(link.KnowsRemotePlay)
                        .FirstOrDefault(f => id == "any" || f.StartsWith(id, StringComparison.OrdinalIgnoreCase));
                    if (pc != null) host.Display.Watch(pc);
                    continue;
                }
                if (host.Display.Numbers() is not { } n) continue;
                // A time that nobody measured is a question mark: the way there
                // and back before the PC's first answer, and the delay when no
                // picture came to the display since the last line.
                string Ms(bool known, double ms) => known ? ms.ToString("F1", CultureInfo.InvariantCulture) + "ms" : "?";
                bool shown = n.Screen.MostMicros > 0;
                line(string.Create(CultureInfo.InvariantCulture,
                    $"STREAM {n.State} pictures={n.Link.Pictures} lost={n.Link.Lost} repaired={n.Link.Repaired} rtt={Ms(n.Link.RoundTrip >= 0, n.Link.RoundTrip / 10_000.0)}"
                    + $" shown={n.Screen.PicturesPerSecond:F2}/s gaps={n.Screen.Gaps} delay={Ms(shown, n.Screen.MedianMicros / 1000.0)} most={Ms(shown, n.Screen.MostMicros / 1000.0)}"
                    + $" {n.Screen.Width}x{n.Screen.Height}"));
            }
        }) { IsBackground = true, Name = "stream try" }.Start();

    /// <summary>--passes: a line every ten seconds with the time from one pass
    /// of the input loop to the next, taken where each pass has read the
    /// devices (InputManager.AutomationPass), and one for each pass that came
    /// more than two milliseconds after the one before. Its times are seconds of
    /// CLOCK_MONOTONIC, so a profile can be laid beside it (perf record -k
    /// CLOCK_MONOTONIC).</summary>
    internal static void Passes(Action<string> line)
    {
        // One count for each ten microseconds up to a tenth of a second.
        var counts = new int[10_001];
        long last = 0, most = 0;
        var late = new ConcurrentQueue<(long From, long To)>();
        InputManager.AutomationPass = (_, _, _) =>
        {
            long now = Stopwatch.GetTimestamp();
            if (last != 0)
            {
                long took = now - last;
                if (took > most) most = took;
                if (took * 1000 > 2 * Stopwatch.Frequency) late.Enqueue((last, now));
                counts[Math.Min(counts.Length - 1, took * 100_000 / Stopwatch.Frequency)]++;
            }
            last = now;
        };
        new Thread(() =>
        {
            var before = new int[counts.Length];
            var spent = new int[counts.Length];
            var (gen0, gen1, gen2) = (0, 0, 0);
            var pause = TimeSpan.Zero;
            while (true)
            {
                Thread.Sleep(LineSeconds * 1000);
                int all = 0, over = 0;
                for (int i = 0; i < counts.Length; i++)
                {
                    int have = Volatile.Read(ref counts[i]);
                    spent[i] = have - before[i];
                    before[i] = have;
                    all += spent[i];
                    if (i >= 200) over += spent[i];
                }
                long longest = Interlocked.Exchange(ref most, 0);
                var (now0, now1, now2) = (GC.CollectionCount(0), GC.CollectionCount(1), GC.CollectionCount(2));
                var paused = GC.GetTotalPauseDuration();
                line(string.Create(CultureInfo.InvariantCulture,
                    $"PASSES {all / (double)LineSeconds:F1}/s p50={At(spent, all, 0.5)}us p99={At(spent, all, 0.99)}us p999={At(spent, all, 0.999)}us"
                    + $" most={longest * 1e6 / Stopwatch.Frequency:F0}us over2ms={over} gc={now0 - gen0}/{now1 - gen1}/{now2 - gen2} pause={(paused - pause).TotalMilliseconds:F1}ms"));
                (gen0, gen1, gen2, pause) = (now0, now1, now2, paused);
                while (late.TryDequeue(out var pass))
                    line(string.Create(CultureInfo.InvariantCulture, $"LATE {pass.From / (double)Stopwatch.Frequency:F6} {pass.To / (double)Stopwatch.Frequency:F6}"));
            }
        }) { IsBackground = true, Name = "pass times" }.Start();
    }

    /// <summary>--times FILE: the way of each picture to the
    /// display.</summary>
    internal static void Times(CoreHost host, string file) => host.DisplayHost.Flipped = new TimesFile(file).Add;

    /// <summary>--presses PIPE: presses on the pages of the board's display
    /// without a controller. Whoever writes into the named pipe says one word of
    /// PadKey in each line.</summary>
    internal static void Presses(CoreHost host, string pipe)
    {
        var keys = new ConcurrentQueue<PadKey>();
        host.DisplayHost.Through = pads => new Pressed(pads, keys);
        new Thread(() =>
        {
            while (true)
            {
                // It opens when somebody writes, and ends when they are done.
                using var from = new StreamReader(pipe);
                while (from.ReadLine() is string word)
                    if (Enum.TryParse(word, true, out PadKey key)) keys.Enqueue(key);
            }
        }) { IsBackground = true, Name = "presses" }.Start();
    }

    /// <summary>The controllers, and what came through the pipe.</summary>
    sealed class Pressed(IScreenPads pads, ConcurrentQueue<PadKey> keys) : IScreenPads
    {
        bool _holds;
        public OskFamily Labels => pads.Labels;
        public int Count() => pads.Count();
        public void Hold() { _holds = true; pads.Hold(); }
        public void LetGo() { _holds = false; pads.LetGo(); }
        public void Settle() => pads.Settle();
        public void Type(ScreenKeys keys) => pads.Type(keys);
        public void Dispose() => pads.Dispose();
        public bool TryTake(out PadKey key) => pads.TryTake(out key) || (_holds && keys.TryDequeue(out key));

        public PadGlance Glance()
        {
            var seen = pads.Glance();
            return !keys.TryDequeue(out var key) ? seen : key == PadKey.Both ? PadGlance.Both : PadGlance.Pressed;
        }
    }

    static int At(int[] counts, int all, double share)
    {
        long wanted = (long)Math.Ceiling(all * share), seen = 0;
        for (int i = 0; i < counts.Length; i++)
            if ((seen += counts[i]) >= wanted && all > 0) return i * 10;
        return 0;
    }
}

/// <summary>A line for each picture: its number, when its unit was whole, when
/// it was decoded, sent and shown, and the number of the refresh. The last three
/// are 0 for one that was never shown. A thread of its own writes, since the
/// screen's thread has to be on time.</summary>
sealed class TimesFile : IDisposable
{
    readonly BlockingCollection<ScreenTimes> _queue = new();
    readonly Thread _writer;

    internal TimesFile(string path)
    {
        _writer = new Thread(() =>
        {
            using var to = new StreamWriter(path);
            to.WriteLine("stamp,arrived,decoded,sent,shown,refresh");
            foreach (var t in _queue.GetConsumingEnumerable())
            {
                to.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{t.Stamp},{t.Arrived},{t.Decoded},{t.Sent},{t.Shown},{t.Refresh}"));
                if (_queue.Count == 0) to.Flush();
            }
        }) { IsBackground = true, Name = "times" };
        _writer.Start();
    }

    internal void Add(ScreenTimes t) { if (!_queue.IsAddingCompleted) _queue.Add(t); }

    public void Dispose()
    {
        _queue.CompleteAdding();
        _writer.Join(2000);
    }
}
