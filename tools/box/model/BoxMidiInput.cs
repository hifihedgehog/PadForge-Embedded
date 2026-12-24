// PadForge's MIDI input on the box: the input half of its MIDI backend
// (MidiBackend.cs 50-107 and 143-168 at bb59658c8) over the ALSA sequencer. Windows MIDI
// Services gives PadForge one endpoint for each MIDI device, lets any number
// of programs open it, and reports each endpoint that comes, goes or is
// renamed. The sequencer is the same kind of thing: a client for each device
// with a port for each of its cables, open to any number of programs, and an
// announcement for each client and port that comes, goes or changes.
//
// The kernel's part (raspberrypi-linux c9052a6). snd-seq-midi makes one
// client for a sound card with raw MIDI, named after the card, whose name is
// the USB device's product string (sound/core/seq/seq_midi.c 355-370,
// sound/usb/card.c, usb_audio_make_shortname). It reads the card's bytes with
// the kernel's own parser, which keeps running status and lets a real-time
// byte through in the middle of a message (seq_midi_event.c 170-233), and
// sends each whole message to the ports subscribed to it. A subscription
// opens the raw node, so it is refused while another program holds that node
// itself (seq_midi.c 198-230). bluetoothd makes a client of its own for a
// Bluetooth LE MIDI device, which has no raw node at all (BlueZ ed0f6f1b9,
// profiles/midi/midi.c 270-420). So the sequencer has every device, and raw
// nodes would miss the Bluetooth ones.
//
// The library's part (alsa-lib 81d70a2). One handle has one port, the watch,
// the list and every subscription. The reader is RtMidi's (RtMidi ae843cb,
// RtMidi.cpp 2316-2540): poll on the handle and on a control descriptor, read
// until nothing is left, and turn each event back into MIDI bytes with
// snd_midi_event_decode. Its bytes go through PadForge's own reading of a
// short message (MidiBackendLegacy.ShortMessageToUmp) to the callback PadForge
// gave (MidiInputDevice.OnUmp).
using System.IO;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using PadForge.Common.Input;
using PadForge.Engine;
using Alsa = NAudio.Wave.Alsa;

namespace BoxModel
{
    /// <summary>The MIDI devices plugged into the box, for
    /// <see cref="BoxMidiBackend"/>. Every call on the sequencer's handle but
    /// the reader's own is made under one lock. The reader takes no
    /// lock.</summary>
    internal sealed class BoxMidiInput
    {
        /// <summary>One device the sequencer has now: its client's number,
        /// the id PadForge keeps it by, and its name.</summary>
        private readonly record struct Device(int Client, string Id, string Name);

        /// <summary>A client's number is one byte in an event
        /// (seq_event.h, snd_seq_addr_t).</summary>
        private const int MaxClients = 256;

        private readonly object _lock = new();
        private readonly List<Connection> _connections = new();
        private readonly Dictionary<int, HashSet<int>> _ports = new();
        private readonly Connection[][] _routes = new Connection[MaxClients][];
        private readonly HashSet<string> _said = new();
        private readonly Dictionary<string, long> _closedSince = new();
        private readonly Dictionary<int, (string Base, string Id)> _given = new();
        private IntPtr _seq, _coder;
        private int _client = -1, _port = -1, _control = -1;
        private Thread _reader;
        private bool _stopped;
        private volatile bool _watching, _ended;
        private volatile Action _changed;

        // ---- The backend's calls ----

        /// <summary>Opens the sequencer, which loads its kernel module on the
        /// first open. False on a box whose kernel has none.</summary>
        internal bool Start()
        {
            lock (_lock)
            {
                _stopped = false;
                return Opened();
            }
        }

        internal void Stop()
        {
            lock (_lock)
            {
                _stopped = true;
                Close();
            }
        }

        /// <summary>Whether the sequencer's announcements are being
        /// read. The polling thread asks.</summary>
        internal bool Watching => _watching;

        internal bool Watch(Action changed)
        {
            _changed = changed;
            lock (_lock) return !_stopped && Opened() && _watching;
        }

