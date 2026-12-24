// CoreCheck --pictures [FILE...] [--out FOLDER] [--fonts FOLDER]: the box's picture
// decoder (model/shims/BoxPictures.cs) under PadForge's own theme code.
// Each starter theme's picture is decoded by its ThemeDefinition at the
// theme's bound and the tile's (ThemeFile.cs 75-108) and printed as the
// Windows reference prints it: size, format, dots an inch and the SHA-256
// of its Bgra32 bytes, with ThemeManager.EngineCardAlpha (ThemeManager.cs
// 412-470) for two fixed sets of colors, and the time each decode took.
// Each FILE is then printed frame by frame (PictureFrames.cs), and --out
// writes each picture's pixels into FOLDER. Then ThemePicture.Compose makes
// a theme's picture from set photos and logos (PictureFrames.Themes), with
// the time each took and the time its PNG took, and the PNG a page gets of
// one is held against its pixels. Then the device screens' texts
// are fitted and drawn in TextFaces' two screen faces (PictureFrames.Texts),
// and PadForge's own KeyboardScreenRenderer.RenderText and
// DreamcastScreenService.RenderText are held against that drawing. A short
// name in each script PadForge's languages write in follows
// (PictureFrames.Scripts), with the glyphs each one misses, and then every
// string of every PadForge language, laid out as a screen's text, with the
// characters that have no glyph. It fails when a font file the box names
// does not load, a language has no strings of its own, a character has no
// glyph, a theme's picture comes back from its PNG in another size, a page
// gets other pixels than the picture's, or PadForge's own drawing of a text
// differs. --fonts reads Debian's fonts from a folder other than
// /usr/share/fonts/truetype.
using System.Diagnostics;
using System.Windows.Media;
using PadForge.Common.Themes;

