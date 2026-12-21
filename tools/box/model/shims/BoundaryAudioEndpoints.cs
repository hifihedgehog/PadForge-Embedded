// The box's sound endpoints, at its edge. PadForge lists Windows' sound
// endpoints, plays to a chosen one and captures from one through NAudio's
// Core Audio classes (NAudio.Wasapi at v2.2.1: MMDeviceEnumerator.cs,
// MMDeviceCollection.cs, MMDevice.cs, PropertyStore.cs, WasapiCapture.cs and
// WasapiLoopbackCapture.cs), which make COM calls and throw on the box, so
// the Bass Shakers' renderer found no endpoint and played nothing.
// These classes take NAudio's names, as
// BoundaryAudio.cs's do, and list ALSA's cards. Only the members PadForge
// calls are declared.
//
// How they compare with Windows:
// - The list walks ALSA's cards and each card's PCM devices in both
//   directions, as SDL's ALSA driver does (SDL_alsa_audio.c 1409-1480 and
//   1302-1380 at a37bf24d5). Each device in each direction is one endpoint,
//   named as SDL names it, the card's name and the device's (1366). It opens
//   through ALSA's plug layer, which converts the format, the rate and the
//   channels, as shared mode converts them.
// - ALSA has no default that changes (SDL_alsa_audio.c 1606-1607), so the
//   default endpoint in each direction is ALSA's default device, as SDL's
//   is (1611 and 350-372), named by ALSA's own hint for it (control/namehint.c
//   583-720 at v1.2.14). It is not in the list, where Windows lists its
//   default among the rest.
// - A card that comes or goes raises no notification. PadForge's watchers
//   register and are never called.
// - The mix format is 32-bit floats at 48000 Hz in two channels, the format
//   PadForge's own mixer runs at (SoundMacroService.cs 36-37).
// - A loopback capture hears a playback endpoint only on the kernel's
//   loopback card, snd-aloop, whose playback on one device is captured on the
//   other device's substream of the same number (sound/drivers/aloop.c
//   989-995 and 1089 at raspberrypi-linux c9052a6). The capture hears that
//   card's first substream. ALSA cannot capture what plays on any other card,
//   so the capture throws there, and PadForge's catches leave the mirror off.
// - A loopback capture reads 32-bit integers, not the mix format's floats.
//   The loopback card gives both ends of a pair one format, fixed by the end
//   that starts first (aloop.c 478-496 and 1361-1363), and ALSA's default
//   device plays through its mixing plugin (pcm/default.conf), which takes
//   integers only, 32-bit first (src/pcm/pcm_direct.c 1230-1250). A capture
//   that started with floats kept the default device from opening.
// - The capture thread follows NAudio's (WasapiCapture.cs 206-309): it reads
//   every half buffer, raises DataAvailable with what it read and raises
//   RecordingStopped through the SynchronizationContext it was made on. It
//   reads and recovers as SDL's driver does (SDL_alsa_audio.c 374-385 and
//   501-531).
// - An endpoint's mute throws. PadForge only reads it, inside its catches,
//   to light a DualSense's mute LED after a device's mute
//   (AudioMuteService.cs 249-261 and 380-387), and the box reads no card's
//   switch yet.
// - An endpoint's property store holds no properties, so no pad's speaker is
//   found by its container (AudioPassthroughService.cs 4080-4100).
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;
using NAudio.Wave;

namespace NAudio.CoreAudioApi
{
    /// <summary>NAudio's endpoint enumerator, over ALSA's cards.</summary>
    public class MMDeviceEnumerator : IDisposable
    {
        private const int ENotFound = unchecked((int)0x80070490);

        /// <summary>Every endpoint listed is active, so a mask without Active,
        /// such as AudioPassthroughService.cs 3887's, lists none.</summary>
        public MMDeviceCollection EnumerateAudioEndPoints(DataFlow dataFlow, DeviceState dwStateMask)
        {
            var list = new List<MMDevice>();
            if ((dwStateMask & DeviceState.Active) != 0)
                foreach (var d in AlsaEndpoints.List())
                    if (dataFlow == DataFlow.All || d.DataFlow == dataFlow) list.Add(d);
            return new MMDeviceCollection(list);
        }

        public MMDevice GetDefaultAudioEndpoint(DataFlow dataFlow, Role role)
        {
            if (dataFlow == DataFlow.All) throw new ArgumentException("A default endpoint has one direction.", nameof(dataFlow));
            return AlsaEndpoints.Default(dataFlow == DataFlow.Capture);
        }

