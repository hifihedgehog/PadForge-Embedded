// CoreCheck --pair: a Bluetooth pairing that gets no answer
// (model/BoxBluetooth.cs, PairCallAsync), a radio that goes or cannot be set
// up, and BlueZ's signals. The bus is a private one, and the check stands in
// for BlueZ on it with one adapter or two and one device, so no radio takes
// part:
//
//   dbus-run-session -- sh -c 'DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS
//       ./CoreCheck --pair'
//
// It refuses to run on the board's own bus. Each case presses Pair as the
// page does and prints how long the device stood at pairing, what it ended
// with and what BlueZ was asked. It takes about two and a half minutes.
// Returns 0 when every case holds, else 7.
using System.Collections.Concurrent;
using System.Diagnostics;
using BoxModel;
using Tmds.DBus.Protocol;

static class PairCheck
{
    const string Hci0 = "/org/bluez/hci0", Hci1 = "/org/bluez/hci1", Pad = Hci0 + "/dev_02_00_" + "5E_00_00_09";

    enum Way { Answers, Silent, SilentToAll, Asks }

    /// <summary>The stand-in for BlueZ. A pairing it holds is answered as
    /// CancelPairing comes, with BlueZ's own error (src/device.c 3261-3300 at
    /// 5.82), but not while it is silent to all.</summary>
    sealed class Blue : IPathMethodHandler
    {
        public volatile Way Way;
        public readonly ConcurrentQueue<string> Calls = new();
        /// <summary>The radios there are, and whether they are on. One that is
        /// blocked is not turned on.</summary>
        public volatile string[] Radios = { Hci0 };
        public volatile bool Powered = true;
        public volatile int Reads;
        /// <summary>Where a search was last started.</summary>
        public volatile string Searched = "";
        public DBusConnection Bus;
        MethodContext _held;
        string _agentOwner, _agentPath;

        public string Path => "/";
        public bool HandlesChildPaths => true;

        public ValueTask HandleMethodAsync(MethodContext context)
        {
            var q = context.Request;
            string member = q.MemberAsString;
            switch (member)
            {
                case "GetManagedObjects":
                    Reads++;
                    Objects(context);
                    break;
                case "StartDiscovery":
                    Searched = q.PathAsString;
                    Empty(context);
                    break;
                case "Set" when !Powered:
                    context.ReplyError("org.bluez.Error.Blocked", "");
                    break;
                case "RegisterAgent":
                    _agentOwner = q.SenderAsString;
                    _agentPath = q.GetBodyReader().ReadObjectPathAsString();
                    Empty(context);
                    break;
                case "Pair":
                    Calls.Enqueue(member);
                    if (Way == Way.Answers)
                    {
                        Empty(context);
                        break;
                    }
                    context.DisposesAsynchronously = true;
                    _held = context;
                    if (Way == Way.Asks) _ = AskAsync();
                    break;
                case "CancelPairing":
                    Calls.Enqueue(member);
                    if (Way == Way.SilentToAll)
                    {
                        context.DisposesAsynchronously = true;
                        break;
                    }
                    Release("org.bluez.Error.AuthenticationCanceled");
                    Empty(context);
                    break;
                default:
                    if (member == "Connect") Calls.Enqueue(member);
                    Empty(context);
                    break;
            }
            return default;
        }

        /// <summary>A code to confirm, as BlueZ asks for it, and the pairing
        /// answered once the page has said yes.</summary>
        async Task AskAsync()
        {
            var w = Bus.GetMessageWriter();
            w.WriteMethodCallHeader(destination: _agentOwner, path: _agentPath, @interface: "org.bluez.Agent1", member: "RequestConfirmation", signature: "ou");
            w.WriteObjectPath(Pad);
            w.WriteUInt32(123456);
            var m = w.CreateMessage();
            w.Dispose();
            await Bus.CallMethodAsync(m);
            Release(null);
        }

        public void Release(string error)
        {
            if (Interlocked.Exchange(ref _held, null) is not { } held) return;
            using (held)
                if (error == null) Empty(held);
                else held.ReplyError(error, "");
        }

        static void Empty(MethodContext context)
        {
            var w = context.CreateReplyWriter(null);
            context.Reply(w.CreateMessage());
            w.Dispose();
        }

        /// <summary>A signal of BlueZ's objects: a radio that went or came, or
        /// what changed on an object.</summary>
        public void Went(string path)
        {
            var w = Bus.GetMessageWriter();
            w.WriteSignalHeader(path: "/", @interface: "org.freedesktop.DBus.ObjectManager", member: "InterfacesRemoved", signature: "oas");
            w.WriteObjectPath(path);
            w.WriteArray(new[] { "org.bluez.Adapter1" });
            Bus.TrySendMessage(w.CreateMessage());
            w.Dispose();
        }