        /// <summary>The MIDI devices PadForge can open now, with their
        /// names.</summary>
        internal List<(string Id, string Name)> Endpoints()
        {
            lock (_lock)
            {
                var list = new List<(string Id, string Name)>();
                if (_stopped || !Opened()) return list;
                foreach (var device in Walk())
                {
                    // A connection that lost its device hears nothing more,
                    // and PadForge opens an id once. Left out until PadForge
                    // lets the connection go, the device is taken offline by
                    // PadForge's own removal, which releases what it held,
                    // and then opened again (InputManager.Step1's MIDI
                    // sweep). Without this a device unplugged and plugged in
                    // again between two sweeps would stay deaf.
                    if (_connections.Exists(c => c.Lost && SameId(c.Id, device.Id))) continue;
                    list.Add((device.Id, device.Name));
                }
                return list;
            }
        }

        internal IMidiInputSession CreateSession() => new Session(this);

        // ---- The handle ----

        /// <summary>Whether the handle is open, which this makes it when it
        /// is not.</summary>
        private bool Opened()
        {
            if (_seq != IntPtr.Zero)
            {
                if (!_ended) return true;
                // The reader stopped on an error. Its handle goes, and a new
                // one starts over.
                Close();
            }
            IntPtr seq = IntPtr.Zero, coder = IntPtr.Zero;
            int control = -1;
            string failed;
            try
            {
                // The library prints each failed open on the standard error
                // stream until the box's quiet handler is set.
                RuntimeHelpers.RunClassConstructor(typeof(Alsa).TypeHandle);
                failed = OpenHandle(out seq, out coder, out control);
            }
            catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException) { failed = e.Message; }
            if (failed != null)
            {
                Free(seq, coder, control);
                Say("closed", "the sequencer did not open: " + failed);
                return false;
            }
            _said.Remove("closed");
            _seq = seq;
            _coder = coder;
            _control = control;
            _ended = false;
            // The announcements come from the system client's own port
            // (seq.h 80 and 240). Without them PadForge asks for the list
            // every 15 s (InputManager.Step1, the MIDI query's gate).
            int err = snd_seq_connect_from(seq, _port, ClientSystem, PortAnnounce);
            if (err < 0) Say("announce", "the sequencer's announcements were refused: " + Alsa.Error(err));
            _watching = err >= 0;
            _reader = new Thread(() => Read(seq, coder, control)) { IsBackground = true, Name = "midi input" };
            _reader.Start();
            return true;
        }

        private string OpenHandle(out IntPtr seq, out IntPtr coder, out int control)
        {
            coder = IntPtr.Zero;
            control = -1;
            int err = snd_seq_open(out seq, "default", OpenInput, NonBlock);
            if (err < 0)
            {
                seq = IntPtr.Zero;
                return Alsa.Error(err);
            }
            snd_seq_set_client_name(seq, "PadForge");
            _client = snd_seq_client_id(seq);
            // The kernel keeps 200 events for a program that has not read
            // them yet, and drops the whole lot at the next one
            // (seq_kernel.h 34, seq_clientmgr.c 410-415). 2000 is its limit
            // (seq_kernel.h 31), which a busy control surface needs seconds
            // to fill.
            snd_seq_set_client_pool_input(seq, 2000);
            // The kernel delivers only to a port that may be written, and
            // NO_EXPORT keeps other programs from connecting anything to it,
            // as RtMidi's port has it (RtMidi.cpp 2143-2144).
            _port = snd_seq_create_simple_port(seq, "PadForge MIDI Input", CapWrite | CapSubsWrite | CapNoExport,
                TypeMidiGeneric | TypeApplication);
            if (_port < 0) return Alsa.Error(_port);
            err = snd_midi_event_new(0, out coder);
            if (err < 0)
            {
                coder = IntPtr.Zero;
                return Alsa.Error(err);
            }
            // Each message carries its own status byte.
            snd_midi_event_no_status(coder, 1);
            control = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
            return control < 0 ? "eventfd failed with " + Marshal.GetLastPInvokeError() : null;
        }

        /// <summary>Ends the reader and closes the handle. Each connection
        /// still open is lost.</summary>
        private void Close()
        {
            if (_seq == IntPtr.Zero) return;
            _watching = false;
            ulong one = 1;
            write(_control, ref one, sizeof(ulong));
            // The reader waits for nothing but its own descriptors and holds
            // no lock, so it ends at once. The handle is closed only after it.
            if (_reader.Join(2000)) Free(_seq, _coder, _control);
            else Say("stuck", "the sequencer's reader did not end, so its handle stays open");
            _reader = null;
            _seq = _coder = IntPtr.Zero;
            _control = _client = _port = -1;
            foreach (var c in _connections) c.Lost = true;
            _ports.Clear();
            for (int n = 0; n < MaxClients; n++) Volatile.Write(ref _routes[n], null);
        }

