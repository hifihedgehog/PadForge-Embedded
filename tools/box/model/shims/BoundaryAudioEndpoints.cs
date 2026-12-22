// The box's sound endpoints, at its edge. PadForge lists Windows' sound
// endpoints, plays to a chosen one and captures from one through NAudio's
// Core Audio classes (NAudio.Wasapi at v2.2.1: MMDeviceEnumerator.cs,
// MMDeviceCollection.cs, MMDevice.cs, PropertyStore.cs, WasapiCapture.cs and
// WasapiLoopbackCapture.cs), which make COM calls and throw on the box, so
// the Bass Shakers' renderer would find no endpoint and play nothing.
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
// - A card that comes or goes raises Windows' endpoint notices
//   (EndpointNotices below), from udev's events for sound cards
//   (DeviceWatch.cs). On a box with no udev the registration fails, and
//   PadForge reads its microphones every 4 s in place of waiting for a notice
//   (InputManager.Step1.UpdateDevices.cs 2950-2956 and 3030-3036). A display
//   attached to an HDMI port changes no card, so it raises none.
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
// - An endpoint's mute is its card's own switch, which ALSA's mixer holds
//   (AlsaMixer below). PadForge reads it to light a DualSense's mute LED after
//   a device's mute (AudioMuteService.cs 249-261 and 380-387) and never sets
//   it. Windows mutes an endpoint whose hardware has no switch in its own
//   mixer. ALSA has none there, so such an endpoint's mute throws, and
//   PadForge's catches leave it unknown and the LED off.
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

        public int RegisterEndpointNotificationCallback([In] [MarshalAs(UnmanagedType.Interface)] IMMNotificationClient client)
            => EndpointNotices.Register(client);

        public int UnregisterEndpointNotificationCallback([In] [MarshalAs(UnmanagedType.Interface)] IMMNotificationClient client)
            => EndpointNotices.Unregister(client);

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
        internal MMDevice(string id, string name, DataFlow flow, string pcm, int card, string cardId, int device, string loopbackPcm)
        {
            ID = id;
            FriendlyName = name;
            DataFlow = flow;
            Pcm = pcm;
            Card = card;
            CardId = cardId;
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

        public AudioEndpointVolume AudioEndpointVolume => new AudioEndpointVolume(this);

        public PropertyStore Properties => new PropertyStore(Card < 0 ? Guid.Empty
            : PadForge.Common.Input.BoxHidDevices.ContainerOfClass("/sys/class/sound/card" + Card));

        /// <summary>The ALSA device the endpoint opens, unless it is ALSA's
        /// default (AlsaEndpoints.OpenName).</summary>
        internal string Pcm { get; }

        /// <summary>The number of the endpoint's card, -1 for a device on no
        /// card, and of its device on the card.</summary>
        internal int Card { get; }

        /// <summary>The card's ID, which it keeps when it comes back under
        /// another number, or null for a device on no card.</summary>
        internal string CardId { get; }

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
    /// Follow Audio Device (AudioMuteService.cs 253 and 383) and never
    /// sets.</summary>
    public class AudioEndpointVolume
    {
        private readonly MMDevice _device;

        internal AudioEndpointVolume(MMDevice device) => _device = device;

        public bool Mute
        {
            get => AlsaMixer.Muted(_device);
            set => throw new NotSupportedException("The box sets no endpoint's mute.");
        }
    }

    /// <summary>An endpoint's mute, read from its card's switches through
    /// ALSA's simple mixer, which names each one and tells playback from
    /// capture (alsa-lib src/mixer/simple_none.c 889-958 at v1.2.14), as amixer
    /// reads them. PulseAudio's rule says which of them mute an endpoint
    /// (src/modules/alsa/alsa-mixer.c 998-1073 at 5ec2aec): those of the port
    /// it plays through or captures from, with one channel off counted as
    /// muted. The mixer is opened for each read and closed again, so the box
    /// never holds a card that is leaving.</summary>
    internal static class AlsaMixer
    {
        // The switches PulseAudio reads as a port's mute, from its paths for a
        // card with no profile of its own (src/modules/alsa/mixer/paths). Each
        // output has the first three (analog-output.conf 24-31 and
        // analog-output.conf.common 137-138) and then its own, with the ports
        // in PulseAudio's order of priority (analog-output-speaker.conf 21 and
        // 123, analog-output-headphones.conf 21, 89 and 103). Its paths read
        // the channel pairs of a surround card as well, Front to LFE. It turns
        // those on when it takes the card, and the box only reads, so a pair
        // that is off by itself is not taken for the endpoint's mute.
        private static readonly string[] s_everyOutput = { "Hardware Master", "Master", "PCM" };
        private static readonly string[] s_outputs = { "Speaker", "Headphone", "Headset" };

        // Each input has Capture (analog-input.conf 24-25) and then its own,
        // again by priority: 89 for the internal microphone down to 70 for a
        // tuner (the priority line of each analog-input-*.conf).
        private static readonly string[] s_everyInput = { "Capture" };
        private static readonly string[] s_inputs =
        {
            "Internal Mic", "Int Mic", "Headset Mic", "Headset", "Mic", "Headphone Mic", "Front Mic", "Mic/Line",
            "Rear Mic", "Line", "Aux", "Dock Mic", "Video", "TV Tuner", "FM",
        };

        /// <summary>Whether the endpoint's card mutes it. It throws for an
        /// endpoint on no card, a card that is gone and a card with no such
        /// switch, where PadForge's catches read no answer.</summary>
        internal static bool Muted(MMDevice device)
        {
            if (device.CardId == null) throw new NotSupportedException(device.FriendlyName + " is on no card.");
            bool capture = device.DataFlow == DataFlow.Capture, any = false;
            Check(snd_mixer_open(out IntPtr mixer, 0), device);
            try
            {
                Check(snd_mixer_attach(mixer, "hw:CARD=" + device.CardId), device);
                Check(snd_mixer_selem_register(mixer, IntPtr.Zero, IntPtr.Zero), device);
                Check(snd_mixer_load(mixer), device);
                foreach (IntPtr elem in Port(mixer, capture))
                {
                    if (!HasSwitch(elem, capture)) continue;
                    if (Off(elem, capture)) return true;
                    any = true;
                }
            }
            finally
            {
                snd_mixer_close(mixer);
            }
            return any ? false : throw new NotSupportedException(device.FriendlyName + " has no mute switch.");
        }

        /// <summary>The elements of the port PulseAudio would take first. A
        /// port is there when the card has its element with a switch or a
        /// volume in the direction (alsa-mixer.c 1552-1610). A USB
        /// device may name its switch itself (sound/usb/mixer.c 1785-1804 at
        /// raspberrypi-linux c9052a6), so with no element of a known name the
        /// card's only switch in the direction counts. A playback switch on an
        /// input does not: it turns the microphone's own sound on in the
        /// headphones, and what plays goes past it.</summary>
        private static List<IntPtr> Port(IntPtr mixer, bool capture)
        {
            var known = new Dictionary<string, IntPtr>(StringComparer.Ordinal);
            var switches = new List<IntPtr>();
            for (IntPtr elem = snd_mixer_first_elem(mixer); elem != IntPtr.Zero; elem = snd_mixer_elem_next(elem))
            {
                string name = Alsa.Text(snd_mixer_selem_get_name(elem));
                if (Has(elem, capture) && snd_mixer_selem_get_index(elem) == 0) known.TryAdd(name, elem);
                if (HasSwitch(elem, capture) && (capture || (!Has(elem, true) && Array.IndexOf(s_inputs, name) < 0))) switches.Add(elem);
            }
            var port = new List<IntPtr>();
            foreach (string name in capture ? s_everyInput : s_everyOutput)
                if (known.TryGetValue(name, out IntPtr elem)) port.Add(elem);
            foreach (string name in capture ? s_inputs : s_outputs)
                if (known.TryGetValue(name, out IntPtr elem))
                {
                    port.Add(elem);
                    break;
                }
            return port.Count == 0 && switches.Count == 1 ? switches : port;
        }

        /// <summary>Whether the element has a switch of its own in the
        /// direction. A capture switch that picks the card's one source is not
        /// one (simple_none.c 1625-1648 and 779-783): it is off for each input
        /// but the one in use, and nothing is muted by it.</summary>
        private static bool HasSwitch(IntPtr elem, bool capture)
            => capture ? snd_mixer_selem_has_capture_switch(elem) != 0 && snd_mixer_selem_has_capture_switch_exclusive(elem) == 0
                : snd_mixer_selem_has_playback_switch(elem) != 0;

        private static bool Has(IntPtr elem, bool capture)
            => HasSwitch(elem, capture)
                || (capture ? snd_mixer_selem_has_capture_volume(elem) : snd_mixer_selem_has_playback_volume(elem)) != 0;

        /// <summary>Whether one of the switch's channels is off
        /// (alsa-mixer.c 1015-1040). A channel that does not read is passed
        /// over, as there.</summary>
        private static bool Off(IntPtr elem, bool capture)
        {
            for (int channel = 0; channel <= LastChannel; channel++)
            {
                int on;
                if (capture ? snd_mixer_selem_has_capture_channel(elem, channel) != 0
                            && snd_mixer_selem_get_capture_switch(elem, channel, out on) >= 0 && on == 0
                        : snd_mixer_selem_has_playback_channel(elem, channel) != 0
                            && snd_mixer_selem_get_playback_switch(elem, channel, out on) >= 0 && on == 0)
                    return true;
            }
            return false;
        }

        private static void Check(int err, MMDevice device)
        {
            if (err < 0) throw new IOException("ALSA could not read the mixer of " + device.FriendlyName + ": " + Alsa.Error(err));
        }

        private const string Lib = "libasound.so.2";
        private const int LastChannel = 31; // SND_MIXER_SCHN_LAST, mixer.h 197

        // mixer.h 102-125, 229-253 and 265-266.
        [DllImport(Lib)] private static extern int snd_mixer_open(out IntPtr mixer, int mode);
        [DllImport(Lib)] private static extern int snd_mixer_close(IntPtr mixer);
        [DllImport(Lib)] private static extern int snd_mixer_attach(IntPtr mixer, [MarshalAs(UnmanagedType.LPUTF8Str)] string name);
        [DllImport(Lib)] private static extern int snd_mixer_selem_register(IntPtr mixer, IntPtr options, IntPtr mixerClass);
        [DllImport(Lib)] private static extern int snd_mixer_load(IntPtr mixer);
        [DllImport(Lib)] private static extern IntPtr snd_mixer_first_elem(IntPtr mixer);
        [DllImport(Lib)] private static extern IntPtr snd_mixer_elem_next(IntPtr elem);
        [DllImport(Lib)] private static extern IntPtr snd_mixer_selem_get_name(IntPtr elem);
        [DllImport(Lib)] private static extern uint snd_mixer_selem_get_index(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_playback_volume(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_capture_volume(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_playback_switch(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_capture_switch(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_capture_switch_exclusive(IntPtr elem);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_playback_channel(IntPtr elem, int channel);
        [DllImport(Lib)] private static extern int snd_mixer_selem_has_capture_channel(IntPtr elem, int channel);
        [DllImport(Lib)] private static extern int snd_mixer_selem_get_playback_switch(IntPtr elem, int channel, out int on);
        [DllImport(Lib)] private static extern int snd_mixer_selem_get_capture_switch(IntPtr elem, int channel, out int on);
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

    /// <summary>Windows' endpoint notices, for the clients PadForge registers:
    /// the microphone rows (InputManager.Step1.UpdateDevices.cs 2965-3008), the
    /// kept endpoint names (AudioMuteService.cs 198-205) and the bass detector,
    /// which starts its capture again on a new default (AudioBassDetector.cs
    /// 417-442). The device watch says when a card came or went, and the list
    /// before and after says which endpoints did. Each is a change of state, as
    /// Windows reports a device it has seen before: to Active, or to NotPresent
    /// for one whose adapter was removed. A new default is reported for the
    /// three roles, with no ID when no endpoint is left. The clients are called
    /// on the watch's thread with no lock held, as Windows calls them on a
    /// thread of its own.</summary>
    internal static class EndpointNotices
    {
        // S_OK is 0. The failures are those Wine's enumerator gives for no
        // client and for one it does not hold (dlls/mmdevapi/devenum.c
        // 1413-1468 at 2df1ee2).
        private const int EFail = unchecked((int)0x80004005), EPointer = unchecked((int)0x80004003),
            ENotFound = unchecked((int)0x80070490);

        private static readonly Role[] s_roles = { Role.Console, Role.Multimedia, Role.Communications };
        private static readonly object s_gate = new();
        private static readonly List<IMMNotificationClient> s_clients = new();
        private static bool s_watched;

        // The endpoints and the two defaults as the clients know them. The
        // watch's thread alone uses them.
        private static List<MMDevice> s_known = new();
        private static readonly string[] s_defaults = new string[2];

        /// <summary>Fails while nothing watches the cards, since a client that
        /// is never called would stop PadForge's own reading.</summary>
        internal static int Register(IMMNotificationClient client)
        {
            if (client == null) return EPointer;
            lock (s_gate)
            {
                if (!s_watched) return EFail;
                s_clients.Add(client);
                return 0;
            }
        }

        internal static int Unregister(IMMNotificationClient client)
        {
            if (client == null) return EPointer;
            lock (s_gate) return s_clients.Remove(client) ? 0 : ENotFound;
        }

        /// <summary>The watch hears every card from here on. What is there now
        /// raises nothing.</summary>
        internal static void Begin()
        {
            s_known = AlsaEndpoints.List();
            for (int i = 0; i < s_defaults.Length; i++) s_defaults[i] = AlsaEndpoints.Default(i == 1)?.ID;
            lock (s_gate) s_watched = true;
        }

        internal static void End()
        {
            lock (s_gate) s_watched = false;
        }

        /// <summary>Raises what changed since the last look.
        /// <paramref name="removed"/> is the number of a card that went, or -1.
        /// Its endpoints are reported gone even where the list has them again,
        /// since a card that came straight back is a new device and what played
        /// on the old one has ended.</summary>
        internal static void Look(int removed)
        {
            var now = AlsaEndpoints.List();
            var gone = s_known.FindAll(k => k.Card == removed || !now.Exists(n => n.ID == k.ID));
            var came = now.FindAll(n => gone.Exists(g => g.ID == n.ID) || !s_known.Exists(k => k.ID == n.ID));
            s_known = now;
            foreach (var d in gone) Raise(c => c.OnDeviceStateChanged(d.ID, DeviceState.NotPresent));
            foreach (var d in came) Raise(c => c.OnDeviceStateChanged(d.ID, DeviceState.Active));
            for (int i = 0; i < s_defaults.Length; i++)
            {
                string id = AlsaEndpoints.Default(i == 1)?.ID;
                if (id == s_defaults[i] && !gone.Exists(g => g.ID == id)) continue;
                s_defaults[i] = id;
                DataFlow flow = i == 1 ? DataFlow.Capture : DataFlow.Render;
                foreach (Role role in s_roles) Raise(c => c.OnDefaultDeviceChanged(flow, role, id));
            }
        }

        private static void Raise(Action<IMMNotificationClient> notice)
        {
            IMMNotificationClient[] clients;
            lock (s_gate) clients = s_clients.ToArray();
            foreach (var client in clients)
            {
                try { notice(client); }
                catch (Exception e) { PadForge.Engine.SdlDiagLog.WriteLine("AUDIO endpoint notice failed: " + e.GetType().Name); }
            }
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
                                    capture ? DataFlow.Capture : DataFlow.Render, pcm, card, id, device,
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
                        "default", -1, null, 0, null);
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

namespace BoxModel
{
    /// <summary>The box's endpoint notices, for CoreCheck --cards, which sees
    /// NAudio's enumerator as well and could not tell the two apart
    /// (CS0433).</summary>
    internal static class BoxCards
    {
        internal static int Register(IMMNotificationClient client) => new MMDeviceEnumerator().RegisterEndpointNotificationCallback(client);

        internal static int Unregister(IMMNotificationClient client) => new MMDeviceEnumerator().UnregisterEndpointNotificationCallback(client);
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
