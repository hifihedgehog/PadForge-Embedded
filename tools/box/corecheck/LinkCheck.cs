// CoreCheck --link SDL_LIBRARY [--hidraw-only | --no-bus]: the end of a Bluetooth
// controller's link (model/BoxLink.cs) under PadForge's own callers: the
// idle countdown and Quick Charge (InputManager.UpdateIdleDisconnect), a
// macro's Disconnect Controller step (ExecuteDisconnectControllerAction) and
// the sound's drop of the link behind a wired pad
// (AudioPassthroughService.TryDropStaleBtLinkOnce). The bus is a private
// one, and the check stands in for BlueZ on it (Blue), so each call BlueZ
// gets is recorded and no radio takes part:
//
//   dbus-run-session -- sh -c 'DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS
//       ./CoreCheck --link LIBRARY'
//
// It refuses to run on the board's own bus. The controllers are uhid devices
// the check makes, on bus 5 (Bluetooth) or 3 (USB), with an address in uniq
// as the kernel's Bluetooth HID puts one there (net/bluetooth/hidp/core.c
// 809-810). They carry a vendor's own usage page, which no driver and no
// program takes for a controller, but for the one read through evdev, which
// has a volume key that is never pressed. It needs /dev/uhid, so it runs as
// root. --hidraw-only leaves the evdev one out, which a box that runs on the
// same board would list as a keyboard. PadForge's countdown is called once a millisecond on one thread, as
// its poll thread calls it, and each case prints what BlueZ was asked, the
// longest pass, and whether the poll thread asked anything itself. With
// --no-bus the bus address names nothing, and nothing may be thrown.
//
// CoreCheck --link SDL_LIBRARY --real, with a peer's address on its input,
// asks the board's own BlueZ instead: a computer that holds a link to this
// one stands in for the controller's radio, and each caller ends that link in
// turn. The peer makes it again after each. Then
// the hold of a Low Energy pad runs on the same link.
//
// It prints names, never an address, and fails a case whose log line held
// one.
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.ViewModels;
using Tmds.DBus.Protocol;

static class LinkCheck
{
    const string Classic = "00001124-0000-1000-8000-00805f9b34fb";
    const string LowEnergy = "00001812-0000-1000-8000-00805f9b34fb";
    const string Hci0 = "/org/bluez/hci0", Hci1 = "/org/bluez/hci1";

    /// <summary>A device BlueZ holds.</summary>
    sealed class Record
    {
        public string Name, Adapter = Hci0, Service = Classic;
        public long Address;
        public volatile bool Connected = true, Blocked;
        public bool Down;
        /// <summary>What the device tells of itself (service 0x180A), or null
        /// for a device without that service.</summary>
        public volatile string Firmware;
        public volatile bool Resolved = true;
        public string Path => Adapter + "/dev_" + Spelled(Address, '_').ToUpperInvariant();
    }

    /// <summary>A controller the check made: its uhid device, its node and
    /// PadForge's record of it.</summary>
    sealed class Made
    {
        public string Name;
        public long Address;
        public string Node;
        public FileStream Hold;
        public UserDevice Pad;
        public CustomInputState State;
        public Record Record;
    }

    /// <summary>The stand-in for BlueZ, with the calls the box makes. A
    /// Disconnect is answered after Slow milliseconds, once the link is
    /// gone, as BlueZ answers it (src/device.c 3616-3700 at 5.82).</summary>
    sealed class Blue : IPathMethodHandler
    {
        public readonly List<Record> Records = new();
        readonly List<(string Text, long At)> _calls = new();
        public volatile int Slow;
        public string Path => "/";
        public bool HandlesChildPaths => true;

        public List<(string Text, long At)> Take()
        {
            lock (_calls)
            {
                var got = _calls.ToList();
                _calls.Clear();
                return got;
            }
        }

        void Note(string text)
        {
            lock (_calls) _calls.Add((text, Environment.TickCount64));
        }

