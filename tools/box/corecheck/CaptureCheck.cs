// CoreCheck --capture STEP MICROPHONE_ID: several captures of one microphone at
// once (model/shims/BoundaryAudioCapture.cs), on the kernel's loopback card
// with one substream to a device (modprobe snd-aloop pcm_substreams=1), whose
// first device plays what the microphone hears. Whoever runs the check loads the
// card and feeds it. MICROPHONE_ID is an endpoint of CoreCheck --sound's list.
//
// The left channel of the sound counts its frames, in the 23 bits under the
// sign, so a frame that is lost, doubled or silent shows at once in 24 or more
// bits and in floats alike. The right channel is a 997 Hz tone at half scale,
// which a capture at another rate is checked by: a tone without a gap has
// x[n+1] + x[n-1] = 2 cos(w) x[n] at every sample. A capture of 16 bits hears
// each value of the counter 256 times.
//
// share runs the steps that need no other program: the formats together, the
// first one leaving, captures that come and go on six threads, a handler that
// stalls, one that never returns, a capture started again, one disposed in its
// own handler and in its stop handler, one whose handler throws, one started
// after Dispose, the state of the card once the last has stopped, and one whose
// start fails with the card open. busy starts one capture and prints what it met.
// unplug starts two and prints how each ended when the card went away, and
// whether a new one hears the card that came back.
using System.Collections.Concurrent;
using NAudio.Wave;

static class CaptureCheck
{
    static int s_failed;
    static string s_microphone, s_status;

