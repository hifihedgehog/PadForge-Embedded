// The drawing's part of CoreCheck --display (DisplayCheck.cs): the pages at the
// sizes displays have.
using BoxModel;
using PadForge.Services;
using SkiaSharp;

static class DisplayPictures
{
    internal static readonly (int Width, int Height)[] Sizes = [(1920, 1080), (1920, 1200), (1280, 720), (1280, 1024), (1024, 768), (1024, 600), (800, 600), (800, 480), (720, 480), (640, 480)];

    static int s_failed;

    static void Is(string what, bool holds, string but = "")
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds ? "" : ": " + but));
    }

    /// <summary>What a page lies on: the drawing takes no part in it, so nothing
    /// is said about pieces over it.</summary>
    static bool IsGround(int at) => at == 0;

    internal static int Check(List<(string Name, ScreenPage Page)> pages)
    {
        s_failed = 0;
        foreach (var (width, height) in Sizes)
        {
            Is($"{width}x{height}: every piece has its place", Places(pages, width, height) is not { } bad, Places(pages, width, height));
            Is($"{width}x{height}: a page drawn over another looks as if it were alone", Over(pages, width, height) is not { } differs, Over(pages, width, height));
        }
        Changes(pages);
        Codes(pages);
        return s_failed;
    }

    /// <summary>Nothing over something else, and nothing outside.</summary>
    internal static string Places(List<(string Name, ScreenPage Page)> pages, int width, int height)
    {
        foreach (var (name, page) in pages)
        {
            using var painter = new ScreenPainter(width, height);
            var shown = painter.Paint(page, 0).Shown;
            var parts = painter.Parts.ToArray();
            if (shown != shown.Within(width, height)) return $"{name} stands out of the display with {shown}";
            for (int i = 1; i < parts.Length; i++)
            {
                var a = parts[i].Place;
                if (a.X < shown.X || a.Y < shown.Y || a.X + a.Width > shown.X + shown.Width || a.Y + a.Height > shown.Y + shown.Height) return $"{name}: {parts[i].What} at {a} is not within {shown}";
                for (int j = i + 1; j < parts.Length; j++)
                {
                    var b = parts[j].Place;
                    if (parts[j].What is "icon") continue;             // it lies in the ring
                    int over = Math.Min(a.X + a.Width, b.X + b.Width) - Math.Max(a.X, b.X), down = Math.Min(a.Y + a.Height, b.Y + b.Height) - Math.Max(a.Y, b.Y);
                    // The spare pixels around two texts may meet.
                    if (over > 4 && down > 4) return $"{name}: {parts[i].What} at {a} and {parts[j].What} at {b}";
                }
            }
        }
        return null;
    }

    static uint[] Pixels(ScreenPainter painter, int width, int height, ScreenRect what)
    {
        var all = new uint[what.Width * what.Height];
        var bytes = new byte[painter.Stride * height];
        System.Runtime.InteropServices.Marshal.Copy(painter.Pixels, bytes, 0, bytes.Length);
        for (int y = 0; y < what.Height; y++) Buffer.BlockCopy(bytes, (y + what.Y) * painter.Stride + what.X * 4, all, y * what.Width * 4, what.Width * 4);
        return all;
    }

    /// <summary>Goes through the pages in a mixed order, with the ring turning
    /// between them, and holds each against the same page from a painter that
    /// drew nothing before. What the painter says is new must also be all that
    /// is.</summary>
    static string Over(List<(string Name, ScreenPage Page)> pages, int width, int height)
    {
        using var painter = new ScreenPainter(width, height);
        var random = new Random(width * height);
        var seen = new uint[width * height];                           // what the display would have
        long now = 0;
        for (int i = 0; i < 40; i++)
        {
            var (name, page) = random.Next(8) == 0 ? ("nothing", null) : pages[random.Next(pages.Count)];
            for (int turn = 0; turn < 3; turn++, now += 170)
            {
                var (changed, shown) = painter.Paint(page, now);
                if (page == null)
                {
                    if (!changed.Empty || !shown.Empty) return "nothing to be seen, and something is shown";
                    break;
                }
                if (turn == 2 && !page.Busy && !changed.Empty) return $"{name} was drawn again without a reason";
                if (turn == 2 && page.Busy && (changed.Empty || changed.Width > width / 5)) return $"the ring of {name} changed {changed}";
                var part = Pixels(painter, width, height, changed);
                for (int y = 0; y < changed.Height; y++) Array.Copy(part, y * changed.Width, seen, (y + changed.Y) * width + changed.X, changed.Width);
                using var alone = new ScreenPainter(width, height);
                alone.Paint(page, now);
                var wanted = Pixels(alone, width, height, shown);
                int apart = 0, most = 0;
                ScreenRect where = default;
                for (int y = 0; y < shown.Height; y++)
                    for (int x = 0; x < shown.Width; x++)
                    {
                        uint a = wanted[y * shown.Width + x], b = seen[(y + shown.Y) * width + x + shown.X];
                        if (a == b) continue;
                        apart++;
                        where = where.With(new(x + shown.X, y + shown.Y, 1, 1));
                        for (int bit = 0; bit < 32; bit += 8) most = Math.Max(most, Math.Abs((int)(a >> bit & 255) - (int)(b >> bit & 255)));
                    }
                if (apart > 0) return $"{name}, drawing {i}, turn {turn}: {apart} pixels differ by up to {most} in {where}, new was {changed}";
            }
        }
        return null;
    }

    /// <summary>What a small change costs.</summary>
    static void Changes(List<(string Name, ScreenPage Page)> pages)
    {
        ScreenPage Of(string name) => pages.First(p => p.Name == name).Page;
        using var painter = new ScreenPainter(1920, 1080);
        ScreenRect Next(ScreenPage page) => painter.Paint(page, 0).Changed;
        var first = Of("first");
        Is("the first drawing is the whole display", Next(first) == new ScreenRect(0, 0, 1920, 1080));
        var moved = Next(first with { Picked = first.Rows[1].Id });
        Is("the pick moves: two rows are new", moved.Width < 1100 && moved.Height is > 150 and < 200, moved.ToString());
        Next(Of("waiting"));
        var clock = Next(Of("waiting") with { Line = Of("waiting").Line.Replace("0:42", "0:41") });
        Is("a second passes: one line is new", clock.Height is > 20 and < 90, clock + " " + Of("waiting").Line);
        Next(Of("menu"));
        var menu = painter.Paint(Of("menu") with { Picked = "sound" }, 0);
        Is("the menu leaves the picture alone", menu.Shown.X > 1920 * 0.6 && menu.Shown.Height < 1000 && menu.Changed.Width < 600, menu.ToString());
    }

    /// <summary>Reads the code for a phone's camera back out of the
    /// drawing.</summary>
    static void Codes(List<(string Name, ScreenPage Page)> pages)
    {
        foreach (var (width, height) in Sizes)
        foreach (string name in new[] { "first-none", "first-code" })
        {
            var page = pages.First(p => p.Name == name).Page;
            string link = page.Address + (page.Code.Length > 0 ? "?code=" + page.Code : "");
            using var painter = new ScreenPainter(width, height);
            painter.Paint(page, 0);
            var place = painter.Parts.FirstOrDefault(p => p.What is string s && s == link).Place;
            place = new(place.X + 1, place.Y + 1, place.Width - 2, place.Height - 2);
            var dark = QrCode.Encode(link);
            int count = dark.GetLength(0) + 8, module = place.Width / count, wrong = 0;
            if (module < 3 || module * count != place.Width || place.Width != place.Height)
            {
                Is($"{width}x{height}: the code for a camera on {name}", false, $"{place}, {count} modules");
                continue;
            }
            var pixels = Pixels(painter, width, height, place);
            for (int y = 0; y < count; y++)
                for (int x = 0; x < count; x++)
                {
                    uint at = pixels[(y * module + module / 2) * place.Width + x * module + module / 2];
                    bool ink = x >= 4 && y >= 4 && x < count - 4 && y < count - 4 && dark[x - 4, y - 4];
                    if (at != (ink ? 0xFF000000u : 0xFFFFFFFFu)) wrong++;
                }
            Is($"{width}x{height}: the code for a camera on {name}, {module} pixels a module", wrong <= 4, wrong + " modules are wrong");
        }
    }

    /// <summary>Writes each page as it would be seen, over a picture where one
    /// shows through.</summary>
    internal static int Write(string folder, List<(string Name, ScreenPage Page)> pages, int sizes = int.MaxValue)
    {
        Directory.CreateDirectory(folder);
        foreach (var (width, height) in Sizes.Take(sizes))
            foreach (var (name, page) in pages)
            {
                using var painter = new ScreenPainter(width, height);
                var shown = painter.Paint(page, 0).Shown;
                using var seen = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
                using var canvas = new SKCanvas(seen);
                using (var sky = SKShader.CreateLinearGradient(new(0, 0), new(width, height), [new SKColor(0x2A, 0x6F, 0xB8), new SKColor(0xE8, 0xB0, 0x60), new SKColor(0x30, 0x70, 0x40)], SKShaderTileMode.Clamp))
                using (var paint = new SKPaint { Shader = sky })
                    if (page.Ground == ScreenGround.Full) canvas.Clear(SKColors.Black);
                    else canvas.DrawRect(0, 0, width, height, paint);
                using var drawing = SKImage.FromPixels(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul), painter.Pixels, painter.Stride);
                var part = new SKRect(shown.X, shown.Y, shown.X + shown.Width, shown.Y + shown.Height);
                canvas.DrawImage(drawing, part, part);
                using var data = seen.Encode(SKEncodedImageFormat.Png, 100);
                File.WriteAllBytes(Path.Combine(folder, $"{width}x{height}-{name}.png"), data.ToArray());
            }
        Console.WriteLine($"{pages.Count * Math.Min(sizes, Sizes.Length)} pictures in {folder}");
        return 0;
    }
}
