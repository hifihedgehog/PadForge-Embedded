using System.IO;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using PadForge.Common.Input;

namespace BoxModel
{
    /// <summary>PadForge's MIDI on the box. PadForge reaches its MIDI
    /// endpoints through an IMidiBackend (MidiBackend.cs 50), and on Windows
    /// that is Windows MIDI Services, which the box lacks. This backend's
    /// virtual endpoint is a USB MIDI 1.0 function on the box's port, which
    /// the gadget bridge serves itself (usbip-gadget.c, midi_member). Windows 11
    /// and Linux need nothing installed for it: their own class drivers take
    /// it (usbmidi2.inf, and sound/usb/card.c 287-289 at c9052a6). Its input
    /// endpoints are the MIDI devices plugged into the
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
            => BoxMidiEndpoint.Open(deviceName, CableRoom.MidiKey(padIndex));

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
    /// tud_midi_stream_write packs them).</summary>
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

        /// <summary>What the function puts on the port.</summary>
        internal static readonly BoxDeviceInfo OnCable = new("midi", null, "Midi", 0xBEEF, 0xF100, false, null, Configuration);

        /// <summary>How long a message waits for the ones before it to leave,
        /// or for the bridge to come back. A Windows MIDI Services send waits
        /// as long once its ring is full, and PadForge sends from a thread of
        /// its own for that reason (MidiVirtualController.cs, "The send
        /// worker").</summary>
        private const int RoomWaitMs = 1000;

        /// <summary>How long the close waits for the bridge to take what was
        /// sent. It takes a message as it comes, so the wait runs out only
        /// where the computer has stopped reading.</summary>
        private const int LeaveWaitMs = 250;

        /// <summary>How long the device stays on the computer after its last
        /// message. A program there gets nothing more of a device that has
        /// gone, what it had not read included (sound/core/init.c 424-428 and
        /// 527 at raspberrypi-linux c9052a6), and a music program reads once
        /// for each block of sound it makes, 85 ms for one of 4096
        /// samples.</summary>
        private const int ReadWaitMs = 100;

        private readonly IBoxGadget _gadget;
        private readonly int _port;
        private readonly object _lock = new();
        private Socket _listener, _client;
        private bool _closed;
        private long _sentAt;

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
            HIDMaestro.PortDevice.PlugForBox(_port, _gadget, "midi:" + path, OnCable with { BusId = name });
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
                // A program on Linux reads the device only while it has the
                // port open (sound/usb/midi.c, substream_open), and what the
                // socket holds by then it gets in one burst. The kernel
                // raises this to its smallest buffer, room for six messages,
                // and Send refuses the rest as it does for a full one.
                c.SendBufferSize = 1;
                Socket old;
                lock (_lock)
                {
                    if (_closed) { c.Dispose(); return; }
                    old = _client;
                    _client = c;
                    Monitor.PulseAll(_lock);
                }
                old?.Dispose();
            }
        }

        /// <summary>Hands one message to the bridge and says whether it was
        /// taken, as IMidiVirtualEndpoint.Send has it (MidiBackend.cs). It is
        /// not while the computer reads nothing and the socket has filled, or
        /// while no bridge runs. PadForge sends a Note Off or a controller's
        /// value again after that
        /// (MidiVirtualController.Refused).</summary>
        public bool Send(Midi1Status status, int channel, int data1, int data2)
        {
            byte code = (byte)status;
            var packet = new[] { code, (byte)((code << 4) | (channel & 0x0F)), (byte)(data1 & 0x7F), (byte)(data2 & 0x7F) };
            long until = Environment.TickCount64 + RoomWaitMs;
            while (true)
            {
                Socket c;
                lock (_lock)
                {
                    for (long left; _client == null && !_closed && (left = until - Environment.TickCount64) > 0;)
                        Monitor.Wait(_lock, (int)left);
                    c = _client;
                }
                if (c == null) return false;
                try
                {
                    c.Send(packet, 0, packet.Length, SocketFlags.None, out SocketError error);
                    if (error == SocketError.Success)
                    {
                        Volatile.Write(ref _sentAt, Environment.TickCount64);
                        return true;
                    }
                    if (error == SocketError.WouldBlock)
                    {
                        long left = until - Environment.TickCount64;
                        if (left <= 0) return false;
                        c.Poll((int)left * 1000, SelectMode.SelectWrite);
                        continue;
                    }
                }
                catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
                // The bridge ended. The next one connects again.
                lock (_lock) if (ReferenceEquals(_client, c)) _client = null;
                c.Dispose();
            }
        }

        /// <summary>Waits for the bridge to take what the socket still holds,
        /// and then for a program on the computer to read it, so a Note Off
        /// sent at the end is heard before the device goes. The kernel counts
        /// a message against the sender until it is read (af_unix.c,
        /// unix_outq_len).</summary>
        private void LetLeave(Socket client)
        {
            long last = Volatile.Read(ref _sentAt);
            try
            {
                for (long until = Environment.TickCount64 + LeaveWaitMs; Environment.TickCount64 < until; last = Environment.TickCount64)
                {
                    if (ioctl(client.SafeHandle, SIOCOUTQ, out int waiting) < 0 || waiting == 0) break;
                    Thread.Sleep(1);
                }
            }
            catch (ObjectDisposedException) { return; }
            long left = last + ReadWaitMs - Environment.TickCount64;
            if (left > 0) Thread.Sleep((int)left);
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
                Monitor.PulseAll(_lock);
            }
            if (client != null) LetLeave(client);
            try { _gadget.Unplug(_port); } catch (Exception) { }
            listener?.Dispose();
            client?.Dispose();
            HIDMaestro.PortDevice.ReleaseForBox(_port);
        }

        // include/uapi/linux/sockios.h 27 and asm-generic/ioctls.h 36.
        private const nuint SIOCOUTQ = 0x5411;

        [DllImport("libc", SetLastError = true)]
        private static extern int ioctl(SafeSocketHandle socket, nuint request, out int value);
    }
}
