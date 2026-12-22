// CoreCheck --midi: the box's MIDI input (model/BoxMidiInput.cs) from bytes to
// PadForge's own device. Each case is a run of MIDI bytes as a cable carries
// them. alsa-lib's parser turns them into sequencer events
// (snd_midi_event_encode, src/seq/seq_midi_event.c, the library's copy of the
// parser the kernel reads a raw MIDI device with), the box turns each event
// into words, and PadForge's MidiInputDevice takes the words as it takes them
// from Windows. Each case prints the words and says whether the device then
// holds what the bytes meant. It needs no MIDI device and no sequencer, only
// libasound.
//
// CoreCheck --midi --live SECONDS [NAME]: the backend itself, as PadForge's
// MIDI sweep uses it. It prints the devices the backend lists, each time the
// backend says they changed and at the start, opens each one whose name has
// NAME in it, or every one, and prints every message with the time. It ends
// after SECONDS.
//
// CoreCheck --midi --loop: the backend against a sequencer client this check
// makes, as bluetoothd makes one for a Bluetooth LE device (BlueZ
// profiles/midi/midi.c 270-420): listed by its name, opened, heard, gone, and
// back under the same id. It needs the board's sequencer.
//
// CoreCheck --midi --out: a MIDI slot's messages on their way to the computer,
// through PadForge's own controller and the box's endpoint, with a stand-in for
// the bridge's end of the socket. It removes the slot with a note held, edits
// its layout with a note held, stops reading, and takes the bridge away, and
// each time the computer has to end with every note let go.
using System.IO;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using BoxModel;
using PadForge.Common.Input;

static class MidiCheck
{
    const string Lib = "libasound.so.2";

    // alsa-lib include/seq_midi_event.h 59 and seq.h 571.
    [DllImport(Lib)] static extern nint snd_midi_event_encode(IntPtr coder, byte[] bytes, nint count, IntPtr ev);
    [DllImport(Lib)] static extern int snd_seq_event_output_direct(IntPtr seq, IntPtr ev);

    static int s_failed;

    internal static int Run(string[] args)
    {
        PadForge.Engine.SdlDiagLog.Attach((_, line) => { if (line != null) Console.WriteLine(line); });
        if (args.Contains("--live")) return Live(args);
        if (args.Contains("--loop")) return Loop();
        if (args.Contains("--out")) return Out();
        Bytes();
        Console.WriteLine("RESULT " + (s_failed == 0 ? "every case passed" : s_failed + " cases failed"));
        return s_failed == 0 ? 0 : 1;
    }

