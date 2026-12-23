// The part of CoreCheck --client for what somebody does at the box on the PC
// whose picture is shown. It goes the whole way: from a finger on the panel
// through the display's thread, PadForge's link and the loopback address to what
// PadForge's end of the link gives to the PC.
using System.Collections.Concurrent;
using System.Reflection;
using System.Text;
using BoxModel;
using PadForge.Engine.Menus;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;

static partial class ClientCheck
{
    /// <summary>The PC's side of it. Each act is one word, with places in
    /// thousandths of the picture: + a finger lands, > it moves, - it lifts, x it
    /// is canceled, p is the pointer's place and m a motion. The others are
    /// Word's.</summary>
    sealed class Desktop : IPlayInputOutput
    {
        readonly BlockingCollection<string> _acts = new();
        readonly ConcurrentQueue<string> _all = new();

        void Add(string act)
        {
            _all.Enqueue(act);
            _acts.Add(act);
        }

        public void Move(int x, int y) => Add($"m{x},{y}");
        public void Point(int x, int y) => Add($"p{x / 65.535:0},{y / 65.535:0}");
        public void Apply(in PlayInputEvent input) => Add(Word(input));
        public void Touch(ReadOnlySpan<PlayTouch> touches)
        {
            foreach (var t in touches) Add($"{"+>-x"[(int)t.Phase]}{t.Finger}@{t.X / 65.535:0},{t.Y / 65.535:0}");
        }

        /// <summary>The next so many acts.</summary>
        internal string Next(int count = 1)
        {
            var all = new StringBuilder();
            for (int i = 0; i < count; i++) all.Append(i == 0 ? "" : " ").Append(_acts.TryTake(out string act, TimeSpan.FromSeconds(Soon)) ? act : "nothing");
            return all.ToString();
        }

        internal bool IsUntouched => _acts.Count == 0;
        internal void Clear() { while (_acts.TryTake(out _)) { } }

        /// <summary>A message of the box, which has its place among the
        /// acts.</summary>
        internal void Hears(string json) => _all.Enqueue(json);
        internal string[] All => _all.ToArray();
    }

    /// <summary>Whether a finger on the picture would be the PC's
    /// now.</summary>
    static bool Reaches(Box box) => ((TouchStand)typeof(TouchDesk).GetField("_stand", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Touch)).Pc != null;

    static void ThePcsFingers(Box box, Pc pc)
    {
        var there = pc.Desktop;
        uint finger = 100;
        void Do(TouchStep step, double x, double y)
        {
            box.Touch.Take(new TouchNews(step, finger, x / s_tv.CanvasWidth, y / s_tv.CanvasHeight, false, 1));
            box.Touch.Frame();
        }
        void Tap(double x, double y)
        {
            Do(TouchStep.Down, x, y);
            Do(TouchStep.Up, x, y);
            finger++;
        }

        // A picture of 4:3.
        box.Screen.Place = new ScreenRect(240, 0, 1440, 1080);
        Play(box, pc);
        Until(() => typeof(TouchDesk).GetField("_stand", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Touch) is TouchStand { Over: true });
        Tap(960, 540);
        Stays("a PC that does not say that it can be controlled is not touched", () => there.IsUntouched);
        pc.Say("""{"type":"input","on":true}""");
        Comes("somebody there allows it", () => Reaches(box));
        Tap(960, 540);
        Is("and the next finger touches its screen", there.Next(2), "+0@500,500 -0@500,500");
        Tap(100, 540);
        Tap(240, 1080);
        Is("a bar is nobody's, and the picture's corner is its corner", there.Next(2), "+0@0,1000 -0@0,1000");
        Do(TouchStep.Down, 1320, 270);
        Do(TouchStep.Move, 1500, 810);
        Is("a finger moves", there.Next(2), "+0@750,250 >0@875,750");
        box.Pads.Look(PadGlance.Both);
        Comes("a page comes up over the picture", () => box.Client.Page?.Id, "menu");
        Is("and the finger is canceled", there.Next(), "x0@875,750");
        Do(TouchStep.Move, 960, 540);
        Until(() => box.Pads.Held);
        box.Pads.Press(PadKey.Back);
        Comes("the picture has the display again", () => Reaches(box));
        Do(TouchStep.Move, 1000, 540);
        Do(TouchStep.Up, 1000, 540);
        finger++;
        Stays("which the finger that is still down does not touch", () => there.IsUntouched);

        Do(TouchStep.Down, 960, 540);
        Is("the next one does", there.Next(), "+0@500,500");
        pc.Say("""{"type":"input","on":false}""");
        Is("somebody there takes the right back, and it is canceled", there.Next(), "x0@500,500");
        Do(TouchStep.Move, 1200, 540);
        Stays("and touches nothing more", () => there.IsUntouched);
        pc.Say("""{"type":"input","on":true}""");
        Until(() => Reaches(box));
        Do(TouchStep.Move, 1300, 540);
        Do(TouchStep.Up, 1300, 540);
        finger++;
        Stays("not even when it is allowed again", () => there.IsUntouched);

        Do(TouchStep.Down, 960, 540);
        Is("a finger is down", there.Next(), "+0@500,500");
        box.Client.Stop(s_pcId);
        Is("when the picture ends", pc.Next(), Leaves);
        Is("it goes up there first", string.Join(" ", there.All.TakeLast(2)), "x0@500,500 " + Leaves);
        Do(TouchStep.Up, 960, 540);
        finger++;
        there.Next();

        // The right comes with the picture, and goes with it.
        Play(box, pc, more: ""","input":true""");
        Comes("a PC that allows it from the first", () => Reaches(box));
        Tap(960, 540);
        Is("is touched", there.Next(2), "+0@500,500 -0@500,500");
        box.Client.Stop(s_pcId);
        Is("the picture ends", pc.Next(), Leaves);
        Play(box, pc);
        Until(() => typeof(TouchDesk).GetField("_stand", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Touch) is TouchStand { Over: true });
        Tap(960, 540);
        Stays("a new picture begins without the right", () => there.IsUntouched && !Reaches(box));
        box.Client.Stop(s_pcId);
        Is("it ends", pc.Next(), Leaves);
        box.Screen.Place = default;
        Until(() => box.Client.Page?.Id == "start");
        if (!box.Pads.Held) box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
    }
}
