// CoreCheck --cross: PadForge's crosshairs and Screen Overlays on the box's own
// display (model/shims/BoxOverlays.cs and model/screen/DesktopLayers.cs). It
// needs no display: it reads the drawing that would go to one. With a folder's
// name it writes pictures there to look at.
using System.Globalization;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;
using BoxModel;
using PadForge.Common.Crosshairs;
using PadForge.Common.Input;
using PadForge.Common.Input.KeyboardScreens;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;
using SkiaSharp;

static partial class CrossCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds, string but = "not so") => Is(what, holds ? "so" : but, "so");

    static void Is(string what, uint got, uint wanted) => Is(what, got.ToString("X8"), wanted.ToString("X8"));

    internal static int Run(string[] args)
    {
        CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = CultureInfo.InvariantCulture;
        s_folder = args.Length > 1 ? args[1] : null;
        if (s_folder != null) Directory.CreateDirectory(s_folder);
        OverlayDesktop.Wire();
        Shapes();
        Looks();
        Places();
        Pictures();
        ALongName();
        Beats();
        Moves();
        Running();
        Console.WriteLine(s_failed == 0 ? "all of it holds" : s_failed + " did not hold");
        return s_failed == 0 ? 0 : 1;
    }

    static string s_folder;

    /// <summary>Runs what was put off to the dispatcher.</summary>
    static void Settle() { while (Dispatcher.CurrentDispatcher.RunPending() > 0) { } }

    // ----- the display -----------------------------------------------------

    /// <summary>A display without one: the drawing as StreamClient makes it, and
    /// what the display would show of it.</summary>
    sealed class Tv : IDisposable
    {
        internal readonly int Width, Height;
        readonly StreamHost _host = new(() => null, _ => { });
        ScreenStack _stack;
        // A PC's picture fills the display unless a check says otherwise.
        internal readonly ScreenRect Whole;
        internal ScreenRect Pc, Changed, Shown;
        internal int Woken;
        internal uint[] Seen;

        internal Tv(int width = 1920, int height = 1080)
        {
            (Width, Height, Seen) = (width, height, new uint[width * height]);
            Pc = Whole = new(0, 0, width, height);
            On();
        }

        internal void On()
        {
            ((IStreamHost)_host).Sees(new ScreenDisplay { Socket = "HDMI-1", Name = "TV", Width = Width, Height = Height, CanvasWidth = Width, CanvasHeight = Height });
            _stack ??= new ScreenStack(Width, Height, _host.NewLayers(() => Woken++));
            Settle();
        }

        internal void Off()
        {
            ((IStreamHost)_host).Sees(null);
            _stack?.Dispose();
            _stack = null;
            Settle();
        }

        /// <summary>Paints as the display's thread does, twice, since what it
        /// learns first may move a window.</summary>
        internal Tv Paint(ScreenPage page = null)
        {
            _stack.Paint(page, Pc, 0);
            Settle();
            (Changed, Shown) = _stack.Paint(page, Pc, 0);
            var bytes = new byte[_stack.Stride * Height];
            Marshal.Copy(_stack.Pixels, bytes, 0, bytes.Length);
            for (int y = 0; y < Height; y++) Buffer.BlockCopy(bytes, y * _stack.Stride, Seen, y * Width * 4, Width * 4);
            return this;
        }

        /// <summary>What a paint changes when something happened before
        /// it.</summary>
        internal ScreenRect Next(ScreenPage page = null)
        {
            Settle();
            return _stack.Paint(page, Pc, 0).Changed;
        }

        internal uint At(int x, int y) => Seen[y * Width + x];

        /// <summary>The smallest rectangle around all that is drawn.</summary>
        internal string Drawn()
        {
            int left = Width, top = Height, right = -1, bottom = -1;
            for (int y = 0; y < Height; y++)
                for (int x = 0; x < Width; x++)
                    if (Seen[y * Width + x] != 0) (left, top, right, bottom) = (Math.Min(left, x), Math.Min(top, y), Math.Max(right, x), Math.Max(bottom, y));
            return right < 0 ? "nothing" : $"{left},{top} to {right + 1},{bottom + 1}";
        }

        internal HashSet<uint> Colors() => [.. Seen];

        public void Dispose() => Off();
    }

    /// <summary>Writes a part of the display, enlarged, over a gray
    /// ground.</summary>
    static void Write(string name, Tv tv, ScreenRect part, int by = 1)
    {
        if (s_folder == null) return;
        using var bitmap = new SKBitmap(new SKImageInfo(part.Width * by, part.Height * by, SKColorType.Bgra8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(bitmap);
        canvas.Clear(new SKColor(0x70, 0x80, 0x90));
        var handle = GCHandle.Alloc(tv.Seen, GCHandleType.Pinned);
        using (var all = SKImage.FromPixels(new SKImageInfo(tv.Width, tv.Height, SKColorType.Bgra8888, SKAlphaType.Premul), handle.AddrOfPinnedObject()))
            canvas.DrawImage(all, new SKRect(part.X, part.Y, part.X + part.Width, part.Y + part.Height), new SKRect(0, 0, part.Width * by, part.Height * by), new SKSamplingOptions(SKFilterMode.Nearest));
        handle.Free();
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        File.WriteAllBytes(Path.Combine(s_folder, name + ".png"), data.ToArray());
    }

    // ----- the crosshairs --------------------------------------------------

    const uint Clear = 0, Green = 0xFF2EFA2E, Black = 0xFF000000;

    static string Around(CrosshairData look)
    {
        var b = CrosshairShape.Of(look).Bounds;
        return FormattableString.Invariant($"{b.Left:0.##},{b.Top:0.##} to {b.Right:0.##},{b.Bottom:0.##}");
    }

    static void Shapes()
    {
        Is("a cross reaches as far as its arms and its outline", Around(new()), "-16,-16 to 16,16");
        Is("a cross without its outline", Around(new() { Outline = false }), "-15,-15 to 15,15");
        Is("a T has no top arm", Around(new() { Outline = false, TShape = true }), "-15,-1 to 15,15");
        Is("a ring is as wide as its line", Around(new() { Style = CrosshairStyle.Circle, Outline = false }), "-13,-13 to 13,13");
        Is("a square stands on its corner, and its corners are sharp", Around(new() { Style = CrosshairStyle.Circle, Sides = 4, Outline = false }), "-13.41,-13.41 to 13.41,13.41");
        Is("a dot", Around(new() { Style = CrosshairStyle.Dot, DotSize = 9, OutlineThickness = 2 }), "-6.5,-6.5 to 6.5,6.5");
        Is("a turned cross", Around(new() { Outline = false, Rotation = 45 }), "-11.31,-11.31 to 11.31,11.31");
        Is("a picture", Around(new() { Style = CrosshairStyle.Image, ImageWidth = 64, ImageHeight = 32, Rotation = 90 }), "-16,-32 to 16,32");
    }

    /// <summary>A crosshair as PadForge keeps one: its window, its look and its
    /// switch. PadForge brings the window into line when it hears of a
    /// display.</summary>
    sealed class Mark
    {
        internal readonly CrosshairOverlay Window = new("Crosshair 1");
        internal int Heard;
        CrosshairData _look;
        bool _on;

        internal Mark(CrosshairData look)
        {
            Window.ShownOrHiddenByDisplays += () => { Heard++; Sync(); };
            Show(look);
        }

        internal string State => Window.IsVisible ? "up" : "down";
        internal void Show(CrosshairData look) { (_look, _on) = (look, true); Sync(); }
        internal void Hide() { _on = false; Sync(); }
        internal void Close() => Window.Close();

        void Sync()
        {
            if (_on) Window.ShowLook(_look);
            else if (Window.IsVisible) Window.Hide();
        }
    }

    static void Looks()
    {
        using var tv = new Tv();
        const int cx = 960, cy = 540;
        void Look(string name, CrosshairData look, params (int X, int Y, uint Color)[] wanted)
        {
            var mark = new Mark(look);
            tv.Paint();
            Write("crosshair-" + name, tv, new(cx - 40, cy - 40, 80, 80), 6);
            string got = string.Join(" ", wanted.Select(w => $"{w.X},{w.Y}={tv.At(cx + w.X, cy + w.Y):X8}"));
            Is("crosshair, " + name, got, string.Join(" ", wanted.Select(w => $"{w.X},{w.Y}={w.Color:X8}")));
            mark.Close();
        }

        string[] Rows(CrosshairData look, int half)
        {
            var mark = new Mark(look);
            tv.Paint();
            mark.Close();
            return [.. Enumerable.Range(-half, half * 2).Select(y => string.Concat(Enumerable.Range(-half, half * 2).Select(x => tv.At(cx + x, cy + y) switch
            {
                Clear => '.', Green => 'o', Black => '#', _ => '?',
            })))];
        }
        static string Mirrored(string[] rows) => string.Join("\n", rows.Select(r => string.Concat(r.Reverse())));

        foreach (var (name, look, most, pixels) in s_windows)
        {
            string drawn = string.Join("\n", Rows(look, pixels.IndexOf('\n') / 2));
            int apart = drawn.Zip(pixels).Count(p => p.First != p.Second);
            Is($"as WPF draws it on Windows, {name}, {apart} pixels apart", apart <= most && drawn.Length == pixels.Length, "\n" + drawn);
        }
        foreach (int radius in (int[])[3, 5, 7, 12, 30])
        {
            var ring = Rows(new() { Style = CrosshairStyle.Circle, Radius = radius, CenterDot = true }, 34);
            Is($"a ring of radius {radius} is the same on all sides", string.Join("\n", ring) == Mirrored(ring) && Mirrored(ring) == Mirrored([.. ring.Reverse()]));
        }
        var triangle = Rows(new() { Style = CrosshairStyle.Circle, Sides = 3, Radius = 10 }, 16);
        Is("a triangle is the same on both sides, and its outline has its points", $"{string.Join("\n", triangle) == Mirrored(triangle)} {triangle[22].Trim('.').Length}", "True 24");

        Look("cross", new(), (0, 0, Clear), (4, 0, Black), (5, 0, Green), (14, -1, Green), (15, 0, Black), (16, 0, Clear), (5, -2, Black), (5, 1, Black), (0, -6, Green), (0, 6, Green), (-6, 0, Green));
        Look("T with a dot", new() { TShape = true, CenterDot = true }, (0, 0, Green), (-1, -1, Green), (1, 0, Black), (0, -6, Clear), (0, 6, Green));
        Look("a gap below nothing", new() { Gap = -3, Length = 6, Outline = false }, (0, 0, Green), (3, 0, Green), (4, 0, Clear));
        Look("ring", new() { Style = CrosshairStyle.Circle, CenterDot = true }, (0, 0, Green), (12, 0, Green), (0, -12, Green), (8, 0, Clear), (13, 0, Black), (15, 0, Clear));
        Look("six sides", new() { Style = CrosshairStyle.Circle, Sides = 6, Radius = 20, Thickness = 4, Outline = false }, (0, -20, Green), (0, 19, Green), (17, 0, Green), (20, 0, Clear), (0, 0, Clear));
        Look("dot", new() { Style = CrosshairStyle.Dot, DotSize = 20, ColorR = 255, ColorG = 0, ColorB = 0 }, (0, 0, 0xFFFF0000), (9, 0, 0xFFFF0000), (10, 0, Black), (12, 0, Clear));
        // The fill lies on the outline, and at half its strength neither shows
        // the other through.
        Look("half as strong", new() { Opacity = 0.5 }, (5, 0, 0x80177D17), (4, 0, 0x80000000), (0, 0, Clear));
        Look("turned", new() { Rotation = 45, SmoothEdges = true, Thickness = 4, Length = 20 }, (0, 0, Clear), (12, 12, Green), (12, -12, Green), (15, 0, Clear));

        var turned = new CrosshairData { Rotation = 30, Length = 20, Thickness = 3 };
        var sharp = new Mark(turned);
        Is("without smooth edges there are two colors", string.Join(" ", tv.Paint().Colors().Select(c => c.ToString("X8")).Order()), "00000000 FF000000 FF2EFA2E");
        Write("crosshair-turned-sharp", tv, new(cx - 40, cy - 40, 80, 80), 6);
        sharp.Close();
        var smooth = new Mark(new() { Rotation = 30, Length = 20, Thickness = 3, SmoothEdges = true });
        Is("with them there are many", tv.Paint().Colors().Count > 20);
        smooth.Close();
        Is("a crosshair that closes is gone", tv.Paint().Drawn(), "nothing");
    }

    static void Places()
    {
        using var tv = new Tv();
        var plain = new CrosshairData { Outline = false };
        var mark = new Mark(plain);
        Is("it marks the center of a PC's picture", tv.Paint().Drawn(), "945,525 to 975,555");
        Is("nothing is drawn anew while nothing changes", tv.Next().Empty);

        tv.Pc = new(240, 0, 1441, 1080);
        Is("and of one that is narrower than the display", tv.Paint().Drawn(), "946,525 to 976,555");
        Is("the center of an odd width is the pixel after it", CrosshairPlace.Center(new(240, 0, 1441, 1080), 0, 0).ToString(), "(961, 540)");
        mark.Show(new() { Outline = false, OffsetX = -10.5, OffsetY = 20.5 });
        Is("an offset counts whole pixels", tv.Paint().Drawn(), "935,545 to 965,575");
        mark.Show(new() { Outline = false, OffsetX = 720 });
        Is("it is cut to the picture", tv.Paint().Drawn(), "1666,525 to 1681,555");
        mark.Show(new() { Outline = false, OffsetX = 4000 });
        Is("beside its display nothing of it is up", mark.State + ", " + tv.Paint().Drawn(), "down, nothing");
        mark.Show(plain);
        tv.Pc = tv.Whole;
        Is("another picture has another center", tv.Paint().Drawn(), "945,525 to 975,555");

        mark.Heard = 0;
        tv.Off();
        Is("the display goes: it is off its display, and its card hears of it", $"{mark.State} {mark.Heard}", "down 1");
        tv.On();
        Is("the display comes back: it is up, and its card hears of it", $"{mark.State} {mark.Heard}", "up 2");
        Is("and it is drawn again", tv.Paint().Drawn(), "945,525 to 975,555");

        // Ten of them, each in its place. A change of one leaves the others.
        var ten = Enumerable.Range(0, 9).Select(i => new Mark(new() { Outline = false, OffsetX = -800 + i * 100, OffsetY = 300 })).ToArray();
        tv.Paint();
        ten[8].Show(new() { Outline = false, OffsetX = 0, OffsetY = 300, ColorR = 255 });
        Is("ten crosshairs: a change of one draws its own place anew", tv.Next(), new ScreenRect(944, 824, 32, 32));
        int woken = tv.Woken;
        ten[8].Show(new() { Outline = false, OffsetX = 0, OffsetY = 300, ColorB = 255 });
        Is("a change wakes the display's thread", tv.Woken > woken);
        mark.Hide();
        Is("one is turned off and the others stay", tv.Paint().Drawn(), "145,825 to 975,855");
        tv.Pc = new(240, 0, 1440, 1080);
        Is("beside a PC's picture there is none", tv.Paint().Drawn(), "245,825 to 975,855");
        tv.Pc = tv.Whole;
        woken = tv.Woken;
        Is("another picture: those come back that are on", tv.Paint().Drawn(), "145,825 to 975,855");
        Is("and one that is off was not up for a moment", tv.Woken - woken, 9);
        mark.Show(plain);
        mark.Close();
        tv.Off();
        tv.On();
        Is("a closed window does not come back with the display", tv.Paint().Drawn(), "145,825 to 975,855");
        foreach (var one in ten) one.Close();

        // The display's own pages have no game to aim at.
        var page = new ScreenPage("words", ScreenGround.Full, "Settings") { Line = "A line" };
        tv.Paint(page);
        var under = tv.At(966, 540);
        var over = new Mark(new());
        Is("over a page that covers the picture it does not show", tv.Paint(page).At(966, 540), under);
        tv.Pc = default;
        Is("nor without a picture", tv.Paint(page).At(966, 540), under);
        woken = tv.Woken;
        OverlayDesktop.CrosshairsPage.Says(true);
        Is("somebody opens its page in the browser, and the display looks again", tv.Woken > woken);
        Is("then it lies over the page", tv.Paint(page).At(966, 540), Green);
        Is("and over nothing at all", tv.Paint().Drawn(), "944,524 to 976,556");
        OverlayDesktop.CrosshairsPage.Says(false);
        Is("without its page the display's page is whole again", tv.Paint(page).At(966, 540), under);
        OverlayDesktop.CrosshairsPage.Says(true, "one");
        OverlayDesktop.CrosshairsPage.Says(true, "two");
        OverlayDesktop.CrosshairsPage.Says(false, "one");
        Is("two browsers have it open and one closes it, and it stays", tv.Paint(page).At(966, 540), Green);
        woken = tv.Woken;
        OverlayDesktop.CrosshairsPage.Says(false, "two");
        Is("the other closes it too, and the display looks again", tv.Woken > woken);
        Is("and the display's page is whole", tv.Paint(page).At(966, 540), under);
        over.Close();
    }

    static void Is(string what, ScreenRect got, ScreenRect wanted) => Is(what, got.ToString(), wanted.ToString());

    /// <summary>A picture whose left half is red and whose right half is blue,
    /// with a clear corner at the top left.</summary>
    static string Picture(string name, int width, int height)
    {
        string file = Path.Combine(Path.GetTempPath(), "crosscheck-" + Environment.ProcessId + "-" + name);
        using var bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Unpremul));
        for (int y = 0; y < height; y++)
            for (int x = 0; x < width; x++)
                bitmap.SetPixel(x, y, x < width / 4 && y < height / 4 ? SKColors.Transparent : x < width / 2 ? SKColors.Red : SKColors.Blue);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        File.WriteAllBytes(file, data.ToArray());
        return file;
    }

    static void Pictures()
    {
        using var tv = new Tv();
        string file = Picture("two.png", 8, 8);
        var look = new CrosshairData { Style = CrosshairStyle.Image, ImagePath = file, ImageWidth = 64, ImageHeight = 32 };
        var mark = new Mark(look);
        tv.Paint();
        Write("crosshair-picture", tv, new(920, 500, 80, 80), 6);
        Is("a picture is stretched to its size", tv.Drawn(), "928,524 to 992,556");
        Is("its clear parts stay clear", $"{tv.At(929, 525):X8} {tv.At(945, 525):X8} {tv.At(930, 540):X8} {tv.At(970, 540):X8}", "00000000 FFFF0000 FFFF0000 FF0000FF");
        Is("without smooth edges its pixels stay square", tv.Colors().Count, 3);
        mark.Show(new() { Style = CrosshairStyle.Image, ImagePath = file, ImageWidth = 64, ImageHeight = 32, SmoothEdges = true });
        Is("with them its colors blend", tv.Paint().Colors().Count > 3);

        // The file is written anew, and the same look reads it again.
        mark.Show(look);
        tv.Paint();
        using (var white = new SKBitmap(new SKImageInfo(8, 8, SKColorType.Bgra8888, SKAlphaType.Premul)))
        {
            white.Erase(SKColors.White);
            using var data = white.Encode(SKEncodedImageFormat.Png, 100);
            File.WriteAllBytes(file, data.ToArray());
            File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddSeconds(5));
        }
        mark.Show(look);
        Is("a picture that is written anew is drawn anew", tv.Paint().At(930, 540), 0xFFFFFFFF);
        File.Delete(file);
        mark.Show(look);
        Is("without its picture it is down", mark.State, "down");
        mark.Close();
        Files();
    }

    /// <summary>The kinds of file the picker offers beside a PNG: TIFF files
    /// from Windows, and icons made here.</summary>
    static void Files()
    {
        string file = Path.Combine(Path.GetTempPath(), "crosscheck-" + Environment.ProcessId + ".pic");
        string Read(byte[] bytes)
        {
            File.WriteAllBytes(file, bytes);
            // The cache goes by the file's time.
            File.SetLastWriteTimeUtc(file, s_written = s_written.AddSeconds(5));
            var picture = CrosshairPictures.Load(file);
            if (picture == null) return "none";
            var whole = new System.Windows.Media.Imaging.FormatConvertedBitmap(picture, System.Windows.Media.PixelFormats.Bgra32, null, 0);
            var pixels = new byte[whole.PixelWidth * whole.PixelHeight * 4];
            whole.CopyPixels(pixels, whole.PixelWidth * 4, 0);
            return $"{whole.PixelWidth}x{whole.PixelHeight} {Convert.ToHexString(pixels)}";
        }
        foreach (var (kind, tiff, pixels) in s_tiffs)
            Is("a TIFF reads as on Windows: " + kind, Read(Convert.FromBase64String(tiff)), "5x3 " + pixels);
        var cut = Convert.FromBase64String(s_tiffs[0].File);
        Is("a TIFF that is cut off is no picture", Read(cut[..^20]), "none");

        // Files that are small and ask for a lot of work or memory.
        static byte[] Tiff(int length, params (short Tag, short Type, int Count, int Value)[] entries)
        {
            var tiff = new byte[length];
            (tiff[0], tiff[1], tiff[2], tiff[4]) = ((byte)'I', (byte)'I', 42, 8);
            BitConverter.TryWriteBytes(tiff.AsSpan(8), (short)entries.Length);
            for (int i = 0; i < entries.Length; i++)
            {
                var entry = tiff.AsSpan(10 + 12 * i);
                BitConverter.TryWriteBytes(entry, entries[i].Tag);
                BitConverter.TryWriteBytes(entry[2..], entries[i].Type);
                BitConverter.TryWriteBytes(entry[4..], entries[i].Count);
                BitConverter.TryWriteBytes(entry[8..], entries[i].Value);
            }
            return tiff;
        }
        const short Bytes = 1, Short = 3, Long = 4;
        // Tiles that all begin at one block, packed by Deflate.
        static byte[] Tiled(int length, short wide, short high, int tileWide, int tileHigh)
        {
            int tiles = (wide + tileWide - 1) / tileWide * ((high + tileHigh - 1) / tileHigh), list = 256, at = list + 4 * tiles;
            var tiff = Tiff(length, (256, Short, 1, wide), (257, Short, 1, high), (258, Short, 1, 16), (259, Short, 1, 8), (262, Short, 1, 2),
                (277, Short, 1, 4), (322, Long, 1, tileWide), (323, Long, 1, tileHigh), (324, Long, tiles, tiles == 1 ? at : list));
            for (int i = 0; i < tiles && tiles > 1; i++) BitConverter.TryWriteBytes(tiff.AsSpan(list + 4 * i), at);
            var packed = new System.IO.MemoryStream(tiff, at, length - at);
            using (var pack = new System.IO.Compression.ZLibStream(packed, System.IO.Compression.CompressionLevel.SmallestSize, leaveOpen: true))
                pack.Write(new byte[tileWide * Math.Min(tileHigh, high) * 8]);
            return tiff;
        }
        void Cheap(string what, byte[] tiff, bool picture = false)
        {
            long before = GC.GetTotalAllocatedBytes();
            Is(what + (picture ? " is a picture" : " is no picture"), Read(tiff) != "none" == picture);
            long took = GC.GetTotalAllocatedBytes() - before;
            Is(what + " costs little", took < 200 << 20, (took >> 20) + " MB");
        }
        Cheap("a TIFF that lists its bytes 500 times", Tiff(1 << 20, Enumerable.Repeat((Tag: (short)273, Type: Bytes, Count: 1 << 20, Value: 0), 500).ToArray()));
        Cheap("a TIFF of a narrow picture in vast tiles", Tiff(4096, (256, Short, 1, 1), (257, Short, 1, 4000), (258, Short, 1, 16), (262, Short, 1, 2),
            (277, Short, 1, 4), (322, Long, 1, 65536), (323, Long, 1, 65536), (324, Long, 1, 8)));
        Cheap("a TIFF of a narrow picture in one vast tile", Tiled(1 << 20, 1, 1024, 65536, 65536));
        Cheap("a TIFF of a narrow picture in many wide tiles", Tiled(1 << 16, 1, 4096, 65536, 16));
        Cheap("a TIFF of tiles that each run to its end", Tiled(1 << 20, 64, 64, 1, 1), picture: true);
        Cheap("a TIFF of a large picture in tiles four times as wide", Tiled(1 << 21, 8192, 4096, 32768, 4096));
        // Tiles of one pixel each, all the same three bytes: a gray value
        // packed by LZW.
        static byte[] Specks(short side)
        {
            var tiff = Tiff(side * side + 256, (256, Short, 1, side), (257, Short, 1, side), (258, Short, 1, 8), (259, Short, 1, 5), (262, Short, 1, 1),
                (277, Short, 1, 1), (322, Long, 1, 1), (323, Long, 1, 1), (324, Bytes, side * side, 256));
            (tiff[200], tiff[201], tiff[202]) = (0x80, 0x15, 0x01);
            tiff.AsSpan(256).Fill(200);
            return tiff;
        }
        Cheap("a TIFF of a million tiles", Specks(1024));
        Cheap("a TIFF of a quarter of a million tiles", Specks(512), picture: true);
        Cheap("a TIFF of three long lists", Tiff(16 << 20, (273, Bytes, 16 << 20, 0), (279, Bytes, 16 << 20, 0), (320, Bytes, 16 << 20, 0)));

        // One pixel of red, green or blue makes a picture's place known.
        byte[] Dib(int side, short bits, byte[] pixels, bool clear)
        {
            var dib = new byte[40 + pixels.Length + 4 * side];
            BitConverter.TryWriteBytes(dib.AsSpan(0), 40);
            BitConverter.TryWriteBytes(dib.AsSpan(4), side);
            BitConverter.TryWriteBytes(dib.AsSpan(8), 2 * side);
            (dib[12], dib[14]) = (1, (byte)bits);
            pixels.CopyTo(dib, 40);
            // The mask: the picture's top row, which is stored last, is clear.
            if (clear) dib[^4] = 0xFF;
            return dib;
        }
        static byte[] Icon(params (int Side, byte[] Dib)[] of)
        {
            var icon = new MemoryStream();
            var w = new BinaryWriter(icon);
            w.Write((short)0); w.Write((short)1); w.Write((short)of.Length);
            int at = 6 + 16 * of.Length;
            foreach (var (side, dib) in of)
            {
                w.Write((byte)side); w.Write((byte)side); w.Write((short)0); w.Write((short)1);
                w.Write((short)dib[14]); w.Write(dib.Length); w.Write(at);
                at += dib.Length;
            }
            foreach (var (_, dib) in of) w.Write(dib);
            return icon.ToArray();
        }
        static byte[] Many(int count, params byte[] pixel)
        {
            var all = new byte[count * pixel.Length];
            for (int i = 0; i < all.Length; i++) all[i] = pixel[i % pixel.Length];
            return all;
        }
        static string All(int count, string pixel) => string.Concat(Enumerable.Repeat(pixel, count));
        var small = Dib(2, 32, Many(4, 255, 0, 0, 255), false);
        var fewer = Dib(4, 24, Many(16, 0, 255, 0), false);
        var more = Dib(4, 32, Many(16, 0, 0, 255, 128), false);
        Is("an icon gives its largest picture", Read(Icon((2, small), (4, more))), "4x4 " + All(16, "0000FF80"));
        Is("and of one size the one with the most colors", Read(Icon((4, fewer), (4, more), (2, small))), "4x4 " + All(16, "0000FF80"));
        Is("an icon with an empty alpha goes by its mask", Read(Icon((4, Dib(4, 32, Many(16, 0, 0, 255, 0), true)))),
            "4x4 " + All(4, "0000FF00") + All(12, "0000FFFF"));

        // A picture whose file ends too early fails where it is loaded, so the
        // card says so, and not where it is drawn.
        var bmp = new MemoryStream();
        var b = new BinaryWriter(bmp);
        b.Write((byte)'B'); b.Write((byte)'M'); b.Write(54 + 48); b.Write(0); b.Write(54);
        b.Write(40); b.Write(4); b.Write(4); b.Write((short)1); b.Write((short)24); b.Write(0); b.Write(48); b.Write(0L); b.Write(0L);
        b.Write(Many(16, 0, 255, 0));
        Is("a bitmap", Read(bmp.ToArray()), "4x4 " + All(16, "00FF00FF"));
        Is("one that is cut off is no picture", Read(bmp.ToArray()[..^20]), "none");
        Hostile(Read);
        File.Delete(file);
    }

    /// <summary>Files made to cost more than their size shows. Each one is
    /// read or refused where it is loaded, soon and in little memory.</summary>
    static void Hostile(Func<byte[], string> read)
    {
        void Costs(string what, byte[] bytes, string wanted)
        {
            string got;
            var clock = System.Diagnostics.Stopwatch.StartNew();
            long before = GC.GetAllocatedBytesForCurrentThread();
            try { got = read(bytes); }
            catch (Exception e) { got = "drawing it throws " + e.GetType().Name; }
            long millions = (GC.GetAllocatedBytesForCurrentThread() - before) / 1_000_000;
            Is(what, got.Length > 60 ? got[..60] : got, wanted);
            Is("  and soon", clock.Elapsed.TotalSeconds < 3, clock.Elapsed.TotalSeconds.ToString("0.0") + " seconds");
            Is("  and in little memory", millions < 100, millions + " MB");
        }

        // One pixel on a canvas of any size.
        static byte[] Frame(ushort width, ushort height) =>
            [0x2C, 0, 0, 0, 0, (byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8), 0, 2, 2, 0x44, 1, 0];
        static byte[] Gif(ushort width, ushort height) =>
        [
            .. "GIF89a"u8, (byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8), 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
            .. Frame(1, 1), 0x3B,
        ];
        Costs("a GIF", Gif(1, 1), "1x1 000000FF");
        Costs("a GIF whose canvas is too large is no picture", Gif(65535, 65535), "none");
        Costs("one whose second frame is too large keeps to its canvas", [.. Gif(1, 1)[..^1], .. Frame(65535, 65535), 0x3B], "1x1 000000FF");

        // A TIFF of one directory. The data stands behind the header.
        static byte[] Tiff(byte[] data, int entries, Func<int, (int Tag, int Kind, uint Count, uint Value)> entry)
        {
            var file = new MemoryStream();
            var w = new BinaryWriter(file);
            w.Write("II"u8); w.Write((short)42); w.Write(8 + data.Length); w.Write(data);
            w.Write((ushort)entries);
            for (int i = 0; i < entries; i++)
            {
                var (tag, kind, count, value) = entry(i);
                w.Write((ushort)tag); w.Write((ushort)kind); w.Write(count); w.Write(value);
            }
            w.Write(0);
            return file.ToArray();
        }
        static byte[] Packed(int zeros)
        {
            var packed = new MemoryStream();
            using (var z = new System.IO.Compression.ZLibStream(packed, System.IO.Compression.CompressionLevel.SmallestSize)) z.Write(new byte[zeros]);
            return packed.ToArray();
        }
        static byte[] Of(byte[] data, params (int Tag, int Kind, uint Count, uint Value)[] entries) => Tiff(data, entries.Length, i => entries[i]);

        // Tiles that reach far past a narrow picture.
        const int tall = 2000, wide = 1 << 16;
        var tile = Packed(wide * tall);
        Costs("a TIFF whose tiles are too large is no picture", Of(tile, (256, 4, 1, 1), (257, 4, 1, tall), (258, 3, 1, 8), (259, 3, 1, 8), (262, 3, 1, 1),
            (322, 4, 1, wide), (323, 4, 1, tall), (324, 4, 1, 8), (325, 4, 1, (uint)tile.Length)), "none");

        // Thousands of entries that each name the whole file as their list.
        const int large = 1_000_000;
        Costs("a TIFF of endless lists is no picture", Tiff(new byte[large], 8000, i => (i % 2 == 0 ? 273 : 700, 1, large, 8)), "none");

        // Strips without a length, of which each may reach to the file's end.
        const int strips = 20_000;
        var strip = Packed(1);
        var starts = new byte[large];
        strip.CopyTo(starts, 0);
        for (int i = 0; i < strips; i++) BitConverter.TryWriteBytes(starts.AsSpan(100 + 4 * i), 8);
        Costs("a TIFF of many strips without lengths", Of(starts, (256, 4, 1, 1), (257, 4, 1, strips), (258, 3, 1, 8), (259, 3, 1, 8), (262, 3, 1, 1),
            (278, 4, 1, 1), (273, 4, strips, 108)), "1x20000 " + string.Concat(Enumerable.Repeat("000000FF", 7))[..52]);

        // The same with PackBits, whose code 0x80 stands for nothing.
        var idle = new byte[large];
        Array.Fill(idle, (byte)0x80);
        for (int i = 0; i < strips; i++) BitConverter.TryWriteBytes(idle.AsSpan(4 * i), 8 + 4 * strips);
        Costs("a TIFF of strips that hold nothing is no picture", Of(idle, (256, 4, 1, 1), (257, 4, 1, strips), (258, 3, 1, 8), (259, 3, 1, 32773), (262, 3, 1, 1),
            (278, 4, 1, 1), (273, 4, strips, 8)), "none");
        (idle[^2], idle[^1]) = (0, 0);
        Costs("nor is one whose strips begin after a long nothing", Of(idle, (256, 4, 1, 1), (257, 4, 1, strips), (258, 3, 1, 8), (259, 3, 1, 32773), (262, 3, 1, 1),
            (278, 4, 1, 1), (273, 4, strips, 8)), "none");

        // A list of bytes, which all name the same strip.
        static byte[] Same(byte[] one, int strips) => [.. one, .. Enumerable.Repeat((byte)8, strips)];
        static byte[] Rows(byte[] one, uint packing, int strips) => Of(Same(one, strips), (256, 4, 1, 1), (257, 4, 1, (uint)strips), (258, 3, 1, 8), (259, 3, 1, packing),
            (262, 3, 1, 1), (278, 4, 1, 1), (273, 1, (uint)strips, 8 + (uint)one.Length));
        foreach (var (name, packing, one) in new[] { ("Deflate", 8u, strip), ("LZW", 5u, new byte[2]) })
        {
            Costs("a TIFF of a million strips is no picture, " + name, Rows(one, packing, large), "none");
            Costs("one of 100,000 is, " + name, Rows(one, packing, 100_000), "1x100000 " + string.Concat(Enumerable.Repeat("000000FF", 7))[..51]);
        }

        // The last strip is as high as the others only on paper.
        static string Size(byte[] bytes)
        {
            string file = Path.Combine(Path.GetTempPath(), "crosscheck-" + Environment.ProcessId + ".large");
            File.WriteAllBytes(file, bytes);
            var picture = CrosshairPictures.Load(file);
            File.Delete(file);
            return picture == null ? "none" : picture.PixelWidth + "x" + picture.PixelHeight;
        }
        const int across = 8200, down = 4097, half = 4096;
        byte[] upper = Packed(across / 8 * half), last = Packed(across / 8);
        byte[] both = [.. upper, .. last, .. BitConverter.GetBytes(8), .. BitConverter.GetBytes(8 + upper.Length)];
        Is("a large TIFF whose last strip is short", Size(Of(both, (256, 4, 1, across), (257, 4, 1, down), (258, 3, 1, 1), (259, 3, 1, 8), (262, 3, 1, 1),
            (278, 4, 1, half), (273, 4, 2, (uint)(both.Length)))), across + "x" + down);

        // The most a column of tiles of 256 by 256 can reach past a picture.
        const int narrow = 257, tallest = 65535;
        byte[] square = Packed(256 * 256 / 8);
        byte[] squares = [.. square, .. Enumerable.Repeat((byte)8, 2 * 256)];
        Is("the tallest TIFF in tiles of 256, one pixel wider than a tile", Size(Of(squares, (256, 4, 1, narrow), (257, 4, 1, tallest), (258, 3, 1, 1), (259, 3, 1, 8),
            (262, 3, 1, 1), (322, 4, 1, 256), (323, 4, 1, 256), (324, 1, 2 * 256, 8 + (uint)square.Length))), narrow + "x" + tallest);

        // Each of the four planes has strips of its own.
        const int quarter = 1 << 18;
        foreach (var (name, packing, one) in new[] { ("Deflate", 8u, strip), ("LZW", 5u, new byte[2]) })
            Costs("a TIFF of a million strips in four planes, " + name, Of(Same(one, 4 * quarter), (256, 4, 1, 1), (257, 4, 1, quarter), (258, 3, 1, 8), (259, 3, 1, packing),
                (262, 3, 1, 2), (277, 3, 1, 4), (278, 4, 1, 1), (284, 3, 1, 2), (273, 1, 4 * quarter, 8 + (uint)one.Length)), "none");

        // A tile is packed whole, and its first row alone is in the picture.
        var noise = new byte[64 * 64];
        new Random(5).NextBytes(noise);
        var deflated = new MemoryStream();
        using (var z = new System.IO.Compression.ZLibStream(deflated, System.IO.Compression.CompressionLevel.SmallestSize)) z.Write(noise);
        var literal = new MemoryStream();
        foreach (var b in noise) { literal.WriteByte(0); literal.WriteByte(b); }
        var codes = new MemoryStream();
        {
            int held = 0, bits = 0;
            void Code(int c) { held = held << 9 | c; bits += 9; while (bits >= 8) { codes.WriteByte((byte)(held >> bits - 8)); bits -= 8; held &= (1 << bits) - 1; } }
            for (int i = 0; i < noise.Length; i++) { if (i % 100 == 0) Code(256); Code(noise[i]); }
            Code(257); Code(0);
        }
        foreach (var (name, packing, data) in new[] { ("Deflate", 8, deflated.ToArray()), ("PackBits", 32773, literal.ToArray()), ("LZW", 5, codes.ToArray()) })
            Costs("a tile cut to its first row, " + name, Of(data, (256, 4, 1, 2), (257, 4, 1, 1), (258, 3, 1, 8), (259, 3, 1, (uint)packing), (262, 3, 1, 1),
                (322, 4, 1, 64), (323, 4, 1, 64), (324, 4, 1, 8), (325, 4, 1, (uint)data.Length)), $"2x1 {noise[0]:X2}{noise[0]:X2}{noise[0]:X2}FF{noise[1]:X2}{noise[1]:X2}{noise[1]:X2}FF");

        // Directories that run in a ring.
        var note = new byte[3000];
        note[0] = 0x55;
        var ring = Of(note, (256, 4, 1, 1), (257, 4, 1, 1), (258, 3, 1, 8), (259, 3, 1, 1), (262, 3, 1, 1), (273, 4, 1, 8), (700, 1, 3000, 8));
        BitConverter.TryWriteBytes(ring.AsSpan(ring.Length - 4), 8 + note.Length);
        Costs("a TIFF whose directories run in a ring", ring, "1x1 555555FF");

        static byte[] Piece(ushort width, ushort height, params byte[] codes) =>
            [0x2C, 0, 0, 0, 0, (byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8), 0, 2, (byte)codes.Length, .. codes, 0];
        Costs("a GIF whose second frame is the largest", [.. Gif(2, 2)[..19], .. Piece(1, 1, 0x44, 1), .. Piece(2, 2, 0x4C, 0x12, 0x05), 0x3B], "2x2 FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF");
        // Windows keeps what decoded of a GIF, with the rest clear.
        Costs("one whose largest frame is cut off", [.. Gif(2, 2)[..19], .. Piece(1, 1, 0x44, 1), .. Piece(2, 2, 0x4C, 0x12, 0x05)[..^4]], "2x2 00000000000000000000000000000000");
        Costs("one whose smallest is", [.. Gif(2, 2)[..19], .. Piece(2, 2, 0x4C, 0x12, 0x05), .. Piece(1, 1, 0x44, 1)[..^3]], "2x2 FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF");
    }

    static DateTime s_written = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    static void Is(string what, int got, int wanted) => Is(what, got.ToString(), wanted.ToString());

    // ----- a name of any length ----------------------------------------------

    /// <summary>A profile's name can be as long as the file it comes from. An
    /// overlay and a keyboard's screen draw it at one size after another until it
    /// fits, on the thread that every page waits for.</summary>
    static void ALongName()
    {
        static string Times(string text, int characters) => string.Concat(Enumerable.Repeat(text, characters / text.Length));
        static void Soon(string what, Action draw, int most = 2000)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            draw();
            Is(what + " is drawn soon", clock.ElapsedMilliseconds < most, clock.ElapsedMilliseconds + " ms");
        }
        string pair = (char)0x5D0 + " ";
        foreach (var (what, name) in new[]
        {
            ("one word", Times("W", 200_000)), ("many words", Times("word ", 200_000)),
            ("lines from right to left", Times(Times(pair, 3_998) + "\r\n", 200_000)),
        })
        {
            var view = new ScreenOverlayContentView();
            view.Show(new(name));
            Soon("a name of 200,000 characters on an overlay, " + what + ",", () => OverlayDesktop.Render(view, 320, 240));
        }
        // The first is short enough that each of its lines is read as if it began the name.
        foreach (int characters in new[] { 298, 2_000 })
            Soon("a name of " + characters + " characters from right to left on a keyboard's screen", () => KeyboardScreenRenderer.RenderText(Times(pair, characters), KeyboardScreenKind.Strike7), 1000);
    }

    // ----- the page's word that it is there ----------------------------------

    /// <summary>The page says every few seconds that it shows, reads a member
    /// again and tells its list's width, all by itself. That is no press, so it
    /// neither moves the box to that browser's page nor makes that browser the
    /// last one somebody used.</summary>
    static void Beats()
    {
        static string Read(string command) => CoreHost.Reads("{\"op\":\"invoke\",\"command\":\"" + command + "\",\"arg\":\"Extras\"}").ToString();
        Is("a page that shows is no press", Read("Shown") + Read("OverlayPageOpen") + Read("PageHidden"), "(, True)(, True)(, True)");
        Is("one that reads a member again", CoreHost.Reads("{\"op\":\"reread\",\"id\":1,\"prop\":\"x\"}").ToString(), "(, True)");
        Is("one that tells its list's width", Read("ListHeadCells_SizeChanged"), "(, True)");
        Is("a page that is picked is one", Read("NavigateToTag"), "(Extras, False)");
        Is("and any other command", Read("Reset") + CoreHost.Reads("{}") + CoreHost.Reads("no message"), "(, False)(, False)(, False)");
    }

    /// <summary>A stick and a trigger that move reach the page thirty times a
    /// second, so only the members it draws go out (PageRoot.LeaveOutUnread).
    /// </summary>
    static void Moves()
    {
        var ids = new BoxModel.Channel.ObjectIds();
        var gw = new BoxModel.Channel.GraphWriter(ids);
        PageRoot.LeaveOutUnread(gw);
        var pad = new PadViewModel(0);
        var row = new MappingItem("Row", "ButtonA", MappingCategory.Buttons);
        var sent = new SortedSet<string>(StringComparer.Ordinal);
        using var page = new BoxModel.Channel.Connection(ids, gw, text =>
        {
            using var message = System.Text.Json.JsonDocument.Parse(text);
            if (!message.RootElement.TryGetProperty("id", out var id)) return;
            sent.Add(ids.Find(id.GetInt64()).GetType().Name + "." + message.RootElement.GetProperty("prop").GetString());
        }, _ => { });
        page.SendGraph((w, g) =>
        {
            w.WriteStartObject();
            w.WritePropertyName("pad");
            g.Write(w, pad, BoxModel.Channel.Policy.View, "pad");
            w.WritePropertyName("row");
            g.Write(w, row, BoxModel.Channel.Policy.View, "row");
            w.WriteEndObject();
        }, pad);
        page.Flush();
        sent.Clear();
        var moved = new PadForge.Engine.Gamepad { ThumbLX = 12000, ThumbLY = -9000, ThumbRX = 5000, ThumbRY = 7000, LeftTrigger = 20000, RightTrigger = 30000 };
        pad.UpdateDeviceState(moved);
        (pad.RawLeftTrigger, pad.RawRightTrigger) = (moved.LeftTrigger, moved.RightTrigger);
        row.LiveLevel = 0.5;
        page.Flush();
        Is("what goes out as the sticks and triggers of the picked device move", string.Join(" ", sent),
            "MappingItem.LiveBarLevel PadViewModel.DeviceLeftTrigger PadViewModel.DeviceRightTrigger " +
            "StickConfigItem.InDisplayX StickConfigItem.InDisplayY StickConfigItem.LiveInputX StickConfigItem.LiveInputY " +
            "StickConfigItem.LiveX StickConfigItem.LiveY StickConfigItem.OutDisplayX StickConfigItem.OutDisplayY " +
            "StickConfigItem.RawPosX StickConfigItem.RawPosY TriggerConfigItem.LiveInputForCurve TriggerConfigItem.LiveValue " +
            "TriggerConfigItem.OutDisplay TriggerConfigItem.RawDisplay TriggerConfigItem.RawNorm");
    }

    // ----- the running program ---------------------------------------------

    /// <summary>PadForge's own services turn both on and off, feed the
    /// overlays and hear of the display.</summary>
    static void Running()
    {
        string sdl = Environment.GetEnvironmentVariable("LD_LIBRARY_PATH")?.Split(':').Select(d => Path.Combine(d, "libSDL3.so.0")).FirstOrDefault(File.Exists);
        if (sdl == null)
        {
            Is("the running program", false, "no libSDL3.so.0 on LD_LIBRARY_PATH");
            return;
        }
        // Settings of its own, since those of a box may lie beside the program.
        string folder = Directory.CreateTempSubdirectory("crosscheck").FullName, winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        Environment.SetEnvironmentVariable(SettingsService.BenchSettingsFileVariable, Path.Combine(folder, "PadForge.xml"));
        // What the program says is shown when something does not hold.
        var said = new List<string>();
        int before = s_failed;
        // SDL wants a video driver, and reads the variable from the C library.
        setenv("SDL_VIDEO_DRIVER", "dummy", 1);
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, l => { lock (said) said.Add(l); }, _ => { });
        var core = new BoxCore(() => null, folder);
        using var tv = new Tv();
        tv.Off();
        string picture = Picture("zoomed.png", 16, 8);
        try
        {
            core.Create();
            core.Initialize();
            core.Pump(TimeSpan.FromSeconds(1));
            core.Start();
            core.Pump(TimeSpan.FromSeconds(1));
            Follow(core, tv, picture);
        }
        catch (Exception e) { Is("the running program", false, e.ToString()); }
        finally
        {
            core.Input.Stop();
            Is("the program stops, and both are gone", tv.Paint().Drawn(), "nothing");
            Environment.SetEnvironmentVariable(SettingsService.BenchSettingsFileVariable, null);
            Directory.Delete(folder, true);
            File.Delete(picture);
            lock (said) if (s_failed > before) foreach (string l in said.TakeLast(40)) Console.WriteLine("     | " + l);
        }
    }

    [DllImport("libc")]
    static extern int setenv(string name, string value, int overwrite);

    static void Follow(BoxCore core, Tv tv, string picture)
    {
        var dash = core.ViewModel.Dashboard;
        void Shows(int number, KeyboardScreenMode mode, Action<KeyboardScreenData> more = null)
        {
            string row = KeyboardScreenInfo.OverlayRow(number).ToString("D");
            var all = core.ViewModel.Settings.KeyboardScreens;
            all.RemoveAll(s => s.Device == row);
            var data = new KeyboardScreenData { Device = row, Mode = mode };
            more?.Invoke(data);
            all.Add(data);
        }
        void Turn(int ms = 400) => core.Pump(TimeSpan.FromMilliseconds(ms));

        var first = dash.ScreenOverlays[0];
        var mark = dash.Crosshairs[0];
        Shows(1, KeyboardScreenMode.Clock);
        first.Enabled = mark.Enabled = true;
        Turn();
        Is("without a display an overlay is stopped and a crosshair is off its display", $"{first.IsRunning} {mark.IsRunning} {mark.Problem}", "False False OffDisplay");
        tv.On();
        Turn();
        Is("with one both run", $"{first.IsRunning} {mark.IsRunning} {mark.Problem}", "True True None");
        mark.Enabled = false;
        Turn();
        Is("an overlay with no place is in the middle", tv.Paint().Drawn(), "800,420 to 1120,660");
        Is("a clock is white on black, at the overlay's strength", $"{tv.At(801, 421):X8} {tv.Seen.Contains(0xCCCCCCCCu)}", "CC000000 True");
        Is("the clock stands still between two minutes", tv.Next().Empty);
        first.Opacity = 1;
        Turn(100);
        Is("a new strength shows at once", tv.Paint().At(801, 421), Black);
        Is("it stays over the display's first page", tv.Paint(new ScreenPage(ScreenFlow.StartId, ScreenGround.Full, "PadForge")).At(801, 421), Black);
        Is("and makes way for the others", tv.Paint(new ScreenPage("settings", ScreenGround.Full, "Settings")).At(801, 421) != Black);

        (first.Left, first.Top, first.Width, first.Height) = (100, 50, 640, 160);
        Turn(100);
        Is("it goes where its card says", tv.Paint().Drawn(), "100,50 to 740,210");
        (first.Left, first.Top) = (1800, 1000);
        Turn(100);
        Is("over the display's edge it is cut", tv.Paint().Drawn(), "1800,1000 to 1920,1080");
        (first.Left, first.Top) = (5000, 1000);
        Turn(100);
        Is("a place beside the display brings it back to the middle", tv.Paint().Drawn(), "640,460 to 1280,620");
        first.ResetPositionCommand.Execute(null);
        Turn(100);
        Is("Reset Position keeps the middle as its place", $"{first.Left} {first.Top} {first.Width} {first.Height}", "640 460 640 160");
        (first.Left, first.Top) = (100, 50);

        // The second one shows the stopwatch, which is drawn once a second.
        dash.AddScreenOverlayCommand.Execute(null);
        var second = dash.ScreenOverlays[1];
        Shows(2, KeyboardScreenMode.Stopwatch);
        second.Enabled = true;
        KeyboardScreenService.RequestStopwatch(KeyboardScreenStopwatchAction.StartPause);
        Turn();
        // The first one's clock is drawn anew at each full minute, so the
        // three seconds stay clear of one, and count again when a slow
        // machine takes them into the next.
        int drawn, minute;
        ScreenRect where;
        do
        {
            while (DateTime.UtcNow.Second is >= 56 or < 2) Turn(200);
            minute = DateTime.UtcNow.Minute;
            tv.Paint();
            (drawn, where) = (0, default);
            for (var until = DateTime.UtcNow.AddSeconds(3); DateTime.UtcNow < until;)
            {
                Turn(50);
                var changed = tv.Next();
                if (changed.Empty) continue;
                drawn++;
                where = where.With(changed);
            }
        } while (DateTime.UtcNow.Minute != minute);
        Is("a stopwatch is drawn once a second, " + drawn + " times in 3 s", drawn is 2 or 3 or 4);
        Is("and only its own place is", where, new ScreenRect(832, 452, 320, 240));

        dash.AddScreenOverlayCommand.Execute(null);
        var third = dash.ScreenOverlays[2];
        Shows(3, KeyboardScreenMode.Picture, d => d.Picture = picture);
        (third.Left, third.Top, third.Width, third.Height, third.Opacity, third.Enabled) = (100, 700, 320, 320, 1, true);
        Turn();
        tv.Paint();
        Is("a picture fits its overlay, and nothing is drawn beside it", $"{tv.At(110, 790):X8} {tv.At(190, 860):X8} {tv.At(330, 860):X8} {tv.At(110, 770):X8}", "00000000 FFFF0000 FF0000FF 00000000");
        Shows(3, KeyboardScreenMode.Picture, d => (d.Picture, d.Zoom, d.PanX, d.PanY) = (picture, 400, 10, 2));
        Turn();
        tv.Paint();
        Is("zoomed and moved, its right half fills the overlay", $"{tv.At(101, 710):X8} {tv.At(418, 1010):X8}", "FF0000FF FF0000FF");

        // The page that places them is open.
        dash.AddScreenOverlayCommand.Execute(null);
        var fourth = dash.ScreenOverlays[3];
        (fourth.Left, fourth.Top, fourth.Enabled) = (1200, 60, true);
        dash.AddScreenOverlayCommand.Execute(null);
        var fifth = dash.ScreenOverlays[4];
        Shows(5, KeyboardScreenMode.Picture);
        (fifth.Left, fifth.Top, fifth.Width, fifth.Height, fifth.Enabled) = (1200, 700, 200, 120, true);
        Turn();
        Is("an overlay with nothing to show is not seen", tv.Paint().At(1200, 60), Clear);
        OverlayDesktop.OverlaysPage.Says(true);
        Turn(100);
        tv.Paint();
        Write("overlays", tv, new(0, 0, 1920, 1080));
        Is("while its page is open each has its outline", $"{tv.At(100, 50):X8} {tv.At(832, 452):X8} {tv.At(1200, 60):X8} {tv.At(1519, 299):X8}", "FFFF6B2C FFFF6B2C FFFF6B2C FFFF6B2C");
        OverlayDesktop.OverlaysPage.Says(false);
        Turn(100);
        Is("and without the page none has", $"{tv.Paint().At(1200, 60):X8} {tv.At(100, 50):X8}", "00000000 FF000000");

        // What else one can show, in the fifth. Each has to look like PadForge's
        // own drawing of the words, the picture or the color it should have.
        fifth.Opacity = 1;
        uint[] before = null;
        void Reads(string what, KeyboardScreenMode mode, ScreenOverlayContent wanted)
        {
            Shows(5, mode);
            var view = new ScreenOverlayContentView();
            view.Show(wanted);
            var pixels = new uint[200 * 120];
            OverlayDesktop.Render(view, 200, 120).CopyPixels(pixels, 200 * 4, 0);
            int apart = pixels.Length;
            for (int turn = 0; turn < 20 && apart > 0; turn++)      // a busy computer draws it later
            {
                Turn();
                tv.Paint();
                apart = Enumerable.Range(0, pixels.Length).Count(i => tv.At(1200 + i % 200, 700 + i / 200) != pixels[i]);
            }
            Write("mode-" + what.Replace(' ', '-'), tv, new(1200, 700, 200, 120), 3);
            Is("an overlay shows " + what, $"{apart} pixels apart, {(before != null && pixels.SequenceEqual(before) ? "as before" : "not as before")}", "0 pixels apart, not as before");
            before = pixels;
        }
        var profile = new ProfileData { Name = "Racing" };
        SettingsManager.Profiles.Add(profile);
        SettingsManager.ActiveProfileId = profile.Id;
        Reads("the profile's name", KeyboardScreenMode.ProfileName, new("Racing"));
        Reads("the profile's number", KeyboardScreenMode.ProfileNumber, new(SettingsManager.Profiles.Count.ToString()));
        Reads("the name of a profile without a picture", KeyboardScreenMode.ProfilePicture, new("Racing"));
        profile.KeyboardScreenPicture = picture;
        Reads("the profile's picture", KeyboardScreenMode.ProfilePicture, new(Picture: KeyboardScreenRenderer.LoadPicture(picture)));
        Reads("the play time", KeyboardScreenMode.PlayTime, new("0:00"));
        Reads("that no device is missing", KeyboardScreenMode.OfflineDevices, new("All connected"));
        // A wheel that is unplugged, and a pad with a lightbar.
        const int Slot = 3;
        var wheel = new UserDevice { InstanceGuid = Guid.NewGuid(), ProductName = "Wheel", DevicePath = "crosscheck-wheel" };
        var pad = new UserDevice { InstanceGuid = Guid.NewGuid(), ProductName = "Pad", DevicePath = "crosscheck-pad", IsOnline = true };
        pad.Device = new ProgramDevice(pad.InstanceGuid, Guid.NewGuid(), pad.DevicePath, "Pad", null);
        lock (SettingsManager.UserDevices.SyncRoot)
        {
            SettingsManager.UserDevices.Items.Add(wheel);
            SettingsManager.UserDevices.Items.Add(pad);
        }
        lock (SettingsManager.UserSettings.SyncRoot)
        {
            SettingsManager.UserSettings.Items.Add(new UserSetting { InstanceGuid = wheel.InstanceGuid, MapTo = Slot });
            SettingsManager.UserSettings.Items.Add(new UserSetting { InstanceGuid = pad.InstanceGuid, MapTo = Slot + 1 });
        }
        SettingsManager.SlotCreated[Slot] = SettingsManager.SlotEnabled[Slot] = true;
        Reads("the device that is missing", KeyboardScreenMode.OfflineDevices, new("Wheel"));
        SettingsManager.SlotCreated[Slot] = false;
        LightbarColors.Record(Slot + 1, pad.InstanceGuid, 0x20, 0x80, 0xE0);
        Reads("a lightbar's color", KeyboardScreenMode.Lightbar, new(Fill: Color.FromRgb(0x20, 0x80, 0xE0)));
        SettingsManager.ActiveProfileId = null;
        SettingsManager.Profiles.Remove(profile);

        AskedAllTheTime(Turn);

        // A macro's step names one by its number, or all of them.
        Interlocked.Or(ref core.Input.Engine.ToggleScreenOverlayMask, 1 << 2);
        Turn(200);
        Is("a macro turns the second off alone", $"{first.IsRunning} {second.IsRunning} {third.IsRunning}", "True False True");
        Interlocked.Or(ref core.Input.Engine.ToggleScreenOverlayMask, 1);
        Interlocked.Or(ref core.Input.Engine.ToggleCrosshairMask, 1 << 1);
        Turn(200);
        Is("a macro turns all of them off, and another a crosshair on", $"{dash.ScreenOverlays.Any(o => o.Enabled)} {mark.IsRunning} {tv.Paint().Drawn()}", "False True 944,524 to 976,556");
        first.Enabled = true;
        tv.Off();
        Turn(200);
        Is("the display goes and both say so", $"{first.IsRunning} {mark.IsRunning} {mark.Problem}", "False False OffDisplay");
        tv.On();
        Turn();
        Is("it comes back, and so do they", $"{first.IsRunning} {mark.IsRunning} {tv.Paint().Drawn()}", "True True 100,50 to 976,556");
        core.Input.Stop();
    }

    /// <summary>A macro that is always on and shows pictures asks for them
    /// hundreds of times a second. A pass still comes to its end, so the pages
    /// have their turn. The pictures are read from the profile's own text.
    /// </summary>
    static void AskedAllTheTime(Action<int> turn)
    {
        string One(int width, int height)
        {
            using var bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Unpremul));
            bitmap.Erase(SKColors.Red);
            using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
            return Convert.ToBase64String(data.AsSpan());
        }
        string large = One(800, 800), frames = string.Join(",", Enumerable.Repeat(large, KeyboardScreenService.MaxFrames));
        Is("a step has its eight pictures, and no ninth", KeyboardScreenService.OverlayFrames(frames + "," + large).Count.ToString(), "8");
        Is("a picture larger than PadForge writes one is none", KeyboardScreenService.OverlayFrames(One(801, 8) + "," + One(8, 801) + "," + One(8, 8)).Count.ToString(), "1");
        var clock = System.Diagnostics.Stopwatch.StartNew();
        int read = KeyboardScreenService.OverlayFrames(string.Concat(Enumerable.Repeat("A,", 1_000_000))).Count;
        read += new MacroAction { DreamcastFrames = string.Concat(Enumerable.Repeat("A,", 1_000_000)) }.DreamcastFrameCount;
        Is("a million that are none cost little", read == 0 && clock.ElapsedMilliseconds < 2000, clock.ElapsedMilliseconds + " ms");

        using var end = new CancellationTokenSource(10_000);
        var macro = new Thread(() =>
        {
            while (!end.IsCancellationRequested)
            {
                KeyboardScreenService.RequestShow(0, KeyboardScreenKind.Overlay, 5, frames, 1000, 1);
                Thread.Sleep(1);
            }
        });
        macro.Start();
        clock.Restart();
        turn(500);
        Is("a macro asks for pictures all the time, and the pages have their turn", clock.ElapsedMilliseconds < 5000, clock.ElapsedMilliseconds + " ms");
        end.Cancel();
        macro.Join();
        turn(200);
    }

    /// <summary>What WPF draws on Windows for some looks, pixel by pixel: o is
    /// the crosshair and # its outline. The middle of each is the point the
    /// crosshair marks. The last number is how many pixels may differ. WPF
    /// rounds a curve or a slope to a sixteenth of a pixel before it asks which
    /// pixels lie inside.</summary>
    static readonly (string Name, CrosshairData Look, int Apart, string Pixels)[] s_windows =
    [
        ("a thin cross", new() { Thickness = 1, Length = 4, Gap = 2, CenterDot = true, Outline = false }, 0, """
            ......o.......
            ......o.......
            ......o.......
            ......o.......
            ..............
            ..............
            oooo..o..oooo.
            ..............
            ..............
            ......o.......
            ......o.......
            ......o.......
            ......o.......
            ..............
            """),
        ("a cross of an odd thickness", new() { Thickness = 3, Length = 5, Gap = 1 }, 0, """
            ......#####.......
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            #################.
            #ooooo#...#ooooo#.
            #ooooo#...#ooooo#.
            #ooooo#...#ooooo#.
            #################.
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            ......#ooo#.......
            ......#####.......
            ..................
            """),
        ("a ring", new() { Style = CrosshairStyle.Circle, CenterDot = true }, 24, """
            ..........########..........
            ........###oooooo###........
            ......##oooooooooooo##......
            .....#ooooo######ooooo#.....
            ....#oooo##......##oooo#....
            ...#ooo##..........##ooo#...
            ..#ooo#..............#ooo#..
            ..#oo#................#oo#..
            .#ooo#................#ooo#.
            .#oo#..................#oo#.
            ##oo#..................#oo##
            #oo#....................#oo#
            #oo#.........##.........#oo#
            #oo#........#oo#........#oo#
            #oo#........#oo#........#oo#
            #oo#.........##.........#oo#
            #oo#....................#oo#
            ##oo#..................#oo##
            .#oo#..................#oo#.
            .#ooo#................#ooo#.
            ..#oo#................#oo#..
            ..#ooo#..............#ooo#..
            ...#ooo##..........##ooo#...
            ....#oooo##......##oooo#....
            .....#ooooo######ooooo#.....
            ......##oooooooooooo##......
            ........###oooooo###........
            ..........########..........
            """),
        ("a turned cross", new() { Thickness = 3, Gap = 2, Rotation = 30 }, 24, """
            ...................#........
            ..................###.......
            ..................#oo##.....
            .................#oooo#.....
            .................#ooo#......
            ..##............#oooo#......
            ..#o##.........##ooo#.......
            .#oooo##.......#oooo#.......
            ##oooooo##....#oooo#........
            .##oooooo##...#ooo##........
            ...##oooooo####ooo#.........
            .....##oooo##..###..........
            ......##ooo#....##..........
            ........###......#..........
            ..........#......###........
            ..........##....#ooo##......
            ..........###..##oooo##.....
            .........#ooo####oooooo##...
            ........##ooo#...##oooooo##.
            ........#oooo#....##oooooo##
            .......#oooo#.......##oooo#.
            .......#ooo##.........##o#..
            ......#oooo#............##..
            ......#ooo#.................
            .....#oooo#.................
            .....##oo#..................
            .......###..................
            ........#...................
            """),
    ];
}
