// Sound, at the box's edge. PadForge decodes its sounds through Windows'
// Media Foundation and plays them through WASAPI, with NAudio's classes for
// both (NAudio.Wasapi at v2.2.1: MediaFoundationReader.cs,
// StreamMediaFoundationReader.cs and WasapiOut.cs), and neither runs off
// Windows: on the box the reader fails to load mfplat.dll.
// These classes take NAudio's names,
// so PadForge's own lines compile against them in place of NAudio's (the
// compiler names each in a CS0436 warning), and the box's libraries do the
// work: libsndfile and libboxsound decode and ALSA's library plays. Only the
// members PadForge calls are declared, with the rest of IWavePlayer.
//
// How they compare with Windows:
// - WAV, FLAC, Ogg and MP3 decode through libsndfile's own readers, and AAC,
//   M4A and WMA through the box's libboxsound (BoundaryAudioFiles.cs). The
//   reader throws for a file neither can read, as Media Foundation does, and
//   PadForge's catch leaves the sound unplayed (SoundMacroService.cs
//   566-569).
// - The reader gives 32-bit floats at the file's own rate and channel count.
//   Media Foundation gives PCM (MediaFoundationReader.cs 151), which PadForge
//   turns into floats with ToSampleProvider (SoundMacroService.cs 529 at 87cb34a07).
// - WasapiOut plays to the default endpoint or to a given one, as NAudio's
//   does (WasapiOut.cs 52-53 and 88-97). BoundaryAudioEndpoints.cs lists the
//   box's endpoints and picks the default.
// - Windows' shared mode mixes every player of an endpoint. ALSA mixes players
//   only in a plugin that takes a hardware device alone (src/pcm/pcm_dmix.c
//   1004-1006 at v1.2.14), and the Pi's HDMI card is set up without it
//   (src/conf/cards/vc4-hdmi.conf 53-81). Each slot's sound macros have a
//   player of their own (SoundMacroService.cs 454-486), so on such a card the
//   second slot's sounds were refused as busy. The box's players of one
//   endpoint share one ALSA stream (AlsaOutput below), which mixes them.
// - The stream follows NAudio's play thread (WasapiOut.cs 98-188) for each
//   player: it reads the player's input for the free room each time a period
//   is free, and an input that gives nothing has its last samples played
//   before PlaybackStopped. The event is raised through the
//   SynchronizationContext the player was made on, or on a pool thread,
//   where NAudio raises it on the play thread, so a handler that waits holds
//   up no other player's sound.
// - It waits for room, writes and recovers from an underrun as SDL's ALSA
//   driver does (SDL_alsa_audio.c 374-456 at a37bf24d5), and opens the device
//   without blocking, as SDL does (1223-1226), so a device another program
//   holds fails Init.
// - A player whose device fails stops and says so in both ways. NAudio leaves
//   its state Playing (WasapiOut.cs 176-179), so PadForge goes by
//   PlaybackStopped too, for the Bass Shakers and the sound macros
//   (OutputPlayer.cs).
// - Volume is the Windows endpoint's master level in NAudio (WasapiOut.cs
//   492-504). No PadForge line reads or sets it, and it throws here.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.Wave.SampleProviders;

namespace NAudio.Wave
{
    /// <summary>An input of the box's own, which gives as many channels as the
    /// stream has. They are in Windows' order: front left, front right, center,
    /// low, back left, back right, side left and side right, of which six
    /// channels have one pair behind (ksmedia.h, KSAUDIO_SPEAKER_5POINT1 and
    /// KSAUDIO_SPEAKER_7POINT1_SURROUND).</summary>
    internal interface IWideInput
    {
        /// <summary>How many channels it has use for: 2, 6 or 8. The stream's
        /// thread looks before each block.</summary>
        int Wants { get; }

        /// <summary>Fills whole frames of 2, 6 or 8 channels and says how many
        /// samples that were. None ends the player.</summary>
        int Read(Span<float> samples, int channels);
    }

    /// <summary>NAudio's WASAPI player, over ALSA. The constructors are the
    /// two PadForge calls: Windows' default endpoint
    /// (SoundMacroService.cs 518) and an endpoint of NAudio's list
    /// (RumbleAudioService.cs 547, AudioPassthroughService.cs 3957). The
    /// latency they give is not used: a shared stream has one buffer
    /// (AlsaOutput.LatencyMs).</summary>
    public class WasapiOut : IWavePlayer
    {
        private readonly bool _default;
        private readonly SynchronizationContext _syncContext;
        private readonly object _reading = new();
        private MMDevice _device;
        private AlsaOutput _output;
        private ISampleProvider _input;
        private IWideInput _wide;
        private volatile PlaybackState _state;
        private float[] _samples = Array.Empty<float>();
        private long _ends;

        public event EventHandler<StoppedEventArgs> PlaybackStopped;

        public WasapiOut(AudioClientShareMode shareMode, int latency)
            : this(DefaultEndpoint(), shareMode, true, latency)
        {
            _default = true;
        }

        public WasapiOut(MMDevice device, AudioClientShareMode shareMode, bool useEventSync, int latency)
        {
            _device = device;
            _syncContext = SynchronizationContext.Current;
        }

        public WaveFormat OutputWaveFormat { get; private set; }

        public PlaybackState PlaybackState => _state;

        public float Volume
        {
            get => throw new NotSupportedException("The box has no endpoint volume.");
            set => throw new NotSupportedException("The box has no endpoint volume.");
        }

        /// <summary>NAudio's own (WasapiOut.cs 88-97), which throws when there
        /// is no endpoint.</summary>
        private static MMDevice DefaultEndpoint()
        {
            using var en = new MMDeviceEnumerator();
            return en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Console);
        }

