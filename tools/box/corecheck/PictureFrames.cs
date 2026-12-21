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
using System.IO;
using System.Security.Cryptography;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PadForge.Common;

static class PictureFrames
{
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
        bgra.CopyPixels(px, w * 4, 0);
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
