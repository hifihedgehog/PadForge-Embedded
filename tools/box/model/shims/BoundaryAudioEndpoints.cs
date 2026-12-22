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
// - The default endpoint in a direction is the listed one that ALSA's default
//   device plays on, as Windows' default is one of its list. PadForge compares
//   the two by ID (RumbleAudioService.cs 326-385). Where that device does not
//   open, the default is the first listed endpoint that does, as PortAudio
//   takes the first device with channels unless ALSA's own has some
//   (src/hostapi/alsa/pa_linux_alsa.c 1311-1359 at 628552c). On a Pi with no
//   display ALSA's default is the first HDMI port, which the kernel refuses
//   (drivers/gpu/drm/vc4/vc4_hdmi.c 1886-1927 at raspberrypi-linux c9052a6),
//   so the box played none of its own sounds there. With no endpoint that
//   opens the enumerator fails, as Windows' does with E_NOTFOUND.
// - The default is kept until the cards change or it fails to open. While it
//   is not ALSA's own it is looked for again after 10 s, so a display attached
//   later is found. A busy device counts as one that opens, since the box may
//   be what holds it.
// - A default device on no card, such as a sound server's, is an endpoint
//   outside the list, named by ALSA's own hint for it (control/namehint.c
//   583-720 at v1.2.14).
// - A card that comes or goes raises no notification. PadForge's watchers
//   register and are never called.
// - The mix format is 32-bit floats at 48000 Hz, the format PadForge's own
//   mixer runs at (SoundMacroService.cs 36-37), in the fewest channels the
//   device takes, two at least. A DualSense's takes four and no fewer, which
//   PadForge feeds as four (AudioPassthroughService.cs 3917-3932).
// - A loopback capture hears a playback endpoint only on the kernel's
//   loopback card, snd-aloop, whose playback on one device is captured on the
//   other device's substream of the same number (sound/drivers/aloop.c
//   989-995 and 1089 at raspberrypi-linux c9052a6). The capture hears that
//   card's first substream. ALSA cannot capture what plays on any other card,
//   so the capture throws there, and PadForge's catches leave the mirror off.
// - What the computer plays is one more playback endpoint, on no card and in no
//   list (AlsaEndpoints.Computer). A loopback capture of the default device
//   asks for Role.Multimedia and hears it, unless ALSA's default is on the
//   loopback card above. What the box plays itself goes to the default for
//   Role.Console.
// - A loopback capture reads 32-bit integers, not the mix format's floats.
//   The loopback card gives both ends of a pair one format, fixed by the end
//   that starts first (aloop.c 478-496 and 1361-1363), and ALSA's default
//   device plays through its mixing plugin (pcm/default.conf), which takes
//   integers only, 32-bit first (src/pcm/pcm_direct.c 1230-1250). A capture
//   that started with floats kept the default device from opening. The box
//   plays 32-bit integers as well (AlsaOutput in BoundaryAudio.cs).
// - The capture thread follows NAudio's (WasapiCapture.cs 206-309): it reads
//   every half buffer, raises DataAvailable with what it read and raises
//   RecordingStopped through the SynchronizationContext it was made on. It
//   reads and recovers as SDL's driver does (SDL_alsa_audio.c 374-385 and
//   501-531).
// - An endpoint's mute throws. PadForge only reads it, inside its catches,
//   to light a DualSense's mute LED after a device's mute
//   (AudioMuteService.cs 249-261 and 380-387), and the box reads no card's
//   switch yet.
// - An endpoint's property store holds one property, its container
//   (PKEY_Device_ContainerId), which PadForge matches with a pad's HID node's
//   to find the pad's own speaker (AudioPassthroughService.cs 3865-3914 and
//   4050-4096). BoxHidDevices gives both from the USB device above them.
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

        /// <summary>With no endpoint that opens this fails as Windows' does,
        /// with E_NOTFOUND. Windows' default playback device plays, and
        /// PadForge's loopback captures hear on it what the PC plays. On the
        /// box those are two. Role.Multimedia, which the captures ask for, is
        /// what the computer plays (BoxHostSound.cs), unless ALSA can capture
        /// the box's own output, and Role.Console is that
        /// output.</summary>
        public MMDevice GetDefaultAudioEndpoint(DataFlow dataFlow, Role role)
        {
            if (dataFlow == DataFlow.All) throw new ArgumentException("A default endpoint has one direction.", nameof(dataFlow));
            var d = AlsaEndpoints.Default(dataFlow == DataFlow.Capture);
            if (dataFlow == DataFlow.Render && role == Role.Multimedia && d?.LoopbackPcm == null) return AlsaEndpoints.Computer;
            if (d == null) Marshal.ThrowExceptionForHR(ENotFound);
            return d;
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
        internal MMDevice(string id, string name, DataFlow flow, string pcm, int card, int device, string loopbackPcm)
        {
            ID = id;
            FriendlyName = name;
            DataFlow = flow;
            Pcm = pcm;
            Card = card;
            Device = device;
            LoopbackPcm = loopbackPcm;
        }

        /// <summary>A playback endpoint on no card, whose name stands where
        /// ALSA's would (AlsaEndpoints.Computer).</summary>
        internal MMDevice(string id, string name)
        {
            ID = id;
            FriendlyName = Pcm = LoopbackPcm = name;
            DataFlow = DataFlow.Render;
            Card = -1;
        }

        public string ID { get; }

        public string FriendlyName { get; }

        public DataFlow DataFlow { get; }

        public DeviceState State => DeviceState.Active;

        /// <summary>A new client on each read, as NAudio makes one
        /// (MMDevice.cs 106).</summary>
        public AudioClient AudioClient => new AudioClient(this);

        public AudioEndpointVolume AudioEndpointVolume => new AudioEndpointVolume();

        public PropertyStore Properties => new PropertyStore(Card < 0 ? Guid.Empty
            : PadForge.Common.Input.BoxHidDevices.ContainerOfClass("/sys/class/sound/card" + Card));

        /// <summary>The ALSA device the endpoint opens, unless it is ALSA's
        /// default (AlsaEndpoints.OpenName).</summary>
        internal string Pcm { get; }

        /// <summary>The number of the endpoint's card, -1 for a device on no
        /// card, and of its device on the card.</summary>
        internal int Card { get; }

        internal int Device { get; }

        /// <summary>The ALSA capture device that hears what plays here, or
        /// null when ALSA has none.</summary>
        internal string LoopbackPcm { get; }

        public override string ToString() => FriendlyName;

        public void Dispose() { }
    }

    /// <summary>The part of NAudio's audio client PadForge reads
    /// (AudioPassthroughService.cs 3924).</summary>
    public class AudioClient : IDisposable
    {
        private readonly MMDevice _device;

        internal AudioClient(MMDevice device) => _device = device;

        public WaveFormat MixFormat => WaveFormat.CreateIeeeFloatWaveFormat(AlsaOutput.Rate, AlsaEndpoints.ChannelsOf(_device));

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

    /// <summary>An endpoint's properties: its container, when the box knows
    /// one.</summary>
    public class PropertyStore
    {
        // PKEY_Device_ContainerId, as PadForge names it
        // (AudioPassthroughService.cs 4076-4080).
        private static readonly PropertyKey s_containerId = new(new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), 2);

        private readonly PropertyStoreProperty _container;

        internal PropertyStore(Guid container)
            => _container = container == Guid.Empty ? null : new PropertyStoreProperty(s_containerId, container);

        public int Count => _container == null ? 0 : 1;

        public PropertyStoreProperty this[int index]
            => index == 0 && _container != null ? _container : throw new ArgumentOutOfRangeException(nameof(index));

        /// <summary>A key the store does not hold reads as null, as NAudio's
        /// does (PropertyStore.cs 86-106).</summary>
        public PropertyStoreProperty this[PropertyKey key] => Contains(key) ? _container : null;

        public bool Contains(PropertyKey key)
            => _container != null && key.formatId == s_containerId.formatId && key.propertyId == s_containerId.propertyId;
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
                : _device.DataFlow == DataFlow.Capture ? AlsaEndpoints.OpenName(_device) : null;
            if (name == null)
                throw new PlatformNotSupportedException(loopback
                    ? "The box cannot capture what plays on " + _device.FriendlyName + "."
                    : _device.FriendlyName + " is not a capture endpoint.");
            int err = Alsa.snd_pcm_open(out IntPtr pcm, name, Alsa.StreamCapture, Alsa.NonBlock);
            if (err < 0)
            {
                if (!loopback) AlsaEndpoints.Failed(_device.ID);
                throw new IOException("ALSA could not open " + name + ": " + Alsa.Error(err));
            }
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
        /// <summary>What the computer plays, as the endpoint a loopback capture
        /// hears it on. It is on no card and in no list, and nothing opens on
        /// it.</summary>
        internal static readonly MMDevice Computer = new(Id(false, BoxModel.HostSound.Name), BoxModel.HostSound.Name);

        /// <summary>How long a default that is not ALSA's own is kept.</summary>
        private const int LookAgainMs = 10000;

        private static readonly object s_gate = new();
        private static readonly Choice[] s_default = new Choice[2];
        private static string s_defaultName;

        /// <summary>A direction's default endpoint: the one picked, null for
        /// none, whether ALSA's default device opened for it, the cards there
        /// were, and the time to look again.</summary>
        private sealed record Choice(MMDevice Device, bool Alsa, string Cards, long Until);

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
                                list.Add(new MMDevice(Id(capture, pcm), name + ":" + Alsa.Text(Alsa.snd_pcm_info_get_name(pcmInfo)),
                                    capture ? DataFlow.Capture : DataFlow.Render, pcm, card, device,
                                    !capture && loopbackCard ? LoopbackTwin(id, device) : null));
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

        /// <summary>The default endpoint in a direction, or null when none
        /// opens.</summary>
        internal static MMDevice Default(bool capture)
        {
            lock (s_gate)
            {
                int at = capture ? 1 : 0;
                string cards = Cards();
                Choice choice = s_default[at];
                if (choice == null || choice.Cards != cards || Environment.TickCount64 >= choice.Until)
                    s_default[at] = choice = Choose(capture, cards);
                return choice.Device;
            }
        }

        /// <summary>Forgets the default that is this endpoint, which did not
        /// open or failed as it played, so the next read looks again.</summary>
        internal static void Failed(string id)
        {
            lock (s_gate)
                for (int i = 0; i < s_default.Length; i++)
                    if (s_default[i]?.Device?.ID == id) s_default[i] = null;
        }

        /// <summary>The ALSA device to open for an endpoint: ALSA's default
        /// device where that plays on it, so a default set up in
        /// /etc/asound.conf is the one that plays, and the endpoint's own for
        /// any other.</summary>
        internal static string OpenName(MMDevice device)
        {
            lock (s_gate)
            {
                Choice choice = s_default[device.DataFlow == DataFlow.Capture ? 1 : 0];
                return choice != null && choice.Alsa && choice.Device.ID == device.ID ? "default" : device.Pcm;
            }
        }

        internal static MMDevice Find(string id)
        {
            if (id == Computer.ID) return Computer;
            foreach (var d in List())
                if (d.ID == id) return d;
            foreach (bool capture in new[] { false, true })
                if (id == Id(capture, "default") && Default(capture) is { } own && own.ID == id) return own;
            return null;
        }

        private static Choice Choose(bool capture, string cards)
        {
            var list = List().FindAll(d => capture == (d.DataFlow == DataFlow.Capture));
            int err = Probe("default", capture, out int card, out int device);
            if (err == -Alsa.EBusy) (card, device) = (DefaultCard(), 0);
            if (err >= 0 || err == -Alsa.EBusy)
            {
                var own = list.Find(d => d.Card == card && d.Device == device)
                    ?? new MMDevice(Id(capture, "default"), DefaultName(), capture ? DataFlow.Capture : DataFlow.Render,
                        "default", -1, 0, null);
                return new Choice(own, true, cards, long.MaxValue);
            }
            var first = list.Find(d =>
            {
                int answer = Probe(d.Pcm, capture, out _, out _);
                return answer >= 0 || answer == -Alsa.EBusy;
            });
            return new Choice(first, false, cards, Environment.TickCount64 + LookAgainMs);
        }

        /// <summary>Opens a device and closes it. Gives the card and the device
        /// it is on, as the device itself says (pcm.c 882), -1 for no
        /// card.</summary>
        private static int Probe(string pcm, bool capture, out int card, out int device)
        {
            card = -1;
            device = 0;
            int err = Alsa.snd_pcm_open(out IntPtr handle, pcm, capture ? Alsa.StreamCapture : Alsa.StreamPlayback, Alsa.NonBlock);
            if (err < 0) return err;
            IntPtr info = IntPtr.Zero;
            try
            {
                if (Alsa.snd_pcm_info_malloc(out info) >= 0 && Alsa.snd_pcm_info(handle, info) >= 0)
                {
                    card = Alsa.snd_pcm_info_get_card(info);
                    device = (int)Alsa.snd_pcm_info_get_device(info);
                }
                return 0;
            }
            finally
            {
                if (info != IntPtr.Zero) Alsa.snd_pcm_info_free(info);
                Alsa.snd_pcm_close(handle);
            }
        }

        /// <summary>The card of ALSA's default control, which is the default
        /// device's unless a configuration file parts them
        /// (src/conf/ctl/default.conf and pcm/default.conf). A busy device
        /// gives no card of its own.</summary>
        private static int DefaultCard()
        {
            if (Alsa.snd_ctl_open(out IntPtr ctl, "default", 0) < 0) return -1;
            IntPtr info = IntPtr.Zero;
            try
            {
                return Alsa.snd_ctl_card_info_malloc(out info) >= 0 && Alsa.snd_ctl_card_info(ctl, info) >= 0
                    ? Alsa.snd_ctl_card_info_get_card(info) : -1;
            }
            finally
            {
                if (info != IntPtr.Zero) Alsa.snd_ctl_card_info_free(info);
                Alsa.snd_ctl_close(ctl);
            }
        }

        /// <summary>The cards there are, as the kernel lists them.</summary>
        private static string Cards()
        {
            try { return File.ReadAllText("/proc/asound/cards"); }
            catch (IOException) { return ""; }
            catch (UnauthorizedAccessException) { return ""; }
        }

        /// <summary>The channels of an endpoint's mix format: those of its open
        /// stream, or the fewest the device takes, two at least. Two for a
        /// device that is busy or on no card.</summary>
        internal static int ChannelsOf(MMDevice d)
        {
            const int Stereo = 2;
            if (d.Card < 0) return Stereo;
            bool capture = d.DataFlow == DataFlow.Capture;
            if (!capture && AlsaOutput.OpenChannels(d.ID) is int open) return open;
            if (Alsa.snd_pcm_open(out IntPtr pcm, "hw:" + d.Card + "," + d.Device,
                capture ? Alsa.StreamCapture : Alsa.StreamPlayback, Alsa.NonBlock) < 0) return Stereo;
            IntPtr parameters = IntPtr.Zero;
            try
            {
                return Alsa.snd_pcm_hw_params_malloc(out parameters) >= 0
                    && Alsa.snd_pcm_hw_params_any(pcm, parameters) >= 0
                    && Alsa.snd_pcm_hw_params_get_channels_min(parameters, out uint fewest) >= 0
                    ? Math.Max(Stereo, (int)fewest) : Stereo;
            }
            finally
            {
                if (parameters != IntPtr.Zero) Alsa.snd_pcm_hw_params_free(parameters);
                Alsa.snd_pcm_close(pcm);
            }
        }

        private static string Id(bool capture, string pcm) => (capture ? "capture:" : "playback:") + pcm;

        /// <summary>The loopback card's capture that hears playback on the
        /// given device's first substream (aloop.c 989-995 and 1089).</summary>
        private static string LoopbackTwin(string cardId, int device)
            => "plughw:CARD=" + cardId + ",DEV=" + (device == 0 ? 1 : 0) + ",SUBDEV=0";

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
