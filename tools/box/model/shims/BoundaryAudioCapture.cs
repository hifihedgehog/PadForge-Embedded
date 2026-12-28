// Sound capture, at the box's edge. PadForge captures through a class of its
// own, EndpointCapture (AudioBassDetector.cs), which reads as NAudio's
// WasapiCapture and WasapiLoopbackCapture do (NAudio.Wasapi at v2.2.1): in
// Windows' shared mode, where any number of captures read one endpoint at once,
// each with a buffer and a place of its own. An ALSA capture device takes one
// reader, and the kernel refuses a second one as busy, so voice macros and a
// pad's sound mirror could not hear one card together. Here the captures of one
// device share one reader (AlsaInput below), which the first one opens and the
// last one closes.
//
// The box's EndpointCapture (AudioBassDetector.cs in lines.json) stands on the
// first class below. The two keep the names of NAudio's, in PadForge's own
// namespace. C# looks through the namespaces around a line before it looks at
// the using lines at a file's top, so a PadForge line that names NAudio's class
// takes the box's.
//
// Why the box's process shares and ALSA does not. ALSA's own plugin for this is
// dsnoop. It takes a hardware device alone (src/pcm/pcm_dsnoop.c 571-574 at
// v1.2.14), so it cannot stand on a default device that is a sound server's. It
// needs a definition and an IPC key for each card, keeps its state in System V
// semaphores and shared memory (src/pcm/pcm_direct.c 70 and 108), and can fork
// a server out of the process that opens it (446-451). The box's playback
// already shares in the process (AlsaOutput in BoundaryAudio.cs).
//
// How they compare with Windows:
// - Every capture reads the endpoint's mix format unless it is given another,
//   which it then gets at that format, rate and channel count, as NAudio asks
//   Windows to convert (WasapiCapture.cs 173-177). A loopback capture now reads
//   the mix format's floats, as NAudio's does. The card itself is always read
//   as 32-bit integers at 48000 Hz, since the kernel's loopback card gives both
//   of its ends the format of the end that starts first
//   (sound/drivers/aloop.c 478-496 and 1361-1363 at raspberrypi-linux c9052a6)
//   and ALSA's mixing plugin plays integers only.
// - A capture hears from the moment it starts. Its place in the sound is its
//   own, so one that reads late, or not at all, costs the others nothing. One
//   that falls more than a second behind loses its own oldest sound.
// - A buffer shorter than two of Windows' 10 ms periods is made that long
//   (PortAudio's pa_win_wasapi.c 1883 and 3462-3471 at 628552c), so the bass
//   detector, which asks for 1 ms, is called every 10 ms, as PadForge's own
//   note on it says (AudioBassDetector.cs 460-463 at 068605b91).
// - The card is given back when the last capture stops. NAudio keeps its audio
//   client until Dispose, stopped.
// - StartRecording after Dispose throws and opens nothing. NAudio's fails on
//   the client it no longer has.
// - Dispose from a DataAvailable handler ends the capture. NAudio's waits there
//   for its own thread for good (WasapiCapture.cs 317-324). No PadForge handler
//   does it.
// - A device that fails ends each of its captures with the failure in
//   RecordingStopped, and Lost says so. A capture that was told to stop brings
//   no failure, as PadForge's class. A device another program holds fails
//   StartRecording.
// - What the computer plays (BoxHostSound.cs) comes from HIDMaestro and from no
//   ALSA device. Its reader opens nothing and has no thread: it keeps the
//   frames on the thread that brings them.
using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.Dsp;
using NAudio.Wave;

namespace PadForge
{
    /// <summary>NAudio's WASAPI capture, over the box's shared reader of an
    /// ALSA device, with two of NAudio's constructors: an endpoint, and an
    /// endpoint with a buffer length. PadForge's EndpointCapture takes the
    /// third.</summary>
    public class WasapiCapture : IWaveIn
    {
        private readonly SynchronizationContext _syncContext;
        private readonly MMDevice _device;
        private readonly int _bufferMs;
        private readonly object _life = new();
        private volatile CaptureState _state;
        private volatile bool _disposed, _lost;
        private WaveFormat _format;
        private Thread _thread;

