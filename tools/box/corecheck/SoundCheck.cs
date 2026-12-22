// CoreCheck --sound SDL_LIBRARY [--out DIR] [FILE...]: the box's sound
// (model/shims/BoundaryAudio.cs) under PadForge's own sound code, in a
// process readied as the box readies its own (BoxCore.Prepare), with the
// stand-in library beside SDL_LIBRARY. Each FILE is decoded through the file
// reader and the stream reader, the two SoundMacroService.DecodeAndCache
// opens for a loose file and a package's sound (SoundMacroService.cs
// 495-506), and printed: the rate, the channels, the frames, the peak and
// RMS of the samples, and channel 0's frequency from its rising zero
// crossings. A file the decoder refuses prints the exception. With --out,
// each reader's samples go to DIR as raw floats, for sound-files.py
// (tools/linux-probe) to hold against the sound the file was made from, and
// the check stops there. Without it, the check prints the box's default
// endpoints and its list (model/shims/BoundaryAudioEndpoints.cs), and the
// first file that decoded plays through SoundMacroService.Play on slot 0,
// which with no pad on the slot takes the default output
// (SoundMacroService.cs 381-405 and 448-473).
// With a second file that decoded, the two play at once after that, on slots
// 0 and 1, each through its slot's own player. The check waits out each sound
// and a second more before StopAll. A loopback capture of the default
// playback endpoint, as the Audio group's mirror makes one, listens to each:
// the check prints what it heard, measured as the files are.
//
// CoreCheck --peer-sound SDL_LIBRARY DEVICE_PATH PRODUCT SECONDS: a Remote
// Link peer's sound for one of the box's own Sony pads. PadForge hands each
// block a peer sends to AudioPassthroughService.FeedRemoteAudio
// (InputService.cs 14518), which plays it on the pad as RemoteFedSlot
// (AudioPassthroughService.cs 3420-3430). The check puts the pad at
// DEVICE_PATH on the device list as online, with PRODUCT, its product ID in
// hex, and feeds it a 440 Hz tone at 0.4 in blocks of 256 frames, a peer's
// block (1590), at the rate it plays. It prints each SINK line the service
// writes. What the pad gets is read at the pad.
using NAudio.Wave;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;

