// Picture files frame by frame, as WPF's decoder gives them, and drawn as
// PadForge's screens draw them: the part of CoreCheck --pictures that
// compiles both on the box, against the WPF stand-ins
// (model/shims/BoxPictures.cs), and on Windows, against WPF, so the two
// sides print the same lines and write the same pixel files for a script to
// compare. A picture is written as its Bgra32 bytes, with every clear
// pixel's color set to 0, after its width and height as two 32-bit
// numbers. WIC keeps a GIF's palette color under a clear pixel where Skia
// gives 0, and PadForge weighs every color it reads by its alpha.
using System;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PadForge.Common;
using PadForge.Common.Themes;

static class PictureFrames
{
    /// <summary>A theme's picture as ThemePicture.Compose makes it, from a
    /// photo and a logo drawn here by numbers, so that both sides start from
    /// the same pixels: a wide photo and a tall one, on a dark and on a light
    /// ground, at the top, the middle and the foot, with and without the
    /// logo and its shadow.</summary>
    internal static void Themes(string outDir)
    {
        var photos = new (string Name, BitmapSource Picture)[] { ("wide", Photo(1920, 620)), ("large", Photo(3840, 1240)), ("tall", Photo(600, 900)), ("small", Photo(460, 215)) };
        var logos = new (string Name, BitmapSource Picture)[] { ("none", null), ("mark", Mark(640, 360)), ("flat", Mark(900, 120)) };
        var clock = new System.Diagnostics.Stopwatch();
        BitmapSource last = null;
        int made = 0;
        foreach (var photo in photos)
            foreach (var logo in logos)
                foreach (bool dark in new[] { true, false })
                    foreach (double focus in new[] { 0, 0.5, 1 })
                    {
                        string name = "theme-" + photo.Name + "-" + logo.Name + (dark ? "-dark-" : "-light-") + focus.ToString("0.#", CultureInfo.InvariantCulture);
                        var ground = dark ? Color.FromRgb(0x10, 0x18, 0x30) : Color.FromRgb(0xF4, 0xF0, 0xE6);
                        clock.Start();
                        last = ThemePicture.Compose(photo.Picture, logo.Picture, ground, dark, focus);
                        clock.Stop();
                        made++;
                        Console.WriteLine(name + " " + Describe(last, outDir, name));
                    }
        Console.WriteLine("time compose " + clock.ElapsedMilliseconds / made + " ms on average of " + made);
        clock.Restart();
        byte[] png = ThemePicture.EncodePng(last);
        Console.WriteLine("time encode " + clock.ElapsedMilliseconds + " ms, " + png.Length + " bytes");
        var back = ThemePicture.DecodeSource(png);
        Console.WriteLine("theme-encoded " + (back != null && back.PixelWidth == ThemePicture.Width && back.PixelHeight == ThemePicture.Height));
    }

