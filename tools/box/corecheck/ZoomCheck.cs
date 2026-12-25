// CoreCheck --zoom [FOLDER]: the Magnifier over a PC's picture, from PadForge's
// own service to the rectangles that the display hardware gets
// (model/screen/Magnifier.cs and ScreenZoom.cs). No display and no picture is
// needed: the check puts a made-up picture through the rectangles as the hardware
// does. With FOLDER it writes what a viewer would see there.
//
// tools/libboxscreen/test/try-display.c shows such rectangles on a board
// (try-display zoom).
using System.Windows;
using BoxModel;
using PadForge.Common.Crosshairs;
using PadForge.Services;
using SkiaSharp;

static class ZoomCheck
{
    static int s_failed;

    static void Is(string what, object got, object wanted)
    {
        bool same = Equals(got, wanted);
        if (!same) s_failed++;
        Console.WriteLine((same ? "ok   " : "FAIL ") + what + (same ? "" : ": " + got + ", not " + wanted));
    }

    static void Is(string what, bool holds, string but = "") => Is(what, holds ? "it holds" : "it does not hold " + but, "it holds");

    internal static int Run(string[] args)
    {
        s_failed = 0;
        AllLarger();
        TheSource();
        TheParts();
        TheService();
        TheLayer();
        Views(args.Length > 1 ? args[1] : null);
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static ScreenRect Fit(int width, int height, int into = 1920, int down = 1080)
    {
        var r = BoxScreen.Fit(width, height, into, down);
        return new(r.X, r.Y, r.Width, r.Height);
    }

    // ----- all of it larger ------------------------------------------------

    static void AllLarger()
    {
        // A picture as large as the display: PadForge's own offsets, at every
        // zoom of the slider and at points from corner to corner. Where rounding
        // carries PadForge's past the edge, the box stays on it.
        string bad = null;
        var display = new Int32Rect(0, 0, 1920, 1080);
        var full = new ScreenRect(0, 0, 1920, 1080);
        for (int percent = 125; percent <= 1600 && bad == null; percent += 5)
            foreach (var (x, y) in new[] { (960, 540), (0, 0), (1919, 1079), (961, 300), (100, 1000) })
            {
                double zoom = percent / 100.0;
                var (ox, oy) = MagnifierMath.FullScreenOffset(display, x, y, zoom);
                ox = Math.Min(ox, (int)Math.Floor(1920 - 1920 / zoom));
                oy = Math.Min(oy, (int)Math.Floor(1080 - 1080 / zoom));
                var got = ScreenLens.Whole(full, 1920, 1080, x, y, zoom);
                if (got.X != (int)Math.Round(-ox * zoom) || got.Y != (int)Math.Round(-oy * zoom)) bad = $"at {percent} percent on {x}, {y}: {got}, PadForge's offsets are {ox}, {oy}";
                else if (got.X > 0 || got.Y > 0 || got.X + got.Width < 1920 || got.Y + got.Height < 1080) bad = $"at {percent} percent on {x}, {y} a bar shows: {got}";
            }
        Is("all of the picture larger, where PadForge puts it", bad == null, bad);
        Is("twice as large around the middle", ScreenLens.Whole(full, 1920, 1080, 960, 540, 2), new ScreenRect(-960, -540, 3840, 2160));
        Is("in the last corner", ScreenLens.Whole(full, 1920, 1080, 1919, 1079, 4), new ScreenRect(-5760, -3240, 7680, 4320));

        // A picture of 4:3 has bars at its sides.
        var narrow = Fit(1024, 768);
        Is("a picture with bars", narrow, new ScreenRect(240, 0, 1440, 1080));
        Is("they shrink", ScreenLens.Whole(narrow, 1920, 1080, 960, 540, 1.25), new ScreenRect(60, -135, 1800, 1350));
        Is("and are gone", ScreenLens.Whole(narrow, 1920, 1080, 960, 540, 2), new ScreenRect(-480, -540, 2880, 2160));
        Is("the point is beside the picture", ScreenLens.Whole(narrow, 1920, 1080, 0, 540, 2), new ScreenRect(0, -540, 2880, 2160));
        Is("and past its other side", ScreenLens.Whole(narrow, 1920, 1080, 1919, 540, 2), new ScreenRect(-960, -540, 2880, 2160));
    }

    // ----- what a lens shows -----------------------------------------------

    static void TheSource()
    {
        string bad = null;
        foreach (var picture in new[] { new ScreenRect(0, 0, 1920, 1080), Fit(1024, 768), Fit(2560, 1080) })
            foreach (double zoom in new[] { 1.25, 2, 3.3, 16 })
                foreach (int size in new[] { 80, 400, 2000 })
                    foreach (var (x, y) in new[] { (960, 540), (0, 0), (1919, 1079), (700, 200) })
                    {
                        var on = new Int32Rect(picture.X, picture.Y, picture.Width, picture.Height);
                        var lens = MagnifierMath.Lens(on, x, y, size, size);
                        var theirs = MagnifierMath.Source(on, x, y, lens.Width, lens.Height, zoom);
                        var ours = ScreenLens.Source(picture, x, y, new(lens.X, lens.Y, lens.Width, lens.Height), zoom);
                        if (Math.Abs(ours.X - theirs.X) > 1.5 || Math.Abs(ours.Y - theirs.Y) > 1.5 || Math.Abs(ours.Width - theirs.Width) > 1 || Math.Abs(ours.Height - theirs.Height) > 1
                            || ours.X < picture.X - 1e-9 || ours.Y < picture.Y - 1e-9 || ours.X + ours.Width > picture.X + picture.Width + 1e-9 || ours.Y + ours.Height > picture.Y + picture.Height + 1e-9)
                            bad ??= $"{picture}, {zoom} times, {size} pixels at {x}, {y}: {ours}, PadForge's is {theirs.X}, {theirs.Y}, {theirs.Width}x{theirs.Height}";
                    }
        Is("a lens shows what PadForge's shows, to the pixel, and nothing beside the picture", bad == null, bad);
    }

    // ----- its layers ------------------------------------------------------

    /// <summary>Every rule the hardware and the eye have for the layers of a
    /// lens, over the ends of all ranges.</summary>
    static void TheParts()
    {
        string bad = null, off = null;
        int most = 0, checks = 0;
        foreach (var (w, h) in new[] { (1920, 1080), (1280, 720), (1024, 768), (640, 360), (320, 240) })
            foreach (var (dw, dh, cw, ch) in new[] { (1920, 1080, 1920, 1080), (3840, 2160, 1920, 1080), (1280, 720, 1280, 720), (1366, 768, 1366, 768) })
                foreach (double zoom in new[] { 1.25, 1.7, 2, 5, 16 })
                    foreach (int size in new[] { 80, 90, 401, 1080, 2000 })
                        foreach (int ring in new[] { 0, 1, 4, 20 })
                            foreach (bool round in new[] { true, false })
                                foreach (var (x, y) in new[] { (cw / 2, ch / 2), (0, 0), (cw - 1, ch - 1) })
                                {
                                    var picture = Fit(w, h, cw, ch);
                                    var lens = MagnifierMath.Lens(new(picture.X, picture.Y, picture.Width, picture.Height), x, y, size, size);
                                    var to = new ScreenRect(lens.X, lens.Y, lens.Width, lens.Height);
                                    var look = new ScreenZoom(default, ScreenLens.Source(picture, x, y, to, zoom), to, round, ring);
                                    var parts = ScreenLens.Parts(look, picture, w, h, (double)dw / cw, (double)dh / ch, ScreenLens.MostParts);
                                    most = Math.Max(most, parts.Count);
                                    checks++;
                                    bad ??= Wrong(parts, w, h, dw, dh, round) is { } why ? $"{w}x{h} on {dw}x{dh}, {zoom} times, {size} pixels, ring {ring}, {(round ? "round" : "square")} at {x}, {y}: {why}" : null;
                                    // A finger in the middle of each layer.
                                    foreach (var part in parts)
                                    {
                                        var (across, down) = ScreenLens.Under(look, picture, (part.To.X + part.To.Width / 2.0) * cw / dw, (part.To.Y + part.To.Height / 2.0) * ch / dh);
                                        double sx = (part.From.X + part.From.Width / 2.0) / 65536, sy = (part.From.Y + part.From.Height / 2.0) / 65536;
                                        if (Math.Abs(across * w - sx) > 1.5 || Math.Abs(down * h - sy) > 1.5)
                                            off ??= $"{w}x{h} on {dw}x{dh}, {zoom} times, {size} pixels, ring {ring}, {(round ? "round" : "square")} at {x}, {y}: {across * w:0.0}, {down * h:0.0}, and the hardware shows {sx:0.0}, {sy:0.0}";
                                    }
                                }
        Is($"the hardware takes all layers of {checks} lenses", bad == null, bad);
        Is("a finger on one is where the hardware shows it", off == null, off);
        Is("none has more than there are", most, ScreenLens.MostParts);

        var whole = new ScreenRect(0, 0, 1920, 1080);
        ScreenZoom Lens(int size, double zoom, bool round = true, int ring = 4)
        {
            var to = new ScreenRect(960 - size / 2, 540 - size / 2, size, size);
            return new(default, ScreenLens.Source(whole, 960, 540, to, zoom), to, round, ring);
        }
        int Count(ScreenZoom z, int hardware = ScreenLens.MostParts) => ScreenLens.Parts(z, whole, 1920, 1080, 1, 1, hardware).Count;
        Is("a square lens is one", Count(Lens(400, 2, round: false)), 1);
        Is("no lens is none", Count(default), 0);
        Is("a small round one stops when the ring hides its steps", Count(Lens(80, 2)), 7);
        Is("one without a ring takes all there are", Count(Lens(80, 2, ring: 0)), 15);
        Is("with fewer layers it has fewer steps", Count(Lens(400, 2), 7) + " " + Count(Lens(400, 2), 6) + " " + Count(Lens(400, 2), 1), "7 5 1");
        Is("without one it is off", Count(Lens(400, 2), 0), 0);
        var one = ScreenLens.Parts(Lens(400, 2, round: false), whole, 1280, 720, 2, 2, 15)[0];
        // 573 1/3, 293 1/3 and 133 1/3 of its pixels.
        Is("a stream of 1280x720 on a display of 3840x2160", one, new LensPart(new(37573973, 19223893, 8738134, 8738134), new(1520, 680, 800, 800)));
        foreach (var z in new[] { Lens(400, 2), Lens(400, 16, round: false), Lens(80, 5) })
        {
            var (from, to) = ScreenLens.Parts(z, whole, 1920, 1080, 1, 1, 15)[0];
            double x = (from.X + (960.0 - to.X) * from.Width / to.Width) / 65536, y = (from.Y + (540.0 - to.Y) * from.Height / to.Height) / 65536;
            Is($"the middle of a lens of {z.To.Width} pixels is the picture's", Math.Abs(x - 960) < 0.01 && Math.Abs(y - 540) < 0.01, x + " " + y);
        }
    }

    /// <summary>What the kernel would refuse, or a viewer would see. Null when
    /// all is well.</summary>
    static string Wrong(List<LensPart> parts, int w, int h, int dw, int dh, bool round)
    {
        if (parts.Count == 0) return "no layer";
        if (parts.Count > ScreenLens.MostParts) return parts.Count + " layers";
        double sum = 0, across = 0, down = 0;
        var all = default(ScreenRect);
        foreach (var (from, to) in parts)
        {
            if (from.X < 0 || from.Y < 0 || from.X + from.Width > w << 16 || from.Y + from.Height > h << 16) return $"{from} reaches outside the picture";
            if (from.Width >> 16 < 2 || from.Height >> 16 < 2) return $"{from} is too small";
            if (to.X < 0 || to.Y < 0 || to.X + to.Width > dw || to.Y + to.Height > dh) return $"{to} reaches outside the display";
            sum += Math.Ceiling(from.Width / 65536.0) + 16;
            all = all.With(to);
            (across, down) = (Math.Max(across, from.Width / 65536.0 / to.Width), Math.Max(down, from.Height / 65536.0 / to.Height));
        }
        if (parts.Count > 1 && sum > ScreenLens.MostWidth) return $"{sum} pixels of width";
        // Every layer has to show the same place of the picture where it meets
        // another, and no line of the lens may be open.
        var (first, on) = parts[0];
        double kx = (double)first.Width / on.Width, ky = (double)first.Height / on.Height;
        foreach (var (from, to) in parts)
        {
            double offX = from.X - (first.X + (to.X - on.X) * kx), offY = from.Y - (first.Y + (to.Y - on.Y) * ky);
            // A twentieth of a pixel of the picture.
            if (Math.Abs(offX) > 3300 || Math.Abs(offY) > 3300) return $"{to} shows another place, off by {offX / 65536:0.00}, {offY / 65536:0.00}";
        }
        for (int y = all.Y; y < all.Y + all.Height; y++)
        {
            bool open = true;
            foreach (var (_, to) in parts) open &= y < to.Y || y >= to.Y + to.Height;
            if (open) return $"line {y} is open";
        }
        return null;
    }

    // ----- PadForge's service and the layer --------------------------------

    static void TheService()
    {
        int told = 0;
        Action count = () => told++;
        MagnifierService.Changed += count;
        (string, double, double)? crosshair = null;
        var service = new MagnifierService(_ => { }) { FirstCrosshair = () => crosshair };
        Is("nothing is shown at first", !service.IsShowing && MagnifierService.Shown == null && told == 0);
        service.Show(new MagnifierData());
        Is("the switch is on", service.IsShowing && service.Failure == null && told == 1);
        Is("PadForge's defaults", MagnifierService.Shown, new MagnifierLook(MagnifierMode.Lens, 2, 400, 400, true, 4, SKColors.White, 400, 153, 0, 0));
        service.Show(new MagnifierData());
        service.Tend();
        Is("the same again says nothing", told, 1);
        service.Show(new MagnifierData { Follow = MagnifierFollow.Crosshair, Border = false });
        Is("no crosshair is on", MagnifierService.Shown is { OffsetX: 0, OffsetY: 0, Border: 0 });
        crosshair = ("", 100, -50.5);
        service.Tend();
        Is("the first one is", MagnifierService.Shown is { OffsetX: 100, OffsetY: -50.5 } && told == 3);
        service.Show(new MagnifierData { Follow = MagnifierFollow.Pointer });
        Is("the pointer's place is not known", MagnifierService.Shown is { OffsetX: 0, OffsetY: 0 });
        service.Hide();
        Is("off again", !service.IsShowing && MagnifierService.Shown == null && told == 5);
        service.Close();
        Is("the engine stops", told, 5);
        MagnifierService.Changed -= count;
    }

    static void TheLayer()
    {
        int woken = 0;
        var service = new MagnifierService(_ => { });
        using var layer = new MagnifierLayer(() => woken++);
        var page = new ScreenPage("a page", ScreenGround.Full, "A Page");
        var full = new ScreenRect(0, 0, 1920, 1080);
        ScreenStage On(ScreenRect picture, ScreenPage p = null) => new(1920, 1080, 1.5, picture, p);
        Is("nothing to see", layer.Look(On(full), 0), false);
        service.Show(new MagnifierData());
        Is("the display's thread is woken", woken, 1);
        Is("it stands in the middle", layer.Look(On(full), 0) && layer.Place == new ScreenRect(751, 331, 418, 418)
            && layer.Zoom == new ScreenZoom(default, new(860, 440, 200, 200), new(760, 340, 400, 400), true, 4), layer.Place + " " + layer.Zoom);
        service.Show(new MagnifierData { BorderThickness = 20 });
        Is("a wide border needs no rim", layer.Look(On(full), 0) && layer.Place == new ScreenRect(740, 320, 440, 440), layer.Place.ToString());
        service.Show(new MagnifierData { LensShape = LensShape.Rectangle });
        Is("nor does a lens with corners", layer.Look(On(full), 0) && layer.Place == new ScreenRect(756, 336, 408, 408), layer.Place.ToString());
        service.Show(new MagnifierData());
        layer.Look(On(full), 0);
        Is("and does so without work", !layer.Look(On(full), 1) && layer.Rests(1) == int.MaxValue);
        Is("a page over the picture has the display", layer.Look(On(full, page), 0) && layer.Place.Empty && layer.Zoom == default);
        layer.Look(On(full), 0);
        Is("so does one without a picture", layer.Look(On(default), 0) && layer.Place.Empty && layer.Zoom == default);
        service.Show(new MagnifierData { Border = false, LensShape = LensShape.Rectangle, LensWidth = 600, LensHeight = 300 });
        Is("without a border there is nothing to draw", layer.Look(On(full), 0) && layer.Place.Empty && layer.Zoom.To == new ScreenRect(660, 390, 600, 300) && !layer.Zoom.Round);
        service.Show(new MagnifierData { Mode = MagnifierMode.FullScreen, Zoom = 2 });
        Is("Full Screen", layer.Look(On(full), 0) && layer.Place.Empty && layer.Zoom == new ScreenZoom(new(-960, -540, 3840, 2160), default, default, false, 0), layer.Zoom.ToString());
        var narrow = Fit(1024, 768);
        service.Show(new MagnifierData { Mode = MagnifierMode.Spotlight });
        Is("the spotlight's shade covers the picture", layer.Look(On(narrow), 0) && layer.Place == narrow && layer.Zoom == default);
        service.FirstCrosshair = () => ("", -5000, 0);
        service.Show(new MagnifierData { Follow = MagnifierFollow.Crosshair });
        Is("a lens stays on the picture", layer.Look(On(narrow), 0) && layer.Zoom.To == new ScreenRect(240, 340, 400, 400) && layer.Zoom.From.X == 240, layer.Zoom.ToString());
        service.Close();
        Is("off", layer.Look(On(narrow), 0) && layer.Place.Empty && layer.Zoom == default);
    }

    // ----- what a viewer sees ----------------------------------------------

    /// <summary>Puts a picture through the rectangles as the display hardware
    /// does and holds the lens against the circle it stands for.</summary>
    static void Views(string folder)
    {
        using var picture = Picture(1920, 1080);
        var service = new MagnifierService(_ => { });
        SKBitmap Show(MagnifierData look, SKBitmap from, out ScreenZoom zoom, out List<LensPart> parts)
        {
            service.Show(look);
            var place = Fit(from.Width, from.Height);
            using var stack = new ScreenStack(1920, 1080, [new MagnifierLayer(() => { })]);
            var (_, shown) = stack.Paint(null, place, 0);
            zoom = stack.Zoom;
            parts = ScreenLens.Parts(zoom, place, from.Width, from.Height, 1, 1, ScreenLens.MostParts);
            var seen = new SKBitmap(new SKImageInfo(1920, 1080, SKColorType.Bgra8888, SKAlphaType.Premul));
            using var canvas = new SKCanvas(seen);
            canvas.Clear(SKColors.Black);
            var all = zoom.Whole.Empty ? place : zoom.Whole;
            using var image = SKImage.FromBitmap(from);
            var smooth = new SKSamplingOptions(SKFilterMode.Linear);
            canvas.DrawImage(image, new SKRect(0, 0, from.Width, from.Height), new SKRect(all.X, all.Y, all.X + all.Width, all.Y + all.Height), smooth);
            foreach (var (u, t) in parts)
                canvas.DrawImage(image, new SKRect(u.X / 65536f, u.Y / 65536f, (u.X + u.Width) / 65536f, (u.Y + u.Height) / 65536f), new SKRect(t.X, t.Y, t.X + t.Width, t.Y + t.Height), smooth);
            if (!shown.Empty)
            {
                using var drawn = new SKBitmap();
                drawn.InstallPixels(new SKImageInfo(1920, 1080, SKColorType.Bgra8888, SKAlphaType.Premul), stack.Pixels, stack.Stride);
                canvas.DrawBitmap(drawn, 0, 0);
            }
            canvas.Flush();
            return seen;
        }
        void Keep(string name, SKBitmap seen)
        {
            if (folder == null) return;
            Directory.CreateDirectory(folder);
            using var file = File.Create(Path.Combine(folder, name + ".png"));
            seen.Encode(file, SKEncodedImageFormat.Png, 90);
        }

        // How far the steps stand out of the ring and its rim, in pixels, both
        // ways.
        string Steps(ScreenZoom zoom, List<LensPart> parts)
        {
            double cx = zoom.To.X + zoom.To.Width / 2.0, cy = zoom.To.Y + zoom.To.Height / 2.0, r = zoom.To.Width / 2.0;
            double most = 0, least = 1e9;
            for (int y = zoom.To.Y - 20; y < zoom.To.Y + zoom.To.Height + 20; y++)
                for (int x = zoom.To.X - 20; x < zoom.To.X + zoom.To.Width + 20; x++)
                {
                    bool inside = false;
                    foreach (var (_, to) in parts) inside |= x >= to.X && x < to.X + to.Width && y >= to.Y && y < to.Y + to.Height;
                    double away = Math.Sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
                    if (inside) most = Math.Max(most, away);
                    else least = Math.Min(least, away);
                }
            int rim = ScreenLens.Rim(zoom, new ScreenRect(0, 0, 1920, 1080));
            return FormattableString.Invariant($"{Math.Max(0, most - r - zoom.Ring - rim):0} {Math.Max(0, r - 1 - rim - least):0}");
        }

        using (var seen = Show(new MagnifierData(), picture, out var zoom, out var parts))
        {
            Keep("lens", seen);
            Is("PadForge's own lens: no step beside the ring and its rim, outside or inside", Steps(zoom, parts), "0 0");
            Is("the rim is black", seen.GetPixel(960, 540 - 200 - 4 - 3), SKColors.Black);
        }
        using (var seen = Show(new MagnifierData { LensWidth = 80, LensHeight = 80 }, picture, out var zoom, out var parts))
        {
            Keep("lens-small", seen);
            Is("a small lens: the ring hides them all", Steps(zoom, parts), "0 0");
        }
        using (var seen = Show(new MagnifierData { LensWidth = 800, LensHeight = 800, Zoom = 4, BorderThickness = 12, BorderR = 0xE8, BorderG = 0x3E, BorderB = 0x3E }, picture, out var zoom, out var parts))
        {
            Keep("lens-large", seen);
            Is("a large one with a wide ring", Steps(zoom, parts), "0 0");
        }
        using (var seen = Show(new MagnifierData { Border = false }, picture, out _, out _)) Keep("lens-no-border", seen);
        using (var seen = Show(new MagnifierData { LensShape = LensShape.Rectangle, LensWidth = 700, LensHeight = 300, Zoom = 3 }, picture, out _, out _)) Keep("lens-rectangle", seen);
        using (var seen = Show(new MagnifierData { Mode = MagnifierMode.FullScreen, Zoom = 1.5 }, picture, out _, out _)) Keep("full-screen", seen);
        using var old = Picture(1024, 768);
        using (var seen = Show(new MagnifierData { Mode = MagnifierMode.FullScreen, Zoom = 1.25 }, old, out _, out _)) Keep("full-screen-bars", seen);
        using (var seen = Show(new MagnifierData { Mode = MagnifierMode.Spotlight }, old, out _, out _))
        {
            Keep("spotlight", seen);
            var at = seen.GetPixel(300, 300);
            var was = old.GetPixel((int)((300 - 240) / 1440.0 * 1024), (int)(300 / 1080.0 * 768));
            Is("the shade leaves two fifths of the light", Math.Abs(at.Red - was.Red * 0.4) < 8 && Math.Abs(at.Green - was.Green * 0.4) < 8 && Math.Abs(at.Blue - was.Blue * 0.4) < 8, at + " of " + was);
            Is("and the bars black", seen.GetPixel(100, 540), SKColors.Black);
        }
        service.Close();
    }

    /// <summary>A picture with lines and squares, so that a shift shows.</summary>
    static SKBitmap Picture(int width, int height)
    {
        var b = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(b);
        using var paint = new SKPaint();
        paint.Shader = SKShader.CreateLinearGradient(new(0, 0), new(width, height), [new(30, 70, 120), new(200, 120, 60)], SKShaderTileMode.Clamp);
        canvas.DrawRect(0, 0, width, height, paint);
        paint.Shader = null;
        paint.Color = new SKColor(240, 240, 240);
        for (int x = 0; x < width; x += 40) canvas.DrawRect(x, 0, x % 200 == 0 ? 3 : 1, height, paint);
        for (int y = 0; y < height; y += 40) canvas.DrawRect(0, y, width, y % 200 == 0 ? 3 : 1, paint);
        for (int i = 0; i * 40 < width; i++)
        {
            paint.Color = SKColor.FromHsv(i * 37 % 360, 80, 90);
            canvas.DrawCircle(i * 40 + 20, i * 137 % height, 9, paint);
        }
        return b;
    }
}
