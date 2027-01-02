// CoreCheck --show: the box's own screen (model/screen/BoxScreen.cs) with a
// saved stream in place of a PC.
//
//   CoreCheck --show LIBS rules
//     The rules that need no board: which mode of a display is taken, where a
//     picture goes on it, and the name in its description.
//   CoreCheck --show LIBS rests
//     How often the screen's thread turns for a source that says how long it can
//     rest. No display is needed.
//   CoreCheck --show LIBS play STREAM [memory] [on SOCKET] [size WxH@HZ]
//             [rate R] [seconds S] [draw N | magnify] [margins L,T,R,B]
//             [jitter MS] [times FILE]
//     STREAM is H.264 with start codes, or HEVC when its name ends with .hevc.
//     Its access units come R times a second from a thread of their own, as
//     from a network, over and over, for ten seconds. The check says how many
//     reached the display, how long each took from its arrival to the refresh
//     that showed it, and what the processor did for it. It fails when none
//     did, when a decoder was given up and when one is still open at the end.
//     Several files with commas between them follow each other, so the stream
//     can change its codec. Each comes once then, and the first one again for a
//     second. Such a check wants pictures of both files on the display at
//     every change, not more than half a second apart, and says how many were
//     left out there. The pictures themselves it does not compare. `memory`
//     takes the display hardware's way into memory, for a board without a
//     display, `size` is a mode as the user picks it, and `draw` moves a
//     square of N pixels over the picture from another thread. With N of 0
//     that thread draws the whole display anew each time. `magnify` goes
//     through 53 views of PadForge's Magnifier, a quarter of a second each and
//     over and over, so 18 seconds are enough for all of them. A line "was
//     refused" says that the hardware did not take one. `jitter` lets each unit
//     come up to MS milliseconds late, and `times` writes the way of each
//     picture into FILE (TimesFile).
//   CoreCheck --show LIBS watch [SECONDS]
//     What the box sees at its sockets as displays come and go.
//   CoreCheck --show LIBS sound STREAM [on SOCKET] [seconds S]
//     A tone on the display's own sound card (ScreenSoundCheck.cs).
//
// LIBS is the folder of libboxscreen.so, libSDL3.so.0 and libwinshim.so.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using BoxModel;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using PadForge.Services;

static partial class ScreenCheck
{
    internal static int Run(string[] args)
    {
        if (args.Length < 3 || (args[2] is "play" or "sound" && args.Length < 4))
        {
            Console.WriteLine("usage: CoreCheck --show LIBS rules | rests | play STREAM [options] | watch [SECONDS] | sound STREAM [options]");
            return 2;
        }
        if (args[2] == "rules") return Rules();
        string libs = Path.GetFullPath(args[1]);
        BoxCore.Prepare(Path.Combine(libs, "libSDL3.so.0"), Path.Combine(libs, "libwinshim.so"), Console.WriteLine);
        if (!ScreenLib.Present()) { Console.WriteLine("no " + ScreenLib.Lib + " in " + libs); return 1; }
        if (args[2] == "rests") return Rests();
        if (args[2] == "play") return Play(args);
        if (args[2] == "sound") return Sound(args);
        if (args[2] != "watch") return 2;
        using var screen = new BoxScreen(null, Console.WriteLine);
        screen.Changed += () => Console.WriteLine(BoxScreen.Micros() / 1000 + " " + screen.State + " " + screen.Display);
        screen.Start();
        Thread.Sleep(1000 * (args.Length > 3 ? int.Parse(args[3], CultureInfo.InvariantCulture) : 60));
        return 0;
    }

    // ----- the rules -------------------------------------------------------

    static int s_failed;

    static void Is(string what, object got, object wanted)
    {
        bool same = Equals(got, wanted);
        if (!same) s_failed++;
        Console.WriteLine((same ? "ok   " : "FAIL ") + what + (same ? "" : ": " + got + ", not " + wanted));
    }

    static ScreenLib.Mode M(int width, int height, double hertz, int flags = 0)
        => new() { Width = width, Height = height, MilliHertz = (int)Math.Round(hertz * 1000), Flags = flags };

    static string First(ScreenLib.Mode[] modes, ScreenWish wish = null)
    {
        var order = BoxScreen.InOrder(modes, wish ?? new ScreenWish());
        if (order.Count == 0) return "none";
        var m = modes[order[0]];
        return FormattableString.Invariant($"{m.Width}x{m.Height}@{m.MilliHertz}");
    }

