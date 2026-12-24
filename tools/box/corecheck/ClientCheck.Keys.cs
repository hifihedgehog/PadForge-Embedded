// The part of CoreCheck --client for the box's keyboards and mice while a PC's
// picture is up: the rules by themselves (KeyDesk.cs), and the whole way through
// the display's thread and PadForge's link to what its end of it gives to the PC.
using System.Reflection;
using BoxModel;
using PadForge.Engine.Menus;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;

static partial class ClientCheck
{
    /// <summary>An event as one word: d and u for a key's down and up with its
    /// virtual key, its scan code and ! for the E0 flag, D and U for a button's,
    /// w and s for the wheels, and "all up".</summary>
    static string Word(in PlayInputEvent e)
    {
        string key = $"{e.Code:x}:{e.Scan:x}{(e.Extended ? "!" : "")}";
        return e.Kind switch
        {
            PlayInputKind.KeyDown => "d" + key, PlayInputKind.KeyUp => "u" + key,
            PlayInputKind.ButtonDown => "D" + e.Code, PlayInputKind.ButtonUp => "U" + e.Code,
            PlayInputKind.Wheel => "w" + (short)e.Code, PlayInputKind.WheelSideways => "s" + (short)e.Code,
            PlayInputKind.ReleaseAll => "all up", _ => e.Kind.ToString(),
        };
    }

    /// <summary>The way to a PC, with every call as one word. m is the running
    /// total of a motion.</summary>
    sealed class Way(string name = "") : IPlayHand
    {
        internal readonly List<string> Said = [];
        internal bool Gone;
        internal int X, Y;
        public int Unheard { get; set; }
        public bool Touch(ReadOnlySpan<PlayTouch> touches) => true;
        public bool Event(in PlayInputEvent input, int x, int y)
        {
            (X, Y) = (x, y);
            Said.Add(name + Word(input));
            return !Gone;
        }
        public void Motion(int x, int y) => (X, Y) = (x, y);
        public void Point(int x, int y) => Said.Add($"{name}p{x / 65.535:0},{y / 65.535:0}");
        internal string Take()
        {
            string all = string.Join(" ", Said);
            Said.Clear();
            return all;
        }
    }

    const ushort Ctrl = 0x1D, AltKey = 0x38, Shift = 0x2A, ZKey = 0x2C, AKey = 0x1E;

    static KeyNews Key(int scan, bool down, int vk = 0, bool again = false)
        => new(KeyStep.Key, (down ? KeyFlags.Down : 0) | (again ? KeyFlags.Again : 0), (ushort)vk, (ushort)scan, 0, 0);

