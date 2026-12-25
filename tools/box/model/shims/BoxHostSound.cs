// The computer's sound, at the box's edge. On Windows the games run beside
// PadForge, and it hears them through a loopback capture of the default
// playback device: Audio Rumble, its trigger motors and the audio modes of
// the light bar (AudioBassDetector.cs 464-481), and the mirror
// (AudioPassthroughService.cs 510-600, HapticToneService.cs 1560-1572,
// WiiSpeakerService.cs 500-513). The box's games run on the computer it plugs
// into, whose sound comes over the cable to the sound card of a presented
// controller. HIDMaestro hands that out as the computer sends it
// (HMAudioOutput.FramesReceived). This class makes one stereo stream of it at
// 48000 Hz, and AlsaInput gives it to a loopback capture of the default
// playback device (BoundaryAudioCapture.cs).
//
// How it compares with Windows:
// - It holds what the computer plays to a presented controller, so these
//   features work once the computer's output device is one. What the computer
//   plays elsewhere never reaches the box.
// - The box's own sounds, a macro's or the Bass Shakers', play on the box's own
//   output and are not in it. Windows' default device carries both.
// - It has the two speaker channels of a card (ChannelRoles). A capture of a
//   DualSense on Windows has its two haptics channels as well. Those reach a
//   pad through the passthrough's own feed (AudioPassthroughService.cs
//   OnPersonaFrames).
// - Windows has one default device. Two presented cards that play at once are
//   added up here.
// - A pad on a virtual controller with a sound card gets that card's sound
//   straight from it (AudioPassthroughService.cs RoutePersonaFrames), and on
//   Windows the default device is hardly ever that card. Here the mirror always
//   plays the cards, so a pad with the mirror on would play its own card twice.
//   OwnAlone says which of the two ways it takes.
// - It gives nothing while the computer plays nothing, as a loopback capture of
//   an idle device does on Windows.
using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using HIDMaestro;

namespace BoxModel
{
    internal static class HostSound
    {
        /// <summary>What the endpoint of this sound has in place of an ALSA
        /// device's name (AlsaEndpoints.Computer).</summary>
        internal const string Name = "computer";

        internal const int Channels = 2;

        private const int Rate = 48000;

        /// <summary>The frames the mix holds, a quarter of a second. Cards that
        /// play at once are a transfer or two apart.</summary>
        private const int MixFrames = Rate / 4;

        /// <summary>A card that gave nothing for this long has stopped. The
        /// others wait for no such card, nor for one that is SlackFrames
        /// behind.</summary>
        private const int IdleMs = 50, SlackFrames = MixFrames / 2;

        private static readonly object s_gate = new();
        private static readonly List<Card> s_cards = new();
        private static readonly int[] s_mix = new int[MixFrames * Channels];
        private static readonly int[] s_out = new int[MixFrames * Channels];
        private static long s_given;
        private static volatile Action<int[], int> s_ear;
        private static long s_heard = long.MinValue / 2;

        /// <summary>Whether the computer has sent sound to a presented
        /// controller in the last second.</summary>
        internal static bool Plays(long now) => now - System.Threading.Volatile.Read(ref s_heard) <= 1000;

        /// <summary>The card each pad's sound comes straight from, and when it
        /// last did.</summary>
        private static readonly System.Collections.Concurrent.ConcurrentDictionary<Guid, Feed> s_own = new();

        private sealed class Feed
        {
            internal readonly HMAudioOutput Output;
            internal long At;
            internal Feed(HMAudioOutput output) => Output = output;
        }

        /// <summary>A card is quiet once it played nothing louder than this for
        /// QuietMs, the bound below which PadForge takes a sample for silence
        /// (1e-4 of full scale).</summary>
        private const int Quiet = 3, QuietMs = 1000;

