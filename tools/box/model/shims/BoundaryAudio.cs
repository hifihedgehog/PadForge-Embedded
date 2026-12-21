// Sound, at the box's edge. PadForge decodes its sounds through Windows'
// Media Foundation and plays them through WASAPI, with NAudio's classes for
// both (NAudio.Wasapi at v2.2.1: MediaFoundationReader.cs,
// StreamMediaFoundationReader.cs and WasapiOut.cs), and neither runs off
// Windows: on the box the reader failed to load mfplat.dll.
// These classes take NAudio's names,
// so PadForge's own lines compile against them in place of NAudio's (the
// compiler names each in a CS0436 warning), and the box's libraries do the
// work: libsndfile decodes and ALSA's library plays. Only the members
// PadForge calls are declared, with the rest of IWavePlayer.
//
// How they compare with Windows:
// - WAV, FLAC, Ogg and MP3 decode, through libsndfile's own readers. AAC,
//   M4A and WMA, which Media Foundation decodes, do not. The reader throws
//   for them, as Media Foundation does for a file it cannot read, and
//   PadForge's catch leaves the sound unplayed (SoundMacroService.cs
//   544-547).
// - The reader gives 32-bit floats at the file's own rate and channel count.
//   Media Foundation gives PCM (MediaFoundationReader.cs 151), which PadForge
//   turns into floats with ToSampleProvider (SoundMacroService.cs 507).
// - WasapiOut plays to ALSA's default device, where NAudio's plays to
//   Windows' default endpoint (WasapiOut.cs 52-53 and 94-95), and to an
//   endpoint's own device for an endpoint of the box's list
//   (BoundaryAudioEndpoints.cs). ALSA's plug layer converts the format and
//   the rate, as shared mode's AutoConvertPcm does (WasapiOut.cs 374), since
//   snd_pcm_set_params is let resample (alsa-lib src/pcm/pcm.c 8797-8813 at
//   v1.2.14).
// - The play thread follows NAudio's (WasapiOut.cs 98-188). It fills a
//   whole buffer, then the buffer's free room each time a period of it is
//   free, ends when the input gives nothing, lets the last buffer play and
//   raises PlaybackStopped through the SynchronizationContext the player was
//   made on. It waits for room, writes and recovers from an underrun as
//   SDL's ALSA driver does (SDL_alsa_audio.c 374-456 at a37bf24d5), and it
//   opens the device without blocking, as SDL does (1223-1226), so a busy
//   device fails Init where NAudio's endpoint would.
// - Volume is the Windows endpoint's master level in NAudio (WasapiOut.cs
//   492-504). No PadForge line reads or sets it, and it throws here.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;

namespace NAudio.Wave
{
    /// <summary>NAudio's WASAPI player, over ALSA. The constructors are the
    /// two PadForge calls: Windows' default endpoint
    /// (SoundMacroService.cs 461) and an endpoint of NAudio's list
    /// (RumbleAudioService.cs 529, AudioPassthroughService.cs 3946).</summary>
    public class WasapiOut : IWavePlayer
    {
        private readonly string _device;
        private readonly bool _playback = true;
        private int _latencyMs;
        private readonly SynchronizationContext _syncContext;
        private IntPtr _pcm;
        private IWaveProvider _source;
        private volatile PlaybackState _state;
        private Thread _thread;
        private int _bytesPerFrame, _bufferFrames, _periodFrames;
        private byte[] _buffer;

        public event EventHandler<StoppedEventArgs> PlaybackStopped;

        public WasapiOut(AudioClientShareMode shareMode, int latency)
        {
            _device = "default";
            _latencyMs = latency;
            _syncContext = SynchronizationContext.Current;
        }

        public WasapiOut(MMDevice device, AudioClientShareMode shareMode, bool useEventSync, int latency)
        {
            _device = device.Pcm;
            _playback = device.DataFlow == DataFlow.Render;
            _latencyMs = latency;
            _syncContext = SynchronizationContext.Current;
        }

        public WaveFormat OutputWaveFormat { get; private set; }

        public PlaybackState PlaybackState => _state;

        public float Volume
        {
            get => throw new NotSupportedException("The box has no endpoint volume.");
            set => throw new NotSupportedException("The box has no endpoint volume.");
        }

