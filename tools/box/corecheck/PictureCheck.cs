// CoreCheck --pictures [FILE...] [--out FOLDER]: the box's picture
// decoder (model/shims/BoxPictures.cs) under PadForge's own theme code.
// Each starter theme's picture is decoded by its ThemeDefinition at the
// theme's bound and the tile's (ThemeFile.cs 75-108) and printed as the
// Windows reference prints it: size, format, dots an inch and the SHA-256
// of its Bgra32 bytes, with ThemeManager.EngineCardAlpha (ThemeManager.cs
// 412-470) for two fixed sets of colors, and the time each decode took.
// Each FILE is then printed frame by frame (PictureFrames.cs), and --out
// writes each picture's pixels into FOLDER.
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
        return 0;
    }

    static string Line(string slug, string what, System.Windows.Media.Imaging.BitmapSource b)
    {
        if (b == null) return slug + " " + what + " null";
        var bgra = new System.Windows.Media.Imaging.FormatConvertedBitmap(b, PixelFormats.Bgra32, null, 0);
        var px = new byte[bgra.PixelWidth * bgra.PixelHeight * 4];
        bgra.CopyPixels(px, bgra.PixelWidth * 4, 0);
        string hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(px)).Substring(0, 16).ToLowerInvariant();
        return slug + " " + what + " " + b.PixelWidth + "x" + b.PixelHeight + " bpp " + b.Format.BitsPerPixel + " " + b.Format + " dpi "
            + b.DpiX.ToString("0.##") + "x" + b.DpiY.ToString("0.##") + " " + hash;
    }
}