        /// <summary>An ID the box does not list fails as Windows' does, with
        /// E_NOTFOUND (MMDeviceEnumerator.cs 101-105).</summary>
        public MMDevice GetDevice(string id)
        {
            var d = AlsaEndpoints.Find(id);
            if (d == null) Marshal.ThrowExceptionForHR(ENotFound);
            return d;
        }

        public int RegisterEndpointNotificationCallback([In] [MarshalAs(UnmanagedType.Interface)] IMMNotificationClient client) => 0;

        public int UnregisterEndpointNotificationCallback([In] [MarshalAs(UnmanagedType.Interface)] IMMNotificationClient client) => 0;

        public void Dispose() { }
    }

    /// <summary>NAudio's collection of endpoints (MMDeviceCollection.cs).</summary>
    public class MMDeviceCollection : IEnumerable<MMDevice>
    {
        private readonly List<MMDevice> _devices;

        internal MMDeviceCollection(List<MMDevice> devices) => _devices = devices;

        public int Count => _devices.Count;

        public MMDevice this[int index] => _devices[index];

        public IEnumerator<MMDevice> GetEnumerator() => _devices.GetEnumerator();

        IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    }

    /// <summary>One ALSA device in one direction, as an endpoint.</summary>
    public class MMDevice : IDisposable
    {
        private readonly Func<string> _loopback;
        private string _loopbackPcm;
        private bool _loopbackRead;

        internal MMDevice(string id, string name, DataFlow flow, string pcm, Func<string> loopback)
        {
            ID = id;
            FriendlyName = name;
            DataFlow = flow;
            Pcm = pcm;
            _loopback = loopback;
        }

        public string ID { get; }

        public string FriendlyName { get; }

        public DataFlow DataFlow { get; }

        public DeviceState State => DeviceState.Active;

        /// <summary>A new client on each read, as NAudio makes one
        /// (MMDevice.cs 106).</summary>
        public AudioClient AudioClient => new AudioClient();

        public AudioEndpointVolume AudioEndpointVolume => new AudioEndpointVolume();

        public PropertyStore Properties => new PropertyStore();

        /// <summary>The ALSA device the endpoint opens.</summary>
        internal string Pcm { get; }

        /// <summary>The ALSA capture device that hears what plays here, or
        /// null when ALSA has none.</summary>
        internal string LoopbackPcm
        {
            get
            {
                if (!_loopbackRead)
                {
                    _loopbackPcm = _loopback?.Invoke();
                    _loopbackRead = true;
                }
                return _loopbackPcm;
            }
        }

        public override string ToString() => FriendlyName;

        public void Dispose() { }
    }

    /// <summary>The part of NAudio's audio client PadForge reads
    /// (AudioPassthroughService.cs 3930).</summary>
    public class AudioClient : IDisposable
    {
        public WaveFormat MixFormat => WaveFormat.CreateIeeeFloatWaveFormat(48000, 2);

        public void Dispose() { }
    }

    /// <summary>The endpoint's mute, which PadForge reads for the mute LED's
    /// Follow Audio Device (AudioMuteService.cs 253 and 383).</summary>
    public class AudioEndpointVolume
    {
        public bool Mute
        {
            get => throw new PlatformNotSupportedException("The box reads no endpoint's mute.");
            set => throw new PlatformNotSupportedException("The box reads no endpoint's mute.");
        }
    }

    /// <summary>An endpoint's properties, which hold none on the box.</summary>
    public class PropertyStore
    {
        public int Count => 0;

        public PropertyStoreProperty this[int index] => throw new ArgumentOutOfRangeException(nameof(index));

        /// <summary>A key the store does not hold reads as null, as NAudio's
        /// does (PropertyStore.cs 86-106).</summary>
        public PropertyStoreProperty this[PropertyKey key] => null;

        public bool Contains(PropertyKey key) => false;
    }

    /// <summary>One property of an endpoint.</summary>
    public class PropertyStoreProperty
    {
        internal PropertyStoreProperty(PropertyKey key, object value)
        {
            Key = key;
            Value = value;
        }

        public PropertyKey Key { get; }

        public object Value { get; }
    }

    /// <summary>NAudio's WASAPI capture, over ALSA, in the namespace NAudio
    /// keeps it in (WasapiCapture.cs 6-8). The constructors are the two
    /// PadForge calls: an endpoint (AudioPassthroughService.PersonaOwnership.cs
    /// 231, VoiceMacroService.cs 895) and an endpoint with a buffer length
    /// (AudioBassDetector.cs 466-467).</summary>
    public class WasapiCapture : IWaveIn
    {
        private readonly SynchronizationContext _syncContext;
        private readonly MMDevice _device;
        private readonly int _bufferMs;
        private volatile CaptureState _state;
        private readonly WaveFormat _mix;
        private WaveFormat _format;
        private IntPtr _pcm;
        private string _pcmName;
        private int _bufferFrames;
        private byte[] _record;
        private Thread _thread;