        /// <summary>Opens the device for the provider's format, as NAudio's
        /// Init sets up its audio client (WasapiOut.cs 368-479).</summary>
        public void Init(IWaveProvider waveProvider)
        {
            if (!_playback) throw new IOException(_device + " is not a playback endpoint.");
            WaveFormat format = waveProvider.WaveFormat;
            int alsaFormat = Alsa.FormatOf(format);
            int err = Alsa.snd_pcm_open(out IntPtr pcm, _device, Alsa.StreamPlayback, Alsa.NonBlock);
            if (err < 0) throw new IOException("ALSA could not open " + _device + ": " + Alsa.Error(err));
            err = Alsa.snd_pcm_set_params(pcm, alsaFormat, Alsa.AccessRwInterleaved, (uint)format.Channels,
                (uint)format.SampleRate, 1, (uint)Math.Max(1, _latencyMs) * 1000);
            nuint bufferFrames = 0, periodFrames = 0;
            if (err >= 0) err = Alsa.snd_pcm_get_params(pcm, out bufferFrames, out periodFrames);
            if (err >= 0 && bufferFrames == 0) err = -Alsa.EInval;
            if (err < 0)
            {
                Alsa.snd_pcm_close(pcm);
                throw new IOException("ALSA could not set up " + _device + ": " + Alsa.Error(err));
            }
            _pcm = pcm;
            _source = waveProvider;
            OutputWaveFormat = format;
            _bytesPerFrame = format.BlockAlign;
            _bufferFrames = (int)bufferFrames;
            _periodFrames = Math.Max(1, (int)periodFrames);
            _buffer = new byte[_bufferFrames * _bytesPerFrame];
            // The buffer's length in milliseconds, as NAudio reads back the
            // stream's latency (WasapiOut.cs 432-437).
            _latencyMs = Math.Max(1, (int)((long)_bufferFrames * 1000 / format.SampleRate));
        }

        public void Play()
        {
            if (_state == PlaybackState.Playing) return;
            if (_state == PlaybackState.Stopped)
            {
                _thread = new Thread(PlayThread) { IsBackground = true, Name = "box sound" };
                _state = PlaybackState.Playing;
                _thread.Start();
            }
            else
            {
                _state = PlaybackState.Playing;
            }
        }

        public void Stop()
        {
            if (_state == PlaybackState.Stopped) return;
            _state = PlaybackState.Stopped;
            _thread?.Join();
            _thread = null;
        }

        public void Pause()
        {
            if (_state == PlaybackState.Playing) _state = PlaybackState.Paused;
        }

        public void Dispose()
        {
            if (_pcm == IntPtr.Zero) return;
            Stop();
            Alsa.snd_pcm_close(_pcm);
            _pcm = IntPtr.Zero;
            _source = null;
        }

        private void PlayThread()
        {
            Exception exception = null;
            try
            {
                Check(Alsa.snd_pcm_prepare(_pcm));
                // A whole buffer first. A stream that gives nothing ends at
                // once (WasapiOut.cs 111-118).
                if (Fill(_bufferFrames)) return;
                int pause = Math.Clamp(_periodFrames * 1000 / Math.Max(1, OutputWaveFormat.SampleRate), 1, 5);
                while (_state != PlaybackState.Stopped)
                {
                    if (_state != PlaybackState.Playing)
                    {
                        Thread.Sleep(Math.Max(1, _latencyMs / 2));
                        continue;
                    }
                    long room = (long)Alsa.snd_pcm_avail(_pcm);
                    if (room < 0)
                    {
                        Check(Recover((int)room));
                        continue;
                    }
                    if (room < _periodFrames)
                    {
                        Thread.Sleep(pause);
                        continue;
                    }
                    if (Fill((int)Math.Min(room, _bufferFrames))) break;
                }
                if (_state == PlaybackState.Playing)
                {
                    // The input ended, so the last buffer plays before the
                    // stop (WasapiOut.cs 163-170). A stream shorter than the
                    // buffer has not started yet, since snd_pcm_set_params
                    // starts it once the buffer is full (pcm.c 8962-8963).
                    if (Alsa.snd_pcm_state(_pcm) == Alsa.StatePrepared) Alsa.snd_pcm_start(_pcm);
                    Thread.Sleep(_latencyMs);
                }
                Alsa.snd_pcm_drop(_pcm);
                _state = PlaybackState.Stopped;
            }
            catch (Exception e)
            {
                exception = e;
            }
            finally
            {
                RaisePlaybackStopped(exception);
            }
        }

        /// <summary>Reads up to the given frames from the input and writes
        /// them. True when the input gave nothing (WasapiOut.cs 209-216).</summary>
        private bool Fill(int frames)
        {
            int read = _source.Read(_buffer, 0, frames * _bytesPerFrame);
            if (read <= 0) return true;
            int left = read / _bytesPerFrame, at = 0;
            while (left > 0 && _state != PlaybackState.Stopped)
            {
                long rc = (long)Alsa.snd_pcm_writei(_pcm, ref _buffer[at], (nuint)left);
                if (rc == -Alsa.EAgain)
                {
                    Thread.Sleep(1);
                    continue;
                }
                if (rc < 0)
                {
                    Check(Recover((int)rc));
                    continue;
                }
                at += (int)rc * _bytesPerFrame;
                left -= (int)rc;
            }
            return false;
        }

        private int Recover(int err) => Alsa.Recover(_pcm, err);

        private void Check(int err)
        {
            if (err < 0) throw new IOException("ALSA failed on " + _device + ": " + Alsa.Error(err));
        }

