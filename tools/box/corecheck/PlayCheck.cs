// CoreCheck --play: a browser's talk with a linked PC through the box
// (model/PlayTalk.cs), and which PC a page gets (model/BoxPlay.cs). What the
// page does on that PC is in PlayCheck.Input.cs, and the page's files are in
// PlayCheck.Files.cs.
//
// Two ends of Remote Link run in this program and meet on the loopback
// address: the box and the PC that is watched. A pair of sockets stands in for
// the page's own. Each case sends on one side and holds what the other side
// hears against the exact text. Who may watch, the picture and the page itself
// are PadForge's and have their tests there.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using BoxModel;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;

static partial class PlayCheck
{
    /// <summary>What a side hears within this time counts as heard. Nothing
    /// here waits for a network.</summary>
    static readonly TimeSpan Soon = TimeSpan.FromSeconds(4);

    static readonly BlockingCollection<Pc> s_opened = new();
    static LinkServer s_box, s_pc;
    static string s_pcId;
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        bool same = got == wanted;
        if (!same) s_failed++;
        Console.WriteLine((same ? "ok   " : "FAIL ") + what + (same ? "" : $"\n       heard  {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    /// <summary>The PC's side of one talk.</summary>
    sealed class Pc
    {
        readonly BlockingCollection<string> _heard = new();
        readonly TaskCompletionSource<LinkTalkEnd> _over = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal readonly LinkTalk Talk;

        internal Pc(LinkTalk talk)
        {
            Talk = talk;
            talk.MessageArrived = _heard.Add;
            talk.Closed = why => _over.TrySetResult(why);
        }

        internal string Next() => _heard.TryTake(out string json, Soon) ? json : "nothing";
        internal async Task<string> End() => await Task.WhenAny(_over.Task, Task.Delay(Soon)) == _over.Task ? _over.Task.Result.ToString() : "still open";
        internal bool IsOver => _over.Task.IsCompleted;
    }

    /// <summary>A browser's page: its end of the socket, and the box's end
    /// with the talk that runs on it.</summary>
    sealed class Page : IDisposable
    {
        readonly BlockingCollection<string> _heard = new();
        readonly TcpClient _wire;
        internal readonly WebSocket Own;
        internal readonly Task Talk;

        Page(TcpClient wire, WebSocket own, Task talk, bool reads)
        {
            (_wire, Own, Talk) = (wire, own, talk);
            if (reads) _ = Read();
        }

        internal static async Task<Page> Open(IPAddress from = null, bool controllers = true, Func<LinkTalk> talk = null,
            bool reads = true, CancellationToken stop = default, CancellationToken signedOut = default)
        {
            using var door = new TcpListener(IPAddress.Loopback, 0);
            door.Start();
            var wire = new TcpClient();
            await wire.ConnectAsync(IPAddress.Loopback, ((IPEndPoint)door.LocalEndpoint).Port);
            var end = await door.AcceptTcpClientAsync();
            var boxs = WebSocket.CreateFromStream(end.GetStream(), true, null, TimeSpan.FromSeconds(30));
            var side = new PlaySide(talk ?? (() => s_box.OpenTalk(s_pcId)), (own, _) => BoxPlay.IsPadName(own) ? own : null,
                () => controllers, () => "[{\"id\":\"mine\"}]");
            // The box disposes of the socket when the talk returns (BoxPlay.Talk).
            async Task Run()
            {
                using (end)
                using (boxs) await PlayTalk.RunAsync(boxs, from, side, stop, signedOut);
            }
            return new Page(wire, WebSocket.CreateFromStream(wire.GetStream(), false, null, TimeSpan.Zero), Run(), reads);
        }

        internal Task Say(string text) => Own.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, default);

        /// <summary>The next message, "closed" for a closed socket and
        /// "dropped" for one that went without a word.</summary>
        internal string Next() => _heard.TryTake(out string text, Soon) ? text : "nothing";

        async Task Read()
        {
            var buffer = new byte[64 * 1024];
            try
            {
                while (true)
                {
                    var got = await Own.ReceiveAsync(buffer, default);
                    if (got.MessageType == WebSocketMessageType.Close) break;
                    _heard.Add(Encoding.UTF8.GetString(buffer, 0, got.Count));
                }
                _heard.Add("closed");
                await Own.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, default);
            }
            catch (Exception e) when (e is WebSocketException or IOException or ObjectDisposedException or OperationCanceledException) { _heard.Add("dropped"); }
        }

        /// <summary>Whether the box is done with the page.</summary>
        internal async Task<bool> Done(double seconds = 4) => await Task.WhenAny(Talk, Task.Delay(TimeSpan.FromSeconds(seconds))) == Talk && Talk.IsCompletedSuccessfully;

        public void Dispose()
        {
            Own.Dispose();
            _wire.Dispose();
        }
    }

