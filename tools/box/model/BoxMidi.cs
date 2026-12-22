using System.IO;
using System.Net.Sockets;
using PadForge.Common.Input;

namespace BoxModel
{
    /// <summary>PadForge's MIDI on the box. PadForge reaches its MIDI
    /// endpoints through an IMidiBackend (MidiBackend.cs 50), and on Windows
    /// that is Windows MIDI Services, which the box lacks. This backend's
    /// virtual endpoint is a USB MIDI 1.0 function on the box's port, which
    /// the gadget bridge serves itself (usbip-gadget.c, midi_member): a host
    /// needs nothing installed for it.
    /// Its input endpoints are the MIDI devices plugged into the
    /// box or paired with it, through the ALSA sequencer
    /// (<see cref="BoxMidiInput"/>). BoxCore installs it through PadForge's
    /// backend seam (MidiVirtualController.UseBackendFactoryForTest).
    ///
    /// <para>It starts with either half: a box with no USB device port still
    /// reads MIDI devices, and one whose kernel has no sequencer still
    /// presents a MIDI slot.</para></summary>
    internal sealed class BoxMidiBackend : IMidiBackend
    {
        private readonly BoxMidiInput _input = new();

        public MidiApiKind Kind => MidiApiKind.InBox;

        public bool Start()
        {
            bool reads = _input.Start();
            return BoxPorts.Gadget != null || reads;
        }

        public void Stop(bool skipDispose) => _input.Stop();

        public IMidiVirtualEndpoint CreateVirtualEndpoint(string deviceName, string uniqueId, int padIndex)
            => BoxMidiEndpoint.Open(deviceName, uniqueId);

        public IMidiInputSession CreateInputSession(string name) => _input.CreateSession();

        public List<(string Id, string Name)> EnumerateNormalEndpoints() => _input.Endpoints();

        public bool WatchEndpoints(Action changed) => _input.Watch(changed);

        public bool EndpointsWatched => _input.Watching;

        public List<string> WatchedNormalEndpointIds()
            => _input.Watching ? _input.Endpoints().ConvertAll(e => e.Id) : null;
    }

    /// <summary>A MIDI slot's endpoint: a port of the box, a socket the
    /// bridge connects to, and the bridge's MIDI function on the computer.
    /// Send writes one USB-MIDI 1.0 event packet: the code index number,
    /// which for a channel message is its status nibble, then the status
    /// byte and the two data bytes (USB MIDI 1.0, section 4, as TinyUSB's
    /// tud_midi_stream_write packs them). A packet the computer is not
    /// reading is dropped, as on a cable nobody listens to.</summary>
    internal sealed class BoxMidiEndpoint : IMidiVirtualEndpoint
    {
        /// <summary>The bridge's MIDI configuration descriptor (usbip-gadget.c
        /// midi_config), for the port's check of what shares it.</summary>
        internal static readonly byte[] Configuration =
        {
            9, 2, 101, 0, 2, 1, 0, 0x80, 50,
            9, 4, 0, 0, 0, 1, 1, 0, 0,
            9, 0x24, 1, 0x00, 0x01, 9, 0, 1, 1,
            9, 4, 1, 0, 2, 1, 3, 0, 0,
            7, 0x24, 1, 0x00, 0x01, 65, 0,
            6, 0x24, 2, 1, 1, 0,
            6, 0x24, 2, 2, 2, 0,
            9, 0x24, 3, 1, 3, 1, 2, 1, 0,
            9, 0x24, 3, 2, 4, 1, 1, 1, 0,
            9, 5, 0x01, 2, 64, 0, 0, 0, 0,
            5, 0x25, 1, 1, 1,
            9, 5, 0x81, 2, 64, 0, 0, 0, 0,
            5, 0x25, 1, 1, 3,
        };

        private readonly IBoxGadget _gadget;
        private readonly int _port;
        private readonly object _lock = new();
        private Socket _listener, _client;
        private bool _closed;

        private BoxMidiEndpoint(IBoxGadget gadget, int port)
        {
            _gadget = gadget;
            _port = port;
        }

        public static BoxMidiEndpoint Open(string name, string key)
        {
            var gadget = BoxPorts.Gadget ?? throw new InvalidOperationException(BoxPorts.NoPortMessage);
            int port = HIDMaestro.PortDevice.TakeForBox(gadget.Ports, key);
            var endpoint = new BoxMidiEndpoint(gadget, port);
            try
            {
                endpoint.Plug(string.IsNullOrWhiteSpace(name) ? "MIDI" : name);
                return endpoint;
            }
            catch
            {
                endpoint.CloseSession();
                throw;
            }
        }

        private void Plug(string name)
        {
            string path = Path.Combine(BoxPorts.SocketDirectory, "padforge-midi-" + _port + ".sock");
            File.Delete(path);
            var listener = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            listener.Bind(new UnixDomainSocketEndPoint(path));
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            listener.Listen(4);
            lock (_lock) _listener = listener;
            new Thread(() => AcceptLoop(listener)) { IsBackground = true, Name = "BoxMidiAccept" }.Start();
            // The bridge's argument is midi:PATH,NAME: the socket here, the
            // name in the bus ID's place (BoxGadget.StartLocked).
            _gadget.Plug(_port, "midi:" + path, new BoxDeviceInfo("midi", null, "Midi", 0xBEEF, 0xF100, false,
                name, Configuration));
        }

        /// <summary>Takes each connection the bridge makes: a bridge that
        /// starts again for another port's plug connects again.</summary>
        private void AcceptLoop(Socket listener)
        {
            while (true)
            {
                Socket c;
                try { c = listener.Accept(); }
                catch (Exception) { return; }
                c.Blocking = false;
                Socket old;
                lock (_lock)
                {
                    if (_closed) { c.Dispose(); return; }
                    old = _client;
                    _client = c;
                }
                old?.Dispose();
            }
        }

        public bool Send(Midi1Status status, int channel, int data1, int data2)
        {
            byte code = (byte)status;
            var packet = new[] { code, (byte)((code << 4) | (channel & 0x0F)), (byte)(data1 & 0x7F), (byte)(data2 & 0x7F) };
            Socket c;
            lock (_lock) c = _client;
            if (c == null) return true;
            try
            {
                c.Send(packet);
            }
            catch (SocketException e) when (e.SocketErrorCode == SocketError.WouldBlock) { }
            catch (Exception)
            {
                lock (_lock) if (ReferenceEquals(_client, c)) _client = null;
            }
            return true;
        }

        public bool Lost => false;

        public void DisconnectConnection() => CloseSession();

        public void CloseSession()
        {
            Socket listener, client;
            lock (_lock)
            {
                if (_closed) return;
                _closed = true;
                listener = _listener;
                client = _client;
                _listener = _client = null;
            }
            try { _gadget.Unplug(_port); } catch (Exception) { }
            listener?.Dispose();
            client?.Dispose();
            HIDMaestro.PortDevice.ReleaseForBox(_port);
        }
    }
}