        private static void Free(IntPtr seq, IntPtr coder, int control)
        {
            if (coder != IntPtr.Zero) snd_midi_event_free(coder);
            if (seq != IntPtr.Zero) snd_seq_close(seq);
            if (control >= 0) close(control);
        }

        // ---- The list ----

        /// <summary>The sequencer's clients that are MIDI devices to read
        /// from. A client of the kernel with no card is the sequencer's own,
        /// System or Midi Through (seq_system.c, seq_dummy.c 175). A client
        /// with no port to read is a device that only plays, or one whose
        /// ports are still coming, which are announced.</summary>
        private List<Device> Walk()
        {
            var found = new List<Device>();
            IntPtr client = IntPtr.Zero, port = IntPtr.Zero;
            try
            {
                if (snd_seq_client_info_malloc(out client) < 0 || snd_seq_port_info_malloc(out port) < 0) return found;
                var closed = new HashSet<string>();
                snd_seq_client_info_set_client(client, -1);
                while (snd_seq_query_next_client(_seq, client) >= 0)
                {
                    int number = snd_seq_client_info_get_client(client);
                    int card = snd_seq_client_info_get_card(client);
                    bool kernel = snd_seq_client_info_get_type(client) == KernelClient;
                    if (number == _client || (kernel && card < 0) || Readable(number, port).Count == 0) continue;
                    string name = Alsa.Text(snd_seq_client_info_get_name(client));
                    if (string.IsNullOrWhiteSpace(name)) name = "MIDI Endpoint";
                    if (card >= 0 && Own(card))
                    {
                        Say("own " + name, "leaves out \"" + name + "\", the MIDI device this box presents");
                        continue;
                    }
                    string id = card >= 0 ? IdOfCard(card) : "seq-" + Short(name);
                    if (card >= 0 && Closed(card, id, name)) closed.Add(id);
                    else found.Add(new Device(number, id, name));
                }
                // A card that left while it was closed starts over when it
                // comes back.
                foreach (string id in _closedSince.Keys.Except(closed).ToArray()) _closedSince.Remove(id);
                // Two devices can come to one id: two of one model whose
                // maker gives each the same serial number, or two Bluetooth
                // ones of one name. The second gets a number, and each keeps
                // what it has while it stays, also when the other leaves.
                foreach (int gone in _given.Keys.Where(n => !found.Exists(d => d.Client == n && d.Id == _given[n].Base)).ToArray()) _given.Remove(gone);
                for (int i = 0; i < found.Count; i++)
                {
                    var (number, first, name) = found[i];
                    if (!_given.TryGetValue(number, out var given))
                    {
                        string id = first;
                        for (int n = 2; _given.Values.Any(g => SameId(g.Id, id)); n++) id = first + "-" + n;
                        _given[number] = given = (first, id);
                    }
                    found[i] = new Device(number, given.Id, name);
                }
            }
            finally
            {
                if (client != IntPtr.Zero) snd_seq_client_info_free(client);
                if (port != IntPtr.Zero) snd_seq_port_info_free(port);
            }
            return found;
        }

        /// <summary>The ports of a client whose messages another program may
        /// read. A MIDI 2.0 device has a port for the whole device beside one
        /// for each of its groups, which carry the same messages, and marks a
        /// group it does not use inactive (seq_ump_client.c 183-216 and
        /// 293-346).</summary>
        private List<int> Readable(int client, IntPtr info)
        {
            var ports = new List<int>();
            snd_seq_port_info_set_client(info, client);
            snd_seq_port_info_set_port(info, -1);
            while (snd_seq_query_next_port(_seq, info) >= 0)
            {
                uint caps = snd_seq_port_info_get_capability(info);
                if ((caps & (CapRead | CapSubsRead)) == (CapRead | CapSubsRead)
                    && (caps & (CapNoExport | CapInactive | CapUmpEndpoint)) == 0)
                    ports.Add(snd_seq_port_info_get_port(info));
            }
            return ports;
        }

        /// <summary>Whether a card is the box's own MIDI device. It shows up
        /// as a card where the box's port is wired to the board's own USB
        /// host, and reading it would feed the box's output back into
        /// it.</summary>
        private static bool Own(int card)
            => BoxGadget.OwnHost is string host && FolderOf(card) is string folder
               && folder.StartsWith(host + "/", StringComparison.Ordinal);

