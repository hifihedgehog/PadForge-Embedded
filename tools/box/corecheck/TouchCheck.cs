// CoreCheck --touch: a touch panel on the box's own display, and what it is
// used for: PadForge's Touch Controller and Touchpad Overlay over a PC's
// picture, and the pages of the display. No panel is needed.
//
// With a folder's name it writes PadForge's starters, the grip and its menu
// there as pictures, to be looked at. With "panels" and a number it reads the
// touch panels that are there for that many seconds, and says what each finger
// does. With "show" it puts a pad on a display (TouchShow.cs).
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using BoxModel;
using NAudio.Wave;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Common.TouchController;
using PadForge.Engine.Menus;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services;
using PadForge.Services.TouchController;
using SkiaSharp;

static class TouchCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    internal static int Run(string[] args)
    {
        if (args.Length > 2 && args[1] == "panels") return Read(int.Parse(args[2]));
        if (args.Length > 3 && args[1] == "show") return ScreenCheck.ShowTouch(args);
        if (args.Length > 1) return Write(args[1]);
        SetUpCheck.Layouts();
        TheDrawing();
        TheSlots();
        TheReader();
        ThePlane();
        TheDesk();
        ThePcsFingers();
        TheWindows();
        TheSurface();
        TheArrange();
        ThePages();
        ThePressSound();
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>The panels that are there, for some seconds.</summary>
    static int Read(int seconds)
    {
        var moves = new Dictionary<uint, int>();
        void Took(TouchNews n)
        {
            if (n.Step == TouchStep.Move) { moves[n.Finger]++; return; }
            string at = FormattableString.Invariant($"finger {n.Finger} on panel {n.Panel} at {n.X:0.000} {n.Y:0.000}{(n.Palm ? ", a palm" : "")}");
            if (n.Step == TouchStep.Down) { moves[n.Finger] = 0; Console.WriteLine("down   " + at); }
            else Console.WriteLine($"{(n.Step == TouchStep.Up ? "up    " : "lost  ")} {at}, {moves.GetValueOrDefault(n.Finger)} moves");
        }
        using var panels = new TouchPanels(Took, _ => long.MaxValue, () => { }, line => Console.WriteLine(line));
        var process = System.Diagnostics.Process.GetCurrentProcess();
        panels.Start();
        Thread.Sleep(500);
        var before = process.TotalProcessorTime;
        Thread.Sleep(seconds * 1000);
        process.Refresh();
        Console.WriteLine(FormattableString.Invariant($"{panels.Count} panels at the end, {(process.TotalProcessorTime - before).TotalMilliseconds / seconds / 10:0.0} percent of a core"));
        return 0;
    }

    // ----- the drawing -----------------------------------------------------

    /// <summary>A pad on a display as the service places it.</summary>
    internal static PadScene Scene(TouchControllerPad pad, int width, int height, bool labels = true)
    {
        var scene = new PadScene(pad, PadPlacement.Place(PadPlacement.Read(pad), width, height, 1), width, height);
        if (labels)
        {
            var words = PadLabels.For(pad, TouchControllerLabels.AsWritten, null);
            for (int i = 0; i < scene.Count; i++) scene.Labels[i] = words[i];
        }
        scene.FitLabels();
        return scene;
    }

    internal static TouchControllerPad Starter(TouchControllerStarter which) => TouchControllerStarters.Make(which, null, TouchControllerData.StickModeOf(default), 8);

    static byte[] Draw(PadScene scene, bool fill = false)
    {
        var place = new PadPixelRect(0, 0, (int)scene.ScreenWidth, (int)scene.ScreenHeight);
        var bgra = new byte[place.W * place.H * 4];
        PadRenderer.Render(scene, null, place, new PadRenderOptions { Opacity = 1, HitFill = fill }, bgra);
        return bgra;
    }

    static void TheDrawing()
    {
        foreach (var which in Enum.GetValues<TouchControllerStarter>())
        {
            var pad = Starter(which);
            byte[] with = Draw(Scene(pad, 1280, 720)), without = Draw(Scene(pad, 1280, 720, labels: false));
            var scene = Scene(pad, 1280, 720);
            int words = 0, drawn = 0;
            for (int i = 0; i < scene.Count; i++)
            {
                if (string.IsNullOrEmpty(scene.Labels[i])) continue;
                words++;
                if (Differ(with, without, scene.Rect(i), 1280)) drawn++;
            }
            Is($"{which}: every label is drawn", $"{drawn} of {words}", $"{words} of {words}");
            for (int i = 0; i < scene.Count; i++)
            {
                if (scene.Control(i).Kind != TouchControllerControlKinds.Dpad) continue;
                // The cross: solid in the middle of each arm, clear in the
                // corners between them.
                var r = scene.Rect(i);
                string At(double x, double y) => with[((int)(r.Y + r.H * y) * 1280 + (int)(r.X + r.W * x)) * 4 + 3] > 200 ? "solid" : "clear";
                Is($"{which}: the D-pad is a cross", $"{At(0.5, 0.3)} {At(0.7, 0.5)} {At(0.5, 0.7)} {At(0.3, 0.5)} {At(0.1, 0.1)} {At(0.9, 0.9)}", "solid solid solid solid clear clear");
            }
        }
    }

    static bool Differ(byte[] a, byte[] b, PadRect r, int width)
    {
        for (int y = (int)r.Y; y < (int)r.Bottom; y++)
            if (!a.AsSpan((y * width + (int)r.X) * 4, (int)r.W * 4).SequenceEqual(b.AsSpan((y * width + (int)r.X) * 4, (int)r.W * 4))) return true;
        return false;
    }

    // ----- a panel's events ------------------------------------------------

    /// <summary>What TouchSlots said, one word for each finger: + it lands, > it
    /// moves, - it lifts, x it is lost, then its place in hundredths and ~ for a
    /// palm. The fingers are told apart by letters.</summary>
    sealed class Panel
    {
        readonly List<string> _said = [];
        readonly List<uint> _fingers = [];
        internal readonly Dictionary<int, int[]> Now = [];
        internal readonly TouchSlots Slots;
        /// <summary>How many words were said when a frame ended, for each since
        /// the last question.</summary>
        internal string Ends { get { string all = string.Join(" ", _ends); _ends.Clear(); return all; } }
        readonly List<int> _ends = [];

        internal Panel(int slots) => Slots = new TouchSlots(1, slots, (0, 1000), (100, 300), code => Now.GetValueOrDefault(code), n =>
        {
            if (n.Step == TouchStep.Down) _fingers.Add(n.Finger);
            _said.Add($"{"+>-x"[(int)n.Step]}{(char)('a' + _fingers.LastIndexOf(n.Finger))}{n.X * 100:0},{n.Y * 100:0}{(n.Palm ? "~" : "")}");
        }, () => _ends.Add(_said.Count));

        /// <summary>Feeds a frame. "3=5" is slot 3 with the id 5, "x100" and
        /// "y200" its place, "palm" and "finger" the tool, and "lost" is
        /// SYN_DROPPED.</summary>
        internal string Frame(string events)
        {
            var bytes = new List<byte>();
            void Add(int type, int code, int value)
            {
                bytes.AddRange(new byte[2 * IntPtr.Size]);
                bytes.AddRange(BitConverter.GetBytes((ushort)type));
                bytes.AddRange(BitConverter.GetBytes((ushort)code));
                bytes.AddRange(BitConverter.GetBytes(value));
            }
            foreach (string e in events.Split(' ', StringSplitOptions.RemoveEmptyEntries))
                if (e == "lost") Add(TouchSlots.EV_SYN, TouchSlots.SYN_DROPPED, 0);
                else if (e is "palm" or "finger") Add(TouchSlots.EV_ABS, TouchSlots.ABS_MT_TOOL_TYPE, e == "palm" ? TouchSlots.MT_TOOL_PALM : 0);
                else if (e[0] is 'x' or 'y') Add(TouchSlots.EV_ABS, e[0] == 'x' ? TouchSlots.ABS_MT_POSITION_X : TouchSlots.ABS_MT_POSITION_Y, int.Parse(e[1..]));
                else
                {
                    var parts = e.Split('=');
                    Add(TouchSlots.EV_ABS, TouchSlots.ABS_MT_SLOT, int.Parse(parts[0]));
                    if (parts[1].Length > 0) Add(TouchSlots.EV_ABS, TouchSlots.ABS_MT_TRACKING_ID, int.Parse(parts[1]));
                }
            Add(TouchSlots.EV_SYN, TouchSlots.SYN_REPORT, 0);
            Slots.Feed(bytes.ToArray());
            return Said();
        }

        internal string Said()
        {
            string said = string.Join(" ", _said);
            _said.Clear();
            return said;
        }
    }

    static void TheSlots()
    {
        var p = new Panel(5);
        Is("a finger lands", p.Frame("0=40 x250 y200"), "+a25,50");
        Is("it stays, and the frame says so", p.Frame(""), "");
        _ = p.Ends;
        Is("a second lands while the first moves", p.Frame("0= x300 1=41 x1000 y100"), ">a30,50 +b100,0");
        Is("the frame ends once both were told", p.Ends, "2");
        Is("one frame lifts the first and has a third in its slot", p.Frame("0=42 x500"), "-a30,50 +c50,50");
        Is("a place beyond the panel is its edge", p.Frame("1= x2000 y0"), ">b100,0");
        Is("the side of a hand", p.Frame("0= palm"), ">c50,50~");
        Is("a slot the panel does not have", p.Frame("9=7 x1 y1"), "");
        Is("both lift", p.Frame("0=-1 1=-1"), "-c50,50~ -b100,0");
        Is("a new finger in the slot of a palm", p.Frame("0=43 finger x0 y300"), "+d0,100");

        // Events were lost: d is gone, and e is in a slot nothing told of.
        p.Now[TouchSlots.ABS_MT_TRACKING_ID] = [-1, 44, -1, -1, -1];
        p.Now[TouchSlots.ABS_MT_POSITION_X] = [0, 700, 0, 0, 0];
        p.Now[TouchSlots.ABS_MT_POSITION_Y] = [0, 200, 0, 0, 0];
        p.Now[TouchSlots.ABS_MT_SLOT] = [1];
        Is("after lost events the panel is asked", p.Frame("0= x900 lost 2=50 x1 y101"), "-d0,100 +e70,50");
        Is("and its slot in use counts on", p.Frame("x800"), ">e80,50");
        _ = p.Ends;
        p.Slots.Lose();
        Is("and so it ends for a panel that goes", p.Ends, "1");
        Is("an unplugged panel loses its fingers", p.Said(), "xe80,50");
        p.Slots.Lose();
        Is("once", p.Said(), "");

        var there = new Panel(2);
        there.Now[TouchSlots.ABS_MT_TRACKING_ID] = [3, -1];
        there.Now[TouchSlots.ABS_MT_POSITION_X] = [100, 0];
        there.Now[TouchSlots.ABS_MT_POSITION_Y] = [200, 0];
        there.Slots.Again();
        Is("a finger that was down before the box looked", there.Said(), "+a10,50");
    }

    // ----- the reader's thread ---------------------------------------------

    /// <summary>The reader goes round once for each report of a panel, as long as
    /// the display is there. A round that keeps some of its thread's stack would
    /// end the program after half an hour of play.</summary>
    static void TheReader()
    {
        if (!OperatingSystem.IsLinux()) return;
        const int rounds = 400;
        nint first = 0, last = 0;
        int round = 0;
        using var went = new SemaphoreSlim(0);
        long Due(long now)
        {
            byte here = 0;
            last = Unsafe.ByteOffset(ref Unsafe.NullRef<byte>(), ref here);
            if (round++ == 0) first = last;
            went.Release();
            return long.MaxValue;
        }
        using (var panels = new TouchPanels(_ => { }, Due, () => { }, _ => { }))
        {
            panels.Start();
            while (went.Wait(5000) && round <= rounds) panels.Wake();
        }
        Is("each round of the reader leaves its stack as it was", $"{round > rounds} {(first - last) / rounds} bytes", "True 0 bytes");
    }

    // ----- the places ------------------------------------------------------

    static void ThePlane()
    {
        static string Of(TouchPlane plane, double x, double y)
        {
            var (left, top) = plane.At(x, y);
            return FormattableString.Invariant($"{left:0},{top:0}");
        }
        var whole = new TouchPlane(1920, 1080, 0, 0, 0, 0, 1920, 1080);
        Is("a panel over a drawing of its size", Of(whole, 0.25, 0.5), "480,540");
        var large = new TouchPlane(3840, 2160, 0, 0, 0, 0, 1920, 1080);
        Is("a display of four times the pixels", Of(large, 0.25, 0.5), "480,540");
        // vc4_plane_margins_adj puts the drawing's left edge at 96 and its right
        // one at 1920 - 96.
        var kept = new TouchPlane(1920, 1080, 96, 54, 96, 54, 1920, 1080);
        Is("with edges kept clear the middle stays", Of(kept, 0.5, 0.5), "960,540");
        Is("their inner side is the drawing's edge", Of(kept, 0.05, 0.95), "0,1080");
        Is("a finger on them is beside it", Of(kept, 0, 0), "-107,-60");
        Is("no display", Of(default, 0.5, 0.5), "0,0");
    }

    // ----- who gets a finger ------------------------------------------------

    /// <summary>Takes fingers in one part of the drawing, and says what they
    /// did.</summary>
    sealed class Target(string name, ScreenRect place, List<string> said) : ITouchTarget
    {
        public bool Takes(double x, double y) => x >= place.X && y >= place.Y && x < place.X + place.Width && y < place.Y + place.Height;
        public void Down(TouchPoint p) => said.Add($"{name}+{p.Finger}");
        public void Move(TouchPoint p) => said.Add($"{name}>{p.Finger}@{p.X:0},{p.Y:0}");
        public void Up(TouchPoint p) => said.Add($"{name}-{p.Finger}");
        public void Lose(uint finger) => said.Add($"{name}x{finger}");
    }

    static void TheDesk()
    {
        var said = new List<string>();
        long now = 5000;
        var desk = new TouchDesk(() => now, new Target("A", new ScreenRect(0, 0, 200, 200), said), new Target("B", new ScreenRect(100, 100, 200, 200), said));
        var plane = new TouchPlane(1000, 1000, 0, 0, 0, 0, 1000, 1000);
        void Do(TouchStep step, uint finger, double x, double y, bool palm = false) => desk.Take(new TouchNews(step, finger, x / 1000, y / 1000, palm, 1));
        string Said()
        {
            while (desk.TryTake(out var press)) said.Add($"page{"+>-x"[(int)press.Step]}{press.Finger}@{press.X:0},{press.Y:0}");
            if (desk.TakeCall()) said.Add("menu");
            string all = string.Join(" ", said);
            said.Clear();
            return all;
        }

        desk.Stands(new TouchStand(plane, Over: true));
        Do(TouchStep.Down, 1, 150, 150);
        Do(TouchStep.Down, 2, 250, 250);
        Is("the upper one takes a finger, the lower one another", Said(), "A+1 B+2");
        Do(TouchStep.Move, 1, 900, 900);
        Do(TouchStep.Up, 1, 900, 900);
        Is("a finger stays with what it landed on", Said(), "A>1@900,900 A-1");
        Do(TouchStep.Down, 3, 600, 600);
        Do(TouchStep.Move, 3, 150, 150);
        Do(TouchStep.Up, 3, 150, 150);
        Is("one that came from beside does nothing", Said(), "");
        desk.Stands(new TouchStand(plane, Over: false));
        Is("a page comes up, and the finger on B is let go", Said(), "Bx2");
        Do(TouchStep.Move, 2, 260, 260);
        Do(TouchStep.Up, 2, 260, 260);
        Is("it is dead until it lifts", Said(), "");
        Do(TouchStep.Down, 4, 150, 150);
        desk.Stands(new TouchStand(plane, Over: true));
        Do(TouchStep.Up, 4, 150, 150);
        Is("the page's own finger stays the page's", Said(), "page+4@150,150 page-4@150,150");
        Do(TouchStep.Down, 5, 150, 150);
        Do(TouchStep.Lost, 5, 150, 150);
        Is("a finger is lost", Said(), "A+5 Ax5");

        // Three fingers for a second.
        Do(TouchStep.Down, 6, 500, 500);
        now += 400;
        Do(TouchStep.Down, 7, 600, 500);
        Is("two fingers wait for nothing", desk.Due(now), long.MaxValue);
        now += 100;
        Do(TouchStep.Down, 8, 700, 500);
        Is("the third starts the second", desk.Due(now), now + 1000);
        Do(TouchStep.Move, 7, 630, 520);
        now += 999;
        Is("it runs", desk.Due(now), now + 1);
        now++;
        Is("it is over", desk.Due(now), long.MaxValue);
        Is("and the menu is called once", Said() + "," + Said(), "menu,");
        foreach (uint finger in (uint[])[6, 7, 8]) Do(TouchStep.Up, finger, 500, 500);
        for (uint finger = 9; finger < 12; finger++) Do(TouchStep.Down, finger, 500 + 50 * finger, 500);
        Do(TouchStep.Move, 10, 500, 700);
        Is("a finger that moves away does not rest", desk.Due(now), long.MaxValue);
        Do(TouchStep.Down, 12, 150, 150);
        Do(TouchStep.Down, 13, 800, 800, palm: true);
        Is("nor does one on an overlay, or a palm", desk.Due(now), long.MaxValue);

        // The display goes, and its panel stays.
        Said();
        Do(TouchStep.Down, 14, 250, 250);
        desk.Stands(default);
        Is("without a display the finger on B is let go", Said().Contains("Bx14"));
        desk.Stands(new TouchStand(plane, Over: false));
        Do(TouchStep.Down, 15, 500, 500);
        desk.Stands(default);
        Is("and one on a page is lost", Said(), "page+15@500,500 pagex15@500,500");
        Do(TouchStep.Up, 15, 500, 500);
        Do(TouchStep.Down, 16, 500, 500);
        Do(TouchStep.Up, 16, 500, 500);
        Is("a finger on the dark panel is for nothing", Said(), "");
    }

    /// <summary>The way to a PC. Each call is in brackets: + a finger lands, > it
    /// moves, - it lifts, x it is canceled, then its place in thousandths of the
    /// picture.</summary>
    sealed class Way(List<string> said, string name = "") : IPlayHand
    {
        internal bool Gone;
        public bool Touch(ReadOnlySpan<PlayTouch> touches)
        {
            var all = new List<string>();
            foreach (var t in touches) all.Add($"{"+>-x"[(int)t.Phase]}{t.Finger}@{t.X / 65.535:0},{t.Y / 65.535:0}");
            said.Add(name + "[" + string.Join(" ", all) + "]");
            return !Gone;
        }
        public bool Event(in PlayInputEvent input, int x, int y) => throw new NotSupportedException();
        public void Motion(int x, int y) => throw new NotSupportedException();
        public void Point(int x, int y) => throw new NotSupportedException();
        public int Unheard => 0;
    }

    static void ThePcsFingers()
    {
        var said = new List<string>();
        long now = 5000;
        var desk = new TouchDesk(() => now, new Target("A", new ScreenRect(100, 200, 100, 100), said));
        var plane = new TouchPlane(1000, 1000, 0, 0, 0, 0, 1000, 1000);
        // A bar of 200 above it and one below, and one of 100 at each side.
        var picture = new ScreenRect(100, 200, 800, 600);
        Way pc = new(said), other = new(said, "other");
        void Do(TouchStep step, uint finger, double x, double y, bool palm = false) => desk.Take(new TouchNews(step, finger, x / 1000, y / 1000, palm, 1));
        void Over(IPlayHand way, ScreenZoom zoom = default) => desk.Stands(new TouchStand(plane, Over: true, picture, zoom, way));
        string Said(bool frame = true)
        {
            if (frame) desk.Frame();
            while (desk.TryTake(out var press)) said.Add($"page{"+>-x"[(int)press.Step]}{press.Finger}");
            if (desk.TakeCall()) said.Add("menu");
            string all = string.Join(" ", said);
            said.Clear();
            return all;
        }

        Over(null);
        Do(TouchStep.Down, 1, 500, 500);
        Do(TouchStep.Up, 1, 500, 500);
        Is("the PC takes no fingers", Said(), "");
        Is("and somebody tapped its picture in vain", desk.TakeVain() && !desk.TakeVain());
        Do(TouchStep.Down, 1, 500, 100);
        Do(TouchStep.Up, 1, 500, 100);
        Is("on a bar that is no tap of the picture", !desk.TakeVain());
        Do(TouchStep.Down, 1, 500, 500);
        now += 400;
        Do(TouchStep.Up, 1, 500, 500);
        Is("nor is a finger that stays", !desk.TakeVain());
        Do(TouchStep.Down, 1, 500, 500);
        Do(TouchStep.Move, 1, 600, 500);
        Do(TouchStep.Up, 1, 600, 500);
        Is("or one that goes somewhere", !desk.TakeVain());
        Do(TouchStep.Down, 2, 150, 250);
        Do(TouchStep.Down, 1, 500, 500);
        Do(TouchStep.Up, 1, 500, 500);
        Is("or one beside a finger on an overlay", !desk.TakeVain());
        Do(TouchStep.Up, 2, 150, 250);
        Said();
        Do(TouchStep.Down, 1, 500, 500);
        Over(pc);
        Do(TouchStep.Move, 1, 510, 500);
        Do(TouchStep.Up, 1, 510, 500);
        Is("one that is down when it begins to counts for nothing", Said(), "");
        Do(TouchStep.Down, 2, 500, 500);
        Do(TouchStep.Down, 3, 300, 350);
        Is("nothing is sent before a moment is over", Said(frame: false), "");
        Is("two fingers of one moment go in one piece, each at its place in the picture", Said(), "[+0@500,500 +1@250,250]");
        Is("a moment without news", Said(), "");
        Do(TouchStep.Move, 2, 900, 800);
        Do(TouchStep.Move, 3, 100, 200);
        Is("they move, to two corners", Said(), "[>0@1000,1000 >1@0,0]");
        Do(TouchStep.Move, 3, 40, 100);
        Is("on the bars a finger of the picture is at its edge", Said(), "[>1@0,0]");
        Do(TouchStep.Up, 3, 40, 900);
        Is("and lifts there", Said(), "[-1@0,1000]");
        Do(TouchStep.Up, 2, 500, 500);
        Do(TouchStep.Down, 4, 700, 500);
        Is("one lifts and one lands in the same moment", Said(), "[-0@500,500 +0@750,500]");
        Do(TouchStep.Up, 4, 700, 500);
        Said();

        Do(TouchStep.Down, 5, 500, 199);
        Do(TouchStep.Down, 6, 99, 500);
        Is("the bars are nobody's", Said(), "");
        Do(TouchStep.Move, 5, 500, 230);
        Do(TouchStep.Move, 5, 500, 500);
        Do(TouchStep.Up, 5, 500, 500);
        Do(TouchStep.Up, 6, 99, 500);
        Is("nor is a finger that came from there", Said(), "");

        Do(TouchStep.Down, 7, 150, 250);
        Do(TouchStep.Down, 8, 500, 500);
        Is("one on an overlay and one on the picture", Said(), "A+7 [+0@500,500]");
        Do(TouchStep.Move, 7, 500, 500);
        Do(TouchStep.Move, 8, 150, 250);
        Is("each stays with what it landed on", Said(), "A>7@500,500 [>0@63,83]");
        Do(TouchStep.Up, 7, 500, 500);
        Do(TouchStep.Lost, 8, 150, 250);
        Is("the panel lost the second", Said(), "A-7 [x0@63,83]");

        Do(TouchStep.Down, 9, 500, 500, palm: true);
        Do(TouchStep.Move, 9, 510, 500, palm: true);
        Do(TouchStep.Up, 9, 510, 500, palm: true);
        Is("a palm touches nothing", Said(), "");
        Do(TouchStep.Down, 10, 500, 500);
        Said();
        Do(TouchStep.Move, 10, 700, 500, palm: true);
        Is("a finger that turns out to be one", Said(), "[x0@500,500]");
        Do(TouchStep.Move, 10, 720, 500);
        Do(TouchStep.Up, 10, 720, 500);
        Is("is dead until it lifts", Said(), "");

        for (uint finger = 20; finger < 31; finger++) Do(TouchStep.Down, finger, 200 + 50 * (finger - 20), 700);
        Is("ten fingers", Said().Split(' ').Length, 10);
        Do(TouchStep.Move, 30, 700, 600);
        Is("an eleventh is one too many", Said(), "");
        for (uint finger = 20; finger < 31; finger++) Do(TouchStep.Move, finger, 200 + 50 * (finger - 20), 500);
        Do(TouchStep.Up, 23, 350, 500);
        Do(TouchStep.Down, 31, 500, 500);
        Is("until another lifts", Said().EndsWith(" -3@313,500 +3@500,500]"));
        for (uint finger = 20; finger < 32; finger++) Do(TouchStep.Up, finger, 500, 500);
        Said();

        // Three fingers for a second.
        Do(TouchStep.Down, 40, 300, 500);
        Do(TouchStep.Down, 41, 400, 500);
        Do(TouchStep.Down, 42, 500, 500);
        Do(TouchStep.Down, 43, 600, 500);
        Said();
        Do(TouchStep.Move, 43, 600, 700);
        Is("the PC has them, and one moves away", Said(), "[>3@625,833]");
        now += 999;
        Is("three rest for almost a second", desk.Due(now), now + 1);
        Is("and the PC still has them", Said(), "");
        now++;
        desk.Due(now);
        // In whatever order.
        Is("then the menu is called, and all are canceled there", string.Join(" ", Said(frame: false).Split(' ', '[', ']').Where(w => w.Length > 0).Order(StringComparer.Ordinal)),
            "menu x0@250,500 x1@375,500 x2@500,500 x3@625,833");
        for (uint finger = 40; finger < 44; finger++) Do(TouchStep.Up, finger, 500, 500);
        Is("they lift unheard", Said(), "");

        Do(TouchStep.Down, 50, 300, 500);
        Said();
        Do(TouchStep.Move, 50, 500, 500);
        desk.Stands(new TouchStand(plane, Over: false));
        Is("a page comes up: what was done until then, and the cancel", Said(frame: false), "[>0@500,500 x0@500,500]");
        Do(TouchStep.Move, 50, 600, 500);
        Over(pc);
        Do(TouchStep.Move, 50, 700, 500);
        Do(TouchStep.Up, 50, 700, 500);
        Is("and nothing more of that finger, although the page goes again", Said(), "");
        Do(TouchStep.Down, 51, 300, 500);
        Is("the next one is the PC's", Said(), "[+0@250,500]");
        Over(null);
        Is("the PC takes them no longer", Said(frame: false), "[x0@250,500]");
        Do(TouchStep.Up, 51, 300, 500);
        Over(pc);
        Do(TouchStep.Down, 52, 300, 500);
        Said();
        Over(other);
        Is("another stream begins: the one before is told", Said(frame: false), "[x0@250,500]");
        Do(TouchStep.Move, 52, 400, 500);
        Is("and the new one hears nothing of that finger", Said(), "");
        Do(TouchStep.Down, 53, 300, 500);
        Is("but of the next", Said(), "other[+0@250,500]");
        other.Gone = true;
        Do(TouchStep.Move, 53, 400, 500);
        Is("a PC that has not answered for too long", Said(), "other[>0@375,500]");
        Do(TouchStep.Move, 53, 500, 500);
        Is("is told nothing more", Said(), "");
        other.Gone = false;
        Do(TouchStep.Down, 54, 300, 500);
        Is("until a finger lands", Said(), "other[+0@250,500]");
        desk.Stands(default);
        Is("the display goes", Said(frame: false), "other[x0@250,500]");
        Do(TouchStep.Up, 53, 500, 500);
        Do(TouchStep.Up, 54, 500, 500);

        // Enlarged.
        string At(double x, double y)
        {
            Do(TouchStep.Down, 60, x, y);
            string at = Said();
            Do(TouchStep.Up, 60, x, y);
            Said();
            return at;
        }
        Over(pc, new ScreenZoom(new ScreenRect(-300, -100, 1600, 1200), default, default, false, 0));
        Is("all of it twice as large: the middle stays", At(500, 500), "[+0@500,500]");
        Is("and a finger on what was a bar is on the picture", At(0, 0), "[+0@188,83]");
        var lens = new ScreenRect(400, 400, 200, 200);
        Over(pc, new ScreenZoom(default, new ScreenPart(450, 450, 100, 100), lens, true, 4));
        Is("in the middle of a lens", At(500, 500), "[+0@500,500]");
        Is("at its side, what the lens shows there", At(590, 500), "[+0@556,500]");
        Is("beside it, what lies there", At(610, 500), "[+0@638,500]");
        Is("a round one has no corners", At(410, 410), "[+0@388,350]");
        Over(pc, new ScreenZoom(default, new ScreenPart(450, 450, 100, 100), lens, false, 4));
        Is("a square one has", At(410, 410), "[+0@444,425]");
    }

    static void Is(string what, long got, long wanted) => Is(what, got.ToString(), wanted.ToString());

    // ----- the Touch Controller's windows ----------------------------------

    internal sealed class Commands : ITouchControllerCommands
    {
        internal readonly System.Collections.Concurrent.ConcurrentQueue<string> Calls = new();
        public void HideToGrip() => Calls.Enqueue("hide");
        public void ShowFromGrip() => Calls.Enqueue("show");
        public void Arrange() => Calls.Enqueue("arrange");
        public void SwitchPad(int step) => Calls.Enqueue("switch " + step);
        public void HoldHidden(int version, bool held) => Calls.Enqueue("hold " + held);
        public void ReportExclusiveFullScreen(int version, bool covered) => Calls.Enqueue("covered " + covered);
        public void ReportDisplayChanged() => Calls.Enqueue("display");
    }

    internal static readonly TouchControllerLook s_look = new(1, 0, false, 1, TouchControllerLabels.AsWritten, TouchControllerNewStick.Floating, 8, true, false, false, "", false);

    static void TheWindows()
    {
        int woken = 0;
        using var layer = new TouchLayer(() => Interlocked.Increment(ref woken));
        TouchWindows.Hertz = 60;
        var pad = Starter(TouchControllerStarter.FullGamepad);
        var device = new PadForge.Engine.TouchControllerDevice();
        device.SetSurface(TouchControllerPadSurface.Of(pad));
        var scene = Scene(pad, 1920, 1080);
        var asked = new Commands();
        var windows = new TouchControllerOverlay(() => null) { NoFrameTimerForTest = true };
        windows.Attach(asked);
        var over = new ScreenStage(1920, 1080, 2, new ScreenRect(0, 0, 1920, 1080), null);
        Is("no pad, nothing to see", layer.Look(over, 0) || !layer.Place.Empty ? "something" : "nothing", "nothing");

        windows.Show(new TouchControllerShow(pad, scene, s_look, new TouchControllerDisplay("", 0, 0, 1920, 1080), device, () => false, false, 1));
        windows.FlushForTest();
        Is("the pad wakes the display", woken > 0);
        Is("not over a page", layer.Look(over with { Page = new ScreenPage("start", ScreenGround.Full, "PadForge") }, 0) || !layer.Place.Empty ? "seen" : "not seen", "not seen");
        Is("over a picture, all of it is new", layer.Look(over, 0) && layer.Changed == layer.Place && !layer.Place.Empty);
        Is("and then nothing is", !layer.Look(over, 0));

        // What the display draws is what PadForge draws for the whole pad.
        var info = new SKImageInfo(1920, 1080, SKColorType.Bgra8888, SKAlphaType.Premul);
        using var bitmap = new SKBitmap(info);
        using var canvas = new SKCanvas(bitmap);
        canvas.Clear(SKColors.Transparent);
        layer.Draw(canvas);
        canvas.Flush();
        var drawn = bitmap.GetPixelSpan();
        var whole = Draw(scene, fill: true);
        int apart = 0;
        for (int i = 0; i < scene.Count; i++)
        {
            var r = scene.Rect(i);
            // A letter's edge may differ by a few shades, since each window has a
            // corner of its own to draw from.
            for (int y = (int)r.Y; y < (int)r.Bottom; y++)
                for (int x = (int)r.X * 4; x < (int)r.Right * 4; x++)
                    if (Math.Abs(drawn[y * 1920 * 4 + x] - whole[y * 1920 * 4 + x]) > 12) apart++;
        }
        Is("the display has PadForge's drawing", apart, 0);

        // Two thumbs: one on A, one on the left stick.
        var desk = new TouchDesk(() => 0, new TouchPads());
        desk.Stands(new TouchStand(new TouchPlane(1920, 1080, 0, 0, 0, 0, 1920, 1080), Over: true));
        int a = Find(scene, TouchControllerControlKinds.Button, 0), stick = Find(scene, TouchControllerControlKinds.Stick, 0);
        (double X, double Y) Middle(int control) => (scene.Rect(control).X + scene.Rect(control).W / 2, scene.Rect(control).Y + scene.Rect(control).H / 2);
        void Do(TouchStep step, uint finger, double x, double y)
        {
            desk.Take(new TouchNews(step, finger, x / 1920, y / 1080, false, 1));
            windows.FlushForTest();
        }
        string Plays()
        {
            var now = device.GetCurrentState();
            return $"A {(now.Buttons[0] ? "down" : "up")}, stick {Math.Sign(now.Axis[0] - 32767)}{Math.Sign(now.Axis[1] - 32767)}";
        }
        // What waits for the windows' thread can overtake a touch that came
        // before it, so a touch may take a moment more.
        void Shows(string what, string wanted)
        {
            Until(() => Plays() == wanted);
            Is(what, Plays(), wanted);
        }
        var (ax, ay) = Middle(a);
        var (sx, sy) = Middle(stick);
        Do(TouchStep.Down, 1, ax, ay);
        Shows("a finger presses A", "A down, stick 00");
        Is("the display draws A anew and no more", Until(() => layer.Look(over, 0)) && layer.Changed.Width < 400 && layer.Changed.Height < 400);
        Do(TouchStep.Down, 2, sx, sy);
        Do(TouchStep.Move, 2, sx + 80, sy - 80);
        Shows("another moves the stick, and A stays", "A down, stick 1-1");
        Do(TouchStep.Up, 1, ax, ay);
        Shows("A lifts, and the stick stays", "A up, stick 1-1");
        desk.Stands(new TouchStand(new TouchPlane(1920, 1080, 0, 0, 0, 0, 1920, 1080), Over: false));
        windows.FlushForTest();
        Shows("the menu comes up, and the stick is let go", "A up, stick 00");
        desk.Stands(new TouchStand(new TouchPlane(1920, 1080, 0, 0, 0, 0, 1920, 1080), Over: true));
        Do(TouchStep.Up, 2, sx, sy);

        // Between the controls nothing is touched.
        Is("a place between the controls is free", new TouchPads().Takes(960, 1000) ? "taken" : "free", "free");

        // The grip: held, the pad hides, and a tap opens its menu.
        var grip = windows.WindowsForTest().Single(w => w.Kind == "Grip").Place;
        Do(TouchStep.Down, 3, grip.X + grip.W / 2, grip.Y + grip.H / 2);
        Is("the held grip hides the pad", Until(() => asked.Calls.Contains("hold True")));
        Do(TouchStep.Up, 3, grip.X + grip.W / 2, grip.Y + grip.H / 2);
        Is("until it is let go", Until(() => asked.Calls.Contains("hold False")));
        Do(TouchStep.Down, 4, grip.X + grip.W / 2, grip.Y + grip.H / 2);
        Do(TouchStep.Up, 4, grip.X + grip.W / 2, grip.Y + grip.H / 2);
        Is("a tap opens its menu", Until(() => windows.WindowsForTest().Any(w => w.Kind == "Menu")));
        var menu = windows.WindowsForTest().SingleOrDefault(w => w.Kind == "Menu").Place;
        // Hide and Switch Pad. Arrange is on the page in the browser alone.
        Do(TouchStep.Down, 5, menu.X + menu.W / 2, menu.Y + menu.H * 3 / 4);
        Do(TouchStep.Up, 5, menu.X + menu.W / 2, menu.Y + menu.H * 3 / 4);
        Is("whose lower row is Switch Pad", Until(() => asked.Calls.Contains("switch 1")) && !asked.Calls.Contains("arrange"));

        // Windows and pictures in memory. A slider on the page has the pad made
        // anew at each step.
        string Kept() => string.Join(" ", new[] { (typeof(TouchWindows), "s_windows"), (typeof(OverlayNative), "s_pictures"), (typeof(OverlayNative), "s_contexts") }
            .Select(f => ((System.Collections.ICollection)f.Item1.GetField(f.Item2, BindingFlags.NonPublic | BindingFlags.Static).GetValue(null)).Count));
        void Again(int version)
        {
            windows.Show(new TouchControllerShow(pad, Scene(pad, 1920, 1080), s_look with { Opacity = 0.4 + version * 0.01 }, new TouchControllerDisplay("", 0, 0, 1920, 1080), device, () => false, false, version));
            windows.FlushForTest();
        }
        Again(2);
        string kept = Kept();
        for (int version = 3; version <= 12; version++) Again(version);
        Is("shown ten times more, it keeps no more windows and pictures", Kept(), kept);

        windows.TakeDown();
        windows.FlushForTest();
        Is("taken down, nothing is left", layer.Look(over, 0) && layer.Place.Empty && !layer.Look(over, 0));
        windows.CloseForTest();
        Is("and closed, it keeps none", Kept(), "0 0 0");
    }

    // ----- the Touchpad Overlay ---------------------------------------------

    static void TheSurface(string folder = null)
    {
        // PadForge's interface thread is this one, and its work is done when the
        // check asks for it.
        var own = System.Windows.Threading.Dispatcher.CurrentDispatcher;
        void Pump() { for (int i = 0; i < 3; i++) own.RunPending(); }
        int woken = 0, saved = 0;
        using var layer = new SurfaceLayer(() => woken++);
        var over = new ScreenStage(1920, 1080, 2, new ScreenRect(0, 0, 1920, 1080), null);
        TouchWindows.Display = new ScreenRect(0, 0, 1920, 1080);
        var window = new PadForge.Views.TouchpadOverlay();
        window.PositionChanged += () => saved++;
        string Fingers()
        {
            Pump();
            var state = window.GetMultiFingerState(out bool click);
            return string.Join(" ", Enumerable.Range(0, 5).Where(i => state.FingerDown[i]).Select(i => FormattableString.Invariant($"{i}:{state.FingerX[i]:0.00},{state.FingerY[i]:0.00}"))) + (click ? " click" : "");
        }
        string Stands() { Pump(); return FormattableString.Invariant($"{window.Left:0},{window.Top:0} {window.Width:0}x{window.Height:0}"); }
        var target = new TouchSurface();
        TouchPoint At(uint finger, double x, double y, bool palm = false) => new(finger, x, y, palm, 1);

        window.Show();
        Pump();
        Is("without a panel it is not there", window.IsVisible || layer.Look(over, 0) || target.Takes(960, 540) ? "there" : "not there", "not there");
        PadForge.Views.TouchpadOverlay.Panel(true);
        Is("a panel comes: it stands in the middle", Stands(), "710,415 500x250");
        Is("and is seen over a picture", woken > 0 && layer.Look(over, 0) && layer.Place == new ScreenRect(710, 415, 500, 250));
        Is("its places are its own", target.Takes(711, 416) && !target.Takes(709, 416) && !target.Takes(711, 665));

        // Two taps are a click, for one reading.
        target.Down(At(3, 900, 500));
        target.Up(At(3, 900, 500));
        target.Down(At(4, 900, 500));
        target.Up(At(4, 900, 500));
        Is("two taps click once", Fingers() + "," + Fingers(), " click,");

        // The surface is 500 by 218 above the bar.
        target.Down(At(1, 710 + 250, 415 + 109));
        Is("a finger in the middle", Fingers(), "0:0.50,0.50");
        Is("its dot alone is drawn", layer.Look(over, 0) && layer.Changed.Width <= 24 && layer.Changed.Height <= 24);
        target.Down(At(2, 710 + 50, 415 + 21.8));
        target.Move(At(1, 710 + 500, 415 + 218));
        Is("a second one, and the first moves", Fingers(), "0:1.00,1.00 1:0.10,0.10");
        if (folder != null)
        {
            layer.Look(over, 0);
            using var seen = new SKBitmap(new SKImageInfo(1920, 1080, SKColorType.Bgra8888, SKAlphaType.Premul));
            using (var canvas = new SKCanvas(seen)) layer.Draw(canvas);
            using var part = new SKBitmap();
            seen.ExtractSubset(part, SKRectI.Create(700, 405, 520, 270));
            using var whole = part.Copy();
            Save(Path.Combine(folder, "surface.png"), whole.Bytes, 520, 270);
        }
        target.Up(At(1, 710 + 500, 415 + 218));
        Is("the first lifts", Fingers(), "1:0.10,0.10");
        target.Up(At(2, 710 + 50, 415 + 21.8));

        target.Down(At(5, 900, 650));
        Is("the bar holds the click", Fingers() + "," + Fingers(), " click, click");
        target.Move(At(5, 900, 600));
        Is("until the finger leaves it", Fingers(), "");
        target.Up(At(5, 900, 600));
        byte Bar() { Pump(); return PadForge.Views.TouchpadOverlay.Now.Bar.A; }
        byte rest = Bar();
        target.Down(At(5, 900, 650));
        Is("the bar looks pressed", Bar() != rest);
        target.Lose(5);
        Is("a finger that is gone lets go of it", Fingers() == "" && Bar() == rest);

        // Three fingers move it, and the corner resizes it.
        foreach (uint finger in (uint[])[6, 7, 8]) target.Down(At(finger, 700 + 20 * finger, 500));
        target.Move(At(8, 860 - 300, 500 + 40));
        Is("three fingers move it", Stands() + $", saved {saved}", "410,455 500x250, saved 0");
        foreach (uint finger in (uint[])[6, 7, 8]) target.Up(At(finger, 700, 500));
        Is("and it keeps its place", Stands() + $", saved {saved}, " + Fingers(), "410,455 500x250, saved 1, ");
        target.Down(At(9, 905, 700));
        target.Move(At(9, 1005, 750));
        target.Up(At(9, 1005, 750));
        Is("its corner resizes it", Stands() + $", saved {saved}", "410,455 600x300, saved 2");
        target.Down(At(10, 1005, 750));
        target.Move(At(10, 0, 0));
        target.Up(At(10, 0, 0));
        Is("to its least size", Stands(), "410,455 150x80");
        PadForge.Views.TouchpadOverlay.Center();
        Is("Reset Position", Stands() + $", saved {saved}", "885,500 150x80, saved 4");

        target.Down(At(11, 900, 510));
        target.Down(At(12, 900, 510, palm: true));
        Is("a palm is no finger", Fingers().Split(' ').Length, 1);
        target.Lose(11);
        Is("a finger that is gone", Fingers(), "");
        window.SetSurfaceOpacity(0);
        Pump();
        Is("a surface nobody sees takes fingers all the same", layer.Look(over, 0) && target.Takes(900, 510));
        TouchWindows.Display = new ScreenRect(0, 0, 640, 480);
        PadForge.Views.TouchpadOverlay.Again();
        Is("a smaller display has it in its middle", Stands(), "245,200 150x80");
        TouchWindows.Display = new ScreenRect(0, 0, 1920, 1080);
        window.Hide();
        Pump();
        Is("hidden, it is gone", layer.Look(over, 0) && layer.Place.Empty && !window.IsVisible && !target.Takes(300, 220));
        PadForge.Views.TouchpadOverlay.Panel(false);
    }

    // ----- Arrange, which the page draws -------------------------------------

    static void TheArrange()
    {
        TouchWindows.Display = new ScreenRect(0, 0, 1920, 1080);
        var page = new PadForge.ViewModels.DashboardViewModel();
        PadForge.Views.TouchControllerArrangeWindow.Dashboard = page;
        var host = new TouchControllerArrangeHost();
        var ended = new List<TouchControllerPad>();
        PadForge.Views.TouchControllerArrangeWindow Open(TouchControllerPad pad)
        {
            host.Arrange(new TouchControllerArrangeRequest(pad, TouchControllerService.DisplayOf(""), null), ended.Add);
            return page.TouchControllerArrange;
        }
        var window = Open(Starter(TouchControllerStarter.FullGamepad));
        Is("it opens at the display's size", FormattableString.Invariant($"{window?.ScreenWidth:0}x{window?.ScreenHeight:0}, {window?.Controls.Count} controls"),
            $"1920x1080, {Starter(TouchControllerStarter.FullGamepad).Controls.Count} controls");
        if (window == null) return;
        Is("each with its picture", window.Controls.All(c => c.Picture is { IsFrozen: true } && c.Width == c.Picture.PixelWidth && c.Height == c.Picture.PixelHeight));
        Is("Add's list", string.Join(" ", window.AddList.Select(e => e.Entries.Count == 0 ? e.Kind : e.Entries.Count.ToString())), "18 2 2 dpad touch");
        Is("nothing is picked", window.PickedKind == null && window.FirstChoice == null && !window.CanRemove && window.NoticeLine == null);

        // The control A, held in its middle.
        int a = Enumerable.Range(0, window.Session.Count).First(i => window.Session.Pad.Controls[i] is { Kind: TouchControllerControlKinds.Button, Code: 0 });
        var control = window.Controls[a];
        var told = new List<string>();
        control.PropertyChanged += (_, e) => told.Add(e.PropertyName);
        int others = 0;
        foreach (var c in window.Controls.Where(c => c != control)) c.PropertyChanged += (_, _) => others++;
        var box = window.Session.RectOf(a);
        var middle = new System.Windows.Point(box.X + box.W / 2, box.Y + box.H / 2);
        System.Windows.Point By(double x, double y) => new(middle.X + x, middle.Y + y);
        window.Press(1, middle, false, 0.5);
        Is("a click picks it", $"{window.PickedKind} first {window.FirstChoice} remove {window.CanRemove}", "button first True remove True");
        told.Clear();
        window.PointerMove(PadForge.Views.TouchControllerArrangeWindow.MousePointer, By(7, 0));
        Is("a mouse at half size has 8 pixels for a click", window.Session.RectOf(a) == box && told.Count == 0);
        window.PointerMove(PadForge.Views.TouchControllerArrangeWindow.MousePointer, By(-300, -200));
        window.PointerMove(PadForge.Views.TouchControllerArrangeWindow.MousePointer, By(-310, -190));
        Is("a drag sends its place alone", string.Join(" ", told.Distinct().Order()) + $", others {others}", "Left Top, others 0");
        window.PointerUp(PadForge.Views.TouchControllerArrangeWindow.MousePointer);
        var now = window.Session.RectOf(a);
        Is("on the grid, near the pointer", Math.Abs(now.X - box.X + 310) <= window.GridStep && Math.Abs(now.Y - box.Y + 190) <= window.GridStep);

        // A page that goes while two fingers are down on it.
        window.Press(7, new(now.X + now.W / 2, now.Y + now.H / 2), true, 1);
        window.Press(8, new(0, 0), true, 1);
        Is("the first finger has it", window.Session.Drag == ArrangeDrag.Move && window.Session.Picked == a);
        window.LetGo();
        Is("a drag whose page is gone ends", window.Session.Drag == ArrangeDrag.None && window.Session.RectOf(a) == now);
        window.SetGrid(false);
        Is("the grid goes", !window.GridOn && !window.Session.Grid);
        window.PressKey(System.Windows.Input.Key.Right, false);
        Is("an arrow moves it", window.Session.RectOf(a).X > now.X);
        told.Clear();
        window.Choose(false);
        Is("Pill", window.FirstChoice == false && window.Session.PickedControl.Choices.Shape == TouchControllerControl.ShapePill && told.Contains("Picture"));
        window.TypeLabel(new string('W', 99));
        Is("a label keeps to its length", window.PickedLabel.Length, TouchControllerArrangeSession.LabelMost);
        int count = window.Controls.Count;
        window.Add(TouchControllerControlKinds.Button, 11);
        Is("Add puts one in, picked", window.Controls.Count == count + 1 && window.Session.Picked == count);
        window.Add(TouchControllerControlKinds.Button, 16);
        window.Add("window", 0);
        Is("and nothing its list has not", window.Controls.Count, count + 1);
        window.Remove();
        Is("Remove takes it", window.Controls.Count, count);
        window.TypeName("Mine");

        // Another display while it is open.
        TouchWindows.Display = new ScreenRect(0, 0, 1280, 720);
        PadForge.Views.TouchControllerArrangeWindow.DisplayChanged();
        Is("it follows the display", window.ScreenWidth == 1280 && window.Controls[0].Left < 1280);
        TouchWindows.Display = new ScreenRect(0, 0, 1920, 1080);
        PadForge.Views.TouchControllerArrangeWindow.DisplayChanged();

        window.Done();
        var saved = ended.SingleOrDefault();
        Is("Done keeps the pad", saved?.Name == "Mine" && TouchControllerPads.Find(saved.Id) != null && page.TouchControllerArrange == null && !host.IsArranging);
        if (saved == null) return;

        // The kept pad opened again, and left.
        window = Open(saved);
        long from = Environment.TickCount64;
        window.Shown(from);
        window.Look(from + PadForge.Views.TouchControllerArrangeWindow.UnseenMs - 1);
        Is("a page that is loaded again finds it", ReferenceEquals(page.TouchControllerArrange, window));
        window.Look(from + PadForge.Views.TouchControllerArrangeWindow.UnseenMs);
        Is("one that nobody sees and nobody changed ends as a Cancel", ended.Count == 2 && ended[1] == null && page.TouchControllerArrange == null);
        void Leave(PadForge.Views.TouchControllerArrangeWindow left)
        {
            long at = Environment.TickCount64;
            left.Shown(at);
            left.Look(at + PadForge.Views.TouchControllerArrangeWindow.UnseenMs);
        }
        window = Open(saved);
        window.PressKey(System.Windows.Input.Key.PageDown, false);
        window.Remove();
        Leave(window);
        Is("one with a change keeps it", ended.Count == 3 && page.TouchControllerArrange == null
            && ended[2]?.Id == saved.Id && TouchControllerPads.Find(saved.Id).Controls.Count == saved.Controls.Count - 1);
        saved = ended[2];
        window = Open(saved);
        while (window.Session.Count > 0) { window.PressKey(System.Windows.Input.Key.PageDown, false); window.Remove(); }
        window.Done();
        Is("an empty pad is not kept", window.NoticeLine == PadForge.Resources.Strings.Strings.Instance.TouchController_Arrange_NeedsControl && host.IsArranging);
        window.Cancel();
        Is("Cancel closes it", ended.Count == 4 && ended[3] == null && page.TouchControllerArrange == null);
        window = Open(saved);
        while (window.Session.Count > 0) { window.PressKey(System.Windows.Input.Key.PageDown, false); window.Remove(); }
        Leave(window);
        Is("nor one that nobody sees", ended.Count == 5 && ended[4] == null && page.TouchControllerArrange == null
            && TouchControllerPads.Find(saved.Id).Controls.Count == saved.Controls.Count);
        TouchControllerPads.Delete(saved.Id);
        PadForge.Views.TouchControllerArrangeWindow.Dashboard = null;
    }

    internal static int Find(PadScene scene, string kind, int code) => Enumerable.Range(0, scene.Count).First(i => scene.Control(i).Kind == kind && scene.Control(i).Code == code);

    static bool Until(Func<bool> so, double seconds = 3)
    {
        for (long end = Environment.TickCount64 + (long)(seconds * 1000); ; Thread.Sleep(2))
            if (so()) return true;
            else if (Environment.TickCount64 > end) return false;
    }

    // ----- the pages --------------------------------------------------------

    sealed class Orders(List<string> said) : IScreenOrders
    {
        public void Watch(string fingerprint) => said.Add("watch " + fingerprint);
        public void Stop() => said.Add("stop");
        public void View(ScreenView view) => said.Add($"view {view.Quality} {(view.Sound ? "sound" : "silent")} {view.Pointer:0.0}");
        public void Take() => said.Add("take");
        public void Give() => said.Add("give");
    }

    /// <summary>A part with a page of twenty rows, and one that comes up by
    /// itself.</summary>
    sealed class Lists(List<string> said) : IScreenPart
    {
        internal bool Asks;
        internal readonly ScreenKeys Keys = new("", secret: false, 32, () => { });
        string _open;
        public IEnumerable<ScreenRow> Entries(ScreenFacts f) => [new("list", "A List"), new("keys", "A Name")];
        public bool Calls(ScreenFacts f, long now) => Asks;
        public void Open(string entry, ScreenFacts f, long now) => _open = entry == "" ? "asks" : entry;
        public ScreenPage Page(ScreenFacts f, long now) => _open switch
        {
            "list" => new("list", ScreenGround.Full, "A List") { Address = "http://box.local", Rows = Enumerable.Range(1, 20).Select(n => new ScreenRow("r" + n, "Row " + n)).ToArray() },
            "keys" => new("keys", ScreenGround.Full, "A Name") { Keys = Keys.Look() },
            "asks" => new("asks", ScreenGround.Full, "A Question") { Sudden = true, Rows = [new("yes", "Yes"), new("no", "No")], Hints = [new(PadForge.Common.Input.OnScreenKeyboard.OskInput.West, "Later")] },
            _ => null,
        };
        public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now) => said.Add($"{key} {picked?.Id}");
        public void Tap(object what, ScreenFacts f, long now)
        {
            if (what is ScreenKeySpot key) Keys.Tap(key);
            else said.Add("tap " + ((what as ScreenHint?)?.Text ?? "a piece"));
        }
        public void Close() => _open = null;
        public void Dispose() { }
    }

    /// <summary>A display with its pages, and a finger.</summary>
    sealed class Hand : IDisposable
    {
        internal readonly List<string> Said = [];
        internal readonly Lists More;
        internal readonly ScreenFlow Flow;
        internal ScreenFacts Facts = new()
        {
            Pcs = [new("one", "Desk", true, true), new("two", "Couch", true, true)], LinkRuns = true, EngineRuns = true, Decodes = true, Holds = true, Address = "http://box.local",
        };
        internal long Now = 10_000;
        internal ScreenPage Page;
        readonly ScreenTouch _touch;
        readonly ScreenStack _drawn;

        internal Hand(int width, int height)
        {
            More = new Lists(Said);
            Flow = new ScreenFlow(new Orders(Said), [More]);
            _touch = new ScreenTouch(Flow);
            _drawn = new ScreenStack(width, height, []);
            Show();
        }

        public void Dispose() => _drawn.Dispose();

        internal void Show()
        {
            Page = Flow.Page(Facts with { Touched = _touch.OnRow }, Now);
            _drawn.Paint(Page, default, Now);
        }

        internal string Told()
        {
            string all = string.Join(", ", Said);
            Said.Clear();
            return all;
        }

        /// <summary>The rows to be seen, and the one that is picked.</summary>
        internal string Rows()
        {
            var seen = _drawn.Parts.Select(p => (p.What as System.Runtime.CompilerServices.ITuple)?[0] as ScreenRow).Where(r => r != null).ToArray();
            return seen.Length == 0 ? "none" : $"{seen[0].Text} to {seen[^1].Text}, {Page.Picked} {(Page.Live ? "lit" : "picked")}";
        }

        internal (double X, double Y) On(string text, double across = 0.5)
        {
            var place = _drawn.Parts.First(p => p.What is System.Runtime.CompilerServices.ITuple all
                && (all[0] is ScreenRow row && row.Text == text || all[0] is ScreenHint hint && hint.Text == text || all[0] is bool up && text == (up ? "up" : "down"))).Place;
            return (place.X + place.Width * across, place.Y + place.Height / 2.0);
        }

        /// <summary>The middle of the key that reads so.</summary>
        internal (double X, double Y) Key(string text)
        {
            var place = _drawn.Parts.First(p => p.What is System.Runtime.CompilerServices.ITuple { Length: > 2 } all && all[0] is ScreenKeySpot && (string)all[2] == text).Place;
            return (place.X + place.Width / 2.0, place.Y + place.Height / 2.0);
        }

        internal void Do(TouchStep step, (double X, double Y) at, uint finger = 1)
        {
            _touch.Take(new TouchPress(step, finger, at.X, at.Y), Page, _drawn, Facts, Now);
            Show();
        }

        internal string Tap((double X, double Y) at)
        {
            Do(TouchStep.Down, at);
            Do(TouchStep.Up, at);
            return Told();
        }
    }

    /// <summary>What plays in place of the box's own output: the test asks it
    /// for a tenth of a second, and it says whether anything was heard.</summary>
    sealed class Ear : IWavePlayer
    {
        IWaveProvider _from;
        public event EventHandler<StoppedEventArgs> PlaybackStopped;
        public float Volume { get; set; } = 1;
        public PlaybackState PlaybackState { get; private set; }
        public WaveFormat OutputWaveFormat => _from?.WaveFormat;
        public void Init(IWaveProvider from) => _from = from;
        public void Play() => PlaybackState = PlaybackState.Playing;
        public void Pause() => PlaybackState = PlaybackState.Paused;
        public void Stop() { PlaybackState = PlaybackState.Stopped; PlaybackStopped?.Invoke(this, new StoppedEventArgs()); }
        public void Dispose() { }

        internal bool Hears()
        {
            if (_from == null) return false;
            var buffer = new byte[_from.WaveFormat.AverageBytesPerSecond / 10 / 8 * 8];
            int n = _from.Read(buffer, 0, buffer.Length);
            return System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(buffer.AsSpan(0, n)).ToArray().Any(v => Math.Abs(v) > 0.01f);
        }
    }

    /// <summary>Press Sound where the pad plays on a PC and no virtual
    /// controller of the box has it: the click is on the box's own output.
    /// </summary>
    static void ThePressSound()
    {
        if (OperatingSystem.IsLinux())
        {
            // The service's sound thread asks Windows for a finer clock.
            IntPtr windows = NativeLibrary.Load("libwinshim.so");
            AssemblyLoadContext.Default.ResolvingUnmanagedDll += (_, library) => library == "winmm.dll" ? windows : IntPtr.Zero;
        }
        Ear ear = null;
        var player = typeof(SoundMacroService).GetField("PlayerForTest", BindingFlags.NonPublic | BindingFlags.Static);
        var engine = (InputManager)RuntimeHelpers.GetUninitializedObject(typeof(InputManager));
        var runs = typeof(InputManager).GetField("_running", BindingFlags.NonPublic | BindingFlags.Instance);
        var slots = SettingsManager.SlotCreated;
        player.SetValue(null, (Func<IWavePlayer>)(() => ear = new Ear()));
        try
        {
            string Heard(bool sound, bool on = true, params int[] taken)
            {
                SoundMacroService.StopAll();
                ear = null;
                runs.SetValue(engine, on);
                SettingsManager.SlotCreated = Enumerable.Range(0, InputManager.MaxPads).Select(i => taken.Contains(i)).ToArray();
                TouchControllerPressFeedback.Play(sound, true, engine);
                return ear == null ? "no output" : ear.Hears() ? "a click" : "silence";
            }
            Is("a press with no virtual controller is heard", Heard(true), "a click");
            Is("and beside a virtual controller that has no such pad", Heard(true, true, 0, 15), "a click");
            Is("not with Press Sound off", Heard(false), "no output");
            Is("nor while the engine is stopped", Heard(true, false), "no output");
        }
        finally
        {
            SoundMacroService.StopAll();
            player.SetValue(null, null);
            SettingsManager.SlotCreated = slots;
        }
    }

    static void ThePages()
    {
        using (var hand = new Hand(1920, 1080))
        {
            hand.Now += 1000;
            hand.Facts = hand.Facts with { Holds = false, Others = true };
            hand.Show();
            hand.Do(TouchStep.Down, hand.On("Couch"));
            Is("a finger picks the row it lands on", hand.Rows() + hand.Told(), "Desk to A Name, two lit");
            hand.Do(TouchStep.Down, hand.On("Desk"), finger: 2);
            hand.Do(TouchStep.Up, hand.On("Desk"), finger: 2);
            Is("a second finger is nothing", hand.Rows() + hand.Told(), "Desk to A Name, two lit");
            hand.Do(TouchStep.Up, hand.On("Couch"));
            Is("it lifts, and that PC is asked", hand.Told(), "watch two");
            Is("the row stays picked", hand.Rows(), "Desk to A Name, two picked");
            hand.Do(TouchStep.Down, hand.On("Desk"));
            hand.Do(TouchStep.Move, hand.On("Couch"));
            hand.Do(TouchStep.Up, hand.On("Couch"));
            Is("a finger that lifts elsewhere presses nothing", hand.Told(), "");
            hand.Do(TouchStep.Down, hand.On("Desk"));
            hand.Do(TouchStep.Lost, hand.On("Desk"));
            Is("nor does one that is lost", hand.Told(), "");
            Is("the two buttons to hold", hand.Tap(hand.On("Hold both for a second to use the controllers here")), "take");
            hand.Facts = hand.Facts with { Holds = true };
            hand.Show();
            Is("the button for the picked row", hand.Tap(hand.On("Play")), "watch one");
            Is("and the one that gives the controllers back", hand.Tap(hand.On("Give the controllers back")), "give");
            Is("beside everything", hand.Tap((3, 3)), "");

            // The menu over a picture.
            hand.Facts = hand.Facts with { Play = new ScreenPlay("one", "Desk") { State = LinkWatchState.Watching, Shown = true } };
            hand.Show();
            Is("a picture has the display to itself", hand.Page == null);
            hand.Do(TouchStep.Down, (500, 500));
            hand.Do(TouchStep.Up, (500, 500));
            hand.Flow.Called(hand.Facts);
            hand.Show();
            Is("the menu's rows", hand.Rows(), "Keep Playing to Stop, go lit");
            Is("a choice goes on", hand.Tap(hand.On("Quality", 0.3)), "view best sound 1.0");
            var place = hand.On("Quality", 1);
            Is("its right arrow", hand.Tap((place.X - 36, place.Y)), "view best sound 1.0");
            double near = 0;
            for (double x = 0.95; x > 0.4 && near == 0; x -= 0.01)
                if (hand.Tap(hand.On("Quality", x)) == "view fastest sound 1.0") near = x;
            Is("its left arrow stands before the value", near is > 0.5 and < 0.85);
            Is("a switch", hand.Tap(hand.On("Sound")), "view balanced silent 1.0");
            Is("beside the menu", hand.Tap((500, 500)) + (hand.Page == null ? "it closes" : "it stays"), "it closes");
            hand.Flow.Called(hand.Facts);
            hand.Show();
            Is("its last row", hand.Tap(hand.On("Stop")), "stop");
            hand.Facts = hand.Facts with { Play = null };
            hand.Show();

            // A page that comes up by itself.
            hand.Do(TouchStep.Down, hand.On("Desk"));
            hand.More.Asks = true;
            hand.Show();
            hand.Do(TouchStep.Up, hand.On("Yes"));
            Is("a finger that was meant for the page before", hand.Told(), "");
            Is("and one that comes too soon", hand.Tap(hand.On("Yes")) + hand.Tap(hand.On("Later")), "");
            hand.Now += 600;
            Is("half a second later it counts", hand.Tap(hand.On("Yes")), "Accept yes");
            Is("a button that a controller's page has no press for", hand.Tap(hand.On("Later")), "tap Later");
        }

        // The on-screen keyboard, with nobody's controller at hand.
        using (var hand = new Hand(1280, 720))
        {
            hand.Now += 1000;
            hand.Facts = hand.Facts with { Holds = false };
            hand.Tap(hand.On("A Name"));
            hand.Now += 1000;
            hand.Show();
            foreach (string key in new[] { "h", "o", "m", "e" }) hand.Tap(hand.Key(key));
            Is("a finger types", hand.More.Keys.Text, "home");
            hand.Do(TouchStep.Down, hand.Key("a"));
            hand.Do(TouchStep.Down, hand.Key("b"), finger: 2);
            hand.Do(TouchStep.Up, hand.Key("a"));
            hand.Do(TouchStep.Up, hand.Key("b"), finger: 2);
            Is("two thumbs type, too", hand.More.Keys.Text, "homeab");
            hand.Tap(hand.Key("Shift"));
            hand.Tap(hand.Key("C"));
            hand.Tap(hand.Key("Space"));
            hand.Tap(hand.Key("d"));
            Is("Shift is for one letter", hand.More.Keys.Text, "homeabC d");
            hand.Tap(hand.Key("Done"));
            Is("and Done ends it", hand.More.Keys.End == ScreenKeysEnd.Done);
            hand.Tap(hand.Key("x"));
            Is("after that nothing is typed", hand.More.Keys.Text, "homeabC d");
        }

        // A list that is longer than the page.
        using (var hand = new Hand(1280, 720))
        {
            hand.Now += 1000;
            hand.Tap(hand.On("A List"));
            hand.Now += 1000;
            hand.Show();
            Is("a long list", hand.Rows(), "Row 1 to Row 7, r1 lit");
            Is("its last row to be seen stays where it is", hand.Tap(hand.On("Row 7")) + ", " + hand.Rows(), "Accept r7, Row 1 to Row 7, r7 lit");
            Is("the mark below shows the next ones", hand.Tap(hand.On("down")) + hand.Rows(), "Row 8 to Row 14, r7 lit");
            var (x, y) = hand.On("Row 10");
            double pitch = hand.On("Row 11").Y - y;
            hand.Do(TouchStep.Down, (x, y));
            hand.Do(TouchStep.Move, (x, y - 5));
            Is("a finger that rests moves a little", hand.Rows(), "Row 8 to Row 14, r10 lit");
            hand.Do(TouchStep.Move, (x, y - 2 * pitch));
            Is("one that pulls takes the list along", hand.Rows(), "Row 10 to Row 16, r10 lit");
            hand.Do(TouchStep.Move, (x, y - 40 * pitch));
            Is("to its end", hand.Rows(), "Row 14 to Row 20, r10 lit");
            hand.Do(TouchStep.Move, (x, y + pitch));
            hand.Do(TouchStep.Up, (x, y + pitch));
            Is("and presses nothing", hand.Told() + hand.Rows(), "Row 7 to Row 13, r10 lit");
            hand.Flow.Press(PadKey.Down, hand.Facts, hand.Now);
            hand.Show();
            Is("a controller has the list follow the pick again", hand.Rows(), "Row 8 to Row 14, r11 lit");
        }
    }

    // ----- pictures to look at ----------------------------------------------

    static int Write(string folder)
    {
        Directory.CreateDirectory(folder);
        foreach (var which in Enum.GetValues<TouchControllerStarter>()) Save(Path.Combine(folder, $"pad-{which}.png"), Draw(Scene(Starter(which), 1280, 720)), 1280, 720);
        var menu = new byte[360 * 140 * 4];
        OverlayArt.DrawMenu(menu, 360, 140, ["Hide", "Switch Pad"], 1, PadPalette.Stock, TextFaces.StandardBody, 60, 10);
        Save(Path.Combine(folder, "menu.png"), menu, 360, 140);
        var grip = new byte[200 * 80 * 4];
        OverlayArt.DrawGrip(grip, 200, 80, new System.Windows.Rect(40, 25, 120, 30), PadPalette.Stock, false, 1);
        Save(Path.Combine(folder, "grip.png"), grip, 200, 80);
        TheSurface(folder);
        return 0;
    }

    static void Save(string file, byte[] bgra, int width, int height)
    {
        var info = new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul);
        using var on = new SKBitmap(info);
        using var canvas = new SKCanvas(on);
        // A picture below, so that what lets it through can be seen.
        canvas.Clear(new SKColor(40, 90, 60));
        using var drawn = SKImage.FromPixelCopy(info, bgra, width * 4);
        canvas.DrawImage(drawn, 0, 0, SKSamplingOptions.Default);
        canvas.Flush();
        using var image = SKImage.FromBitmap(on);
        using var data = image.Encode(SKEncodedImageFormat.Png, 90);
        File.WriteAllBytes(file, data.ToArray());
    }
}