        /// <summary>Joins the endpoint's stream, where NAudio's Init sets up an
        /// audio client (WasapiOut.cs 368-479). The input is read as floats at
        /// the stream's rate. A default endpoint that no longer opens, as when
        /// its display was unplugged, gives way to the default as it is
        /// now.</summary>
        public void Init(IWaveProvider waveProvider)
        {
            Ready();
            ISampleProvider input = waveProvider.ToSampleProvider();
            if (input.WaveFormat.SampleRate != AlsaOutput.Rate)
                input = new WdlResamplingSampleProvider(input, AlsaOutput.Rate);
            AlsaOutput output;
            try
            {
                output = AlsaOutput.Join(_device);
            }
            catch (IOException) when (_default)
            {
                MMDevice now = DefaultEndpoint();
                if (now.ID == _device.ID) throw;
                _device = now;
                output = AlsaOutput.Join(now);
            }
            _input = input;
            OutputWaveFormat = waveProvider.WaveFormat;
            _output = output;
        }

        /// <summary>The same for an input that gives as many channels as the
        /// stream has. The stream gets as many as its widest player has use for
        /// and the card takes.</summary>
        internal void Init(IWideInput input)
        {
            Ready();
            (_output, _wide) = (AlsaOutput.Join(_device, input.Wants), input);
        }

        private void Ready()
        {
            if (_output != null) throw new InvalidOperationException("The player has its input already.");
            if (_device.DataFlow != DataFlow.Render) throw new IOException(_device.FriendlyName + " is not a playback endpoint.");
        }

        /// <summary>How many channels this player has use for. An input of
        /// PadForge's is mixed into what there is.</summary>
        internal int Wants => _state == PlaybackState.Stopped ? 0 : _wide?.Wants ?? 0;

        /// <summary>How many channels the stream has now, and how many it can
        /// get.</summary>
        internal (int Now, int Most) Channels => _output is { } output ? (output.Channels, output.Most) : (0, 0);

        public void Play()
        {
            if (_state == PlaybackState.Playing) return;
            bool start = _state == PlaybackState.Stopped;
            lock (_reading)
            {
                if (start) _ends = 0;
                _state = PlaybackState.Playing;
            }
            if (start) _output.Add(this);
        }

        /// <summary>Once this returns the input is read no more, as when
        /// NAudio's Stop has joined its thread.</summary>
        public void Stop()
        {
            if (_state == PlaybackState.Stopped) return;
            lock (_reading) _state = PlaybackState.Stopped;
            if (_output?.Remove(this) == true) Stopped(null);
        }

        public void Pause()
        {
            lock (_reading)
                if (_state == PlaybackState.Playing) _state = PlaybackState.Paused;
        }

        public void Dispose()
        {
            if (_output == null) return;
            Stop();
            // A handler of PlaybackStopped on another thread may dispose as
            // well, and the stream is given back once.
            Interlocked.Exchange(ref _output, null)?.Leave();
            (_input, _wide) = (null, null);
        }

        /// <summary>Adds the input's next frames to the stream's mix. A mono
        /// input goes to both of the first two channels, and any other to the
        /// channels of the same number, so a stereo sound stays off a
        /// DualSense's two haptic channels.</summary>
        /// <param name="places">Where each of those channels is in a frame of the
        /// card's, or -1 for nowhere.</param>
        internal void MixInto(float[] mix, int frames, int channels, int[] places)
        {
            lock (_reading)
            {
                if (_state != PlaybackState.Playing || _ends != 0) return;
                int own = _wide == null ? _input.WaveFormat.Channels : channels is 6 or 8 ? channels : 2, wanted = frames * own, got = 0;
                if (_samples.Length < wanted) _samples = new float[wanted];
                while (got < wanted)
                {
                    int read = _wide != null ? _wide.Read(_samples.AsSpan(got, wanted - got), own) : _input.Read(_samples, got, wanted - got);
                    if (read <= 0) break;
                    got += read;
                }
                if (got == 0)
                {
                    // The last samples are in the buffer, so they play before
                    // the stop (WasapiOut.cs 163-170).
                    _ends = Environment.TickCount64 + _output.BufferMs;
                    return;
                }
                int into = own == 1 ? Math.Min(2, channels) : Math.Min(own, channels);
                for (int c = 0; c < into; c++)
                    for (int frame = 0, at = places[c], from = own == 1 ? 0 : c; at >= 0 && frame < got / own; frame++, at += channels, from += own)
                        mix[at] += _samples[from];
            }
        }

        /// <summary>True once the input has ended and its last samples have
        /// played.</summary>
        internal bool Played(long now)
        {
            lock (_reading) return _state == PlaybackState.Playing && _ends != 0 && now >= _ends;
        }

