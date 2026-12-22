// CoreCheck --host-sound SDL_LIBRARY GADGET_RUN SECONDS [PROFILE [FILE]]: the sound a
// computer plays to the presented controller, and the microphone it hears
// from it, counted frame by frame at HIDMaestro's end (HMUsbAudio.Output and
// Microphone). The check presents PROFILE, the DualSense with its sound card
// when none is named, on the board's port through GADGET_RUN, as the box
// does (model/BoxGadget.cs).
//
// The computer plays a sound whose first two channels count its frames, the
// count's low 15 bits in the first and the next 15 in the second
// (tools/linux-probe/host-sound.py makes it and plays it). A frame whose
// count does not follow the last one is a break. A frame of zeros that breaks
// the count is the silence the gadget bridge puts in the place of a lost
// packet, counted apart. The microphone gets a count of the same form for the
// computer to record. One line a second says what came, and the last line
// starts with RESULT.
//
// The same count is taken a second time from what a loopback capture of the
// default playback device is given (model/shims/BoxHostSound.cs), and its line
// starts with HEARD. With FILE named, what the computer played is kept in it
// as it came.
extern alias padforge;

using System.Buffers.Binary;
using System.Diagnostics;
using HIDMaestro;
using BoxContext = padforge::HIDMaestro.HMContext;

static class HostSoundCheck
{
    private static readonly object s_lock = new();
    private static readonly Tally s_pump = new(), s_heard = new();
    private static long s_calls;
    private static int s_channels = 4, s_longest;
    private static FileStream s_file;

    /// <summary>A count of frames, and where it broke.</summary>
    private sealed class Tally
    {
        private long _frames, _breaks, _silent, _first = -1, _last = -1, _jumped;

        internal long Frames => _frames;

        internal void Next(long n)
        {
            _frames++;
            if (_first < 0 && n == 0) return;
            if (_first < 0) _first = n;
            else if (n == 0) { _silent++; return; }
            else if (n != _last + 1)
            {
                _breaks++;
                _jumped += n - _last - 1;
            }
            _last = n;
        }

        public override string ToString() => "frames " + _frames + " from " + _first + " to " + _last + ", breaks " + _breaks
            + ", silent " + _silent + ", frames the count jumped " + _jumped;
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 4 || !int.TryParse(args[3], out int seconds))
        {
            Console.WriteLine("usage: CoreCheck --host-sound SDL_LIBRARY GADGET_RUN SECONDS [PROFILE [FILE]]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine);
        BoxModel.BoxPorts.Gadget = new BoxModel.BoxGadget(Path.GetFullPath(args[2]), null, Console.WriteLine, false);
        using var context = new BoxContext(HMBackend.Usbip);
        context.LoadDefaultProfiles();
        var profile = context.GetProfile(args.Length > 4 ? args[4] : "dualsense-composite");
        if (profile == null)
        {
            Console.WriteLine("RESULT no such profile");
            return 2;
        }
        using var controller = context.CreateController(profile, "check:host-sound");
        var sound = controller.UsbAudio;
        if (sound?.Output == null)
        {
            Console.WriteLine("RESULT the presented controller has no sound");
            return 1;
        }
        s_channels = sound.Output.Channels;
        if (args.Length > 5) s_file = File.Create(args[5]);
        Console.WriteLine("HOSTSOUND playback " + sound.Output.Channels + " channels at " + sound.Output.SampleRateHz
            + ", microphone " + (sound.Microphone == null ? "none" : sound.Microphone.Channels + " channels at " + sound.Microphone.SampleRateHz));
        sound.Output.StreamingChanged += (_, on) => Console.WriteLine("HOSTSOUND playback " + (on ? "starts" : "stops"));
        sound.Output.FramesReceived += Count;
        BoxModel.HostSound.Listen(Heard);
        if (sound.Microphone != null)
            sound.Microphone.StreamingChanged += (_, on) => Console.WriteLine("HOSTSOUND microphone " + (on ? "starts" : "stops"));
        sound.ControlChanged += (_, e) => Console.WriteLine("HOSTSOUND control " + e.Function + (e.IsMute ? " mute " + e.MuteValue : " " + e.VolumeDb.ToString("F1") + " dB"));

        var clock = Stopwatch.StartNew();
        var block = new byte[480 * 4];
        long said = 0, fed = 0, count = 0;
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            // The microphone's count, 40 ms ahead of the clock.
            while (sound.Microphone != null && fed < clock.ElapsedMilliseconds * 48 + 1920)
            {
                for (int i = 0; i < 480; i++, count++)
                {
                    BinaryPrimitives.WriteInt16LittleEndian(block.AsSpan(i * 4), (short)(count & 0x7fff));
                    BinaryPrimitives.WriteInt16LittleEndian(block.AsSpan(i * 4 + 2), (short)((count >> 15) & 0x7fff));
                }
                if (sound.Microphone.IsStreaming) sound.Microphone.Submit(block);
                else count -= 480;
                fed += 480;
            }
            Thread.Sleep(5);
            if (clock.ElapsedMilliseconds / 1000 == said) continue;
            said = clock.ElapsedMilliseconds / 1000;
            lock (s_lock)
                if (s_calls > 0)
                {
                    Console.WriteLine("HOSTSOUND " + said + " s: calls " + s_calls + " longest " + s_longest + ", pump " + s_pump + ", heard " + s_heard);
                    s_calls = 0;
                }
        }
        BoxModel.HostSound.Stop(Heard);
        lock (s_lock)
        {
            s_file?.Dispose();
            s_file = null;
            Console.WriteLine("HEARD " + s_heard);
            Console.WriteLine("RESULT " + s_pump);
        }
        return s_pump.Frames > 0 ? 0 : 1;
    }

    private static void Heard(int[] from, int frames)
    {
        lock (s_lock)
            for (int i = 0; i < frames; i++)
                s_heard.Next((long)(from[2 * i] >> 16) | (long)(from[2 * i + 1] >> 16) << 15);
    }

    private static void Count(HMAudioOutput from, ReadOnlyMemory<byte> pcm)
    {
        var data = pcm.Span;
        int size = s_channels * 2;
        lock (s_lock)
        {
            s_calls++;
            s_file?.Write(data);
            int frames = data.Length / size;
            if (frames > s_longest) s_longest = frames;
            for (int i = 0; i < frames; i++)
            {
                var f = data[(i * size)..];
                s_pump.Next((long)(ushort)BinaryPrimitives.ReadInt16LittleEndian(f)
                    | (long)(ushort)BinaryPrimitives.ReadInt16LittleEndian(f[2..]) << 15);
            }
        }
    }
}