        public void Came(string path)
        {
            var w = Bus.GetMessageWriter();
            w.WriteSignalHeader(path: "/", @interface: "org.freedesktop.DBus.ObjectManager", member: "InterfacesAdded", signature: "oa{sa{sv}}");
            w.WriteObjectPath(path);
            ArrayStart ifaces = w.WriteDictionaryStart();
            w.WriteDictionaryEntryStart();
            w.WriteString("org.bluez.Adapter1");
            w.WriteDictionary(Radio());
            w.WriteDictionaryEnd(ifaces);
            Bus.TrySendMessage(w.CreateMessage());
            w.Dispose();
        }

        public void Changed(string path, string iface, string name, VariantValue value)
        {
            var w = Bus.GetMessageWriter();
            w.WriteSignalHeader(path: path, @interface: "org.freedesktop.DBus.Properties", member: "PropertiesChanged", signature: "sa{sv}as");
            w.WriteString(iface);
            w.WriteDictionary(new Dictionary<string, VariantValue> { [name] = value });
            w.WriteArray(Array.Empty<string>());
            Bus.TrySendMessage(w.CreateMessage());
            w.Dispose();
        }

        Dictionary<string, VariantValue> Radio() => new() { ["Powered"] = VariantValue.Bool(Powered), ["Pairable"] = VariantValue.Bool(true) };