static class PictureCheck
{
    static Color C(uint rgb) => Color.FromRgb((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb);

    internal static int Run(string[] args)
    {
        if (!BoxModel.BoxPictures.Ready)
        {
            Console.WriteLine("RESULT the box's picture decoder did not load");
            return 1;
        }
        Console.WriteLine("native " + SkiaSharp.SkiaSharpVersion.Native);
        string outDir = null;
        var files = new List<string>();
        for (int i = 1; i < args.Length; i++)
        {
            if (args[i] == "--out" && i + 1 < args.Length) outDir = args[++i];
            else if (args[i] == "--fonts" && i + 1 < args.Length) BoxModel.BoxText.DebianFonts = args[++i];
            else files.Add(args[i]);
        }
        if (outDir != null) Directory.CreateDirectory(outDir);
        var sets = new (Color Card, Color Page, List<(Color, double)> Texts)[]
        {
            (C(0x121925), C(0x000000), new() { (C(0xFFFFFF), 7.0), (C(0xD0D0D0), 5.5), (C(0x9E9E9E), 4.5), (C(0xFF8A65), 4.5), (C(0x7A7A7A), 3.0) }),
            (C(0xFFFFFF), C(0xF3F3F3), new() { (C(0x1A1A1A), 7.0), (C(0x5C5C5C), 5.5), (C(0x8A8A8A), 4.5), (C(0xC62828), 4.5), (C(0x9E9E9E), 3.0) }),
        };
        var times = new List<string>();
        var clock = Stopwatch.StartNew();
        foreach (var theme in ThemeManager.Starters)
        {
            string slug = theme.Id.Substring(ThemeManager.StarterPrefix.Length);
            long start = clock.ElapsedMilliseconds;
            var picture = theme.Picture;
            long decoded = clock.ElapsedMilliseconds;
            var thumb = theme.Thumbnail;
            long scaled = clock.ElapsedMilliseconds;
            var alphas = sets.Select(s => ThemeManager.EngineCardAlpha(picture, s.Card, s.Page, s.Texts));
            Console.WriteLine(Line(slug, "picture", picture) + " alpha " + string.Join(",", alphas));
            Console.WriteLine(Line(slug, "thumb", thumb));
            times.Add(slug + " picture " + (decoded - start) + " ms thumb " + (scaled - decoded) + " ms");
        }
        foreach (string time in times) Console.WriteLine("time " + time);
        foreach (string file in files) PictureFrames.Run(file, outDir);
        int differ = PictureFrames.Themes(outDir) + Paged();
        FontFamily aurebesh;
        try { aurebesh = PadForge.Common.TextFaces.AurebeshScreen; }
        catch (UriFormatException ex)
        {
            Console.WriteLine("RESULT TextFaces.AurebeshScreen threw " + ex.Message);
            return 1;
        }
        PictureFrames.Texts(PadForge.Common.TextFaces.StandardScreen, "segoe", outDir);
        PictureFrames.Texts(aurebesh, "aurebesh", outDir);
        differ += Own(PadForge.Common.TextFaces.StandardScreen);
        PictureFrames.Scripts(PadForge.Common.TextFaces.StandardScreen, outDir);
        var unread = BoxModel.BoxText.FontFiles.Where(f => BoxModel.BoxText.Fallback(f) == null).ToList();
        Console.WriteLine("font files " + BoxModel.BoxText.FontFiles.Count() + " under " + BoxModel.BoxText.DebianFonts + ", not loaded "
            + (unread.Count == 0 ? "0" : string.Join(" ", unread)));
        int missing = unread.Count;
        foreach (var (name, text) in PictureFrames.ScriptSamples)
        {
            var none = new SortedSet<int>();
            BoxModel.BoxText.Unseen(Screen(text, System.Globalization.CultureInfo.CurrentUICulture).Layout, none);
            missing += none.Count;
            Console.WriteLine("script " + name + " glyphs missing " + none.Count + ", drawn by " + BoxModel.BoxText.FontsOf(Screen(text, System.Globalization.CultureInfo.CurrentUICulture).Layout));
        }
        missing += Languages();
        Console.WriteLine("RESULT " + (missing == 0 ? "every script and language has its glyphs" : missing + " fonts, languages or characters are missing")
            + (differ == 0 ? ", and every picture compared is the same" : ", and " + differ + " of the pictures compared differ"));
        return missing + differ == 0 ? 0 : 1;
    }

    static FormattedText Screen(string text, System.Globalization.CultureInfo culture) => new(text, culture, System.Windows.FlowDirection.LeftToRight,
        new Typeface(PadForge.Common.TextFaces.StandardScreen, System.Windows.FontStyles.Normal, System.Windows.FontWeights.Bold, System.Windows.FontStretches.Normal),
        20, Brushes.Black, 1.0);

    /// <summary>Every string PadForge has in each of its languages, laid out
    /// as a screen's text under that language, and the characters no font
    /// draws.</summary>
    static int Languages()
    {
        var clock = Stopwatch.StartNew();
        int languages = 0, strings = 0, missing = 0;
        foreach (var language in PadForge.Common.LanguageCatalog.All)
        {
            var culture = language.Culture;
            // English is the program's own, and every other language has a
            // satellite assembly.
            var own = language.Tag == "en-US" ? System.Globalization.CultureInfo.InvariantCulture : culture;
            var set = PadForge.Resources.Strings.Strings.ResourceManager.GetResourceSet(own, true, false);
            if (set == null) { Console.WriteLine("language " + language.Tag + " has no strings of its own, so it shows English"); missing++; continue; }
            var none = new SortedSet<int>();
            foreach (System.Collections.DictionaryEntry entry in set)
            {
                if (entry.Value is not string text || text.Length == 0) continue;
                BoxModel.BoxText.Unseen(Screen(text, culture).Layout, none);
                strings++;
            }
            languages++;
            if (none.Count == 0) continue;
            missing += none.Count;
            Console.WriteLine("language " + language.Tag + " has no glyph for " + string.Join(" ", none.Select(c => "U+" + c.ToString("X4"))));
        }
        Console.WriteLine("languages " + languages + ", strings " + strings + ", characters with no glyph " + missing + ", " + clock.ElapsedMilliseconds + " ms");
        return missing;
    }

    /// <summary>The PNG a page gets of a theme's picture, which
    /// PagePictures packs for speed, against the picture's own pixels, clear
    /// and half clear ones with them, and against the PNG a theme's file
    /// holds. Returns 1 when they differ, else 0.</summary>
    static int Paged()
    {
        var made = ThemePicture.Compose(ThemeManager.Starters.First().Picture, null, C(0x101830), true, 0.5);
        string key = BoxModel.PagePictures.UrlOf(made).Substring(BoxModel.PageServer.PicturePath.Length);
        var clock = Stopwatch.StartNew();
        byte[] png = BoxModel.PagePictures.PngOf(key);
        Console.WriteLine("time page-encode " + clock.ElapsedMilliseconds + " ms, " + png.Length + " bytes");
        byte[] page = Pixels(ThemePicture.DecodeSource(png));
        bool same = page.AsSpan().SequenceEqual(Pixels(made))
            && page.AsSpan().SequenceEqual(Pixels(ThemePicture.DecodeSource(ThemePicture.EncodePng(made))));
        Console.WriteLine("page-encoded " + same);
        return same ? 0 : 1;
    }

    /// <summary>PadForge's own text drawing for each keyboard screen and the
    /// VMU against PictureFrames' copy of it, pixel for pixel. Returns how
    /// many samples differ.</summary>
    static int Own(FontFamily face)
    {
        int differ = 0;
        var kinds = new[]
        {
            PadForge.Common.Input.KeyboardScreens.KeyboardScreenKind.Monochrome,
            PadForge.Common.Input.KeyboardScreens.KeyboardScreenKind.Color,
            PadForge.Common.Input.KeyboardScreens.KeyboardScreenKind.Arx,
        };
        foreach (var kind in kinds)
        {
            var (width, height) = PadForge.Common.Input.KeyboardScreens.KeyboardScreenFormats.SizeOf(kind);
            bool mono = PadForge.Common.Input.KeyboardScreens.KeyboardScreenFormats.IsMonochrome(kind);
            int same = 0;
            foreach (string text in PictureFrames.TextSamples)
            {
                byte[] own = PadForge.Common.Input.KeyboardScreens.KeyboardScreenRenderer.RenderText(text, kind);
                byte[] copy = PictureFrames.ScreenText(text, face, width, height, mono, out _, out _);
                if (own.AsSpan().SequenceEqual(copy)) same++;
            }
            differ += PictureFrames.TextSamples.Length - same;
            Console.WriteLine("own " + kind + " " + same + " of " + PictureFrames.TextSamples.Length + " equal");
        }
        int vmu = 0;
        foreach (string text in PictureFrames.TextSamples)
        {
            var shown = PadForge.Services.DreamcastScreenService.ToBitmap(PadForge.Services.DreamcastScreenService.RenderText(text));
            var px = new byte[48 * 32 * 4];
            new System.Windows.Media.Imaging.FormatConvertedBitmap(shown, PixelFormats.Bgra32, null, 0).CopyPixels(px, 48 * 4, 0);
            byte[] copy = PictureFrames.ScreenText(text, face, 48, 32, true, out _, out _);
            bool equal = true;
            for (int p = 0; p < 48 * 32 && equal; p++) equal = (px[p * 4] == 0x1C) == (copy[p * 4] == 0);
            if (equal) vmu++;
        }
        Console.WriteLine("own VMU " + vmu + " of " + PictureFrames.TextSamples.Length + " equal");
        return differ + PictureFrames.TextSamples.Length - vmu;
    }

    static byte[] Pixels(System.Windows.Media.Imaging.BitmapSource b)
    {
        var bgra = new System.Windows.Media.Imaging.FormatConvertedBitmap(b, PixelFormats.Bgra32, null, 0);
        var px = new byte[bgra.PixelWidth * bgra.PixelHeight * 4];
        bgra.CopyPixels(px, bgra.PixelWidth * 4, 0);
        return px;
    }

    static string Line(string slug, string what, System.Windows.Media.Imaging.BitmapSource b)
    {
        if (b == null) return slug + " " + what + " null";
        string hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Pixels(b))).Substring(0, 16).ToLowerInvariant();
        return slug + " " + what + " " + b.PixelWidth + "x" + b.PixelHeight + " bpp " + b.Format.BitsPerPixel + " " + b.Format + " dpi "
            + b.DpiX.ToString("0.##") + "x" + b.DpiY.ToString("0.##") + " " + hash;
    }
}