    static void Bytes()
    {
        Case("a note on", "90 3C 64", d => Note(d, 60), "20903C64");
        Case("a note off by its own status", "90 3C 64 80 3C 40", d => !Note(d, 60), "20903C64 20803C40");
        Case("a note off by velocity 0", "90 3C 64 90 3C 00", d => !Note(d, 60), "20903C64 20903C00");
        Case("another channel's note", "9F 00 01", d => Note(d, 0), "209F0001");
        Case("running status", "90 3C 64 40 64 43 64", d => Note(d, 60) && Note(d, 64) && Note(d, 67), "20903C64 20904064 20904364");
        Case("running status with velocity 0", "90 3C 64 40 64 3C 00", d => !Note(d, 60) && Note(d, 64), "20903C64 20904064 20903C00");
        Case("a clock inside a note", "90 F8 3C FE 64", d => Note(d, 60), "20903C64");
        Case("a clock inside running status", "90 3C 64 F8 40 F8 64", d => Note(d, 60) && Note(d, 64), "20903C64 20904064");
        Case("a controller", "B0 07 64", d => Cc(d, 7) == 100, "20B00764");
        Case("a controller by running status", "B0 07 64 07 65 0A 01", d => Cc(d, 7) == 101 && Cc(d, 10) == 1, "20B00764 20B00765 20B00A01");
        Case("pitch bend at rest", "E0 00 40", d => Bend(d) == 8192 * 65535 / 16383, "20E00040");
        Case("pitch bend at the top", "E0 7F 7F", d => Bend(d) == 65535, "20E07F7F");
        Case("pitch bend at the bottom", "E0 00 00", d => Bend(d) == 0, "20E00000");
        Case("pitch bend's low bits", "E3 01 40", d => Bend(d) == 8193 * 65535 / 16383, "20E30140");
        Case("channel pressure", "90 3C 64 D0 55", d => Note(d, 60), "20903C64 20D05500");
        Case("program change", "90 3C 64 C2 05", d => Note(d, 60), "20903C64 20C20500");
        Case("key pressure", "90 3C 64 A0 3C 20", d => Note(d, 60), "20903C64 20A03C20");
        Case("program change by running status", "C0 05 06 90 3C 64", d => Note(d, 60), "20C00500 20C00600 20903C64");
        Case("system exclusive between notes", "90 3C 64 F0 7E 00 09 01 F7 90 40 64", d => Note(d, 60) && Note(d, 64), "20903C64 20904064");
        Case("a clock inside system exclusive", "F0 7E F8 01 F7 90 40 64", d => Note(d, 64), "20904064");
        Case("song position and select", "F2 01 02 F3 05 90 40 64", d => Note(d, 64), "20904064");
        Case("data bytes with no status", "3C 64 90 40 64", d => Note(d, 64) && !Note(d, 60), "20904064");
        Case("all notes off", "90 3C 64 90 40 64 B0 7B 00", d => !Note(d, 60) && !Note(d, 64), "20903C64 20904064 20B07B00");
        Case("an encoder's turn", "B0 10 41", d => d.GetCurrentState().Midi.CcUp[16], "20B01041");

        // An event another program can send that a cable never makes: a 14-bit
        // controller, and a parameter by its number. The box hands PadForge
        // the controllers they are made of, as alsa-lib writes them to a
        // cable (seq_midi_event.c, extra_decode_ctrl14 and extra_decode_xrpn).
        Event("a 14-bit controller", 14, 7, (100 << 7) | 5, d => Cc(d, 7) == 100 && Cc(d, 39) == 5, "20B00764 20B02705");
        Event("a registered parameter", 16, 1, (2 << 7) | 3, d => Cc(d, 6) == 2 && Cc(d, 38) == 3, "20B06500 20B06401 20B00602 20B02603");
    }

    static bool Note(MidiInputDevice d, int note) => d.GetCurrentState().Midi.Notes[note];
    static int Cc(MidiInputDevice d, int cc) => d.GetCurrentState().Midi.Cc[cc];
    static int Bend(MidiInputDevice d) => d.GetCurrentState().Midi.PitchBend;

    /// <summary>One case: the bytes through the parser, the box and
    /// PadForge's device, at once and then one at a time, as a slow cable
    /// brings them.</summary>
    static void Case(string what, string hex, Func<MidiInputDevice, bool> holds, string wanted)
    {
        byte[] bytes = Convert.FromHexString(hex.Replace(" ", ""));
        foreach (bool slow in new[] { false, true })
        {
            var device = new MidiInputDevice("check", "Check");
            var said = new List<string>();
            BoxMidiInput.snd_midi_event_new(256, out IntPtr parser);
            BoxMidiInput.snd_midi_event_new(0, out IntPtr coder);
            BoxMidiInput.snd_midi_event_no_status(coder, 1);
            IntPtr ev = Marshal.AllocHGlobal(64);
            for (int at = 0; at < bytes.Length;)
            {
                byte[] rest = slow ? new[] { bytes[at] } : bytes[at..];
                for (int i = 0; i < 64; i++) Marshal.WriteByte(ev, i, 0);
                nint took = snd_midi_event_encode(parser, rest, rest.Length, ev);
                if (took <= 0) break;
                at += (int)took;
                // SND_SEQ_EVENT_NONE, no whole message yet (seq_event.h 184).
                if (Marshal.ReadByte(ev) != 255) Hand(coder, ev, device, said);
            }
            Marshal.FreeHGlobal(ev);
            BoxMidiInput.snd_midi_event_free(coder);
            BoxMidiInput.snd_midi_event_free(parser);
            Tell(what + (slow ? ", a byte at a time" : ""), said, wanted, holds(device));
        }
    }