        public event EventHandler<WaveInEventArgs> DataAvailable;

        public event EventHandler<StoppedEventArgs> RecordingStopped;

        public WasapiCapture(MMDevice captureDevice) : this(captureDevice, false, 100) { }

        public WasapiCapture(MMDevice captureDevice, bool useEventSync, int audioBufferMillisecondsLength)
            : this(captureDevice, audioBufferMillisecondsLength, SynchronizationContext.Current) { }

        /// <summary>A capture that raises RecordingStopped through the context,
        /// or on its own thread with none.</summary>
        protected WasapiCapture(MMDevice captureDevice, int bufferMs, SynchronizationContext context)
        {
            _syncContext = context;
            _device = captureDevice ?? throw new ArgumentNullException(nameof(captureDevice));
            ShareMode = AudioClientShareMode.Shared;
            _bufferMs = bufferMs;
        }

        /// <summary>The stream ended without a call of StopRecording or Dispose,
        /// as PadForge's EndpointCapture says it.</summary>
        internal bool Lost => _lost;

        public AudioClientShareMode ShareMode { get; set; }

        public CaptureState CaptureState => _state;

        /// <summary>The endpoint's mix format, as NAudio's
        /// (WasapiCapture.cs 99-109), or the one it was given before the
        /// start.</summary>
        public virtual WaveFormat WaveFormat
        {
            get => _format ??= AlsaInput.MixFormat(_device, Loopback);
            set => _format = value;
        }

        private bool Loopback => (GetAudioClientStreamFlags() & AudioClientStreamFlags.Loopback) != 0;

        /// <summary>The flags NAudio's capture asks for. A loopback capture
        /// adds Loopback (WasapiCapture.cs 173-177, WasapiLoopbackCapture.cs
        /// 41-47).</summary>
        protected virtual AudioClientStreamFlags GetAudioClientStreamFlags()
            => AudioClientStreamFlags.AutoConvertPcm | AudioClientStreamFlags.SrcDefaultQuality;

        /// <summary>NAudio's start (WasapiCapture.cs 182-195), which leaves the
        /// state Starting when the device fails to open.</summary>
        public void StartRecording()
        {
            lock (_life)
            {
                if (_state != CaptureState.Stopped) throw new InvalidOperationException("Previous recording still in progress");
                if (_disposed) throw new ObjectDisposedException(nameof(WasapiCapture));
                _state = CaptureState.Starting;
                var reader = AlsaInput.Join(_device, Loopback, WaveFormat, _bufferMs);
                try
                {
                    _thread = new Thread(() => CaptureThread(reader)) { IsBackground = true, Name = "box capture" };
                    _thread.Start();
                }
                catch
                {
                    _thread = null;
                    reader.Leave();
                    throw;
                }
            }
        }

        public void StopRecording()
        {
            lock (_life)
                if (_state != CaptureState.Stopped) _state = CaptureState.Stopping;
        }

        /// <summary>Once this returns no DataAvailable is raised. A handler
        /// that disposes its own capture does not wait for itself.</summary>
        public void Dispose()
        {
            Thread thread;
            lock (_life)
            {
                _disposed = true;
                if (_state != CaptureState.Stopped) _state = CaptureState.Stopping;
                thread = _thread;
            }
            if (thread != Thread.CurrentThread) thread?.Join();
        }

        /// <summary>NAudio's (WasapiCapture.cs 206-225). The reader is left
        /// before the state says Stopped, so the card is free by
        /// then.</summary>
        private void CaptureThread(AlsaInput.Reader reader)
        {
            Exception exception = null;
            try
            {
                Record(reader);
            }
            catch (Exception e)
            {
                if (_state != CaptureState.Stopping) exception = e;
            }
            finally
            {
                reader.Leave();
            }
            _lost = exception != null;
            lock (_life)
            {
                _thread = null;
                _state = CaptureState.Stopped;
            }
            RaiseRecordingStopped(exception);
        }