        /// <summary>PadForge gives the pad this card's sound straight, a block of
        /// it.</summary>
        internal static void Straight(Guid pad, HMAudioOutput output)
        {
            if (!s_own.TryGetValue(pad, out var own) || !ReferenceEquals(own.Output, output)) s_own[pad] = own = new Feed(output);
            System.Threading.Volatile.Write(ref own.At, Environment.TickCount64);
        }

        /// <summary>How a pad whose mirror plays the endpoint gets the sound of
        /// its own card, for the block that is played now. Null leaves both ways
        /// as they are: the mirror plays something else than the computer's
        /// sound, or no card gives the pad its sound straight. True means that
        /// the pad's own card is the one that plays, and it is taken straight
        /// from it, at the computer's volume and without the mirror's delay.
        /// False means that others play as well, or none does, or that PadForge
        /// has stopped giving the pad its card's sound, as it does once the pad
        /// drives another virtual controller: the mirror has them all, each
        /// once.</summary>
        internal static bool? OwnAlone(Guid pad, string endpoint)
        {
            if (endpoint != NAudio.CoreAudioApi.AlsaEndpoints.Computer.ID || !s_own.TryGetValue(pad, out var own)) return null;
            long now = Environment.TickCount64;
            lock (s_gate)
            {
                bool shown = false, plays = false, others = false;
                foreach (var c in s_cards)
                {
                    bool loud = now - c.LoudAt <= QuietMs;
                    if (!ReferenceEquals(c.Output, own.Output)) others |= loud;
                    else (shown, plays) = (true, loud);
                }
                if (shown) return plays && !others && now - System.Threading.Volatile.Read(ref own.At) <= QuietMs;
            }
            // The card has gone, and its pad hears the mirror alone.
            s_own.TryRemove(pad, out _);
            return null;
        }

        [ThreadStatic] private static float[] t_passed;

        /// <summary>Lets a block of a pad's own card go by unheard, so that what
        /// is taken straight from the card later is not late.</summary>
        internal static void Pass(PadForge.Common.Input.AudioPassthroughService.RemoteAudioRing ring, int count)
        {
            if (t_passed == null || t_passed.Length < count) t_passed = new float[count];
            ring.ReadFloatAdd(t_passed, 0, count);
        }

        /// <summary>Takes in a controller the box presents. One without a sound
        /// card is passed over.</summary>
        internal static void Add(HMController controller) => Add(controller, controller.UsbAudio?.Output);

        internal static void Add(HMController controller, HMAudioOutput output)
        {
            if (output == null || output.Channels == 0 || output.SampleRateHz <= 0 || output.BitsPerSample != 16) return;
            var card = new Card(controller, output);
            lock (s_gate) s_cards.Add(card);
            output.FramesReceived += card.Take;
        }

        internal static void Remove(HMController controller)
        {
            Card card;
            lock (s_gate)
            {
                card = s_cards.Find(c => ReferenceEquals(c.Controller, controller));
                if (card == null) return;
                s_cards.Remove(card);
            }
            card.Output.FramesReceived -= card.Take;
        }

        /// <summary>From here on <paramref name="ear"/> gets the sound as it
        /// comes: 32-bit stereo samples in an array it has to copy, and their
        /// frames. It is called on the thread that brings the sound.</summary>
        internal static void Listen(Action<int[], int> ear)
        {
            lock (s_gate) s_ear += ear;
        }

        /// <summary>Once this returns <paramref name="ear"/> is not called
        /// again.</summary>
        internal static void Stop(Action<int[], int> ear)
        {
            lock (s_gate) s_ear -= ear;
        }

        /// <summary>The frame the card furthest ahead fills next.</summary>
        private static long Lead(long now)
        {
            long lead = s_given;
            foreach (var c in s_cards)
                if (c.Plays(now)) lead = Math.Max(lead, c.At);
            return lead;
        }

