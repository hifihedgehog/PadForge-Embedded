// CoreCheck --mirror: Play the Computer's Sound for a controller whose virtual
// controller has a sound card (model/shims/BoxHostSound.cs). What the computer
// plays on that card reaches the controller straight from it, and the mirror's
// source is the sum of all presented cards, so this one is in it as well. Each
// sound has to be heard once: straight from the card while it plays alone, at
// the computer's volume, and from the mirror while others play or play too. A
// controller that has moved to another virtual controller hears its old card
// from the mirror. The two channels of a DualShock 4 keep their sides.
//
// The cards are made up. PadForge's own code takes their sound
// (AudioPassthroughService.cs RoutePersonaFrames), captures what the computer
// plays and mixes both for a controller (SinkSource.Read), which is read here in
// blocks of 10 ms at the pace of a controller's. The sounds are clicks of one
// sample, which can be counted. It needs no controller and no sound card.
// Returns 0 when all of it holds, else 7.
extern alias padforge;
using System.Buffers.Binary;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using HIDMaestro;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;
using PadForge.Common.Input;
using Service = PadForge.Common.Input.AudioPassthroughService;

static class MirrorCheck
{
    const int Rate = 48000, Block = Rate / 100;

    /// <summary>The clicks of the controller's own card, those of another one,
    /// and the volume the computer has set on the first.</summary>
    const float Own = 0.5f, Other = 0.375f, Volume = 0.5f;

    const BindingFlags Any = BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.Static | BindingFlags.Instance;

    static int s_failed;
    static readonly Guid s_pad = Guid.NewGuid();
    static ISampleProvider s_source;
    static Card s_own, s_other;