        private void RaisePlaybackStopped(Exception e)
        {
            var handler = PlaybackStopped;
            if (handler == null) return;
            if (_syncContext == null) handler(this, new StoppedEventArgs(e));
            else _syncContext.Post(_ => handler(this, new StoppedEventArgs(e)), null);
        }
    }

    /// <summary>NAudio's Media Foundation file reader, over libsndfile.
    /// PadForge calls it with a file's path (SoundMacroService.cs 506).</summary>
    public class MediaFoundationReader : WaveStream
    {
        private IntPtr _file;
        private WaveFormat _format;
        private long _length, _position;
        private float[] _samples;

        private protected MediaFoundationReader() { }

        public MediaFoundationReader(string file)
        {
            var info = new SndFile.Info();
            Opened(SndFile.sf_open(file, SndFile.ModeRead, ref info), info);
        }

        private protected void Opened(IntPtr file, SndFile.Info info)
        {
            if (file == IntPtr.Zero) throw new InvalidDataException("libsndfile could not read the sound: " + SndFile.Error());
            _file = file;
            _format = WaveFormat.CreateIeeeFloatWaveFormat(info.SampleRate, info.Channels);
            _length = info.Frames * _format.BlockAlign;
        }

        public override WaveFormat WaveFormat => _format;

        public override long Length => _length;

        public override long Position
        {
            get => _position;
            set
            {
                long frame = SndFile.sf_seek(_file, value / _format.BlockAlign, 0);
                if (frame < 0) throw new IOException("libsndfile could not seek in the sound: " + SndFile.Error());
                _position = frame * _format.BlockAlign;
            }
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            int frames = count / _format.BlockAlign;
            if (frames <= 0 || _file == IntPtr.Zero) return 0;
            int needed = frames * _format.Channels;
            if (_samples == null || _samples.Length < needed) _samples = new float[needed];
            long got = SndFile.sf_readf_float(_file, _samples, frames);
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
            base.Dispose(disposing);
        }
    }

    /// <summary>NAudio's reader of a stream, over libsndfile's virtual
    /// input. PadForge calls it with a sound package's bytes
    /// (SoundMacroService.cs 505). libsndfile copies the table of calls and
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
            Opened(SndFile.sf_open_virtual(ref io, SndFile.ModeRead, ref info, IntPtr.Zero), info);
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
        internal const int EAgain = 11, EInval = 22; // asm-generic/errno-base.h 15 and 26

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

        [DllImport(Lib)] internal static extern int snd_pcm_open(out IntPtr pcm, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, int stream, int mode);
        [DllImport(Lib)] internal static extern int snd_pcm_set_params(IntPtr pcm, int format, int access, uint channels, uint rate, int softResample, uint latencyUs);
        [DllImport(Lib)] internal static extern int snd_pcm_get_params(IntPtr pcm, out nuint bufferSize, out nuint periodSize);
        [DllImport(Lib)] internal static extern int snd_pcm_prepare(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_start(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_drop(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_close(IntPtr pcm);
        [DllImport(Lib)] internal static extern int snd_pcm_state(IntPtr pcm);
        [DllImport(Lib)] internal static extern nint snd_pcm_avail(IntPtr pcm);
        [DllImport(Lib)] internal static extern nint snd_pcm_writei(IntPtr pcm, ref byte buffer, nuint frames);
        [DllImport(Lib)] internal static extern int snd_pcm_recover(IntPtr pcm, int err, int silent);
        [DllImport(Lib)] internal static extern nint snd_pcm_readi(IntPtr pcm, ref byte buffer, nuint frames);
        [DllImport(Lib)] internal static extern IntPtr snd_strerror(int err);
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

        /// <summary>Every endpoint, the two defaults first: its ID, its name,
        /// whether it captures, and whether a loopback capture can hear it.</summary>
        internal static System.Collections.Generic.List<(string Id, string Name, bool Capture, bool Loopback)> Endpoints()
        {
            var all = new System.Collections.Generic.List<(string, string, bool, bool)>();
            using var en = new MMDeviceEnumerator();
            var devices = new System.Collections.Generic.List<MMDevice>
            {
                en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia),
                en.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Console),
            };
            devices.AddRange(en.EnumerateAudioEndPoints(DataFlow.All, DeviceState.Active));
            foreach (var d in devices)
                all.Add((d.ID, d.FriendlyName, d.DataFlow == DataFlow.Capture, d.DataFlow == DataFlow.Render && d.LoopbackPcm != null));
            return all;
        }

        /// <summary>Starts a loopback capture of the default playback endpoint,
        /// as the Audio group's mirror starts one (HapticToneService.cs
        /// 1565-1583), keeping channel 0's samples.</summary>
        internal static IDisposable StartLoopback(System.Collections.Generic.List<float> into)
        {
            using var en = new MMDeviceEnumerator();
            var cap = new NAudio.Wave.WasapiLoopbackCapture(en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia));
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