        /// <summary>Raises PlaybackStopped. The caller took the player off the
        /// stream, which one caller alone can, so it is raised once.</summary>
        internal void Stopped(Exception e)
        {
            lock (_reading) _state = PlaybackState.Stopped;
            var handler = PlaybackStopped;
            if (handler == null) return;
            if (_syncContext == null) ThreadPool.QueueUserWorkItem(_ => handler(this, new StoppedEventArgs(e)));
            else _syncContext.Post(_ => handler(this, new StoppedEventArgs(e)), null);
        }
    }

    /// <summary>One playback endpoint's ALSA stream and the players on it. The
    /// first player's Init opens it and the last one's Dispose closes it. A
    /// thread runs while any player is on it. The stream has the fewest channels
    /// the card takes, two at least, so that a receiver behind an HDMI socket
    /// gets stereo as stereo and can spread it. A player with use for six or eight
    /// has the thread open it anew.</summary>
    internal sealed class AlsaOutput
    {
        /// <summary>The rate PadForge mixes at (SoundMacroService.cs 36) and
        /// the mix format's.</summary>
        internal const int Rate = 48000;

        /// <summary>The buffer PadForge's endpoint players ask for
        /// (RumbleAudioService.cs 547, AudioPassthroughService.cs 3957), the
        /// shortest any player asks for.</summary>
        internal const int LatencyMs = 30;

        private static readonly object s_gate = new();
        private static readonly Dictionary<string, AlsaOutput> s_open = new(StringComparer.Ordinal);

        private readonly object _gate = new();
        private readonly MMDevice _device;
        private readonly string _id, _name;

        // The thread changes these when it opens the device anew.
        private volatile int _channels, _most;
        private int _fewest, _bufferFrames, _periodFrames;
        private int[] _places;
        private float[] _mix;
        private int[] _out;

        /// <summary>The player with use for the most channels when the device was
        /// opened last, and how many those were. Each is asked for once.</summary>
        private (WasapiOut By, int Channels) _wish;

        private volatile WasapiOut[] _playing = Array.Empty<WasapiOut>();
        private IntPtr _pcm;
        private Thread _thread;
        private int _users;

        /// <summary>The endpoint's stream, opened when no player has it or when
        /// the one they had has failed. Leave gives it back.</summary>
        internal static AlsaOutput Join(MMDevice device, int wanted = 0)
        {
            string name = AlsaEndpoints.OpenName(device);
            try
            {
                lock (s_gate)
                {
                    if (!s_open.TryGetValue(device.ID, out var output) || output.Closed)
                        s_open[device.ID] = output = new AlsaOutput(device, name, wanted);
                    output._users++;
                    return output;
                }
            }
            catch (IOException)
            {
                AlsaEndpoints.Failed(device.ID);
                throw;
            }
        }

        /// <summary>How long a full buffer plays. The device may have given
        /// one longer than asked for.</summary>
        internal int BufferMs => (_bufferFrames * 1000 + Rate - 1) / Rate;

        /// <summary>The channels of an endpoint's open stream, and the most it can
        /// get: 2, 6 or 8. Null when it has none.</summary>
        internal static (int Now, int Most)? OpenChannels(string id)
        {
            lock (s_gate)
                return s_open.TryGetValue(id, out var output) && !output.Closed ? (output.Channels, output.Most) : null;
        }

        internal int Channels => _channels;

        /// <summary>The most channels a player can have here: 2, 6 or 8. Less than
        /// the card promised once that did not work.</summary>
        internal int Most => _most;

        private AlsaOutput(MMDevice device, string name, int wanted)
        {
            (_device, _id, _name) = (device, device.ID, name);
            Open(wanted);
        }

        /// <summary>Opens the device for as many of the channels wanted as it
        /// takes.</summary>
        private void Open(int wanted)
        {
            var range = AlsaEndpoints.RangeOf(_device);
            _fewest = range.Fewest;
            int most = AlsaEndpoints.MostOf(range);
            foreach (int channels in new[] { 8, 6 })
            {
                if (channels > wanted || channels > most || channels <= _fewest) continue;
                if (Set(channels) == null)
                {
                    _most = most;
                    return;
                }
                most = channels == 8 ? 6 : 2;
            }
            if (Set(_fewest) is { } why) throw new IOException(why);
            _most = most;
        }

        /// <summary>Opens the device for 32-bit integers, which ALSA's plug layer
        /// converts to the card's format, since a loopback capture reads the
        /// loopback card as integers (BoundaryAudioEndpoints.cs).</summary>
        /// <returns>Null, or why it did not open.</returns>
        private string Set(int channels)
        {
            int err = Alsa.OpenBusy(out IntPtr pcm, _name, Alsa.StreamPlayback);
            if (err < 0) return "ALSA could not open " + _name + ": " + Alsa.Error(err);
            err = Alsa.snd_pcm_set_params(pcm, Alsa.FormatS32, Alsa.AccessRwInterleaved, (uint)channels, Rate, 1, LatencyMs * 1000);
            nuint bufferFrames = 0, periodFrames = 0;
            if (err >= 0) err = Alsa.snd_pcm_get_params(pcm, out bufferFrames, out periodFrames);
            int[] places = null;
            if (err >= 0 && (bufferFrames == 0 || (places = Places(channels is 6 or 8 ? Alsa.Map(pcm) : null, channels)) == null)) err = -Alsa.EInval;
            if (err < 0)
            {
                Alsa.snd_pcm_close(pcm);
                return "ALSA could not set up " + _name + ": " + Alsa.Error(err);
            }
            _bufferFrames = (int)bufferFrames;
            _periodFrames = Math.Max(1, (int)periodFrames);
            _places = places;
            _mix = new float[_bufferFrames * channels];
            _out = new int[_bufferFrames * channels];
            _channels = channels;
            lock (_gate) _pcm = pcm;
            return null;
        }

        /// <summary>Where each channel in Windows' order is in a frame of the
        /// card's, with -1 for a low one it does not have, or null when it has no
        /// place for another one. HDMI calls the pair at the sides its rear pair,
        /// and the one behind the rear pair of the center, as the kernel's driver
        /// for other HDMI cards has them (sound/hda/core/hdmi_chmap.c 90 at
        /// c9052a63: surround71 = FL, FR, RLC, RRC, FC, LFE, RL, RR).</summary>
        /// <param name="map">Where the card's channels play (asound.h, the
        /// SNDRV_CHMAP_ numbers). One that does not say has ALSA's usual order,
        /// in which the back pair comes before center and low.</param>
        internal static int[] Places(uint[] map, int channels)
        {
            const uint FrontLeft = 3, RearLeft = 5, Center = 7, Low = 8, SideLeft = 9, RearLeftOfCenter = 14;
            var places = new int[channels];
            for (int c = 0; c < channels; c++) places[c] = c;
            if (channels is not (6 or 8)) return places;
            if (map == null || Array.TrueForAll(map, at => at == 0))
            {
                (places[2], places[3], places[4], places[5]) = (4, 5, 2, 3);
                return places;
            }
            int At(uint position) => Array.IndexOf(map, position, 0, Math.Min(map.Length, channels));
            bool Pair(int c, uint left) => (places[c] = At(left)) >= 0 & (places[c + 1] = At(left + 1)) >= 0;
            (places[2], places[3]) = (At(Center), At(Low));
            return Pair(0, FrontLeft) && places[2] >= 0
                && (channels == 6 ? Pair(4, RearLeft) || Pair(4, SideLeft) : Pair(4, RearLeft) && Pair(6, SideLeft) || Pair(6, RearLeft) && Pair(4, RearLeftOfCenter))
                ? places : null;
        }

        /// <summary>Opens the device anew when another player has use for more
        /// channels, or none has any more. What is in its buffer is lost, 30 ms at
        /// most, and a receiver takes a moment for another kind of sound.</summary>
        private void Widen(WasapiOut[] playing)
        {
            (WasapiOut By, int Channels) wish = default;
            foreach (var player in playing)
                if (player.Wants is var wants && wants > 2 && wants > wish.Channels) wish = (player, wants);
            if (wish == _wish) return;
            _wish = wish;
            if (Math.Max(Math.Min(wish.Channels, _most), _fewest) == _channels) return;
            Alsa.snd_pcm_drop(_pcm);
            Alsa.snd_pcm_close(_pcm);
            try { Open(wish.Channels); }
            catch (IOException)
            {
                lock (_gate) _pcm = IntPtr.Zero;
                throw;
            }
        }

        /// <summary>True once the device has failed and its thread has closed
        /// it.</summary>
        private bool Closed
        {
            get { lock (_gate) return _pcm == IntPtr.Zero; }
        }

        /// <summary>Gives the stream back. The last player's leaving ends the
        /// thread and closes the device before another Join can ask for
        /// it.</summary>
        internal void Leave()
        {
            lock (s_gate)
            {
                if (--_users > 0) return;
                if (s_open.TryGetValue(_id, out var output) && output == this) s_open.Remove(_id);
                Thread thread;
                lock (_gate)
                {
                    // A Stop and a Dispose at once can leave their player here,
                    // and the thread runs while any is.
                    _playing = Array.Empty<WasapiOut>();
                    thread = _thread;
                }
                thread?.Join();
                if (_pcm == IntPtr.Zero) return;
                Alsa.snd_pcm_close(_pcm);
                _pcm = IntPtr.Zero;
            }
        }

        internal void Add(WasapiOut player)
        {
            lock (_gate)
            {
                if (_pcm != IntPtr.Zero)
                {
                    var playing = new WasapiOut[_playing.Length + 1];
                    _playing.CopyTo(playing, 0);
                    playing[^1] = player;
                    _playing = playing;
                    if (_thread != null) return;
                    _thread = new Thread(Run) { IsBackground = true, Name = "box sound" };
                    _thread.Start();
                    return;
                }
            }
            player.Stopped(new IOException("ALSA closed " + _name + "."));
        }

        /// <summary>Takes a player off the stream. False when it was off
        /// already.</summary>
        internal bool Remove(WasapiOut player)
        {
            lock (_gate)
            {
                int at = Array.IndexOf(_playing, player);
                if (at < 0) return false;
                var playing = new WasapiOut[_playing.Length - 1];
                Array.Copy(_playing, playing, at);
                Array.Copy(_playing, at + 1, playing, at, playing.Length - at);
                _playing = playing;
                return true;
            }
        }

        private void Run()
        {
            try
            {
                Check(Alsa.snd_pcm_prepare(_pcm));
                while (true)
                {
                    WasapiOut[] playing;
                    lock (_gate)
                    {
                        playing = _playing;
                        if (playing.Length == 0)
                        {
                            Alsa.snd_pcm_drop(_pcm);
                            _thread = null;
                            return;
                        }
                    }
                    long now = Environment.TickCount64;
                    foreach (var player in playing)
                        if (player.Played(now) && Remove(player)) player.Stopped(null);
                    Widen(playing);
                    long room = (long)Alsa.snd_pcm_avail(_pcm);
                    if (room < 0)
                    {
                        Check(Alsa.Recover(_pcm, (int)room));
                        continue;
                    }
                    if (room < _periodFrames)
                    {
                        // An underrun found inside a write empties the buffer,
                        // and what is left of that write may fill all but a
                        // part of a period. That starts no device (alsa-lib
                        // src/pcm/pcm.c 8962-8963), so it is started here.
                        if (Alsa.snd_pcm_state(_pcm) == Alsa.StatePrepared)
                        {
                            int err = Alsa.snd_pcm_start(_pcm);
                            if (err < 0) Check(Alsa.Recover(_pcm, err));
                        }
                        Thread.Sleep(Math.Clamp(_periodFrames * 1000 / Rate, 1, 5));
                        continue;
                    }
                    Fill(playing, (int)Math.Min(room, _bufferFrames));
                }
            }
            catch (Exception e)
            {
                WasapiOut[] lost;
                lock (_gate)
                {
                    lost = _playing;
                    _playing = Array.Empty<WasapiOut>();
                    if (_pcm != IntPtr.Zero) Alsa.snd_pcm_close(_pcm);
                    _pcm = IntPtr.Zero;
                    _thread = null;
                }
                AlsaEndpoints.Failed(_id);
                foreach (var player in lost) player.Stopped(e);
            }
        }

        /// <summary>Mixes the players' next frames and writes them, silence
        /// where none has any. The first fill is a whole buffer, which starts
        /// the device (alsa-lib src/pcm/pcm.c 8962-8963). An input that throws
        /// stops its own player, as it ends NAudio's play thread
        /// (WasapiOut.cs 176-179).</summary>
        private void Fill(WasapiOut[] playing, int frames)
        {
            int samples = frames * _channels;
            Array.Clear(_mix, 0, samples);
            foreach (var player in playing)
            {
                try { player.MixInto(_mix, frames, _channels, _places); }
                catch (Exception e) { if (Remove(player)) player.Stopped(e); }
            }
            for (int i = 0; i < samples; i++)
                _out[i] = (int)(Math.Clamp(_mix[i], -1f, 1f) * (double)int.MaxValue);
            int at = 0;
            while (at < frames && _playing.Length > 0)
            {
                long rc = (long)Alsa.snd_pcm_writei(_pcm, ref _out[at * _channels], (nuint)(frames - at));
                if (rc == -Alsa.EAgain)
                {
                    Thread.Sleep(1);
                    continue;
                }
                if (rc < 0)
                {
                    Check(Alsa.Recover(_pcm, (int)rc));
                    continue;
                }
                at += (int)rc;
            }
        }

        private void Check(int err)
        {
            if (err < 0) throw new IOException("ALSA failed on " + _name + ": " + Alsa.Error(err));
        }
    }

    /// <summary>NAudio's Media Foundation file reader, over libsndfile, and
    /// over libboxsound for AAC, M4A and WMA (BoundaryAudioFiles.cs). PadForge
    /// calls it with a file's path (SoundMacroService.cs 531).</summary>
    public class MediaFoundationReader : WaveStream
    {
        /// <summary>The highest rate a sound may state, the most a FLAC header
        /// can hold (20 bits, FFmpeg n7.1.6, libavcodec/flac.c 205). A WAV's
        /// can hold 32 bits, and NAudio's resampler sizes its buffers by the
        /// rate.</summary>
        private const int MaxRate = (1 << 20) - 1;

        private readonly FileStream _opened;
        private IntPtr _file;
        private BoxSoundFile _boxSound;
        private WaveFormat _format;
        private long _length, _position;
        private float[] _samples;

        private protected MediaFoundationReader() { }

        public MediaFoundationReader(string file)
        {
            // A profile names the path. Opening a device or a pipe, which
            // state the size 0, can wait without end (MenuIconResolver.cs).
            var target = File.ResolveLinkTarget(file, returnFinalTarget: true) ?? new FileInfo(file);
            if (target is not FileInfo { Length: > 0 }) throw new InvalidDataException("The sound is empty.");
            _opened = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            try
            {
                string refused = null;
                if (!BoxSoundFile.Knows(_opened, out _))
                {
                    var info = new SndFile.Info();
                    if (Opened(SndFile.sf_open(file, SndFile.ModeRead, ref info), info))
                    {
                        _opened.Dispose();
                        return;
                    }
                    refused = SndFile.Error();
                }
                Opened(new BoxSoundFile(_opened, refused));
            }
            catch
            {
                _opened.Dispose();
                throw;
            }
        }

        /// <summary>Takes the sound libsndfile opened. False when it opened
        /// none. libboxsound is asked then, which finds an AAC sound that
        /// starts inside a frame, as Media Foundation does.</summary>
        private protected bool Opened(IntPtr file, SndFile.Info info)
        {
            if (file == IntPtr.Zero) return false;
            if (info.SampleRate > MaxRate)
            {
                SndFile.sf_close(file);
                throw new IOException("The sound states a rate of " + info.SampleRate + " Hz.");
            }
            _file = file;
            _format = WaveFormat.CreateIeeeFloatWaveFormat(info.SampleRate, info.Channels);
            _length = info.Frames * _format.BlockAlign;
            return true;
        }

        private protected void Opened(BoxSoundFile sound)
        {
            if (sound.SampleRate > MaxRate)
            {
                sound.Dispose();
                throw new IOException("The sound states a rate of " + sound.SampleRate + " Hz.");
            }
            _boxSound = sound;
            _format = WaveFormat.CreateIeeeFloatWaveFormat(sound.SampleRate, sound.Channels);
            _length = sound.Frames * _format.BlockAlign;
        }

        public override WaveFormat WaveFormat => _format;

        public override long Length => _length;

        public override long Position
        {
            get => _position;
            set
            {
                if (_boxSound != null) throw new NotSupportedException("libboxsound does not seek, and no PadForge line asks a reader to.");
                long frame = SndFile.sf_seek(_file, value / _format.BlockAlign, 0);
                if (frame < 0) throw new IOException("libsndfile could not seek in the sound: " + SndFile.Error());
                _position = frame * _format.BlockAlign;
            }
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            int frames = count / _format.BlockAlign;
            if (frames <= 0 || (_file == IntPtr.Zero && _boxSound == null)) return 0;
            int needed = frames * _format.Channels;
            if (_samples == null || _samples.Length < needed) _samples = new float[needed];
            long got = _boxSound != null ? _boxSound.Read(_samples, frames) : SndFile.sf_readf_float(_file, _samples, frames);
            if (got <= 0) return 0;
            int bytes = (int)got * _format.BlockAlign;
            Buffer.BlockCopy(_samples, 0, buffer, offset, bytes);
            _position += bytes;
            return bytes;
        }

        protected override void Dispose(bool disposing)
        {
            if (_file != IntPtr.Zero)
            {
                SndFile.sf_close(_file);
                _file = IntPtr.Zero;
            }
            _boxSound?.Dispose();
            _boxSound = null;
            _opened?.Dispose();
            base.Dispose(disposing);
        }
    }

    /// <summary>NAudio's reader of a stream, over libsndfile's virtual
    /// input or libboxsound. PadForge calls it with a sound package's bytes
    /// (SoundMacroService.cs 527 at 87cb34a07). libsndfile copies the table of calls and
    /// calls them until the file closes (sndfile.c 507-509, file_io.c), so
    /// the reader keeps them. None may throw into native code.</summary>
    public class StreamMediaFoundationReader : MediaFoundationReader
    {
        private readonly Stream _stream;
        private readonly SndFile.Length _lengthCall;
        private readonly SndFile.Seek _seekCall;
        private readonly SndFile.Read _readCall;
        private readonly SndFile.Tell _tellCall;
        private byte[] _chunk;

        public StreamMediaFoundationReader(Stream stream)
        {
            _stream = stream;
            if (BoxSoundFile.Knows(stream, out _))
            {
                Opened(new BoxSoundFile(stream, null));
                return;
            }
            stream.Position = 0;
            _lengthCall = _ => { try { return _stream.Length; } catch { return -1; } };
            _seekCall = (offset, whence, _) =>
            {
                // SEEK_SET, SEEK_CUR and SEEK_END are 0, 1 and 2, as
                // SeekOrigin's Begin, Current and End are.
                try { return _stream.Seek(offset, (SeekOrigin)whence); } catch { return -1; }
            };
            _readCall = ReadInto;
            _tellCall = _ => { try { return _stream.Position; } catch { return -1; } };
            var io = new SndFile.VirtualIo
            {
                GetFileLength = Marshal.GetFunctionPointerForDelegate(_lengthCall),
                Seek = Marshal.GetFunctionPointerForDelegate(_seekCall),
                Read = Marshal.GetFunctionPointerForDelegate(_readCall),
                Tell = Marshal.GetFunctionPointerForDelegate(_tellCall),
            };
            var info = new SndFile.Info();
            if (!Opened(SndFile.sf_open_virtual(ref io, SndFile.ModeRead, ref info, IntPtr.Zero), info))
                Opened(new BoxSoundFile(stream, SndFile.Error()));
        }

        private long ReadInto(IntPtr into, long count, IntPtr user)
        {
            try
            {
                long done = 0;
                while (done < count)
                {
                    int want = (int)Math.Min(count - done, 1 << 16);
                    if (_chunk == null || _chunk.Length < want) _chunk = new byte[want];
                    int got = _stream.Read(_chunk, 0, want);
                    if (got <= 0) break;
                    Marshal.Copy(_chunk, 0, into + (nint)done, got);
                    done += got;
                }
                return done;
            }
            catch
            {
                return 0;
            }
        }
    }

    /// <summary>ALSA's PCM and card calls (alsa-lib include/pcm.h and
    /// include/control.h at v1.2.14).</summary>
    internal static class Alsa
    {
        private const string Lib = "libasound.so.2";
        internal const int StreamPlayback = 0;     // pcm.h 107
        internal const int StreamCapture = 1;      // pcm.h 109
        internal const int NonBlock = 1;           // SND_PCM_NONBLOCK, pcm.h 405
        internal const int AccessRwInterleaved = 3; // pcm.h 114-122
        internal const int StatePrepared = 2, StateXrun = 4; // pcm.h 309 and 313
        internal const int EAgain = 11, EBusy = 16, EInval = 22; // asm-generic/errno-base.h 15, 20 and 26
        internal const int FormatS32 = 10;         // SND_PCM_FORMAT_S32_LE, pcm.h 153

        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
        private delegate void ErrorHandler(IntPtr file, int line, IntPtr function, int err, IntPtr format);

        private static readonly ErrorHandler s_quiet = (file, line, function, err, format) => { };

        /// <summary>ALSA's library prints each failed open on the standard
        /// error stream, the box's journal, and a box with no display looks for
        /// its default device again and again. PortAudio hands it an empty
        /// handler for the same reason (pa_linux_alsa.c 254-345 at 628552c).
        /// The box's own errors carry the library's words.</summary>
        static Alsa()
        {
            try { snd_lib_error_set_handler(Marshal.GetFunctionPointerForDelegate(s_quiet)); }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }
        }

        /// <summary>The ALSA format of a wave format (pcm.h 135-165 and 193).</summary>
        internal static int FormatOf(WaveFormat f)
        {
            if (f.Encoding == WaveFormatEncoding.IeeeFloat && f.BitsPerSample == 32) return 14; // FLOAT_LE
            if (f.Encoding == WaveFormatEncoding.IeeeFloat && f.BitsPerSample == 64) return 16; // FLOAT64_LE
            if (f.Encoding == WaveFormatEncoding.Pcm)
            {
                switch (f.BitsPerSample)
                {
                    case 8: return 1;   // U8
                    case 16: return 2;  // S16_LE
                    case 24: return 32; // S24_3LE
                    case 32: return 10; // S32_LE
                }
            }
            throw new ArgumentException("ALSA takes no " + f.Encoding + " at " + f.BitsPerSample + " bits.");
        }

        internal static string Error(int err) => Marshal.PtrToStringUTF8(snd_strerror(err)) ?? ("error " + err);

        internal static string Text(IntPtr s) => Marshal.PtrToStringUTF8(s) ?? "";

        /// <summary>A field of a device name hint, which the caller frees
        /// (control/namehint.c 700-711).</summary>
        internal static string Hint(IntPtr hint, string id)
        {
            IntPtr s = snd_device_name_get_hint(hint, id);
            if (s == IntPtr.Zero) return null;
            try { return Marshal.PtrToStringUTF8(s); }
            finally { free(s); }
        }

        /// <summary>SDL's RecoverALSADevice (SDL_alsa_audio.c 374-385): an
        /// underrun's or overrun's recovery leaves the device prepared, and it
        /// starts again at once.</summary>
        internal static int Recover(IntPtr pcm, int err)
        {
            int before = snd_pcm_state(pcm);
            int status = snd_pcm_recover(pcm, err, 1);
            if (status == 0 && before == StateXrun && snd_pcm_state(pcm) == StatePrepared)
                snd_pcm_start(pcm);
            return status;
        }

        /// <summary>Opens a device, and tries a busy one again for up to 100 ms.
        /// The box's own look at a device opens it for a moment
        /// (AlsaEndpoints.Probe and ChannelsOf).</summary>
        internal static int OpenBusy(out IntPtr pcm, string name, int stream)
        {
            const int BusyMs = 100;
            long until = Environment.TickCount64 + BusyMs;
            int err;
            while ((err = snd_pcm_open(out pcm, name, stream, NonBlock)) == -EBusy && Environment.TickCount64 < until)
                Thread.Sleep(10);
            return err;
        }

        /// <summary>Where the channels of an open stream play, as SNDRV_CHMAP_
        /// numbers without their flags, or null when its driver does not
        /// say.</summary>
        internal static uint[] Map(IntPtr pcm)
        {
            IntPtr map = snd_pcm_get_chmap(pcm); // snd_pcm_chmap_t, pcm.h 604-607
            if (map == IntPtr.Zero) return null;
            try
            {
                var at = new uint[Math.Clamp(Marshal.ReadInt32(map), 0, 64)];
                for (int i = 0; i < at.Length; i++) at[i] = (uint)Marshal.ReadInt32(map, (i + 1) * sizeof(uint)) & 0xffff;
                return at;
            }
            finally { free(map); }
        }

        [DllImport(Lib)] internal static extern int snd_pcm_open(out IntPtr pcm, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, int stream, int mode);
        [DllImport(Lib)] internal static extern int snd_pcm_set_params(IntPtr pcm, int format, int access, uint channels, uint rate, int softResample, uint latencyUs);
        [DllImport(Lib)] internal static extern int snd_pcm_get_params(IntPtr pcm, out nuint bufferSize, out nuint periodSize);
        [DllImport(Lib)] internal static extern int snd_pcm_prepare(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_start(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_drop(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_close(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_state(IntPtr pcm);
        [DllImport(Lib)] internal static extern nint snd_pcm_avail(IntPtr pcm);
        [DllImport(Lib)] internal static extern nint snd_pcm_writei(IntPtr pcm, ref int buffer, nuint frames);
        [DllImport(Lib)] internal static extern int snd_pcm_recover(IntPtr pcm, int err, int silent);
        [DllImport(Lib)] internal static extern nint snd_pcm_readi(IntPtr pcm, ref byte buffer, nuint frames);
        [DllImport(Lib)] internal static extern IntPtr snd_strerror(int err);
        [DllImport(Lib)] private static extern int snd_lib_error_set_handler(IntPtr handler); // error.h 66
        // pcm.h 735, 791-792 and 822.
        [DllImport(Lib)] internal static extern int snd_pcm_hw_params_malloc(out IntPtr parameters);
        [DllImport(Lib)] internal static extern void snd_pcm_hw_params_free(IntPtr parameters);
        [DllImport(Lib)] internal static extern int snd_pcm_hw_params_any(IntPtr pcm, IntPtr parameters);
        [DllImport(Lib)] internal static extern int snd_pcm_hw_params_set_rate(IntPtr pcm, IntPtr parameters, uint rate, int direction);
        [DllImport(Lib)] internal static extern int snd_pcm_hw_params_get_channels_min(IntPtr parameters, out uint channels);
        [DllImport(Lib)] internal static extern int snd_pcm_hw_params_get_channels_max(IntPtr parameters, out uint channels);
        [DllImport(Lib)] private static extern IntPtr snd_pcm_get_chmap(IntPtr pcm); // pcm.h 622
        // pcm.h 549 and 707-724.
        [DllImport(Lib)] internal static extern int snd_pcm_info(IntPtr pcm, IntPtr info);
        [DllImport(Lib)] internal static extern int snd_pcm_info_malloc(out IntPtr info);
        [DllImport(Lib)] internal static extern void snd_pcm_info_free(IntPtr info);
        [DllImport(Lib)] internal static extern uint snd_pcm_info_get_device(IntPtr info);
        [DllImport(Lib)] internal static extern int snd_pcm_info_get_card(IntPtr info);
        [DllImport(Lib)] internal static extern IntPtr snd_pcm_info_get_name(IntPtr info);
        [DllImport(Lib)] internal static extern void snd_pcm_info_set_device(IntPtr info, uint device);
        [DllImport(Lib)] internal static extern void snd_pcm_info_set_subdevice(IntPtr info, uint subdevice);
        [DllImport(Lib)] internal static extern void snd_pcm_info_set_stream(IntPtr info, int stream);
        // control.h 378-415, 499-506 and 812-814.
        [DllImport(Lib)] internal static extern int snd_card_next(ref int card);
        [DllImport(Lib)] internal static extern int snd_ctl_open(out IntPtr ctl, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, int mode);
        [DllImport(Lib)] internal static extern int snd_ctl_close(IntPtr ctl);
        [DllImport(Lib)] internal static extern int snd_ctl_card_info(IntPtr ctl, IntPtr info);
        [DllImport(Lib)] internal static extern int snd_ctl_card_info_malloc(out IntPtr info);
        [DllImport(Lib)] internal static extern void snd_ctl_card_info_free(IntPtr info);
        [DllImport(Lib)] internal static extern int snd_ctl_card_info_get_card(IntPtr info);
        [DllImport(Lib)] internal static extern IntPtr snd_ctl_card_info_get_id(IntPtr info);
        [DllImport(Lib)] internal static extern IntPtr snd_ctl_card_info_get_driver(IntPtr info);
        [DllImport(Lib)] internal static extern IntPtr snd_ctl_card_info_get_name(IntPtr info);
        [DllImport(Lib)] internal static extern int snd_ctl_pcm_next_device(IntPtr ctl, ref int device);
        [DllImport(Lib)] internal static extern int snd_ctl_pcm_info(IntPtr ctl, IntPtr info);
        [DllImport(Lib)] internal static extern int snd_device_name_hint(int card, [MarshalAs(UnmanagedType.LPUTF8Str)] string iface, out IntPtr hints);
        [DllImport(Lib)] internal static extern int snd_device_name_free_hint(IntPtr hints);
        [DllImport(Lib)] internal static extern IntPtr snd_device_name_get_hint(IntPtr hint, [MarshalAs(UnmanagedType.LPUTF8Str)] string id);
        [DllImport("libc")] private static extern void free(IntPtr p);
    }

    /// <summary>libsndfile's reading calls (include/sndfile.h at 1.2.2).</summary>
    internal static class SndFile
    {
        private const string Lib = "libsndfile.so.1";
        internal const int ModeRead = 0x10; // SFM_READ, sndfile.h 289

        /// <summary>SF_INFO (sndfile.h 379-386).</summary>
        [StructLayout(LayoutKind.Sequential)]
        internal struct Info
        {
            public long Frames;
            public int SampleRate, Channels, Format, Sections, Seekable;
        }

        /// <summary>SF_VIRTUAL_IO (sndfile.h 578-584). Write stays empty, which
        /// a reader may leave (sndfile.c 494).</summary>
        [StructLayout(LayoutKind.Sequential)]
        internal struct VirtualIo
        {
            public IntPtr GetFileLength, Seek, Read, Write, Tell;
        }

        // sndfile.h 572-576.
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] internal delegate long Length(IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] internal delegate long Seek(long offset, int whence, IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] internal delegate long Read(IntPtr into, long count, IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] internal delegate long Tell(IntPtr user);

        internal static string Error() => Marshal.PtrToStringUTF8(sf_strerror(IntPtr.Zero)) ?? "unknown error";

        [DllImport(Lib)] internal static extern IntPtr sf_open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int mode, ref Info info);
        [DllImport(Lib)] internal static extern IntPtr sf_open_virtual(ref VirtualIo io, int mode, ref Info info, IntPtr user);
        [DllImport(Lib)] internal static extern long sf_readf_float(IntPtr file, [Out] float[] into, long frames);
        [DllImport(Lib)] internal static extern long sf_seek(IntPtr file, long frames, int whence);
        [DllImport(Lib)] internal static extern int sf_close(IntPtr file);
        [DllImport(Lib)] internal static extern IntPtr sf_strerror(IntPtr file);
    }
}