    static void TheKeys()
    {
        bool listens = false;
        int wakes = 0;
        var desk = new KeyDesk { Listen = on => listens = on, Wake = () => wakes++ };
        var plane = new TouchPlane(1000, 1000, 0, 0, 0, 0, 1000, 1000);
        // A bar of 200 above the picture and one below, and one of 100 at each side.
        var picture = new ScreenRect(100, 200, 800, 600);
        Way pc = new(), other = new("other ");
        void Over(IPlayHand way, bool wanted = true, bool? allowed = null, ScreenZoom zoom = default)
            => desk.Stands(new TouchStand(plane, Over: true, picture, zoom, way), wanted, allowed ?? way != null);
        void Page() => desk.Stands(new TouchStand(plane, Over: false), true, true);
        void Do(params KeyNews[] news) => desk.Take(news);
        void Tap(int scan, int vk = 0) => Do(Key(scan, true, vk), Key(scan, false, vk));
        void Button(int number, bool down) => Do(new KeyNews(KeyStep.Button, down ? KeyFlags.Down : 0, (ushort)number, 0, 0, 0));
        void Moves(int x, int y) => Do(new KeyNews(KeyStep.Motion, 0, 0, 0, x, y));
        void Wheel(int x, int y) => Do(new KeyNews(KeyStep.Wheel, 0, 0, 0, x, y));
        void Shortcut()
        {
            Do(Key(Ctrl, true), Key(AltKey, true), Key(Shift, true), Key(ZKey, true, 'Z'));
            Do(Key(ZKey, true, 'Z', again: true));
            Do(Key(ZKey, false, 'Z'), Key(Shift, false), Key(AltKey, false), Key(Ctrl, false));
        }

        desk.Stands(default, true, false);
        Is("without a picture nobody listens to the keyboards", !listens);
        Do(new KeyNews(KeyStep.Devices, 0, 0, 0, 1, 1));
        Over(null, wanted: false);
        Tap(AKey);
        Is("nor while the user does not want it", !listens && desk.TakeSign() == KeySign.Nothing);
        Over(null);
        Is("a picture is up and the PC does not allow it", listens && desk.TakeSign() == KeySign.Nothing);
        Moves(5, 5);
        Is("a mouse that moves is no try", desk.TakeSign(), KeySign.Nothing);
        Tap(AKey);
        Is("a key is one", desk.TakeSign(), KeySign.InVain);
        Button(1, true);
        Is("and so is a click", desk.TakeSign(), KeySign.InVain);
        Over(pc);
        Is("the PC allows it, and the user is told", desk.TakeSign() == KeySign.Begins && wakes > 0);
        Button(1, false);
        Is("what was down before does nothing there", pc.Take(), "");
        Is("and no motion is made up", (pc.X, pc.Y) == (5, 5));

        Tap(AKey, 'A');
        Is("a tap, by the key's place alone", pc.Take(), "d0:1e u0:1e");
        Do(Key(AKey, true, 'A'), Key(AKey, true, 'A', again: true), Key(AKey, true, 'A', again: true), Key(AKey, false, 'A'));
        Is("a key that repeats", pc.Take(), "d0:1e d0:1e d0:1e u0:1e");
        Tap(0x11D, 0xA3);
        Is("the right Ctrl has the E0 flag", pc.Take(), "d0:1d! u0:1d!");
        Tap(0, 0xB3);
        Is("a key without a scan code goes by its virtual key", pc.Take(), "db3:0 ub3:0");
        Tap(0x45, 0x90);
        Tap(0x21D, 0x13);
        Is("NumLock and Pause share a scan code and say who they are", pc.Take(), "d90:45! u90:45! d13:45 u13:45");
        Do(Key(Ctrl, true), Key(0x21D, true, 0x13), Key(Ctrl, false), Key(0x21D, false, 0x13));
        Is("Ctrl+Pause is Break, and comes up as that", pc.Take(), "d0:1d d3:46! u0:1d u3:46!");

        for (int i = 1; i <= 5; i++) Button(i, true);
        for (int i = 1; i <= 5; i++) Button(i, false);
        Is("five buttons", pc.Take(), "D1 D2 D3 D4 D5 U1 U2 U3 U4 U5");
        Moves(3, -2);
        Moves(4, -1);
        Button(1, true);
        Button(1, false);
        Is("motion goes as a running total", (pc.X, pc.Y) == (12, 2));
        Is("around a click", pc.Take(), "D1 U1");
        Wheel(0, 120);
        Wheel(0, -15);
        Wheel(120, 0);
        Is("a notch away from the user, an eighth back and one to the right", pc.Take(), "w120 w-15 s120");
        pc.Unheard = 40;
        for (int i = 0; i < 9; i++) Wheel(0, 15);
        Is("on a slow way the wheel's steps are added up", pc.Take(), "");
        Button(1, true);
        Button(1, false);
        Is("and come before the next click", pc.Take(), "w135 D1 U1");
        for (int i = 0; i < 3; i++) Wheel(-30, 15);
        Over(pc);
        Is("they wait as long as the way is slow", pc.Take(), "");
        pc.Unheard = 0;
        Over(pc);
        Is("and go when it is not, though the wheel stands still", pc.Take(), "w45 s-90");
        Over(pc);
        Is("one time", pc.Take(), "");
        pc.Unheard = 0;

        Do(new KeyNews(KeyStep.Place, 0, 0, 0, 65535 / 2, 65535 / 2));
        Do(new KeyNews(KeyStep.Place, 0, 0, 0, 0, 65535 * 7 / 20));
        Is("a mouse that says places points across the picture, and at its edge from a bar", pc.Take(), "p500,500 p0,250");

        Do(Key(AKey, true), Key(0x11, true));
        pc.Take();
        Page();
        Is("a page comes up: everything goes up there, and nobody listens", pc.Take() == "all up" && !listens);
        Do(Key(AKey, true, again: true), Key(AKey, false));
        Over(pc);
        Is("the picture is back, and nothing is said again", listens && desk.TakeSign() == KeySign.Nothing);
        Do(Key(0x11, true, again: true), Key(0x11, false));
        Is("a key that stayed down counts for nothing until it comes up", pc.Take(), "");
        Tap(0x11);
        Is("and does then", pc.Take(), "d0:11 u0:11");

        Shortcut();
        Is("the shortcut lets everything go, and its Z is not sent", pc.Take(), "d0:1d d0:38 d0:2a all up");
        Is("and the user is told how to start again", desk.TakeSign(), KeySign.Stopped);
        Tap(AKey);
        Moves(50, 50);
        Button(1, true);
        Button(1, false);
        Is("nothing goes there now", pc.Take(), "");
        Shortcut();
        Is("it starts again, without the shortcut's own keys", pc.Take(), "");
        Is("and the user is told again", desk.TakeSign(), KeySign.Begins);
        Is("with no motion made up meanwhile", (pc.X, pc.Y) == (62, 52));
        Do(Key(Ctrl, true), Key(AltKey, true), Key(ZKey, true, 'Z'), Key(ZKey, false, 'Z'), Key(AltKey, false), Key(Ctrl, false));
        Is("without Shift it is a key like others", pc.Take(), "d0:1d d0:38 d0:2c u0:2c u0:38 u0:1d");

        Do(Key(AKey, true));
        Do(new KeyNews(KeyStep.Lost, 0, 0, 0, 0, 0));
        Is("something was missed, so everything goes up", pc.Take(), "d0:1e all up");
        Do(Key(AKey, true));
        Over(null);
        Is("the PC takes the right back", pc.Take(), "d0:1e all up");
        Do(Key(AKey, false));
        Over(pc);
        Do(Key(AKey, true));
        Over(other);
        Is("another stream: the one that had the keys is told", pc.Take() + ", " + other.Take(), "d0:1e all up, ");
        Do(Key(AKey, false));
        other.Gone = true;
        Do(Key(AKey, true), Key(AKey, false));
        Is("a PC that does not hear gets no up for a key it never had", other.Take(), "other d0:1e");
        other.Gone = false;
        Tap(AKey);
        Is("and the next key again", other.Take(), "other d0:1e other u0:1e");
        Over(other, wanted: false);
        Is("the option goes off", other.Take() == "other all up" && !listens);

        // The list that winshim.c keeps, as far as this computer has devices.
        // It says how many there are as soon as somebody listens.
        if (!OperatingSystem.IsLinux()) return;
        var lines = new List<string>();
        var real = new BoxKeys(lines.Add);
        var devices = typeof(KeyDesk).GetField("_devices", BindingFlags.NonPublic | BindingFlags.Instance);
        devices.SetValue(real.Desk, -1);
        real.Desk.Stands(new TouchStand(plane, Over: true, picture), true, false);
        Comes("the box's own list is read", () => (int)devices.GetValue(real.Desk) >= 0);
        real.Desk.Stands(default, true, false);
        Is("and nothing is wrong with it", string.Join(" ", lines), "");
    }