        public event EventHandler<WaveInEventArgs> DataAvailable;

        public event EventHandler<StoppedEventArgs> RecordingStopped;

        public WasapiCapture(MMDevice captureDevice) : this(captureDevice, false, 100) { }

        public WasapiCapture(MMDevice captureDevice, bool useEventSync, int audioBufferMillisecondsLength)
        {
            _syncContext = SynchronizationContext.Current;
            _device = captureDevice;
            ShareMode = AudioClientShareMode.Shared;
            _bufferMs = audioBufferMillisecondsLength;
            _mix = captureDevice.AudioClient.MixFormat;
        }

        public AudioClientShareMode ShareMode { get; set; }

        public CaptureState CaptureState => _state;

        /// <summary>The mix format, as NAudio's (WasapiCapture.cs 99-109), or
        /// for a loopback capture the same rate and channels in 32-bit
        /// integers.</summary>
        public virtual WaveFormat WaveFormat
        {
            get => _format ??= Loopback ? new WaveFormat(_mix.SampleRate, 32, _mix.Channels) : _mix;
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
            if (_state != CaptureState.Stopped) throw new InvalidOperationException("Previous recording still in progress");
            _state = CaptureState.Starting;
            Open();
            _thread = new Thread(CaptureThread) { IsBackground = true, Name = "box capture" };
            _thread.Start();
        }

        public void StopRecording()
        {
            if (_state != CaptureState.Stopped) _state = CaptureState.Stopping;
        }

        public void Dispose()
        {
            StopRecording();
            _thread?.Join();
            _thread = null;
            if (_pcm != IntPtr.Zero)
            {
                Alsa.snd_pcm_close(_pcm);
                _pcm = IntPtr.Zero;
            }
        }

        /// <summary>Opens the device once, as NAudio sets up its client once
        /// (WasapiCapture.cs 117-170).</summary>
        private void Open()
        {
            if (_pcm != IntPtr.Zero) return;
            bool loopback = Loopback;
            WaveFormat format = WaveFormat;
            string name = loopback ? (_device.DataFlow == DataFlow.Render ? _device.LoopbackPcm : null)
                : _device.DataFlow == DataFlow.Capture ? _device.Pcm : null;
            if (name == null)
                throw new PlatformNotSupportedException(loopback
                    ? "The box cannot capture what plays on " + _device.FriendlyName + "."
                    : _device.FriendlyName + " is not a capture endpoint.");
            int err = Alsa.snd_pcm_open(out IntPtr pcm, name, Alsa.StreamCapture, Alsa.NonBlock);
            if (err < 0) throw new IOException("ALSA could not open " + name + ": " + Alsa.Error(err));
            err = Alsa.snd_pcm_set_params(pcm, Alsa.FormatOf(format), Alsa.AccessRwInterleaved, (uint)format.Channels,
                (uint)format.SampleRate, 1, (uint)Math.Max(1, _bufferMs) * 1000);
            nuint bufferFrames = 0, periodFrames = 0;
            if (err >= 0) err = Alsa.snd_pcm_get_params(pcm, out bufferFrames, out periodFrames);
            if (err >= 0 && bufferFrames == 0) err = -Alsa.EInval;
            if (err < 0)
            {
                Alsa.snd_pcm_close(pcm);
                throw new IOException("ALSA could not set up " + name + ": " + Alsa.Error(err));
            }
            _pcm = pcm;
            _pcmName = name;
            _bufferFrames = (int)bufferFrames;
            _record = new byte[_bufferFrames * format.BlockAlign];
        }

        private void CaptureThread()
        {
            Exception exception = null;
            try
            {
                DoRecording();
            }
            catch (Exception e)
            {
                exception = e;
            }
            finally
            {
                Alsa.snd_pcm_drop(_pcm);
            }
            _thread = null;
            _state = CaptureState.Stopped;
            RaiseRecordingStopped(exception);
        }

