// CoreCheck --apex4: a Flydigi Apex 4's Controller Screen send over the box's
// own USB steps (model/shims/BoxApex4.cs), against the pad or a USB device that
// stands in for it. It needs neither the box nor its page, and it runs
// as root, since the box's udev rule may not be on the board.
//
//   CoreCheck --apex4 LIBS NODE png|gif [cancel]   PadForge's session opens
//     on the pad's hidraw NODE, and PadForge's send writes a picture of one
//     frame (png) or two (gif), drawn from the formulas below. With cancel
//     it is stopped once a third of the picture is out. LIBS is the folder of
//     libSDL3.so.0 and libwinshim.so.
//   CoreCheck --apex4 LIBS back ID                 the give-back the box runs
//     at its start, for the pad a cut-off send left.
//
// It prints each step once, what went on the record and off it, and the end.
using PadForge.Common.Input.Flydigi;
using PadForge.Engine;
using PadForge.Engine.Flydigi;

static class Apex4Check
{
    internal static int Run(string[] args)
    {
        if (args.Length < 4)
        {
            Console.WriteLine("usage: CoreCheck --apex4 LIBS NODE png|gif [cancel], or CoreCheck --apex4 LIBS back ID");
            return 2;
        }
        string libs = Path.GetFullPath(args[1]);
        BoxModel.BoxCore.Prepare(Path.Combine(libs, "libSDL3.so.0"), Path.Combine(libs, "libwinshim.so"), Console.WriteLine);
        BoxModel.BoxApex4.Wire();
        if (args[2] == "back")
        {
            bool loose = BoxModel.BoxApex4.IsLoose(args[3]);
            bool given = BoxModel.BoxApex4.GiveBack(args[3], m => Console.WriteLine("LOG " + m), default);
            Console.WriteLine("BACK without a driver before " + loose + ", given back " + given + ", without one after "
                + BoxModel.BoxApex4.IsLoose(args[3]));
            return given ? 0 : 1;
        }
        using var session = FlydigiApexSession.Open(args[2], FlydigiApexModel.Apex4);
        Console.WriteLine("SESSION " + (session == null ? "none" : session.Identity.Model + " wired " + session.Identity.Wired));
        if (session == null) return 1;
        var frames = args[3] == "gif"
            ? new[] { Frame((x, y) => s_colors[1 + ((x >> 4) + (y >> 4)) % 5]), Frame((x, y) => s_colors[1 + ((x >> 3) + (y >> 2) + 2) % 5]) }
            : new[] { Frame((x, y) => (x * 13 + y * 5, x * 3 + y * 29, (x * 7) ^ (y * 11))) };
        using var stop = new CancellationTokenSource();
        var steps = new Steps { Stop = args.Length > 4 && args[4] == "cancel" ? stop : null };
        var binding = new FlydigiScreenSender.Apex4Binding
        {
            Owe = id => Console.WriteLine("ON THE RECORD " + id),
            Settle = id => Console.WriteLine("OFF THE RECORD " + id),
            HoldSdl = off => Console.WriteLine("SDL HELD OFF " + off),
        };
        string end = "Sent";
        try { FlydigiScreenSender.Send(session, new FlydigiScreenPicture(frames, 300), binding, steps, stop.Token); }
        catch (FlydigiScreenException e) { end = e.Failure.ToString(); }
        Console.WriteLine("END " + end);
        return end == "Sent" ? 0 : 1;
    }

    static readonly (int, int, int)[] s_colors = { (0, 0, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (200, 100, 50) };

    static byte[] Frame(Func<int, int, (int R, int G, int B)> at)
    {
        var rgb = new byte[160 * 80 * 3];
        for (int i = 0; i < 160 * 80; i++)
        {
            var (r, g, b) = at(i % 160, i / 160);
            (rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) = ((byte)r, (byte)g, (byte)b);
        }
        return FlydigiScreenFormat.EncodeFrame(rgb);
    }

    sealed class Steps : IProgress<FlydigiScreenProgress>
    {
        internal CancellationTokenSource Stop;
        FlydigiScreenStep? _last;

        public void Report(FlydigiScreenProgress p)
        {
            if (p.Step != _last) Console.WriteLine("STEP " + p.Step);
            _last = p.Step;
            if (p.Step == FlydigiScreenStep.Writing && p.Done * 3 > p.Total) Stop?.Cancel();
        }
    }
}