    static int Rules()
    {
        const int own = ScreenLib.Preferred, half = ScreenLib.Interlaced;
        var monitor = new[] { M(1920, 1080, 60, own), M(1920, 1080, 59.94), M(1280, 720, 60) };
        Is("a monitor's own mode", First(monitor), "1920x1080@60000");
        Is("a fast monitor at its highest multiple of 60", First(new[] { M(1920, 1080, 144, own), M(1920, 1080, 60), M(1920, 1080, 120) }), "1920x1080@120000");
        Is("one of 240 Hz", First(new[] { M(1920, 1080, 60, own), M(1920, 1080, 239.76), M(1920, 1080, 239.98), M(1920, 1080, 120) }), "1920x1080@239980");
        Is("one of 1440p", First(new[] { M(2560, 1440, 59.951, own), M(2560, 1440, 143.999), M(2560, 1440, 119.998), M(1920, 1080, 120) }), "2560x1440@119998");
        Is("one that has no other multiple of 60", First(new[] { M(2560, 1440, 165, own), M(2560, 1440, 100), M(2560, 1440, 59.951) }), "2560x1440@59951");
        Is("one that has none at all", First(new[] { M(2560, 1440, 75, own), M(2560, 1440, 144), M(1920, 1080, 120) }), "2560x1440@75000");
        Is("a wide one", First(new[] { M(3440, 1440, 59.973, own), M(3440, 1440, 99.982), M(1920, 1080, 60) }), "3440x1440@59973");
        Is("one with more pixels than a stream", First(new[] { M(5120, 2880, 60, own), M(2560, 1440, 60), M(1920, 1080, 60) }), "1920x1080@60000");
        Is("a monitor of 1920x1200", First(new[] { M(1920, 1200, 59.95, own), M(1920, 1080, 60) }), "1920x1200@59950");
        Is("a small TV", First(new[] { M(1366, 768, 59.79, own), M(1280, 720, 60) }), "1366x768@59790");
        var large = new[] { M(3840, 2160, 60, own), M(3840, 2160, 30), M(1920, 1080, 60), M(1920, 1080, 59.94), M(1920, 1080, 120) };
        Is("a 4K TV", First(large), "3840x2160@60000");
        Is("a 4K TV's 60 Hz comes before its 59.94", First(new[] { M(3840, 2160, 59.94, own), M(3840, 2160, 60), M(3840, 2160, 50) }), "3840x2160@60000");
        Is("a 4K TV at 50 Hz", First(new[] { M(3840, 2160, 50, own), M(3840, 2160, 30), M(1920, 1080, 60) }), "3840x2160@50000");
        Is("a 4K TV at a socket that gives it 30 Hz", First(new[] { M(3840, 2160, 30, own), M(1920, 1080, 60), M(1920, 1080, 120) }), "1920x1080@120000");
        Is("a 4K TV as the user picked it", First(large, new ScreenWish { Width = 3840, Height = 2160, MilliHertz = 30_000 }), "3840x2160@30000");
        Is("120 Hz as the user picked it", First(large, new ScreenWish { Width = 1920, Height = 1080, MilliHertz = 120_000 }), "1920x1080@120000");
        Is("a pick that this display lacks", First(monitor, new ScreenWish { Width = 2560, Height = 1440, MilliHertz = 60_000 }), "1920x1080@60000");
        Is("a TV whose own mode is interlaced", First(new[] { M(1920, 1080, 60, own | half), M(1280, 720, 60), M(720, 480, 59.94) }), "1280x720@60000");
        Is("a display that names no own mode", First(new[] { M(1024, 768, 60), M(800, 600, 60) }), "1024x768@60000");
        Is("a display that names no mode", First(Array.Empty<ScreenLib.Mode>()), "none");
        Is("every other mode is tried after it", string.Join(' ', BoxScreen.InOrder(large, new ScreenWish())), "0 4 2 3");

        string At(ScreenLib.Rect r) => r.X + "," + r.Y + " " + r.Width + "x" + r.Height;
        Is("the same size", At(BoxScreen.Fit(1920, 1080, 1920, 1080)), "0,0 1920x1080");
        Is("a smaller picture", At(BoxScreen.Fit(1280, 720, 1920, 1080)), "0,0 1920x1080");
        Is("a wider picture", At(BoxScreen.Fit(1920, 800, 1920, 1080)), "0,140 1920x800");
        Is("a narrower picture", At(BoxScreen.Fit(1440, 1080, 1920, 1080)), "240,0 1440x1080");
        Is("a tall picture", At(BoxScreen.Fit(1080, 1920, 1920, 1080)), "656,0 608x1080");

        var description = new byte[128];
        description[54 + 18 + 3] = 0xFC;
        System.Text.Encoding.ASCII.GetBytes("LIVING TV\n   ").CopyTo(description, 54 + 18 + 5);
        Is("the display's name", BoxScreen.NameIn(description), "LIVING TV");
        Is("a display without a name", BoxScreen.NameIn(new byte[128]), "");
        Is("a description cut short", BoxScreen.NameIn(new byte[60]), "");

        // An extension of a description with these blocks (CTA-861: an extended
        // block is 7 with its length, then its kind).
        byte[] Blocks(params byte[][] blocks)
        {
            var all = new byte[256];
            all[128] = 2;
            int at = 132;
            foreach (var block in blocks)
            {
                block.CopyTo(all, at);
                at += block.Length;
            }
            all[130] = (byte)(at - 128);
            return all;
        }
        byte[] pq = [0xE3, 6, 0x05, 1], hlg = [0xE3, 6, 0x09, 1], wide = [0xE3, 5, 0xC0, 0], narrow = [0xE3, 5, 0x03, 0], sound = [0x23, 9, 7, 7];
        Is("HDR in PQ with BT.2020", BoxScreen.ShowsHdr(Blocks(sound, wide, pq)), true);
        Is("one without that transfer", BoxScreen.ShowsHdr(Blocks(hlg, wide)), false);
        Is("one without those colors", BoxScreen.ShowsHdr(Blocks(pq, narrow)) || BoxScreen.ShowsHdr(Blocks(pq)), false);
        var cut = Blocks(wide, pq);
        cut[130] = 11;
        Is("one whose block goes past the end", BoxScreen.ShowsHdr(cut), false);
        Is("a display that says nothing of it", BoxScreen.ShowsHdr(new byte[128]) || BoxScreen.ShowsHdr(new byte[256]) || BoxScreen.ShowsHdr([]), false);

        // The kernel's numbers for the places (asound.h, SNDRV_CHMAP_).
        string Places(int channels, params uint[] map) => AlsaOutput.Places(map.Length == 0 ? null : map, channels) is { } places ? string.Join(' ', places) : "none";
        Is("stereo", Places(2), "0 1");
        Is("a card that does not say has the back before the center", Places(6) + ", " + Places(8, 0, 0, 0, 0, 0, 0, 0, 0), "0 1 4 5 2 3, 0 1 4 5 2 3 6 7");
        Is("5.1 at an HDMI socket", Places(6, 3, 4, 8, 7, 5, 6, 0, 0), "0 1 3 2 4 5");
        Is("7.1 there", Places(8, 3, 4, 8, 7, 5, 6, 14, 15), "0 1 3 2 6 7 4 5");
        Is("a set of 5.1 has no place for 7.1", Places(8, 3, 4, 8, 7, 5, 6, 0, 0), "none");
        Is("a card that says", Places(6, 3, 4, 7, 8, 9, 10) + ", " + Places(8, 3, 4, 5, 6, 7, 8, 9, 10), "0 1 2 3 4 5, 0 1 4 5 2 3 6 7");
        Is("one without the low channel, and one without the center", Places(6, 3, 4, 0, 7, 5, 6) + ", " + Places(6, 3, 4, 8, 0, 5, 6), "0 1 3 -1 4 5, none");
        Is("the most channels of a card", string.Join(' ', new[] { (2, 2), (2, 6), (2, 8), (4, 4), (2, 7), (8, 8), (10, 18) }.Select(takes => AlsaEndpoints.MostOf(takes))), "2 6 8 2 6 8 2");

        Is("the first socket's sound card", string.Join(' ', ScreenSound.CardsOf("HDMI-1")), "vc4hdmi0 vc4hdmi");
        Is("the second socket's", string.Join(' ', ScreenSound.CardsOf("HDMI-2")), "vc4hdmi1");
        Is("no card of that kind", ScreenSound.CardsOf("DSI-1").Length + ScreenSound.CardsOf(null).Length, 0);

        Is("a picture for two refreshes at 60 Hz", BoxScreen.IsGap(33_333, 16_667, 60_000), true);
        Is("one for three refreshes at 120 Hz", BoxScreen.IsGap(25_000, 16_667, 120_000), false);
        Is("one for four refreshes at 120 Hz", BoxScreen.IsGap(33_333, 16_667, 120_000), true);
        Is("one for two refreshes from 50 a second", BoxScreen.IsGap(33_333, 20_000, 60_000), false);

        string Asked(ScreenCodec codec, int most) => string.Join(' ', new[] { 24, 50, 59.94, 60, 75, 85, 100, 119.88, 120.05, 144, 165, 240 }.Select(hertz =>
            LinkPlay.Rate(new ScreenDisplay { Width = 1920, Height = 1080, MilliHertz = (int)Math.Round(hertz * 1000) }, codec, most).ToString("0.###", CultureInfo.InvariantCulture)));
        Is("pictures a second in HEVC for displays of 24 to 240 Hz", Asked(ScreenCodec.Hevc, 0), "24 50 59.94 60 75 85 100 119.88 120.05 144 165 240");
        Is("from a PC that gives 240", Asked(ScreenCodec.Hevc, 240), "24 50 59.94 60 75 85 100 119.88 120.05 144 165 240");
        Is("from a PC that gives 120", Asked(ScreenCodec.Hevc, 120), "24 50 59.94 60 75 85 100 119.88 120.05 72 82.5 120");
        Is("in H.264", Asked(ScreenCodec.H264, 240), "24 50 59.94 60 75 42.5 50 59.94 60.025 72 55 60");
        Is("pictures a second without a display", LinkPlay.Rate(null, ScreenCodec.Hevc, 0), 60.0);
        string Rooms(int width, int height) => string.Join(' ', new[] { ScreenCodec.Hevc, ScreenCodec.H264 }.Select(codec => LinkPlay.Room(new ScreenDisplay { Width = width, Height = height }, codec)));
        Is("the room on a 4K display, in HEVC and H.264", Rooms(3840, 2160), "(3840, 2160) (1920, 1080)");
        Is("the room on a larger one", Rooms(5120, 2880), "(4096, 2160) (1920, 1080)");
        Is("the room on a display of 1920x1200", Rooms(1920, 1200), "(1920, 1200) (1920, 1080)");
        Is("the room on a small TV", Rooms(1366, 768), "(1366, 768) (1366, 768)");

        int Tries(ScreenCodec codec, params ScreenCodec[] board)
        {
            int n = 1;
            while (!BoxScreen.GivesUp(codec, n, c => Array.IndexOf(board, c) >= 0)) n++;
            return n;
        }
        Is("HEVC has one try where there is a decoder for H.264 too", Tries(ScreenCodec.Hevc, ScreenCodec.H264, ScreenCodec.Hevc), 1);
        Is("and ten where there is not", Tries(ScreenCodec.Hevc, ScreenCodec.Hevc), 10);
        Is("so has H.264", Tries(ScreenCodec.H264, ScreenCodec.H264, ScreenCodec.Hevc) + " " + Tries(ScreenCodec.H264, ScreenCodec.H264), "10 10");
        Is("a codec without a decoder has one", Tries(ScreenCodec.H264, ScreenCodec.Hevc) + " " + Tries(ScreenCodec.Hevc, ScreenCodec.H264) + " " + Tries(ScreenCodec.H264), "1 1 1");

        var a = new ScreenRect(10, 10, 20, 20);
        Is("two places together", a.With(new ScreenRect(5, 25, 10, 10)), new ScreenRect(5, 10, 25, 25));
        Is("one place and none", a.With(default), a);
        Is("a place cut at the edge", new ScreenRect(-5, 90, 20, 20).Within(100, 100), new ScreenRect(0, 90, 15, 10));
        Is("a place outside", new ScreenRect(200, 200, 20, 20).Within(100, 100).Empty, true);
        Console.WriteLine(s_failed == 0 ? "all rules hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- the rest --------------------------------------------------------

    /// <summary>A source without pictures, which counts its turns.</summary>
    sealed class Idle(long rest, int failsAt = 0) : IScreenSource
    {
        internal int Ticks, KeysAsked;
        internal long First;
        public long RestMicros => rest;
        public void Tick()
        {
            int tick = Interlocked.Increment(ref Ticks);
            if (tick == 1) Volatile.Write(ref First, BoxScreen.Micros());
            if (tick == failsAt) throw new InvalidOperationException("a fault for this test");
        }
        public bool TryTake(out ScreenUnit unit)
        {
            unit = default;
            return false;
        }
        public void NeedKeyFrame() => Interlocked.Increment(ref KeysAsked);
    }

    static int Rests()
    {
        const int seconds = 4;
        using var screen = new BoxScreen(null, Console.WriteLine);
        screen.Start();
        void Turns(string what, long rest, int least, int most)
        {
            var source = new Idle(rest);
            long shown = BoxScreen.Micros();
            screen.Show(source);
            Thread.Sleep(1000 * seconds);
            int ticks = Volatile.Read(ref source.Ticks);
            Is(FormattableString.Invariant($"{what}: {ticks / (double)seconds:0.##} turns a second, from {least} to {most}"), ticks >= least * seconds && ticks <= most * seconds, true);
            long took = Volatile.Read(ref source.First) - shown;
            Is(FormattableString.Invariant($"  the first one at once, {took / 1000.0:0.0} ms after it was shown"), took is > 0 and < 50_000, true);
            // A turn that is asked for does not wait for the time.
            screen.Wake();
            Thread.Sleep(50);
            Is("  and one more when it is woken", Volatile.Read(ref source.Ticks) > ticks, true);
        }
        Turns("while a stream runs", 5_000, 150, 210);
        Turns("while a PC is asked or looked for", 100_000, 8, 12);
        Turns("once a picture is over", long.MaxValue, 0, 3);
        // A PC on whose screen nothing moves sends no picture by itself.
        var broken = new Idle(100_000, 3);
        screen.Show(broken);
        Thread.Sleep(2500);
        Is("after a fault of the thread the source goes on", Volatile.Read(ref broken.Ticks) > 3, true);
        Is("  and it is asked for a key frame once", Volatile.Read(ref broken.KeysAsked), 1);
        Console.WriteLine(s_failed == 0 ? "all rests hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- a stream --------------------------------------------------------

    /// <summary>A saved stream, whose units come at a steady rate from a thread
    /// of their own. A unit begins at the first part that is no slice behind a
    /// slice, or at a slice that begins a picture.</summary>
    sealed class Saved : IScreenSource
    {
        readonly List<(ScreenCodec Codec, ReadOnlyMemory<byte> Data, bool Key, string File)> _units = new();
        readonly ConcurrentQueue<ScreenUnit> _queue = new();
        internal int Given, Ticks, Wanted;
        /// <summary>The codec whose decoder was given up.</summary>
        internal ScreenCodec Lost;
        /// <summary>When each unit came. No two have the same time.</summary>
        internal readonly List<long> At = new();
        /// <summary>The units with which another file begins.</summary>
        internal readonly List<(int From, string File)> Turns = new();

        internal Saved(string files)
        {
            foreach (string file in files.Split(',')) Read(File.ReadAllBytes(file), file.EndsWith(".hevc", StringComparison.Ordinal), file);
        }

        void Read(byte[] data, bool hevc, string file)
        {
            int at = 0;
            bool seen = false, key = false;
            void Ends(int end)
            {
                _units.Add((hevc ? ScreenCodec.Hevc : ScreenCodec.H264, data.AsMemory(at, end - at), key, file));
                at = end;
                seen = key = false;
            }
            for (int i = 0; i + 5 < data.Length; i++)
            {
                if (data[i] != 0 || data[i + 1] != 0 || data[i + 2] != 1) continue;
                int type = hevc ? data[i + 3] >> 1 & 63 : data[i + 3] & 31;
                bool slice = hevc ? type < 32 : type is 1 or 5;
                bool first = slice ? data[i + (hevc ? 5 : 4)] >> 7 != 0
                    : hevc ? type is <= 35 or 39 or >= 41 and <= 44 or >= 48 and <= 55
                    : type is >= 6 and <= 9 or >= 14 and <= 18;
                if (seen && first) Ends(i > 0 && data[i - 1] == 0 ? i - 1 : i);
                if (slice) seen = true;
                if (hevc ? type is >= 16 and <= 23 : type == 5) key = true;
                i += 3;
            }
            Ends(data.Length);
        }

        internal int Units => _units.Count;
        /// <summary>There is more than one file.</summary>
        internal bool Changes => _units.Exists(u => u.File != _units[0].File);

        internal void Give(BoxScreen to, double rate, double seconds, double jitter = 0)
        {
            var random = new Random(1);
            long start = BoxScreen.Micros();
            for (int n = 0; n < rate * seconds; n++)
            {
                long due = start + (long)(n * 1e6 / rate + random.NextDouble() * jitter * 1000), now;
                while ((now = BoxScreen.Micros()) < due) Thread.Sleep(TimeSpan.FromMicroseconds(Math.Max(100, due - now)));
                var (codec, data, key, file) = _units[n % Units];
                if (At.Count > 0) now = Math.Max(now, At[^1] + 1);
                if (Turns.Count == 0 || Turns[^1].File != file) Turns.Add((At.Count, file));
                At.Add(now);
                _queue.Enqueue(new ScreenUnit(codec, data, key, now, null));
                Given++;
                to.Wake();
            }
        }

        public void Tick() => Ticks++;
        public long RestMicros => 5_000;
        public bool TryTake(out ScreenUnit unit) => _queue.TryDequeue(out unit);
        public void NeedKeyFrame() => Wanted++;
        public void Without(ScreenCodec codec) => Lost = codec;
    }

    static int Play(string[] args)
    {
        double rate = 60, seconds = 0, jitter = 0;
        int square = -1;
        string times = null;
        bool memory = false, magnify = false;
        var wish = new ScreenWish();
        for (int i = 4; i < args.Length; i++)
        {
            if (args[i] == "memory") memory = true;
            else if (args[i] == "magnify") magnify = true;
            else if (args[i] == "on") wish = wish with { Socket = args[++i] };
            else if (args[i] == "rate") rate = double.Parse(args[++i], CultureInfo.InvariantCulture);
            else if (args[i] == "seconds") seconds = double.Parse(args[++i], CultureInfo.InvariantCulture);
            else if (args[i] == "jitter") jitter = double.Parse(args[++i], CultureInfo.InvariantCulture);
            else if (args[i] == "times") times = args[++i];
            else if (args[i] == "draw") square = int.Parse(args[++i], CultureInfo.InvariantCulture);
            else if (args[i] == "size")
            {
                var p = args[++i].Split('x', '@');
                wish = wish with { Width = int.Parse(p[0]), Height = int.Parse(p[1]), MilliHertz = (int)(double.Parse(p[2], CultureInfo.InvariantCulture) * 1000) };
            }
            else if (args[i] == "margins")
            {
                var p = Array.ConvertAll(args[++i].Split(','), int.Parse);
                wish = wish with { Left = p[0], Top = p[1], Right = p[2], Bottom = p[3] };
            }
            else { Console.WriteLine("what is " + args[i] + "?"); return 2; }
        }

        var stream = new Saved(args[3]);
        Console.WriteLine(stream.Units + " units");
        if (seconds == 0) seconds = stream.Changes ? stream.Units / rate + 1 : 10;
        using var screen = new BoxScreen(wish, Console.WriteLine, memory);
        using var on = new ManualResetEventSlim();
        long began = BoxScreen.Micros();
        screen.Changed += () =>
        {
            Console.WriteLine((BoxScreen.Micros() - began) / 1000 + " ms: " + screen.State + " " + screen.Display);
            if (screen.Display != null) on.Set();
        };
        screen.Start();
        if (!on.Wait(5000)) { Console.WriteLine("no display after five seconds: " + screen.State); return 1; }
        var display = screen.Display;

        int most = (int)(rate * seconds) + 16;
        var took = new List<long>(most);
        var gaps = new List<long>(most);
        var shown = new List<(long Arrived, long Shown)>(most);
        long lastFlip = 0;
        int late = 0;
        uint firstRefresh = 0, lastRefresh = 0;
        using var file = times == null ? null : new TimesFile(times);
        screen.Flipped = flip =>
        {
            file?.Add(flip);
            if (flip.Shown == 0 || took.Count == most) return;
            took.Add(flip.Shown - flip.Arrived);
            shown.Add((flip.Arrived, flip.Shown));
            if (firstRefresh == 0) firstRefresh = flip.Refresh;
            lastRefresh = flip.Refresh;
            if (lastFlip != 0)
            {
                gaps.Add(flip.Shown - lastFlip);
                if (BoxScreen.IsGap(gaps[^1], (long)(1e6 / rate), display.MilliHertz)) late++;
            }
            lastFlip = flip.Shown;
        };

        bool stop = false;
        int drawn = 0, refused = 0;
        long drawing = 0;
        bool draws = square >= 0 || magnify;
        var painter = new Thread(() =>
        {
            if (magnify) Magnify(screen, display, ref stop, ref drawn, ref refused, ref drawing);
            else Paint(screen, display, square, ref stop, ref drawn, ref refused, ref drawing);
        });
        var busy = Process.GetCurrentProcess().TotalProcessorTime;
        int collections = GC.CollectionCount(0);
        long start = BoxScreen.Micros();
        screen.Show(stream);
        if (draws) painter.Start();
        stream.Give(screen, rate, seconds, jitter);
        Thread.Sleep(100);
        double span = (BoxScreen.Micros() - start) / 1e6;
        double used = (Process.GetCurrentProcess().TotalProcessorTime - busy).TotalSeconds / span * 100;
        collections = GC.CollectionCount(0) - collections;
        Volatile.Write(ref stop, true);
        if (draws) painter.Join();
        var numbers = screen.Numbers();
        long before = BoxScreen.Micros();
        screen.Show(null);
        Console.WriteLine("let go of the stream after " + (BoxScreen.Micros() - before) + " us");

        Console.WriteLine(FormattableString.Invariant($"{stream.Given} given at {rate} a second, {took.Count} shown in {lastRefresh - firstRefresh + 1} refreshes, {late} gaps, key frames asked for {stream.Wanted}, ticks {stream.Ticks / span:0} a second"));
        if (took.Count > 1)
        {
            took.Sort();
            gaps.Sort();
            Console.WriteLine(FormattableString.Invariant($"  from the unit to the refresh: median {took[took.Count / 2]}, p95 {took[took.Count * 95 / 100]}, p99 {took[took.Count * 99 / 100]}, max {took[^1]} us"));
            Console.WriteLine(FormattableString.Invariant($"  between new pictures: median {gaps[gaps.Count / 2]}, p99 {gaps[gaps.Count * 99 / 100]}, max {gaps[^1]} us"));
        }
        Console.WriteLine(FormattableString.Invariant($"  processor {used:0.0}% of one core, {collections} collections, last numbers {numbers}"));
        if (draws) Console.WriteLine(FormattableString.Invariant($"  drawn {drawn} times in {(drawn > 0 ? drawing / drawn : 0)} us each, {refused} refused"));

        bool fine = took.Count > 0;
        void Wrong(string what)
        {
            fine = false;
            Console.WriteLine("  FAIL " + what);
        }
        if (stream.Changes) Changes(stream, shown, Wrong);
        if (stream.Lost != ScreenCodec.None) Wrong("the decoder for " + stream.Lost + " was given up");
        string open = OfDecoders();
        if (open.Length > 0) Wrong("still open after the stream: " + open);
        return fine ? 0 : 1;
    }

    /// <summary>How the stream went over from each file to the next.</summary>
    /// <param name="shown">The pictures that reached the display.</param>
    static void Changes(Saved stream, List<(long Arrived, long Shown)> shown, Action<string> wrong)
    {
        const int most = 500_000;
        if (stream.Turns.Count == 1) wrong("the second file never came in this time");
        if (stream.Wanted > 0) wrong("a key frame had to be asked for " + stream.Wanted + " times");
        // Inside a file the order may differ from the one they came in, as that of
        // an encoder that looks ahead does.
        int TurnOf(long arrived) => stream.Turns.FindLastIndex(t => stream.At[t.From] <= arrived);
        for (int i = 1; i < shown.Count; i++)
        {
            if (TurnOf(shown[i].Arrived) >= TurnOf(shown[i - 1].Arrived)) continue;
            wrong("a picture came after those of the next file");
            return;
        }
        for (int t = 1; t < stream.Turns.Count; t++)
        {
            var (from, file) = stream.Turns[t];
            long began = stream.At[from], ended = t + 1 < stream.Turns.Count ? stream.At[stream.Turns[t + 1].From] : long.MaxValue;
            int first = shown.FindIndex(p => p.Arrived >= began);
            if (first < 1 || shown[first].Arrived >= ended)
            {
                // The end of the check may have cut the last file short.
                if (stream.At[^1] - began > most) wrong("no change to " + file + " reached the display");
                continue;
            }
            int before = stream.At.BinarySearch(shown.Take(first).Max(p => p.Arrived)), after = stream.At.BinarySearch(shown[first].Arrived);
            long apart = shown[first].Shown - shown[first - 1].Shown;
            Console.WriteLine(FormattableString.Invariant($"  to {file}: {from - 1 - before} before it and {after - from} of its own left out, {apart / 1000.0:0.0} ms between the two pictures around it"));
            if (apart > most) wrong("that is more than half a second");
        }
    }

    /// <summary>What this program has open of a decoder: its devices, and the
    /// memory of its pictures.</summary>
    static string OfDecoders() => string.Join(' ', Directory.GetFileSystemEntries("/proc/self/fd").Select(at => new FileInfo(at).LinkTarget)
        .Where(to => to != null && (to.StartsWith("/dev/video", StringComparison.Ordinal) || to.StartsWith("/dev/media", StringComparison.Ordinal) || to.StartsWith("/dmabuf", StringComparison.Ordinal))));

    /// <summary>PadForge's Magnifier over the picture, drawn as StreamClient
    /// draws it: lenses of all sizes, round and square, all of the picture
    /// larger, and the spotlight, four of them a second.</summary>
    static void Magnify(BoxScreen screen, ScreenDisplay on, ref bool stop, ref int drawn, ref int refused, ref long drawing)
    {
        var looks = new List<MagnifierData>();
        foreach (double zoom in new[] { 2, 1.25, 4, 16 })
        {
            foreach (double size in new[] { 400, 2000, 80, 1080, 200, 640 })
                foreach (var shape in new[] { LensShape.Circle, LensShape.Rectangle })
                    looks.Add(new MagnifierData { Zoom = zoom, LensShape = shape, LensWidth = size, LensHeight = size });
            looks.Add(new MagnifierData { Mode = MagnifierMode.FullScreen, Zoom = zoom });
        }
        looks.Add(new MagnifierData { Mode = MagnifierMode.Spotlight });
        var service = new MagnifierService(null);
        using (var layer = new MagnifierLayer(() => { }))
        using (var stack = new ScreenStack(on.CanvasWidth, on.CanvasHeight, [layer]))
            for (int n = 0; !Volatile.Read(ref stop); n++)
            {
                service.Show(looks[n % looks.Count]);
                long t = BoxScreen.Micros();
                var (changed, shown) = stack.Paint(null, screen.Picture, n);
                if (screen.Draw(on, stack.Pixels, stack.Stride, changed, shown, stack.Zoom)) drawn++;
                else refused++;
                drawing += BoxScreen.Micros() - t;
                Thread.Sleep(250);
            }
        service.Close();
        screen.Draw(on, 0, 0, default, default);
    }

    /// <summary>Moves a square over the picture, or draws all of it
    /// anew.</summary>
    static void Paint(BoxScreen screen, ScreenDisplay on, int square, ref bool stop, ref int drawn, ref int refused, ref long drawing)
    {
        int width = on.CanvasWidth, height = on.CanvasHeight, stride = width * 4;
        var pixels = GC.AllocateArray<byte>(stride * height, pinned: true);
        IntPtr at = Marshal.UnsafeAddrOfPinnedArrayElement(pixels, 0);
        var before = new ScreenRect(0, 0, width, height);
        for (int n = 0; !Volatile.Read(ref stop); n++)
        {
            long t = BoxScreen.Micros();
            ScreenRect now;
            if (square == 0)
            {
                now = new ScreenRect(0, 0, width, height);
                pixels.AsSpan().Fill((byte)(n & 63));
            }
            else
            {
                now = new ScreenRect(n * 8 % (width - square), 100, square, Math.Min(square, height - 100));
                for (int y = before.Y; y < before.Y + before.Height; y++) pixels.AsSpan(y * stride + before.X * 4, before.Width * 4).Clear();
                for (int y = now.Y; y < now.Y + now.Height; y++) pixels.AsSpan(y * stride + now.X * 4, now.Width * 4).Fill(200);
            }
            if (screen.Draw(on, at, stride, before.With(now), now)) drawn++;
            else refused++;
            before = now;
            drawing += BoxScreen.Micros() - t;
        }
        // Taking away a drawing that is not there has to leave the way free for
        // the next one.
        screen.Draw(on, at, stride, before, default);
        screen.Draw(on, at, stride, default, default);
        if (!screen.Draw(on, at, stride, before, before)) refused++;
        if (!screen.Draw(on, at, stride, default, before)) refused++;
        screen.Draw(on, at, stride, before, default);
    }
}
