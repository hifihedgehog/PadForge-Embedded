// CoreCheck --outputs: the box's outputs (model/shims/BoundaryAudio.cs and
// BoundaryAudioEndpoints.cs) on the kernel's dummy card, with one substream to
// a device and ten channels at least. Its mixer has volumes and no mute switch.
// Whoever runs the check loads the card:
//
//   modprobe snd-dummy model=ice1712 pcm_substreams=1
//
// It checks what PadForge reads for the mute of an output without a switch, and
// what happens when the box's own look at a card holds its one substream in the
// moment a sound begins.
extern alias padforge;
using System.Diagnostics;
using NAudio.Wave;
using PadForge.Common.Input;
using NAudio.CoreAudioApi;
using MMDevice = padforge::NAudio.CoreAudioApi.MMDevice;
using WasapiOut = padforge::NAudio.Wave.WasapiOut;

static class OutputCheck
{
    static int s_failed;

    static void Expect(string what, bool holds, object saw = null)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds || saw == null ? "" : ": " + saw));
    }

    internal static int Run()
    {
        var output = AlsaEndpoints.List().Find(d => d.CardId == "Dummy" && d.DataFlow == DataFlow.Render && d.Device == 0);
        var microphone = AlsaEndpoints.List().Find(d => d.CardId == "Dummy" && d.DataFlow == DataFlow.Capture && d.Device == 0);
        if (output == null || microphone == null)
        {
            Console.WriteLine("the dummy card is not there: modprobe snd-dummy model=ice1712 pcm_substreams=1");
            return 2;
        }
        Mute(output);
        Busy(output, microphone);
        Console.WriteLine(s_failed == 0 ? "RESULT the outputs hold" : $"RESULT {s_failed} FAILED");
        return s_failed == 0 ? 0 : 7;
    }

    static string Tried(Func<object> read)
    {
        try { return read()?.ToString(); }
        catch (Exception e) { return e.GetType().Name; }
    }

    static void Mute(MMDevice output)
    {
        string read = Tried(() => output.AudioEndpointVolume.Mute);
        Expect("an output without a mute switch reads as not muted", read == "False", read);
        read = Tried(() => AudioMuteService.GetMuteState(output.ID));
        Expect("PadForge has an answer for it to keep", read == "False", read);
        read = Tried(() => output.AudioEndpointVolume.Mute = true);
        Expect("setting it still says that nothing was muted", read == nameof(NotSupportedException), read);
        read = Tried(() => AlsaEndpoints.Computer.AudioEndpointVolume.Mute);
        Expect("an endpoint on no card has no mute to read", read == nameof(NotSupportedException), read);
        read = Tried(() => new MMDevice("gone", "gone", DataFlow.Render, "hw:CARD=Gone,DEV=0", 9, "Gone", 0, null).AudioEndpointVolume.Mute);
        Expect("nor has a card that is gone", read is not ("False" or "True"), read);
    }

    /// <summary>Holds a device's one substream, as the box's look at a card
    /// does, for so long.</summary>
    static Task Held(MMDevice device, int ms)
    {
        int err = Alsa.snd_pcm_open(out IntPtr pcm, "hw:" + device.Card + "," + device.Device,
            device.DataFlow == DataFlow.Capture ? Alsa.StreamCapture : Alsa.StreamPlayback, Alsa.NonBlock);
        if (err < 0) throw new IOException("the dummy card does not open: " + Alsa.Error(err));
        return Task.Run(() =>
        {
            Thread.Sleep(ms);
            Alsa.snd_pcm_close(pcm);
        });
    }

    static void Busy(MMDevice output, MMDevice microphone)
    {
        int channels = AlsaEndpoints.ChannelsOf(output);
        Expect("the card takes more than two channels", channels > 2, channels);
        var held = Held(output, 40);
        int busy = AlsaEndpoints.ChannelsOf(output);
        held.Wait();
        Expect("an output that is busy for a moment tells its channels", busy == channels, busy);

        held = Held(microphone, 40);
        var clock = Stopwatch.StartNew();
        AlsaEndpoints.ChannelsOf(microphone);
        Expect("a busy microphone is not waited for", clock.ElapsedMilliseconds < 30, clock.ElapsedMilliseconds + " ms");
        held.Wait();

        held = Held(output, 40);
        string played = Tried(() =>
        {
            using var player = new WasapiOut(output, AudioClientShareMode.Shared, true, 30);
            player.Init(new SilenceProvider(WaveFormat.CreateIeeeFloatWaveFormat(48000, 2)));
            player.Play();
            Thread.Sleep(50);
            return player.PlaybackState;
        });
        held.Wait();
        Expect("a sound that begins in that moment plays", played == "Playing", played);

        held = Held(output, 600);
        clock.Restart();
        played = Tried(() =>
        {
            using var player = new WasapiOut(output, AudioClientShareMode.Shared, true, 30);
            player.Init(new SilenceProvider(WaveFormat.CreateIeeeFloatWaveFormat(48000, 2)));
            return "opened";
        });
        Expect("an output another program keeps is given up after a moment", played == nameof(IOException) && clock.ElapsedMilliseconds < 500,
            played + " after " + clock.ElapsedMilliseconds + " ms");
        held.Wait();
    }
}