    /// <summary>One controller event as another program's client sends
    /// it: the type, the channel at 16, the parameter at 20 and the value at
    /// 24 (seq_event.h 250-256 and 328-340).</summary>
    static void Event(string what, byte type, int param, int value, Func<MidiInputDevice, bool> holds, string wanted)
    {
        var device = new MidiInputDevice("check", "Check");
        var said = new List<string>();
        BoxMidiInput.snd_midi_event_new(0, out IntPtr coder);
        BoxMidiInput.snd_midi_event_no_status(coder, 1);
        IntPtr ev = Marshal.AllocHGlobal(64);
        for (int i = 0; i < 64; i++) Marshal.WriteByte(ev, i, 0);
        Marshal.WriteByte(ev, type);
        Marshal.WriteInt32(ev, 20, param);
        Marshal.WriteInt32(ev, 24, value);
        Hand(coder, ev, device, said);
        Marshal.FreeHGlobal(ev);
        BoxMidiInput.snd_midi_event_free(coder);
        Tell(what, said, wanted, holds(device));
    }

    static void Hand(IntPtr coder, IntPtr ev, MidiInputDevice device, List<string> said)
    {
        var words = new uint[4];
        int count = BoxMidiInput.Words(coder, ev, new byte[16], words);
        for (int i = 0; i < count; i++)
        {
            said.Add(words[i].ToString("X8"));
            device.OnUmp(words[i], 0);
        }
    }

    static void Tell(string what, List<string> said, string wanted, bool holds)
    {
        string got = string.Join(' ', said);
        bool passed = holds && got == wanted;
        if (!passed) s_failed++;
        Console.WriteLine((passed ? "PASS " : "FAIL ") + what + ": " + (got.Length == 0 ? "no message" : got)
            + (got == wanted ? "" : ", wanted " + wanted) + (holds ? "" : ", and PadForge's device does not hold it"));
    }