namespace BoxModel
{
    /// <summary>The box's readers, endpoints and loopback capture, for
    /// CoreCheck --sound, which sees NAudio's classes of the same names as
    /// well and could not tell them apart (CS0433).</summary>
    internal static class BoxSound
    {
        internal static NAudio.Wave.WaveStream OpenFile(string path) => new NAudio.Wave.MediaFoundationReader(path);

        internal static NAudio.Wave.WaveStream OpenStream(Stream stream) => new NAudio.Wave.StreamMediaFoundationReader(stream);

        /// <summary>The ID of the box's own default endpoint in a direction, or
        /// null with none.</summary>
        internal static string DefaultId(bool capture)
        {
            using var en = new MMDeviceEnumerator();
            try { return en.GetDefaultAudioEndpoint(capture ? DataFlow.Capture : DataFlow.Render, Role.Console).ID; }
            catch (COMException) { return null; }
        }

        /// <summary>Every endpoint of the list: its ID, its name, whether it
        /// captures, whether a loopback capture can hear it, the channels of
        /// its mix format and the container PadForge reads for it
        /// (AudioPassthroughService.cs 4084).</summary>
        internal static System.Collections.Generic.List<(string Id, string Name, bool Capture, bool Loopback, int Channels, Guid Container)> Endpoints()
        {
            var all = new System.Collections.Generic.List<(string, string, bool, bool, int, Guid)>();
            using var en = new MMDeviceEnumerator();
            foreach (var d in en.EnumerateAudioEndPoints(DataFlow.All, DeviceState.Active))
                all.Add((d.ID, d.FriendlyName, d.DataFlow == DataFlow.Capture, d.LoopbackPcm != null,
                    d.AudioClient.MixFormat.Channels, PadForge.Common.Input.AudioPassthroughService.EndpointContainerId(d)));
            return all;
        }

        /// <summary>Starts a loopback capture of the default playback endpoint,
        /// as the Audio group's mirror starts one (HapticToneService.cs
        /// 1565-1583), keeping channel 0's samples.</summary>
        internal static IDisposable StartLoopback(System.Collections.Generic.List<float> into)
        {
            using var en = new MMDeviceEnumerator();
            var cap = new PadForge.WasapiLoopbackCapture(en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Console));
            var f = cap.WaveFormat;
            int frame = f.BlockAlign;
            cap.DataAvailable += (_, e) =>
            {
                lock (into)
                    for (int i = 0; i + frame <= e.BytesRecorded; i += frame)
                        into.Add(f.Encoding == NAudio.Wave.WaveFormatEncoding.IeeeFloat ? BitConverter.ToSingle(e.Buffer, i)
                            : f.BitsPerSample == 32 ? BitConverter.ToInt32(e.Buffer, i) / 2147483648f
                            : BitConverter.ToInt16(e.Buffer, i) / 32768f);
            };
            cap.StartRecording();
            return cap;
        }
    }
}
