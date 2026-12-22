// CoreCheck --pair: a Bluetooth pairing that gets no answer
// (model/BoxBluetooth.cs, PairCallAsync). The bus is a private one, and the
// check stands in for BlueZ on it with one adapter and one device, so no
// radio takes part:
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
    const string Hci0 = "/org/bluez/hci0", Pad = Hci0 + "/dev_02_00_" + "5E_00_00_09";

    enum Way { Answers, Silent, SilentToAll, Asks }

    /// <summary>The stand-in for BlueZ. A pairing it holds is answered as
    /// CancelPairing comes, with BlueZ's own error (src/device.c 3261-3300 at
    /// 5.82), but not while it is silent to all.</summary>
    sealed class Blue : IPathMethodHandler
    {
        public volatile Way Way;
        public readonly ConcurrentQueue<string> Calls = new();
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
                    Objects(context);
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

        static void Objects(MethodContext context)
        {
            var w = context.CreateReplyWriter("a{oa{sa{sv}}}");
            ArrayStart all = w.WriteDictionaryStart();
            Entry(ref w, Hci0, "org.bluez.Adapter1", new() { ["Powered"] = VariantValue.Bool(true), ["Pairable"] = VariantValue.Bool(true) });
            Entry(ref w, Pad, "org.bluez.Device1", new() { ["Name"] = VariantValue.String("Check Pad"), ["Paired"] = VariantValue.Bool(false) });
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

        public override void Post(SendOrPostCallback d, object state) => _work.Add(() => d(state));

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
        var pad = root.Found[0];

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
