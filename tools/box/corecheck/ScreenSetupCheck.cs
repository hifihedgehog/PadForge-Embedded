// CoreCheck --screensetup: the settings of the box's own display, on that
// display (model/screen/ScreenSetup.cs), the line of numbers over a picture, and
// what the display's thread makes of a change while the display is on
// (StreamClient.cs, ScreenSettings.cs).
//
// The pages go by a clock that the check sets ahead, so the fifteen seconds of a
// trial pass at once. The display does as it is asked, takes something else, or
// stays dark. With a folder's name the check writes the line of numbers there as
// a picture, to be looked at.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Reflection;
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.Menus;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Engine.Sound;
using PadForge.Services.RemotePlay.Watch;
using SkiaSharp;

static class ScreenSetupCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    static void Comes(string what, Func<string> got, string wanted)
    {
        var clock = Stopwatch.StartNew();
        while (got() != wanted && clock.Elapsed.TotalSeconds < 5) Thread.Sleep(5);
        Is(what, got(), wanted);
    }

    static void Comes(string what, Func<bool> so) => Comes(what, () => so() ? "so" : "not so", "so");

    internal static string Shows(ScreenPage p) => p == null ? "no page" : p.Title + (p.Line.Length == 0 ? "" : " / " + p.Line) + (p.PairCode.Length == 0 ? "" : " [" + p.PairCode + "]")
        + (p.Rows.Count == 0 ? "" : " (" + string.Join(", ", p.Rows.Select(r => (r.Id == p.Picked ? ">" : "") + r.Text
            + (r.Kind == ScreenRowKind.Switch ? (r.On ? " on" : " off") : r.Value.Length > 0 ? " = " + r.Value : ""))) + ")");

    static readonly ScreenMode Own = new(1920, 1080, 60_000), Fast = new(1920, 1080, 120_000), Small = new(1280, 720, 60_000), Other = new(1280, 720, 50_000), Old = new(640, 480, 59_940);

    static readonly ScreenOffer s_offer = new() { Modes = [Own, Fast, Small, Other, Old], Sockets = [("HDMI-1", "TV")] };

    static ScreenDisplay Tv(ScreenMode m, int turn, string socket = "HDMI-1") => new()
    {
        Socket = socket, Name = socket == "HDMI-1" ? "TV" : "Monitor", Width = m.Width, Height = m.Height, MilliHertz = m.MilliHertz, CanvasWidth = m.Width, CanvasHeight = m.Height, Turn = turn,
    };

    internal static int Run(string[] args)
    {
        if (args.Length > 1) return Picture(args[1]);
        TheModes();
        TheMenu();
        TheEdges();
        TheTrial();
        TheSocket();
        TheKeys();
        TheHdr();
        TheSound();
        TheShapes();
        TheNumbers();
        TheThread();
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- the pages by themselves -----------------------------------------

    /// <summary>What the pages order.</summary>
    internal sealed class Orders : IScreenOrders
    {
        internal int Taken;
        public void Watch(string fingerprint) { }
        public void Stop() { }
        public void View(ScreenView view) { }
        public void Take() => Taken++;
        public void Give() { }
    }

    /// <summary>Somebody with a controller in front of the display.</summary>
    sealed class Room : IDisposable
    {
        readonly string _folder = Directory.CreateTempSubdirectory("screen-setup").FullName;
        readonly ScreenFlow _flow;
        internal ScreenFlow Flow => _flow;
        internal readonly ScreenSettings Settings;
        internal readonly WatchOutputs Shapes = new();
        internal long Now = 100_000;
        internal ScreenFacts Facts = new() { LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Holds = true, Display = Tv(Own, 1), Offer = s_offer };

        internal Room()
        {
            Settings = new ScreenSettings(Path.Combine(_folder, "screen.json"), desktop: false, _ => { });
            _flow = new ScreenFlow(new Orders(), [new ScreenSetup(Settings, new ScreenShapes(Shapes, work => work(), () => { }))]);
        }

        internal ScreenPage Page
        {
            get
            {
                Settings.Look(Now);
                return _flow.Page(Facts, Now);
            }
        }
        internal string Shows => ScreenSetupCheck.Shows(Page);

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

        /// <summary>Goes to a row and presses there.</summary>
        internal Room PressOn(string row, params PadKey[] first)
        {
            var ids = Page.Rows.Select(r => r.Id).ToList();
            int by = ids.IndexOf(row) - ids.IndexOf(Page.Picked);
            Press([.. Enumerable.Repeat(by < 0 ? PadKey.Up : PadKey.Down, Math.Abs(by)), .. first]);
            return Press(PadKey.Accept);
        }

        /// <summary>A row of the settings.</summary>
        internal Room Open(string row) => Press(PadKey.Accept).PressOn(row);

        internal ScreenRow Row(string id) => Page.Rows.SingleOrDefault(r => r.Id == id);

        internal void Turns(ScreenMode to, string socket = "HDMI-1") => Facts = Facts with { Display = Tv(to, Facts.Display.Turn + 1, socket) };

        internal string Wish
        {
            get
            {
                var w = Settings.Wish;
                return $"{w.Socket ?? "any"} {w.Width}x{w.Height}@{w.MilliHertz} {w.Left},{w.Top},{w.Right},{w.Bottom}";
            }
        }

        internal string FileSays
        {
            get
            {
                Settings.Write();
                string path = Path.Combine(_folder, "screen.json");
                return File.Exists(path) ? File.ReadAllText(path).ReplaceLineEndings("").Replace(" ", "") : "no file";
            }
        }

        internal void Close() => _flow.Gone();
        public void Dispose() => Clear(_folder);
    }

    /// <summary>Removes a folder the settings may still be written to.</summary>
    static void Clear(string folder)
    {
        for (int i = 0; ; i++)
        {
            try { Directory.Delete(folder, true); return; }
            catch (IOException) when (i < 50) { Thread.Sleep(20); }
        }
    }

    const string Menu = "Settings / TV at HDMI-1 ({0}Screen Edges, {1}Resolution = 1920 x 1080, 60 Hz, Sound Settings, Keyboard and Mouse on, {2}Numbers over a Picture off, Turn This Display Off)";
    static readonly string s_atEdges = string.Format(Menu, ">", "", ""), s_atModes = string.Format(Menu, "", ">", "");
    const string Unmoved = "any 0x0@0 0,0,0,0";

    static void TheModes()
    {
        ScreenLib.Mode M(int width, int height, int milliHertz, int flags = 0) => new() { Width = width, Height = height, MilliHertz = milliHertz, Flags = flags };
        string Of(params ScreenLib.Mode[] modes) => string.Join(" ", BoxScreen.Offered(modes).Select(m => $"{m.Width}x{m.Height}@{m.MilliHertz}"));
        Is("the box's own choice is first, then the largest and fastest",
            Of(M(720, 480, 59_940), M(3840, 2160, 60_000, ScreenLib.Preferred), M(1280, 720, 50_000), M(1920, 1080, 60_000), M(1920, 1080, 120_000), M(1280, 720, 60_000)),
            "3840x2160@60000 1920x1080@120000 1920x1080@60000 1280x720@60000 1280x720@50000 720x480@59940");
        Is("the choice stands before larger ones",
            Of(M(3840, 2160, 30_000, ScreenLib.Preferred), M(1920, 1080, 60_000), M(1920, 1080, 120_000)), "1920x1080@120000 3840x2160@30000 1920x1080@60000");
        Is("no interlaced one, none twice, and none without room for a page",
            Of(M(1920, 1080, 60_000, ScreenLib.Interlaced), M(1280, 720, 60_000, ScreenLib.Preferred), M(1280, 720, 60_000), M(720, 400, 70_000), M(640, 480, 60_000)), "1280x720@60000 640x480@60000");
        Is("a display that names nothing", Of(), "");
    }

    static void TheMenu()
    {
        using var room = new Room();
        Is("the first page leads there", room.Shows, "PadForge / No paired PCs. Open PadForge in a browser and pair one under Extras. Then you can play its games here. (>Settings)");
        room.Press(PadKey.Accept);
        Is("the page", room.Shows, s_atEdges);
        room.Press(PadKey.Back);
        Is("Back leads to the first page", room.Page.Title, "PadForge");

        room.Open("off");
        Is("turning the display off is asked first", room.Shows, "Turn This Display Off? / This device then shows nothing on a display, and a desktop or another program can use it. "
            + "To turn it on again, open PadForge in a browser and turn on Use a Display under Extras, Remote Play. (>Cancel, Turn Off)");
        room.Press(PadKey.Accept);
        Is("and Cancel is what stands first", room.Settings.On);
        room.Press(PadKey.Accept, PadKey.Down, PadKey.Accept);
        Is("Turn Off turns it off", !room.Settings.On && room.FileSays == """{"On":false}""");
        room.Close();
        room.Settings.Keep(room.Settings.Kept with { On = true });
        room.Press(PadKey.Accept);
        room.PressOn("off");
        Is("the next time it begins with Cancel again", room.Page.Rows.Single(r => r.Id == room.Page.Picked).Text, "Cancel");
    }

    static void TheEdges()
    {
        using var room = new Room();
        room.Open("edges");
        Is("the first corner", room.Shows + " " + room.Page.Frame, "Screen Edges / Move the top left corner in until you see both of its lines. Left 0, top 0. TopLeft");
        room.Press(PadKey.Right, PadKey.Right, PadKey.Down);
        Is("the D-pad moves it, and the display follows", room.Page.Line[^14..] + " " + room.Wish, "Left 4, top 2. any 0x0@0 4,2,0,0");
        room.Press(PadKey.Up, PadKey.Up, PadKey.Left, PadKey.Left, PadKey.Left);
        Is("never past the edge", room.Wish, Unmoved);
        room.Press([.. Enumerable.Repeat(PadKey.Right, 60)]);
        Is("and not farther in than the display hardware goes", room.Wish, "any 0x0@0 100,0,0,0");
        room.Press([.. Enumerable.Repeat(PadKey.Left, 40)]);
        room.Press(PadKey.Accept, PadKey.Left, PadKey.Up, PadKey.Up, PadKey.Up);
        Is("then the other one", room.Shows + " " + room.Page.Frame + " " + room.Wish, "Screen Edges / Now move the bottom right corner in the same way. Right 2, bottom 6. BottomRight any 0x0@0 20,0,2,6");
        Is("nothing is kept yet", room.FileSays, "no file");
        room.Press(PadKey.Accept);
        Is("Save keeps both", room.FileSays, """{"Left":20,"Right":2,"Bottom":6}""");
        Is("the page says that they are moved", room.Page.Rows[0].Value, "Moved In");

        room.Press(PadKey.Accept, PadKey.Left, PadKey.Accept, PadKey.Back, PadKey.Back);
        Is("Back twice leaves them as they were", room.Wish + " " + room.Page.Title, "any 0x0@0 20,0,2,6 Settings");
        room.Press(PadKey.Accept, PadKey.Left);
        room.Close();
        Is("so does a display that goes away", room.Wish, "any 0x0@0 20,0,2,6");
        AFingerOnTheEdges();
    }

    /// <summary>A finger on the page of the edges. The drawing moves under it as the
    /// edges do.</summary>
    static void AFingerOnTheEdges()
    {
        using var room = new Room();
        room.Open("edges");
        room.Facts = room.Facts with { Holds = false, Fingers = true };
        room.Now += ScreenFlow.QuietMs;
        var desk = new TouchDesk(() => room.Now);
        var touch = new ScreenTouch(room.Flow);
        using var drawn = new ScreenStack(Own.Width, Own.Height, []);
        void Show()
        {
            drawn.Paint(room.Page, default, room.Now);
            desk.Stands(new TouchStand(TouchPlane.Of(room.Facts.Display, room.Settings.Wish), Over: false));
        }
        void At(TouchStep step, double x, double y)
        {
            desk.Take(new TouchNews(step, 1, x / Own.Width, y / Own.Height, false, 1));
            while (desk.TryTake(out var press)) touch.Take(press, room.Page, drawn, room.Facts, room.Now);
            Show();
        }
        Show();
        At(TouchStep.Down, 700, 500);
        At(TouchStep.Move, 704, 503);
        Is("a finger that rests moves nothing", room.Wish, Unmoved);
        At(TouchStep.Move, 740, 500);
        for (int i = 1; i <= 30; i++) At(TouchStep.Move, 740 + i, 500 + i / 2);
        Is("one that pulls takes the corner along, as far as it goes itself", room.Wish, "any 0x0@0 30,14,0,0");
        At(TouchStep.Move, 1700, 504);
        Is("to the end", room.Wish, "any 0x0@0 100,4,0,0");
        At(TouchStep.Move, 1660, 504);
        At(TouchStep.Up, 1660, 504);
        Is("and back, and presses nothing", room.Wish + " " + room.Page.Frame, "any 0x0@0 60,4,0,0 TopLeft");
        var next = drawn.Parts.First(p => p.What is System.Runtime.CompilerServices.ITuple all && all[0] is ScreenHint { Button: OskInput.South }).Place;
        // The hint's place on the display, which the edges have moved in.
        double x = 60 + (next.X + next.Width / 2.0) * (Own.Width - 60) / Own.Width, y = 4 + (next.Y + next.Height / 2.0) * (Own.Height - 4) / Own.Height;
        At(TouchStep.Down, x, y);
        At(TouchStep.Up, x, y);
        At(TouchStep.Down, 700, 500);
        At(TouchStep.Move, 740, 500);
        At(TouchStep.Move, 720, 490);
        At(TouchStep.Lost, 720, 490);
        Is("then the other corner", room.Wish + " " + room.Page.Frame, "any 0x0@0 60,4,20,10 BottomRight");
    }

    const string List = "Resolution / Left and right pick how many pictures a second. ({0}Automatic = 1920 x 1080, 60 Hz, 1920 x 1080 = 60 Hz, {1}1280 x 720 = {2} Hz, 640 x 480 = 59.94 Hz)";

    static void TheTrial()
    {
        using var room = new Room();
        room.Open("modes");
        Is("the resolutions", room.Shows, string.Format(List, ">", "", 60));
        var sizes = room.Page.Rows;
        Is("which way there is more", $"{sizes[1].Less} {sizes[1].More} {sizes[2].Less} {sizes[2].More} {sizes[3].Less} {sizes[3].More}", "False True True False False False");
        room.Press(PadKey.Accept);
        Is("the one that is on needs no question", room.Shows + " " + room.Wish, s_atModes + " " + Unmoved);

        const string Asked = "any 1280x720@50000 0,0,0,0", Keep = "Keep This Resolution? / 1280 x 720, 50 Hz. The previous one comes back in {0}. (>Go Back, Keep It)";
        void Try(ScreenMode takes, string row, string says, params PadKey[] first)
        {
            room.PressOn("modes").PressOn(row, first);
            Is("another one is asked for", room.Shows + " " + room.Wish, "Changing the Display " + says);
            room.Now += 3000;
            room.Turns(takes);
        }
        void Slower() => Try(Other, "1280x720", Asked, PadKey.Left);
        Slower();
        Is("the question, with the whole time", room.Shows, string.Format(Keep, "15 seconds"));
        room.Now += 13_500;
        Is("it counts down", room.Shows, string.Format(Keep, "2 seconds"));
        room.Now += 600;
        Is("to the last second", room.Shows, string.Format(Keep, "1 second"));
        room.Now += 1000;
        Is("then the one before is asked for", room.Page.Title + " " + room.Wish, "Resolution " + Unmoved);
        room.Turns(Own);
        Is("nothing was kept", room.FileSays, "no file");

        room.Press(PadKey.Back);
        Slower();
        room.Press(PadKey.Accept);
        Is("a press goes back at once", room.Page.Title + " " + room.Wish, "Resolution " + Unmoved);
        room.Turns(Own);

        room.Press(PadKey.Back);
        Slower();
        room.Press(PadKey.Down, PadKey.Accept);
        Is("Keep It keeps it", room.FileSays, """{"Width":1280,"Height":720,"MilliHertz":50000}""");
        room.Now += 60_000;
        Is("for good", room.Page.Rows[1].Value + " " + room.Wish, "1280 x 720, 50 Hz " + Asked);

        // A display can refuse a mode that it names itself. The box then takes
        // the next best one, and that is no answer to the question.
        Try(Own, "640x480", "any 640x480@59940 0,0,0,0");
        Is("a display that refuses", room.Shows + " " + room.Wish, "The Display Did Not Take It / It does not show 640 x 480, 59.94 Hz. The previous resolution is back. (>Back) " + Asked);
        room.Press(PadKey.Accept);
        Is("leads back to the list", room.Page.Title, "Resolution");
        room.Turns(Other);

        // The time runs also when nothing comes back at all.
        room.PressOn("automatic");
        Is("Automatic is tried as any other", room.Shows + " " + room.Wish, "Changing the Display " + Unmoved);
        room.Now += ScreenSetup.TrialMs;
        Is("a display that stays dark gets the one before", room.Page.Title + " " + room.Wish, "Resolution " + Asked);
        room.Press(PadKey.Accept);
        room.Close();
        Is("so does one that goes away", room.Wish, Asked);
    }

    static void TheSocket()
    {
        using var room = new Room();
        room.Settings.Keep(new ScreenKept { Width = 1280, Height = 720, MilliHertz = 60_000, Left = 10 });
        room.Facts = room.Facts with { Offer = s_offer with { Sockets = [("HDMI-1", "TV"), ("HDMI-2", "Monitor")] } };
        room.Press(PadKey.Accept);
        Is("the other socket", room.Page.Rows[2].Text + " = " + room.Page.Rows[2].Value, "Switch to HDMI-2 = Monitor");
        room.Press(PadKey.Down, PadKey.Down, PadKey.Accept);
        Is("is tried with its display's own mode", room.Shows + " " + room.Wish, "Changing the Display HDMI-2 0x0@0 0,0,0,0");
        room.Turns(Own, "HDMI-2");
        Is("and asked about", room.Shows, "Use This Display? / This device goes back to the display at HDMI-1 in 15 seconds. (>Go Back, Keep It)");
        room.Press(PadKey.Accept);
        // No socket is kept yet, and any would be the one that is on now.
        Is("Go Back", room.Wish, "HDMI-1 1280x720@60000 10,0,0,0");
        room.Turns(Small);
        room.Press(PadKey.Accept);
        room.Turns(Own, "HDMI-2");
        _ = room.Page;
        room.Now += ScreenSetup.TrialMs;
        Is("without an answer it goes back by itself", room.Page.Title + " " + room.Wish, "Settings HDMI-1 1280x720@60000 10,0,0,0");
        Is("nothing of that is kept", !room.FileSays.Contains("Socket"));
        room.Turns(Small);
        room.Press(PadKey.Accept);
        room.Turns(Own, "HDMI-2");
        room.Press(PadKey.Down, PadKey.Accept);
        Is("Keep It", room.FileSays, """{"Socket":"HDMI-2"}""");
        Is("the way back is there", room.Page.Line + " " + room.Page.Rows[2].Text, "Monitor at HDMI-2 Switch to HDMI-1");
        room.Press(PadKey.Accept);
        room.Turns(Own, "HDMI-2");
        Is("a socket whose display is gone", room.Shows, "The Display Did Not Take It / The display at HDMI-1 did not turn on. (>Back)");
    }

    // ----- the numbers over a picture --------------------------------------

    static StreamNumbers N(long bytes, long packets, long lost, long way = 41_000, int micros = 9_600, double rate = 59.7)
        => new(LinkWatchState.Watching, "", new(way, packets, bytes, 0, lost, 0, 0), new(rate, 0, micros, 0, 1920, 1080));

    static void TheKeys()
    {
        using var room = new Room();
        Is("keyboard and mouse go to the PC at first", room.Settings.Keys && room.FileSays == "no file");
        room.Open("keys");
        Is("a press keeps them here", !room.Settings.Keys && room.FileSays == """{"Keys":false}""");
        Is("and the row says so", room.Row("keys") is { Text: "Keyboard and Mouse", On: false, Less: false, More: true });
        room.Press(PadKey.Right);
        Is("Right turns them on", room.Settings.Keys);
        room.Press(PadKey.Left);
        Is("and Left off", !room.Settings.Keys);
    }

    static void TheHdr()
    {
        using var room = new Room();
        room.Press(PadKey.Accept);
        Is("a display without HDR has no switch for it", room.Row("hdr") == null);
        room.Facts = room.Facts with { Display = room.Facts.Display with { Hdr = true } };
        Is("one with it has, and it is on", room.Settings.Hdr && room.Row("hdr") is { Text: "HDR", On: true, Less: true, More: false });
        room.PressOn("hdr");
        Is("a press turns it off", !room.Settings.Hdr && room.FileSays == """{"Hdr":false}""");
        room.Press(PadKey.Right);
        Is("Right turns it on", room.Settings.Hdr && room.FileSays == "{}");
        room.Press(PadKey.Left);
        Is("and Left off", !room.Settings.Hdr);
        room.Press(PadKey.Left);
        Is("where it stays at the next one", !room.Settings.Hdr);

        room.PressOn("modes");
        room.Press(PadKey.Down, PadKey.Down, PadKey.Accept);
        room.Facts = room.Facts with { Display = room.Facts.Display with { Bright = true } };
        Is("a signal that turns to HDR is no answer to a trial", room.Page.Id, "changing");
        room.Turns(Small);
        Is("the mode that was asked for is", room.Page.Title, "Keep This Resolution?");
    }

    static void TheSound()
    {
        using var room = new Room();
        room.Facts = room.Facts with { Outputs = [("a", "TV"), ("b", "Headphones")] };
        room.Open("sound");
        Is("before any sound", room.Shows, "Sound Settings / More settings show here while sound plays. (>Output Device = Automatic, Channels = Automatic)");
        room.Press(PadKey.Left);
        Is("Left stays at the first", room.FileSays == "no file" && room.Row("output") is { Less: false, More: true });
        room.Press(PadKey.Right, PadKey.Right, PadKey.Right);
        Is("Right goes to the last and no farther", room.Row("output") is { Value: "Headphones", Less: true, More: false });
        Is("its ID is kept", room.FileSays, """{"Output":"b"}""");
        room.Press(PadKey.Accept);
        Is("Accept begins again", room.Row("output").Value + " " + room.FileSays, "Automatic {}");
        room.Press(PadKey.Accept, PadKey.Accept);
        room.Facts = room.Facts with { Outputs = [("a", "TV")] };
        Is("one that is unplugged is still the one", room.Row("output").Value + " " + room.Settings.Kept.Output, "(Unavailable Device) b");
        room.Press(PadKey.Left);
        Is("until another is picked", room.Row("output") is { Value: "TV", More: false } && room.Settings.Kept.Output == "a");
        room.Press(PadKey.Down, PadKey.Right, PadKey.Right);
        Is("channels", room.Row("channels").Value + " " + room.Settings.Channels, "5.1 6");
        room.Press(PadKey.Right, PadKey.Right);
        Is("no more than there are", room.Row("channels") is { Value: "7.1", More: false } && room.Settings.Channels == 8);
        room.Press(PadKey.Left, PadKey.Left);
        Is("stereo", room.Row("channels").Value + " " + room.Settings.Channels, "Stereo 2");
        room.Press(PadKey.Left);
        Is("and the output's own again", room.Row("channels").Value + " " + room.FileSays, """Automatic {"Output":"a"}""");

        room.Facts = room.Facts with { Output = new("a TV", "TV", 8) };
        Is("an output for more than two", room.Shows, "Sound Settings / Settings for TV (Output Device = TV, >Channels = Automatic, Limiter on)");
        room.Facts = room.Facts with { Output = new("b", "Headphones", 2) };
        Is("headphones have crossfeed", room.Shows, "Sound Settings / Settings for Headphones (Output Device = TV, >Channels = Automatic, Crossfeed = Off, Limiter on)");
        int Level() => room.Shapes.ShapeOf("b").CrossfeedLevel;
        room.PressOn("crossfeed");
        Is("a press takes the first", Level() == 1 && room.Row("crossfeed") is { Value.Length: > 0, Less: true, More: true });
        room.Press(PadKey.Left, PadKey.Left);
        Is("Left ends at none", Level() == 0 && room.Row("crossfeed") is { Value: "Off", Less: false });
        room.Press([.. Enumerable.Repeat(PadKey.Right, 12)]);
        Is("Right at the user's own", Level() == 9 && room.Row("crossfeed") is { Value: "Custom", More: false });
        room.Press(PadKey.Accept);
        Is("and Accept begins again there too", Level() == 0);
        room.PressOn("limiter");
        Is("the limiter goes off", !room.Shapes.ShapeOf("b").LimiterEnabled && room.Row("limiter") is { On: false, More: true });
        Is("for that output alone", room.Shapes.ShapeOf("a TV").LimiterEnabled);
        room.Press(PadKey.Right);
        Is("and on", room.Shapes.ShapeOf("b").LimiterEnabled);
        room.Shapes.Keep("b", "Headphones", new SoundShape { EqBands = "PK:1000:-3:1:1", EqPreampDb = -3, CrossfeedLevel = 5 });
        Is("bands that were set in a browser bring a switch", room.Row("eq") is { Text: "Parametric EQ", On: false });
        room.PressOn("eq");
        Is("which changes nothing else", room.Shapes.ShapeOf("b") is { EqEnabled: true, EqBands: "PK:1000:-3:1:1", EqPreampDb: -3, CrossfeedLevel: 5, LimiterEnabled: true });
        room.Press(PadKey.Back);
        Is("Back leads to the settings", room.Page.Title + " " + room.Page.Picked, "Settings sound");
    }

    /// <summary>A pick is heard and shown at once, though the list of them belongs to
    /// the thread of the page in a browser.</summary>
    static void TheShapes()
    {
        var outputs = new WatchOutputs();
        var posted = new Queue<Action>();
        int told = 0;
        var shapes = new ScreenShapes(outputs, posted.Enqueue, () => told++);
        var tv = new ScreenOutput("tv", "TV", 2);
        shapes.Change(tv, s => s.CrossfeedLevel = 2);
        shapes.Change(tv, s => s.LimiterEnabled = false);
        Is("two picks count before the list has them", shapes.Of("tv") is { CrossfeedLevel: 2, LimiterEnabled: false } && outputs.ShapeOf("tv").CrossfeedLevel == 0);
        posted.Dequeue()();
        Is("the first one in the list takes nothing back", shapes.Of("tv") is { CrossfeedLevel: 2, LimiterEnabled: false });
        posted.Dequeue()();
        Is("then it has both", outputs.ShapeOf("tv") is { CrossfeedLevel: 2, LimiterEnabled: false } && told == 2);
        outputs.Keep("tv", "TV", new SoundShape { CrossfeedLevel = 3 });
        Is("and what a browser sets later counts here", shapes.Of("tv") is { CrossfeedLevel: 3, LimiterEnabled: true } && told == 3);
        var entry = outputs.ShapeOf("tv");
        shapes.Change(tv, s => s.CrossfeedLevel = 5);
        Is("the list's own entry is not touched on this thread", entry.CrossfeedLevel == 3 && shapes.Of("tv").CrossfeedLevel == 5);
        posted.Dequeue()();
        shapes.Dispose();
        outputs.Keep("tv", "TV", new SoundShape());
        Is("nobody hears of it after the end", told == 4);
    }

    static void TheNumbers()
    {
        using var room = new Room();
        room.Open("numbers");
        Is("a press turns them on", room.Settings.Kept.Numbers && room.FileSays == """{"Numbers":true}""");
        room.Press(PadKey.Left);
        Is("Left turns them off", !room.Settings.Kept.Numbers);
        room.Press(PadKey.Right);
        Is("and Right on", room.Settings.Kept.Numbers);

        bool on = false;
        StreamNumbers? next = null;
        int reads = 0;
        using var gauge = new ScreenGauge(() => on, () => { reads++; return next; });
        var over = new ScreenStage(1920, 1080, 1.5, new(0, 0, 1920, 1080), null);
        Is("off, nothing is drawn and nothing read", !gauge.Look(over, 1000) && gauge.Place.Empty && reads == 0 && gauge.Rests(1000) == int.MaxValue);
        (on, next) = (true, N(1_000_000, 1000, 5));
        Is("the first look only begins to count", !gauge.Look(over, 2000) && gauge.Text == "" && gauge.Rests(2000) == 1000);
        next = N(2_775_000, 2990, 15);
        Is("within the second nothing is read", !gauge.Look(over, 2900) && reads == 1);
        Is("then they are there", gauge.Look(over, 3000));
        Is("what they say", gauge.Text, "60 fps    12 ms    14.2 Mbit/s    0.5% lost");
        Is("inside the display", gauge.Place == gauge.Place.Within(1920, 1080) && gauge.Place.Width is > 300 and < 900);
        next = N(500, 4, 0, way: -1);
        Is("another stream begins at nothing", !gauge.Look(over, 4000));
        next = N(500, 4, 0, way: -1);
        gauge.Look(over, 5000);
        Is("a way nobody has measured is left out", gauge.Text, "60 fps    0.0 Mbit/s    0.0% lost");
        Is("under a page of its own they go", gauge.Look(over with { Page = new("over lost", ScreenGround.Veil, "Connection Lost") }, 5100) && gauge.Place.Empty);
        Is("and stay beside the menu", !gauge.Look(over with { Page = new("menu", ScreenGround.Beside, "Desk") }, 5200) && gauge.Rests(5200) == 1000);
        next = N(1_250_500, 1004, 0);
        gauge.Look(over with { Page = new("menu", ScreenGround.Beside, "Desk") }, 6200);
        Is("there they are again", gauge.Text, "60 fps    12 ms    10.0 Mbit/s    0.0% lost");
        next = N(1_250_500, 1004, 0, micros: 0, rate: 0);
        gauge.Look(over, 7200);
        Is("while the PC's screen stands still, no picture is on its way", gauge.Text, "0 fps    0.0 Mbit/s    0.0% lost");
        Is("without a picture they go", gauge.Look(over with { Picture = default }, 7300) && gauge.Place.Empty);
    }

    static int Picture(string folder)
    {
        Directory.CreateDirectory(folder);
        foreach (var (width, height, unit) in new[] { (1920, 1080, 1.5), (640, 480, 0.5) })
        {
            var next = N(0, 0, 0);
            using var gauge = new ScreenGauge(() => true, () => next);
            var over = new ScreenStage(width, height, unit, new(0, 0, width, height), null);
            gauge.Look(over, 0);
            next = N(1_775_000, 1990, 10);
            gauge.Look(over, 1000);
            using var seen = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
            using var canvas = new SKCanvas(seen);
            canvas.Clear(new SKColor(0xD0, 0xD8, 0xE0));
            gauge.Draw(canvas);
            using var data = seen.Encode(SKEncodedImageFormat.Png, 100);
            File.WriteAllBytes(Path.Combine(folder, $"{width}x{height}-numbers.png"), data.ToArray());
        }
        Console.WriteLine("2 pictures in " + folder);
        return 0;
    }

    // ----- the display's thread --------------------------------------------

    static long s_ahead;

    /// <summary>Sets the clock of the pages ahead, for this check and the one of
    /// the pairing (ScreenLinkCheck.cs).</summary>
    internal static void Later(long milliseconds) => Interlocked.Add(ref s_ahead, milliseconds);

    internal static void TakeTheClock() => typeof(MenuClock).GetProperty("Source", BindingFlags.NonPublic | BindingFlags.Static)
        .SetValue(null, (Func<long>)(() => Environment.TickCount64 + Volatile.Read(ref s_ahead)));

    /// <summary>A display that follows what it is asked for: another mode or
    /// socket turns it off, and it is on again a moment later.</summary>
    internal sealed class Follower : IScreen
    {
        readonly object _gate = new();
        ScreenWish _wish;
        int _turn;
        volatile ScreenDisplay _on;

        /// <summary>A mode or a socket that it stays dark with.</summary>
        internal volatile Func<ScreenWish, bool> Refuses = _ => false;
        internal volatile bool Closed;

        internal Follower(ScreenWish wish) => _wish = wish;

        public ScreenDisplay Display => _on;
        public bool IsTaken => false;
        public ScreenOffer Offer { get; } = s_offer;
        public ScreenRect Picture => default;
        public (int Width, int Height) PictureSize => default;
        public event Action Changed;
        public event Action<IScreenSource> Began { add { } remove { } }

        public ScreenWish Wish
        {
            get { lock (_gate) return _wish; }
            set
            {
                lock (_gate)
                {
                    var before = _wish;
                    _wish = value;
                    if ((value.Socket, value.Width, value.Height, value.MilliHertz) == (before.Socket, before.Width, before.Height, before.MilliHertz)) return;
                }
                _on = null;
                Changed?.Invoke();
                new Thread(() => { Thread.Sleep(40); TurnOn(value); }) { IsBackground = true }.Start();
            }
        }

        internal void TurnOn(ScreenWish wish)
        {
            lock (_gate) if (wish != _wish || Refuses(wish)) return;
            var m = wish.Width == 0 ? Own : new ScreenMode(wish.Width, wish.Height, wish.MilliHertz);
            _on = Tv(m, Interlocked.Increment(ref _turn));
            Changed?.Invoke();
        }

        internal void Unplug()
        {
            _on = null;
            Changed?.Invoke();
        }

        public void Start() => TurnOn(_wish);
        public void Wake() { }
        public void Show(IScreenSource source) { }
        public bool Draw(ScreenDisplay on, IntPtr pixels, int stride, ScreenRect changed, ScreenRect shown, ScreenZoom zoom) => on == _on;
        public ScreenNumbers Numbers() => default;
        public void Dispose() => Closed = true;
    }

    internal sealed class Pads : IScreenPads
    {
        readonly ConcurrentQueue<PadKey> _keys = new();
        internal Action Pressed;
        internal volatile bool Held;
        /// <summary>How many times others got them, and how many times the
        /// display's thread found no press.</summary>
        internal volatile int Lost, Rounds;
        public OskFamily Labels => OskFamily.Xbox;
        public int Count() => 1;
        public void Hold() => Held = true;
        public void LetGo()
        {
            if (Held) Lost++;
            Held = false;
        }
        public void Settle() { }
        public bool TryTake(out PadKey key)
        {
            key = default;
            if (Held && _keys.TryDequeue(out key)) return true;
            Rounds++;
            return false;
        }
        public PadGlance Glance() => PadGlance.Nothing;
        public void Dispose() { }
        internal void Press(PadKey key)
        {
            _keys.Enqueue(key);
            Pressed();
        }
    }

    sealed class Silence : IScreenSpeaker
    {
        public void Use(ScreenDisplay display, string output, int channels) { }
        public void Play(IScreenSound source) { }
        public ScreenOutput Output => null;
        public void Dispose() { }
    }

    /// <summary>A box with the pages of both parts.</summary>
    internal sealed class Box : IStreamHost, IDisposable
    {
        readonly string _folder = Directory.CreateTempSubdirectory("screen-box").FullName;
        readonly IScreenPairing _pairing;
        internal readonly Pads Pads = new();
        internal readonly StreamClient Client;
        internal readonly ScreenSettings Settings;
        internal volatile Follower Screen;
        internal volatile int Opened;

        internal Box(IScreenPairing pairing)
        {
            _pairing = pairing;
            Settings = new ScreenSettings(Path.Combine(_folder, "screen.json"), desktop: false, _ => { });
            Client = new StreamClient(this, Settings, _ => { });
            Client.Start();
        }

        internal string Shows => ScreenSetupCheck.Shows(Client.Page);

        /// <summary>Presses one after the other, each long enough after the page
        /// came up.</summary>
        internal void Press(params PadKey[] keys)
        {
            foreach (var key in keys)
            {
                Rest();
                Later(ScreenFlow.QuietMs + 20);
                Pads.Press(key);
            }
            Rest();
        }

        /// <summary>Until the display's thread has taken what was pressed and
        /// has the next page up, which takes a slow machine longer: the round
        /// that takes a press ends before the third look after it.</summary>
        void Rest()
        {
            int rounds = Pads.Rounds;
            Thread.Sleep(120);
            if (Pads.Held) SpinWait.SpinUntil(() => Pads.Rounds >= rounds + 3, 5000);
        }

        public IScreen NewScreen(ScreenWish wish)
        {
            Opened++;
            return Screen = new Follower(wish);
        }
        public IScreenPads NewPads(Action pressed) { Pads.Pressed = pressed; return Pads; }
        public IScreenSpeaker Speaker { get; } = new Silence();
        public IScreenSpeaker NewSpeaker(Action changed) => Speaker;
        public IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake) => [new ScreenLink(_pairing), new ScreenSetup(settings, new ScreenShapes(new WatchOutputs(), work => work(), wake))];
        public IReadOnlyList<IScreenLayer> NewLayers(Action wake) => [];
        public IReadOnlyList<ScreenCodec> Codecs => [ScreenCodec.H264];
        public LinkServer Link => null;
        public IEnumerable<(string Fingerprint, string Name)> Paired => [];
        public bool EngineRuns => true;
        public bool CableTaken => false;
        public bool MotionIsRead => false;
        public bool BrowserWatches => false;
        public string Address => "http://box.local:8088";

        public void Dispose()
        {
            Client.Dispose();
            Clear(_folder);
        }
    }

    static void TheThread()
    {
        TakeTheClock();
        using var box = new Box(new ScreenLinkCheck.Link());
        Comes("the display comes on", () => box.Client.Page?.Title ?? "", "PadForge");
        Comes("with the controllers", () => box.Pads.Held);
        box.Press(PadKey.Down, PadKey.Accept);
        Comes("the settings", () => box.Shows, s_atEdges);
        box.Press(PadKey.Down, PadKey.Accept, PadKey.Down, PadKey.Down, PadKey.Accept);
        Comes("the display changes, and the question comes", () => box.Client.Page?.Title ?? "", "Keep This Resolution?");
        Is("at what it was asked for", box.Screen.Display.Width + " " + box.Screen.Wish.Width, "1280 1280");
        Later(ScreenSetup.TrialMs);
        Comes("nobody answers, and it changes back", () => $"{box.Screen.Display?.Width} {box.Client.Page?.Title}", "1920 Resolution");

        // Nobody sees a question on a display that stays dark.
        box.Screen.Refuses = w => w.Width != 0;
        box.Press(PadKey.Accept);
        Comes("a display that stays dark", () => box.Screen.Display == null);
        box.Pads.Press(PadKey.Accept);
        Thread.Sleep(120);
        Is("takes no press for a page that nobody sees", box.Screen.Wish.Width == 1280);
        Later(ScreenSetup.TrialMs);
        Comes("and comes back by itself", () => $"{box.Screen.Display?.Width} {box.Client.Page?.Title}", "1920 Resolution");
        Is("the controllers stayed here all the time", box.Pads.Held && box.Pads.Lost == 0);

        // Only for as long as such a change takes.
        box.Screen.Refuses = _ => true;
        box.Press(PadKey.Accept);
        Comes("a display that is gone for good", () => box.Screen.Display == null);
        Later(ScreenSetup.TrialMs);
        Comes("is asked for what was there before", () => box.Screen.Wish.Width == 0);
        Later(30_000);
        Comes("and the controllers go", () => !box.Pads.Held);
        box.Screen.Refuses = _ => false;
        box.Screen.TurnOn(box.Screen.Wish);
        Comes("when it is there again, the first page is", () => box.Client.Page?.Title ?? "", "PadForge");
        Comes("with the controllers again", () => box.Pads.Held);

        box.Press(PadKey.Down, PadKey.Accept, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Accept, PadKey.Down, PadKey.Accept);
        var first = box.Screen;
        Comes("the display is turned off for good", () => first.Closed && !box.Pads.Held && box.Client.Page == null && !box.Client.Uses);
        box.Client.Use(true);
        Comes("a browser turns it on again", () => box.Client.Uses && box.Opened == 2 && box.Client.Page?.Title == "PadForge" && box.Pads.Held);
        box.Client.Use(false);
        Comes("and off", () => box.Screen.Closed && !box.Pads.Held);
        box.Client.Use(true);
        Comes("as often as it likes", () => box.Opened == 3 && box.Client.Page != null);
    }

    // ----- for the drawing -------------------------------------------------

    /// <summary>The pages of the settings, for the check of the drawing
    /// (DisplayCheck.cs).</summary>
    internal static List<(string Name, ScreenPage Page)> Samples()
    {
        var all = new List<(string, ScreenPage)>();
        using var room = new Room();
        room.Settings.Keep(new ScreenKept { Numbers = true });
        room.Facts = room.Facts with { Offer = s_offer with { Sockets = [("HDMI-1", "TV"), ("HDMI-2", "SAMSUNG")] } };
        room.Press(PadKey.Accept);
        all.Add(("setup", room.Page));
        room.Press(PadKey.Accept);
        all.Add(("edges", room.Page));
        room.Press(PadKey.Accept);
        all.Add(("edges-2", room.Page));
        room.Press(PadKey.Accept, PadKey.Down, PadKey.Accept, PadKey.Down);
        all.Add(("modes", room.Page));
        room.Press(PadKey.Down, PadKey.Accept);
        all.Add(("changing", room.Page));
        room.Turns(Small);
        all.Add(("keep", room.Page));
        room.Turns(Own);
        room.Press(PadKey.Accept, PadKey.Down, PadKey.Accept);
        room.Turns(Own);
        all.Add(("refused", room.Page));
        room.Press(PadKey.Accept, PadKey.Back);
        room.Shapes.Keep("a", "TV", new SoundShape { EqBands = "PK:1000:-3:1:1", CrossfeedLevel = 6 });
        room.Facts = room.Facts with { Display = room.Facts.Display with { Hdr = true }, Outputs = [("a", "TV")], Output = new("a", "TV", 2) };
        all.Add(("setup-hdr", room.Page));
        room.PressOn("sound");
        all.Add(("sound", room.Page));
        room.Press(PadKey.Back).PressOn("off");
        all.Add(("unused", room.Page));
        return all;
    }
}
