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
using System.Linq;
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
    /// logo and its shadow. Returns 1 when the last one's PNG does not come
    /// back in a theme picture's size, else 0.</summary>
    internal static int Themes(string outDir)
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
        bool holds = back != null && back.PixelWidth == ThemePicture.Width && back.PixelHeight == ThemePicture.Height;
        Console.WriteLine("theme-encoded " + holds);
        return holds ? 0 : 1;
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

    /// <summary>A short profile name in each script PadForge's languages
    /// write in (Languages.tsv), as those screens draw it: the words are
    /// Strings.*.resx's Profiles_New for the language named, and Yoruba's is
    /// its Common_Start, whose tones are combining marks. PadForge has no
    /// Hebrew, so that one is the same words in Hebrew. The last ones mix a
    /// script with Latin, digits and brackets, join with a zero-width
    /// non-joiner, open and close Japanese quotes, and spell accents as
    /// combining marks.</summary>
    internal static readonly (string Name, string Text)[] ScriptSamples =
    {
        ("el", "\u039D\u03AD\u03BF \u03C0\u03C1\u03BF\u03C6\u03AF\u03BB"),
        ("ru", "\u041D\u043E\u0432\u044B\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C"),
        ("vi", "H\u1ED3 s\u01A1 m\u1EDBi"),
        ("yo", "B\u1EB9\u0300r\u1EB9\u0300"),
        ("he", "\u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05D7\u05D3\u05E9"),
        ("hy", "\u0546\u0578\u0580 \u057A\u0580\u0578\u0586\u056B\u056C"),
        ("ka", "\u10D0\u10EE\u10D0\u10DA\u10D8 \u10DE\u10E0\u10DD\u10E4\u10D8\u10DA\u10D8"),
        ("am", "\u12A0\u12F2\u1235 \u1218\u1308\u1208\u132B"),
        ("ar", "\u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641 \u062C\u062F\u064A\u062F"),
        ("fa", "\u067E\u0631\u0648\u0641\u0627\u06CC\u0644 \u062C\u062F\u06CC\u062F"),
        ("ur", "\u0646\u06CC\u0627 \u067E\u0631\u0648\u0641\u0627\u0626\u0644"),
        ("ckb", "\u067E\u0631\u06C6\u0641\u0627\u06CC\u0644\u06CC \u0646\u0648\u06CE"),
        ("hi", "\u0928\u0908 \u092A\u094D\u0930\u094B\u092B\u093C\u093E\u0907\u0932"),
        ("mr", "\u0928\u0935\u0940\u0928 \u092A\u094D\u0930\u094B\u092B\u093E\u0907\u0932"),
        ("ne", "\u0928\u092F\u093E\u0901 \u092A\u094D\u0930\u094B\u092B\u093E\u0907\u0932"),
        ("bn", "\u09A8\u09A4\u09C1\u09A8 \u09AA\u09CD\u09B0\u09CB\u09AB\u09BE\u0987\u09B2"),
        ("gu", "\u0AA8\u0AB5\u0AC0 \u0AAA\u0ACD\u0AB0\u0ACB\u0AAB\u0ABE\u0A87\u0AB2"),
        ("te", "\u0C15\u0C4A\u0C24\u0C4D\u0C24 \u0C2A\u0C4D\u0C30\u0C4A\u0C2B\u0C48\u0C32\u0C4D"),
        ("ta", "\u0BAA\u0BC1\u0BA4\u0BBF\u0BAF \u0B9A\u0BC1\u0BAF\u0BB5\u0BBF\u0BB5\u0BB0\u0BAE\u0BCD"),
        ("kn", "\u0CB9\u0CCA\u0CB8 \u0CAA\u0CCD\u0CB0\u0CCA\u0CAB\u0CC8\u0CB2\u0CCD"),
        ("ml", "\u0D2A\u0D41\u0D24\u0D3F\u0D2F \u0D2A\u0D4D\u0D30\u0D4A\u0D2B\u0D48\u0D7D"),
        ("si", "\u0DB1\u0DC0 \u0DB4\u0DD0\u0DAD\u0DD2\u0D9A\u0DA9"),
        ("th", "\u0E42\u0E1B\u0E23\u0E44\u0E1F\u0E25\u0E4C\u0E43\u0E2B\u0E21\u0E48"),
        ("lo", "\u0EC2\u0E9B\u0EA3\u0EC4\u0E9F\u0EA5\u0ECC\u0EC3\u0EDD\u0EC8"),
        ("km", "\u1794\u17D2\u179A\u17BC\u17A0\u17D2\u179C\u17B6\u179B\u17CB\u1790\u17D2\u1798\u17B8"),
        ("my", "\u1015\u101B\u102D\u102F\u1016\u102D\u102F\u1004\u103A\u1021\u101E\u1005\u103A"),
        ("ko", "\uC0C8 \uD504\uB85C\uD544"),
        ("ja", "\u65B0\u898F\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB"),
        ("zh-Hans", "\u65B0\u5EFA\u914D\u7F6E\u6587\u4EF6"),
        ("zh-Hant", "\u65B0\u589E\u8A2D\u5B9A\u6A94"),
        ("fa-default", "\u067E\u06CC\u0634\u200C\u0641\u0631\u0636"),
        ("mixed-el", "Halo \u03A0\u03C1\u03BF\u03C6\u03AF\u03BB 3"),
        ("mixed-ar", "Halo \u0645\u0644\u0641 \u0627\u0644\u062A\u0639\u0631\u064A\u0641 12"),
        ("mixed-he", "DualSense \u05E4\u05E8\u05D5\u05E4\u05D9\u05DC \u05D7\u05D3\u05E9 (2)"),
        ("mixed-hi", "Halo \u092A\u094D\u0930\u094B\u092B\u093C\u093E\u0907\u0932 3"),
        ("mixed-ja", "Halo \u30D7\u30ED\u30D5\u30A1\u30A4\u30EB 3"),
        ("quoted-ja", "\u300C\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB\u300D\u3001\u30C7\u30D5\u30A9\u30EB\u30C8\u3002"),
        ("combining", "Cafe\u0301 Zu\u0308rich"),
    };

    /// <summary>Names with a number under the languages whose digits WPF
    /// changes, Arabic's and Persian's after an Arabic letter and Burmese's
    /// everywhere, and under Khmer, whose digits it leaves alone.</summary>
    internal static readonly (string Name, string Culture, string Text)[] DigitSamples =
    {
        ("digits-ar", "ar", "Halo 3 \u0645\u0644\u0641 12"),
        ("digits-fa", "fa", "\u067E\u0631\u0648\u0641\u0627\u06CC\u0644 45.6%"),
        ("digits-my", "my", "Halo 370"),
        ("digits-km", "km", "Halo 1.5"),
    };

    /// <summary>The script samples fitted into each screen as Texts fits
    /// its own, and a line of each at 100 beside "Hg", whose lengths say
    /// whether a script changes the line's height or baseline.</summary>
    internal static void Scripts(FontFamily face, string outDir)
    {
        var screens = new (string Name, int Width, int Height, bool Mono)[]
        {
            ("mono", 160, 43, true), ("color", 320, 240, false), ("arx", 480, 320, false), ("flydigi", 160, 80, false), ("vmu", 48, 32, true),
        };
        var language = CultureInfo.CurrentUICulture;
        foreach (var (name, culture, text) in ScriptSamples.Select(s => (s.Name, language.Name, s.Text)).Concat(DigitSamples))
        {
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(culture);
            foreach (var s in screens)
            {
                byte[] px = ScreenText(text, face, s.Width, s.Height, s.Mono, out FormattedText fitted, out double size);
                byte field = s.Mono ? (byte)255 : (byte)0;
                int ink = 0;
                for (int i = 0; i < px.Length; i += 4) if (px[i] != field || px[i + 1] != field || px[i + 2] != field) ink++;
                if (outDir != null)
                {
                    using var f = File.Create(Path.Combine(outDir, "script-" + name + "-" + s.Name + ".bgra"));
                    f.Write(BitConverter.GetBytes(s.Width));
                    f.Write(BitConverter.GetBytes(s.Height));
                    f.Write(px);
                }
                Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                    $"script {name} {s.Name} size {size} w {fitted.Width:F3} h {fitted.Height:F3} min {fitted.MinWidth:F3} base {fitted.Baseline:F3} ink {ink}"));
            }
            var line = new FormattedText(text, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight,
                new Typeface(face, FontStyles.Normal, FontWeights.Bold, FontStretches.Normal), 100, Brushes.Black, 1.0);
            Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                $"script {name} line at 100: h {line.Height:F3} base {line.Baseline:F3} w {line.Width:F3} min {line.MinWidth:F3}"));
        }
        CultureInfo.CurrentUICulture = language;
    }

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
    /// screen does (DreamcastScreenService.cs 606-631 at 87cb34a07).</summary>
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
