// CoreCheck --sound SDL_LIBRARY [FILE...]: the box's sound
// (model/shims/BoundaryAudio.cs) under PadForge's own sound code, in a
// process readied as the box readies its own (BoxCore.Prepare), with the
// stand-in library beside SDL_LIBRARY. Each FILE is decoded through the file
// reader and the stream reader, the two SoundMacroService.DecodeAndCache
// opens for a loose file and a package's sound (SoundMacroService.cs
// 495-506), and printed: the rate, the channels, the frames, the peak and
// RMS of the samples, and channel 0's frequency from its rising zero
// crossings. A file the decoder refuses prints the exception. Then the
// first file that decoded plays through SoundMacroService.Play on slot 0,
// which with no pad on the slot takes the default output
// (SoundMacroService.cs 381-405 and 448-473), and the check waits out the
// sound and a second more before StopAll. It first prints the box's
// endpoints (model/shims/BoundaryAudioEndpoints.cs), and a loopback capture
// of the default playback endpoint, as the Audio group's mirror makes one,
// listens while the sound plays: the check prints what it heard, measured as
// the files are.
using NAudio.Wave;
using PadForge.Common.Input;

static class SoundCheck
{
    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --sound SDL_LIBRARY [FILE...]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine);
        string played = null;
        double seconds = 0;
        for (int i = 2; i < args.Length; i++)
        {
            string file = args[i];
            foreach (bool stream in new[] { false, true })
            {
                string how = stream ? "stream" : "file";
                try
                {
                    using WaveStream reader = stream
                        ? BoxModel.BoxSound.OpenStream(new MemoryStream(File.ReadAllBytes(file), writable: false))
                        : BoxModel.BoxSound.OpenFile(file);
                    var (frames, peak, rms, hz) = Measure(reader.ToSampleProvider());
                    Console.WriteLine("DECODE " + Path.GetExtension(file) + " " + how + " rate " + reader.WaveFormat.SampleRate
                        + " channels " + reader.WaveFormat.Channels + " frames " + frames + " peak " + peak.ToString("F3")
                        + " rms " + rms.ToString("F3") + " hz " + hz.ToString("F1"));
                    if (played == null && frames > 0)
                    {
                        played = file;
                        seconds = (double)frames / reader.WaveFormat.SampleRate;
                    }
                }
                catch (Exception e)
                {
                    Console.WriteLine("DECODE " + Path.GetExtension(file) + " " + how + " refused " + e.GetType().Name + ": " + e.Message);
                }
            }
        }
        if (played == null)
        {
            Console.WriteLine("RESULT nothing decoded");
            return 1;
        }
        foreach (var (id, name, capture, loopback) in BoxModel.BoxSound.Endpoints())
            Console.WriteLine("ENDPOINT " + (capture ? "capture " : "playback ") + id + " \"" + name + "\""
                + (capture ? "" : " loopback " + (loopback ? "yes" : "no")));
        var heard = new List<float>();
        IDisposable listen = null;
        try { listen = BoxModel.BoxSound.StartLoopback(heard); }
        catch (Exception e) { Console.WriteLine("LOOPBACK refused " + e.GetType().Name + ": " + e.Message); }
        Console.WriteLine("PLAY " + Path.GetExtension(played) + " " + seconds.ToString("F2") + " s");
        SoundMacroService.Play(0, null, played, 100, false);
        Thread.Sleep((int)(seconds * 1000) + 1000);
        SoundMacroService.StopAll();
        if (listen != null)
        {
            listen.Dispose();
            float[] got;
            lock (heard) got = heard.ToArray();
            var (frames, peak, rms, hz) = Measure(new Mono(got, 48000));
            Console.WriteLine("LOOPBACK frames " + frames + " peak " + peak.ToString("F3") + " rms " + rms.ToString("F3")
                + " hz " + hz.ToString("F1"));
        }
        Console.WriteLine("RESULT played");
        return 0;
    }

    /// <summary>Kept samples as one channel at a rate.</summary>
    sealed class Mono : ISampleProvider
    {
        readonly float[] _samples;
        int _at;

        internal Mono(float[] samples, int rate)
        {
            _samples = samples;
            WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(rate, 1);
        }

        public WaveFormat WaveFormat { get; }

        public int Read(float[] buffer, int offset, int count)
        {
            int n = Math.Min(count, _samples.Length - _at);
            Array.Copy(_samples, _at, buffer, offset, n);
            _at += n;
            return n;
        }
    }

    static (long Frames, double Peak, double Rms, double Hz) Measure(ISampleProvider samples)
    {
        int channels = samples.WaveFormat.Channels;
        var buffer = new float[4096 * channels];
        long frames = 0, rises = 0;
        double peak = 0, sum = 0;
        float last = 0;
        int read;
        while ((read = samples.Read(buffer, 0, buffer.Length)) > 0)
        {
            for (int i = 0; i < read; i++)
            {
                double v = buffer[i];
                peak = Math.Max(peak, Math.Abs(v));
                sum += v * v;
                if (i % channels == 0)
                {
                    if (last < 0 && buffer[i] >= 0) rises++;
                    last = buffer[i];
                }
            }
            frames += read / channels;
        }
        double rms = frames > 0 ? Math.Sqrt(sum / (frames * channels)) : 0;
        double hz = frames > 0 ? rises * (double)samples.WaveFormat.SampleRate / frames : 0;
        return (frames, peak, rms, hz);
    }
}
