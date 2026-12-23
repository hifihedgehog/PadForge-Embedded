// CoreCheck --touch show LIBS STREAM [memory] [on SOCKET] [seconds S]: a pad of
// PadForge's Touch Controller on a display, over a saved stream as the box has
// it over a PC's picture. In the second half of the time two thumbs move both
// of its sticks. No touch panel is needed. It says what the processor did in
// each half. LIBS, STREAM and the options are those of --show (ScreenCheck.cs).
using System.Diagnostics;
using System.Globalization;
using BoxModel;
using PadForge.Common.TouchController;
using PadForge.Services.TouchController;

static partial class ScreenCheck
{
    internal static int ShowTouch(string[] args)
    {
        double seconds = 20;
        bool memory = false;
        var wish = new ScreenWish();
        for (int i = 4; i < args.Length; i++)
        {
            if (args[i] == "memory") memory = true;
            else if (args[i] == "on") wish = wish with { Socket = args[++i] };
            else if (args[i] == "seconds") seconds = double.Parse(args[++i], CultureInfo.InvariantCulture);
            else { Console.WriteLine("what is " + args[i] + "?"); return 2; }
        }
        string libs = Path.GetFullPath(args[2]);
        BoxCore.Prepare(Path.Combine(libs, "libSDL3.so.0"), Path.Combine(libs, "libwinshim.so"), Console.WriteLine);
        if (!ScreenLib.Present()) { Console.WriteLine("no " + ScreenLib.Lib + " in " + libs); return 1; }
        var stream = new Saved(args[3]);
        using var wake = new AutoResetEvent(false);
        using var screen = new BoxScreen(wish, Console.WriteLine, memory);
        screen.Changed += () => wake.Set();
        screen.Start();
        for (int i = 0; i < 50 && screen.Display == null; i++) wake.WaitOne(100);
        if (screen.Display is not { } on) { Console.WriteLine("no display after five seconds: " + screen.State); return 1; }

        // The pad, as the service gives it to its windows.
        int width = on.CanvasWidth, height = on.CanvasHeight;
        TouchWindows.Display = new ScreenRect(0, 0, width, height);
        TouchWindows.Hertz = (on.MilliHertz + 500) / 1000;
        using var layer = new TouchLayer(() => wake.Set());
        using var stack = new ScreenStack(width, height, [layer]);
        var pad = TouchCheck.Starter(TouchControllerStarter.FullGamepad);
        var device = new PadForge.Engine.TouchControllerDevice();
        device.SetSurface(TouchControllerPadSurface.Of(pad));
        var scene = TouchCheck.Scene(pad, width, height);
        var windows = new TouchControllerOverlay(() => null) { NoFrameTimerForTest = true };
        windows.Attach(new TouchCheck.Commands());
        windows.Show(new TouchControllerShow(pad, scene, TouchCheck.s_look, new TouchControllerDisplay("", 0, 0, width, height), device, () => false, false, 1));
        var desk = new TouchDesk(() => 0, new TouchPads());
        desk.Stands(new TouchStand(new TouchPlane(width, height, 0, 0, 0, 0, width, height), Over: true));

        // The thumbs, 125 times a second, as a touch panel tells of them.
        int[] sticks = Enumerable.Range(0, scene.Count).Where(i => scene.Control(i).Kind == TouchControllerControlKinds.Stick).ToArray();
        void Thumbs(TouchStep step, double turn)
        {
            for (int stick = 0; stick < sticks.Length; stick++)
            {
                var r = scene.Rect(sticks[stick]);
                double reach = Math.Min(r.W, r.H) / 4;
                desk.Take(new TouchNews(step, (uint)(1 + stick), (r.X + r.W / 2 + reach * Math.Cos(turn)) / width, (r.Y + r.H / 2 + reach * Math.Sin(turn)) / height, false, 1));
            }
        }
        var give = new Thread(() => stream.Give(screen, 60, seconds));
        screen.Show(stream);
        give.Start();
        var process = Process.GetCurrentProcess();
        ScreenRect before = default;
        bool owed = false;
        foreach (string half in (string[])["the pad at rest", "two thumbs"])
        {
            bool moves = half == "two thumbs", stop = false;
            var thumbs = new Thread(() =>
            {
                Thumbs(TouchStep.Down, 0);
                for (int n = 1; !Volatile.Read(ref stop); n++)
                {
                    Thread.Sleep(8);
                    Thumbs(TouchStep.Move, n / 20.0);
                }
                Thumbs(TouchStep.Up, 0);
            });
            if (moves) thumbs.Start();
            process.Refresh();
            var busy = process.TotalProcessorTime;
            long start = BoxScreen.Micros(), drawing = 0, pixels = 0;
            int drawn = 0;
            while (BoxScreen.Micros() - start < seconds * 5e5)
            {
                wake.WaitOne(100);
                long t = BoxScreen.Micros();
                var (changed, shown) = stack.Paint(null, screen.Picture, t / 1000);
                if (changed.Empty && shown == before && !owed) continue;
                before = shown;
                owed = !screen.Draw(on, stack.Pixels, stack.Stride, changed, shown);
                drawing += BoxScreen.Micros() - t;
                pixels += (long)changed.Width * changed.Height;
                drawn++;
            }
            process.Refresh();
            double span = (BoxScreen.Micros() - start) / 1e6;
            var stick = device.GetCurrentState().Axis;
            Console.WriteLine(FormattableString.Invariant($"{half}: processor {(process.TotalProcessorTime - busy).TotalSeconds / span * 100:0.0}% of one core, drawn {drawn / span:0.0} times a second, {(drawn > 0 ? drawing / drawn : 0)} us and {(drawn > 0 ? pixels / drawn : 0)} pixels each, the left stick at {stick[0]} {stick[1]}"));
            Volatile.Write(ref stop, true);
            if (moves) thumbs.Join();
        }
        give.Join();
        windows.TakeDown();
        screen.Show(null);
        screen.Draw(on, 0, 0, default, default);
        return 0;
    }
}