        /// <summary>NAudio's loop, which sleeps half the buffer and raises all
        /// there is, nothing included (WasapiCapture.cs 227-261 and
        /// 277-312).</summary>
        private void Record(AlsaInput.Reader reader)
        {
            var record = new byte[reader.BufferBytes];
            int sleep = Math.Max(1, reader.BufferMs / 2);
            lock (_life)
                if (_state == CaptureState.Starting) _state = CaptureState.Capturing;
            while (_state == CaptureState.Capturing)
            {
                Thread.Sleep(sleep);
                int got = record.Length;
                while (got == record.Length && _state == CaptureState.Capturing)
                {
                    got = reader.Read(record);
                    DataAvailable?.Invoke(this, new WaveInEventArgs(record, got));
                }
            }
        }

        private void RaiseRecordingStopped(Exception e)
        {
            var handler = RecordingStopped;
            if (handler == null) return;
            if (_syncContext == null) handler(this, new StoppedEventArgs(e));
            else _syncContext.Post(_ => handler(this, new StoppedEventArgs(e)), null);
        }
    }

    /// <summary>NAudio's loopback capture, which hears what plays on a playback
    /// endpoint. PadForge's EndpointCapture has a switch for it, so the box's
    /// checks alone take this one.</summary>
    public class WasapiLoopbackCapture : WasapiCapture
    {
        public WasapiLoopbackCapture(MMDevice captureDevice) : base(captureDevice) { }

        protected override AudioClientStreamFlags GetAudioClientStreamFlags()
            => AudioClientStreamFlags.Loopback | base.GetAudioClientStreamFlags();
    }
}

namespace NAudio.Wave
{
    /// <summary>One capture device's ALSA stream and the captures that read it.
    /// The first capture to join opens it and the last to leave closes it. Its
    /// thread reads the card and keeps the last second, and each capture takes
    /// its own copy from there at its own pace.</summary>
    internal sealed class AlsaInput
    {
        private const int Rate = AlsaOutput.Rate;

        /// <summary>The card's own buffer, which has to outlast a pause of the
        /// box's process. It adds no delay, since the thread takes what there is
        /// every PauseMs.</summary>
        private const int CardMs = 200;

        private const int PauseMs = 5;

        /// <summary>The frames kept, a second of sound.</summary>
        private const int KeptFrames = Rate;

        /// <summary>The shortest and the longest buffer a capture gets: two of
        /// Windows' periods, and half of what is kept.</summary>
        private const int LeastBufferMs = 20, MostBufferMs = 500;

        private static readonly object s_gate = new();
        private static readonly Dictionary<string, AlsaInput> s_open = new(StringComparer.Ordinal);

        private readonly object _gate = new();
        private readonly string _key, _name;
        private readonly int _channels;
        private readonly int[] _read, _kept;
        private readonly Thread _thread;
        private IntPtr _pcm;
        private long _written;
        private int _readers;
        private volatile bool _ending;
        private string _failure;

        /// <summary>The device a capture reads, by the name the endpoint list
        /// gives it (AlsaEndpoints.List), or null when the endpoint has none for
        /// it. What a loopback capture hears is the other device's first
        /// substream, the one ALSA takes for that device's microphone when its
        /// name gives no substream, so the two are one device here.</summary>
        private static string KeyOf(MMDevice device, bool loopback)
        {
            const string First = ",SUBDEV=0";
            string pcm = loopback ? (device.DataFlow == DataFlow.Render ? device.LoopbackPcm : null)
                : device.DataFlow == DataFlow.Capture ? device.Pcm : null;
            return pcm != null && pcm.EndsWith(First, StringComparison.Ordinal) ? pcm[..^First.Length] : pcm;
        }

