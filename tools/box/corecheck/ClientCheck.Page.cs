// CoreCheck --playpage: Extras' Remote Play on the box
// (model/PageRoot.RemotePlay.cs). What its page says of the paired PCs, its
// switch for the display and its two orders, against the display's own thread
// with the stand-ins of --client (ClientCheck.cs).
using System.ComponentModel;
using BoxModel;
using PadForge.Engine.RemoteLink;
using PadForge.Services.RemotePlay.Watch;

static partial class ClientCheck
{
    internal static async Task<int> RunPage()
    {
        SetUpCheck.Layouts();
        PeerIdentity own = PeerIdentity.Generate(), theirs = PeerIdentity.Generate(), olds = PeerIdentity.Generate();
        LinkServer Make(PeerIdentity mine, byte[] knows, params PeerIdentity[] others)
        {
            var trust = new PeerTrustStore();
            foreach (var other in others) trust.Grant(other.PublicKey, "other", "2026-12-01T00:00:00Z", true, false);
            return new LinkServer(mine, trust, _ => false, knows);
        }
        s_pcId = theirs.FingerprintHex;
        using var end = Make(own, [1, 0, 1], theirs, olds);
        using var pcs = Make(theirs, [1, 0, 1], own);
        using var before = Make(olds, [1, 0], own);
        var pc = new Pc(pcs);
        foreach (var other in new[] { pcs, before })
        {
            if (PlayCheck.Start(other) && (end.IsRunning || PlayCheck.Start(end)) && await end.ConnectAsync("127.0.0.1", other.Port, Array.Empty<RemotePeerDeviceInfo>())) continue;
            Console.WriteLine("RESULT the ends of Remote Link did not meet");
            return 1;
        }

        using (var box = new Box())
        {
            var page = new RemotePlayRoot();
            bool isOn = false;
            page.Use(box, box.Client, () => isOn);
            box.Client.Start();
            Comes("the display is opened", () => box.Screen.Runs);

            page.Look();
            Is("no display is there", Display(page), "on, none: No display is connected.");
            box.Screen.Taken = true;
            page.Look();
            Is("a desktop has it", Display(page), "on, none: A desktop or another program is using the display. PadForge takes it when that program ends.");
            box.Screen.Taken = false;
            page.Look();
            Is("Remote Link is off", Says(page), "LinkOff: Remote Link is off, so no PC can be reached.");
            isOn = true;
            box.Engine = false;
            page.Look();
            Is("the engine is stopped", Says(page), "EngineStopped: The engine is stopped, so no PC can be reached. Start it on the Home page.");
            box.Engine = true;
            page.Look();
            Is("it is on and does not run", Says(page), "LinkDown: Remote Link is turned on, but it is not running. The Remote Link page says why.");
            box.Own = end;
            page.Look();
            Is("no PC is paired", Says(page), "NoPcs: No PC is paired yet.");
            ThePcs(box, page, olds.FingerprintHex);
            TheOrders(box, page, pc);
            TheSwitch(box, page, pc);
            TheSizes(box, page);
            ThePageSounds(box, page);
        }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>The status line, and each PC with its state and its
    /// buttons.</summary>
    static string Says(RemotePlayRoot page) => page.Status + ": " + page.StatusText + string.Concat(page.Pcs.Select(pc
        => $"\n  {pc.Name}: {pc.StateText}{(pc.IsReady ? " [Watch]" : "")}{(pc.CanShow ? " [Show]" : "")}{(pc.IsShown ? " shown" : "")}"));

    static string Display(RemotePlayRoot page) => $"{(page.UsesDisplay ? "on" : "off")}, {(page.HasDisplay ? "there" : "none")}: {page.DisplayText}";

    const string Ready = "Ready to watch: Desk.\n  Desk: Ready [Watch] [Show]";

    static void ThePcs(Box box, RemotePlayRoot page, string old)
    {
        box.Pcs = [("FF", "Attic"), (old, "Den")];
        page.Look();
        Is("one PC is away and one is too old", Says(page), "NoneReady: No paired PC can be watched right now."
            + "\n  Attic: Not connected\n  Den: Connected, but it needs PadForge 7 with Remote Play on.");
        Is("Watch says why it cannot", page.Pcs[0].WatchText + " " + page.Pcs[1].WatchText,
            "This PC is not connected. Start PadForge there and check that Remote Link is on. Connected, but it needs PadForge 7 with Remote Play on.");
        Is("and nothing is ready for Home", !page.IsReady);

        var den = page.Pcs[1];
        box.Pcs = [(old.ToLowerInvariant(), "Den"), (s_pcId.ToLowerInvariant(), "Desk"), ("FF", "Attic")];
        page.Look();
        Is("a third can be watched", Says(page), "Ready: Ready to watch: Desk.\n  Den: Connected, but it needs PadForge 7 with Remote Play on."
            + "\n  Desk: Ready [Watch] [Show]\n  Attic: Not connected");
        Is("Home has it", page.IsReady);
        Is("a PC that moved is the same row", ReferenceEquals(den, page.Pcs[0]));
        var pcs = box.Pcs;
        (box.Calls, box.Pcs) = ("EE", [.. pcs, ("EE", "Cellar")]);
        page.Look();
        Is("one that is just being paired has no row yet", page.Pcs.Count == pcs.Length);
        box.Calls = null;
        page.Look();
        Is("and has one after that", page.Pcs.Count == pcs.Length + 1);
        box.Pcs = pcs;
        page.Look();
        var desk = page.Pcs[1];
        Is("the address behind Watch names that PC", desk.Id.Length == 16 && BoxPlay.Pick(box.Own.ConnectedFingerprints(), desk.Id) == s_pcId);

        int told = 0;
        void Tell(object from, PropertyChangedEventArgs what) => told++;
        page.PropertyChanged += Tell;
        foreach (var row in page.Pcs) row.PropertyChanged += Tell;
        page.Pcs.CollectionChanged += (_, _) => told++;
        page.Look();
        Is("nothing changed, so the page is told nothing", told == 0);
        box.Pcs = [(s_pcId, "Office")];
        page.Look();
        Is("two are gone, and the third has another name", Says(page), "Ready: Ready to watch: Office.\n  Office: Ready [Watch] [Show]");
        Is("on the same row", ReferenceEquals(desk, page.Pcs[0]) && told > 0);
        box.Pcs = [(s_pcId, "Desk")];
        page.Look();
    }

    static void TheOrders(Box box, RemotePlayRoot page, Pc pc)
    {
        void Shows(string what, string wanted) => Comes(what, () => { page.Look(); return Says(page); }, "Ready: " + wanted);
        int orders = 0;
        page.Ordered += () => orders++;

        Is("no display is there", Display(page), "on, none: No display is connected.");
        page.Show(page.Pcs[0]);
        box.Screen.Plug(s_tv with { Name = "" });
        Comes("one comes, without a name", () => { page.Look(); return Display(page); }, "on, there: HDMI-1, 1920 x 1080, 60 Hz");
        box.Screen.Plug(s_tv with { Name = "Big TV", Width = 3840, Height = 2160, MilliHertz = 59940 });
        Comes("and one with a name", () => { page.Look(); return Display(page); }, "on, there: Big TV, 3840 x 2160, 59.94 Hz");
        Stays("Show on Display, with no display, asked for nothing", () => pc.HeardNothing && orders == 0);
        box.Screen.Plug(s_tv);
        Until(() => box.Client.Shown.On == s_tv);

        page.Show(page.Pcs[0]);
        Is("Show on Display asks the PC for its screen", pc.Next(), Playing);
        Is("and the page looks again soon", orders == 1);
        Shows("the page has Stop while the PC is asked", Ready + " shown");
        pc.Allow();
        Comes("its picture comes", () => box.Screen.Pictures > 5 && box.Client.Page == null);
        page.Look();
        Is("and has Stop still", Says(page), "Ready: " + Ready + " shown");
        Is("which says what it does", page.Pcs[0].ShowText, "Stops showing this PC on the display connected to this device.");

        box.Client.Stop("FF");
        Stays("an order that came too late, for another PC, stops nothing", () => pc.HeardNothing && box.Client.Shown.Pc != null);
        page.Stop(page.Pcs[0]);
        Is("Stop tells the PC", pc.Next(), Leaves);
        Shows("and the page has Show on Display again", Ready);
        Comes("the display has its first page", () => box.Shows, FirstPage);

        // Stop, while the menu over the picture is up.
        page.Show(page.Pcs[0]);
        Is("once more", pc.Next(), Playing);
        pc.Allow();
        Comes("its picture comes again", () => box.Client.Page == null && box.Client.Shown.Pc != null && box.Client.Numbers() is { State: PadForge.Engine.RemotePlay.Link.LinkWatchState.Watching });
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu bring the menu", () => box.Pads.Held && box.Client.Page?.Id == "menu");
        page.Stop(page.Pcs[0]);
        Is("Stop ends the picture under it", pc.Next(), Leaves);
        Comes("and the menu goes with it", () => box.Shows, FirstPage);

        // The PC ends it itself.
        page.Show(page.Pcs[0]);
        pc.Next();
        Shows("asked again", Ready + " shown");
        pc.End("""{"type":"ended","why":"off"}""");
        Shows("a PC that says no is not shown", Ready);
    }

    static void TheSwitch(Box box, RemotePlayRoot page, Pc pc)
    {
        page.Show(page.Pcs[0]);
        pc.Next();
        pc.Allow();
        Is("no picture of a PC is on the display yet", !page.ShowsPc);
        Comes("a picture is on the display", () => { page.Look(); return page.Pcs[0].IsShown && box.Client.Page == null; });
        // The tiles of the Magnifier, the Touchpad Overlay and the Touch
        // Controller read it (web/pages/extras.js, waitsForPicture).
        Is("and the page's other tiles know it", page.ShowsPc);
        var first = box.Screen;
        page.UsesDisplay = false;
        page.Look();
        Is("the switch stays where the user put it", !page.UsesDisplay);
        Is("off: the PC hears that nobody watches", pc.Next(), Leaves);
        Comes("the box lets go of the display", () => first.Closed && first.Source == null);
        Comes("and no picture of a PC is on it", () => { page.Look(); return !page.ShowsPc; });
        Comes("and says that it uses none", () => { page.Look(); return Display(page); }, "off, none: While this is off, a desktop or another program can use the display.");
        Is("no controller is held", !box.Pads.Held);
        Comes("the file keeps it", () => box.FileSays.Contains("\"On\":false"));
        page.Show(page.Pcs[0]);
        Stays("Show on Display does not turn it on", () => box.Opened == 1 && pc.HeardNothing);
        // A page that has not looked again still has the button.
        box.Client.Watch(s_pcId);
        Stays("nor does an order from a page that has not seen it yet", () => box.Opened == 1 && box.Client.Shown == default && pc.HeardNothing);

        page.UsesDisplay = true;
        Comes("on: the display is opened again", () => box.Opened == 2 && box.Screen.Runs);
        box.Screen.Plug(s_tv);
        Comes("and has its first page", () => box.Shows, FirstPage);
        Comes("the page has it too", () => { page.Look(); return Display(page); }, "on, there: TV, 1920 x 1080, 60 Hz");
        page.Show(page.Pcs[0]);
        Is("a PC can be shown on it", pc.Next(), Playing);
        page.Stop(page.Pcs[0]);
        Is("and stopped", pc.Next(), Leaves);

        Is("the rest of the box knows the display", box.Seen == s_tv);
        box.More.Stands = true;
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held && box.Shows.Contains("A Shelf"));
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Down, PadKey.Accept);
        box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Comes("a page has its keyboard up", () => box.Pads.Typing != null);
        box.Client.Use(false);
        Comes("the display is turned off under it, and nothing is typed any more", () => box.Pads.Typing == null && !box.Pads.Held);
        (box.More.Keys, box.More.Stands) = (null, false);
        Comes("a change made elsewhere moves the switch", () => { page.Look(); return !page.UsesDisplay; });
        Comes("and the rest of the box knows that there is none", () => box.Seen == null);
        for (int i = 0; i < 20; i++) page.UsesDisplay = i % 2 == 0;
        Comes("the last of many turns counts", () => { page.Look(); return !page.UsesDisplay && !box.Client.Uses && box.Client.Shown.On == null; });
        box.Client.Use(null);
        Comes("and with the box's own choice it is on again", () => { page.Look(); return page.UsesDisplay && box.Client.Uses; });

