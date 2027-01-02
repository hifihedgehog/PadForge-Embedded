// CoreCheck --display: the pages of the box's own display
// (model/screen/ScreenPages.cs). Which page each state gives and what it says,
// where the pick stands, which presses count, what the menu changes, what the
// PC has to hear again, and when the display goes black.
//
// The words that PadForge's own Remote Play page has too are held against that
// page, as the program carries it.
//
// It also draws the pages (model/screen/ScreenPainter.cs) at the sizes displays
// have: nothing may lie over something else or stand out of the display, a
// page that is drawn over another looks as if it were drawn alone, and the code
// for a phone's camera reads as the address. With a folder's name it writes the
// pages there as pictures, to be looked at.
using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services.RemotePlay;
using SkiaSharp;

static class DisplayCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    /// <summary>Notes what the pages order.</summary>
    sealed class Orders : IScreenOrders
    {
        readonly List<string> _all = new();
        public void Watch(string fingerprint) => _all.Add("watch " + fingerprint);
        public void Stop() => _all.Add("stop");
        public void View(ScreenView v)
            => _all.Add($"view {v.Quality} {(v.Sound ? "sound" : "silent")} [{v.Display}] {v.Pointer}" + (v.Custom ? $" custom {v.Lines} {v.Frames} {v.Kbit} {v.Codec ?? "any"}" : ""));
        public void Take() => _all.Add("take");
        public void Give() => _all.Add("give");
        /// <summary>What was ordered since the last call.</summary>
        internal string Heard()
        {
            string all = _all.Count == 0 ? "nothing" : string.Join(", ", _all);
            _all.Clear();
            return all;
        }
    }

    const string Desk = "D1", Attic = "A2", Old = "O3";

    /// <summary>A box with three PCs, one of them connected and new enough,
    /// whose screen has the controllers.</summary>
    static ScreenFacts Facts(ScreenPlay play = null) => new()
    {
        Pcs = [new(Attic, "Attic", false, false), new(Desk, "Desk", true, true), new(Old, "Old", true, false)],
        LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Address = "http://box.local:8088", Holds = true, Others = true, Play = play,
    };

    static ScreenPlay Play(LinkWatchState state, bool shown = false, bool held = false, string why = "", long until = 0, long asked = 1000)
        => new(Desk, "desk") { State = state, Shown = shown, Held = held, Why = why, Until = until, AskedAt = asked };

    static string Shows(ScreenPage p) => p == null ? "the picture" : $"{p.Ground}: {p.Title}" + (p.Line.Length > 0 ? " / " + p.Line : "")
        + (p.Rows.Count == 0 ? "" : " (" + string.Join(", ", p.Rows.Select(r => (r.Id == p.Picked ? ">" : "") + r.Text + (r.Off ? " off" : ""))) + ")");

    internal static int Run(string[] args)
    {
        SetUpCheck.Layouts();
        if (args.Length > 2 && args[^2] == "--fonts") (BoxText.DebianFonts, args) = (args[^1], args[..^2]);
        if (args.Length > 1 && args[1] == "--languages") return DisplayLanguages.All(Samples);
        if (args.Length > 2) return DisplayLanguages.Write(args[1], args[2..], Samples);
        if (args.Length > 1) return DisplayPictures.Write(args[1], Samples());
        TheStates();
        TheEnds();
        TheWords();
        TheFirstPage();
        ThePick();
        EarlyPresses();
        AShortState();
        TheMenu();
        TheCustom();
        ThePicks();
        TheLight();
        TwoPages();
        TheParts();
        TheLayers();
        s_failed += DisplayPictures.Check(Samples());
        s_failed += DisplayLanguages.Check(Samples);
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static ScreenPage New(ScreenFacts f, long now) => new ScreenFlow(new Orders()).Page(f, now);

    /// <summary>Pages of every kind, for the drawing.</summary>
    static List<(string Name, ScreenPage Page)> Samples()
    {
        var all = new List<(string, ScreenPage)>();
        void Add(string name, ScreenFacts f, long now = 1100, bool menu = false)
        {
            var flow = new ScreenFlow(new Orders());
            flow.Page(f, now);
            if (menu) flow.Called(f);
            all.Add((name, flow.Page(f, now)));
        }
        Add("first", Facts() with { Pcs = [new(Desk, "DESKTOP-7GK2LQ1", true, true), new(Attic, "Living Room", false, false), new(Old, "Laptop", true, false)] });
        Add("first-down", Facts() with { Pcs = [new(Attic, "Living Room", false, false), new(Desk, "DESKTOP-7GK2LQ1", true, true), new(Old, "Laptop", true, false)] });
        Add("first-one", Facts() with { Pcs = [new(Desk, "DESKTOP-7GK2LQ1", true, true)], Others = false, Labels = OskFamily.PlayStation });
        Add("first-others", Facts() with { Holds = false, Controllers = 3, Labels = OskFamily.Nintendo });
        Add("first-many", Facts() with { Pcs = Enumerable.Range(1, 9).Select(i => new ScreenPc("P" + i, i == 7 ? "A computer whose name somebody made as long as it can be, and longer" : "Computer " + i, i % 2 == 1, i != 3)).ToArray(), LastPc = "P7", Labels = OskFamily.GameCube });
        Add("first-none", Facts() with { Pcs = [], Controllers = 0, Address = "http://padforge-embedded-c758.local:8088" });
        Add("first-stopped", Facts() with { EngineRuns = false, Holds = false });
        Add("asking", Facts(Play(LinkWatchState.Asking)));
        Add("no-answer", Facts(Play(LinkWatchState.Asking)), 7000);
        Add("waiting", Facts(Play(LinkWatchState.Waiting, until: 43_000)));
        Add("waiting-again", Facts(Play(LinkWatchState.Waiting, shown: true, until: 43_000)) with { Holds = false, Labels = OskFamily.PlayStation });
        Add("no-path", Facts(Play(LinkWatchState.NoPath)));
        Add("held", Facts(Play(LinkWatchState.Starting, held: true)));
        Add("held-over", Facts(Play(LinkWatchState.Watching, shown: true, held: true)) with { Holds = false });
        Add("away", Facts(Play(LinkWatchState.Interrupted, shown: true)) with { Holds = false });
        Add("refused", Facts(Play(LinkWatchState.Ended, why: "refused")));
        Add("too-soon", Facts(Play(LinkWatchState.Ended, why: "tooSoon", until: 91_000)));
        Add("lost", Facts(Play(LinkWatchState.Ended, shown: true, why: "lost")) with { Labels = OskFamily.Nintendo });
        Add("no-decoder", Facts(Play(LinkWatchState.Ended, shown: true, why: "noDecoder")));
        Add("no-hevc", Facts(Play(LinkWatchState.Ended, why: "noHevc")));
        Add("old-padforge", Facts(Play(LinkWatchState.Ended, why: "oldPadForge")));
        var two = Play(LinkWatchState.Watching, shown: true) with { Name = "DESKTOP-7GK2LQ1", Monitors = [new(@"\\.\DISPLAY1", 2560, 1440), new(@"\\.\DISPLAY2", 1920, 1080)], View = new ScreenView { Quality = "best", Display = @"\\.\DISPLAY2" } };
        Add("menu", Facts(two), menu: true);
        Add("menu-one", Facts(Play(LinkWatchState.Watching, shown: true) with { View = new ScreenView { Sound = false } }) with { Labels = OskFamily.PlayStation }, menu: true);
        Add("menu-off", Facts(two) with { Holds = false }, menu: true);
        Add("menu-custom", Facts(two with
        {
            Codecs = [ScreenCodec.Hevc, ScreenCodec.H264], MostRate = 240, Comes = ScreenComes.Say((3840, 2160), 60, ScreenCodec.Hevc, 79e6),
            View = two.View with { Custom = true, Lines = 2160, Frames = 240, Kbit = 80_000, Codec = "hevc" },
        }) with { Display = new ScreenDisplay { Width = 1920, Height = 1080, MilliHertz = 239_980 } }, menu: true);
        all.AddRange(SetUpCheck.Samples());
        all.AddRange(ScreenSetupCheck.Samples());
        all.AddRange(ScreenLinkCheck.Samples());
        return all;
    }

    static void TheStates()
    {
        void First(LinkWatchState state, string wanted, bool held = false, long until = 0, long now = 1100)
            => Is($"{state}{(held ? ", held" : "")}{(now > 2000 ? ", later" : "")}", Shows(New(Facts(Play(state, held: held, until: until)), now)), wanted);
        First(LinkWatchState.Unlinked, "Full: Connecting (>Cancel)");
        First(LinkWatchState.Unlinked, "Full: No Answer Yet / Desk does not answer. This device keeps trying. (>Cancel)", now: 6000);
        First(LinkWatchState.Asking, "Full: Connecting (>Cancel)", now: 5999);
        First(LinkWatchState.Asking, "Full: No Answer Yet / Desk does not answer. This device keeps trying. (>Cancel)", now: 6000);
        First(LinkWatchState.Searching, "Full: Connecting / Looking for a direct connection to desk. (>Cancel)");
        First(LinkWatchState.NoPath, "Full: No Direct Connection / Desk can only be reached through a relay, and that is too slow for a picture. This device keeps looking for another way. (>Cancel)");
        First(LinkWatchState.Unsupported, "Full: PadForge 7 Is Needed / Desk has an older PadForge, which cannot show its screen. Update it there. (>Cancel)");
        First(LinkWatchState.Waiting, "Full: Allow It on desk / A card on the PC asks whether to show its screen here. It waits 1:00. (>Cancel)", until: 61_100);
        First(LinkWatchState.Waiting, "Full: Allow It on desk / A card on the PC asks whether to show its screen here. It waits 0:09. (>Cancel)", until: 9200, now: 1000);
        First(LinkWatchState.Waiting, "Full: Allow It on desk / A card on the PC asks whether to show its screen here. It waits 0:00. (>Cancel)", until: 500);
        First(LinkWatchState.Starting, "Full: Starting the Picture (>Cancel)");
        First(LinkWatchState.Starting, "Full: Waiting for Windows / Desk shows a security prompt or its lock screen, and Windows keeps those private. The picture comes back afterward. (>Cancel)", held: true);
        First(LinkWatchState.Watching, "Full: Starting the Picture (>Cancel)");
        First(LinkWatchState.Interrupted, "Full: Reconnecting / The connection to desk dropped. (>Cancel)");

        // Once there was a picture, it comes back by itself and nothing can be picked.
        foreach (var state in Enum.GetValues<LinkWatchState>())
        {
            if (state is LinkWatchState.Ended or LinkWatchState.Waiting) continue;
            Is($"{state} after a picture", Shows(New(Facts(Play(state, shown: true)), 1100)),
                state == LinkWatchState.Watching ? "the picture" : "Veil: Reconnecting / The connection to desk dropped.");
        }
        Is("Windows' prompt over a picture", Shows(New(Facts(Play(LinkWatchState.Watching, shown: true, held: true)), 1100)),
            "Veil: Waiting for Windows / Desk shows a security prompt or its lock screen, and Windows keeps those private. The picture comes back afterward.");
        Is("the user is asked again after a picture", Shows(New(Facts(Play(LinkWatchState.Waiting, shown: true, until: 31_100)), 1100)),
            "Veil: Allow It on desk / A card on the PC asks whether to show its screen here. It waits 0:30. (>Cancel)");
        Is("the ring turns while the box waits", New(Facts(Play(LinkWatchState.Waiting)), 1100).Busy);
        Is("and stands still when nothing will come", !New(Facts(Play(LinkWatchState.Unsupported)), 1100).Busy);

        // Each page says what the buttons do, or how to get the controllers.
        foreach (var state in Enum.GetValues<LinkWatchState>())
            foreach (bool shown in new[] { false, true })
                foreach (bool holds in new[] { false, true })
                {
                    if (New(Facts(Play(state, shown, why: "stopped")) with { Holds = holds }, 1100) is not { } p) continue;
                    bool both = p.Hints.Any(h => h is { Button: OskInput.View, With: OskInput.Menu });
                    if (p.Hints.Count == 0 || both != (!holds || p.Rows.Count == 0) || p.Live != holds || p.Title.Contains('{') || p.Line.Contains('{'))
                        Is($"the buttons of {state}, a picture {shown}, the controllers {holds}", false);
                }
    }

    static void TheEnds()
    {
        string Over(string why, long until = 0, bool shown = false) => Shows(New(Facts(Play(LinkWatchState.Ended, shown, why: why, until: until)), 1000));
        foreach (var end in Enum.GetValues<RemotePlayEnd>())
        {
            // The wire's word for it is the name with a small first letter.
            string why = char.ToLowerInvariant(end.ToString()[0]) + end.ToString()[1..];
            if (end == RemotePlayEnd.Left) continue;                   // this box's own word
            Is($"an end has its words: {why}", ScreenWords.Ends.ContainsKey(why));
        }
        Is("an end", Over("refused"), "Full: Not Allowed / The answer on desk was Don" + (char)0x2019 + "t Allow. (>Ask Again, Back)");
        Is("an end after a picture", Over("lost", shown: true), "Veil: Connection Lost / Desk did not come back. (>Try Again, Back)");
        Is("one of a later PadForge", Over("moonrise"), "Full: No Picture / Desk could not send the picture. If it has an N edition of Windows, install the Media Feature Pack there. (>Try Again, Back)");
        Is("one without a word", Over(null), "Full: No Picture / Desk could not send the picture. If it has an N edition of Windows, install the Media Feature Pack there. (>Try Again, Back)");
        Is("one of the box itself", Over("noDecoder", shown: true), "Veil: No Picture / The video decoder of this device failed again and again. Restarting the device can help. (>Try Again, Back)");
        Is("a PC without HEVC for a board that takes nothing else", Over("noHevc"), "Full: No Picture / This device takes only HEVC video, and desk could not encode it. Older graphics cards cannot. On an N edition of Windows, install the Media Feature Pack. (>Try Again, Back)");
        Is("a PC that sends what it was not asked for", Over("oldPadForge"), "Full: Desk Needs a Newer PadForge / Desk has an older PadForge, which cannot show its screen. Update it there. (>Try Again, Back)");
        Is("whose word is none of the PC's", !ScreenWords.OwnEnds.Keys.Any(ScreenWords.Ends.ContainsKey));
        Is("the PC does not want to be asked yet", Over("tooSoon", 91_000), "Full: Not Yet / Desk takes no new request from this device yet. (>Ask Again in 1:30 off, Back)");
        Is("and now it may be", Over("tooSoon", 900), "Full: Not Yet / Desk takes no new request from this device yet. (>Ask Again, Back)");
        foreach (var (seconds, wanted) in new[] { (0, "later"), (30, "in a minute"), (60, "in a minute"), (61, "in 2 minutes"), (1500, "in 25 minutes"), (5400, "in 90 minutes"), (7000, "in 2 hours"), (86_400, "in 24 hours") })
            Is($"a pause of {seconds} s", Over("paused", seconds == 0 ? 0 : 1000 + seconds * 1000), $"Full: Remote Play Is Paused / It is back {wanted}. (>Try Again, Back)");
    }

    /// <summary>A file of PadForge's own web page, as the program carries
    /// it.</summary>
    static string Asset(string name)
    {
        using var stream = typeof(ScreenFlow).Assembly.GetManifestResourceStream("PadForge.WebAssets." + name);
        return stream == null ? "" : new StreamReader(stream).ReadToEnd();
    }

    static void TheWords()
    {
        string page = Asset("js.play_client.js"), html = Asset("play.html");
        var ends = Regex.Matches(page, @"^\s+(\w+):\s*\[""([^""]*)"", ""([^""]*)"", ""([^""]*)""\]", RegexOptions.Multiline)
            .ToDictionary(m => m.Groups[1].Value, m => (m.Groups[2].Value, m.Groups[3].Value, m.Groups[4].Value));
        Is("PadForge's page has its ends where this check looks", ends.Count, 15);
        ends.Remove("noBrowser");                                      // a page's own trouble
        Is("the same ends as on PadForge's page", string.Join(" ", ScreenWords.Ends.Keys.Order()), string.Join(" ", ends.Keys.Order()));
        foreach (string why in ScreenWords.Ends.Keys)
        {
            if (!ends.TryGetValue(why, out var theirs)) continue;
            // PadForge has these words a second time, in the window in which one PC watches another. A request from a browser
            // is known by its address there, and off is said to a browser while the engine is stopped too.
            string Window(string part) => PadForge.Resources.Strings.Strings.ResourceManager.GetString("Watch_" + char.ToUpperInvariant(why[0]) + why[1..] + part, CultureInfo.InvariantCulture);
            var window = (Window("_Title"), Window("_Line_Format")?.Replace("{0}", "{pc}").Replace("this PC", "this device"), theirs.Item3);
            var words = ScreenWords.End(why, "{pc}", 0, 0);
            Is($"PadForge's words for {why}", words.ToString(), (why is "tooSoon" or "off" ? window : (theirs.Item1, theirs.Item2.Replace("{when}", "later"), theirs.Item3)).ToString());
        }
        foreach (string words in new[] { "\"Connecting\"", "\"No Answer Yet\"", "{pc} does not answer. This page keeps trying.", "\"Allow It on \"", "A card on the PC asks whether to show its screen here. It waits ",
            "\"Starting the Picture\"", "\"Waiting for Windows\"", "{pc} shows a security prompt or its lock screen, and Windows keeps those private. The picture comes back afterward.",
            "\"Reconnecting\"", "The connection to {pc} dropped.", "\"Waiting for an answer\"", "\"Playing\"", "\"Primary Display\"", "\"Cancel\"" })
            Is("PadForge's page says " + words, page.Contains(words));
        foreach (var (value, name) in ScreenWords.Qualities)
            Is("and in its menu " + name, html.Contains($"data-value=\"{value}\">{name}<"));
        foreach (string words in new[] { "Quality", "Display", "Sound", "Pointer Size" }) Is("and " + words, html.Contains(">" + words));
    }

    static void Is(string what, int got, int wanted) => Is(what, got.ToString(), wanted.ToString());

    static void TheFirstPage()
    {
        string Values(ScreenPage p) => string.Join(", ", p.Rows.Select(r => r.Text + " " + r.Value));
        string Hints(ScreenPage p) => string.Join(", ", p.Hints.Select(h => h.Button + (h.With == OskInput.None ? "" : "+" + h.With) + " " + h.Text));
        var page = New(Facts(), 0);
        Is("the first page", Shows(page), "Full: PadForge / Play a paired PC\u2019s games on this display. (Attic, >Desk, Old)");
        Is("how the PCs stand", Values(page), "Attic Offline, Desk Connected, Old Needs PadForge 7");
        Is("what the buttons do", Hints(page), "South Play, East Give the controllers back");
        Is("the page in a browser", page.Address, "http://box.local:8088");
        Is("nobody else to give them to", Hints(New(Facts() with { Others = false }, 0)), "South Play");
        Is("others have the controllers", Hints(New(Facts() with { Holds = false }, 0)), "View+Menu Hold both for a second to use the controllers here");
        Is("the PC of the last time is picked, connected or not", Shows(New(Facts() with { LastPc = Attic }, 0)), "Full: PadForge / Play a paired PC\u2019s games on this display. (>Attic, Desk, Old)");
        Is("one that is no longer paired is not", New(Facts() with { LastPc = "gone" }, 0).Picked, Desk);
        Is("none is connected", New(Facts() with { Pcs = [new(Attic, "Attic", false, false), new(Old, "Old", false, false)] }, 0).Picked, Attic);
        Is("no PC", Shows(New(Facts() with { Pcs = [] }, 0)), "Full: PadForge / No paired PCs. Open PadForge in a browser and pair one under Extras. Then you can play its games here.");
        Is("Remote Link is off", Shows(New(Facts() with { LinkRuns = false }, 0)), "Full: PadForge / Remote Link is off, so no PC can be reached. Open PadForge in a browser and turn it on under Extras.");
        Is("no decoder", Shows(New(Facts() with { Decodes = false }, 0)), "Full: PadForge / This device has no HEVC or H.264 decoder, so it cannot show the screen of a PC.");
        var stopped = New(Facts() with { EngineRuns = false, Holds = false }, 0);
        Is("the engine is stopped", Shows(stopped), "Full: PadForge / The engine is stopped, so no controller works. Open PadForge in a browser and start it there.");
        Is("and no button is promised to work", stopped.Hints.Count == 0 && stopped.Note == "" && stopped.Address != "");
        // A keyboard and a finger work without it, and the page that starts it
        // may ask for the access code.
        var (flow, off) = (new ScreenFlow(new Orders(), [new Room()]), Facts() with { EngineRuns = false, Holds = false });
        Is("the other pages can be reached all the same", Shows(flow.Page(off, 0)), "Full: PadForge / The engine is stopped, so no controller works. Open PadForge in a browser and start it there. (>A Room, Another Room)");
        Is("still no button is promised", flow.Page(off, 0).Hints.Count == 0);
        Is("but a keyboard's key is", string.Join(", ", flow.Page(off with { Keyed = true }, 0).Hints.Select(h => h.Key + " " + h.Text)), "Enter Select");
        flow.Press(PadKey.Accept, off with { Keyed = true }, 1000);
        Is("which opens the page", Shows(flow.Page(off with { Keyed = true }, 1000)), "Full: A Room (>One, Two)");
        Is("there no controller can be called either", flow.Page(off, 1000).Hints.Count == 0);
        Is("no controller", New(Facts() with { Controllers = 0 }, 0).Note, "No controller connected. Connect one with a cable or over Bluetooth.");
        Is("one that nobody has assigned", New(Facts() with { Controllers = 0, Waits = "Switch 2 Pro Controller" }, 0).Note, "Switch 2 Pro Controller connected. No virtual controller uses it.");
        Is("one", New(Facts(), 0).Note, "1 controller connected");
        Is("three", New(Facts() with { Controllers = 3 }, 0).Note, "3 controllers connected");
    }

    static void ThePick()
    {
        var orders = new Orders();
        var flow = new ScreenFlow(orders);
        var f = Facts();
        flow.Page(f, 0);
        string At() => flow.Page(f, 1000).Picked;
        flow.Press(PadKey.Up, f, 1000);
        Is("up", At(), Attic);
        flow.Press(PadKey.Up, f, 1000);
        Is("up at the first one", At(), Attic);
        flow.Press(PadKey.Down, f, 1000);
        flow.Press(PadKey.Down, f, 1000);
        flow.Press(PadKey.Down, f, 1000);
        Is("down past the last one", At(), Old);
        flow.Press(PadKey.Left, f, 1000);
        flow.Press(PadKey.Right, f, 1000);
        Is("left and right do nothing on a list", At() + " " + orders.Heard(), Old + " nothing");
        f = f with { Pcs = [new(Old, "Old", true, false), new(Attic, "Attic", true, true)] };
        Is("the pick stays on its PC when others go", At(), Old);
        f = f with { Pcs = [new(Attic, "Attic", true, true)] };
        Is("and moves on when its own PC goes", At(), Attic);
        flow.Press(PadKey.Accept, f, 1000);
        Is("a press asks that PC", orders.Heard(), "watch " + Attic);
        flow.Press(PadKey.Back, f, 1000);
        Is("back gives the controllers back", orders.Heard(), "give");
        flow.Press(PadKey.Both, f, 1000);
        Is("and so do View and Menu", orders.Heard(), "give");
        flow.Press(PadKey.Back, f with { Others = false }, 1000);
        Is("with nobody to give them to, back does nothing", orders.Heard(), "nothing");
        flow.Press(PadKey.Accept, f with { Pcs = [] }, 1000);
        Is("a press on a page without rows does nothing", orders.Heard(), "nothing");
        flow.Called(f);
        Is("View and Menu while others have them", orders.Heard(), "take");
    }

    /// <summary>More pages behind the first one. It has a list, then a page
    /// without rows, and says what it hears.</summary>
    sealed class Room : IScreenPart
    {
        internal readonly List<string> Heard = new();
        internal bool Wants;
        internal string At = "";
        public IEnumerable<ScreenRow> Entries(ScreenFacts f) => [new("room", "A Room"), new("room 2", "Another Room")];
        public bool Calls(ScreenFacts f, long now) => Wants;
        public void Open(string entry, ScreenFacts f, long now)
        {
            Heard.Add("open " + entry);
            At = entry.Length == 0 ? "asks" : "list";
        }
        public ScreenPage Page(ScreenFacts f, long now) => At switch
        {
            "list" => new("list", ScreenGround.Full, "A Room") { Rows = [new("one", "One"), new("two", "Two")] },
            "asks" => new("asks", ScreenGround.Full, "A Question") { Sudden = true },
            _ => null,
        };
        public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now)
        {
            Heard.Add(key + " " + picked?.Id);
            if (key == PadKey.Back) At = "";
            if (key == PadKey.Accept) At = "asks";
            Wants = false;
        }
        public void Close()
        {
            Heard.Add("close");
            At = "";
        }
        public void Dispose() { }
        internal string Says()
        {
            string all = string.Join(", ", Heard);
            Heard.Clear();
            return all;
        }
    }

    static void TheParts()
    {
        var orders = new Orders();
        var room = new Room();
        var flow = new ScreenFlow(orders, [room]);
        string First(ScreenPage p) => Shows(p) + " " + p.Hints[0].Text;
        Is("its rows stand below the PCs", First(flow.Page(Facts(), 0)), "Full: PadForge / Play a paired PC\u2019s games on this display. (Attic, >Desk, Old, A Room, Another Room) Play");
        flow.Press(PadKey.Down, Facts(), 1000);
        flow.Press(PadKey.Down, Facts(), 1000);
        Is("and the button says what it does there", First(flow.Page(Facts(), 1000)), "Full: PadForge / Play a paired PC\u2019s games on this display. (Attic, Desk, Old, >A Room, Another Room) Select");
        Is("without a PC the pick stands on them", New(Facts() with { Pcs = [] }, 0).Rows.Count == 0 && new ScreenFlow(orders, [room]).Page(Facts() with { Pcs = [] }, 0).Picked == "room");
        flow.Press(PadKey.Accept, Facts(), 1000);
        Is("a press opens it and asks no PC", room.Says() + " " + orders.Heard(), "open room nothing");
        Is("its page", Shows(flow.Page(Facts(), 1000)), "Full: A Room (>One, Two)");
        flow.Press(PadKey.Down, Facts(), 1010);
        flow.Press(PadKey.Right, Facts(), 1020);
        Is("a press on it counts at once", room.Says(), "Right two");
        flow.Press(PadKey.Accept, Facts(), 1030);
        flow.Page(Facts(), 1040);
        flow.Press(PadKey.Accept, Facts(), 1500);
        Is("but not on one that came by itself", room.Says(), "Accept two");
        flow.Press(PadKey.Up, Facts(), 1540);
        Is("until half a second later, and a page without rows hears Up too", room.Says(), "Up ");
        flow.Press(PadKey.Back, Facts(), 1550);
        Is("the first page is next", Shows(flow.Page(Facts(), 1560)), "Full: PadForge / Play a paired PC\u2019s games on this display. (Attic, Desk, Old, >A Room, Another Room)");
        flow.Press(PadKey.Back, Facts(), 1570);
        Is("and a second Back does not give the controllers away", room.Says() + " " + orders.Heard(), "Back  nothing");
        room.Wants = true;
        Is("it comes by itself", Shows(flow.Page(Facts(), 3000)) + " " + room.Says(), "Full: A Question open ");
        flow.Page(Facts(Play(LinkWatchState.Asking)), 3100);
        Is("a PC's picture closes it", room.Says(), "close");
        room.Wants = false;
        flow.Page(Facts(), 3200);
        flow.Press(PadKey.Accept, Facts(), 4000);
        room.Says();
        flow.Gone();
        flow.Gone();
        Is("and so does a display that goes", room.Says(), "close");
    }

    /// <summary>A rectangle over everything else.</summary>
    sealed class Patch : IScreenLayer
    {
        internal ScreenRect Wanted;
        internal ScreenStage On;
        internal int Draws, Rest = int.MaxValue;
        public ScreenRect Place { get; private set; }
        public bool Look(ScreenStage stage, long now)
        {
            On = stage;
            if (Wanted == Place) return false;
            Place = Wanted;
            return true;
        }
        public void Draw(SKCanvas canvas)
        {
            Draws++;
            using var paint = new SKPaint { Color = new SKColor(200, 40, 40, 128) };
            canvas.DrawRect(Place.X, Place.Y, Place.Width, Place.Height, paint);
        }
        public int Rests(long now) => Rest;
        public void Dispose() { }
    }

    /// <summary>A display that takes only what changed, as the box's own
    /// does.</summary>
    static void TheLayers()
    {
        const int W = 640, H = 360;
        var list = New(Facts(), 1100);
        var menu = Samples().First(s => s.Name == "menu").Page;
        Patch low = null, high = null;
        ScreenStack stack = null;
        var glass = new byte[W * H * 4];
        ScreenRect changed = default, shown = default;
        void Anew()
        {
            stack?.Dispose();
            (low, high) = (new(), new());
            stack = new ScreenStack(W, H, [low, high]);
        }
        void Turn(ScreenPage page, ScreenRect picture = default)
        {
            (changed, shown) = stack.Paint(page, picture, 1100);
            for (int y = changed.Y; y < changed.Y + changed.Height; y++)
                System.Runtime.InteropServices.Marshal.Copy(stack.Pixels + y * stack.Stride + changed.X * 4, glass, (y * W + changed.X) * 4, changed.Width * 4);
        }
        // What has to be seen: the page as it looks alone, and the rectangles.
        string Differs(ScreenPage page)
        {
            using var alone = new ScreenPainter(W, H);
            using var both = new SKBitmap(new SKImageInfo(W, H, SKColorType.Bgra8888, SKAlphaType.Premul));
            using var canvas = new SKCanvas(both);
            canvas.Clear(SKColors.Transparent);
            var (_, on) = alone.Paint(page, 1100);
            if (!on.Empty) alone.CopyTo(canvas, new SKRect(on.X, on.Y, on.X + on.Width, on.Y + on.Height));
            foreach (var patch in new[] { low, high })
                if (!patch.Place.Empty) patch.Draw(canvas);
            canvas.Flush();
            var wanted = both.GetPixelSpan();
            int wrong = 0;
            for (int y = shown.Y; y < shown.Y + shown.Height; y++)
                for (int x = shown.X; x < shown.X + shown.Width; x++)
                    if (!glass.AsSpan((y * W + x) * 4, 4).SequenceEqual(wanted.Slice(y * both.RowBytes + x * 4, 4))) wrong++;
            for (int y = 0; y < H; y++)
                for (int x = 0; x < W; x++)
                    if ((x < shown.X || x >= shown.X + shown.Width || y < shown.Y || y >= shown.Y + shown.Height) && wanted[y * both.RowBytes + x * 4 + 3] != 0) wrong++;
            return wrong.ToString();
        }
        // The first layers come one after another, with the picture, after it or
        // beside the menu.
        foreach (var (at, first, then) in new[] { ("with", list, null), ("after", null, null), ("beside the menu over", menu, menu) })
        {
            Anew();
            Turn(list);
            Turn(first);
            low.Wanted = new(4, 4, 120, 20);
            Turn(then);
            high.Wanted = new(260, 120, 120, 120);
            Turn(then);
            Is($"the first layers {at} the picture have nothing of the page before between them", Differs(then), "0");
        }

        Anew();
        Turn(list);
        Is("a page without layers", Differs(list) + " " + shown.Width, "0 640");
        low.Wanted = new(20, 20, 200, 60);
        Turn(list);
        Is("a layer over it", Differs(list), "0");
        high.Wanted = new(150, 50, 100, 100);
        Turn(list);
        Is("another one over both", Differs(list), "0");
        Is("only its place is drawn", changed.ToString(), high.Wanted.ToString());
        low.Wanted = new(300, 200, 90, 90);
        Turn(list);
        Is("one that moves", Differs(list), "0");
        int drawn = high.Draws;
        Turn(list);
        Is("nothing is drawn when nothing changes", changed.Empty && high.Draws == drawn && shown.Width == W);
        Turn(null, new(0, 40, W, 280));
        Is("the picture alone, with the layers over it", Differs(null) + " " + shown, "0 " + low.Wanted.With(high.Wanted));
        Is("they hear where the picture lies", low.On.Picture + " " + (low.On.Page == null) + " " + (low.On.Unit > 0), new ScreenRect(0, 40, W, 280) + " True True");
        Turn(menu);
        Is("the menu beside them", Differs(menu), "0");
        high.Wanted = default;
        Turn(menu);
        Is("one that goes", Differs(menu), "0");
        low.Wanted = new(-30, 330, 100, 100);
        Turn(menu);
        Is("one that stands out of the display", Differs(menu), "0");
        low.Wanted = default;
        Turn(null);
        Is("nothing left", shown.Empty && Differs(null) == "0");
        (low.Rest, high.Rest) = (400, 70);
        Is("the next change", stack.Rests(1100).ToString(), "70");
        stack.Dispose();
    }

    static void EarlyPresses()
    {
        var orders = new Orders();
        var flow = new ScreenFlow(orders);
        var asking = Facts(Play(LinkWatchState.Asking, asked: 10_000));
        var waiting = Facts(Play(LinkWatchState.Waiting, asked: 10_000, until: 70_000));
        var ended = Facts(Play(LinkWatchState.Ended, asked: 10_000, why: "refused"));
        flow.Page(asking, 10_000);
        flow.Press(PadKey.Back, asking, 10_100);
        Is("a press right after a page came up", orders.Heard(), "nothing");
        flow.Press(PadKey.Back, asking, 10_500);
        Is("half a second later it counts", orders.Heard(), "stop");
        flow.Page(waiting, 10_600);
        flow.Press(PadKey.Accept, waiting, 10_610);
        Is("another page with the same button takes it at once", orders.Heard(), "stop");
        flow.Page(ended, 11_000);
        flow.Press(PadKey.Accept, ended, 11_200);
        Is("Cancel that comes when the page has become Ask Again", orders.Heard(), "nothing");
        flow.Press(PadKey.Accept, ended, 11_500);
        Is("asked again", orders.Heard(), "watch " + Desk);
        flow.Press(PadKey.Down, ended, 11_500);
        flow.Press(PadKey.Accept, ended, 11_500);
        Is("Back, picked", orders.Heard(), "stop");
        flow.Press(PadKey.Back, ended, 11_500);
        Is("Back, the button", orders.Heard(), "stop");
        flow.Press(PadKey.Both, ended, 11_500);
        Is("View and Menu do nothing there", orders.Heard(), "nothing");
        var soon = Facts(Play(LinkWatchState.Ended, asked: 10_000, why: "tooSoon", until: 41_000));
        flow = new ScreenFlow(orders);
        flow.Page(soon, 11_000);
        flow.Press(PadKey.Accept, soon, 20_000);
        Is("a button that counts down does nothing", orders.Heard(), "nothing");
        flow.Press(PadKey.Accept, soon, 41_000);
        Is("until it is over", orders.Heard(), "watch " + Desk);
        flow.Page(Facts(), 42_000);
        flow.Press(PadKey.Back, Facts(), 42_100);
        Is("a second Back does not give the controllers away", orders.Heard(), "nothing");
        flow.Press(PadKey.Down, Facts(), 42_100);
        Is("the pick moves at once", flow.Page(Facts(), 42_100).Picked, Old);
        var playing = Facts(Play(LinkWatchState.Watching, shown: true, asked: 10_000));
        flow.Press(PadKey.Accept, playing, 50_000);
        Is("a press while the picture is alone", orders.Heard(), "nothing");
        var away = Facts(Play(LinkWatchState.Interrupted, shown: true, asked: 10_000));
        flow.Page(away, 60_000);
        flow.Press(PadKey.Back, away, 61_000);
        Is("a press while it comes back", orders.Heard(), "nothing");
    }

    static void AShortState()
    {
        var flow = new ScreenFlow(new Orders());
        string At(LinkWatchState state, long now, bool shown = false) => flow.Page(Facts(Play(state, shown: shown, until: 61_000)), now)?.Title ?? "the picture";
        At(LinkWatchState.Waiting, 1000);
        Is("the talk begins anew for a moment", At(LinkWatchState.Asking, 2000), "Allow It on desk");
        Is("and is over", At(LinkWatchState.Starting, 2006), "Allow It on desk");
        Is("what stays is shown", At(LinkWatchState.Starting, 2006 + ScreenFlow.FlashMs), "Starting the Picture");
        Is("the picture comes at once", At(LinkWatchState.Watching, 2200, true), "the picture");
        Is("a drop that lasts", At(LinkWatchState.Interrupted, 3000, true), "Reconnecting");
        Is("a question comes at once", At(LinkWatchState.Waiting, 3001), "Allow It on desk");
        Is("so does an end", At(LinkWatchState.Ended, 3002), "No Picture");
        Is("another request begins with its own state", flow.Page(Facts(Play(LinkWatchState.Asking, asked: 4000)), 4000).Title, "Connecting");
    }

    static void TheMenu()
    {
        var orders = new Orders();
        var flow = new ScreenFlow(orders);
        var play = Play(LinkWatchState.Watching, shown: true) with { Monitors = [new(@"\\.\DISPLAY1", 2560, 1440), new(@"\\.\DISPLAY2", 1920, 1080)] };
        ScreenFacts f = Facts(play) with { Holds = false };
        Is("the picture alone", Shows(flow.Page(f, 5000)), "the picture");
        flow.Called(f);
        Is("View and Menu open the menu", flow.Menu && orders.Heard() == "nothing");
        f = f with { Holds = true };
        string At() => string.Join(", ", flow.Page(f, 5000).Rows.Select(r => (r.Id == flow.Page(f, 5000).Picked ? ">" : "") + r.Text
            + (r.Kind == ScreenRowKind.Choice ? $" {(r.Less ? "<" : "")}{r.Value}{(r.More ? ">" : "")}" : r.Kind == ScreenRowKind.Switch ? r.On ? " on" : " off" : "")));
        string size = (char)0xD7 + "";
        Is("the menu", At(), $">Keep Playing, Quality <Balanced>, Display Primary Display>, Sound on, Pointer Size 1.0{size}>, Stop");
        Is("over the picture as it runs", Shows(flow.Page(f, 5000) with { Rows = [] }), "Beside: desk / Playing");
        Is("over that of a PC without a name", flow.Page(f with { Play = f.Play with { Name = ScreenWords.Own("ThePc") } }, 5000).Title, "The PC");
        void View(ScreenView v) => f = f with { Play = f.Play with { View = v } };
        flow.Press(PadKey.Down, f, 5000);
        flow.Press(PadKey.Right, f, 5000);
        Is("another quality, half a second not awaited", orders.Heard(), "view best sound [] 1");
        View(f.Play.View with { Quality = "best" });
        flow.Press(PadKey.Right, f, 5000);
        Is("the user's own follows the best one", orders.Heard(), "view best sound [] 1 custom 0 0 0 any");
        View(f.Play.View with { Custom = true });
        flow.Press(PadKey.Right, f, 5000);
        Is("there is none after the last", orders.Heard(), "nothing");
        flow.Press(PadKey.Accept, f, 5000);
        Is("a press begins again", orders.Heard(), "view fastest sound [] 1");
        flow.Press(PadKey.Left, f, 5000);
        Is("the best one again", orders.Heard(), "view best sound [] 1");
        View(f.Play.View with { Custom = false });
        flow.Press(PadKey.Left, f, 5000);
        Is("left goes back", orders.Heard(), "view balanced sound [] 1");
        flow.Press(PadKey.Down, f, 5000);
        flow.Press(PadKey.Right, f, 5000);
        Is("the other display", orders.Heard(), @"view best sound [\\.\DISPLAY1] 1");
        View(f.Play.View with { Display = @"\\.\DISPLAY2" });
        Is("its name", flow.Page(f, 5000).Rows.First(r => r.Id == "display").Value, "Display 2 (1920 x 1080)");
        View(f.Play.View with { Display = @"\\.\DISPLAY7" });
        Is("one that is gone shows as the main one", flow.Page(f, 5000).Rows.First(r => r.Id == "display").Value, "Primary Display");
        View(f.Play.View with { Display = "" });
        flow.Press(PadKey.Down, f, 5000);
        flow.Press(PadKey.Right, f, 5000);
        Is("sound that is on stays on to the right", orders.Heard(), "nothing");
        flow.Press(PadKey.Left, f, 5000);
        Is("and goes off to the left", orders.Heard(), "view best silent [] 1");
        flow.Press(PadKey.Accept, f, 5000);
        Is("or by a press", orders.Heard(), "view best silent [] 1");
        flow.Press(PadKey.Down, f, 5000);
        View(f.Play.View with { Pointer = 2.4 });
        Is("a size from a phone's slider", flow.Page(f, 5000).Rows.First(r => r.Id == "pointer").Value, "2.4" + size);
        flow.Press(PadKey.Right, f, 5000);
        Is("goes on from there", orders.Heard(), "view best sound [] 3");
        f = f with { Play = f.Play with { State = LinkWatchState.Interrupted } };
        flow.Page(f, 6000);
        Is("the menu stays while the connection drops", Shows(flow.Page(f, 7000) with { Rows = [] }), "Beside: desk / Reconnecting");
        flow.Press(PadKey.Back, f, 7000);
        Is("back closes it", !flow.Menu);
        f = f with { Play = f.Play with { State = LinkWatchState.Watching } };
        flow.Called(f);
        Is("the next time it begins at the top", flow.Page(f, 8000).Picked, "go");
        flow.Press(PadKey.Accept, f, 8000);
        Is("Keep Playing closes it", !flow.Menu && orders.Heard() == "nothing");
        flow.Called(f);
        flow.Press(PadKey.Both, f, 8000);
        Is("so do View and Menu", !flow.Menu);
        flow.Called(f);
        for (int i = 0; i < 9; i++) flow.Press(PadKey.Down, f, 8000);
        flow.Press(PadKey.Left, f, 8000);
        Is("left on Stop stops nothing", orders.Heard(), "nothing");
        flow.Press(PadKey.Accept, f, 8000);
        Is("Stop", orders.Heard() + (flow.Menu ? ", open" : ", closed"), "stop, closed");
        flow.Called(f);
        f = f with { Play = f.Play with { State = LinkWatchState.Ended, Why = "stopped" } };
        Is("the end closes the menu", Shows(flow.Page(f, 9000)) + (flow.Menu ? ", open" : ", closed"), "Veil: Stopped on the PC / PadForge on desk ended the picture here. (>Play Again, Back), closed");
        flow.Called(f);
        Is("and nothing opens it there", !flow.Menu && orders.Heard() == "take");
        flow.Called(f with { Play = play });
        bool open = flow.Menu;
        flow.Press(PadKey.Accept, Facts(), 9600);
        Is("a picture that is gone takes its menu along", open && !flow.Menu && orders.Heard() == "nothing");
        ScreenFacts running = f with { Play = play };
        flow.Called(running);
        flow.Press(PadKey.Down, running, 9700);
        string low = flow.Page(running, 9700).Picked;
        flow.Page(f, 9800);
        flow.Called(running);
        Is("a menu that the PC's end closed begins at the top as well", low == "quality" && flow.Page(running, 9900).Picked == "go");
        flow.Press(PadKey.Back, running, 9900);
        Is("one display is no choice", !new[] { flow }.Any(_ =>
        {
            var one = Facts(Play(LinkWatchState.Watching, shown: true) with { Monitors = [new("1", 1, 1)] });
            flow.Called(one);
            return flow.Page(one, 9500).Rows.Any(r => r.Id == "display");
        }));
    }

    static void TheCustom()
    {
        ScreenDisplay On(int width, int height, int milliHertz) => new() { Width = width, Height = height, MilliHertz = milliHertz };
        ScreenMonitor Main(int width, int height) => new("D1", width, height, true);
        var both = new[] { ScreenCodec.Hevc, ScreenCodec.H264 };
        var custom = new ScreenView { Quality = "best", Custom = true };
        ScreenPlay Of(ScreenView view, IReadOnlyList<ScreenCodec> codecs, params ScreenMonitor[] monitors)
            => Play(LinkWatchState.Watching, shown: true) with { View = view, Codecs = codecs, Monitors = monitors, MostRate = 240 };
        static string Names<T>((T, string Name)[] all) => string.Join(" ", all.Select(a => a.Name));
        const string To1080 = "Automatic 240p 360p 480p 540p 720p 800p 900p 1080p";

        string Lines(ScreenView view, params ScreenMonitor[] monitors) => Names(ScreenCustom.Lines(Of(view, both, monitors)));
        Is("sizes up to those of the PC's display", Lines(custom, Main(2560, 1600)), To1080 + " 1200p 1440p 1600p");
        Is("one that no list has", Lines(custom, Main(2256, 1504)), To1080 + " 1200p 1440p 1504p");
        Is("2160p", Lines(custom, Main(3840, 2160)), To1080 + " 1200p 1440p 1600p 2160p (4K)");
        Is("no more than the board decodes", Lines(custom, Main(7680, 4320)), Lines(custom, Main(3840, 2160)));
        Is("before the PC has named its displays", Lines(custom), Lines(custom, Main(3840, 2160)));
        Is("a display on its side", Lines(custom, Main(1080, 1920)), To1080);
        Is("the other display", Lines(custom with { Display = "D2" }, Main(3840, 2160), new("D2", 1920, 1080)), To1080);
        Is("one that is gone is the main one", Lines(custom with { Display = "D7" }, new("D2", 2560, 1440), Main(1920, 1080)), To1080);
        Is("a pick from another PC stays", Lines(custom with { Lines = 1504 }, Main(1920, 1080)), To1080 + " 1504p");
        Is("and one beyond what the board decodes", Lines(custom with { Lines = 4320 }, Main(7680, 4320)), To1080 + " 1200p 1440p 1600p 2160p (4K) 4320p (8K)");
        Is("H.264 ends at 1080p", Lines(custom with { Codec = "h264" }, Main(3840, 2160)), To1080);

        string Frames(ScreenView view, int milliHertz, int most = 240, int theirs = 0)
            => Names(ScreenCustom.Frames(Of(view, both, theirs == 0 ? [] : [Main(1920, 1080) with { Rate = theirs }]) with { MostRate = most }, On(1920, 1080, milliHertz)));
        const string To120 = "Automatic 10 15 24 30 45 60 75 90 120";
        Is("pictures a second: more than a slow display shows are there sooner", Frames(custom, 59_940), To120);
        Is("up to a fast one's own", Frames(custom, 143_999), To120 + " 144");
        Is("at 240", Frames(custom, 239_980), To120 + " 144 165 180 240");
        Is("no more than the PC's display shows", Frames(custom, 143_999, 240, 75), "Automatic 10 15 24 30 45 60 75");
        Is("or the PC gives", Frames(custom, 143_999, 120), To120);
        Is("before it has said how many", Frames(custom, 143_999, 0), Frames(custom, 143_999));
        Is("as many as the board's H.264 decoder makes", Frames(custom with { Codec = "h264" }, 120_000), "Automatic 10 15 24 30 45 60 75");
        Is("which is more of small ones", Frames(custom with { Codec = "h264", Lines = 720 }, 143_999), To120 + " 144");
        Is("and fewer of large ones in HEVC", Frames(custom with { Lines = 2160 }, 143_999), "Automatic 10 15 24 30 45 60");
        Is("a pick from another display stays", Frames(custom with { Frames = 144 }, 60_000), To120 + " 144");

        Is("bits a second", Names(ScreenCustom.Bits(Of(custom, both))), "Automatic 0.2 0.3 0.5 0.75 1 1.5 2 3 5 8 10 15 20 30 40 50 60 80");
        Is("in H.264", Names(ScreenCustom.Bits(Of(custom with { Codec = "h264" }, both))), "Automatic 0.2 0.3 0.5 0.75 1 1.5 2 3 5 8 10 15 20 30 40 50");
        Is("one that no list has stays", Names(ScreenCustom.Bits(Of(custom with { Kbit = 1250 }, both))), "Automatic 0.2 0.3 0.5 0.75 1 1.25 1.5 2 3 5 8 10 15 20 30 40 50 60 80");
        Is("codecs", Names(ScreenCustom.Codecs(Of(custom, both))), "Automatic HEVC H.264");

        static string Offers(IReadOnlyList<ScreenCodec> codecs, ScreenView view) => string.Join(" ", ScreenCustom.Offered(codecs, view));
        Is("the PC is asked for both", Offers(both, custom), "Hevc H264");
        Is("with HEVC picked as well, or a PC without it would send nothing", Offers(both, custom with { Codec = "hevc" }), "Hevc H264");
        Is("with H.264 picked for that alone", Offers(both, custom with { Codec = "h264" }), "H264");
        Is("where the board decodes it", Offers([ScreenCodec.Hevc], custom with { Codec = "h264" }), "Hevc");
        Is("the pick rests with another quality", Offers(both, custom with { Codec = "h264", Custom = false }), "Hevc H264");

        static string Wish(ScreenDisplay on, ScreenCodec codec, ScreenView view) => FormattableString.Invariant($"{LinkPlay.Room(on, codec, view)} {LinkPlay.Rate(on, codec, 240, view):0.###}");
        var tv = On(1920, 1080, 59_940);
        Is("nothing picked: as the best quality", Wish(tv, ScreenCodec.Hevc, custom), "(1920, 1080) 59.94");
        Is("more lines than the display has", Wish(tv, ScreenCodec.Hevc, custom with { Lines = 2160 }), "(4096, 2160) 59.94");
        Is("fewer", Wish(tv, ScreenCodec.Hevc, custom with { Lines = 360, Frames = 15 }), "(4096, 360) 15");
        Is("no more than the decoder takes", Wish(tv, ScreenCodec.H264, custom with { Lines = 2160, Frames = 60 }), "(1920, 1080) 60");
        Is("more pictures than the display shows", Wish(tv, ScreenCodec.Hevc, custom with { Frames = 120 }), "(1920, 1080) 120");
        Is("but not more than the decoder makes", Wish(tv, ScreenCodec.H264, custom with { Frames = 120 }), "(1920, 1080) 76");
        Is("nor in 4K", Wish(tv, ScreenCodec.Hevc, custom with { Lines = 2160, Frames = 120 }), "(4096, 2160) 72");
        static string Makes(ScreenView view, int width, int height) => FormattableString.Invariant($"{LinkPlay.Rate(null, ScreenCodec.Hevc, 240, view, new ScreenMonitor("D1", width, height))}");
        Is("a wide display's picture has more in it", Makes(custom with { Lines = 1440, Frames = 144 }, 2560, 1440) + " " + Makes(custom with { Lines = 1440, Frames = 144 }, 3440, 1440), "144 121");
        var fast = On(1920, 1080, 144_000);
        Is("the quality with the least delay has 720 lines, and H.264 makes as many of those as a fast display shows",
            Wish(fast, ScreenCodec.H264, new ScreenView { Quality = "fastest" }) + " " + Wish(fast, ScreenCodec.H264, new ScreenView()), "(1920, 1080) 144 (1920, 1080) 72");
        Is("a pick that no whole part of the display's rate is", Wish(tv, ScreenCodec.Hevc, custom with { Frames = 45 }), "(1920, 1080) 45");
        Is("the picks rest with another quality", Wish(tv, ScreenCodec.Hevc, custom with { Custom = false, Lines = 360, Frames = 15 }), "(1920, 1080) 59.94");

        var orders = new Orders();
        var flow = new ScreenFlow(orders);
        ScreenFacts f = Facts(Of(custom, both, Main(2560, 1600), new("D2", 1920, 1080))) with { Display = On(3840, 2160, 60_000) };
        void View(ScreenView v) => f = f with { Play = f.Play with { View = v } };
        string At() => string.Join(", ", flow.Page(f, 5000).Rows.Select(r => (r.Id == flow.Page(f, 5000).Picked ? ">" : "") + r.Text + (r.Kind == ScreenRowKind.Choice ? $" {(r.Less ? "<" : "")}{r.Value}{(r.More ? ">" : "")}" : "")));
        string Press(params PadKey[] keys)
        {
            foreach (var key in keys) flow.Press(key, f, 5000);
            return orders.Heard();
        }
        flow.Called(f);
        Is("the menu with the user's own", At(), $">Keep Playing, Quality <Custom, Resolution Automatic>, Frames per Second Automatic>, Bitrate (Mbit/s) Automatic>, Codec Automatic>, Display Primary Display>, Sound, Pointer Size 1.0{(char)0xD7}>, Stop");
        Is("a size", Press(PadKey.Down, PadKey.Down, PadKey.Right), "view best sound [] 1 custom 240 0 0 any");
        View(f.Play.View with { Lines = 240 });
        Is("the next one", Press(PadKey.Right), "view best sound [] 1 custom 360 0 0 any");
        Is("and back to automatic", Press(PadKey.Left), "view best sound [] 1 custom 0 0 0 any");
        Is("pictures a second", Press(PadKey.Down, PadKey.Right), "view best sound [] 1 custom 240 10 0 any");
        Is("bits", Press(PadKey.Down, PadKey.Right), "view best sound [] 1 custom 240 0 200 any");
        Is("the codec", Press(PadKey.Down, PadKey.Right), "view best sound [] 1 custom 240 0 0 hevc");
        View(f.Play.View with { Codec = "h264" });
        Is("automatic follows the last one on a press", Press(PadKey.Accept), "view best sound [] 1 custom 240 0 0 any");
        Is("what comes stands below the name", flow.Page(f with { Play = f.Play with { Comes = ScreenComes.Say((2560, 1600), 239.6, ScreenCodec.Hevc, 42e6) } }, 5000).Line, "Now: 2560 x 1600, 240 fps, HEVC, 42 Mbit/s");
        Is("with a decimal while it is little", ScreenComes.Say((426, 240), 15.2, ScreenCodec.H264, 212_000), "Now: 426 x 240, 15 fps, H.264, 0.2 Mbit/s");
        Is("up to ten", ScreenComes.Say((426, 240), 15, ScreenCodec.H264, 9_940_000) + ScreenComes.Say((1, 1), 15, ScreenCodec.H264, 9_960_000), "Now: 426 x 240, 15 fps, H.264, 9.9 Mbit/sNow: 1 x 1, 15 fps, H.264, 10 Mbit/s");
        Is("and before anything is counted the state", flow.Page(f, 5000).Line, "Playing");
        View(f.Play.View with { Custom = false });
        Is("the four rows go with Custom", !flow.Page(f, 5000).Rows.Any(r => r.Id is "lines" or "frames" or "kbit" or "codec"));
        f = f with { Play = f.Play with { Codecs = [ScreenCodec.Hevc], View = custom } };
        Is("a board with one decoder has no codec to pick", string.Join(" ", flow.Page(f, 5000).Rows.Select(r => r.Id)), "go quality lines frames kbit display sound pointer stop");

        var comes = new ScreenComes();
        static LinkWatchNumbers N(long bytes, long pictures) => new(0, 0, bytes, pictures, 0, 0, 0);
        string Line(LinkWatchNumbers? n, long now)
        {
            comes.Look(n, ScreenCodec.Hevc, now >= 13_000, (1280, 720), now);
            return comes.Text;
        }
        Is("the first look counts from there", Line(N(5_000_000, 100), 10_000), "");
        Is("nothing new within a second", Line(N(5_500_000, 130), 10_999), "");
        Is("then what has come since", Line(N(6_000_000, 160), 11_000), "Now: 1280 x 720, 60 fps, HEVC, 8.0 Mbit/s");
        Is("it stays for a second", Line(N(9_000_000, 300), 11_900), "Now: 1280 x 720, 60 fps, HEVC, 8.0 Mbit/s");
        Is("and follows, in HDR now", Line(N(6_500_000, 160), 13_000), "Now: 1280 x 720, 0 fps, HEVC HDR, 2.0 Mbit/s");
        Is("another stream begins at nothing", Line(N(1000, 1), 14_000), "");
        Is("the menu is closed", Line(null, 14_100), "");
        Is("and opened anew", Line(N(9_000_000, 900), 60_000), "");
    }

    static void ThePicks()
    {
        static JsonObject From(string json) => JsonNode.Parse(json).AsObject();
        static string Text(JsonObject o) => o?.ToJsonString() ?? "nothing";
        Is("what the box kept", Text(new ScreenPicks(new ScreenView { Quality = "best", Sound = false, Display = "D3", Pointer = 4, Lines = 720, Frames = 30, Kbit = 500, Codec = "h264" }).Whole()), """{"quality":"best","sound":false,"display":"D3","pointer":4,"custom":false,"lines":720,"frames":30,"kbit":500,"codec":"h264"}""");
        Is("a part of it that is no use", Text(new ScreenPicks(new ScreenView { Quality = null, Display = null, Pointer = 99, Lines = 50, Frames = 3, Kbit = 7, Codec = "av1" }).Whole()), """{"quality":"balanced","sound":true,"display":"","pointer":1,"custom":false,"lines":0,"frames":0,"kbit":0,"codec":""}""");
        var picks = new ScreenPicks();
        Is("the whole of it", Text(picks.Whole()), """{"quality":"balanced","sound":true,"display":"","pointer":1,"custom":false,"lines":0,"frames":0,"kbit":0,"codec":""}""");
        const string theirs = """nothing {"quality":"best","sound":false,"display":"D2","pointer":2.5,"custom":false,"lines":0,"frames":0,"kbit":0,"codec":""}""";
        Is("the PC's copy counts", Text(picks.Hear(From("""{"quality":"best","sound":false,"display":"D2","pointer":2.5,"fit":"fill"}"""))) + " " + Text(picks.Whole()), theirs);
        Is("what is of no use there is left out", Text(picks.Hear(From("""{"quality":7,"sound":"loud","display":null,"pointer":99}"""))) + " " + Text(picks.Whole()), theirs);
        Is("a pick", Text(picks.Pick(picks.View with { Quality = "fastest" })), """{"quality":"fastest"}""");
        Is("the same again", Text(picks.Pick(picks.View)), "nothing");
        Is("the line died before the PC heard it", Text(picks.Hear(From("""{"quality":"best","sound":true}"""))) + " " + picks.View.Quality + " " + picks.View.Sound, """{"quality":"fastest","custom":false} fastest True""");
        Is("now it has it", Text(picks.Hear(From("""{"quality":"fastest"}"""))), "nothing");
        Is("another place's pick counts then", Text(picks.Hear(From("""{"quality":"balanced"}"""))) + " " + picks.View.Quality, "nothing balanced");
        picks.Pick(picks.View with { Sound = false });
        picks.Over(lost: true);
        Is("a pick outlasts a lost connection", Text(picks.Hear(From("""{"sound":true}"""))), """{"sound":false}""");
        picks.Over(lost: false);
        Is("and not an end the PC said", Text(picks.Hear(From("""{"sound":true}"""))) + " " + picks.View.Sound, "nothing True");
        Is("a PC that says no view", Text(picks.Hear(null)), "nothing");

        string Five() => $"{picks.View.Quality} {picks.View.Custom} {picks.View.Lines} {picks.View.Frames} {picks.View.Kbit} {picks.View.Codec ?? "any"}";
        picks = new ScreenPicks();
        Is("Custom goes out as the best quality with a mark", Text(picks.Pick(picks.View with { Quality = "best", Custom = true })), """{"quality":"best","custom":true}""");
        Is("its picks", Text(picks.Pick(picks.View with { Lines = 720, Kbit = 500, Codec = "h264" })), """{"lines":720,"kbit":500,"codec":"h264"}""");
        Is("a PC that has none of it is told once more", Text(picks.Hear(From("""{"quality":"balanced","custom":false,"lines":0,"frames":0,"kbit":0,"codec":""}"""))),
            """{"quality":"best","custom":true,"lines":720,"kbit":500,"codec":"h264"}""");
        Is("and then it has it", Text(picks.Hear(From("""{"quality":"best","custom":true,"lines":720,"frames":0,"kbit":500,"codec":"h264"}"""))) + " " + Five(), "nothing best True 720 0 500 h264");
        Is("what the PC moved counts", Text(picks.Hear(From("""{"custom":true,"lines":128,"frames":5,"kbit":1000000,"codec":"hevc"}"""))) + " " + Five(), "nothing best True 128 5 1000000 hevc");
        Is("and what is of no use does not", Text(picks.Hear(From("""{"custom":1,"lines":127,"frames":4.5,"kbit":"much","codec":"av1"}"""))) + " " + Five(), "nothing best True 128 5 1000000 hevc");
        Is("another quality leaves the picks", Text(picks.Pick(picks.View with { Quality = "balanced", Custom = false })) + " " + Five(), """{"quality":"balanced","custom":false} balanced False 128 5 1000000 hevc""");
        picks = new ScreenPicks();
        picks.Pick(picks.View with { Quality = "best", Custom = true, Lines = 720 });
        Is("an older PC is not asked without end", Text(picks.Hear(From("""{"quality":"best","sound":true}"""))) + " " + Five(), "nothing best True 720 0 0 any");
        Is("and the picks stay", Text(picks.Hear(From("""{"quality":"best","sound":false}"""))) + " " + Five(), "nothing best True 720 0 0 any");
        Is("until another quality is picked there", Text(picks.Hear(From("""{"quality":"balanced"}"""))) + " " + Five(), "nothing balanced False 720 0 0 any");
        picks = new ScreenPicks();
        picks.Pick(picks.View with { Quality = "best", Custom = true });
        Is("an older PC's answer from before the pick", Text(picks.Hear(From("""{"quality":"balanced"}"""))) + " " + Five(), """{"quality":"best","custom":true} best True 0 0 0 any""");
        picks = new ScreenPicks(new ScreenView { Quality = "fastest", Custom = true });
        Is("the box kept Custom with another quality", Five(), "best True 0 0 0 any");
        picks.Pick(picks.View with { Quality = "fastest", Custom = false });
        Is("a quality never goes alone, or a PC would end Custom by it", Text(picks.Hear(From("""{"quality":"best","custom":false}"""))), """{"quality":"fastest","custom":false}""");
    }

    /// <summary>The display is drawn anew when a page differs from the one
    /// before, and only then.</summary>
    static void TwoPages()
    {
        static ScreenPage Page() => new("id", ScreenGround.Full, "title")
        {
            Line = "line", Rows = [new("row", "text") { Value = "value" }], Picked = "row", Note = "note", Address = "address", Hints = [new(OskInput.South, "Play")],
        };
        Is("the same page once more", Page().Equals(Page()) && Page().GetHashCode() == Page().GetHashCode());
        var row = Page().Rows[0];
        ScreenPage[] others =
        [
            Page() with { Id = "other" }, Page() with { Ground = ScreenGround.Veil }, Page() with { Title = "other" }, Page() with { Line = "other" }, Page() with { Busy = true },
            Page() with { Rows = [] }, Page() with { Picked = "" }, Page() with { Lists = true }, Page() with { Live = true }, Page() with { Note = "other" }, Page() with { Address = "other" }, Page() with { Code = "other" }, Page() with { Keys = new ScreenKeys("", false, 9, () => { }).Look() },
            Page() with { Hints = [new(OskInput.East, "Play")] }, Page() with { Labels = OskFamily.PlayStation }, Page() with { PairCode = "123 456" }, Page() with { Frame = ScreenFrame.TopLeft }, Page() with { Top = 1 },
            Page() with { Rows = [row with { Id = "other" }] }, Page() with { Rows = [row with { Text = "other" }] }, Page() with { Rows = [row with { Kind = ScreenRowKind.Switch }] },
            Page() with { Rows = [row with { Value = "other" }] }, Page() with { Rows = [row with { On = true }] }, Page() with { Rows = [row with { Off = true }] },
            Page() with { Rows = [row with { Less = true }] }, Page() with { Rows = [row with { More = true }] }, Page() with { Rows = [row with { Wifi = (1, false) }] },
        ];
        for (int i = 0; i < others.Length; i++) Is($"a page that differs, {i + 1}", !Page().Equals(others[i]));
        Is("how a page came up does not show", Page().Equals(Page() with { Sudden = true }) && Page().Equals(Page() with { Takes = true }));
        int parts = typeof(ScreenPage).GetProperties(Every).Length - 3 + typeof(ScreenRow).GetProperties(Every).Length - 1;
        Is("each part of a page and of a row was changed once", others.Length, parts);
    }

    const System.Reflection.BindingFlags Every = System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic;

    static void TheLight()
    {
        const int Minute = 60_000;
        var light = new ScreenLight(0);
        Is("the screen has the controllers: lit for ten minutes", light.Look(true, false, 10 * Minute - 1));
        Is("and then black", !light.Look(true, false, 10 * Minute));
        Is("a press lights it, and is spent on that", light.Press(false, false, 11 * Minute) && light.Lit);
        Is("the next one is the page's", !light.Press(false, false, 11 * Minute + 100) && light.Lit);
        Is("each press starts the time anew", light.Look(true, false, 21 * Minute + 99) && !light.Look(true, false, 21 * Minute + 100));

        light = new ScreenLight(0);
        Is("others have them: lit for a minute", light.Look(false, false, Minute - 1) && !light.Look(false, false, Minute));
        light = new ScreenLight(0);
        light.Press(false, true, 30_000);
        Is("somebody's playing does not keep it lit", !light.Look(false, false, Minute));
        Is("nor light it", !light.Press(false, true, Minute + 5000) && !light.Lit);
        Is("nor does a pause of less than a minute", !light.Press(false, true, 2 * Minute + 4999) && !light.Lit);
        Is("a press after a minute's rest does", light.Press(false, true, 3 * Minute + 4999) && light.Lit);
        Is("and it goes black again", !light.Look(false, false, 4 * Minute + 4999));
        Is("View and Menu light it at once", light.Press(true, true, 4 * Minute + 5000) && light.Lit);
        Is("and keep it lit", !light.Press(true, true, 4 * Minute + 50_000) && light.Look(false, false, 5 * Minute + 49_999));

        light = new ScreenLight(0);
        Is("a picture never goes black", light.Look(false, true, 500 * Minute));
        Is("the time starts when it is over", light.Look(false, false, 501 * Minute - 1) && !light.Look(false, false, 501 * Minute));
        light.Light(502 * Minute);
        Is("a display that is plugged in is lit", light.Lit && light.Look(false, false, 503 * Minute - 1));
    }
}