    static Pc Opened() => s_opened.TryTake(out var pc, Soon) ? pc : throw new InvalidOperationException("the PC heard of no talk");

    /// <summary>A page that asks to watch, and the PC it reached.</summary>
    static async Task<(Page, Pc)> Ask(IPAddress from = null)
    {
        var page = await Page.Open(from);
        await page.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
        var pc = Opened();
        pc.Next();
        return (page, pc);
    }

    internal static async Task<int> Run()
    {
        PeerIdentity box = PeerIdentity.Generate(), pc = PeerIdentity.Generate();
        LinkServer Make(PeerIdentity own, PeerIdentity other)
        {
            var trust = new PeerTrustStore();
            trust.Grant(other.PublicKey, "other", "2026-12-01T00:00:00Z", true, false);
            return new LinkServer(own, trust, _ => false, new byte[] { 1, 0, 1 });
        }
        (s_box, s_pc, s_pcId) = (Make(box, pc), Make(pc, box), pc.FingerprintHex);
        s_pc.TalkOpened = talk => s_opened.Add(new Pc(talk));
        s_box.TalkOpened = PadForge.Services.InputService.HasNoScreen;
        using (s_box)
        using (s_pc)
        {
            if (!Start(s_box) || !Start(s_pc) || !await s_box.ConnectAsync("127.0.0.1", s_pc.Port, Array.Empty<RemotePeerDeviceInfo>()))
            {
                Console.WriteLine("RESULT the two ends of Remote Link did not meet");
                return 1;
            }
            var silent = Silent();
            await WhatThePcHears();
            await WhatThePageHears();
            await HowItEnds();
            Choices();
            await silent;
            TheRule();
            await WhatThePcDoes();
            await WhoMayNot();
            await WhatIsTakenBack();
            await ASecond();
            await EveryEnd();
            await WhatIsNoInput();
            await WhatThePageHearsOfIt();
            await WhatItCosts();
            await WhatThePageLoads();
            // The other way round.
            var asks = new Pc(s_pc.OpenTalk(box.FingerprintHex));
            asks.Talk.Say("""{"type":"ask","name":"PC"}""");
            Is("a PC that asks to see the box hears that there is no screen", asks.Next(), """{"type":"ended","why":"noScreen","seconds":0}""");
            Is("and its talk ends", await asks.End(), "Lost");
            // The link goes last, with a talk on it.
            var (page, _) = await Ask();
            s_box.RevokePeer(s_pcId);
            Is("a dropped link: the page's line drops without a word", page.Next(), "closed");
            Is("and the box is done with it", await page.Done());
        }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>Starts an end on a port that is free. Remote Link listens on
    /// one number for TCP and UDP, so it cannot leave the pick to the
    /// system.</summary>
    internal static bool Start(LinkServer end)
    {
        for (int i = 0; i < 10; i++)
        {
            var free = new TcpListener(IPAddress.Any, 0);
            free.Start();
            int port = ((IPEndPoint)free.LocalEndpoint).Port;
            free.Stop();
            if (end.Start(port)) return true;
        }
        return false;
    }

    static async Task WhatThePcHears()
    {
        using (var page = await Page.Open())
        {
            await page.Say("""{"type":"ask","name":"Phone","pad":"p1","resume":"r1","view":{"quality":"sharp"},"viewer":"x","controllers":false,"from":"x","more":1}""");
            var pc = Opened();
            Is("a request: the box's own words, and none the page made up", pc.Next(),
                """{"type":"ask","name":"Phone","controllers":true,"viewer":"p1","resume":"r1","view":{"quality":"sharp"}}""");
            await page.Say("""{"type":"view","view":{"sound":false},"more":1}""");
            Is("a changed view", pc.Next(), """{"type":"view","view":{"sound":false}}""");
            await page.Say("""{"type":"view","stream":{"width":1152,"height":720,"rate":60},"more":1}""");
            Is("the smaller picture a slow device needs", pc.Next(), """{"type":"view","stream":{"width":1152,"height":720,"rate":60}}""");
            await page.Say("""{"type":"rest","on":true,"more":1}""");
            Is("a page that is hidden", pc.Next(), """{"type":"rest","on":true}""");
            await page.Say("""{"type":"other"}""");
            await page.Say("no JSON");
            await page.Say("[1]");
            await page.Own.SendAsync(new byte[] { 1, 2 }, WebSocketMessageType.Binary, true, default);
            await page.Say("""{"type":"leave","more":1}""");
            Is("a page that leaves, and nothing of what came before that is no message", pc.Next(), """{"type":"leave"}""");
            Is("its end", await pc.End(), "Lost");
        }
        using (var page = await Page.Open(controllers: false))
        {
            await page.Say("""{"type":"ask","pad":"../p1"}""");
            var pc = Opened();
            Is("a request without a name, with a pad's name that is none, while the cable has the controllers", pc.Next(),
                """{"type":"ask","name":null,"controllers":false}""");
        }
        using (var page = await Page.Open())
        {
            await page.Say("""{"type":"ask","name":"Phone","pad":"display"}""");
            Is("a page whose pad calls itself what the box's display does", Opened().Next(), """{"type":"ask","name":"Phone","controllers":true}""");
        }
        var mapped = IPAddress.Parse("10.42.0.7").MapToIPv6();
        var near = new IPAddress(new byte[] { 0xFE, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1 }, 2);
        var own = new IPAddress(new byte[] { 0xFD, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7 });
        foreach (var (what, from, wanted) in new[]
        {
            ("an address of the network", IPAddress.Parse("10.42.0.7"), "10.42.0.7"), ("the same as IPv6 writes it", mapped, "10.42.0.7"),
            ("one of IPv6", own, own.ToString()), ("one of a single network card", near, null), ("the box itself", IPAddress.Loopback, null), ("none", null, null),
        })
        {
            var (page, pc) = await Ask(from);
            string more = wanted == null ? "" : $",\"from\":\"{wanted}\"";
            await page.Say("""{"type":"offer","turn":2,"sdp":"v=0","width":800,"from":"x","more":1}""");
            Is("an offer from " + what, pc.Next(), $$"""{"type":"offer","turn":2,"sdp":"v=0"{{more}}}""");
            page.Dispose();
        }
        {
            var (page, pc) = await Ask(null);
            string wish = """{"width":1600,"height":900,"rate":60,"codecs":[{"codec":"hevc","width":1600,"height":900},{"codec":"h264","width":1600,"height":900}]}""";
            await page.Say($$"""{"type":"offer","turn":3,"sdp":"v=0","stream":{{wish}}}""");
            Is("an offer with what the browser can show", pc.Next(), $$"""{"type":"offer","turn":3,"sdp":"v=0","stream":{{wish}}}""");
            page.Dispose();
        }
    }

    static async Task WhatThePageHears()
    {
        var (page, pc) = await Ask();
        pc.Talk.Say("""{"type":"waiting","pc":"PC","seconds":60,"pad":null}""");
        Is("a card that waits, without a pad", page.Next(), """{"type":"waiting","pc":"PC","seconds":60}""");
        pc.Talk.Say("""{"type":"allowed","pc":"PC","pad":"theirs"}""");
        Is("allowed, with the box's own pad", page.Next(), """{"type":"allowed","pc":"PC","pad":"p1"}""");
        Is("and the pads to pick from", page.Next(), """{"type":"choices","pads":[{"id":"mine"}]}""");
        pc.Talk.Say("""{"type":"allowed","pc":"PC","pad":"theirs"}""");
        pc.Talk.Say("""{"type":"choices","pads":[{"id":"theirs"}]}""");
        pc.Talk.Say("[1]");
        pc.Talk.Say("""{"a":1,"a":2}""");
        pc.Talk.Say("""{"on":true}""");
        pc.Talk.Say("""{"type":"held","on":true}""");
        pc.Talk.Say("""{"type":"later","a":[1,{"b":null}]}""");
        pc.Talk.Say("""{"type":"answer","turn":1,"sdp":"v=0"}""");
        Is("allowed once more", page.Next(), """{"type":"allowed","pc":"PC","pad":"p1"}""");
        Is("that Windows keeps the desktop, and no second list", page.Next(), """{"type":"held","on":true}""");
        Is("what a later PadForge says", page.Next(), """{"type":"later","a":[1,{"b":null}]}""");
        Is("an answer", page.Next(), """{"type":"answer","turn":1,"sdp":"v=0"}""");
        pc.Talk.End("""{"type":"ended","why":"stopped","seconds":0}""");
        Is("the PC's last word", page.Next(), """{"type":"ended","why":"stopped","seconds":0}""");
        Is("and then the end of the line", page.Next(), "closed");
        Is("the box is done with it", await page.Done());
        page.Dispose();

        (page, pc) = await Ask();
        pc.Talk.Say("""{"type":"waiting","pc":"PC","pad":"theirs"}""");
        Is("a card that waits for a viewer who may have a pad", page.Next(), """{"type":"waiting","pc":"PC","pad":"p1"}""");
        page.Dispose();

        using var bare = await Page.Open();
        await bare.Say("""{"type":"ask","name":"Phone"}""");
        pc = Opened();
        pc.Talk.Say("""{"type":"allowed","pc":"PC","pad":"theirs"}""");
        Is("allowed, for a page that gave no pad's name", bare.Next(), """{"type":"allowed","pc":"PC"}""");
    }

    static async Task HowItEnds()
    {
        var (page, pc) = await Ask();
        pc.Talk.End();
        Is("a PC that ends without a word: the line drops", page.Next(), "closed");
        page.Dispose();

        (page, pc) = await Ask();
        var clock = Stopwatch.StartNew();
        await page.Own.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, default);
        Is("a page that closes: the PC hears of it", await pc.End(), "Lost");
        Is($"at once ({clock.ElapsedMilliseconds} ms)", clock.ElapsedMilliseconds < 1000);
        Is("the box is done with it", await page.Done());
        page.Dispose();

        (page, pc) = await Ask();
        page.Dispose();
        Is("a page that is torn off", await pc.End(), "Lost");

        using (var alone = await Page.Open(talk: () => null))
        {
            await alone.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
            Is("no such PC: the line drops without a word", alone.Next(), "dropped");
        }

        (page, pc) = await Ask();
        await page.Own.SendAsync(new byte[33 * 1024], WebSocketMessageType.Text, true, default);
        Is("a message that is too long ends the talk", await pc.End(), "Lost");
        page.Dispose();

        using (var stop = new CancellationTokenSource())
        using (var last = await Page.Open(stop: stop.Token))
        {
            await last.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
            pc = Opened();
            stop.Cancel();
            Is("a box that stops: the PC hears of it", await pc.End(), "Lost");
            Is("and the box is done with it", await last.Done());
        }

        using (var signedOut = new CancellationTokenSource())
        using (var other = await Page.Open(signedOut: signedOut.Token))
        {
            await other.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
            pc = Opened();
            pc.Next();
            signedOut.Cancel();
            Is("a browser that a new access code signs out leaves, so the picture ends at once", pc.Next(), """{"type":"leave"}""");
            Is("the PC hears of its end", await pc.End(), "Lost");
            Is("the line drops", other.Next(), "dropped");
            Is("and the box is done with it", await other.Done());
        }

        using (var signedOut = new CancellationTokenSource())
        using (var other = await Page.Open(signedOut: signedOut.Token))
        {
            // What hangs on a token hears of its end newest first, so this one
            // holds up what the box has made of it.
            using var held = new ManualResetEventSlim();
            using var first = signedOut.Token.Register(held.Wait);
            var ends = signedOut.CancelAsync();
            await other.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
            Is("a browser that asks in the moment in which it is signed out: the line drops", other.Next(), "dropped");
            Is("and the PC hears nothing of it", s_opened.Count == 0);
            held.Set();
            await ends;
        }

        // A phone that sleeps takes nothing out of its socket. The PC's
        // messages fill the wire and the queue behind it.
        using var asleep = await Page.Open(reads: false);
        await asleep.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
        pc = Opened();
        string big = $$"""{"type":"answer","turn":1,"sdp":"{{new string('v', 30_000)}}"}""";
        int said = 0;
        clock.Restart();
        for (; said < 2000 && !pc.IsOver; said++)
        {
            var heard = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            if (!pc.Talk.Say(big, heard.SetResult)) break;
            await Task.WhenAny(heard.Task, Task.Delay(Soon));
        }
        Is($"a page that reads nothing is given up, after {said} messages of 30 KB", said < 2000);
        Is("the PC hears of it", await pc.End(), "Lost");
        Is("the box is done with it", await asleep.Done());
    }