        /// <summary>Whether a card's nodes are closed to this program. The
        /// sequencer plays every card to every program that may open the
        /// sequencer, so a card whose own nodes are not this program's to
        /// open is left alone here. A card that has just come is closed until
        /// udev has set its nodes, which nothing on the sequencer announces,
        /// so the list is asked for again each second for the first
        /// five.</summary>
        private bool Closed(int card, string id, string name)
        {
            if (access("/dev/snd/controlC" + card, R_OK | W_OK) == 0) return false;
            long now = Environment.TickCount64;
            if (!_closedSince.TryGetValue(id, out long since)) _closedSince[id] = since = now;
            if (now - since < 5000) Task.Delay(1000).ContinueWith(_ => _changed?.Invoke(), TaskScheduler.Default);
            else Say("closed " + id, "leaves out \"" + name + "\", whose card is not open to this program");
            return true;
        }

        private static string FolderOf(int card)
        {
            try { return Directory.ResolveLinkTarget("/sys/class/sound/card" + card, true)?.FullName; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        /// <summary>The id PadForge keeps a card's device by, the same after
        /// a restart and a replug, while client and card numbers go to
        /// whoever comes next. Windows keeps a USB device by its IDs with its
        /// serial number, or with its place on the bus when it has none. The
        /// id shows on the Devices page, so a serial number goes into it as a
        /// hash.</summary>
        private static string IdOfCard(int card)
        {
            string folder = FolderOf(card);
            for (string dir = folder; dir != null && dir.Length > "/sys".Length; dir = Path.GetDirectoryName(dir))
            {
                string vendor = Line(dir + "/idVendor");
                if (vendor == null) continue;
                string which = Line(dir + "/serial");
                if (string.IsNullOrEmpty(which))
                {
                    // The bus's own number can change with the order the
                    // hosts start in, so the place is the host's folder and
                    // the ports below it.
                    int bus = dir.LastIndexOf("/usb", StringComparison.Ordinal);
                    which = (bus < 0 ? dir : dir[..bus]) + " " + Line(dir + "/devpath");
                }
                return "usb-" + vendor + "-" + Line(dir + "/idProduct") + "-" + Short(which);
            }
            return "card-" + (Line("/sys/class/sound/card" + card + "/id") ?? card.ToString());
        }

        private static string Short(string text)
            => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)), 0, 4).ToLowerInvariant();

        private static string Line(string file)
        {
            try { return File.Exists(file) ? File.ReadAllText(file).Trim() : null; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        private static bool SameId(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

        // ---- Connections ----

        private bool Connect(Connection connection)
        {
            lock (_lock)
            {
                if (_stopped || !Opened()) return false;
                var device = Walk().Find(d => SameId(d.Id, connection.Id));
                if (device.Id == null) return false;
                connection.Client = device.Client;
                connection.Lost = false;
                // Set first, so a message that comes with the subscription
                // finds its way.
                _connections.Add(connection);
                Route(device.Client);
                if (Subscribe(device.Client)) return true;
                Drop(connection);
                return false;
            }
        }

        private void Release(Connection connection)
        {
            bool lost;
            lock (_lock)
            {
                if (!_connections.Contains(connection)) return;
                lost = connection.Lost;
                Drop(connection);
            }
            // Its id can be listed again.
            if (lost) _changed?.Invoke();
        }

        /// <summary>Takes a connection off its client, and the box's
        /// subscriptions to that client with the last one. A lost connection
        /// gives them back too. When the box reads late that a client left,
        /// its number can already be the next client's, whose connection then
        /// counts as lost while the kernel still holds its subscriptions, and
        /// it refuses a second one to the same port (seq_ports.c
        /// 503-508).</summary>
        private void Drop(Connection connection)
        {
            _connections.Remove(connection);
            Route(connection.Client);
            if (_connections.Exists(c => c.Client == connection.Client && !c.Lost)) return;
            if (_ports.Remove(connection.Client, out var held) && _seq != IntPtr.Zero)
                foreach (int port in held) snd_seq_disconnect_from(_seq, _port, connection.Client, port);
        }

        /// <summary>Subscribes the box's port to every port of a client it
        /// does not hold yet. False when it holds none.</summary>
        private bool Subscribe(int client)
        {
            // The ports held for a device that has gone belong to its
            // subscriptions, which went with it.
            if (!_ports.TryGetValue(client, out var held) || !_connections.Exists(c => c.Client == client && !c.Lost && c.Subscribed))
                _ports[client] = held = new HashSet<int>();
            if (snd_seq_port_info_malloc(out IntPtr info) < 0) return false;
            try
            {
                foreach (int port in Readable(client, info))
                {
                    if (held.Contains(port)) continue;
                    int err = snd_seq_connect_from(_seq, _port, client, port);
                    if (err >= 0) held.Add(port);
                    else Say("refused " + client + ":" + port + " " + err, "port " + port + " of client " + client + " was refused: " + Alsa.Error(err));
                }
            }
            finally { snd_seq_port_info_free(info); }
            if (held.Count == 0) return false;
            foreach (var c in _connections)
                if (c.Client == client && !c.Lost) c.Subscribed = true;
            return true;
        }

        private void Route(int client)
        {
            var to = _connections.FindAll(c => c.Client == client && !c.Lost);
            Volatile.Write(ref _routes[client], to.Count == 0 ? null : to.ToArray());
        }

        /// <summary>A port that came to a client PadForge has open: a device
        /// with several cables gets its ports one after another, and PadForge
        /// opens it once.</summary>
        private void Extend(int client)
        {
            lock (_lock)
                if (_seq != IntPtr.Zero && _connections.Exists(c => c.Client == client && !c.Lost)) Subscribe(client);
        }

        /// <summary>The input session PadForge keeps its connections in. Its
        /// end ends them, since PadForge lets no connection go on its own
        /// after it (MidiInputDevice.cs, MidiInputRuntime.Disconnect).</summary>
        private sealed class Session : IMidiInputSession
        {
            private readonly BoxMidiInput _owner;
            private readonly List<Connection> _made = new();

            internal Session(BoxMidiInput owner) => _owner = owner;

            public IMidiInputConnection CreateConnection(string endpointId, Action<uint, uint> onWords)
            {
                var connection = new Connection(_owner, endpointId, onWords);
                lock (_made)
                {
                    _made.RemoveAll(c => c.Done);
                    _made.Add(connection);
                }
                return connection;
            }

            public void Dispose()
            {
                Connection[] made;
                lock (_made)
                {
                    made = _made.ToArray();
                    _made.Clear();
                }
                foreach (var connection in made) connection.Disconnect();
            }
        }

        private sealed class Connection : IMidiInputConnection
        {
            private readonly BoxMidiInput _owner;
            private volatile Action<uint, uint> _words;
            internal readonly string Id;
            internal int Client = -1;
            internal bool Subscribed;
            internal volatile bool Lost, Done;

            internal Connection(BoxMidiInput owner, string id, Action<uint, uint> words)
            {
                _owner = owner;
                Id = id;
                _words = words;
            }

            public bool Open() => _owner.Connect(this);

            public void Detach() => _words = null;

            public void Disconnect()
            {
                Done = true;
                _words = null;
                _owner.Release(this);
            }

            internal void Hear(uint word) => _words?.Invoke(word, 0);
        }

        // ---- The reader ----

        private void Read(IntPtr seq, IntPtr coder, int control)
        {
            string ended;
            try { ended = ReadUntilTold(seq, coder, control); }
            catch (Exception e) { ended = e.GetType().Name + ": " + e.Message; }
            if (ended == null) return;
            // PadForge asks for the list again, which closes this handle and
            // opens a new one.
            _watching = false;
            _ended = true;
            SdlDiagLog.WriteLine("MIDIINPUT the sequencer's reader ended: " + ended);
            _changed?.Invoke();
        }

        private string ReadUntilTold(IntPtr seq, IntPtr coder, int control)
        {
            var fds = new PollFd[2];
            fds[0] = new PollFd { Fd = control, Events = POLLIN };
            if (snd_seq_poll_descriptors(seq, ref fds[1], 1, POLLIN) != 1) return "the sequencer gave no descriptor to wait on";
            var bytes = new byte[16];
            var words = new uint[4];
            long overruns = 0;
            while (true)
            {
                fds[0].Revents = fds[1].Revents = 0;
                if (poll(fds, 2, -1) < 0)
                {
                    int error = Marshal.GetLastPInvokeError();
                    if (error == EINTR) continue;
                    return "poll failed with " + error;
                }
                if (fds[0].Revents != 0) return null;
                if ((fds[1].Revents & (POLLERR | POLLHUP | POLLNVAL)) != 0) return "the sequencer closed";
                while (true)
                {
                    int err = snd_seq_event_input(seq, out IntPtr ev);
                    if (err == -EAGAIN) break;
                    if (err == -ENOSPC)
                    {
                        // The kernel dropped what was waiting
                        // (seq_clientmgr.c 410-415), which may have said that
                        // a device came or went.
                        if (overruns++ % 100 == 0) SdlDiagLog.WriteLine("MIDIINPUT messages came faster than the box read them, " + overruns + " times");
                        _changed?.Invoke();
                        continue;
                    }
                    if (err == -EINTR || err == -EINVAL) continue;
                    if (err < 0) return Alsa.Error(err);
                    if (ev != IntPtr.Zero) Take(coder, ev, bytes, words);
                }
            }
        }

        /// <summary>One event. Its first 16 bytes are the type, the flags,
        /// the tag, the queue, 8 bytes of time, and the client and port it
        /// comes from and goes to, and its data follow (seq_event.h
        /// 328-340).</summary>
        private void Take(IntPtr coder, IntPtr ev, byte[] bytes, uint[] words)
        {
            int client = Marshal.ReadByte(ev, 12);
            if (client == ClientSystem)
            {
                Announced(Marshal.ReadByte(ev), Marshal.ReadByte(ev, 16));
                return;
            }
            var to = Volatile.Read(ref _routes[client]);
            if (to == null) return;
            int count = Words(coder, ev, bytes, words);
            for (int i = 0; i < count; i++)
                foreach (var connection in to) connection.Hear(words[i]);
        }

        /// <summary>An event's channel messages as PadForge's words, and how
        /// many there are: one, or for a 14-bit controller or a parameter,
        /// which other programs' clients can send as one event, the
        /// controllers it is made of. A system message has none.</summary>
        internal static int Words(IntPtr coder, IntPtr ev, byte[] bytes, uint[] words)
        {
            if (Marshal.ReadByte(ev) == EventSysex) return 0;
            int length = (int)snd_midi_event_decode(coder, bytes, bytes.Length, ev), count = 0;
            for (int i = 0; i < length;)
            {
                int kind = bytes[i] >> 4;
                if (kind < 0x8 || kind == 0xF) break;
                int size = kind is 0xC or 0xD ? 2 : 3;
                if (i + size > length) break;
                uint word = MidiBackendLegacy.ShortMessageToUmp((uint)(bytes[i] | bytes[i + 1] << 8 | (size == 3 ? bytes[i + 2] << 16 : 0)));
                if (word != 0 && count < words.Length) words[count++] = word;
                i += size;
            }
            return count;
        }

        /// <summary>The system client's word on another client or port
        /// (seq_event.h 125-135, seq_system.c).</summary>
        private void Announced(int type, int client)
        {
            if (type < EventClientStart || type > EventPortChange || client == _client) return;
            var open = Volatile.Read(ref _routes[client]);
            if (open != null)
            {
                if (type == EventClientExit)
                {
                    foreach (var connection in open) connection.Lost = true;
                    Volatile.Write(ref _routes[client], null);
                }
                else if (type is EventPortStart or EventPortChange) Task.Run(() => Extend(client));
            }
            _changed?.Invoke();
        }

        /// <summary>A line for the log, once for each
        /// <paramref name="what"/>, since the list is read again and
        /// again.</summary>
        private void Say(string what, string line)
        {
            if (_said.Count > 200) _said.Clear();
            if (_said.Add(what)) SdlDiagLog.WriteLine("MIDIINPUT " + line);
        }

        // ---- The library ----

        // include/seq.h 59, 65, 80, 135-136, 240 and 243-255.
        internal const int OpenInput = 2, NonBlock = 1, ClientSystem = 0, KernelClient = 2, PortAnnounce = 1;
        internal const uint CapRead = 1 << 0, CapWrite = 1 << 1, CapSubsRead = 1 << 5, CapSubsWrite = 1 << 6,
            CapNoExport = 1 << 7, CapInactive = 1 << 8, CapUmpEndpoint = 1 << 9;
        // include/seq.h 267 and 299.
        internal const uint TypeMidiGeneric = 1 << 1, TypeApplication = 1 << 20;
        // include/seq_event.h 125-135 and 169.
        internal const int EventClientStart = 60, EventClientExit = 61, EventPortStart = 63, EventPortChange = 65, EventSysex = 130;
        // include/uapi/asm-generic/errno-base.h 8, 15, 26 and 32.
        internal const int EINTR = 4, EAGAIN = 11, EINVAL = 22, ENOSPC = 28;
        // include/uapi/asm-generic/poll.h 6 and 9-11, eventfd's flags and
        // access's modes as DeviceWatch.cs and unistd.h have them.
        private const short POLLIN = 0x0001, POLLERR = 0x0008, POLLHUP = 0x0010, POLLNVAL = 0x0020;
        private const int EFD_CLOEXEC = 0x80000, EFD_NONBLOCK = 0x800, R_OK = 4, W_OK = 2;

        [StructLayout(LayoutKind.Sequential)]
        private struct PollFd
        {
            internal int Fd;
            internal short Events;
            internal short Revents;
        }

        private const string Lib = "libasound.so.2";

        // include/seq.h 84-93, 150-190, 306-351 and 572.
        [DllImport(Lib)] internal static extern int snd_seq_open(out IntPtr seq, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, int streams, int mode);
        [DllImport(Lib)] internal static extern int snd_seq_close(IntPtr seq);
        [DllImport(Lib)] private static extern int snd_seq_poll_descriptors(IntPtr seq, ref PollFd fds, uint space, short events);
        [DllImport(Lib)] internal static extern int snd_seq_client_id(IntPtr seq);
        [DllImport(Lib)] private static extern int snd_seq_client_info_malloc(out IntPtr info);
        [DllImport(Lib)] private static extern void snd_seq_client_info_free(IntPtr info);
        [DllImport(Lib)] private static extern void snd_seq_client_info_set_client(IntPtr info, int client);
        [DllImport(Lib)] private static extern int snd_seq_client_info_get_client(IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_client_info_get_type(IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_client_info_get_card(IntPtr info);
        [DllImport(Lib)] private static extern IntPtr snd_seq_client_info_get_name(IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_query_next_client(IntPtr seq, IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_port_info_malloc(out IntPtr info);
        [DllImport(Lib)] private static extern void snd_seq_port_info_free(IntPtr info);
        [DllImport(Lib)] private static extern void snd_seq_port_info_set_client(IntPtr info, int client);
        [DllImport(Lib)] private static extern void snd_seq_port_info_set_port(IntPtr info, int port);
        [DllImport(Lib)] private static extern int snd_seq_port_info_get_port(IntPtr info);
        [DllImport(Lib)] private static extern uint snd_seq_port_info_get_capability(IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_query_next_port(IntPtr seq, IntPtr info);
        [DllImport(Lib)] private static extern int snd_seq_event_input(IntPtr seq, out IntPtr ev);
        // include/seqmid.h 372-394.
        [DllImport(Lib)] internal static extern int snd_seq_create_simple_port(IntPtr seq, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, uint caps, uint type);
        [DllImport(Lib)] private static extern int snd_seq_connect_from(IntPtr seq, int port, int client, int from);
        [DllImport(Lib)] private static extern int snd_seq_disconnect_from(IntPtr seq, int port, int client, int from);
        [DllImport(Lib)] internal static extern int snd_seq_set_client_name(IntPtr seq, [MarshalAs(UnmanagedType.LPUTF8Str)] string name);
        [DllImport(Lib)] private static extern int snd_seq_set_client_pool_input(IntPtr seq, nuint size);
        // include/seq_midi_event.h 51-62.
        [DllImport(Lib)] internal static extern int snd_midi_event_new(nuint size, out IntPtr coder);
        [DllImport(Lib)] internal static extern void snd_midi_event_free(IntPtr coder);
        [DllImport(Lib)] internal static extern void snd_midi_event_no_status(IntPtr coder, int on);
        [DllImport(Lib)] private static extern nint snd_midi_event_decode(IntPtr coder, byte[] buffer, nint count, IntPtr ev);

        [DllImport("libc", SetLastError = true)] private static extern int poll([In, Out] PollFd[] fds, nuint count, int timeout);
        [DllImport("libc", SetLastError = true)] private static extern int eventfd(uint initial, int flags);
        [DllImport("libc", SetLastError = true)] private static extern nint write(int fd, ref ulong value, nuint count);
        [DllImport("libc")] private static extern int access([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int mode);
        [DllImport("libc")] private static extern int close(int fd);
    }
}