        /// <summary>The mix format of the endpoint a capture reads. A device the
        /// box has open cannot be asked for its channels, so its reader
        /// answers.</summary>
        internal static WaveFormat MixFormat(MMDevice device, bool loopback)
        {
            string key = KeyOf(device, loopback);
            if (loopback || key == null) return device.AudioClient.MixFormat;
            lock (s_gate)
                return s_open.TryGetValue(key, out var input) && !input.Failed
                    ? WaveFormat.CreateIeeeFloatWaveFormat(Rate, input._channels) : device.AudioClient.MixFormat;
        }

        /// <summary>Joins the device's reader, opened when no capture has it or
        /// when the one they had has failed. Reader.Leave gives it
        /// back.</summary>
        internal static Reader Join(MMDevice device, bool loopback, WaveFormat format, int bufferMs)
        {
            string key = KeyOf(device, loopback);
            if (key == null)
                throw new PlatformNotSupportedException(loopback
                    ? "The box cannot capture what plays on " + device.FriendlyName + "."
                    : device.FriendlyName + " is not a capture endpoint.");
            int kind = Alsa.FormatOf(format);
            string name = loopback ? device.LoopbackPcm : AlsaEndpoints.OpenName(device);
            // A playback endpoint's channels come from its player's lock, which
            // is never waited for inside this one.
            int channels = loopback ? device.AudioClient.MixFormat.Channels : 0;
            try
            {
                lock (s_gate)
                {
                    if (!s_open.TryGetValue(key, out var input) || input.Failed)
                        s_open[key] = input = new AlsaInput(key, name, loopback ? channels : device.AudioClient.MixFormat.Channels);
                    input._readers++;
                    try
                    {
                        return new Reader(input, format, kind, bufferMs);
                    }
                    catch
                    {
                        input.Leave();
                        throw;
                    }
                }
            }
            catch (IOException)
            {
                if (!loopback) AlsaEndpoints.Failed(device.ID);
                throw;
            }
        }

        private AlsaInput(string key, string name, int channels)
        {
            _key = key;
            _name = name;
            _channels = channels;
            if (name == BoxModel.HostSound.Name)
            {
                // The computer's sound comes by itself (BoxHostSound.cs).
                _kept = new int[KeptFrames * channels];
                BoxModel.HostSound.Listen(Keep);
                return;
            }
            int err = Alsa.OpenBusy(out IntPtr pcm, name, Alsa.StreamCapture);
            if (err < 0) throw new IOException("ALSA could not open " + name + ": " + Alsa.Error(err));
            err = Alsa.snd_pcm_set_params(pcm, Alsa.FormatS32, Alsa.AccessRwInterleaved, (uint)channels, Rate, 1, CardMs * 1000);
            nuint bufferFrames = 0;
            if (err >= 0) err = Alsa.snd_pcm_get_params(pcm, out bufferFrames, out _);
            if (err >= 0 && bufferFrames == 0) err = -Alsa.EInval;
            if (err >= 0) err = Alsa.snd_pcm_prepare(pcm);
            if (err >= 0) err = Alsa.snd_pcm_start(pcm);
            if (err < 0)
            {
                Alsa.snd_pcm_close(pcm);
                throw new IOException("ALSA could not set up " + name + ": " + Alsa.Error(err));
            }
            _pcm = pcm;
            _read = new int[Math.Min((int)bufferFrames, KeptFrames) * channels];
            _kept = new int[KeptFrames * channels];
            _thread = new Thread(Run) { IsBackground = true, Name = "box microphone" };
            try
            {
                _thread.Start();
            }
            catch
            {
                Alsa.snd_pcm_close(pcm);
                throw;
            }
        }

        private bool Failed
        {
            get { lock (_gate) return _failure != null; }
        }