/// <summary>Fingers on a display that has all of its threads.</summary>
static partial class ClientCheck
{
    static void TheFingers(Box box, Pc pc)
    {
        void Do(TouchStep step, uint finger, double x, double y) => box.Touch.Take(new TouchNews(step, finger, x / s_tv.CanvasWidth, y / s_tv.CanvasHeight, false, 1));
        void Tap(string row)
        {
            // A page has a name before it is drawn, and until it is, a finger
            // goes to the picture. The next look around comes after both.
            int looks = box.Looks;
            Until(() => box.Looks != looks);
            using var painter = new ScreenPainter(s_tv.CanvasWidth, s_tv.CanvasHeight);
            painter.Paint(box.Client.Page, 0);
            var place = painter.Parts.First(p => p.What is System.Runtime.CompilerServices.ITuple all && all[0] is ScreenRow r && r.Text == row).Place;
            foreach (var step in (TouchStep[])[TouchStep.Down, TouchStep.Up]) Do(step, 1, place.X + place.Width / 2.0, place.Y + place.Height / 2.0);
        }
        void Three(TouchStep step)
        {
            for (uint finger = 1; finger <= 3; finger++) Do(step, finger, 400 * finger, 900);
        }

        Thread.Sleep(600);
        Tap("Desk");
        Is("a finger on a PC's row asks for its picture", pc.Next(), Playing);
        pc.Allow();
        Comes("the picture has the display", () => box.Client.Page == null && !box.Pads.Held && box.Client.Numbers()?.State == LinkWatchState.Watching);
        box.Touch.Wake = box.Pads.Pressed;
        Until(() => { Three(TouchStep.Down); return box.Touch.Due(MenuClock.NowMs) != long.MaxValue; });
        Volatile.Write(ref s_ahead, s_ahead + TouchDesk.MenuMs);
        box.Touch.Due(MenuClock.NowMs);
        Comes("three fingers open the menu", () => box.Client.Page?.Id == "menu" && box.Pads.Held);
        Three(TouchStep.Up);
        Stays("which stays when they lift", () => box.Client.Page?.Id == "menu");
        Do(TouchStep.Down, 4, 300, 300);
        Do(TouchStep.Up, 4, 300, 300);
        Comes("a tap beside it closes it", () => box.Client.Page == null && !box.Pads.Held);
        box.Pads.Look(PadGlance.Both);
        Comes("it opens again", () => box.Client.Page?.Id == "menu");
        Tap("Stop");
        Is("its last row stops the picture", pc.Next(), Leaves);
        Comes("and the first page is up", () => box.Shows, FirstPage);
        Volatile.Write(ref s_ahead, s_ahead + 600_000);
        Comes("the display goes black", () => box.Client.Page == null);
        Do(TouchStep.Down, 5, 960, 540);
        Do(TouchStep.Up, 5, 960, 540);
        Comes("a finger lights it", () => box.Shows, FirstPage);
        Stays("and does nothing more", () => pc.HeardNothing);
        // The display goes while a finger rests on its page.
        Do(TouchStep.Down, 6, 960, 540);
        Thread.Sleep(200);
        box.Screen.Plug(null);
        Comes("the display is unplugged under a finger", () => box.Client.Page == null);
        Do(TouchStep.Up, 6, 960, 540);
        Thread.Sleep(200);
        box.Screen.Plug(s_tv);
        Comes("it is there again", () => box.Shows, FirstPage);
        Thread.Sleep(600);
        Tap("Desk");
        Comes("and the next finger picks a row", () => box.Client.Page is { Id: not "start" } and not null);
        Is("whose PC is asked", pc.Next(), Playing);
        Thread.Sleep(600);
        Tap("Cancel");
        Is("Cancel takes the question back", pc.Next(), Leaves);
        Comes("and the first page is up again", () => box.Shows, FirstPage);
        if (!box.Pads.Held) box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
    }
}