    static void Is(string what, KeySign got, KeySign wanted) => Is(what, got.ToString(), wanted.ToString());

    static void ThePcsKeys(Box box, Pc pc)
    {
        var there = pc.Desktop;
        var note = (ScreenNote)typeof(StreamClient).GetField("_note", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Client);
        var settings = (ScreenSettings)typeof(StreamClient).GetField("_settings", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Client);
        void Do(params KeyNews[] news) => box.Keys.Take(news);
        void Tap(int scan) => Do(Key(scan, true), Key(scan, false));
        bool Up() => typeof(KeyDesk).GetField("_stand", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Keys) is TouchStand { Over: true };
        bool Has() => typeof(KeyDesk).GetField("_pc", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Keys) != null;
        const string OnDesk = " here, open PadForge on Desk and turn on Control This PC on its Remote Play page. Press Esc for the menu.";

        Do(new KeyNews(KeyStep.Devices, 0, 0, 0, 1, 1));
        Play(box, pc);
        Until(Up);
        Tap(AKey);
        Comes("the PC does not allow it, and the display says where to", () => note.Text, "To use the keyboard and mouse" + OnDesk);
        Comes("over the picture, which stays", () => !box.Screen.Shown.Empty && box.Client.Page == null);
        Volatile.Write(ref s_ahead, Volatile.Read(ref s_ahead) + ScreenNote.StaysMs + 100);
        box.Keys.Wake();
        Comes("for a while", () => note.Text == "" && box.Screen.Shown.Empty);
        Tap(AKey);
        Stays("and once for each picture", () => note.Text == "" && there.IsUntouched);
        pc.Say("""{"type":"input","on":true}""");
        Comes("somebody there allows it", Has);
        Comes("and the display says how to stop it", () => note.Text, "Your keyboard and mouse control Desk. Press Ctrl+Alt+Shift+Z to stop.");
        Do(new KeyNews(KeyStep.Motion, 0, 0, 0, 30, -4));
        Tap(AKey);
        Do(new KeyNews(KeyStep.Button, KeyFlags.Down, 2, 0, 0, 0), new KeyNews(KeyStep.Button, 0, 2, 0, 0, 0), new KeyNews(KeyStep.Wheel, 0, 0, 0, 0, -120));
        Is("motion, a key, a button and the wheel arrive in their order", there.Next(6), "m30,-4 d0:1e u0:1e D2 U2 w-120");
        Do(Key(Ctrl, true), Key(AltKey, true), Key(Shift, true), Key(ZKey, true));
        // PadForge taps Ctrl before it lets an Alt go that nobody lifted. Without
        // it Windows would open the menu of the window in front.
        Is("the shortcut ends it", there.Next(8), "d0:1d d0:38 d0:2a d11:1d u11:1d u0:1d u0:38 u0:2a");
        Comes("and the display says how to begin again", () => note.Text, "Your keyboard and mouse no longer control Desk. Press Ctrl+Alt+Shift+Z to start again. Press Esc for the menu.");
        Do(Key(ZKey, false), Key(ZKey, true), Key(ZKey, false), Key(Shift, false), Key(AltKey, false), Key(Ctrl, false));
        Tap(AKey);
        Is("which another Z does", there.Next(2), "d0:1e u0:1e");
        Do(Key(AKey, true));
        Is("a key is down", there.Next(), "d0:1e");
        settings.Keep(settings.Kept with { Keys = false });
        box.Keys.Wake();
        Is("the option goes off, and it comes up", there.Next(), "u0:1e");
        Do(Key(AKey, false));
        Tap(AKey);
        Stays("nothing goes there now", () => there.IsUntouched);
        settings.Keep(settings.Kept with { Keys = null });
        box.Keys.Wake();
        Comes("on again", Has);
        Do(Key(AKey, true));
        Is("a key is down", there.Next(), "d0:1e");
        box.Client.Stop(s_pcId);
        Is("when the picture ends", pc.Next(), Leaves);
        Is("it goes up there first", string.Join(" ", there.All.TakeLast(2)), "u0:1e " + Leaves);
        Do(Key(AKey, false));
        there.Next();
        Comes("the line goes with it", () => box.Client.Page?.Id == "start" && note.Text == "");
        Tap(AKey);
        Stays("and a page has no use for keys", () => there.IsUntouched);
        Is("nor a line about them", note.Text, "");
    }
}