        /// <summary>Reads all the card holds, waits and reads again. It recovers
        /// from an overrun as SDL's ALSA driver does (SDL_alsa_audio.c 374-385
        /// and 501-531 at a37bf24d5). It takes no lock but the kept sound's, so
        /// no open or close of a device holds it up.</summary>
        private void Run()
        {
            try
            {
                while (!_ending)
                {
                    long got = (long)Alsa.snd_pcm_avail(_pcm);
                    if (got > 0)
                        got = (long)Alsa.snd_pcm_readi(_pcm, ref MemoryMarshal.AsBytes(_read.AsSpan())[0],
                            (nuint)Math.Min(got, _read.Length / _channels));
                    if (got > 0) Keep(_read, (int)got);
                    else if (got < 0 && got != -Alsa.EAgain)
                    {
                        int err = Alsa.Recover(_pcm, (int)got);
                        if (err < 0) throw new IOException("ALSA failed on " + _name + ": " + Alsa.Error(err));
                    }
                    Thread.Sleep(PauseMs);
                }
            }
            catch (Exception e)
            {
                lock (_gate)
                {
                    _failure = e.Message;
                    Alsa.snd_pcm_close(_pcm);
                    _pcm = IntPtr.Zero;
                }
            }
        }

        private void Keep(int[] from, int frames)
        {
            lock (_gate)
            {
                int at = (int)(_written % KeptFrames), first = Math.Min(frames, KeptFrames - at);
                Array.Copy(from, 0, _kept, at * _channels, first * _channels);
                Array.Copy(from, first * _channels, _kept, 0, (frames - first) * _channels);
                _written += frames;
            }
        }

        /// <summary>The last capture to leave ends the thread and closes the
        /// device before another Join can ask for it. A reader that failed has
        /// closed it already, and another may have its place by
        /// then.</summary>
        private void Leave()
        {
            lock (s_gate)
            {
                if (--_readers > 0) return;
                if (s_open.TryGetValue(_key, out var open) && open == this) s_open.Remove(_key);
                _ending = true;
                if (_thread == null) BoxModel.HostSound.Stop(Keep);
                else _thread.Join();
                if (_pcm == IntPtr.Zero) return;
                Alsa.snd_pcm_close(_pcm);
                _pcm = IntPtr.Zero;
            }
        }

        /// <summary>One capture's place in a device's sound, and the format it
        /// was promised.</summary>
        internal sealed class Reader
        {
            private readonly AlsaInput _input;
            private readonly int _kind, _channels, _rate, _frameBytes, _sampleBytes;
            private readonly int[] _taken;
            private readonly WdlResampler _resampler;
            private readonly float[] _resampled;
            private long _at;

            internal Reader(AlsaInput input, WaveFormat format, int kind, int bufferMs)
            {
                _input = input;
                _kind = kind;
                _channels = format.Channels;
                _rate = format.SampleRate;
                _sampleBytes = format.BitsPerSample / 8;
                _frameBytes = _channels * _sampleBytes;
                BufferMs = Math.Clamp(bufferMs, LeastBufferMs, MostBufferMs);
                int frames = Math.Max(1, (int)((long)_rate * BufferMs / 1000));
                BufferBytes = frames * _frameBytes;
                _taken = new int[((long)frames * Rate / _rate + 1) * input._channels];
                if (_rate != Rate)
                {
                    // As NAudio sets its own resampler up
                    // (WdlResamplingSampleProvider.cs 28-32), fed by what there
                    // is.
                    _resampler = new WdlResampler();
                    _resampler.SetMode(true, 2, false);
                    _resampler.SetFilterParms();
                    _resampler.SetFeedMode(true);
                    _resampler.SetRates(Rate, _rate);
                    _resampled = new float[frames * _channels];
                }
                lock (input._gate) _at = input._written;
            }

            /// <summary>The length of the capture's buffer.</summary>
            internal int BufferMs { get; }

            internal int BufferBytes { get; }

