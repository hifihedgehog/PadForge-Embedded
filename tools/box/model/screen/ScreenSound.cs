// The sound of what the box's own screen shows. It plays on the sound card of
// the display's socket, or on the output that the user picked, through the box's
// shared stream for that card (AlsaOutput in shims/BoundaryAudio.cs), so what the
// box plays itself mixes in. A display without sound leaves it to the box's
// default device.
//
// The card gets as many channels as the sound has, so that a receiver behind an
// HDMI socket gets stereo as stereo and 5.1 as 5.1. What the user set for an
// output, as its equalizer, comes behind that (PadForge.Engine/Sound).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using PadForge.Engine.Sound;
using PadForge.Services.RemotePlay.Watch;

namespace BoxModel
{
    /// <summary>Where a stream's sound comes from.</summary>
    internal interface IScreenSound
    {
        /// <summary>The most channels it has had: 2, 6 or 8, and 0 before the first
        /// sound. Any thread may ask.</summary>
        int Channels { get; }

        /// <summary>The next samples: 48,000 a second for each of 2, 6 or 8
        /// channels, in Windows' order. All of <paramref name="samples"/> is
        /// filled, with silence where there is no sound. Called on the sound
        /// card's thread, which plays the box's other sounds as well, so it never
        /// waits.</summary>
        void Take(Span<float> samples, int channels);
    }

    /// <summary>An output: the ID that the user's settings for it are kept under,
    /// its name, and the most channels it gets, 2, 6 or 8.</summary>
    internal sealed record ScreenOutput(string Id, string Name, int Channels);

    /// <summary>What plays that sound. The tests have one without
    /// hardware.</summary>
    internal interface IScreenSpeaker : IDisposable
    {
        /// <param name="display">The display that is on, or null.</param>
        /// <param name="output">The ID of the output that the user picked, or null
        /// for the display's own.</param>
        /// <param name="channels">The most that it gets, or 0 for as many as it
        /// has.</param>
        void Use(ScreenDisplay display, string output, int channels);

        /// <summary>Plays a source's sound, or with null none. The source from
        /// before is not called any more once this returns. Say it again after the
        /// source's first sound.</summary>
        void Play(IScreenSound source);

        /// <summary>The output that plays, or that would, or null while none is
        /// known. Any thread may ask.</summary>
        ScreenOutput Output { get; }
    }

    internal sealed class ScreenSound : IScreenSpeaker, IWideInput
    {
        private const int LookMs = 1000;

        /// <summary>How often the output that it should be is tried before another
        /// one takes over. A display that is being turned on takes sound later than
        /// its first picture.</summary>
        private const int OwnTries = 4;

        private readonly Action<string> _line;
        private readonly Action _changed;
        private readonly WatchOutputs _outputs;
        private readonly object _reading = new(), _opening = new(), _shaping = new();
        private readonly Timer _look;

        private readonly record struct Wanted(ScreenDisplay Display, string Output, int Channels);

        // Under _reading.
        private IScreenSound _source;
        private Wanted _wanted;
        private bool _waits; // the source had no sound yet
        private SoundShape _shape;
        private SoundShaper _shaper;

        // Under _opening.
        private WasapiOut _player;
        private MMDevice _device;
        private Wanted _plays;
        private int _tries;
        private string _said;
        private bool _closed;

        private volatile ScreenOutput _output;

        /// <param name="changed">Called on another thread when
        /// <see cref="Output"/> is another one.</param>
        /// <param name="outputs">How the user wants to hear each output, or null for
        /// as it comes.</param>
        internal ScreenSound(Action<string> line, Action changed = null, WatchOutputs outputs = null)
        {
            (_line, _changed, _outputs) = (line ?? (_ => { }), changed ?? (() => { }), outputs);
            _look = new Timer(_ => Look());
            if (outputs != null) outputs.Changed += Shape;
        }

        /// <summary>The device that plays, or null.</summary>
        internal volatile string Device;

        public ScreenOutput Output => _output;

        public void Use(ScreenDisplay display, string output, int channels)
        {
            var wanted = new Wanted(display, output, channels);
            bool plays;
            lock (_reading)
            {
                if (_wanted == wanted) return;
                _wanted = wanted;
                plays = _source != null;
            }
            Soon(plays);
        }

        public void Play(IScreenSound source)
        {
            lock (_reading)
            {
                if (_source == source && !(_waits && source.Channels != 0)) return;
                _source = source;
                _waits = source is { Channels: 0 };
            }
            Soon(source != null);
        }

        /// <summary>Another thread looks, since to open a card can take a tenth of
        /// a second.</summary>
        private void Soon(bool plays)
        {
            try { _look.Change(0, plays ? LookMs : Timeout.Infinite); }
            catch (ObjectDisposedException) { }
        }

        public void Dispose()
        {
            if (_outputs != null) _outputs.Changed -= Shape;
            lock (_reading) _source = null;
            _look.Dispose();
            lock (_opening)
            {
                _closed = true;
                Close();
            }
        }

        int IWideInput.Wants
        {
            get
            {
                lock (_reading) return _source == null ? 2 : Math.Min(Math.Max(2, _source.Channels), Most(_wanted));
            }
        }

        private static int Most(in Wanted wanted) => wanted.Channels == 0 ? 8 : wanted.Channels;

        /// <summary>The player's input. Without a source it ends, and the player
        /// with it.</summary>
        int IWideInput.Read(Span<float> samples, int channels)
        {
            lock (_reading)
            {
                if (_source == null) return 0;
                _source.Take(samples, channels);
                if (_shaper?.Channels != channels)
                {
                    // The card was opened with another number, and no sound goes on
                    // through that.
                    _shaper = new SoundShaper(AlsaOutput.Rate, channels);
                    _shaper.Set(_shape);
                }
                if (_shaper.Active) _shaper.Process(samples);
                return samples.Length;
            }
        }