    /// <summary>A photo's stand-in: slow gradients with a few hard edges.</summary>
    static BitmapSource Photo(int width, int height)
    {
        var px = new byte[width * height * 4];
        for (int y = 0, i = 0; y < height; y++)
            for (int x = 0; x < width; x++, i += 4)
            {
                double u = (double)x / width, v = (double)y / height;
                bool block = ((int)(u * 12) + (int)(v * 7)) % 5 == 0;
                px[i] = (byte)(block ? 230 : 40 + 160 * v);
                px[i + 1] = (byte)(120 + 100 * Math.Sin(u * 9 + v * 4));
                px[i + 2] = (byte)(block ? 60 : 20 + 200 * u);
                px[i + 3] = 255;
            }
        return BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgra32, null, px, width * 4);
    }

    /// <summary>A logo's stand-in: a ring and a bar with soft edges on a
    /// clear ground.</summary>
    static BitmapSource Mark(int width, int height)
    {
        var px = new byte[width * height * 4];
        double middle = height / 2.0, radius = height * 0.42;
        for (int y = 0, i = 0; y < height; y++)
            for (int x = 0; x < width; x++, i += 4)
            {
                double far = Math.Sqrt((x - middle) * (x - middle) + (y - middle) * (y - middle));
                double ring = Math.Clamp(radius * 0.18 - Math.Abs(far - radius * 0.8) + 0.5, 0, 1);
                double bar = x > height ? Math.Clamp(height * 0.16 - Math.Abs(y - middle) + 0.5, 0, 1) * Math.Clamp(width * 0.95 - x, 0, 1) : 0;
                double a = Math.Max(ring, bar);
                px[i] = (byte)(255 - 200.0 * x / width);
                px[i + 1] = (byte)(200.0 * y / height);
                px[i + 2] = 240;
                px[i + 3] = (byte)Math.Round(255 * a);
            }
        return BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgra32, null, px, width * 4);
    }

    internal static void Run(string path, string outDir)
    {
        byte[] bytes = File.ReadAllBytes(path);
        string name = Path.GetFileName(path);
        BitmapDecoder decoder;
        try
        {
            using var stream = new MemoryStream(bytes, writable: false);
            decoder = BitmapDecoder.Create(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
        }
        catch (Exception ex)
        {
            Console.WriteLine(name + " decoder " + ex.GetType().Name);
            return;
        }
        BitmapMetadata meta = null;
        try { meta = decoder.Metadata; }
        catch (Exception) { }
        bool gif = decoder is GifBitmapDecoder;
        Console.WriteLine(name + " decoder " + (gif ? "gif" : "other") + " frames " + decoder.Frames.Count
            + (gif ? " canvas " + Query(meta, "/logscrdesc/Width") + "x" + Query(meta, "/logscrdesc/Height") : ""));
        for (int i = 0; i < decoder.Frames.Count; i++)
        {
            var frame = decoder.Frames[i];
            string line = name + " frame " + i + " " + Describe(frame, outDir, name + ".frame" + i);
            if (gif)
            {
                var m = frame.Metadata as BitmapMetadata;
                line += " at " + Query(m, "/imgdesc/Left") + "," + Query(m, "/imgdesc/Top")
                    + " delay " + Query(m, "/grctlext/Delay") + " disposal " + Query(m, "/grctlext/Disposal");
            }
            Console.WriteLine(line);
        }
        if (gif && decoder.Frames.Count > 1) Composite(decoder, meta, outDir, name);
        Console.WriteLine(name + " bounded " + Describe(BoundedBitmap.FromBytes(bytes, 4096, 4096, scaleUp: false), outDir, name + ".bounded"));
        Console.WriteLine(name + " small " + Describe(BoundedBitmap.FromBytes(bytes, 96, 96), outDir, name + ".small"));
        var own = BoundedBitmap.FromBytes(bytes, 2048, 2048, scaleUp: false);
        if (own != null)
        {
            Console.WriteLine(name + " screen " + Describe(Screen(own, 320, 240, Brushes.Black), outDir, name + ".screen"));
            Console.WriteLine(name + " vmu " + Describe(Screen(own, 48, 32, Brushes.White), outDir, name + ".vmu"));
        }
    }

    /// <summary>The texts the device screens draw, fitted into each
    /// screen's box with the face given: the size FitText picks, the lengths
    /// the text reports at that size, and the pixels RenderText's drawing
    /// makes. The screens are the keyboards' monochrome 160 by 43, color 320
    /// by 240 and Arx 480 by 320 (KeyboardScreenFormats.cs 34-41), the
    /// Flydigi screen's 160 by 80 (FlydigiScreenFormat.cs 29-30) and the
    /// VMU's 48 by 32.</summary>
    internal static void Texts(FontFamily face, string label, string outDir)
    {
        var screens = new (string Name, int Width, int Height, bool Mono)[]
        {
            ("mono", 160, 43, true), ("color", 320, 240, false), ("arx", 480, 320, false), ("flydigi", 160, 80, false), ("vmu", 48, 32, true),
        };
        foreach (var s in screens)
            for (int t = 0; t < TextSamples.Length; t++)
            {
                byte[] px = ScreenText(TextSamples[t], face, s.Width, s.Height, s.Mono, out FormattedText fitted, out double size);
                byte field = s.Mono ? (byte)255 : (byte)0;
                int ink = 0;
                for (int i = 0; i < px.Length; i += 4) if (px[i] != field || px[i + 1] != field || px[i + 2] != field) ink++;
                if (outDir != null)
                {
                    using var f = File.Create(Path.Combine(outDir, "text-" + label + "-" + s.Name + "-" + t + ".bgra"));
                    f.Write(BitConverter.GetBytes(s.Width));
                    f.Write(BitConverter.GetBytes(s.Height));
                    f.Write(px);
                }
                Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                    $"text {label} {s.Name} {t} size {size} w {fitted?.Width:F3} h {fitted?.Height:F3} min {fitted?.MinWidth:F3} base {fitted?.Baseline:F3} ink {ink} {Convert.ToHexString(SHA256.HashData(px)).Substring(0, 16).ToLowerInvariant()}"));
            }
        var line = new FormattedText("Hg", CultureInfo.InvariantCulture, FlowDirection.LeftToRight,
            new Typeface(face, FontStyles.Normal, FontWeights.Bold, FontStretches.Normal), 100, Brushes.Black, 1.0);
        Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"text {label} line at 100: h {line.Height:F3} base {line.Baseline:F3} w {line.Width:F3}"));
    }

    /// <summary>What the screens show: a clock, a profile's name and number,
    /// play time, a stopwatch, the offline list, a long list, a word wider
    /// than every screen, and nothing.</summary>
    internal static readonly string[] TextSamples =
    {
        "12:34", "PadForge", "Default", "Profile 3", "1:23:45", "00:42.17", "No device offline",
        "Xbox Series X Controller, DualSense Wireless Controller, Pro Controller",
        "Supercalifragilisticexpialidocious", "",
    };

    /// <summary>KeyboardScreenRenderer.FitText (65-92) with the face given,
    /// and the size it picked.</summary>
    internal static FormattedText Fit(string text, FontFamily face, Brush foreground, double maxWidth, double maxHeight, out double picked)
    {
        var typeface = new Typeface(face, FontStyles.Normal, FontWeights.Bold, FontStretches.Normal);
        FormattedText fitted = null;
        picked = 0;
        for (double size = maxHeight; size >= 6; size -= 1)
        {
            var candidate = new FormattedText(text ?? string.Empty, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight,
                typeface, size, foreground, 1.0)
            {
                MaxTextWidth = maxWidth,
                TextAlignment = TextAlignment.Center,
            };
            fitted = candidate;
            picked = size;
            if (candidate.MinWidth <= maxWidth && candidate.Height <= maxHeight) break;
        }
        if (fitted != null && (fitted.MinWidth > maxWidth || fitted.Height > maxHeight))
        {
            fitted.Trimming = TextTrimming.CharacterEllipsis;
            fitted.MaxTextHeight = Math.Max(1, maxHeight);
        }
        return fitted;
    }

    /// <summary>KeyboardScreenRenderer.RenderText (26-56) at a screen's size
    /// with the face given, as Pixels (202-226) returns it: Bgra32, every
    /// pixel opaque, and on a monochrome screen each pixel black or white by
    /// KeyboardScreenFormats.IsDark (67-71). The VMU draws as the monochrome
    /// screen does (DreamcastScreenService.cs 606-631).</summary>
    internal static byte[] ScreenText(string text, FontFamily face, int width, int height, bool mono, out FormattedText fitted, out double size)
    {
        text = (text ?? string.Empty).Trim();
        var foreground = mono ? Brushes.Black : Brushes.White;
        int margin = mono ? 0 : Math.Max(4, width / 20);
        double maxWidth = width - 2 * margin, maxHeight = height - 2 * margin;
        fitted = Fit(text, face, foreground, maxWidth, maxHeight, out size);
        var visual = new DrawingVisual();
        if (mono)
        {
            TextOptions.SetTextRenderingMode(visual, TextRenderingMode.Aliased);
            TextOptions.SetTextFormattingMode(visual, TextFormattingMode.Display);
            RenderOptions.SetEdgeMode(visual, EdgeMode.Aliased);
        }
        else
        {
            TextOptions.SetTextRenderingMode(visual, TextRenderingMode.Grayscale);
        }
        using (var dc = visual.RenderOpen())
        {
            dc.DrawRectangle(mono ? Brushes.White : Brushes.Black, null, new Rect(0, 0, width, height));
            if (fitted != null && text.Length > 0)
                dc.DrawText(fitted, new Point(margin, margin + Math.Max(0, (maxHeight - fitted.Height) / 2)));
        }
        var target = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        target.Render(visual);
        var converted = new FormatConvertedBitmap(target, PixelFormats.Bgra32, null, 0);
        var bgra = new byte[width * height * 4];
        converted.CopyPixels(bgra, width * 4, 0);
        for (int p = 0; p < width * height; p++)
        {
            int i = p * 4;
            if (mono)
            {
                byte v = (bgra[i + 2] * 299 + bgra[i + 1] * 587 + bgra[i] * 114) / 1000 < 128 ? (byte)0 : (byte)255;
                bgra[i] = bgra[i + 1] = bgra[i + 2] = v;
            }
            bgra[i + 3] = 255;
        }
        return bgra;
    }

    /// <summary>FlydigiScreenPictures.FromGif's drawing (75-112) as it
    /// stands: each frame over the last at its place, the canvas cleared to
    /// black under a frame whose disposal is 2.</summary>
    static void Composite(BitmapDecoder decoder, BitmapMetadata meta, string outDir, string name)
    {
        int width = Math.Max(1, Number(meta, "/logscrdesc/Width") ?? decoder.Frames[0].PixelWidth);
        int height = Math.Max(1, Number(meta, "/logscrdesc/Height") ?? decoder.Frames[0].PixelHeight);
        var canvas = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        for (int i = 0; i < decoder.Frames.Count; i++)
        {
            var source = decoder.Frames[i];
            var metadata = source.Metadata as BitmapMetadata;
            int left = Number(metadata, "/imgdesc/Left") ?? 0;
            int top = Number(metadata, "/imgdesc/Top") ?? 0;
            int disposal = Number(metadata, "/grctlext/Disposal") ?? 0;
            var visual = new DrawingVisual();
            using (var dc = visual.RenderOpen())
            {
                if (i == 0) dc.DrawRectangle(Brushes.Black, null, new Rect(0, 0, width, height));
                dc.DrawImage(source, new Rect(left, top, source.PixelWidth, source.PixelHeight));
            }
            canvas.Render(visual);
            Console.WriteLine(name + " composite " + i + " " + Describe(canvas, outDir, name + ".composite" + i));
            if (disposal == 2)
            {
                var clear = new DrawingVisual();
                using (var dc = clear.RenderOpen())
                    dc.DrawRectangle(Brushes.Black, null, new Rect(left, top, source.PixelWidth, source.PixelHeight));
                canvas.Render(clear);
            }
        }
    }

    /// <summary>KeyboardScreenRenderer.RenderFitted and Draw (136-160): the
    /// picture scaled down to fit, never up, centered on a field.</summary>
    static BitmapSource Screen(BitmapSource picture, int width, int height, Brush field)
    {
        double scale = Math.Min(1.0, Math.Min((double)width / picture.PixelWidth, (double)height / picture.PixelHeight));
        double w = picture.PixelWidth * scale, h = picture.PixelHeight * scale;
        var visual = new DrawingVisual();
        RenderOptions.SetBitmapScalingMode(visual, BitmapScalingMode.HighQuality);
        using (var dc = visual.RenderOpen())
        {
            dc.DrawRectangle(field, null, new Rect(0, 0, width, height));
            dc.DrawImage(picture, new Rect((width - w) / 2, (height - h) / 2, w, h));
        }
        var target = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        target.Render(visual);
        return target;
    }

    static string Describe(BitmapSource b, string outDir, string file)
    {
        if (b == null) return "null";
        var bgra = new FormatConvertedBitmap(b, PixelFormats.Bgra32, null, 0);
        int w = bgra.PixelWidth, h = bgra.PixelHeight;
        var px = new byte[w * h * 4];
        // The box decodes a frame when its pixels are first read, where WPF
        // decodes it as it loads.
        try { bgra.CopyPixels(px, w * 4, 0); }
        catch (Exception ex) { return w + "x" + h + " threw " + ex.GetType().Name; }
        int clear = 0;
        for (int i = 0; i < px.Length; i += 4)
        {
            if (px[i + 3] != 0) continue;
            px[i] = px[i + 1] = px[i + 2] = 0;
            clear++;
        }
        if (outDir != null)
        {
            using var f = File.Create(Path.Combine(outDir, file + ".bgra"));
            f.Write(BitConverter.GetBytes(w));
            f.Write(BitConverter.GetBytes(h));
            f.Write(px);
        }
        return w + "x" + h + " clear " + clear + " " + Convert.ToHexString(SHA256.HashData(px)).Substring(0, 16).ToLowerInvariant();
    }

    static int? Number(BitmapMetadata m, string q)
    {
        try
        {
            return m?.GetQuery(q) switch { ushort v => v, byte v => v, short v => v, int v => v, _ => null };
        }
        catch (Exception) { return null; }
    }

    static string Query(BitmapMetadata m, string q)
    {
        try
        {
            object v = m?.GetQuery(q);
            return v == null ? "-" : v.GetType().Name + " " + v;
        }
        catch (Exception ex) { return "!" + ex.GetType().Name; }
    }
}