        private void DoRecording()
        {
            Check(Alsa.snd_pcm_prepare(_pcm));
            Check(Alsa.snd_pcm_start(_pcm));
            // Half the buffer between reads (WasapiCapture.cs 233-235).
            int sleep = Math.Max(1, (int)((long)_bufferFrames * 1000 / _format.SampleRate / 2));
            if (_state == CaptureState.Starting) _state = CaptureState.Capturing;
            while (_state == CaptureState.Capturing)
            {
                Thread.Sleep(sleep);
                if (_state != CaptureState.Capturing) break;
                ReadNext();
            }
        }

        /// <summary>Everything the device holds, raised as NAudio's
        /// ReadNextPacket raises it (WasapiCapture.cs 272-309), with a full
        /// buffer raised on its own first.</summary>
        private void ReadNext()
        {
            int frameBytes = _format.BlockAlign, at = 0;
            while (true)
            {
                long avail = (long)Alsa.snd_pcm_avail(_pcm);
                if (avail < 0)
                {
                    Check(Alsa.Recover(_pcm, (int)avail));
                    break;
                }
                if (avail == 0) break;
                if (at == _record.Length)
                {
                    DataAvailable?.Invoke(this, new WaveInEventArgs(_record, at));
                    at = 0;
                }
                int room = (_record.Length - at) / frameBytes;
                long rc = (long)Alsa.snd_pcm_readi(_pcm, ref _record[at], (nuint)Math.Min(avail, room));
                if (rc == -Alsa.EAgain) break;
                if (rc < 0)
                {
                    Check(Alsa.Recover(_pcm, (int)rc));
                    break;
                }
                at += (int)rc * frameBytes;
            }
            DataAvailable?.Invoke(this, new WaveInEventArgs(_record, at));
        }

        private void Check(int err)
        {
            if (err < 0) throw new IOException("ALSA failed on " + _pcmName + ": " + Alsa.Error(err));
        }

        private void RaiseRecordingStopped(Exception e)
        {
            var handler = RecordingStopped;
            if (handler == null) return;
            if (_syncContext == null) handler(this, new StoppedEventArgs(e));
            else _syncContext.Post(_ => handler(this, new StoppedEventArgs(e)), null);
        }
    }

    /// <summary>ALSA's cards as endpoints.</summary>
    internal static class AlsaEndpoints
    {
        private static string s_defaultName;

        /// <summary>The cards' devices in both directions, as SDL walks them
        /// (SDL_alsa_audio.c 1430-1477 and 1310-1330).</summary>
        internal static List<MMDevice> List()
        {
            var list = new List<MMDevice>();
            if (Alsa.snd_ctl_card_info_malloc(out IntPtr cardInfo) < 0) return list;
            if (Alsa.snd_pcm_info_malloc(out IntPtr pcmInfo) < 0)
            {
                Alsa.snd_ctl_card_info_free(cardInfo);
                return list;
            }
            try
            {
                int card = -1;
                while (Alsa.snd_card_next(ref card) >= 0 && card >= 0)
                {
                    if (Alsa.snd_ctl_open(out IntPtr ctl, "hw:" + card, 0) < 0) continue;
                    try
                    {
                        if (Alsa.snd_ctl_card_info(ctl, cardInfo) < 0) continue;
                        string id = Alsa.Text(Alsa.snd_ctl_card_info_get_id(cardInfo));
                        string name = Alsa.Text(Alsa.snd_ctl_card_info_get_name(cardInfo));
                        bool loopbackCard = Alsa.Text(Alsa.snd_ctl_card_info_get_driver(cardInfo)) == "Loopback";
                        int device = -1;
                        while (Alsa.snd_ctl_pcm_next_device(ctl, ref device) >= 0 && device >= 0)
                        {
                            for (int stream = Alsa.StreamPlayback; stream <= Alsa.StreamCapture; stream++)
                            {
                                Alsa.snd_pcm_info_set_device(pcmInfo, (uint)device);
                                Alsa.snd_pcm_info_set_subdevice(pcmInfo, 0);
                                Alsa.snd_pcm_info_set_stream(pcmInfo, stream);
                                // A device with no stream in this direction
                                // answers ENOENT (SDL_alsa_audio.c 1316-1322).
                                if (Alsa.snd_ctl_pcm_info(ctl, pcmInfo) < 0) continue;
                                bool capture = stream == Alsa.StreamCapture;
                                string pcm = "plughw:CARD=" + id + ",DEV=" + device;
                                string twin = !capture && loopbackCard ? LoopbackTwin(id, device) : null;
                                list.Add(new MMDevice(Id(capture, pcm), name + ":" + Alsa.Text(Alsa.snd_pcm_info_get_name(pcmInfo)),
                                    capture ? DataFlow.Capture : DataFlow.Render, pcm, () => twin));
                            }
                        }
                    }
                    finally
                    {
                        Alsa.snd_ctl_close(ctl);
                    }
                }
            }
            finally
            {
                Alsa.snd_pcm_info_free(pcmInfo);
                Alsa.snd_ctl_card_info_free(cardInfo);
            }
            return list;
        }

