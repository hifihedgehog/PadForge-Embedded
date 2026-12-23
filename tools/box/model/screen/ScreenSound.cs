// The sound of what the box's own screen shows. It plays on the sound card of
// the display's socket, through the box's shared stream for that card
// (AlsaOutput in shims/BoundaryAudio.cs), so what the box plays itself mixes
// in. A display without sound leaves it to the box's default device.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace BoxModel
{
    /// <summary>Where a stream's sound comes from.</summary>
    internal interface IScreenSound
    {
        /// <summary>The next samples: 48,000 a second for each ear, left and
        /// right by turns. All of <paramref name="samples"/> is filled, with
        /// silence where there is no sound. Called on the sound card's thread,
        /// which plays the box's other sounds as well, so it never
        /// waits.</summary>
        void Take(Span<float> samples);
    }

    /// <summary>What plays that sound. The tests have one without
    /// hardware.</summary>
    internal interface IScreenSpeaker : IDisposable
    {
        void Play(IScreenSound source, ScreenDisplay display);
    }

    internal sealed class ScreenSound : IScreenSpeaker, ISampleProvider
    {
        private const int LookMs = 1000;

        /// <summary>How often the display's own card is tried before the default
        /// device takes over. A display that is being turned on takes sound
        /// later than its first picture.</summary>
        private const int OwnTries = 4;

        private readonly Action<string> _line;
        private readonly object _reading = new(), _opening = new();
        private readonly Timer _look;

        // Under _reading.
        private IScreenSound _source;
        private ScreenDisplay _display;

        // Under _opening.
        private WasapiOut _player;
        private ScreenDisplay _playsFor;
        private int _tries;
        private string _said;
        private bool _closed;

        internal ScreenSound(Action<string> line)
        {
            _line = line ?? (_ => { });
            _look = new Timer(_ => Look());
        }

        public WaveFormat WaveFormat { get; } = WaveFormat.CreateIeeeFloatWaveFormat(AlsaOutput.Rate, 2);

        /// <summary>The device that plays, or null.</summary>
        internal volatile string Device;

        /// <summary>Plays a source's sound on a display's card, or with null no
        /// sound. The source from before is not called any more once this
        /// returns. The card is opened on another thread, since that can take a
        /// tenth of a second.</summary>
        public void Play(IScreenSound source, ScreenDisplay display)
        {
            lock (_reading)
            {
                if (_source == source && _display == display) return;
                _source = source;
                _display = display;
            }
            try { _look.Change(0, source == null ? Timeout.Infinite : LookMs); }
            catch (ObjectDisposedException) { }
        }

        public void Dispose()
        {
            lock (_reading) _source = null;
            _look.Dispose();
            lock (_opening)
            {
                _closed = true;
                Close();
            }
        }

        /// <summary>The player's input. Without a source it ends, and the player
        /// with it.</summary>
        public int Read(float[] buffer, int offset, int count)
        {
            lock (_reading)
            {
                if (_source == null) return 0;
                _source.Take(buffer.AsSpan(offset, count));
                return count;
            }
        }

        /// <summary>Once a second: a player whose device failed, or whose
        /// display was turned off and on, is made anew.</summary>
        private void Look()
        {
            lock (_opening)
            {
                if (_closed) return;
                IScreenSound source;
                ScreenDisplay display;
                lock (_reading) { source = _source; display = _display; }
                if (display != _playsFor || source == null)
                {
                    Close();
                    _tries = 0;
                    _playsFor = display;
                }
                if (source == null || _player?.PlaybackState == PlaybackState.Playing) return;
                Close();
                Open(display);
            }
        }

        private void Close()
        {
            _player?.Dispose();
            _player = null;
            Device = null;
        }

        private void Open(ScreenDisplay display)
        {
            string why = null;
            foreach (var device in Devices(display, ++_tries >= OwnTries))
            {
                var player = new WasapiOut(device, AudioClientShareMode.Shared, true, AlsaOutput.LatencyMs);
                try
                {
                    player.Init(new SampleToWaveProvider(this));
                    player.Play();
                }
                catch (IOException e)
                {
                    player.Dispose();
                    why ??= e.Message;
                    continue;
                }
                _player = player;
                _tries = 0;
                Device = device.FriendlyName;
                Say("screen: the sound plays on " + device.FriendlyName);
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

        /// <summary>The devices to try, the display's own first.</summary>
        private static IEnumerable<MMDevice> Devices(ScreenDisplay display, bool any)
        {
            var own = Own(display);
            if (own != null) yield return own;
            if (own != null && !any) yield break;
            MMDevice other = null;
            try
            {
                using var en = new MMDeviceEnumerator();
                other = en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Console);
            }
            catch (COMException) { } // no device plays
            if (other != null && other.ID != own?.ID) yield return other;
        }

        private static MMDevice Own(ScreenDisplay display)
        {
            if (display == null) return null;
            using var en = new MMDeviceEnumerator();
            var all = en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active);
            foreach (string card in CardsOf(display.Socket))
                foreach (var d in all)
                    if (d.CardId == card) return d;
            return null;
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