        /// <summary>Takes what the user set for the output that is known. Any thread
        /// may call it.</summary>
        /// <param name="id">The output whose settings changed, or null for
        /// all.</param>
        private void Shape(string id)
        {
            lock (_shaping)
            {
                var output = _output;
                if (_outputs == null || output == null || id != null && !id.Equals(output.Id, StringComparison.OrdinalIgnoreCase)) return;
                var shape = _outputs.ShapeOf(output.Id);
                // Crossfeed is for the two ears of a headphone. An output with more
                // channels gets stereo as stereo here, and its settings show no
                // crossfeed (WatchOutput.IsStereo).
                if (output.Channels > 2 && shape.CrossfeedLevel != 0)
                    shape = new SoundShape
                    {
                        EqEnabled = shape.EqEnabled, EqBands = shape.EqBands, EqPreampDb = shape.EqPreampDb,
                        LimiterEnabled = shape.LimiterEnabled, LimiterCeiling = shape.LimiterCeiling,
                    };
                SoundShaper shaper;
                lock (_reading) (_shape, shaper) = (shape, _shaper);
                shaper?.Set(shape);
            }
        }

        /// <summary>Once a second while there is a source: a player whose device
        /// failed, or whose display was turned off and on, is made anew.</summary>
        private void Look()
        {
            lock (_opening)
            {
                if (_closed) return;
                IScreenSound source;
                Wanted wanted;
                lock (_reading) (source, wanted) = (_source, _wanted);
                bool another = (wanted.Display, wanted.Output) != (_plays.Display, _plays.Output);
                if (source == null || another) Close();
                if (another) _tries = 0;
                _plays = wanted;
                if (wanted.Display == null) Tell(null);
                else if (_player?.PlaybackState == PlaybackState.Playing) Tell(Of(_device, wanted, _player.Channels.Most));
                else if (source is { Channels: not 0 })
                {
                    Close();
                    Open(wanted);
                }
                // The first request for a PC's screen says how many channels there
                // are to fill, so the output is looked for before any sound.
                else if (Devices(wanted, false).FirstOrDefault() is { } first) Tell(Of(first, wanted, AlsaEndpoints.MostOf(first)));
            }
        }

        private void Close()
        {
            _player?.Dispose();
            (_player, _device, Device) = (null, null, null);
        }

        private void Open(in Wanted wanted)
        {
            string why = null;
            foreach (var device in Devices(wanted, ++_tries >= OwnTries))
            {
                var player = new WasapiOut(device, AudioClientShareMode.Shared, true, AlsaOutput.LatencyMs);
                try
                {
                    player.Init(this);
                    player.Play();
                }
                catch (IOException e)
                {
                    player.Dispose();
                    why ??= e.Message;
                    continue;
                }
                (_player, _device, _tries) = (player, device, 0);
                Device = device.FriendlyName;
                Say("screen: the sound plays on " + device.FriendlyName);
                Tell(Of(device, wanted, player.Channels.Most));
                return;
            }
            if (_tries >= OwnTries) Say("screen: no sound: " + (why ?? "no device plays"));
        }

        private void Say(string text)
        {
            if (_said == text) return;
            _said = text;
            _line(text);
        }

        private void Tell(ScreenOutput output)
        {
            if (output == _output) return;
            _output = output;
            Shape(null);
            _changed();
        }

        /// <summary>A display's own card stays the same with another display in its
        /// socket, and what is right for one is wrong for the next. So its settings
        /// go by both names.</summary>
        private static ScreenOutput Of(MMDevice device, in Wanted wanted, int most)
        {
            most = Math.Min(most, Most(wanted));
            if (!CardsOf(wanted.Display.Socket).Contains(device.CardId)) return new(device.ID, device.FriendlyName, most);
            return wanted.Display.Name is { Length: > 0 } name ? new(device.ID + " " + name, name, most) : new(device.ID, wanted.Display.Socket, most);
        }

        /// <summary>The devices to try: the one that was picked, or the display's
        /// own.</summary>
        /// <param name="any">It did not work, so that the others come after
        /// it.</param>
        private static IEnumerable<MMDevice> Devices(Wanted wanted, bool any)
        {
            using var en = new MMDeviceEnumerator();
            var all = en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active);
            MMDevice own = null, picked = null, other = null;
            foreach (string card in CardsOf(wanted.Display.Socket))
                foreach (var d in all)
                    if (d.CardId == card) own ??= d;
            foreach (var d in all)
                if (d.ID == wanted.Output) picked = d;
            var first = picked ?? own;
            if (first != null)
            {
                yield return first;
                if (!any) yield break;
                if (own != null && own != first) yield return own;
            }
            try { other = en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Console); }
            catch (COMException) { } // no device plays
            if (other != null && other.ID != first?.ID && other.ID != own?.ID) yield return other;
        }

        /// <summary>What a Raspberry Pi's kernel calls the sound card of an HDMI
        /// socket: vc4hdmi0 and vc4hdmi1 where it has two, and vc4hdmi where it
        /// has one (vc4_hdmi.c, the card names of its variants). ALSA leaves
        /// out the hyphens of a card's name in its ID.</summary>
        internal static string[] CardsOf(string socket)
        {
            if (socket is not { Length: 6 } || !socket.StartsWith("HDMI-", StringComparison.Ordinal) || socket[5] is < '1' or > '9')
                return Array.Empty<string>();
            string numbered = "vc4hdmi" + (char)(socket[5] - 1);
            return socket[5] == '1' ? new[] { numbered, "vc4hdmi" } : new[] { numbered };
        }
    }
}