        internal static MMDevice Default(bool capture)
            => new MMDevice(Id(capture, "default"), DefaultName(), capture ? DataFlow.Capture : DataFlow.Render,
                "default", capture ? null : DefaultLoopback);

        internal static MMDevice Find(string id)
        {
            if (id == Id(false, "default")) return Default(false);
            if (id == Id(true, "default")) return Default(true);
            foreach (var d in List())
                if (d.ID == id) return d;
            return null;
        }

        private static string Id(bool capture, string pcm) => (capture ? "capture:" : "playback:") + pcm;

        /// <summary>The loopback card's capture that hears playback on the
        /// given device's first substream (aloop.c 989-995 and 1089).</summary>
        private static string LoopbackTwin(string cardId, int device)
            => "plughw:CARD=" + cardId + ",DEV=" + (device == 0 ? 1 : 0) + ",SUBDEV=0";

        /// <summary>The twin of the card ALSA's default device plays on, read
        /// from the device's own information (pcm.c 882), or null when that is
        /// not the loopback card.</summary>
        private static string DefaultLoopback()
        {
            if (Alsa.snd_pcm_open(out IntPtr pcm, "default", Alsa.StreamPlayback, Alsa.NonBlock) < 0) return null;
            IntPtr info = IntPtr.Zero;
            try
            {
                if (Alsa.snd_pcm_info_malloc(out info) < 0 || Alsa.snd_pcm_info(pcm, info) < 0) return null;
                int card = Alsa.snd_pcm_info_get_card(info);
                int device = (int)Alsa.snd_pcm_info_get_device(info);
                if (card < 0 || Alsa.snd_ctl_open(out IntPtr ctl, "hw:" + card, 0) < 0) return null;
                IntPtr cardInfo = IntPtr.Zero;
                try
                {
                    if (Alsa.snd_ctl_card_info_malloc(out cardInfo) < 0 || Alsa.snd_ctl_card_info(ctl, cardInfo) < 0) return null;
                    if (Alsa.Text(Alsa.snd_ctl_card_info_get_driver(cardInfo)) != "Loopback") return null;
                    return LoopbackTwin(Alsa.Text(Alsa.snd_ctl_card_info_get_id(cardInfo)), device);
                }
                finally
                {
                    if (cardInfo != IntPtr.Zero) Alsa.snd_ctl_card_info_free(cardInfo);
                    Alsa.snd_ctl_close(ctl);
                }
            }
            finally
            {
                if (info != IntPtr.Zero) Alsa.snd_pcm_info_free(info);
                Alsa.snd_pcm_close(pcm);
            }
        }

        /// <summary>The first line of ALSA's description of its default
        /// device, as aplay -L prints it, or "default".</summary>
        private static string DefaultName()
        {
            if (s_defaultName != null) return s_defaultName;
            string name = null;
            if (Alsa.snd_device_name_hint(-1, "pcm", out IntPtr hints) >= 0)
            {
                try
                {
                    for (int i = 0; name == null; i++)
                    {
                        IntPtr hint = Marshal.ReadIntPtr(hints, i * IntPtr.Size);
                        if (hint == IntPtr.Zero) break;
                        if (Alsa.Hint(hint, "NAME") != "default") continue;
                        string desc = Alsa.Hint(hint, "DESC");
                        if (!string.IsNullOrEmpty(desc)) name = desc.Split('\n')[0];
                    }
                }
                finally
                {
                    Alsa.snd_device_name_free_hint(hints);
                }
            }
            return s_defaultName = name ?? "default";
        }
    }
}

namespace NAudio.Wave
{
    /// <summary>NAudio's loopback capture, which hears what plays on a
    /// playback endpoint. PadForge calls it with an endpoint
    /// (HapticToneService.cs 1572, WiiSpeakerService.cs 513,
    /// AudioPassthroughService.cs 604).</summary>
    public class WasapiLoopbackCapture : WasapiCapture
    {
        public WasapiLoopbackCapture(MMDevice captureDevice) : base(captureDevice) { }

        protected override AudioClientStreamFlags GetAudioClientStreamFlags()
            => AudioClientStreamFlags.Loopback | base.GetAudioClientStreamFlags();
    }
}