    static int Live(string[] args)
    {
        int at = Array.IndexOf(args, "--live");
        int seconds = at + 1 < args.Length && int.TryParse(args[at + 1], out int s) ? s : 10;
        string only = at + 2 < args.Length ? args[at + 2] : null;
        IMidiBackend backend = new BoxMidiBackend();
        Console.WriteLine("START " + backend.Start());
        var changed = new AutoResetEvent(true);
        Console.WriteLine("WATCH " + backend.WatchEndpoints(() => changed.Set()));
        using var session = backend.CreateInputSession("PadForge MIDI Input");
        var open = new Dictionary<string, IMidiInputConnection>();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        string last = null;
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            changed.WaitOne(200);
            var list = backend.EnumerateNormalEndpoints();
            string now = string.Join(", ", list.Select(e => "\"" + e.Name + "\" " + e.Id));
            if (now != last) Console.WriteLine(clock.Elapsed.TotalSeconds.ToString("F3") + " DEVICES " + (now.Length == 0 ? "none" : now));
            last = now;
            foreach (string id in open.Keys.Where(k => !list.Exists(e => e.Id == k)).ToList())
            {
                Console.WriteLine(clock.Elapsed.TotalSeconds.ToString("F3") + " GONE " + id);
                open[id].Detach();
                open[id].Disconnect();
                open.Remove(id);
            }
            foreach (var (id, name) in list)
            {
                if (open.ContainsKey(id) || (only != null && !name.Contains(only, StringComparison.Ordinal))) continue;
                var connection = session.CreateConnection(id, (word, _) =>
                    Console.WriteLine(clock.Elapsed.TotalSeconds.ToString("F3") + " HEARD \"" + name + "\" " + word.ToString("X8")));
                if (connection.Open()) open[id] = connection;
                Console.WriteLine(clock.Elapsed.TotalSeconds.ToString("F3") + " OPEN \"" + name + "\" " + open.ContainsKey(id));
            }
        }
        session.Dispose();
        backend.Stop(false);
        Console.WriteLine("RESULT ended");
        return 0;
    }

    /// <summary>A sequencer client of this check's own that plays, as
    /// bluetoothd's does for a Bluetooth LE device.</summary>
    sealed class Player : IDisposable
    {
        readonly IntPtr _seq, _parser, _ev = Marshal.AllocHGlobal(64);
        readonly int _port;
        internal readonly bool Ready;

        internal Player(string name, uint more = 0)
        {
            if (BoxMidiInput.snd_seq_open(out _seq, "default", 3, BoxMidiInput.NonBlock) < 0) return;
            BoxMidiInput.snd_seq_set_client_name(_seq, name);
            _port = AddPort(name + " Bluetooth", more);
            Ready = _port >= 0 && BoxMidiInput.snd_midi_event_new(256, out _parser) >= 0;
        }

        /// <summary>A port, one for each cable of a device. The type is
        /// SND_SEQ_PORT_TYPE_HARDWARE, 0x10000 (seq.h 290).</summary>
        internal int AddPort(string name, uint more = 0)
            => BoxMidiInput.snd_seq_create_simple_port(_seq, name, BoxMidiInput.CapRead | BoxMidiInput.CapSubsRead
                | BoxMidiInput.CapWrite | BoxMidiInput.CapSubsWrite | more, BoxMidiInput.TypeMidiGeneric | 1u << 16);

        /// <summary>Sends to whoever is subscribed, at once: snd_seq_ev_set_source,
        /// set_subs and set_direct (seqmid.h 101-137), with 254 the
        /// subscribers, 253 an unknown port and 253 no queue (seq.h 75-76
        /// and 452).</summary>
        internal void Play(string hex, int port = -1)
        {
            byte[] bytes = Convert.FromHexString(hex.Replace(" ", ""));
            for (int at = 0; at < bytes.Length;)
            {
                for (int i = 0; i < 64; i++) Marshal.WriteByte(_ev, i, 0);
                nint took = snd_midi_event_encode(_parser, bytes[at..], bytes.Length - at, _ev);
                if (took <= 0) return;
                at += (int)took;
                if (Marshal.ReadByte(_ev) == 255) continue;
                Marshal.WriteByte(_ev, 3, 253);
                Marshal.WriteByte(_ev, 13, (byte)(port < 0 ? _port : port));
                Marshal.WriteByte(_ev, 14, 254);
                Marshal.WriteByte(_ev, 15, 253);
                snd_seq_event_output_direct(_seq, _ev);
            }
        }

        public void Dispose()
        {
            if (_seq != IntPtr.Zero) BoxMidiInput.snd_seq_close(_seq);
            if (_parser != IntPtr.Zero) BoxMidiInput.snd_midi_event_free(_parser);
            Marshal.FreeHGlobal(_ev);
        }
    }

    static int Loop()
    {
        const string Name = "Check Keys";
        IMidiBackend backend = new BoxMidiBackend();
        Want("the backend starts", backend.Start());
        int changes = 0;
        Want("the watch reports", backend.WatchEndpoints(() => Interlocked.Increment(ref changes)) && backend.EndpointsWatched);
        List<string> Ids() => backend.EnumerateNormalEndpoints().Where(e => e.Name == Name).Select(e => e.Id).ToList();
        Console.WriteLine("LISTED " + string.Join(", ", backend.EnumerateNormalEndpoints().Select(e => "\"" + e.Name + "\"")));
        Want("neither System nor Midi Through is listed",
            !backend.EnumerateNormalEndpoints().Exists(e => e.Name is "System" or "Midi Through" or "PadForge"));
        Want("the check's device is not there yet", Ids().Count == 0);

        var player = new Player(Name);
        Want("the check's device is made", player.Ready);
        Want("the watch heard it come", Until(() => Volatile.Read(ref changes) > 0));
        string id = Ids().FirstOrDefault();
        Want("it is listed by its name", id != null);
        Want("the watch's own list agrees", backend.WatchedNormalEndpointIds()?.Contains(id) == true);

        using var session = backend.CreateInputSession("PadForge MIDI Input");
        var device = new MidiInputDevice(id, Name);
        var one = session.CreateConnection(id, device.OnUmp);
        Want("it opens", one.Open());
        player.Play("90 3C 64");
        Want("a note is heard", Until(() => Note(device, 60)));
        player.Play("B0 07 20 E0 00 00");
        Want("a controller and the pitch bend are heard", Until(() => Cc(device, 7) == 32 && Bend(device) == 0));

        // Two readers of one device, as PadForge has for a moment when it
        // opens a device again: the first one's end leaves the second alone.
        var second = new MidiInputDevice(id, Name);
        var two = session.CreateConnection(id, second.OnUmp);
        Want("a second connection opens", two.Open());
        one.Detach();
        one.Disconnect();
        player.Play("90 40 64");
        Want("the second still hears after the first is gone", Until(() => Note(second, 64)));
        Want("the first hears nothing after its end", !Note(device, 64));

        // Unplugged and plugged in again between two of PadForge's sweeps.
        int before = Volatile.Read(ref changes);
        player.Dispose();
        player = new Player(Name);
        Want("the watch heard it go and come", Until(() => Volatile.Read(ref changes) > before));
        Want("its id stays off the list while PadForge holds the old connection", Until(() => Ids().Count == 0));
        before = Volatile.Read(ref changes);
        two.Detach();
        two.Disconnect();
        Want("letting go of it says the list changed", Volatile.Read(ref changes) > before);
        Want("it is listed again under the same id", Ids().Contains(id));
        var third = session.CreateConnection(id, second.OnUmp);
        Want("it opens again", third.Open());
        player.Play("90 48 64");
        Want("a note is heard again", Until(() => Note(second, 72)));

        // The same, with the box behind on its reading: the device comes back
        // under the same client number and is opened before the box has read
        // that it left. A message of another device holds the reader.
        using (var busy = new Player("Check Busy"))
        using (var held = new ManualResetEventSlim())
        using (var go = new ManualResetEventSlim())
        {
            string busyId = null;
            Until(() => (busyId = backend.EnumerateNormalEndpoints().Find(e => e.Name == "Check Busy").Id) != null);
            var block = session.CreateConnection(busyId, (_, _) => { held.Set(); go.Wait(5000); });
            block.Open();
            busy.Play("90 3C 64");
            Want("the reader is held", held.Wait(2000));
            player.Dispose();
            player = new Player(Name);
            third.Detach();
            third.Disconnect();
            var early = session.CreateConnection(id, second.OnUmp);
            Want("it opens before its leaving is read", early.Open());
            go.Set();
            Want("it goes off the list once its leaving is read", Until(() => !Ids().Contains(id)));
            early.Detach();
            early.Disconnect();
            Want("it opens after that", session.CreateConnection(id, second.OnUmp).Open());
            player.Play("90 4A 64");
            Want("a note is heard after that", Until(() => Note(second, 74)));

            // More messages than the kernel keeps for a held reader. It drops
            // them all, and a device that came can be among them.
            held.Reset();
            go.Reset();
            busy.Play("90 3C 64");
            held.Wait(2000);
            for (int i = 0; i < 2200; i++) busy.Play("B0 07 40");
            before = Volatile.Read(ref changes);
            go.Set();
            Want("messages the kernel dropped ask for the list again", Until(() => Volatile.Read(ref changes) > before));
            player.Play("90 4B 64");
            Want("a note is heard after them", Until(() => Note(second, 75)));
            block.Disconnect();
        }
        Until(() => !backend.EnumerateNormalEndpoints().Exists(e => e.Name == "Check Busy"));

        // A device with several cables gets its ports one after another, and
        // PadForge opens it once.
        int cable = player.AddPort(Name + " Port 2");
        Want("a port that comes after the device was opened is heard", cable > 0 && Until(() =>
        {
            player.Play("90 4C 64", cable);
            return Note(second, 76);
        }));
        player.Play("90 4E 64");
        Want("and the first port still is", Until(() => Note(second, 78)));

        // A port nobody may connect to, and one that only plays.
        using (var closed = new Player("Check Closed", BoxMidiInput.CapNoExport))
            Want("a port not open to others is not listed", !backend.EnumerateNormalEndpoints().Exists(e => e.Name == "Check Closed"));
        using (var twin = new Player(Name))
        {
            string other = Ids().FirstOrDefault(i => i != id);
            Want("a second device of the same name has an id of its own", Ids().Count == 2 && other != null);
            player.Dispose();
            Want("it keeps that id when the first one leaves", Until(() => Ids().SequenceEqual(new[] { other })));
        }
        Want("it leaves the list", Until(() => Ids().Count == 0));
        session.Dispose();
        backend.Stop(false);
        Want("a stopped backend lists nothing", backend.EnumerateNormalEndpoints().Count == 0 && !backend.EndpointsWatched);
        Want("it starts again", backend.Start());
        backend.Stop(false);
        Console.WriteLine("RESULT " + (s_failed == 0 ? "every case passed" : s_failed + " cases failed"));
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>The box's port with a computer on it: the bridge's end of the
    /// endpoint's socket, which hands on up to 64 bytes at a time
    /// (usbip-gadget.c, midi_member and midi_next).</summary>
    sealed class Computer : IBoxGadget
    {
        readonly List<string> _heard = new();
        string _path;
        Socket _bridge;
        Thread _reader;
        volatile bool _running;

        /// <summary>Whether a program on the computer reads the
        /// device.</summary>
        internal volatile bool Reads = true;

        /// <summary>How long the bridge takes to wake for a message, as on a
        /// busy board.</summary>
        internal volatile int LateMs;

        /// <summary>How long the computer's program takes to read what came.
        /// What it has not read when the device goes is lost to it.</summary>
        internal volatile int BlockMs;

        public int Ports => 1;

        public void Plug(int port, string socketPath, BoxDeviceInfo device)
        {
            _path = socketPath["midi:".Length..];
            Start();
        }

        public void Unplug(int port) => End();

        internal void Start()
        {
            _bridge = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            _bridge.Connect(new UnixDomainSocketEndPoint(_path));
            _running = true;
            _reader = new Thread(Serve) { IsBackground = true };
            _reader.Start();
        }

        /// <summary>Stops the bridge. What it has not read yet is
        /// lost.</summary>
        internal void End()
        {
            if (!_running) return;
            _running = false;
            _reader.Join();
            _bridge.Dispose();
        }

        void Serve()
        {
            var bytes = new byte[64];
            while (_running)
            {
                if (!Reads) { Thread.Sleep(2); continue; }
                if (!_bridge.Poll(20_000, SelectMode.SelectRead)) continue;
                if (LateMs > 0) Thread.Sleep(LateMs);
                if (!_running) return;
                int n = _bridge.Receive(bytes);
                if (n == 0) return;
                for (long until = Environment.TickCount64 + BlockMs; Environment.TickCount64 < until; Thread.Sleep(1))
                    if (!_running) return;
                lock (_heard)
                    for (int i = 0; i + 4 <= n; i += 4) _heard.Add(Convert.ToHexString(bytes, i + 1, 3));
            }
        }

        internal int Count { get { lock (_heard) return _heard.Count; } }

        /// <summary>The last message whose hex starts with one of
        /// <paramref name="starts"/>.</summary>
        internal string Last(params string[] starts)
        {
            lock (_heard) return _heard.FindLast(m => starts.Any(s => m.StartsWith(s, StringComparison.Ordinal)));
        }
    }

    static int Out()
    {
        string folder = Directory.CreateTempSubdirectory("midi-check").FullName;
        var computer = new Computer();
        BoxPorts.Gadget = computer;
        BoxPorts.SocketDirectory = folder;
        MidiVirtualController.UseBackendFactoryForTest(() => new BoxMidiBackend());
        Want("PadForge has a MIDI API", MidiVirtualController.IsAvailable());

        // Channel 1, controllers 1 and 2, notes 60 to 62, velocity 100.
        var state = PadForge.Engine.MidiRawState.Create(2, 3);
        MidiVirtualController Slot(int firstCc = 1)
        {
            state.Clear();
            var slot = new MidiVirtualController(0, 0, 1);
            slot.ApplyLayout(0, firstCc, 2, 60, 3, 100);
            slot.Connect();
            return slot;
        }
        // The polling thread submits the state at every pass.
        void Poll(MidiVirtualController slot, int ms)
        {
            for (long until = Environment.TickCount64 + ms; Environment.TickCount64 < until; Thread.Sleep(1)) slot.SubmitMidiRawState(state);
        }
        bool Hears(MidiVirtualController slot, string message, params string[] of) => Until(() =>
        {
            slot.SubmitMidiRawState(state);
            return computer.Last(of) == message;
        });
        void Remove(MidiVirtualController slot)
        {
            slot.MarkClosing();
            slot.Disconnect();
            slot.Dispose();
        }

        var pad = Slot();
        state.Notes[0] = true;
        Want("a press is a Note On", Hears(pad, "903C64", "903C", "803C"));
        state.Notes[0] = false;
        Want("a release is a Note Off", Hears(pad, "803C00", "903C", "803C"));
        state.CcValues[0] = 127;
        Want("an axis is a controller", Hears(pad, "B0017F", "B001"));

        state.Notes[1] = true;
        Hears(pad, "903D64", "903D", "803D");
        pad.ApplyLayout(4, 1, 2, 60, 3, 100);
        Poll(pad, 100);
        Want("a layout edit with a note held lets it go on the channel it was on", computer.Last("903D", "803D") == "803D00");
        Remove(pad);

        int Lost(Action<int> slow, params int[] times)
        {
            int lost = 0;
            foreach (int ms in times)
            {
                slow(ms);
                pad = Slot();
                state.Notes[2] = true;
                Hears(pad, "903E64", "903E", "803E");
                Remove(pad);
                if (computer.Last("903E", "803E") != "803E00") lost++;
            }
            slow(0);
            return lost;
        }
        int late = Lost(ms => computer.LateMs = ms, 0, 5, 20, 60);
        Want("a slot removed with a note held lets it go, however late the bridge wakes, lost " + late + " of 4", late == 0);
        int blocks = Lost(ms => computer.BlockMs = ms, 10, 20, 40, 80);
        Want("and on a program that reads once for each block of sound, lost " + blocks + " of 4", blocks == 0);

        pad = Slot(64);
        state.CcValues[0] = 127;
        Hears(pad, "B0407F", "B040");
        Remove(pad);
        Want("a slot removed with the sustain on turns it off", computer.Last("B040") == "B04000");

        // No program on the computer reads the device. The socket fills with
        // the notes held, and they are let go after that.
        pad = Slot();
        Poll(pad, 20);
        computer.Reads = false;
        for (int i = 0; i < 700; i++)
        {
            state.CcValues[0] = (byte)(i % 128);
            state.Notes[0] = state.Notes[1] = state.Notes[2] = i > 100;
            Poll(pad, 1);
        }
        state.Clear();
        state.CcValues[0] = 33;
        Poll(pad, 2500);
        computer.Reads = true;
        Poll(pad, 1500);
        Want("a computer that reads again hears each note let go, last " + computer.Last("903C", "803C") + " "
            + computer.Last("903D", "803D") + " " + computer.Last("903E", "803E"),
            computer.Last("903C", "803C") == "803C00" && computer.Last("903D", "803D") == "803D00" && computer.Last("903E", "803E") == "803E00");
        Want("and the controller's value as it is, last " + computer.Last("B001"), computer.Last("B001") == "B00121");

        // The bridge starts again when another device joins the port, and a
        // note is let go while it is away.
        state.Notes[0] = true;
        Hears(pad, "903C64", "903C", "803C");
        computer.End();
        state.Notes[0] = false;
        Poll(pad, 1500);
        computer.Start();
        Want("a note let go while the bridge is away is let go when it is back", Hears(pad, "803C00", "903C", "803C"));

        // A removal cannot wait for a computer that has stopped reading.
        state.Notes[0] = true;
        Hears(pad, "903C64", "903C", "803C");
        computer.Reads = false;
        for (int i = 0; i < 400; i++)
        {
            state.CcValues[0] = (byte)(i % 128);
            Poll(pad, 1);
        }
        long began = Environment.TickCount64;
        Remove(pad);
        long took = Environment.TickCount64 - began;
        Want("a slot removed while nothing reads is gone in " + took + " ms", took < 5000);
        MidiVirtualController.UseBackendFactoryForTest(null);
        Directory.Delete(folder, true);
        Console.WriteLine("RESULT " + (s_failed == 0 ? "every case passed" : s_failed + " cases failed"));
        return s_failed == 0 ? 0 : 1;
    }

    static void Want(string what, bool so)
    {
        if (!so) s_failed++;
        Console.WriteLine((so ? "PASS " : "FAIL ") + what);
    }

    static bool Until(Func<bool> so)
    {
        for (int i = 0; i < 200; i++)
        {
            if (so()) return true;
            Thread.Sleep(10);
        }
        return so();
    }
}