static class SoundCheck
{
    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --sound SDL_LIBRARY [--out DIR] [FILE...]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine);
        var sounds = new List<(string File, double Seconds)>();
        string into = args.Length > 3 && args[2] == "--out" ? args[3] : null;
        for (int i = into == null ? 2 : 4; i < args.Length; i++)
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
                    using Stream kept = into == null ? null : File.Create(Path.Combine(into, Path.GetFileName(file) + "." + how + ".f32"));
                    var (frames, peak, rms, hz) = Measure(reader.ToSampleProvider(), kept);
                    Console.WriteLine("DECODE " + Path.GetFileName(file) + " " + how + " rate " + reader.WaveFormat.SampleRate
                        + " channels " + reader.WaveFormat.Channels + " frames " + frames + " peak " + peak.ToString("F3")
                        + " rms " + rms.ToString("F3") + " hz " + hz.ToString("F1"));
                    if (!stream && frames > 0) sounds.Add((file, (double)frames / reader.WaveFormat.SampleRate));
                }
                catch (Exception e)
                {
                    Console.WriteLine("DECODE " + Path.GetFileName(file) + " " + how + " refused " + e.GetType().Name + ": " + e.Message);
                }
            }
        }
        if (sounds.Count == 0)
        {
            Console.WriteLine("RESULT nothing decoded");
            return 1;
        }
        if (into != null)
        {
            Console.WriteLine("RESULT decoded");
            return 0;
        }
        Console.WriteLine("DEFAULT playback " + (BoxModel.BoxSound.DefaultId(false) ?? "none"));
        Console.WriteLine("DEFAULT capture " + (BoxModel.BoxSound.DefaultId(true) ?? "none"));
        foreach (var (id, name, capture, loopback, channels, container) in BoxModel.BoxSound.Endpoints())
            Console.WriteLine("ENDPOINT " + (capture ? "capture " : "playback ") + id + " \"" + name + "\" channels " + channels
                + (capture ? "" : " loopback " + (loopback ? "yes" : "no"))
                + " container " + (container == Guid.Empty ? "none" : container.ToString("N")[..8]));
        Hear("ONE", sounds.GetRange(0, 1));
        if (sounds.Count > 1) Hear("TWO", sounds.GetRange(0, 2));
        Console.WriteLine("RESULT played");
        return 0;
    }

    internal static int Peer(string[] args)
    {
        if (args.Length != 5 || !ushort.TryParse(args[3], System.Globalization.NumberStyles.HexNumber, null, out ushort product)
            || !int.TryParse(args[4], out int seconds))
        {
            Console.WriteLine("usage: CoreCheck --peer-sound SDL_LIBRARY DEVICE_PATH PRODUCT SECONDS");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null,
            line => { if (line.Contains("SINK ")) Console.WriteLine(line); });
        SettingsManager.UserDevices ??= new DeviceCollection();
        var pad = new UserDevice { InstanceGuid = Guid.NewGuid(), VendorId = 0x054C, ProdId = product, DevicePath = args[2], IsOnline = true };
        lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(pad);
        const int Rate = 48000, Block = 256;
        var pcm = new byte[Block * 4];
        long sent = 0;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (sent < (long)seconds * Rate)
        {
            for (int i = 0; i < Block; i++)
            {
                short v = (short)(Math.Sin(2 * Math.PI * 440 * (sent + i) / Rate) * 0.4 * 32767);
                BitConverter.TryWriteBytes(pcm.AsSpan(i * 4), v);
                BitConverter.TryWriteBytes(pcm.AsSpan(i * 4 + 2), v);
            }
            AudioPassthroughService.FeedRemoteAudio(pad.InstanceGuid, pcm);
            sent += Block;
            int ahead = (int)(sent * 1000 / Rate - clock.ElapsedMilliseconds);
            if (ahead > 0) Thread.Sleep(ahead);
        }
        Console.WriteLine("PEER fed " + sent + " frames in " + clock.Elapsed.TotalSeconds.ToString("F2") + " s");
        AudioPassthroughService.Shutdown();
        return 0;
    }

    /// <summary>Plays each sound on a slot of its own, all at once, and prints
    /// what a loopback capture of the default endpoint heard.</summary>
    static void Hear(string what, List<(string File, double Seconds)> sounds)
    {
        var heard = new List<float>();
        IDisposable listen = null;
        try { listen = BoxModel.BoxSound.StartLoopback(heard); }
        catch (Exception e) { Console.WriteLine(what + " loopback refused " + e.GetType().Name + ": " + e.Message); }
        double seconds = sounds.Max(s => s.Seconds);
        Console.WriteLine(what + " plays " + string.Join(" and ", sounds.Select(s => Path.GetFileName(s.File))) + " for " + seconds.ToString("F2") + " s");
        for (int slot = 0; slot < sounds.Count; slot++) SoundMacroService.Play(slot, null, sounds[slot].File, 100, false);
        Thread.Sleep((int)(seconds * 1000) + 1000);
        SoundMacroService.StopAll();
        if (listen == null) return;
        listen.Dispose();
        float[] got;
        lock (heard) got = heard.ToArray();
        var (frames, peak, rms, hz) = Measure(new Mono(got, 48000));
        Console.WriteLine(what + " heard frames " + frames + " peak " + peak.ToString("F3") + " rms " + rms.ToString("F3")
            + " hz " + hz.ToString("F1"));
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

    static (long Frames, double Peak, double Rms, double Hz) Measure(ISampleProvider samples, Stream kept = null)
    {
        int channels = samples.WaveFormat.Channels;
        var buffer = new float[4096 * channels];
        long frames = 0, rises = 0;
        double peak = 0, sum = 0;
        float last = 0;
        int read;
        while ((read = samples.Read(buffer, 0, buffer.Length)) > 0)
        {
            kept?.Write(System.Runtime.InteropServices.MemoryMarshal.AsBytes(buffer.AsSpan(0, read)));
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