    internal static int Run(string[] args)
    {
        if (args.Length != 3)
        {
            Console.WriteLine("usage: CoreCheck --capture share|busy|unplug MICROPHONE_ID");
            return 2;
        }
        s_microphone = args[2];
        s_status = "/proc/asound/Loopback/pcm" + s_microphone[^1] + "c/sub0/status";
        Console.WriteLine("BOUND PadForge's captures are the shared ones: " + BoxModel.BoxCapture.Bound);
        if (args[1] == "busy") return Busy();
        if (args[1] == "unplug") return Unplug();
        Formats();
        ComeAndGo();
        Stall();
        Ends();
        Console.WriteLine("RESULT " + (s_failed == 0 ? "passed" : s_failed + " failed"));
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>A capture and what it heard.</summary>
    sealed class Ear : IDisposable
    {
        internal readonly PadForge.WasapiCapture Capture;
        internal long Frames, Calls, Breaks, Silent;
        internal int Stops;
        internal volatile Exception Error;
        internal double Off;
        internal Action<Ear> InCall, InStop;
        readonly string _what;
        double _x1, _x2;
        long _last = -1, _run;
        bool _tone;

        internal Ear(string what, int bufferMs, WaveFormat format = null)
            : this(what, BoxModel.BoxCapture.Of(s_microphone, bufferMs), format) { }

        internal Ear(string what, PadForge.WasapiCapture capture, WaveFormat format = null)
        {
            _what = what;
            Capture = capture;
            if (format != null) Capture.WaveFormat = format;
            Capture.DataAvailable += (_, e) => Hear(e);
            Capture.RecordingStopped += (_, e) =>
            {
                Error = e.Exception;
                Interlocked.Increment(ref Stops);
                InStop?.Invoke(this);
            };
        }

        internal Ear Start()
        {
            Capture.StartRecording();
            return this;
        }

        internal void Forget()
        {
            Frames = Calls = Breaks = Silent = 0;
            Off = 0;
            _last = -1;
            _x1 = _x2 = 0;
            _tone = false;
        }

        void Hear(WaveInEventArgs e)
        {
            var f = Capture.WaveFormat;
            int bytes = f.BitsPerSample / 8;
            bool real = f.Encoding == WaveFormatEncoding.IeeeFloat;
            long Whole(int at) => bytes switch
            {
                2 => BitConverter.ToInt16(e.Buffer, at),
                3 => (sbyte)e.Buffer[at + 2] << 16 | e.Buffer[at + 1] << 8 | e.Buffer[at],
                8 => (long)(BitConverter.ToDouble(e.Buffer, at) * 8388608),
                _ => real ? (long)(BitConverter.ToSingle(e.Buffer, at) * 8388608.0) : BitConverter.ToInt32(e.Buffer, at) >> 8,
            };
            for (int at = 0; at + f.BlockAlign <= e.BytesRecorded; at += f.BlockAlign, Frames++)
            {
                if (f.SampleRate != 48000)
                {
                    double x = BitConverter.ToSingle(e.Buffer, at + bytes);
                    if (Frames > 200) Off = Math.Max(Off, Math.Abs(x + _x2 - 2 * Math.Cos(2 * Math.PI * 997 / f.SampleRate) * _x1));
                    (_x2, _x1) = (_x1, x);
                    if (x != 0) _tone = true;
                    continue;
                }
                long count = Whole(at);
                if (count == 0 && Whole(at + bytes) == 0)
                {
                    if (_last >= 0) Silent++;
                    continue;
                }
                if (bytes == 2)
                {
                    if (count == _last) _run++;
                    else
                    {
                        if (_last >= 0 && (count != (_last + 1 & 0x7FFF) || _run != 256 && _run >= 0)) Breaks++;
                        _run = _last < 0 ? -1000 : 1;
                        _last = count;
                    }
                    continue;
                }
                if (_last >= 0 && count != (_last + 1 & 0x7FFFFF)) Breaks++;
                _last = count;
            }
            Calls++;
            InCall?.Invoke(this);
        }

        /// <summary>True for a capture that has read frames and heard nothing in them.</summary>
        bool Mute => Frames > 0 && !_tone && _last < 0;

        internal bool Whole => !Mute && Breaks == 0 && Silent == 0 && Off < 0.001;

        public override string ToString() => _what + " " + Frames + " frames in " + Calls + " calls, " + Breaks + " breaks, "
            + Silent + " silent" + (Capture.WaveFormat.SampleRate != 48000 ? ", off the tone by " + Off.ToString("F6") : "") + (Mute ? ", no sound at all" : "");

        public void Dispose() => Capture.Dispose();
    }

    static void Say(string step, bool passed, string what)
    {
        if (!passed) s_failed++;
        Console.WriteLine(step + " " + (passed ? "ok" : "FAILED") + ": " + what);
    }

    static string Card()
    {
        try { return File.ReadLines(s_status).First(); }
        catch (Exception e) { return e.GetType().Name; }
    }

    static bool Until(Func<bool> there, int ms)
    {
        long until = Environment.TickCount64 + ms;
        while (!there())
        {
            if (Environment.TickCount64 > until) return false;
            Thread.Sleep(5);
        }
        return true;
    }

    /// <summary>What voice macros ask for and what the bass detector asks for,
    /// then every format beside them, each from its own start.</summary>
    static void Formats()
    {
        var voice = new Ear("voice macros' ask", BoxModel.BoxCapture.Of(s_microphone, 100)).Start();
        Thread.Sleep(300);
        var ears = new List<Ear>
        {
            voice,
            new Ear("the bass detector's ask", new PadForge.Common.Input.FastLoopbackCapture()).Start(),
            new Ear("32-bit integers", 100, new WaveFormat(48000, 32, 2)).Start(),
            new Ear("24-bit integers", 50, new WaveFormat(48000, 24, 2)).Start(),
            new Ear("16-bit integers", 30, new WaveFormat(48000, 16, 2)).Start(),
            new Ear("floats in 4 channels", 100, WaveFormat.CreateIeeeFloatWaveFormat(48000, 4)).Start(),
            new Ear("floats at 16000 Hz", 100, WaveFormat.CreateIeeeFloatWaveFormat(16000, 2)).Start(),
            new Ear("floats at 44100 Hz", 100, WaveFormat.CreateIeeeFloatWaveFormat(44100, 2)).Start(),
        };
        Thread.Sleep(5000);
        // The first one opened the card. It leaves, and the others go on.
        voice.Dispose();
        long before = ears[1].Frames;
        Thread.Sleep(1000);
        long after = ears[1].Frames;
        foreach (var ear in ears) ear.Dispose();
        foreach (var ear in ears) Say("FORMAT", ear.Whole && ear.Frames > ear.Capture.WaveFormat.SampleRate * 45 / 10, ear.ToString());
        Say("FIRST-LEAVES", after - before > 40000, (after - before) + " frames in the second after the first left");
        Say("CLOSED", Card() == "closed", "the card is " + Card());
    }

    /// <summary>Captures that start and end at chance times on six threads,
    /// beside one that stays.</summary>
    static void ComeAndGo()
    {
        var stays = new Ear("the one that stays", 100).Start();
        Thread.Sleep(200);
        var bad = new ConcurrentQueue<string>();
        long starts = 0, frames = 0;
        var threads = Enumerable.Range(0, 6).Select(n => new Thread(() =>
        {
            var chance = new Random(n);
            for (int i = 0; i < 40; i++)
            {
                try
                {
                    var ear = new Ear("thread " + n + " start " + i, chance.Next(3) == 0 ? 60 : 1,
                        chance.Next(2) == 0 ? new WaveFormat(48000, 32, 2) : null).Start();
                    Interlocked.Increment(ref starts);
                    Thread.Sleep(chance.Next(90));
                    if (chance.Next(2) == 0) ear.Capture.StopRecording();
                    ear.Dispose();
                    Interlocked.Add(ref frames, ear.Frames);
                    if (!ear.Whole || ear.Stops != 1 || ear.Error != null) bad.Enqueue(ear + " stops " + ear.Stops + " " + ear.Error?.Message);
                }
                catch (Exception e)
                {
                    bad.Enqueue(e.Message);
                }
            }
        })).ToList();
        threads.ForEach(t => t.Start());
        threads.ForEach(t => t.Join());
        stays.Dispose();
        Say("COME-AND-GO", bad.IsEmpty && starts == 240, starts + " starts heard " + frames + " frames, " + bad.Count + " bad"
            + (bad.TryPeek(out var first) ? ", the first: " + first : ""));
        Say("STAYS", stays.Whole && stays.Frames > 48000, stays.ToString());
        // No other capture is there to keep the card open between these.
        int whole = 0;
        for (int i = 0; i < 25; i++)
        {
            var ear = new Ear("alone", 1).Start();
            Thread.Sleep(40);
            ear.Dispose();
            if (ear.Whole && ear.Frames > 0 && Card() == "closed") whole++;
        }
        Say("OPEN-AND-CLOSE", whole == 25, whole + " of 25 lone captures heard whole sound and left the card closed");
    }

    /// <summary>A handler that stalls loses its own sound alone, and one that
    /// never returns costs the others nothing.</summary>
    static void Stall()
    {
        var steady = new Ear("beside the slow ones", 100).Start();
        var slow = new Ear("the one that stalled 2.5 s", 20);
        slow.InCall = e => { if (e.Calls == 20) Thread.Sleep(2500); };
        slow.Start();
        using var free = new ManualResetEventSlim();
        var stuck = new Ear("the one that never returns", 20);
        stuck.InCall = e => { if (e.Calls == 20) free.Wait(); };
        stuck.Start();
        Thread.Sleep(5000);
        steady.Dispose();
        slow.Dispose();
        Say("STEADY", steady.Whole && steady.Frames > 200000, steady.ToString());
        Say("STALLED", slow.Breaks == 1 && slow.Silent == 0 && slow.Calls > 100, slow.ToString());
        Say("STUCK", stuck.Calls == 20 && Card() != "closed", stuck.ToString());
        free.Set();
        stuck.Dispose();
        Say("CLOSED", Card() == "closed", "the card is " + Card());
    }

    /// <summary>The ways a capture ends and starts again.</summary>
    static void Ends()
    {
        var other = new Ear("the other one", 100).Start();
        var again = new Ear("started again", 20).Start();
        Thread.Sleep(300);
        again.Capture.StopRecording();
        bool stopped = Until(() => again.Stops == 1, 1000);
        bool first = again.Whole && again.Frames > 0;
        again.Forget();
        again.Start();
        Thread.Sleep(300);
        again.Dispose();
        Say("AGAIN", stopped && first && again.Whole && again.Frames > 8000 && again.Stops == 2, again + ", stops " + again.Stops);

        var self = new Ear("disposed in its handler", 20);
        self.InCall = e => { if (e.Calls == 5) e.Dispose(); };
        self.Start();
        bool ended = Until(() => self.Stops == 1, 2000);
        Thread.Sleep(200);
        Say("SELF-DISPOSED", ended && self.Calls == 5 && self.Error == null && self.Whole, self + ", stops " + self.Stops);

        var last = new Ear("disposed in its stop handler", 20);
        last.InStop = e => e.Dispose();
        last.Start();
        Thread.Sleep(100);
        last.Capture.StopRecording();
        Say("STOP-DISPOSED", Until(() => last.Stops == 1, 1000) && last.Whole, last.ToString());

        var thrower = new Ear("whose handler throws", 20);
        thrower.InCall = e => { if (e.Calls == 5) throw new InvalidOperationException("thrown in the handler"); };
        thrower.Start();
        bool threw = Until(() => thrower.Stops == 1, 1000) && thrower.Error is InvalidOperationException;
        thrower.Dispose();
        Say("THROWS", threw && thrower.Calls == 5 && thrower.Whole, thrower + ", ended with " + thrower.Error?.Message);

        string late;
        try { last.Start(); late = "it started"; }
        catch (Exception e) { late = e.GetType().Name; }
        Say("AFTER-DISPOSE", late == nameof(ObjectDisposedException), "a start after Dispose: " + late);

        // A stop alone gives the card back, before any Dispose.
        other.Capture.StopRecording();
        bool closed = Until(() => other.Stops == 1, 1000) && Card() == "closed";
        Say("LAST-STOPS", closed && other.Whole, other + ", then the card is " + Card());
        other.Dispose();

        string bad;
        var wrong = new Ear("no rate", 100, new WaveFormat(0, 16, 2));
        try { wrong.Start(); bad = "it started"; }
        catch (Exception e) { bad = e.GetType().Name; }
        wrong.Dispose();
        Say("BAD-FORMAT", bad != "it started" && Card() == "closed", "a start with a format of no rate: " + bad + ", then the card is " + Card());
    }

    static int Busy()
    {
        long at = Environment.TickCount64;
        var ear = new Ear("alone", 100);
        try
        {
            ear.Start();
            Thread.Sleep(500);
            Console.WriteLine("BUSY started, " + ear + ", the card is " + Card());
        }
        catch (Exception e)
        {
            Console.WriteLine("BUSY refused after " + (Environment.TickCount64 - at) + " ms, " + e.GetType().Name + ": " + e.Message);
        }
        ear.Dispose();
        return 0;
    }

    static int Unplug()
    {
        var one = new Ear("one", 100).Start();
        var two = new Ear("two", new PadForge.Common.Input.FastLoopbackCapture()).Start();
        Thread.Sleep(500);
        Console.WriteLine("UNPLUG ready");
        if (!Until(() => one.Stops == 1 && two.Stops == 1, 30000)) Say("UNPLUG", false, "the captures did not end");
        foreach (var ear in new[] { one, two })
        {
            Say("UNPLUG", ear.Whole && ear.Frames > 0 && ear.Error is IOException, ear + ", ended with " + ear.Error?.Message);
            ear.Dispose();
        }
        Ear back = null;
        bool heard = Until(() =>
        {
            Thread.Sleep(300);
            try
            {
                back = new Ear("on the card that came back", 100).Start();
                Thread.Sleep(1500);
                back.Dispose();
                return back.Frames > 0;
            }
            catch (Exception)
            {
                return false;
            }
        }, 30000);
        Say("BACK", heard, back?.ToString() ?? "no capture started");
        return s_failed == 0 ? 0 : 1;
    }
}