        void Objects(MethodContext context)
        {
            var w = context.CreateReplyWriter("a{oa{sa{sv}}}");
            ArrayStart all = w.WriteDictionaryStart();
            foreach (string radio in Radios) Entry(ref w, radio, "org.bluez.Adapter1", Radio());
            if (Radios.Contains(Hci0)) Entry(ref w, Pad, "org.bluez.Device1", new() { ["Name"] = VariantValue.String("Check Pad"), ["Paired"] = VariantValue.Bool(false) });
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

    /// <summary>The box's dispatcher, one thread that runs what is
    /// posted.</summary>
    sealed class Loop : SynchronizationContext
    {
        readonly BlockingCollection<Action> _work = new();

        int _posts;

        /// <summary>How often something was posted here.</summary>
        public int Posts => Volatile.Read(ref _posts);

        public override void Post(SendOrPostCallback d, object state)
        {
            Interlocked.Increment(ref _posts);
            _work.Add(() => d(state));
        }

        public bool Until(Func<bool> done, double seconds)
        {
            var sw = Stopwatch.StartNew();
            while (!done())
            {
                double left = seconds - sw.Elapsed.TotalSeconds;
                if (left <= 0) return false;
                if (_work.TryTake(out var work, (int)Math.Clamp(left * 1000, 1, 20))) work();
            }
            return true;
        }
    }

    static int s_failed;

    internal static int Run(string[] args)
    {
        string bus = Environment.GetEnvironmentVariable("DBUS_SYSTEM_BUS_ADDRESS") ?? "";
        if (bus.Length == 0 || bus.Contains("system_bus_socket"))
        {
            Console.WriteLine("RESULT the check needs a bus of its own in DBUS_SYSTEM_BUS_ADDRESS");
            return 2;
        }
        var blue = new Blue { Bus = new DBusConnection(DBusAddress.System!) };
        blue.Bus.ConnectAsync().AsTask().Wait();
        blue.Bus.AddMethodHandler(blue);
        blue.Bus.RequestNameAsync("org.bluez").Wait();

        var loop = new Loop();
        SynchronizationContext.SetSynchronizationContext(loop);
        var root = new BluetoothRoot();
        var box = new BoxBluetooth(root, work => loop.Post(_ => work(), null));
        _ = box.StartAsync();
        if (!loop.Until(() => root.IsAvailable && root.Found.Count == 1, 10))
        {
            Console.WriteLine("RESULT the box did not come up on the stand-in");
            return 7;
        }
        Radios(blue, loop, box, root);
        var pad = root.Found[0];
        Signals(blue, loop, root, pad);

        Case("a pairing that is answered", blue, loop, box, pad, Way.Answers, "", "Pair Connect", 0, 5, null);
        Case("a pairing with no answer", blue, loop, box, pad, Way.Silent, "AuthenticationTimeout", "Pair CancelPairing", 34, 38, null);
        Case("Pair again after it", blue, loop, box, pad, Way.Answers, "", "Pair Connect", 0, 5, null);
        Case("a BlueZ that answers nothing", blue, loop, box, pad, Way.SilentToAll, "AuthenticationTimeout", "Pair CancelPairing", 39, 43, null);
        blue.Release("org.bluez.Error.Failed");
        Case("Pair again after it", blue, loop, box, pad, Way.Answers, "", "Pair Connect", 0, 5, null);
        // A code the user takes 45 s to compare.
        Case("a code confirmed after 45 s", blue, loop, box, pad, Way.Asks, "", "Pair Connect", 44, 50, () =>
        {
            bool came = loop.Until(() => root.Prompt != null, 5) && root.Prompt.Kind == "confirm" && root.Prompt.Code == "123456";
            loop.Until(() => false, 45);
            if (root.Prompt != null) box.Answer(root.Prompt, true, null);
            return came;
        });
        box.Dispose();
        Console.WriteLine("RESULT " + (s_failed == 0 ? "all of it holds" : s_failed + " did not hold"));
        return s_failed == 0 ? 0 : 7;
    }

    static void Holds(string what, bool holds, string saw)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "PASS " : "FAIL ") + what + ": " + saw);
    }

    static void Radios(Blue blue, Loop loop, BoxBluetooth box, BluetoothRoot root)
    {
        blue.Radios = new[] { Hci0, Hci1 };
        box.Search(true);
        loop.Until(() => blue.Searched == Hci0, 5);
        blue.Radios = new[] { Hci1 };
        blue.Went(Hci0);
        bool moved = loop.Until(() => blue.Searched == Hci1, 5);
        Holds("the radio in use goes, and the other one is taken", moved && root.IsAvailable, (root.IsAvailable ? "available" : "not available") + ", the search is on " + blue.Searched);

        blue.Radios = Array.Empty<string>();
        int reads = blue.Reads;
        blue.Went(Hci1);
        Holds("the last one goes", loop.Until(() => !root.IsAvailable, 5), root.IsAvailable ? "available" : "not available");
        box.Search(false);
        Holds("and the box looks once for another", loop.Until(() => blue.Reads > reads, 5) && blue.Reads == reads + 1, "its objects read " + (blue.Reads - reads) + " times");

        // As a radio that a switch holds off, until somebody lets it on.
        blue.Powered = false;
        blue.Radios = new[] { Hci0 };
        reads = blue.Reads;
        blue.Came(Hci0);
        loop.Until(() => blue.Reads > reads, 5);
        loop.Until(() => false, 1);
        Holds("one that is held off is not taken", !root.IsAvailable, root.IsAvailable ? "available" : "not available");
        blue.Powered = true;
        blue.Changed(Hci0, "org.bluez.Adapter1", "Powered", VariantValue.Bool(true));
        bool up = loop.Until(() => root.IsAvailable && root.Found.Count == 1, 5);
        loop.Until(() => false, 1);
        Holds("until it is on", up && blue.Reads == reads + 2, (up ? "available" : "not available") + ", its objects read " + (blue.Reads - reads) + " times");
        if (up) return;
        blue.Came(Hci0);
        loop.Until(() => root.IsAvailable, 5);
    }

    /// <summary>A device tells its signal's strength many times a minute, and
    /// none of that is work for the dispatcher.</summary>
    static void Signals(Blue blue, Loop loop, BluetoothRoot root, BluetoothDevice pad)
    {
        loop.Until(() => false, 0.5);
        int before = loop.Posts;
        for (short i = 0; i < 20; i++) blue.Changed(Pad, "org.bluez.Device1", "RSSI", VariantValue.Int16((short)(-60 - i)));
        blue.Changed(Pad, "org.bluez.Device1", "Connected", VariantValue.Bool(true));
        bool came = loop.Until(() => pad.IsConnected, 5);
        int posts = loop.Posts - before;
        Holds("20 words of the signal's strength and a link that came", came && posts == 1, posts + " posts, " + (came ? "connected" : "not connected"));
        blue.Changed(Pad, "org.bluez.Device1", "Connected", VariantValue.Bool(false));
        loop.Until(() => !pad.IsConnected, 5);
    }

    static void Case(string what, Blue blue, Loop loop, BoxBluetooth box, BluetoothDevice pad, Way way, string problem, string calls, double from, double to, Func<bool> meanwhile)
    {
        blue.Way = way;
        blue.Calls.Clear();
        var sw = Stopwatch.StartNew();
        _ = box.PairAsync(pad);
        bool began = pad.State == "pairing";
        bool during = meanwhile?.Invoke() ?? true;
        bool ended = loop.Until(() => pad.State == "", 60);
        double took = sw.Elapsed.TotalSeconds;
        string asked = string.Join(" ", blue.Calls);
        bool holds = began && during && ended && pad.Problem == problem && asked == calls && took >= from && took <= to;
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "PASS " : "FAIL ") + what + ": " + (ended ? "ended after " : "still pairing after ") + took.ToString("0.0")
            + " s with [" + pad.Problem + "], BlueZ was asked " + asked);
    }
}