    static void Expect(string what, bool holds, object saw)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + ": " + saw);
    }

    /// <summary>A presented controller's sound card, with a DualSense's four
    /// channels unless others are given.</summary>
    sealed class Card
    {
        internal readonly HMController Controller = (HMController)RuntimeHelpers.GetUninitializedObject(typeof(HMController));
        internal readonly HMAudioOutput Output;
        private readonly Action<ReadOnlyMemory<byte>> _raise;

        /// <summary>Gets the sound first, as PadForge does: a transfer's arrival
        /// comes before its end, which the mirror takes.</summary>
        internal Action<HMAudioOutput, ReadOnlyMemory<byte>> Arrives;

        internal Card(int rate = Rate, params string[] roles)
        {
            if (roles.Length == 0) roles = new[] { "speakerLeft", "speakerRight", "hapticLeft", "hapticRight" };
            var make = typeof(HMAudioOutput).GetConstructors(Any).Single();
            var format = Activator.CreateInstance(make.GetParameters()[0].ParameterType);
            void Set(string name, object value) => format.GetType().GetProperty(name).SetValue(format, value);
            Set("Channels", roles.Length);
            Set("BitsPerSample", 16);
            Set("SampleRateHz", rate);
            Set("ChannelRoles", new List<string>(roles));
            Output = (HMAudioOutput)make.Invoke(new[] { format, (byte)1, null });
            _raise = typeof(HMAudioOutput).GetMethod("RaiseFrames", Any).CreateDelegate<Action<ReadOnlyMemory<byte>>>(Output);
            BoxModel.HostSound.Add(Controller, Output);
        }

        /// <summary>Ten milliseconds from the computer, with a click or silent.</summary>
        internal void Play(float click)
        {
            var pcm = new byte[Block * 8];
            if (click != 0)
                for (int side = 0; side < 2; side++)
                    BinaryPrimitives.WriteInt16LittleEndian(pcm.AsSpan(Block / 2 * 8 + side * 2), (short)(click * 32768));
            Play(pcm);
        }

        internal void Play(byte[] pcm)
        {
            Arrives?.Invoke(Output, pcm);
            _raise(pcm);
        }
    }

    /// <summary>A DualShock 4 calls its two channels a headset's. The left one
    /// plays a level of 8000 here and the right one -2000, and each has to come
    /// out on its own side.</summary>
    static void AHeadsetsSides()
    {
        const int DualShockRate = 32000;
        var card = new Card(DualShockRate, "headsetLeft", "headsetRight");
        long left = 0, right = 0, frames = 0;
        void Ear(int[] mix, int count)
        {
            for (int i = 0; i < count; i++)
            {
                left += mix[i * 2];
                right += mix[i * 2 + 1];
            }
            frames += count;
        }
        var pcm = new byte[DualShockRate / 100 * 4];
        for (int at = 0; at < pcm.Length; at += 4)
        {
            BinaryPrimitives.WriteInt16LittleEndian(pcm.AsSpan(at), 8000);
            BinaryPrimitives.WriteInt16LittleEndian(pcm.AsSpan(at + 2), -2000);
        }
        BoxModel.HostSound.Listen(Ear);
        for (int i = 0; i < 40; i++)
        {
            card.Play(pcm);
            Thread.Sleep(10);
        }
        BoxModel.HostSound.Stop(Ear);
        BoxModel.HostSound.Remove(card.Controller);
        Expect("a DualShock 4's two channels stay on their sides", frames > 0 && right < 0 && Math.Abs((double)left / right + 4) < 0.05,
            frames + " frames, left to right " + (right == 0 ? "with nothing on the right" : ((double)left / right).ToString("F2")));
    }

    internal static int Run()
    {
        s_own = new Card();
        s_other = new Card();
        // The controller's virtual controller is the first card's, so PadForge
        // hands that card's sound to it.
        var feed = new Service.PersonaFeed { Slot = 0, Targets = new[] { s_pad }, SpkL = 0, SpkR = 1, HapL = -1, HapR = -1, SpeakerGain = Volume };
        feed.Diag.CbLastLog = long.MaxValue / 2;
        var route = typeof(Service).GetMethod("RoutePersonaFrames", Any)
            .CreateDelegate<Action<Service.PersonaFeed, HMAudioOutput, ReadOnlyMemory<byte>>>();
        s_own.Arrives = (from, pcm) => route(feed, from, pcm);

        var kind = typeof(Service).GetNestedType("Sink", BindingFlags.NonPublic);
        object sink = Activator.CreateInstance(kind, true);
        void Put(string field, object value) => kind.GetField(field, Any).SetValue(sink, value);
        Put("DeviceGuid", s_pad);
        Put("MacroMixer", new MixingSampleProvider(WaveFormat.CreateIeeeFloatWaveFormat(Rate, 2)) { ReadFully = true });
        s_source = (ISampleProvider)Activator.CreateInstance(typeof(Service).GetNestedType("SinkSource", BindingFlags.NonPublic), Any, null, new[] { sink }, null);
        var capture = Service.CreateCaptureEntry(AlsaEndpoints.Computer.ID, Guid.Empty,
            new padforge::PadForge.WasapiLoopbackCapture(AlsaEndpoints.Computer));
        Expect("the mirror hears what the computer plays", capture != null, capture == null ? "no capture" : "it listens");
        if (capture == null) return 7;

        // The mirror is off: the controller has its own card's sound alone.
        var heard = Hear(own: 4, other: 4);
        Expect("with the mirror off the controller plays its own card", heard is { Straight: 4, Mirrored: 0, Others: 0 }, heard);
        Put("Capture", capture);
        Put("PassthroughOn", true);
        // The other card's last click is over a second ago from here on.
        Hear(silent: 130);

        heard = Hear(own: 8);
        Expect("its own card alone is heard once, straight and at the computer's volume", heard is { Straight: 8, Mirrored: 0 }, heard);
        long delay = heard.Late;
        Hear(silent: 115);
        heard = Hear(own: 1);
        Expect("and after a pause without a longer delay", heard.Straight == 1 && Math.Abs(heard.Late - delay) <= Block, heard.Late / 48 + " ms, before " + delay / 48 + " ms");
        Hear(silent: 130);
        heard = Hear(other: 8);
        Expect("another card alone is heard once, from the mirror", heard is { Straight: 0, Mirrored: 0, Others: 8 }, heard);
        heard = Hear(own: 8, other: 8);
        Expect("two cards that play at once are each heard once", heard.Straight + heard.Mirrored == 8 && heard.Others == 8, heard);
        Hear(silent: 130);

        // The controller moves to another virtual controller, and the computer
        // plays on to the first one's card. PadForge takes the card's sound
        // away from it (AudioPassthroughService.PersonaOwnership.cs
        // ClearUnusedPersonaRingsNoLock), the card stays.
        feed.Targets = Array.Empty<Guid>();
        ((System.Collections.IDictionary)typeof(Service).GetField("_personaSpeakerRings", Any).GetValue(null)).Remove(s_pad);
        Hear(silent: 115);
        heard = Hear(own: 8);
        Expect("a controller that has left the card hears it from the mirror", heard is { Straight: 0, Mirrored: 8 }, heard);
        feed.Targets = new[] { s_pad };
        Hear(silent: 130);
        heard = Hear(own: 8);
        Expect("and straight again once it is back", heard is { Straight: 8, Mirrored: 0 }, heard);
        Hear(silent: 130);
        BoxModel.HostSound.Remove(s_own.Controller);
        heard = Hear(other: 4);
        Expect("and the other goes on once the controller's own is gone", heard is { Straight: 0, Mirrored: 0, Others: 4 }, heard);
        capture.Cap.StopRecording();
        capture.Cap.Dispose();
        BoxModel.HostSound.Remove(s_other.Controller);
        AHeadsetsSides();
        if (s_failed > 0) Console.WriteLine(s_failed + " did not hold");
        return s_failed == 0 ? 0 : 7;
    }

    /// <summary>The clicks that came out: the own card's at the computer's
    /// volume, the same at full scale, and the other card's. Late is how many
    /// samples the first one took.</summary>
    record Heard(int Straight, int Mirrored, int Others, long Late);

    /// <summary>Plays the clicks, 150 ms from one to the next and the other card's
    /// halfway between, and reads what the controller gets. Both cards send
    /// silence in between, as a computer does that keeps them open.</summary>
    static Heard Hear(int own = 0, int other = 0, int silent = 20)
    {
        int straight = 0, mirrored = 0, others = 0;
        long late = -1, first = -1;
        var block = new float[Block * 2];
        var clock = Stopwatch.StartNew();
        int blocks = Math.Max(own, other) * 15 + silent;
        for (int i = 0; i < blocks; i++)
        {
            bool now = i % 15 == 0 && i / 15 < own;
            if (now && first < 0) first = (long)i * Block + Block / 2;
            s_own.Play(now ? Own : 0);
            s_other.Play(i % 15 == 7 && i / 15 < other ? Other : 0);
            s_source.Read(block, 0, block.Length);
            for (int f = 0; f < Block; f++)
            {
                float a = block[f * 2];
                if (a == 0) continue;
                if (Math.Abs(a - Own * Volume) < 0.01f) straight++;
                else if (Math.Abs(a - Own) < 0.01f) mirrored++;
                else if (Math.Abs(a - Other) < 0.01f) others++;
                else Console.WriteLine("     a sample of " + a);
                if (late < 0 && first >= 0) late = (long)i * Block + f - first;
            }
            int rest = (int)((i + 1) * 10 - clock.ElapsedMilliseconds);
            if (rest > 0) Thread.Sleep(rest);
        }
        return new Heard(straight, mirrored, others, late);
    }
}