        public ValueTask HandleMethodAsync(MethodContext context)
        {
            var q = context.Request;
            string path = q.PathAsString;
            Record at;
            lock (Records) at = Records.FirstOrDefault(r => r.Path == path);
            switch (q.InterfaceAsString + "." + q.MemberAsString)
            {
                case "org.freedesktop.DBus.ObjectManager.GetManagedObjects":
                    Objects(context);
                    break;
                case "org.bluez.Device1.Disconnect" when at != null:
                    Note(at.Name + " Disconnect");
                    context.DisposesAsynchronously = true;
                    _ = Task.Run(async () =>
                    {
                        await Task.Delay(Slow);
                        at.Connected = false;
                        using (context) Empty(context);
                    });
                    break;
                case "org.freedesktop.DBus.Properties.Set" when at != null:
                {
                    var r = q.GetBodyReader();
                    string iface = r.ReadString(), name = r.ReadString();
                    bool on = r.ReadVariantValue().GetBool();
                    Note(at.Name + " " + (iface == "org.bluez.Device1" ? "" : iface + ".") + name + (on ? " on" : " off"));
                    if (name == "Blocked")
                    {
                        at.Blocked = on;
                        if (on) at.Connected = false;
                    }
                    Empty(context);
                    break;
                }
                case "org.bluez.GattCharacteristic1.ReadValue":
                    lock (Records) at = Records.FirstOrDefault(r => path.StartsWith(r.Path + "/", StringComparison.Ordinal));
                    Note((at?.Name ?? "no record") + " ReadValue " + path[^4..]);
                    var bytes = context.CreateReplyWriter("ay");
                    bytes.WriteArray(Encoding.UTF8.GetBytes(at?.Firmware ?? ""));
                    context.Reply(bytes.CreateMessage());
                    bytes.Dispose();
                    break;
                default:
                    Note((at?.Name ?? "no record") + " " + q.MemberAsString);
                    context.ReplyUnknownMethodError();
                    break;
            }
            return default;
        }

        static void Empty(MethodContext context)
        {
            var w = context.CreateReplyWriter(null);
            context.Reply(w.CreateMessage());
            w.Dispose();
        }

        void Objects(MethodContext context)
        {
            var w = context.CreateReplyWriter("a{oa{sa{sv}}}");
            ArrayStart all = w.WriteDictionaryStart();
            foreach (string adapter in new[] { Hci0, Hci1 })
                Entry(ref w, adapter, "org.bluez.Adapter1", new() { ["Powered"] = VariantValue.Bool(true) });
            lock (Records)
                foreach (var d in Records)
                {
                    if (d.Firmware != null)
                    {
                        // The services as BlueZ names them. The maker's name
                        // (0x2A29) stands before the revision (0x2A26).
                        string s = d.Path + "/service0010";
                        Entry(ref w, s, "org.bluez.GattService1", new() { ["UUID"] = VariantValue.String("0000180a-0000-1000-8000-00805f9b34fb") });
                        Entry(ref w, s + "/char0011", "org.bluez.GattCharacteristic1", new() { ["UUID"] = VariantValue.String("00002a29-0000-1000-8000-00805f9b34fb") });
                        Entry(ref w, s + "/char0013", "org.bluez.GattCharacteristic1", new() { ["UUID"] = VariantValue.String("00002a26-0000-1000-8000-00805f9b34fb") });
                    }
                    Entry(ref w, d.Path, "org.bluez.Device1", new()
                    {
                        ["Address"] = VariantValue.String(Spelled(d.Address, ':').ToUpperInvariant()),
                        ["Name"] = VariantValue.String(d.Name),
                        ["Paired"] = VariantValue.Bool(true),
                        ["Trusted"] = VariantValue.Bool(true),
                        ["Blocked"] = VariantValue.Bool(d.Blocked),
                        ["Connected"] = VariantValue.Bool(d.Connected),
                        ["ServicesResolved"] = VariantValue.Bool(d.Resolved),
                        ["UUIDs"] = VariantValue.Array(new[] { d.Service }),
                    });
                }
            w.WriteDictionaryEnd(all);
            context.Reply(w.CreateMessage());
            w.Dispose();
        }

        static void Entry(ref MessageWriter w, string path, string iface, Dictionary<string, VariantValue> properties)
        {
            w.WriteDictionaryEntryStart();
            w.WriteObjectPath(path);
            ArrayStart ifaces = w.WriteDictionaryStart();
            w.WriteDictionaryEntryStart();
            w.WriteString(iface);
            w.WriteDictionary(properties);
            w.WriteDictionaryEnd(ifaces);
        }
    }

