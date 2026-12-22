// CoreCheck --host-sound SDL_LIBRARY GADGET_RUN SECONDS [PROFILE]: the sound a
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
extern alias box;

using System.Buffers.Binary;
using System.Diagnostics;
using HIDMaestro;
using BoxContext = box::HIDMaestro.HMContext;

static class HostSoundCheck
{
    private static readonly object s_lock = new();
    private static long s_frames, s_breaks, s_silent, s_calls, s_first = -1, s_last = -1, s_jumped;
    private static int s_channels = 4, s_longest;

    internal static int Run(string[] args)
    {
        if (args.Length < 4 || !int.TryParse(args[3], out int seconds))
        {
            Console.WriteLine("usage: CoreCheck --host-sound SDL_LIBRARY GADGET_RUN SECONDS [PROFILE]");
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
        Console.WriteLine("HOSTSOUND playback " + sound.Output.Channels + " channels at " + sound.Output.SampleRateHz
            + ", microphone " + (sound.Microphone == null ? "none" : sound.Microphone.Channels + " channels at " + sound.Microphone.SampleRateHz));
        sound.Output.StreamingChanged += (_, on) => Console.WriteLine("HOSTSOUND playback " + (on ? "starts" : "stops"));
        sound.Output.FramesReceived += Count;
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
                    Console.WriteLine("HOSTSOUND " + said + " s: frames " + s_frames + " calls " + s_calls + " breaks " + s_breaks
                        + " silent " + s_silent + " jumped " + s_jumped + " longest " + s_longest);
                    s_calls = 0;
                }
        }
        lock (s_lock)
            Console.WriteLine("RESULT frames " + s_frames + " from " + s_first + " to " + s_last + ", breaks " + s_breaks
                + ", silent " + s_silent + ", frames the count jumped " + s_jumped);
        return s_frames > 0 ? 0 : 1;
    }

    private static void Count(HMAudioOutput from, ReadOnlyMemory<byte> pcm)
    {
        var data = pcm.Span;
        int size = s_channels * 2;
        lock (s_lock)
        {
            s_calls++;
            int frames = data.Length / size;
            if (frames > s_longest) s_longest = frames;
            s_frames += frames;
            for (int i = 0; i < frames; i++)
            {
                var f = data[(i * size)..];
                long n = (long)(ushort)BinaryPrimitives.ReadInt16LittleEndian(f)
                    | (long)(ushort)BinaryPrimitives.ReadInt16LittleEndian(f[2..]) << 15;
                if (s_first < 0) { s_first = s_last = n; continue; }
                if (n == s_last + 1) { s_last = n; continue; }
                if (n == 0) { s_silent++; continue; }
                s_breaks++;
                s_jumped += n - s_last - 1;
                s_last = n;
            }
        }
    }
}