        // Both reach the display before the page looks again.
        bool taken = false;
        page.UsesDisplay = false;
        box.Client.Use(true, () => Volatile.Write(ref taken, true));
        Comes("the display has taken the user's choice and one from elsewhere", () => Volatile.Read(ref taken));
        page.Look();
        Is("the later one counts", page.UsesDisplay && box.Client.Uses);
    }

    /// <summary>The display's size and rate, as the page picks them.</summary>
    static void TheSizes(Box box, RemotePlayRoot page)
    {
        string Says()
        {
            page.Look();
            return page.Mode + " of " + string.Join(" | ", page.Modes);
        }
        void Has(params ScreenMode[] modes) => box.Screen.Offer = new ScreenOffer { Modes = modes };
        Comes("the display is opened", () => box.Screen.Runs && !box.Screen.Closed);
        Is("nothing to pick from while no display is there", Says() == "0 of " && !page.HasModes);
        Has(new(1920, 1080, 120_000), new(3840, 2160, 30_000), new(1920, 1080, 59_940));
        Is("the display's own choice stands first, then all of them", Says(), "0 of Automatic, 1920 x 1080, 120 Hz | 3840 x 2160, 30 Hz | 1920 x 1080, 120 Hz | 1920 x 1080, 59.94 Hz");
        Is("and there is a list", page.HasModes);
        page.Mode = 3;
        Is("a pick stays where the user put it", page.Mode == 3 && Says().StartsWith("3 of "));
        Comes("the display is asked for it", () => box.Screen.Wish is { Width: 1920, Height: 1080, MilliHertz: 59_940 });
        Comes("the file keeps it", () => box.FileSays.Contains("\"Width\":1920,\"Height\":1080,\"MilliHertz\":59940"));
        Comes("and the page reads it there", () => Says().StartsWith("3 of ") && box.Client.Modes.Picked == new ScreenMode(1920, 1080, 59_940));
        Has(new(1920, 1080, 60_000), new(1280, 720, 60_000));
        Is("a display without that rate shows the nearest", Says(), "1 of Automatic, 1920 x 1080, 60 Hz | 1920 x 1080, 60 Hz | 1280 x 720, 60 Hz");
        Has(new ScreenMode(1280, 720, 60_000));
        Is("one without that size its own", Says(), "0 of Automatic, 1280 x 720, 60 Hz | 1280 x 720, 60 Hz");
        page.Mode = 9;
        Is("there is no ninth one", page.Mode == 0 && Says().StartsWith("0 of "));
        box.Settings.Try(new ScreenWish { Width = 1920, Height = 1080, MilliHertz = 50_000 });
        box.WakesIt();
        Comes("another mode is tried on the display's own page", () => box.Screen.Wish is { MilliHertz: 50_000 });
        page.Mode = 1;
        Comes("another pick takes its place", () => box.Client.Modes.Picked == new ScreenMode(1280, 720, 60_000));
        Comes("and the trial is over", () => box.Screen.Wish is { Width: 1280, Height: 720, MilliHertz: 60_000 } && !box.Settings.Tries);
        page.Mode = 0;
        Comes("and Automatic ends it", () => box.Client.Modes.Picked == default && box.Screen.Wish is { Width: 0, Height: 0, MilliHertz: 0 } && Says().StartsWith("0 of "));
        Comes("in the file too", () => !box.FileSays.Contains("Width"));
        box.Screen.Offer = ScreenOffer.None;
        Is("no list without a display", Says() == "0 of " && !page.HasModes);
    }

    /// <summary>HDR, and what a PC is heard on.</summary>
    static void ThePageSounds(Box box, RemotePlayRoot page)
    {
        void Shows(string what, Func<bool> so) => Comes(what, () => { page.Look(); return so(); });
        Is("no HDR without a display", !page.HasHdr && page.UsesHdr);
        box.Screen.Plug(s_tv with { Hdr = true, Turn = 40 });
        Shows("a display with HDR has the switch", () => page.HasHdr && page.UsesHdr);
        page.UsesHdr = false;
        page.Look();
        Is("it stays where the user put it", !page.UsesHdr);
        Shows("the display's thread takes it, and the file", () => !page.UsesHdr && !box.Client.UsesHdr && box.FileSays.Contains("\"Hdr\":false"));
        page.UsesHdr = true;
        Shows("and on again", () => page.UsesHdr && box.Client.UsesHdr && !box.FileSays.Contains("Hdr"));

        string Outputs()
        {
            page.Look();
            return page.Output + " of " + string.Join(" | ", page.Outputs);
        }
        Is("without a sound card there is the box's own choice", Outputs(), "0 of Automatic");
        box.Cards = [("tv", "TV"), ("usb", "Headphones")];
        Is("then each card", Outputs(), "0 of Automatic | TV | Headphones");
        page.Output = 2;
        Is("a pick stays", Outputs(), "2 of Automatic | TV | Headphones");
        Comes("and the sound goes there", () => box.Speaker.Picked, "usb, 0");
        page.Channels = 2;
        Comes("with the channels that are picked", () => box.Speaker.Picked, "usb, 6");
        Shows("the file keeps both", () => page is { Output: 2, Channels: 2 } && box.FileSays.Contains("\"Output\":\"usb\",\"Channels\":6"));
        box.Cards = [("tv", "TV")];
        Is("a card that is unplugged stays the one", Outputs(), "2 of Automatic | TV | (Unavailable Device)");
        page.Output = 9;
        page.Channels = -1;
        Is("there is no such place", page is { Output: 2, Channels: 2 });
        page.Output = 0;
        page.Channels = 0;
        Comes("and the box's own choice again", () => box.Speaker.Picked, "the display's own, 0");
        Shows("in the file too", () => page is { Output: 0, Channels: 0 } && !box.FileSays.Contains("Output") && !box.FileSays.Contains("Channels") && Outputs() == "0 of Automatic | TV");

        // Each output keeps how the user wants to hear it.
        var one = new ScreenOutput("check one", "Earbuds", 2);
        box.Speaker.Turn(one);
        Shows("the output that plays has settings", () => page.Sound is { Title: "Settings for Earbuds", IsKnown: true, IsStereo: true });
        page.Sound.Shape.CrossfeedLevel = 2;
        Is("a pick is that output's", WatchOutputs.Shared.ShapeOf("check one").CrossfeedLevel, 2);
        box.Speaker.Turn(new ScreenOutput("check two", "Receiver", 8));
        Shows("another has its own", () => page.Sound is { Title: "Settings for Receiver", IsStereo: false, Shape.CrossfeedLevel: 0 });
        box.Speaker.Turn(one);
        Shows("and the first still has what was picked", () => page.Sound is { Title: "Settings for Earbuds", Shape.CrossfeedLevel: 2 });
        WatchOutputs.Shared.Keep("check one", "Earbuds", new PadForge.Engine.Sound.SoundShape { CrossfeedLevel = 1 });
        Is("a pick on the display's own page comes here", page.Sound.Shape.CrossfeedLevel, 1);
    }

    static void Is(string what, int got, int wanted) => Is(what, got.ToString(), wanted.ToString());
}