    static readonly Blue s_blue = new();
    static readonly List<Made> s_made = new();
    static readonly List<(string Text, bool Pool)> s_lines = new();
    static int s_failed, s_leaks;
    static double s_longest;

    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --link SDL_LIBRARY [--hidraw-only | --no-bus | --real]");
            return 2;
        }
        bool noBus = args.Contains("--no-bus"), real = args.Contains("--real");
        if (noBus) Environment.SetEnvironmentVariable("DBUS_SYSTEM_BUS_ADDRESS", "unix:path=/nonexistent/bus");
        string bus = Environment.GetEnvironmentVariable("DBUS_SYSTEM_BUS_ADDRESS") ?? "";
        if (!real && (bus.Length == 0 || bus.Contains("system_bus_socket")))
        {
            Console.WriteLine("RESULT the check needs a bus of its own in DBUS_SYSTEM_BUS_ADDRESS");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Line);
        SettingsManager.UserDevices ??= new DeviceCollection();
        try
        {
            if (noBus) NoBus();
            else if (real) Real();
            else Cases(!args.Contains("--hidraw-only"));
        }
        finally
        {
            foreach (var m in s_made) m.Hold.Dispose();
        }
        if (s_leaks > 0) Console.WriteLine("FAIL " + s_leaks + " log lines held an address");
        Console.WriteLine("RESULT " + (s_failed + s_leaks == 0 ? "every case passed" : (s_failed + s_leaks) + " failed"));
        return s_failed + s_leaks == 0 ? 0 : 1;
    }

    static void NoBus()
    {
        var a = Make("pad A", 5, 0x02005E000001, false);
        a.Pad.IdleDisconnectSeconds = 1;
        Poll(2.5, null, a);
        Case("no bus at all, an idle pad", "");
    }

    static void Cases(bool withEvdev)
    {
        var a = Make("pad A", 5, 0x02005E000001, false);
        var b = Make("pad B", 5, 0x02005E000002, false);
        var evdev = Make("evdev pad", 5, 0x02005E000003, withEvdev);
        var wired = Make("wired pad", 3, 0x02005E000004, false);
        var unknown = Make("pad with no record", 5, 0x02005E000005, false);
        var down = Make("pad with its link down", 5, 0x02005E000006, false);
        var second = Make("pad on the second adapter", 5, 0x02005E000007, false);
        var le = Make("Low Energy pad", 5, 0x02005E000008, false);

        var read = Hidden(typeof(BluetoothLinkHelper), "ReadHidSerial").Invoke(null, new object[] { a.Node }) as string;
        Check("a node's own serial string is its address", BluetoothLinkHelper.TryParseAddress(read, out long own) && own == a.Address);
        Check("the wired pad is no target", !Target(wired) && Target(a) && Target(evdev) && Target(le));

        Check("HID++ reads the bus of a pad's node", HidppHapticProtocol.IsBluetoothPath(a.Node) && !HidppHapticProtocol.IsBluetoothPath(wired.Node));

        // A pass before the first case, which makes PadForge's statics.
        Poll(0.1, null, a);

        // BlueZ not running: the bus is there and nobody owns its name.
        a.Pad.IdleDisconnectSeconds = 1;
        Poll(2.5, null, a);
        Case("BlueZ not running, an idle pad", "");

        var bus = new DBusConnection(DBusAddress.System!);
        bus.ConnectAsync().AsTask().Wait();
        bus.AddMethodHandler(s_blue);
        bus.RequestNameAsync("org.bluez").Wait();
        foreach (var m in new[] { a, b, evdev, wired, down, second, le })
            s_blue.Records.Add(m.Record = new Record { Name = m.Name, Address = m.Address });
        second.Record.Adapter = Hci1;
        le.Record.Service = LowEnergy;

        // Every kind at once, with a BlueZ that takes 1.5 s to answer.
        s_blue.Slow = 1500;
        down.Record.Down = true;
        Fresh();
        evdev.Pad.SerialNumber = "";
        if (!withEvdev) Console.WriteLine("     the evdev pad is a hidraw one in this run");
        var all = new[] { a, b, evdev, wired, unknown, down, second };
        foreach (var m in all) m.Pad.IdleDisconnectSeconds = 2;
        Poll(4.5, null, all);
        Case("the idle countdown, seven pads at once",
            "evdev pad Disconnect, pad A Disconnect, pad B Disconnect, pad on the second adapter Disconnect");
        s_blue.Slow = 0;

        // A stick moved 2 s into a countdown of 3 s starts it again, so the
        // drop comes 3 s after the stick is let go at 2.5 s, give or take
        // the countdown's own second.
        Fresh();
        a.Pad.IdleDisconnectSeconds = 3;
        long start = Environment.TickCount64;
        Poll(7.5, at => a.State.Axis[0] = at is > 2 and < 2.5 ? 60000 : 32767, a);
        var calls = s_blue.Take();
        Check("a stick moved during the countdown, one drop " + (calls.Count == 1 ? ((calls[0].At - start) / 1000.0).ToString("F1") : "?")
            + " s in, not before 5.5", calls.Count == 1 && calls[0].At - start is >= 5400 and < 7000);
        a.Pad.IdleDisconnectSeconds = 0;

        // Quick Charge on a wall charger: the pad stays on Bluetooth.
        Fresh();
        a.Pad.QuickChargeEnabled = true;
        a.State.BatteryPercent = 50;
        Poll(4, at => a.State.BatteryCharging = at > 1.5, a);
        Case("Quick Charge, power on the Bluetooth pad", "pad A Disconnect");

        // The cable still in after the pad connects again is no new edge.
        Fresh();
        Poll(2.5, null, a);
        Case("Quick Charge, the cable still in", "");

        // A cable into the box: the record moves to the USB path and keeps
        // its address, and the Bluetooth link behind it is the one to drop.
        Fresh();
        string radio = a.Pad.DevicePath;
        Poll(4, at =>
        {
            a.State.BatteryCharging = at > 1.5;
            if (at > 1.5) a.Pad.DevicePath = wired.Node;
        }, a);
        Case("Quick Charge, a cable into the box", "pad A Disconnect");

        // The same edge on a pad that was never on Bluetooth finds no link.
        wired.Record.Down = true;
        Fresh();
        wired.Pad.QuickChargeEnabled = true;
        wired.State.BatteryPercent = 50;
        Poll(3, at => wired.State.BatteryCharging = at > 1.5, wired);
        Case("Quick Charge, a pad that is only wired", "");
        wired.Record.Down = false;
        a.Pad.DevicePath = radio;
        a.Pad.QuickChargeEnabled = false;

        // The Low Energy pad's 30 s.
        Fresh();
        le.Pad.IdleDisconnectSeconds = 1;
        start = Environment.TickCount64;
        Poll(2.5, null, le);
        le.Pad.IdleDisconnectSeconds = 0;
        while (Environment.TickCount64 - start < 36000 && le.Record.Blocked) Thread.Sleep(100);
        Thread.Sleep(200);
        calls = s_blue.Take();
        string got = string.Join(", ", calls.Select(c => c.Text));
        double held = calls.Count == 2 ? (calls[1].At - calls[0].At) / 1000.0 : 0;
        Check("an idle Low Energy pad: " + got + ", held off " + held.ToString("F1") + " s",
            got == "Low Energy pad Blocked on, Low Energy pad Blocked off" && held is > 29.5 and < 31);
        Threads();
        Firmware(le, b, wired);

        // The macro step.
        Fresh();
        Macro(MacroDisconnectTarget.TriggeringDevice, a);
        Case("a macro's step, the triggering pad", "pad A Disconnect");
        Macro(MacroDisconnectTarget.TriggeringDevice, a);
        Case("the same step again at once", "");
        Fresh();
        Macro(MacroDisconnectTarget.TriggeringDevice, wired);
        Case("a macro's step, a wired pad", "");
        Macro(MacroDisconnectTarget.SpecificDevice, b);
        Case("a macro's step, one named pad", "pad B Disconnect");
        Fresh();
        evdev.Pad.IsOnline = false;
        Macro(MacroDisconnectTarget.AllDevices, null);
        Case("a macro's step, all of them, one offline",
            "Low Energy pad Blocked on, pad A Disconnect, pad B Disconnect, pad on the second adapter Disconnect");

        // The hold on the Low Energy pad ends when PadForge stops, on the
        // thread that stops the engine (InputService.cs 2633), as here.
        BluetoothLinkHelper.ReEnablePendingDevNodes();
        Case("PadForge stops inside the 30 s", "Low Energy pad Blocked off", 1);

        // The sound's drop, which runs once for each wired path.
        Fresh();
        a.Pad.DevicePath = wired.Node;
        Sound(a);
        Sound(a);
        Case("the sound's drop behind a wired pad, asked twice", "pad A Disconnect");
        a.Pad.DevicePath = radio;

        bus.Dispose();
    }

    /// <summary>The Firmware line of a controller whose SDL driver gives no
    /// version: a Low Energy one tells its own, and one on another link is
    /// asked nothing (BluetoothFirmwareService).</summary>
    static void Firmware(Made le, Made classic, Made wired)
    {
        uint next = 0x7F000000;
        string Line(Made m, out string calls, Action before = null)
        {
            Fresh();
            before?.Invoke();
            // SDL opens only a device it knows, so the wrapper is filled here.
            var sdl = (SdlDeviceWrapper)RuntimeHelpers.GetUninitializedObject(typeof(SdlDeviceWrapper));
            void Put(string field, object value)
            {
                var at = typeof(SdlDeviceWrapper).GetField(field, BindingFlags.Instance | BindingFlags.NonPublic)
                    ?? typeof(SdlDeviceWrapper).GetField("<" + field + ">k__BackingField", BindingFlags.Instance | BindingFlags.NonPublic);
                at.SetValue(sdl, value);
            }
            foreach (var f in typeof(SdlDeviceWrapper).GetFields(BindingFlags.Instance | BindingFlags.NonPublic))
                if (f.FieldType == typeof(string)) f.SetValue(sdl, "");
            Put(typeof(SdlDeviceWrapper).GetField("_sdlInstanceId", BindingFlags.Instance | BindingFlags.NonPublic) != null ? "_sdlInstanceId" : "SdlInstanceId", next++);
            Put("SdlDevicePath", m.Node);
            var device = new UserDevice { InstanceGuid = Guid.NewGuid(), IsOnline = true };
            device.Device = sdl;
            string line = PadForge.Services.InputService.DossierFirmware(device);
            for (int i = 0; i < 40 && line.Length == 0; i++)
            {
                Thread.Sleep(50);
                line = PadForge.Services.InputService.DossierFirmware(device);
            }
            calls = string.Join(", ", s_blue.Take().Select(c => c.Text));
            return line;
        }
        le.Record.Firmware = "5.23.6.0";
        string got = Line(le, out string calls);
        Check("the Firmware line of a Low Energy pad: " + got + ", BlueZ is asked " + calls, got == "5.23.6.0" && calls == "Low Energy pad ReadValue 0013");
        got = Line(le, out calls, () => le.Record.Resolved = false);
        Check("one whose services BlueZ still reads has none yet: " + got, got == "" && calls == "");
        le.Record.Resolved = true;
        le.Record.Firmware = null;
        got = Line(le, out calls);
        Check("one that tells none has no line: " + got, got == "" && calls == "");
        classic.Record.Firmware = wired.Record.Firmware = "1.0";
        got = Line(wired, out calls);
        Check("a wired pad is asked nothing: " + got, got == "" && calls == "");
        classic.Record.Firmware = wired.Record.Firmware = null;
    }

    // -- A real link --

    static void Real()
    {
        if (!BluetoothLinkHelper.TryParseAddress(Console.ReadLine()?.Trim(), out long peer) || peer == 0)
        {
            Check("the peer's address on the input", false);
            return;
        }
        var pad = Make("pad", 5, peer, false);
        var wired = Make("wired pad", 3, peer, false);
        pad.State.BatteryPercent = 50;
        Poll(0.1, null, pad);

        Ends("a wired pad, its countdown and a macro's step", false, peer, () =>
        {
            wired.Pad.IdleDisconnectSeconds = 1;
            Poll(3.5, null, wired);
            Macro(MacroDisconnectTarget.TriggeringDevice, wired);
        });
        Ends("the idle countdown", true, peer, () =>
        {
            pad.Pad.IdleDisconnectSeconds = 1;
            Poll(2.5, null, pad);
            pad.Pad.IdleDisconnectSeconds = 0;
        });
        Ends("Quick Charge, power on the Bluetooth pad", true, peer, () =>
        {
            pad.Pad.QuickChargeEnabled = true;
            Poll(3, at => pad.State.BatteryCharging = at > 1.5, pad);
        });
        string radio = pad.Pad.DevicePath;
        Ends("Quick Charge, a cable into the box", true, peer, () => Poll(3, at =>
        {
            pad.State.BatteryCharging = at > 1.5;
            if (at > 1.5) pad.Pad.DevicePath = wired.Node;
        }, pad));
        pad.Pad.QuickChargeEnabled = false;
        pad.Pad.DevicePath = radio;
        Ends("a macro's step", true, peer, () => Macro(MacroDisconnectTarget.TriggeringDevice, pad));
        pad.Pad.DevicePath = wired.Node;
        Ends("the sound's drop behind a wired pad", true, peer, () => Sound(pad));
        pad.Pad.DevicePath = radio;
        Hold(peer);
    }

    static bool Up(long peer) => Peer(peer).Any(d => d.Connected);

    static IEnumerable<PairBus.Device> Peer(long peer)
        => PairBus.AllDevices().Where(d => PairBus.Bytes(d.Address) is { } b && unchecked((long)BoxWii.Value(b)) == peer);

    /// <summary>Whether the link comes up within the time.</summary>
    static bool Comes(long peer, double seconds)
    {
        var wait = Stopwatch.StartNew();
        while (!Up(peer) && wait.Elapsed.TotalSeconds < seconds) Thread.Sleep(100);
        return Up(peer);
    }

    /// <summary>The hold of a Low Energy pad, on the peer's classic link:
    /// the link ends at once, the peer cannot make it again while the hold is
    /// on, and it can once the hold is off. BlueZ keeps the record of a
    /// device that was blocked, so the check removes it.</summary>
    static void Hold(long peer)
    {
        if (!Comes(peer, 40))
        {
            Check("the hold | the peer made no link", false);
            return;
        }
        string path = Peer(peer).First().Path;
        try
        {
            bool taken = BoxLink.LocateNode(out uint node, @"BTHLEDEVICE\" + path) == 0 && BoxLink.DisableNode(node) == 0;
            Thread.Sleep(500);
            bool gone = !Up(peer), back = Comes(peer, 15);
            bool freed = BoxLink.EnableNode(node) == 0, up = Comes(peer, 30);
            Check("the hold | the link is " + (gone ? "gone" : "still up") + ", " + (back ? "came back" : "stayed away for 15 s")
                + " under it, and " + (up ? "came back" : "stayed away") + " after it", taken && gone && !back && freed && up);
        }
        finally
        {
            PairBus.Invoke(path.Substring(0, path.LastIndexOf('/')), PairBus.AdapterIface, "RemoveDevice", 10000, "o",
                (ref MessageWriter w) => w.WriteObjectPath(path));
        }
        Check("the peer's record is removed", !Peer(peer).Any());
    }

    /// <summary>One caller against a link that is up: whether the link was
    /// gone within 5 s of it.</summary>
    static void Ends(string name, bool wanted, long peer, Action caller)
    {
        if (!Comes(peer, 40))
        {
            Check(name + " | the peer made no link", false);
            return;
        }
        Fresh();
        caller();
        var wait = Stopwatch.StartNew();
        while (Up(peer) && wait.Elapsed.TotalSeconds < (wanted ? 5 : 1)) Thread.Sleep(20);
        bool up = Up(peer);
        Check(name + " | the link is " + (up ? "still up" : "gone") + " | longest pass " + s_longest.ToString("F1") + " ms", up != wanted);
        Threads();
    }

    // -- The callers --

    /// <summary>Runs the countdown for some pads once a millisecond on a
    /// thread of its own. A change is made before each pass, by the seconds
    /// gone.</summary>
    static void Poll(double seconds, Action<double> change, params Made[] pads)
    {
        s_longest = 0;
        var t = new Thread(() =>
        {
            var clock = Stopwatch.StartNew();
            while (clock.Elapsed.TotalSeconds < seconds)
            {
                change?.Invoke(clock.Elapsed.TotalSeconds);
                long from = Stopwatch.GetTimestamp();
                foreach (var p in pads) InputManager.UpdateIdleDisconnect(p.Pad, p.State);
                s_longest = Math.Max(s_longest, Stopwatch.GetElapsedTime(from).TotalMilliseconds);
                Thread.Sleep(1);
            }
        });
        t.Start();
        t.Join();
    }

    static void Macro(MacroDisconnectTarget target, Made pad)
    {
        var step = new MacroAction { Type = MacroActionType.DisconnectController, DisconnectTarget = target };
        var macro = new MacroItem();
        if (pad != null && target == MacroDisconnectTarget.SpecificDevice) step.DisconnectDeviceGuid = pad.Pad.InstanceGuid;
        else if (pad != null) macro.TriggerDeviceGuid = pad.Pad.InstanceGuid;
        // The method reads PadForge's device list and nothing of its own
        // object, so an engine that was never started runs it.
        var manager = (InputManager)RuntimeHelpers.GetUninitializedObject(typeof(InputManager));
        var run = Hidden(typeof(InputManager), "ExecuteDisconnectControllerAction");
        var t = new Thread(() =>
        {
            long from = Stopwatch.GetTimestamp();
            run.Invoke(manager, new object[] { macro, step });
            s_longest = Stopwatch.GetElapsedTime(from).TotalMilliseconds;
        });
        t.Start();
        t.Join();
        Thread.Sleep(700);
    }

    static void Sound(Made pad)
    {
        var kind = typeof(AudioPassthroughService).GetNestedType("Sink", BindingFlags.NonPublic);
        object sink = Activator.CreateInstance(kind, true);
        kind.GetField("DeviceGuid").SetValue(sink, pad.Pad.InstanceGuid);
        kind.GetField("HidPath").SetValue(sink, pad.Pad.DevicePath);
        Hidden(typeof(AudioPassthroughService), "TryDropStaleBtLinkOnce").Invoke(null, new[] { sink });
        s_longest = 0;
        Thread.Sleep(500);
    }

    static MethodInfo Hidden(Type of, string name)
        => of.GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance)
            ?? throw new MissingMethodException(of.Name, name);

    static bool Target(Made m)
        => BluetoothLinkHelper.IsDisconnectTarget(m.Pad.DevicePath, m.Pad.VendorId, m.Pad.ProdId, m.Pad.SerialNumber);

    /// <summary>Every link up again but the one that is down, every
    /// countdown at its start, no attempt remembered (BluetoothLinkHelper's
    /// 3 s for each path) and no call held.</summary>
    static void Fresh()
    {
        lock (s_blue.Records)
            foreach (var r in s_blue.Records)
            {
                r.Connected = !r.Down;
                r.Blocked = false;
            }
        foreach (var m in s_made)
        {
            m.Pad.LastActiveTick = 0;
            m.Pad.LastIdleCheckTick = 0;
        }
        var last = typeof(BluetoothLinkHelper).GetField("_lastAttemptTick", BindingFlags.NonPublic | BindingFlags.Static);
        ((System.Collections.IDictionary)last.GetValue(null)).Clear();
        s_blue.Take();
    }

    // -- What a case found --

    static void Case(string name, string wanted, int direct = 0)
    {
        string got = string.Join(", ", s_blue.Take().Select(c => c.Text).OrderBy(t => t, StringComparer.Ordinal));
        Check(name + " | BlueZ was asked: " + (got.Length == 0 ? "nothing" : got)
            + " | longest pass " + s_longest.ToString("F1") + " ms", got == wanted);
        if (got != wanted) Console.WriteLine("     wanted: " + (wanted.Length == 0 ? "nothing" : wanted));
        Threads(direct);
    }

    static void Check(string what, bool passed)
    {
        Console.WriteLine((passed ? "PASS " : "FAIL ") + what);
        if (!passed) s_failed++;
    }

    /// <summary>Which threads wrote the box's lines about a link since the
    /// last look: each is written by the thread that waited for BlueZ, and
    /// that is a worker's but for the calls a case makes itself
    /// (direct).</summary>
    static void Threads(int direct = 0)
    {
        (string Text, bool Pool)[] lines;
        lock (s_lines)
        {
            lines = s_lines.ToArray();
            s_lines.Clear();
        }
        foreach (var kind in lines.GroupBy(l => l.Text))
            Console.WriteLine("     " + kind.Count() + "x " + kind.Key);
        int own = lines.Count(l => !l.Pool);
        if (own != direct) Check(own + " of them not on a worker thread", false);
    }

    static void Line(string text)
    {
        if (text.StartsWith("link:", StringComparison.Ordinal))
            lock (s_lines) s_lines.Add((text, Thread.CurrentThread.IsThreadPoolThread));
        else if (text.StartsWith("DIAG QUICKCHARGE", StringComparison.Ordinal) || text.StartsWith("DIAG SINK dual-link", StringComparison.Ordinal))
            Console.WriteLine("     " + text);
        string bare = text.Replace(":", "").Replace("-", "").Replace("_", "");
        lock (s_made)
            if (s_made.Any(m => bare.Contains(m.Address.ToString("x12"), StringComparison.OrdinalIgnoreCase)))
                Interlocked.Increment(ref s_leaks);
    }

    // -- The controllers --

    static string Spelled(long address, char between)
        => string.Join(between, Enumerable.Range(0, 6).Select(i => ((address >> (40 - 8 * i)) & 0xFF).ToString("x2")));

    /// <summary>A uhid device (include/uapi/linux/uhid.h, UHID_CREATE2) and
    /// PadForge's record of a DualSense at its node.</summary>
    static Made Make(string name, int bus, long address, bool evdev)
    {
        // Usage page FF00, one input byte, or a consumer control with the
        // volume key.
        byte[] descriptor = evdev
            ? Convert.FromHexString("050C0901A101150025010A E9 00750195018102950781 03C0".Replace(" ", ""))
            : Convert.FromHexString("0600FF0901A10109011500 26FF0075089501 8102C0".Replace(" ", ""));
        var create = new byte[4 + 4372];
        BitConverter.TryWriteBytes(create, 11u);
        Encoding.ASCII.GetBytes("link check").CopyTo(create, 4);
        Encoding.ASCII.GetBytes(Spelled(address, ':')).CopyTo(create, 4 + 128 + 64);
        int at = 4 + 128 + 64 + 64;
        BitConverter.TryWriteBytes(create.AsSpan(at), (ushort)descriptor.Length);
        BitConverter.TryWriteBytes(create.AsSpan(at + 2), (ushort)bus);
        BitConverter.TryWriteBytes(create.AsSpan(at + 4), 0x1209u);
        BitConverter.TryWriteBytes(create.AsSpan(at + 8), 0x0001u);
        descriptor.CopyTo(create, at + 20);
        var hold = new FileStream("/dev/uhid", FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite, 0);
        hold.Write(create);
        var made = new Made { Name = name, Address = address, Hold = hold };
        lock (s_made) s_made.Add(made);
        for (int i = 0; i < 100 && made.Node == null; i++)
        {
            Thread.Sleep(30);
            made.Node = NodeOf(address, evdev);
        }
        if (made.Node == null) throw new InvalidOperationException("no node for " + name);
        made.State = new CustomInputState();
        foreach (int stick in new[] { 0, 1, 3, 4 }) made.State.Axis[stick] = 32767;
        Array.Fill(made.State.Povs, -1);
        made.Pad = new UserDevice
        {
            InstanceGuid = Guid.NewGuid(), VendorId = 0x054C, ProdId = 0x0CE6, DevicePath = made.Node,
            SerialNumber = Spelled(address, '-'), CapType = InputDeviceType.Gamepad, IsOnline = true,
        };
        lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(made.Pad);
        return made;
    }

    /// <summary>The node of the device with this address that no other
    /// controller of the check has.</summary>
    static string NodeOf(long address, bool evdev)
    {
        string folder = evdev ? "/sys/class/input" : "/sys/class/hidraw", text = Spelled(address, ':');
        foreach (string entry in Directory.EnumerateFileSystemEntries(folder, evdev ? "event*" : "hidraw*"))
        {
            string node = (evdev ? "/dev/input/" : "/dev/") + Path.GetFileName(entry);
            try
            {
                string held = evdev ? File.ReadAllText(entry + "/device/uniq").Trim()
                    : File.ReadLines(entry + "/device/uevent").FirstOrDefault(l => l.StartsWith("HID_UNIQ=", StringComparison.Ordinal))?[9..];
                if (held == text && File.Exists(node) && !s_made.Any(m => m.Node == node)) return node;
            }
            catch (IOException)
            {
                // The node went while it was read.
            }
        }
        return null;
    }
}