        /// <summary>The frame up to which every card that plays has filled the
        /// mix.</summary>
        private static long Filled(long now)
        {
            long lead = Lead(now), to = lead;
            foreach (var c in s_cards)
                if (c.Plays(now) && lead - c.At <= SlackFrames) to = Math.Min(to, c.At);
            return to;
        }

        /// <summary>Gives out the mix up to a frame.</summary>
        private static void Give(long to)
        {
            int frames = (int)(to - s_given);
            if (frames <= 0) return;
            for (int i = 0; i < frames; i++, s_given++)
            {
                int at = (int)(s_given % MixFrames) * Channels;
                for (int c = 0; c < Channels; c++)
                {
                    s_out[i * Channels + c] = Math.Clamp(s_mix[at + c], short.MinValue, short.MaxValue) << 16;
                    s_mix[at + c] = 0;
                }
            }
            s_ear?.Invoke(s_out, frames);
        }

        /// <summary>One presented controller's sound card.</summary>
        private sealed class Card
        {
            private readonly int _frameBytes, _left, _right;
            private readonly double _step;
            private double _between;
            private int _lastLeft, _lastRight;
            private long _last = long.MinValue / 2;

            internal Card(HMController controller, HMAudioOutput output)
            {
                Controller = controller;
                Output = output;
                _frameBytes = output.Channels * 2;
                _left = Math.Max(0, Role(output, "speakerLeft", "headsetLeft")) * 2;
                int right = Role(output, "speakerRight", "headsetRight");
                _right = right < 0 ? _left : right * 2;
                _step = (double)output.SampleRateHz / Rate;
            }

            internal HMController Controller { get; }

            internal HMAudioOutput Output { get; }

            /// <summary>The frame of the mix the card fills next.</summary>
            internal long At { get; private set; }

            internal bool Plays(long now) => now - _last <= IdleMs;

            /// <summary>When the computer last played something on it that can
            /// be heard.</summary>
            internal long LoudAt { get; private set; } = long.MinValue / 2;

            /// <summary>The channel of a side: a DualSense's speaker has one,
            /// and a DualShock 4 calls its two a headset's.</summary>
            private static int Role(HMAudioOutput output, string speaker, string headset)
            {
                for (int i = 0; i < output.ChannelRoles.Count && i < output.Channels; i++)
                    if (output.ChannelRoles[i] == speaker || output.ChannelRoles[i] == headset) return i;
                return -1;
            }

            /// <summary>Adds what came to the mix, drawn out to 48000 Hz along a
            /// line between two samples. A card that starts, or that fell
            /// behind, joins where the others are.</summary>
            internal void Take(HMAudioOutput from, ReadOnlyMemory<byte> pcm)
            {
                System.Threading.Volatile.Write(ref s_heard, Environment.TickCount64);
                if (s_ear == null) return;
                lock (s_gate)
                {
                    if (!s_cards.Contains(this)) return;
                    long now = Environment.TickCount64, lead = Lead(now);
                    if (!Plays(now) || lead - At > SlackFrames) At = lead;
                    _last = now;
                    var data = pcm.Span;
                    for (int at = 0; at + _frameBytes <= data.Length; at += _frameBytes)
                    {
                        int left = BinaryPrimitives.ReadInt16LittleEndian(data[(at + _left)..]);
                        int right = BinaryPrimitives.ReadInt16LittleEndian(data[(at + _right)..]);
                        if (left is > Quiet or < -Quiet || right is > Quiet or < -Quiet) LoudAt = now;
                        for (; _between < 1; _between += _step, At++)
                        {
                            if (At - s_given == MixFrames) Give(At);
                            int to = (int)(At % MixFrames) * Channels;
                            s_mix[to] += (int)Math.Round(_lastLeft + (left - _lastLeft) * _between);
                            s_mix[to + 1] += (int)Math.Round(_lastRight + (right - _lastRight) * _between);
                        }
                        _between -= 1;
                        _lastLeft = left;
                        _lastRight = right;
                    }
                    Give(Filled(now));
                }
            }
        }
    }
}
