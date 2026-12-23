// CoreCheck --screenlink [SDL_LIBRARY]: pairing with another device on the box's
// own display (model/screen/ScreenLink.cs): what the pages say, what a press
// does, and every way in which an attempt can end.
//
// With the library it goes through the same with PadForge itself. Its services
// run in this program with settings of their own, and a second end of Remote
// Link in this program is the other device. It says yes, no or nothing, and
// either side calls the other. Without a display, SDL needs
// SDL_VIDEO_DRIVER=dummy on the command line.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.RemoteLink;

static class ScreenLinkCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    static bool Until(Func<bool> so, double seconds = 5)
    {
        var clock = Stopwatch.StartNew();
        while (!so())
        {
            if (clock.Elapsed.TotalSeconds > seconds) return false;
            Thread.Sleep(5);
        }
        return true;
    }

    internal static int Run(string[] args)
    {
        if (args.Length > 1) return WithPadForge(Path.GetFullPath(args[1]));
        TheSwitch();
        TheList();
        TheCall();
        TheAnswer();
        TheVisitor();
        OverOthers();
        InABrowser();
        ThePaired();
        TheThread();
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- the pages by themselves -----------------------------------------

    /// <summary>PadForge's pairing without PadForge: it is as the check says,
    /// and it notes what the pages ask of it.</summary>
    internal sealed class Link : IScreenPairing
    {
        readonly ConcurrentQueue<string> _heard = new();
        internal volatile ScreenLinkFacts Facts = new() { Ready = true, On = true, Runs = true };
        internal TaskCompletionSource<bool> Call = new(), Reply = new();
        CancellationToken _stop;

        public ScreenLinkFacts Now => Facts;
        public void TurnOn() => _heard.Enqueue("on");
        public Task<bool> Ask(ScreenPeer peer, CancellationToken stop)
        {
            _heard.Enqueue($"ask {peer.Name} at {peer.Host}");
            _stop = stop;
            return (Call = new()).Task;
        }
        public Task<bool> Answer(ScreenQuestion question, bool yes, CancellationToken stop)
        {
            _heard.Enqueue((yes ? "yes to " : "no to ") + question.Number);
            _stop = stop;
            return (Reply = new()).Task;
        }
        public void Limit(ScreenQuestion question, bool? gamepadOnly, bool? assignments)
        {
            _heard.Enqueue($"limit {question.Number}");
            Facts = Facts with { Question = question with { GamepadOnly = gamepadOnly ?? question.GamepadOnly, Assignments = assignments ?? question.Assignments } };
        }
        public void Revoke(string fingerprint) => _heard.Enqueue("revoke " + fingerprint);

        bool Note(string what)
        {
            _heard.Enqueue(what);
            return true;
        }

        /// <summary>What was asked since the last call.</summary>
        internal string Heard
        {
            get
            {
                if (_stop.IsCancellationRequested) (_, _stop) = (Note("stopped"), default);
                string all = _heard.IsEmpty ? "nothing" : string.Join(", ", _heard);
                _heard.Clear();
                return all;
            }
        }

        internal void Ask(int number, long since, string identity = "D1D1 D1D1 D1D1 D1D1")
            => Facts = Facts with { Question = new ScreenQuestion(null, number, "123 456", identity) { Since = since } };
        /// <summary>The dialog is gone.</summary>
        internal void Shut() => Facts = Facts with { Question = null };
    }

    static readonly string Desk = string.Concat(Enumerable.Repeat("D1", 32)), Attic = string.Concat(Enumerable.Repeat("A7", 32));
    static readonly ScreenPeer s_desk = new(Desk, "Desk", "10.42.0.7", 27500);

    /// <summary>Somebody with a controller in front of the display.</summary>
    sealed class Room
    {
        readonly ScreenFlow _flow;
        internal readonly Link Link = new();
        internal readonly ScreenSetupCheck.Orders Orders = new();
        internal long Now = 100_000;
        internal ScreenFacts Facts = new() { LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Holds = true };

        internal Room(params IScreenPart[] others) => _flow = new ScreenFlow(Orders, [new ScreenLink(Link), .. others]);

        internal ScreenPage Page => _flow.Page(Facts, Now);
        internal string Shows => ScreenSetupCheck.Shows(Page);
        internal bool Calls => _flow.Calls(Facts, Now);

        /// <summary>Presses one after the other, each long enough after the page
        /// came up.</summary>
        internal Room Press(params PadKey[] keys)
        {
            foreach (var key in keys)
            {
                _ = Page;
                Now += ScreenFlow.QuietMs;
                _flow.Press(key, Facts, Now);
            }
            return this;
        }

        internal void PressAtOnce(PadKey key)
        {
            _ = Page;
            _flow.Press(key, Facts, Now + 1);
        }

        /// <summary>The list with one device on it, and a call to that
        /// one.</summary>
        internal Room Called()
        {
            Link.Facts = Link.Facts with { Near = [s_desk] };
            Press(PadKey.Accept, PadKey.Accept);
            return this;
        }

        internal void Asks(int number, string identity = "D1D1 D1D1 D1D1 D1D1") => Link.Ask(number, Now, identity);

        /// <summary>Pair on the question, which begins at Reject.</summary>
        internal Room Agrees()
        {
            Press(PadKey.Up, PadKey.Accept);
            Link.Shut();
            return this;
        }

        internal void Gone() => _flow.Gone();
    }

    const string First = "PadForge / No paired PCs. Pair one here, or in a browser under Extras. Its screen can be played here then. (>Pair Another Device)";
    const string HowTo = "Turn Remote Link on in PadForge on the other device. It shows here, and you compare a short code on both screens.";
    const string TheList1 = "Pair Another Device / " + HowTo + " (>Desk = 10.42.0.7)";
    const string Ways = "Check that PadForge runs there with Remote Link on, and that its firewall lets PadForge through. Or press Pair there.";
    const string OneNo = "Not Paired / Pairing needs a yes on both devices. One of them said no, or the other one is gone.";
    const string OwnNo = "Not Paired / Nothing was paired. Two different codes mean that another device stands between the two. Try again in a network you trust.";
    const string Late = "No Answer / Nobody answered within two minutes, so nothing was paired.";

    static string Asked(string picked = "Reject", string only = "off", string changes = "off")
    {
        string all = $"(Pair, Reject, Gamepad Only {only}, Allow Remote Assignment Changes {changes})";
        return "Pair with Another Device? / Check that both screens show the same code. Identity: D1D1 D1D1 D1D1 D1D1. A paired device can drive this one\x2019s gamepad output, and unless "
            + "you limit it, its keyboard, mouse, and macros too. [123 456] " + all.Replace(picked, ">" + picked);
    }

    static void TheSwitch()
    {
        var room = new Room();
        room.Link.Facts = new ScreenLinkFacts();
        Is("no row before PadForge has read its settings", room.Page.Rows.Count.ToString(), "0");
        room.Link.Facts = new ScreenLinkFacts { Ready = true };
        room.Facts = room.Facts with { LinkRuns = false };
        Is("the first page says that it is off", room.Shows, "PadForge / Remote Link is off, so no PC can be reached. Turn it on here, or in a browser under Extras. (>Pair Another Device)");
        room.Press(PadKey.Accept);
        Is("so does the page behind it", room.Shows,
            "Remote Link Is Off / Turn it on to pair with a PC in this network. Its screen can be played here then, and the controllers here play on it. (>Turn On, Back)");
        room.Press(PadKey.Accept);
        Is("a press turns it on", room.Link.Heard, "on");
        room.Link.Facts = room.Link.Facts with { On = true, Says = "Port 27500 is in use." };
        Is("it starts", room.Shows + " " + room.Page.Busy, "Turning Remote Link On (>Back) True");
        room.Now += ScreenLink.StartMs;
        Is("or says why it does not", room.Shows + " " + room.Page.Busy, "Remote Link Did Not Start / Port 27500 is in use. (>Back) False");
        room.Link.Facts = room.Link.Facts with { Locked = true };
        Is("or that it needs its password", room.Shows, "Remote Link Is Locked / Open PadForge in a browser and type the password there. (>Back)");
        room.Link.Facts = room.Link.Facts with { Locked = false, Runs = true };
        Is("then the list is there", room.Shows, "Pair Another Device / No unpaired devices nearby. " + HowTo + " (>Back)");
        Is("and waits", room.Page.Busy);
        room.Press(PadKey.Accept);
        Is("Back leads to the first page", room.Page.Title, "PadForge");
    }

    static void TheList()
    {
        var room = new Room();
        Is("the first page leads there", room.Shows, First);
        room.Press(PadKey.Accept);
        room.Link.Facts = room.Link.Facts with { Near = [s_desk] };
        Is("a device that comes", room.Shows + " " + room.Page.Busy, TheList1 + " False");
        room.Facts = room.Facts with { Pcs = [new(Attic, "Attic", true, true)] };
        room.Link.Facts = room.Link.Facts with { Near = [new(Attic[2..] + "00", "Cellar", "10.42.0.9", 1), s_desk] };
        Is("another one stands below it, and the pick stays", room.Shows, "Pair Another Device / " + HowTo + " (>Desk = 10.42.0.7, Cellar = 10.42.0.9, Paired Devices = 1)");
        room.Link.Facts = room.Link.Facts with { Near = [] };
        Is("one that goes", room.Shows, "Pair Another Device / No unpaired devices nearby. " + HowTo + " (>Paired Devices = 1)");
        room.Press(PadKey.Back);
        Is("and the first page", room.Page.Title, "PadForge");

        // A name comes from whoever is in the network.
        string Name(string name) => PadForge.Services.InputService.NameOnScreen(name);
        Is("a name without what breaks or turns a line", Name(" De" + (char)10 + "s" + (char)0x202E + "k" + (char)0x2028 + " ") + ", " + Name(null) + ", " + Name(new string('a', 59) + char.ConvertFromUtf32(0x1F3AE)).Length,
            "Desk, Another Device, 59");
        Is("a question without an identity is nobody's", !new ScreenQuestion(null, 1, "", "").IsOf(Desk));
    }

    static void TheCall()
    {
        var room = new Room().Called();
        Is("a press calls the device", room.Link.Heard + " " + room.Shows, "ask Desk at 10.42.0.7 Connecting / Asking Desk to pair. (>Cancel)");
        room.Now += ScreenFlow.SlowMs;
        Is("a slow one", room.Shows, "No Answer Yet / " + Ways + " (>Cancel)");
        room.Now += ScreenLink.CallMs - ScreenFlow.SlowMs;
        Is("one that never answers", room.Shows + " " + room.Link.Heard, "No Connection / Desk did not answer. " + Ways + " (>Try Again, Back) stopped");
        room.Link.Facts = room.Link.Facts with { Near = [s_desk with { Host = "10.42.0.8" }] };
        room.Press(PadKey.Accept);
        Is("Try Again asks at the address it has now", room.Link.Heard + " " + room.Page.Title, "ask Desk at 10.42.0.8 Connecting");
        room.Link.Call.SetResult(false);
        Is("one that refuses the connection", room.Page.Title, "No Connection");
        room.Press(PadKey.Back);
        Is("Back leads to the list", room.Page.Title, "Pair Another Device");
        room.Press(PadKey.Accept, PadKey.Back);
        Is("Cancel stops the call", room.Link.Heard + " " + room.Page.Title, "ask Desk at 10.42.0.8, stopped Pair Another Device");
        room.Press(PadKey.Accept);
        _ = room.Link.Heard;
        room.Gone();
        Is("so does a display that goes away", room.Link.Heard + " " + room.Page.Title, "stopped PadForge");
        room.Press(PadKey.Accept, PadKey.Accept);
        room.Link.Call.SetException(new IOException("a made-up fault"));
        Is("a call that fails in its own way", room.Page.Title, "No Connection");
    }

    static void TheAnswer()
    {
        var room = new Room().Called();
        _ = room.Link.Heard;
        room.Asks(1);
        Is("the question", room.Shows, Asked());
        room.PressAtOnce(PadKey.Down);
        room.PressAtOnce(PadKey.Up);
        room.PressAtOnce(PadKey.Accept);
        Is("takes no press for half a second", room.Shows + " " + room.Link.Heard, Asked() + " nothing");
        room.Press(PadKey.Down, PadKey.Accept);
        Is("a limit", room.Shows, Asked("Gamepad Only", only: "on"));
        room.Press(PadKey.Left, PadKey.Down, PadKey.Right);
        Is("the other one, with Left and Right", room.Shows + " " + room.Link.Heard, Asked("Allow Remote Assignment Changes", changes: "on") + " limit 1, limit 1, limit 1");
        room.Press(PadKey.Up, PadKey.Up, PadKey.Up, PadKey.Accept);
        const string Waits = "Waiting for Desk / Press Pair there too, when it shows the same code. [123 456] (>Cancel)";
        Is("Pair waits for the other side, with the code", room.Shows + " " + room.Link.Heard, Waits + " yes to 1");
        room.Link.Shut();
        room.Now += 30_000;
        Is("as long as it takes", room.Shows, Waits);
        room.Link.Reply.SetResult(true);
        Is("both said yes", room.Shows, First);
        Is("the controllers stay here for all of it", room.Orders.Taken > 0);

        room = new Room().Called();
        room.Asks(1);
        room.Agrees();
        room.Link.Reply.SetResult(false);
        Is("the other one said no", room.Shows, OneNo + " (>Try Again, Back)");
        _ = room.Link.Heard;
        room.Press(PadKey.Accept);
        Is("Try Again calls it again", room.Link.Heard, "ask Desk at 10.42.0.7");
        room.Asks(2);
        room.Press(PadKey.Accept);
        Is("the first press on the question is a no", room.Shows + " " + room.Link.Heard, OwnNo + " (>Try Again, Back) no to 2");
        room.Link.Shut();
        room.Press(PadKey.Accept);
        room.Asks(3);
        room.Press(PadKey.Back);
        Is("so is Back", room.Shows + " " + room.Link.Heard, OwnNo + " (>Try Again, Back) ask Desk at 10.42.0.7, no to 3");
        room.Link.Shut();
        room.Press(PadKey.Accept);
        room.Asks(4);
        room.Agrees();
        _ = room.Link.Heard;
        room.Press(PadKey.Back);
        Is("Cancel while the other side has not answered", room.Page.Title + " " + room.Link.Heard, "Pair Another Device stopped");
        room.Link.Reply.SetResult(false);
        Is("ends it without another word", room.Page.Title, "Pair Another Device");

        room.Press(PadKey.Accept);
        room.Asks(5);
        _ = (room.Shows, room.Link.Heard);
        room.Now += ScreenLink.LimitMs;
        Is("nobody answers here", room.Shows + " " + room.Link.Heard, Late + " (>Try Again, Back) no to 5");
        room.Link.Shut();
        Is("and that stands until somebody reads it", room.Shows, Late + " (>Try Again, Back)");
    }

    static void TheVisitor()
    {
        var room = new Room();
        Is("the first page", room.Shows + " " + room.Calls, First + " False");
        room.Asks(1);
        Is("another device asks", room.Calls);
        Is("and its question comes up by itself", room.Shows, Asked());
        Is("once", !room.Calls);
        room.Agrees();
        Is("it has no name that counts", room.Page.Title, "Waiting for the Other Device");
        room.Link.Reply.SetResult(true);
        Is("both said yes", room.Shows, First);

        room.Asks(2);
        room.Agrees();
        room.Link.Reply.SetResult(false);
        Is("nobody can be called back", room.Shows, OneNo + " (>Back)");
        room.Asks(3);
        Is("the next question takes that page's place", room.Page.Id, "question 3");
        _ = room.Link.Heard;
        room.Asks(4, "A7A7 A7A7 A7A7 A7A7");
        Is("and one from another device the question's", room.Page.Id, "question 4");
        room.Press(PadKey.Accept);
        Is("the answer is for the one that is seen", room.Link.Heard, "no to 4");
        room.Link.Ask(3, room.Now);
        Is("then the older one is back", room.Page.Id, "question 3");
        room.Press(PadKey.Accept, PadKey.Accept);
        room.Link.Shut();
        Is("and after it the first page", room.Shows, First);

        room.Facts = room.Facts with { Play = new ScreenPlay(Desk, "Desk") { State = PadForge.Engine.RemotePlay.Link.LinkWatchState.Watching, Shown = true, AskedAt = 1 } };
        room.Asks(5);
        Is("over a picture it waits", room.Page == null && !room.Calls);
        room.Facts = room.Facts with { Play = null };
        Is("for the first page", room.Shows, Asked());
        room.Gone();
        Is("a display that comes back shows it again", room.Shows, Asked());
        room.Now += ScreenLink.LimitMs;
        Is("until its time is over", room.Shows, Late + " (>Back)");

        room = new Room();
        room.Link.Ask(9, room.Now - ScreenLink.LimitMs);
        Is("one whose time is over does not come up", room.Shows + " " + room.Calls, First + " False");
        room.Facts = room.Facts with { Holds = false };
        room.Asks(10);
        Is("while others have the controllers it says how to get them", room.Page.Hints[0].Text, "Hold both for a second to use the controllers here");
        room.Press(PadKey.Accept);
        Is("and an answer without them leaves them where they are", room.Orders.Taken + " " + room.Link.Heard, "0 no to 10");
    }

    /// <summary>A part that comes up by itself too, and has time.</summary>
    sealed class Guest : IScreenPart
    {
        internal bool Wants, Up;
        public IEnumerable<ScreenRow> Entries(ScreenFacts f) => [new("guest", "A Guest")];
        public bool Calls(ScreenFacts f, long now) => Wants;
        public void Open(string entry, ScreenFacts f, long now) => Up = true;
        public ScreenPage Page(ScreenFacts f, long now) => Up ? new("guest", ScreenGround.Full, "A Guest") { Rows = [new("one", "One")] } : null;
        public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now) => Close();
        public void Close() => Wants = Up = false;
        public void Dispose() { }
    }

    static void OverOthers()
    {
        var guest = new Guest();
        var room = new Room(guest);
        guest.Wants = true;
        Is("another part comes up by itself", room.Page.Title, "A Guest");
        room.Asks(1);
        Is("a question comes over it", room.Shows, Asked());
        room.Press(PadKey.Accept);
        room.Link.Shut();
        room.Press(PadKey.Accept);
        Is("and then it is back", room.Page.Title + " " + guest.Up, "A Guest True");
        room.Press(PadKey.Back);
        Is("until somebody closes it", room.Page.Title, "PadForge");
        room.Press(PadKey.Accept);
        guest.Wants = true;
        Is("over the list of devices it does not come", room.Page.Id, "near");
        room.Press(PadKey.Back);
        Is("but after it", room.Page.Title, "A Guest");
        room.Asks(2);
        _ = room.Page;
        room.Gone();
        Is("a display that goes closes both", !guest.Up && room.Shows == Asked());
    }

    /// <summary>The page in a browser shows the same question.</summary>
    static void InABrowser()
    {
        var room = new Room().Called();
        room.Asks(1);
        _ = room.Shows;
        room.Link.Shut();
        Is("an answer there, for a call from here", room.Page.Title, "Waiting for Desk");
        room.Link.Call.SetResult(true);
        Is("was a yes", room.Shows, First);
        room.Asks(2);
        _ = room.Shows;
        room.Link.Shut();
        Is("one for a device that called itself", room.Shows, First);
        room.Called();
        room.Asks(3);
        _ = room.Shows;
        room.Link.Shut();
        _ = room.Shows;
        room.Link.Call.SetResult(false);
        Is("one that was a no", room.Shows, OneNo + " (>Try Again, Back)");
        room.Press(PadKey.Back, PadKey.Back);
        room.Asks(4);
        _ = room.Shows;
        room.Link.Shut();
        Is("the next question has nothing of that call", room.Shows, First);
        room.Asks(5);
        _ = room.Shows;
        room.Now += ScreenLink.LimitMs;
        room.Link.Shut();
        Is("PadForge closes it when its time is over", room.Shows, Late + " (>Back)");
    }

    static void ThePaired()
    {
        var room = new Room();
        room.Facts = room.Facts with { Pcs = [new(Desk, "Desk", true, true), new(Attic, "Attic", false, false)] };
        Is("the first page has the paired ones", room.Shows, "PadForge / Play a paired PC on this display. (>Desk = Connected, Attic = Offline, Pair Another Device)");
        room.Press(PadKey.Down, PadKey.Down, PadKey.Accept, PadKey.Accept);
        const string Paired = "Paired Devices / Devices you have paired with for Remote Link. Revoke one to stop it connecting. It would have to pair again.";
        Is("their page", room.Shows, Paired + " (>Desk = Connected, Attic = Offline)");
        room.Press(PadKey.Down, PadKey.Accept);
        const string Question = "Revoke Attic? / It can no longer connect, and its screen cannot be played here. To use it again, both devices compare a code once more. (>Cancel, Revoke)";
        Is("a press asks first", room.Shows, Question);
        room.Press(PadKey.Accept);
        Is("Cancel stands first", room.Shows + " " + room.Link.Heard, Paired + " (Desk = Connected, >Attic = Offline) nothing");
        room.Press(PadKey.Accept, PadKey.Down, PadKey.Accept);
        Is("Revoke revokes it", room.Link.Heard, "revoke " + Attic);
        room.Facts = room.Facts with { Pcs = [new(Desk, "Desk", true, true)] };
        Is("and it is gone from the list", room.Shows, Paired + " (>Desk = Connected)");
        room.Facts = room.Facts with { Pcs = [new(Attic, "Attic", false, false)] };
        room.Press(PadKey.Accept);
        Is("paired again, the question begins with Cancel again", room.Shows, Question);
        room.Press(PadKey.Accept);
        room.Facts = room.Facts with { Pcs = [] };
        Is("none is left", room.Shows, "Paired Devices / No paired devices.");
        room.Press(PadKey.Accept);
        Is("a press leads back then", room.Page.Title, "Pair Another Device");
        room.Press(PadKey.Back);
        Is("Back leads out again", room.Shows, First);
    }

    /// <summary>With the display's own thread (StreamClient.cs).</summary>
    static void TheThread()
    {
        ScreenSetupCheck.TakeTheClock();
        var link = new Link();
        using var box = new ScreenSetupCheck.Box(link);
        Is("the first page is there", Until(() => box.Client.Page?.Title == "PadForge" && box.Pads.Held));
        ScreenSetupCheck.Later(ScreenLight.HeldMs);
        Is("after ten minutes the display is black", Until(() => box.Client.Page == null));
        link.Ask(1, PadForge.Engine.Menus.MenuClock.NowMs);
        Is("a question lights it", Until(() => box.Client.Page?.Id == "question 1"));
        box.Press(PadKey.Up, PadKey.Accept);
        link.Shut();
        Is("a yes waits", Until(() => box.Client.Page?.Id == "waits"));
        ScreenSetupCheck.Later(ScreenLight.HeldMs);
        Thread.Sleep(250);
        Is("and the code stays on the display", box.Client.Page?.PairCode ?? "", "123 456");
        Is("a PC that connects now leaves the controllers here", box.Client.Place().Used);
        link.Reply.SetResult(true);
        Is("until both are linked", Until(() => box.Client.Page?.Title == "PadForge"));
        Is("one that connects later has them", !box.Client.Place().Used);

        // Somebody left the settings open.
        box.Press(PadKey.Down, PadKey.Accept);
        Is("another page is up", Until(() => box.Client.Page?.Title == "Settings"));
        link.Ask(2, PadForge.Engine.Menus.MenuClock.NowMs);
        Is("a question comes over it", Until(() => box.Client.Page?.Id == "question 2"));
        box.Press(PadKey.Accept);
        link.Shut();
        Is("the answer has its page", Until(() => box.Client.Page?.Id == "over"));
        box.Press(PadKey.Accept);
        Is("and then the settings are back", Until(() => box.Client.Page?.Title == "Settings"));
    }

    // ----- with PadForge itself --------------------------------------------

    /// <summary>The other device: a second end of Remote Link in this program,
    /// with an identity of its own.</summary>
    sealed class Other : IDisposable
    {
        readonly BlockingCollection<bool> _answers = new();
        readonly PeerIdentity _identity = PeerIdentity.Generate();
        internal readonly LinkServer End;
        internal volatile string Sas;

        internal Other()
        {
            End = new LinkServer(_identity, new PeerTrustStore(), asked =>
            {
                Sas = asked.Sas;
                return _answers.TryTake(out bool yes, TimeSpan.FromSeconds(20)) && yes;
            }, new byte[] { 1, 0, 1 });
            if (!PlayCheck.Start(End)) throw new IOException("no port is free");
        }

        internal string Fingerprint => _identity.FingerprintHex;
        internal ScreenPeer Peer => new(Fingerprint, "Other", "127.0.0.1", End.Port);
        internal void Says(bool yes) => _answers.Add(yes);
        public void Dispose() => End.Dispose();
    }

    static int WithPadForge(string sdl)
    {
        string folder = Directory.CreateTempSubdirectory("screen-link").FullName, settings = Path.Combine(folder, "PadForge.xml");
        var free = new TcpListener(IPAddress.Any, 0);
        free.Start();
        int port = ((IPEndPoint)free.LocalEndpoint).Port;
        free.Stop();
        File.WriteAllText(settings, $"<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<PadForgeSettings>\n  <AppSettings>\n    <RemoteLinkPort>{port}</RemoteLinkPort>\n  </AppSettings>\n</PadForgeSettings>\n");
        Environment.SetEnvironmentVariable("PADFORGE_SETTINGS_FILE", settings);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, _ => { });
        var host = new CoreHost(() => new CheckGadget(), AppContext.BaseDirectory, _ => { });
        try
        {
            if (!host.Start(TimeSpan.FromMinutes(1)))
            {
                Console.WriteLine("RESULT PadForge's services did not start");
                return 1;
            }
            Pairs(new ScreenPairing(() => host.Input), host, port);
        }
        finally
        {
            host.Stop(TimeSpan.FromSeconds(30));
            Directory.Delete(folder, true);
        }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static void Pairs(ScreenPairing box, CoreHost host, int port)
    {
        Is("PadForge has read its settings, and Remote Link is off", box.Now.Ready && !box.Now.On && !box.Now.Runs);
        box.TurnOn();
        bool runs = Until(() => box.Now.Runs, 10);
        Is("the display turns it on", runs ? "so" : $"on: {box.Now.On}, engine: {host.Input.Engine?.IsRunning}, says: {box.Now.Says}", "so");
        if (!runs) return;

        int Paired() => host.Input.PairedPcs.Peers.Count;
        bool Linked(Other other) => host.Input.LinkForPlay.IsPeerConnected(other.Fingerprint);
        // A question that is there on this side, and the code that both show.
        ScreenQuestion Question(Other other)
        {
            Until(() => box.Now.Question?.IsOf(other.Fingerprint) == true && other.Sas != null, 10);
            var q = box.Now.Question;
            Is("  the question is there, with the code of the other side", q != null && Regex.Replace(q.Code, "[^0-9]", "") == other.Sas && q.Code.Length == 7);
            return q;
        }
        bool? Ends(Task<bool> what) => what.Wait(TimeSpan.FromSeconds(10)) ? what.Result : null;
        string Stands(Other other, bool? answer) => $"{answer?.ToString() ?? "no end"}, {(Linked(other) ? "linked" : "not linked")}, {Paired()} paired, {(Until(() => box.Now.Question == null, 3) ? "no question" : "a question")}";

        using (var other = new Other())
        {
            Console.WriteLine("called from here, yes on both sides");
            var call = box.Ask(other.Peer, default);
            var q = Question(other);
            other.Says(true);
            box.Limit(q, gamepadOnly: true, assignments: null);
            Is("  a limit reaches the dialog", Until(() => box.Now.Question?.GamepadOnly == true));
            Is("  it ends", Stands(other, Ends(box.Answer(box.Now.Question, true, default))), "True, linked, 1 paired, no question");
            Is("  so does the call", Ends(call) == true);
            Is("  with the limit", host.Input.PairedPcs.Peers[0].GamepadOnly);
            box.Revoke(other.Fingerprint);
            Is("  revoked, it is gone", Until(() => Paired() == 0 && !Linked(other)));
        }
        using (var other = new Other())
        {
            Console.WriteLine("called from here, no on the other side after a yes here");
            var call = box.Ask(other.Peer, default);
            var answer = box.Answer(Question(other), true, default);
            Is("  this side waits", !answer.Wait(1000));
            other.Says(false);
            Is("  it ends", Until(() => Paired() == 0) ? Stands(other, Ends(answer)) : Stands(other, Ends(answer)) + ", kept", "False, not linked, 0 paired, no question");
            Is("  so does the call", Ends(call) == false);
        }
        using (var other = new Other())
        {
            Console.WriteLine("called from here, no here");
            var call = box.Ask(other.Peer, default);
            var q = Question(other);
            other.Says(true);
            Is("  it ends", Stands(other, Ends(box.Answer(q, false, default))), "False, not linked, 0 paired, no question");
            Is("  so does the call", Ends(call) == false);
        }
        using (var other = new Other())
        {
            Console.WriteLine("called from there, yes on both sides");
            var call = other.End.ConnectAsync("127.0.0.1", port, Array.Empty<RemotePeerDeviceInfo>());
            var q = Question(other);
            other.Says(true);
            Is("  it ends", Stands(other, Ends(box.Answer(q, true, default))), "True, linked, 1 paired, no question");
            Is("  there too", Ends(call) == true);
            box.Revoke(other.Fingerprint);
            Is("  revoked, it is gone", Until(() => Paired() == 0 && !Linked(other)));
        }
        using (var other = new Other())
        {
            Console.WriteLine("called from there, and here it is stopped before the other side answers");
            _ = other.End.ConnectAsync("127.0.0.1", port, Array.Empty<RemotePeerDeviceInfo>());
            using var stop = new CancellationTokenSource();
            var answer = box.Answer(Question(other), true, stop.Token);
            Is("  this side waits", !answer.Wait(500));
            stop.Cancel();
            Is("  it ends", Until(() => answer.IsCompleted && Paired() == 0) ? Stands(other, Ends(answer)) : Stands(other, Ends(answer)) + ", kept", "False, not linked, 0 paired, no question");
            other.Says(true);
            Thread.Sleep(500);
            Is("  and a late yes there changes nothing", Stands(other, false), "False, not linked, 0 paired, no question");
        }
        using (var other = new Other())
        {
            Console.WriteLine("the link drops as soon as it is there");
            var server = host.Input.LinkForPlay;
            int drops = 0;
            void Drop(LinkServer.LinkStatus status)
            {
                if (status.Kind == LinkServer.LinkStatusKind.PeerConnected && Interlocked.Increment(ref drops) == 1) server.RevokePeer(other.Fingerprint);
            }
            server.StatusChanged += Drop;
            _ = box.Ask(other.Peer, default);
            var q = Question(other);
            other.Says(true);
            Is("  both have said yes, so it is paired", $"{Ends(box.Answer(q, true, default))}, {drops > 0}, {Paired()} paired", "True, True, 1 paired");
            Thread.Sleep(500);
            Is("  and stays so", Paired() == 1);
            server.StatusChanged -= Drop;
            box.Revoke(other.Fingerprint);
            Is("  revoked, it is gone", Until(() => Paired() == 0 && !Linked(other)));
        }
        {
            Console.WriteLine("twelve strangers call at once");
            var strangers = Enumerable.Range(0, 12).Select(_ => new Other()).ToList();
            var calls = strangers.Select(s => s.End.ConnectAsync("127.0.0.1", port, Array.Empty<RemotePeerDeviceInfo>())).ToList();
            foreach (var s in strangers) s.Says(true);
            int asked = 0;
            while (Until(() => box.Now.Question != null, 3) && asked < 20)
            {
                asked++;
                _ = Ends(box.Answer(box.Now.Question, false, default));
            }
            Is("  PadForge asks about eight of them at most, and a no to each ends it", asked is > 0 and <= 8 && Paired() == 0 ? "so" : $"{asked} questions, {Paired()} paired", "so");
            Is("  each call ends", calls.All(c => Ends(c) == false));
            foreach (var s in strangers) s.Dispose();
            using var other = new Other();
            _ = other.End.ConnectAsync("127.0.0.1", port, Array.Empty<RemotePeerDeviceInfo>());
            var q = Question(other);
            other.Says(true);
            Is("  the next one pairs", Stands(other, Ends(box.Answer(q, true, default))), "True, linked, 1 paired, no question");
            box.Revoke(other.Fingerprint);
        }
        Console.WriteLine("nobody is there");
        Is("  a call to a port that nobody listens on ends", Ends(box.Ask(new(Desk, "Nobody", "127.0.0.1", 9), default)) == false);
    }

    // ----- for the drawing -------------------------------------------------

    /// <summary>The pages of the pairing, for the check of the drawing
    /// (DisplayCheck.cs).</summary>
    internal static List<(string Name, ScreenPage Page)> Samples()
    {
        var all = new List<(string, ScreenPage)>();
        var room = new Room();
        room.Facts = room.Facts with { Labels = OskFamily.PlayStation };
        void Add(string name) => all.Add((name, room.Page));
        Add("first-pair");
        room.Press(PadKey.Accept);
        Add("near-none");
        room.Facts = room.Facts with { Labels = OskFamily.Xbox, Pcs = [new(Desk, "DESKTOP-7GK2LQ1", true, true), new(Attic, "Living Room", false, false)] };
        room.Link.Facts = room.Link.Facts with { Near = [new("1111A0F377C209BE", "LAPTOP-0R81TBQ", "10.42.0.124", 1), new("22", "A computer whose name somebody made as long as it can be", "10.42.0.31", 1), s_desk] };
        Add("near");
        room.Press(PadKey.Accept);
        Add("calls");
        room.Now += ScreenFlow.SlowMs;
        Add("calls-slow");
        room.Link.Ask(1, room.Now, "1111 A0F3 77C2 09BE");
        Add("question");
        room.Press(PadKey.Up, PadKey.Accept);
        room.Link.Shut();
        Add("waits");
        room.Link.Reply.SetResult(false);
        Add("not-paired");
        room.Press(PadKey.Back);
        room.Press(PadKey.Accept);
        room.Link.Call.SetResult(false);
        Add("no-connection");
        room.Press(PadKey.Accept);
        room.Link.Ask(2, room.Now, "1111 A0F3 77C2 09BE");
        room.Press(PadKey.Accept);
        room.Link.Shut();
        Add("own-no");
        room.Press(PadKey.Back, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Accept);
        Add("paired");
        room.Press(PadKey.Accept);
        Add("revoke");
        room = new Room();
        room.Link.Facts = room.Link.Facts with { On = false };
        room.Press(PadKey.Accept);
        Add("link-off");
        return all;
    }
}