            /// <summary>Takes the next sound there is, up to the room given, and
            /// returns its bytes. A device that failed throws once its last
            /// sound is taken.</summary>
            internal int Read(byte[] into)
            {
                int room = into.Length / _frameBytes, across = _input._channels, frames;
                lock (_input._gate)
                {
                    if (_input._written - _at > KeptFrames) _at = _input._written - KeptFrames;
                    frames = (int)Math.Min(_input._written - _at, (long)room * Rate / _rate);
                    if (frames == 0 && _input._failure != null) throw new IOException(_input._failure);
                    int from = (int)(_at % KeptFrames), first = Math.Min(frames, KeptFrames - from);
                    Array.Copy(_input._kept, from * across, _taken, 0, first * across);
                    Array.Copy(_input._kept, 0, _taken, first * across, (frames - first) * across);
                    _at += frames;
                }
                if (frames == 0) return 0;
                if (_resampler == null)
                {
                    for (int frame = 0, to = 0; frame < frames; frame++)
                        for (int c = 0; c < _channels; c++, to += _sampleBytes)
                            Put(into.AsSpan(to), Sample(frame, c));
                    return frames * _frameBytes;
                }
                _resampler.ResamplePrepare(frames, _channels, out float[] feed, out int at);
                for (int frame = 0; frame < frames; frame++)
                    for (int c = 0; c < _channels; c++)
                        feed[at++] = Sample(frame, c) / 2147483648f;
                int made = _resampler.ResampleOut(_resampled, 0, frames, room, _channels);
                for (int i = 0; i < made * _channels; i++)
                    Put(into.AsSpan(i * _sampleBytes), (int)Math.Clamp(_resampled[i] * 2147483648.0, int.MinValue, int.MaxValue));
                return made * _frameBytes;
            }

            internal void Leave() => _input.Leave();

            /// <summary>A channel of a taken frame, by the rule of ALSA's plug
            /// layer (src/pcm/pcm_plug.c, snd_pcm_plug_change_channels): the
            /// channel of the same number, one channel to all, and all averaged
            /// into one.</summary>
            private int Sample(int frame, int channel)
            {
                int across = _input._channels, at = frame * across;
                if (across == 1) return _taken[at];
                if (_channels == 1)
                {
                    long sum = 0;
                    for (int c = 0; c < across; c++) sum += _taken[at + c];
                    return (int)(sum / across);
                }
                return channel < across ? _taken[at + channel] : 0;
            }

            /// <summary>A sample in the capture's format, by ALSA's numbers for
            /// them (Alsa.FormatOf). A float is the integer over 2 to the 31st,
            /// as ALSA's own (src/pcm/plugin_ops.h 663).</summary>
            private void Put(Span<byte> into, int sample)
            {
                switch (_kind)
                {
                    case 1: into[0] = (byte)((sample >> 24) + 128); break;
                    case 2: BinaryPrimitives.WriteInt16LittleEndian(into, (short)(sample >> 16)); break;
                    case 32:
                        into[0] = (byte)(sample >> 8);
                        into[1] = (byte)(sample >> 16);
                        into[2] = (byte)(sample >> 24);
                        break;
                    case 14: BinaryPrimitives.WriteSingleLittleEndian(into, sample / 2147483648f); break;
                    case 16: BinaryPrimitives.WriteDoubleLittleEndian(into, sample / 2147483648.0); break;
                    default: BinaryPrimitives.WriteInt32LittleEndian(into, sample); break;
                }
            }
        }
    }
}

namespace BoxModel
{
    /// <summary>The box's captures, for CoreCheck --capture, which sees NAudio's
    /// endpoint classes as well and could not tell them apart
    /// (CS0433).</summary>
    internal static class BoxCapture
    {
        /// <summary>A capture of the endpoint with this ID, a loopback capture
        /// where it plays, or null when the box lists none.</summary>
        internal static PadForge.WasapiCapture Of(string id, int bufferMs)
        {
            var device = AlsaEndpoints.Find(id);
            return device == null ? null
                : device.DataFlow == DataFlow.Render ? new PadForge.WasapiLoopbackCapture(device)
                : new PadForge.WasapiCapture(device, false, bufferMs);
        }

        /// <summary>Whether PadForge's own captures are the box's shared
        /// ones.</summary>
        internal static bool Bound => typeof(PadForge.Common.Input.FastLoopbackCapture).IsSubclassOf(typeof(PadForge.WasapiCapture));
    }
}