    /// <summary>A page that opens its line and says nothing.</summary>
    static async Task Silent()
    {
        using var page = await Page.Open(talk: () => throw new InvalidOperationException("a silent page got a talk"));
        var clock = Stopwatch.StartNew();
        bool done = await page.Done(20);
        Is($"a page that says nothing is let go after ten seconds ({clock.Elapsed.TotalSeconds:0.0} s)", done && clock.Elapsed.TotalSeconds is > 9 and < 12);
    }

    static void Choices()
    {
        string a = "AB12CD34EF56AB12" + new string('0', 48), b = "AB12CD34EF56AB13" + new string('0', 48);
        Is("no PC", BoxPlay.Pick(Array.Empty<string>(), null) == null && BoxPlay.Pick(Array.Empty<string>(), a[..16]) == null);
        Is("the only PC, for a page that names none", BoxPlay.Pick(new[] { a }, null), a);
        Is("two PCs, and a page that names none", BoxPlay.Pick(new[] { a, b }, null) == null);
        Is("two PCs, and a page that names one", BoxPlay.Pick(new[] { a, b }, b[..16].ToLowerInvariant()), b);
        Is("a PC that is not there", BoxPlay.Pick(new[] { a }, b[..16]) == null);
        string c = "0" + a[1..];
        Is("a page that names one by eight digits, as PadForge names its Watch buttons", BoxPlay.Pick(new[] { c, b }, BoxPlay.IdIn(b[..8])), b);
        Is("two PCs with the same eight digits, and a page that names no more", BoxPlay.Pick(new[] { a, b }, BoxPlay.IdIn(b[..8])) == null);
        Is("an id of sixteen digits, and none of another length or with another letter",
            BoxPlay.IdIn(a[..16]) == a[..16] && new[] { null, "", a[..7], a[..9], a[..15], a[..17], "0123456g" }.All(id => BoxPlay.IdIn(id) == null));
        Is("a page that names none leads to the list of several", BoxPlay.NeedsList([a, b], null));
        Is("not with one, with none or by name", !BoxPlay.NeedsList([a], null) && !BoxPlay.NeedsList([], null) && !BoxPlay.NeedsList([a, b], b[..16]));

        string ports = Directory.CreateTempSubdirectory("play-check").FullName;
        try
        {
            void State(string port, string state) => File.WriteAllText(Path.Combine(Directory.CreateDirectory(Path.Combine(ports, port)).FullName, "state"), state + "\n");
            Is("a board without a device port", !BoxPlay.CableTakesControllers(Path.Combine(ports, "none")) && !BoxPlay.CableTakesControllers(ports));
            State("one", "not attached");
            Is("a cable that is out", !BoxPlay.CableTakesControllers(ports));
            State("one", "configured");
            Is("a cable with a host on it", BoxPlay.CableTakesControllers(ports));
            State("one", "suspended");
            Is("a host that has put them to sleep", BoxPlay.CableTakesControllers(ports));
        }
        finally { Directory.Delete(ports, true); }
    }
}
