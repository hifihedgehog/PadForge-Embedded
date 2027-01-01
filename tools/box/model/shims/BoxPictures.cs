// The box's pictures. PadForge decodes, scales, converts and draws its
// pictures through WPF (PresentationCore/System/Windows/Media/Imaging and
// the renderer under DrawingVisual), which runs on Windows alone. On the
// box the WPF stand-ins in WpfShims.cs, WpfShims.Drawing.cs and
// WpfShims.More.cs call this file, and SkiaSharp (MIT, over Google's Skia,
// BSD-3-Clause) does the work.
//
// How it compares with WPF:
// - A PNG, JPEG, BMP, GIF or WebP file decodes at its own size to straight
//   Bgra32. The ten starter themes' PNG pictures give the same bytes WPF
//   gives once converted to Bgra32 (CoreCheck --pictures). So do a JPEG
//   and a BMP but for the kinds named here. A CMYK JPEG differs by a mean
//   of 23, a 16-bit BMP by at most 1 and a lossy WebP by at most 3.
// - A PNG, GIF or JPEG cut short or changed gives what decodes, and a cut
//   BMP or a cut or changed WebP gives no picture, as in WPF. Where a JPEG
//   or GIF breaks off, the pixels around the break differ.
// - WPF keeps a file's own pixel format, Bgr24 for a JPEG for one, and the
//   box gives Bgra32 for every file. PadForge converts each picture to
//   Bgra32 or Pbgra32 before it reads a pixel, so its results do not change.
// - An HD Photo, which WIC decodes, gives no frame here.
// - A photo's own turn is the number its EXIF data gives, for the kinds WPF
//   answers System.Photo.Orientation for: JPEG, WebP and TIFF, and not PNG.
//   The pixels come as the file holds them, in both.
// - A color profile in the file is converted to sRGB, as WPF converts it.
//   Skia's converter differs from Windows' by a mean under 1 on a Display P3
//   picture. A PNG's gAMA and cHRM are not applied, as in WPF.
// - A GIF's frames are each frame's own rectangle, as WIC gives them, with
//   the metadata FlydigiScreenPictures.FromGif reads (75-120). A frame that
//   reaches past the canvas is cut to it, where WIC gives it whole.
// - Scaling is Fant's method, as WIC's Fant mode is (TransformedBitmap.cs
//   189), and gives WPF's bytes, or values within 1 of them, for pictures
//   without alpha. The starter themes' thumbnails have WPF's bytes. With
//   alpha a few values differ by up to 15.
// - Drawing covers what PadForge's screen pictures and a theme's picture
//   draw (KeyboardScreenRenderer.cs 145-160 at 87cb34a07, FlydigiScreenPictures.cs
//   97-112, DreamcastScreenService.cs 568-582, ThemePicture.cs 74-107):
//   rectangles, ellipses and lines in solid colors, pictures, transforms,
//   opacity, rectangle or ellipse clips, text in a solid color (BoxText.cs
//   says how text compares), an opacity mask that is a solid color or a
//   linear gradient in the drawing's own units, and a drop shadow with no
//   depth. A geometry is drawn in solid colors too (BoxGeometry.cs).
//   Gradient fills, other masks and other effects are not drawn.
// - Premultiplying and unpremultiplying round as WIC does, measured on
//   Windows over every value at every alpha.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using SkiaSharp;

namespace BoxModel
{
    static class BoxPictures
    {
        // ---- The native library ----

        static readonly object s_gate = new();
        static int s_state;

        /// <summary>Whether SkiaSharp's native library loaded. Tried once:
        /// when it is missing or will not load, one line goes to standard
        /// error and the box decodes and draws nothing, as it did before it
        /// had a decoder.</summary>
        internal static bool Ready
        {
            get
            {
                int state = Volatile.Read(ref s_state);
                if (state != 0) return state > 0;
                lock (s_gate)
                {
                    if (s_state == 0)
                    {
                        try
                        {
                            _ = SkiaSharpVersion.Native;
                            using var probe = new SKBitmap(1, 1);
                            Volatile.Write(ref s_state, 1);
                        }
                        catch (Exception ex) when (ex is DllNotFoundException or TypeInitializationException
                            or EntryPointNotFoundException or BadImageFormatException or InvalidOperationException)
                        {
                            Volatile.Write(ref s_state, -1);
                            Console.Error.WriteLine("pictures: SkiaSharp's native library did not load (" + ex.GetType().Name
                                + "), so the box decodes and draws no picture");
                        }
                    }
                    return s_state > 0;
                }
            }
        }

        // ---- Reading a file ----

        /// <summary>The most pixels a picture may hold for the box to decode
        /// it whole: 64 million, 256 MB as Bgra32. A JPEG or WebP past it
        /// decodes at the largest smaller size its decoder makes, and any
        /// other kind gives no picture. WPF has no such bound.</summary>
        internal const long PixelBudget = 64L << 20;

        internal enum Kind { Png, Jpeg, Bmp, Gif, Webp, Ico, Tiff }

        /// <summary>One frame of a file: where it stands on the file's
        /// canvas, and for a GIF its delay in hundredths of a second and its
        /// disposal as GIF writes it.</summary>
        internal readonly struct FrameRecord
        {
            internal FrameRecord(int left, int top, int width, int height, int delay, int disposal)
            {
                Left = left; Top = top; Width = width; Height = height; Delay = delay; Disposal = disposal;
            }
            internal readonly int Left, Top, Width, Height, Delay, Disposal;
        }

        /// <summary>A picture file read as far as its header, with a copy of
        /// its bytes for its frames to decode from.</summary>
        internal sealed class Picture
        {
            internal Kind Kind;
            internal int Width, Height;
            internal FrameRecord[] Frames;

            /// <summary>How the file says its picture stands, 1 to 8 as EXIF
            /// numbers it, or 0 when it says nothing.</summary>
            internal int Turn;
            internal byte[] Bytes;

            // A GIF's decoder and what it says of each frame, held with this
            // object's lock from the first frame read to the last. Opening
            // one goes over the whole file, which took longer for each frame
            // the more of them there were. When the last frame is never read,
            // the collector ends it with the picture.
            SKData _data;
            SKCodec _codec;
            SKCodecFrameInfo[] _infos;

            internal SKCodec Open(out SKCodecFrameInfo[] infos)
            {
                if (_codec == null)
                {
                    _data = SKData.CreateCopy(Bytes);
                    _codec = SKCodec.Create(_data);
                    if (_codec == null)
                    {
                        Close();
                        throw new FileFormatException("The picture no longer decodes.");
                    }
                    _infos = _codec.FrameInfo;
                }
                infos = _infos;
                return _codec;
            }

            internal void Close()
            {
                _codec?.Dispose();
                _data?.Dispose();
                _codec = null;
                _data = null;
                _infos = null;
            }
        }

        /// <summary>The file in <paramref name="bytes"/> by its header, or
        /// null when it holds no picture of a kind WPF decodes. An icon or a
        /// TIFF with several pictures gives its largest alone, the one
        /// PadForge takes from them (CrosshairPictures.Load).</summary>
        internal static Picture Read(byte[] bytes)
        {
            if (bytes == null || bytes.Length == 0 || !Ready) return null;
            var copy = (byte[])bytes.Clone();
            if (BoxTiff.Is(copy))
            {
                var (wide, high, turn) = BoxTiff.SizeOf(copy);
                return wide <= 0 ? null
                    : new Picture { Kind = Kind.Tiff, Width = wide, Height = high, Frames = new[] { new FrameRecord(0, 0, wide, high, 0, 0) }, Bytes = copy, Turn = turn };
            }
            if (BoxIcons.Is(copy)) copy = BoxIcons.Best(copy);
            using var data = SKData.CreateCopy(copy);
            using var codec = SKCodec.Create(data);
            if (codec == null) return null;
            Kind kind;
            switch (codec.EncodedFormat)
            {
                case SKEncodedImageFormat.Png: kind = Kind.Png; break;
                case SKEncodedImageFormat.Jpeg: kind = Kind.Jpeg; break;
                case SKEncodedImageFormat.Bmp: kind = Kind.Bmp; break;
                case SKEncodedImageFormat.Gif: kind = Kind.Gif; break;
                case SKEncodedImageFormat.Webp: kind = Kind.Webp; break;
                case SKEncodedImageFormat.Ico: kind = Kind.Ico; break;
                default: return null;
            }
            var info = codec.Info;
            if (info.Width <= 0 || info.Height <= 0) return null;
            FrameRecord[] frames = null;
            if (kind == Kind.Gif)
            {
                var all = codec.FrameInfo;
                if (all != null && all.Length > 0)
                {
                    frames = new FrameRecord[all.Length];
                    for (int i = 0; i < all.Length; i++)
                    {
                        var r = all[i].FrameRect;
                        int disposal = all[i].DisposalMethod switch
                        {
                            SKCodecAnimationDisposalMethod.RestoreBackgroundColor => 2,
                            SKCodecAnimationDisposalMethod.RestorePrevious => 3,
                            _ => 0,
                        };
                        frames[i] = new FrameRecord(r.Left, r.Top, Math.Max(1, r.Width), Math.Max(1, r.Height),
                            Math.Max(0, all[i].Duration) / 10, disposal);
                    }
                }
            }
            frames ??= new[] { new FrameRecord(0, 0, info.Width, info.Height, 0, 0) };
            return new Picture
            {
                Kind = kind, Width = info.Width, Height = info.Height, Frames = frames, Bytes = copy,
                // Skia numbers a turn as EXIF does, and an upright picture 1.
                Turn = kind is Kind.Jpeg or Kind.Webp ? (int)codec.EncodedOrigin : 0,
            };
        }

        /// <summary>Frame <paramref name="index"/> as straight Bgra32 at its
        /// own size, four bytes a pixel and no padding. A GIF's frame is its
        /// own rectangle, clear where it shows what lies under it. Throws
        /// FileFormatException when the file does not decode whole, and
        /// OverflowException past <see cref="PixelBudget"/>.</summary>
        internal static byte[] DecodeFrame(Picture picture, int index)
        {
            var frame = picture.Frames[index];
            long canvasPixels = (long)picture.Width * picture.Height;
            if (canvasPixels > PixelBudget) throw new OverflowException("The picture is larger than the box decodes.");
            if (picture.Kind != Kind.Gif) return DecodeWhole(picture, out _, out _, 0, 0);
            var info = new SKImageInfo(picture.Width, picture.Height, SKColorType.Bgra8888, SKAlphaType.Unpremul);
            var canvas = new byte[checked((int)(canvasPixels * 4))];
            SKCodecResult result;
            lock (picture)
            {
                var codec = picture.Open(out var infos);
                // Each frame alone: Skia draws a frame over the one it needs
                // first, and told that the zeroed canvas holds that one, it
                // draws the frame over nothing. A frame after one that
                // restores the previous canvas names its required frame, since
                // Skia's SkCodec::handleFrameIndex refuses that one as the
                // prior.
                int prior = -1;
                if (index > 0 && index < infos.Length && infos[index].RequiredFrame >= 0)
                    prior = infos[index - 1].DisposalMethod == SKCodecAnimationDisposalMethod.RestorePrevious
                        ? infos[index].RequiredFrame : index - 1;
                var options = new SKCodecOptions(index, prior) { ZeroInitialized = SKZeroInitialized.Yes };
                var handle = GCHandle.Alloc(canvas, GCHandleType.Pinned);
                try { result = codec.GetPixels(info, handle.AddrOfPinnedObject(), info.RowBytes, options); }
                finally { handle.Free(); }
                // A frame that did not decode whole leaves the decoder in the
                // middle of it.
                if (result != SKCodecResult.Success || index == picture.Frames.Length - 1) picture.Close();
            }
            Settle(result, picture.Kind, canvas);
            // The frame's own rectangle, within the canvas.
            var own = new byte[frame.Width * frame.Height * 4];
            int left = Math.Clamp(frame.Left, 0, picture.Width), top = Math.Clamp(frame.Top, 0, picture.Height);
            int width = Math.Min(frame.Width, picture.Width - left), height = Math.Min(frame.Height, picture.Height - top);
            for (int y = 0; y < height && width > 0; y++)
                Buffer.BlockCopy(canvas, ((top + y) * picture.Width + left) * 4, own, y * frame.Width * 4, width * 4);
            return own;
        }

        /// <summary>A picture of four bytes a pixel, turned onto its side or
        /// not and then mirrored across or down.</summary>
        internal static byte[] Turn(byte[] pixels, int width, int height, bool onItsSide, bool across, bool down)
        {
            var turned = new byte[width * height * 4];
            var from = MemoryMarshal.Cast<byte, uint>(pixels);
            var to = MemoryMarshal.Cast<byte, uint>(turned.AsSpan());
            int wide = onItsSide ? height : width, high = onItsSide ? width : height;
            for (int y = 0; y < high; y++)
                for (int x = 0; x < wide; x++)
                {
                    int ownX = across ? wide - 1 - x : x, ownY = down ? high - 1 - y : y;
                    to[y * wide + x] = onItsSide ? from[ownX * width + ownY] : from[ownY * width + ownX];
                }
            return turned;
        }

        /// <summary>A still file's picture, or a GIF's first frame, as
        /// straight Bgra32 at <paramref name="width"/> by
        /// <paramref name="height"/>, or at its own size when either is
        /// zero.</summary>
        internal static byte[] DecodeAt(Picture picture, int width, int height)
        {
            int ownWidth = picture.Frames[0].Width, ownHeight = picture.Frames[0].Height;
            if (width <= 0 || height <= 0) { width = ownWidth; height = ownHeight; }
            byte[] own;
            int gotWidth = ownWidth, gotHeight = ownHeight;
            if (picture.Kind == Kind.Gif) own = DecodeFrame(picture, 0);
            else own = DecodeWhole(picture, out gotWidth, out gotHeight, width, height);
            if (gotWidth == width && gotHeight == height) return own;
            return Scale(own, gotWidth, gotHeight, width, height, straight: true);
        }

        /// <summary>A still file whole, as straight Bgra32. Its size is its
        /// own, or a smaller one its decoder makes that is no smaller than
        /// <paramref name="atLeastWidth"/> by
        /// <paramref name="atLeastHeight"/>: a JPEG at a half, a quarter or
        /// an eighth, which is where WIC's scaler starts a JPEG from too, and
        /// a JPEG or WebP past the budget at the largest size within it.
        /// The file's own color profile is converted to sRGB, as WPF
        /// converts it in a decoder's frame and in a BitmapImage, except a
        /// gray picture's (BitmapImage.cs 513-523).</summary>
        static byte[] DecodeWhole(Picture picture, out int width, out int height, int atLeastWidth, int atLeastHeight)
        {
            if (picture.Kind == Kind.Tiff)
            {
                (width, height) = (picture.Width, picture.Height);
                return BoxTiff.Decode(picture.Bytes);
            }
            using var data = SKData.CreateCopy(picture.Bytes);
            using var codec = SKCodec.Create(data) ?? throw new FileFormatException("The picture no longer decodes.");
            var size = new SKSizeI(picture.Width, picture.Height);
            if (picture.Kind == Kind.Jpeg && atLeastWidth > 0 && atLeastHeight > 0)
                foreach (float part in new[] { 0.125f, 0.25f, 0.5f })
                {
                    var reduced = codec.GetScaledDimensions(part);
                    if (reduced.Width < atLeastWidth || reduced.Height < atLeastHeight) continue;
                    size = reduced;
                    break;
                }
            if ((long)size.Width * size.Height > PixelBudget)
            {
                if (picture.Kind is not (Kind.Jpeg or Kind.Webp)) throw new OverflowException("The picture is larger than the box decodes.");
                float scale = (float)Math.Sqrt((double)PixelBudget / ((long)size.Width * size.Height));
                if (atLeastWidth > 0 && atLeastHeight > 0)
                    scale = Math.Max(scale, Math.Max((float)atLeastWidth / size.Width, (float)atLeastHeight / size.Height));
                size = codec.GetScaledDimensions(Math.Min(1f, scale));
                if ((long)size.Width * size.Height > PixelBudget || size.Width <= 0 || size.Height <= 0)
                    throw new OverflowException("The picture is larger than the box decodes.");
            }
            width = size.Width;
            height = size.Height;
            var space = codec.Info.ColorType != SKColorType.Gray8 && HasProfile(picture) ? SKColorSpace.CreateSrgb() : null;
            var info = new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Unpremul, space);
            var pixels = new byte[checked(width * height * 4)];
            var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
            SKCodecResult result;
            try { result = codec.GetPixels(info, handle.AddrOfPinnedObject(), info.RowBytes, new SKCodecOptions(SKZeroInitialized.Yes)); }
            finally { handle.Free(); }
            Settle(result, picture.Kind, pixels);
            if (picture.Kind == Kind.Ico) BoxIcons.ByMask(picture.Bytes, pixels, width, height);
            return pixels;
        }

        /// <summary>Whether the file carries an ICC profile: a PNG's iCCP
        /// chunk, a JPEG's APP2 segment or a WebP's ICCP chunk. A PNG's gAMA
        /// and cHRM are no profile to WPF, and Skia would apply them.</summary>
        static bool HasProfile(Picture picture)
        {
            var b = picture.Bytes;
            bool Is4(int at, string name) => at + 4 <= b.Length && b[at] == name[0] && b[at + 1] == name[1] && b[at + 2] == name[2] && b[at + 3] == name[3];
            switch (picture.Kind)
            {
                case Kind.Png:
                    for (long at = 8; at + 8 <= b.Length;)
                    {
                        int p = (int)at;
                        if (Is4(p + 4, "iCCP")) return true;
                        if (Is4(p + 4, "IDAT")) return false;
                        at += 12 + (uint)(b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]);
                    }
                    return false;
                case Kind.Webp:
                    for (long at = 12; at + 8 <= b.Length;)
                    {
                        int p = (int)at;
                        if (Is4(p, "ICCP")) return true;
                        if (Is4(p, "VP8 ") || Is4(p, "VP8L")) return false;
                        long length = (uint)(b[p + 7] << 24 | b[p + 6] << 16 | b[p + 5] << 8 | b[p + 4]);
                        at += 8 + length + (length & 1);
                    }
                    return false;
                case Kind.Jpeg:
                    for (int at = 2; at + 4 <= b.Length && b[at] == 0xFF;)
                    {
                        if (b[at + 1] == 0xFF) { at++; continue; }
                        if (b[at + 1] == 0xDA) return false;
                        if (b[at + 1] == 0xE2 && Is4(at + 4, "ICC_") && Is4(at + 8, "PROF")) return true;
                        at += 2 + (b[at + 2] << 8 | b[at + 3]);
                    }
                    return false;
                default:
                    return false;
            }
        }

        /// <summary>What WIC makes of a damaged file, measured on Windows
        /// with files cut short and files with a byte changed: a PNG, a GIF
        /// or a JPEG keeps what decoded, with the rest clear in the first
        /// two and mid-gray in a JPEG. A BMP or a WebP that breaks off gives
        /// no picture, and the caller gets FileFormatException. An icon, whose
        /// pictures are BMPs and PNGs, was not measured and gives none.</summary>
        static void Settle(SKCodecResult result, Kind kind, byte[] pixels)
        {
            if (result == SKCodecResult.Success) return;
            if (result is not (SKCodecResult.IncompleteInput or SKCodecResult.ErrorInInput) || kind is Kind.Bmp or Kind.Webp or Kind.Ico)
                throw new FileFormatException("The picture does not decode: " + result + ".");
            if (kind != Kind.Jpeg) return;
            for (int i = 0; i < pixels.Length; i += 4)
                if (pixels[i + 3] == 0)
                {
                    pixels[i] = pixels[i + 1] = pixels[i + 2] = 128;
                    pixels[i + 3] = 255;
                }
        }

        // ---- Pixels ----

        static bool Is(PixelFormat format, PixelFormat other) => format.Equals(other);

        /// <summary>Whether the box can read pixels of this format.</summary>
        internal static bool Readable(PixelFormat format) =>
            Is(format, PixelFormats.Bgra32) || Is(format, PixelFormats.Pbgra32) || Is(format, PixelFormats.Bgr32)
            || Is(format, PixelFormats.Bgr24) || Is(format, PixelFormats.Rgb24) || Is(format, PixelFormats.Gray8);

        /// <summary>The pixels in <paramref name="to"/>, Bgra32 or Pbgra32,
        /// four bytes a pixel and no padding, or null when the box does not
        /// convert between the two formats. Straight and premultiplied
        /// values round as WIC's converter does: c times a, plus 127, over
        /// 255 one way, and c times 255 shifted left 16 over a, shifted back
        /// 16, the other, which gives 0 at alpha 0.</summary>
        internal static byte[] Convert(byte[] pixels, int stride, int width, int height, PixelFormat from, PixelFormat to)
        {
            if (pixels == null || width <= 0 || height <= 0) return null;
            bool toPre = Is(to, PixelFormats.Pbgra32);
            if (!toPre && !Is(to, PixelFormats.Bgra32)) return null;
            if (!Readable(from)) return null;
            int bpp = from.BitsPerPixel / 8;
            if (stride < width * bpp || (long)stride * (height - 1) + width * bpp > pixels.Length) return null;
            var o = new byte[width * height * 4];
            bool fromPre = Is(from, PixelFormats.Pbgra32), fromStraight = Is(from, PixelFormats.Bgra32);
            bool fromBgr32 = Is(from, PixelFormats.Bgr32), fromBgr24 = Is(from, PixelFormats.Bgr24), fromRgb24 = Is(from, PixelFormats.Rgb24);
            for (int y = 0; y < height; y++)
            {
                int s = y * stride, d = y * width * 4;
                for (int x = 0; x < width; x++, d += 4, s += bpp)
                {
                    byte b, g, r, a = 255;
                    if (fromPre || fromStraight || fromBgr32 || fromBgr24)
                    {
                        b = pixels[s]; g = pixels[s + 1]; r = pixels[s + 2];
                        if (fromPre || fromStraight) a = pixels[s + 3];
                    }
                    else if (fromRgb24) { r = pixels[s]; g = pixels[s + 1]; b = pixels[s + 2]; }
                    else { b = g = r = pixels[s]; }
                    if (fromPre && !toPre)
                    {
                        b = Unpremultiply(b, a); g = Unpremultiply(g, a); r = Unpremultiply(r, a);
                    }
                    else if (!fromPre && toPre && a != 255)
                    {
                        b = Premultiply(b, a); g = Premultiply(g, a); r = Premultiply(r, a);
                    }
                    o[d] = b; o[d + 1] = g; o[d + 2] = r; o[d + 3] = a;
                }
            }
            return o;
        }

        /// <summary>A picture as a PNG file, as WPF's PngBitmapEncoder saves
        /// one: straight values, with alpha where the picture's format has
        /// it. The file differs in its bytes, since WIC packs it otherwise and
        /// also writes the dots an inch and the color space, which PadForge
        /// reads back from no picture of its own. Options given in place of
        /// the library's own change the file's size and the time it takes,
        /// and none of its pixels.</summary>
        internal static byte[] EncodePng(BitmapSource source, SKPngEncoderOptions? options = null)
        {
            if (!Ready) throw new NotSupportedException("The box has no picture library to write a PNG file with.");
            int width = source.PixelWidth, height = source.PixelHeight;
            byte[] pixels = Convert(source.PixelsNow, source.Stride, width, height, source.Format, PixelFormats.Bgra32)
                ?? throw new NotSupportedException("The box writes no PNG file from this picture's pixels.");
            bool alpha = Is(source.Format, PixelFormats.Bgra32) || Is(source.Format, PixelFormats.Pbgra32);
            var info = new SKImageInfo(width, height, SKColorType.Bgra8888, alpha ? SKAlphaType.Unpremul : SKAlphaType.Opaque);
            using var image = SKImage.FromPixelCopy(info, pixels, width * 4);
            using var pixmap = image?.PeekPixels();
            using var png = options is { } packed ? pixmap?.Encode(packed) : image?.Encode(SKEncodedImageFormat.Png, 100);
            return png?.ToArray() ?? throw new IOException("The PNG file was not written.");
        }

        /// <summary>A picture as the bytes of a JPEG file. A JPEG has no
        /// clear ground, so the alpha is left out.</summary>
        internal static byte[] EncodeJpeg(BitmapSource source, int quality)
        {
            if (!Ready) throw new NotSupportedException("The box has no picture library to write a JPEG file with.");
            int width = source.PixelWidth, height = source.PixelHeight;
            byte[] pixels = Convert(source.PixelsNow, source.Stride, width, height, source.Format, PixelFormats.Bgra32)
                ?? throw new NotSupportedException("The box writes no JPEG file from this picture's pixels.");
            using var image = SKImage.FromPixelCopy(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Opaque), pixels, width * 4);
            using var jpeg = image?.Encode(SKEncodedImageFormat.Jpeg, quality);
            return jpeg?.ToArray() ?? throw new IOException("The JPEG file was not written.");
        }

        internal static byte Premultiply(byte c, byte a) => (byte)((c * a + 127) / 255);

        internal static byte Unpremultiply(byte p, byte a) => a == 0 ? (byte)0 : (byte)Math.Min(255, (p * ((255 << 16) / a)) >> 16);

        /// <summary>Bgra32 or Pbgra32 pixels, four bytes a pixel and no
        /// padding, scaled to <paramref name="toWidth"/> by
        /// <paramref name="toHeight"/> as WIC's Fant mode does. The two axes
        /// are weighed without rounding and each value is rounded once, which
        /// gave WIC's own bytes for PNG files made smaller and larger. WIC
        /// scales a <paramref name="straight"/> picture premultiplied, and so
        /// does this.</summary>
        internal static byte[] Scale(byte[] pixels, int width, int height, int toWidth, int toHeight, bool straight)
        {
            var o = new byte[checked(toWidth * toHeight * 4)];
            var across = Fant(width, toWidth);
            var down = Fant(height, toHeight);
            int values = toWidth * 4;
            var sum = new double[values];
            var source = new byte[width * 4];
            // The source rows scaled across so far. A target row starts on
            // the last two the one above it used, so four are enough.
            var rows = new double[4][];
            var held = new[] { -1, -1, -1, -1 };
            for (int y = 0; y < toHeight; y++)
            {
                Array.Clear(sum);
                for (int i = 0; i < down[y].Weights.Length; i++)
                {
                    double weight = down[y].Weights[i];
                    if (weight == 0) continue;
                    int row = down[y].First + i, slot = row & 3;
                    var line = rows[slot] ??= new double[values];
                    if (held[slot] != row)
                    {
                        Buffer.BlockCopy(pixels, row * width * 4, source, 0, source.Length);
                        for (int s = 0; straight && s < source.Length; s += 4)
                            if (source[s + 3] is byte a && a != 255)
                            {
                                source[s] = Premultiply(source[s], a);
                                source[s + 1] = Premultiply(source[s + 1], a);
                                source[s + 2] = Premultiply(source[s + 2], a);
                            }
                        Across(source, across, line);
                        held[slot] = row;
                    }
                    for (int v = 0; v < values; v++) sum[v] += line[v] * weight;
                }
                int d = y * values;
                for (int v = 0; v < values; v++) o[d + v] = (byte)Math.Clamp((int)(sum[v] + 0.5), 0, 255);
            }
            return straight ? Convert(o, values, toWidth, toHeight, PixelFormats.Pbgra32, PixelFormats.Bgra32) : o;
        }

        static void Across(byte[] row, Share[] shares, double[] line)
        {
            for (int x = 0; x < shares.Length; x++)
            {
                double b = 0, g = 0, r = 0, a = 0;
                int s = shares[x].First * 4;
                foreach (double weight in shares[x].Weights)
                {
                    b += row[s] * weight; g += row[s + 1] * weight; r += row[s + 2] * weight; a += row[s + 3] * weight;
                    s += 4;
                }
                line[x * 4] = b; line[x * 4 + 1] = g; line[x * 4 + 2] = r; line[x * 4 + 3] = a;
            }
        }

        /// <summary>What one target pixel takes along an axis: the source
        /// pixels from First on, each by its weight.</summary>
        readonly struct Share
        {
            internal Share(int first, double[] weights) { First = first; Weights = weights; }
            internal readonly int First;
            internal readonly double[] Weights;
        }

        /// <summary>The weights of Karl Fant's method ("A Nonaliasing,
        /// Real-Time Spatial Transform Technique", IEEE Computer Graphics and
        /// Applications, January 1986) from <paramref name="from"/> pixels to
        /// <paramref name="to"/>. It walks both rows at once. Each step takes
        /// what is left of the source pixel or of the target pixel, whichever
        /// is less, at a value on the line from the source pixel to the next
        /// one, placed by how much of the source pixel is left.</summary>
        static Share[] Fant(int from, int to)
        {
            var shares = new Share[to];
            double each = (double)from / to, scale = (double)to / from;
            double source = 1, target = each;
            int at = 0, last = from - 1;
            var weights = new double[(int)Math.Ceiling(each) + 3];
            for (int x = 0; x < to; x++)
            {
                int first = at;
                Array.Clear(weights);
                bool filled;
                do
                {
                    filled = source >= target - 1e-12;
                    double step = filled ? target : source;
                    weights[at - first] += source * step;
                    weights[Math.Min(last, at + 1) - first] += (1 - source) * step;
                    if (filled) source -= step;
                    else
                    {
                        target -= step;
                        source = 1;
                        at = Math.Min(last, at + 1);
                    }
                } while (!filled);
                target = each;
                var own = new double[Math.Min(last, at + 1) - first + 1];
                for (int i = 0; i < own.Length; i++) own[i] = weights[i] * scale;
                shares[x] = new Share(first, own);
            }
            return shares;
        }

        /// <summary>WPF's CopyPixels (BitmapSource.cs 634-718): the
        /// rectangle, all of the picture when its width or height is zero,
        /// row by row into the array at <paramref name="stride"/> bytes a
        /// row from element <paramref name="offset"/>, with WPF's checks.
        /// Copies nothing when the picture holds no pixels.</summary>
        internal static void CopyOut(BitmapSource source, Int32Rect rect, Array into, int stride, int offset)
        {
            ArgumentNullException.ThrowIfNull(into);
            if (into.Rank != 1) throw new ArgumentException("Only single dimensional arrays are supported for the requested action.", nameof(into));
            if (offset < 0) throw new OverflowException("The value is out of range.");
            int size = into switch
            {
                byte[] => 1,
                short[] or ushort[] => 2,
                int[] or uint[] or float[] => 4,
                double[] => 8,
                _ => throw new ArgumentException("The array type is not valid for pixel data."),
            };
            if (offset >= into.Length) throw new IndexOutOfRangeException();
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(stride);
            if (rect.Width <= 0) rect.Width = source.PixelWidth;
            if (rect.Height <= 0) rect.Height = source.PixelHeight;
            ArgumentOutOfRangeException.ThrowIfGreaterThan(rect.Width, source.PixelWidth, "sourceRect.Width");
            ArgumentOutOfRangeException.ThrowIfGreaterThan(rect.Height, source.PixelHeight, "sourceRect.Height");
            int minStride = checked((rect.Width * source.Format.BitsPerPixel + 7) / 8);
            ArgumentOutOfRangeException.ThrowIfLessThan(stride, minStride);
            long bufferSize = (long)size * (into.Length - offset);
            long needed = (long)stride * (rect.Height - 1) + minStride;
            ArgumentOutOfRangeException.ThrowIfLessThan(bufferSize, needed);
            if (rect.X < 0 || rect.Y < 0 || rect.X + rect.Width > source.PixelWidth || rect.Y + rect.Height > source.PixelHeight)
                throw new ArgumentException("The parameter is incorrect.");
            byte[] pixels = source.PixelsNow;
            int bpp = source.Format.BitsPerPixel;
            if (pixels == null || source.Stride <= 0 || bpp % 8 != 0) return;
            int start = offset * size;
            for (int y = 0; y < rect.Height; y++)
            {
                int from = (rect.Y + y) * source.Stride + rect.X * (bpp / 8);
                if (from + minStride > pixels.Length) break;
                Buffer.BlockCopy(pixels, from, into, start + y * stride, minStride);
            }
        }

        /// <summary>The bytes of an array BitmapSource.Create is given, as
        /// WPF reads them: byte, short, int, float and double arrays alike,
        /// in the machine's byte order. Null for any other array.</summary>
        internal static byte[] BytesOf(Array pixels)
        {
            if (pixels is not (byte[] or short[] or ushort[] or int[] or uint[] or float[] or double[])) return null;
            int length = Buffer.ByteLength(pixels);
            var o = new byte[length];
            Buffer.BlockCopy(pixels, 0, o, 0, length);
            return o;
        }

        // ---- Drawing ----

        /// <summary>One step a DrawingContext records.</summary>
        internal abstract class Step { }

        internal sealed class ShapeStep : Step
        {
            internal bool Ellipse;
            internal Brush Fill;
            internal Pen Pen;
            internal Rect Rect;
            internal double RadiusX, RadiusY;
        }

        internal sealed class LineStep : Step
        {
            internal Pen Pen;
            internal Point From, To;
        }

        internal sealed class ImageStep : Step
        {
            internal ImageSource Image;
            internal Rect Rect;
        }

        internal sealed class GeometryStep : Step
        {
            internal Brush Fill;
            internal Pen Pen;
            internal Geometry Shape;
        }

        internal sealed class PushStep : Step
        {
            internal Transform Transform;
            internal Geometry Clip;
            internal double? Opacity;
            internal Brush Mask;
        }

        internal sealed class PopStep : Step { }

        /// <summary>A FormattedText as DrawText met it: WPF turns the text
        /// into glyph runs then, so a later change to it draws nothing new
        /// (FormattedText.cs 1735-1770).</summary>
        internal sealed class TextStep : Step
        {
            internal BoxText.Layout Layout;
            internal Point At;
        }

        /// <summary>Draws <paramref name="visual"/> over what
        /// <paramref name="target"/> holds, as WPF's RenderTargetBitmap.Render
        /// does: the visual's own drawing, then its children, each under the
        /// visual's transform.</summary>
        internal static void Render(RenderTargetBitmap target, Visual visual)
        {
            if (visual == null || target.Pixels == null || !Ready) return;
            int width = target.PixelWidth, height = target.PixelHeight;
            if (width <= 0 || height <= 0 || target.Stride < width * 4) return;
            var info = new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul);
            var handle = GCHandle.Alloc(target.Pixels, GCHandleType.Pinned);
            var images = new Dictionary<ImageSource, SKImage>(ReferenceEqualityComparer.Instance);
            try
            {
                using var surface = SKSurface.Create(info, handle.AddrOfPinnedObject(), target.Stride);
                if (surface == null) return;
                var canvas = surface.Canvas;
                canvas.Scale((float)(target.DpiX / 96.0), (float)(target.DpiY / 96.0));
                Draw(canvas, visual, images, 0);
            }
            finally
            {
                foreach (var image in images.Values) image?.Dispose();
                handle.Free();
            }
        }

        /// <summary>One visual and its children. RenderOptions' scaling and
        /// edge modes count for an element alone (Hints), and TextOptions'
        /// rendering mode for none: WPF acts on them for a UIElement, a
        /// FrameworkElement or a DrawingGroup (UIElement.cs 73-88,
        /// FrameworkElement.cs 2398, DrawingGroup.cs 862-875), so on Windows
        /// PadForge's settings on a DrawingVisual leave pictures scaled
        /// linearly and edges and text smooth.</summary>
        static void Draw(SKCanvas canvas, Visual visual, Dictionary<ImageSource, SKImage> images, int depth)
        {
            if (visual == null || depth > 64) return;
            int saved = canvas.Save();
            try
            {
                var drawing = visual as DrawingVisual;
                if (drawing?.Transform != null)
                {
                    var m = MatrixOf(drawing.Transform);
                    canvas.Concat(in m);
                }
                if (drawing?.Effect is DropShadowEffect { ShadowDepth: 0 } shadow) Shadowed(canvas, drawing, shadow, images, depth);
                else Content(canvas, visual, images, depth);
            }
            finally { canvas.RestoreToCount(saved); }
        }

        /// <summary>How an element asks for its drawing: its edges on whole
        /// pixels in place of smooth ones, and how its pictures are
        /// scaled.</summary>
        readonly record struct Hints(bool Aliased, BitmapScalingMode Scaling)
        {
            internal static Hints Of(UIElement element) => new(
                element.GetValue(RenderOptions.EdgeModeProperty) is EdgeMode.Aliased,
                element.GetValue(RenderOptions.BitmapScalingModeProperty) is BitmapScalingMode mode ? mode : BitmapScalingMode.Unspecified);

            /// <summary>WPF's high quality averages all the pixels that fall
            /// into one, and Skia's mipmaps come close to that. The usual mode
            /// looks at the four nearest.</summary>
            internal SKSamplingOptions Sampling => Scaling switch
            {
                BitmapScalingMode.NearestNeighbor => new(SKFilterMode.Nearest, SKMipmapMode.None),
                BitmapScalingMode.HighQuality => new(SKFilterMode.Linear, SKMipmapMode.Linear),
                _ => new(SKFilterMode.Linear, SKMipmapMode.None),
            };
        }

        /// <summary>A visual's own drawing, then its children. An element's
        /// drawing is what its OnRender makes at its size.</summary>
        static void Content(SKCanvas canvas, Visual visual, Dictionary<ImageSource, SKImage> images, int depth)
        {
            if (visual is DrawingVisual drawing) Play(canvas, drawing.Steps, images);
            else if (visual is UIElement element) Play(canvas, element.Rendered(), images, Hints.Of(element));
            if (visual is ContainerVisual container)
                foreach (var child in container.Children) Draw(canvas, child, images, depth + 1);
        }

        /// <summary>The widest blur WPF's renderer makes, in pixels
        /// (WpfGfx/core/resources/BlurEffect.h 271).</summary>
        const int MostBlur = 100;

        /// <summary>A visual over a drop shadow with no depth, which is the
        /// shadow under a theme's logo (ThemePicture.cs 98-101). As WPF's
        /// software renderer does it (WpfGfx/core/resources/DropShadow-
        /// Effect.cpp 78-371), the visual is drawn by itself, its alpha is
        /// blurred, and the shadow goes under every pixel that is not
        /// opaque. The blur's radius is in whole pixels at the canvas's
        /// smaller scale (BlurEffect.cpp 241-277).</summary>
        static void Shadowed(SKCanvas canvas, Visual visual, DropShadowEffect shadow, Dictionary<ImageSource, SKImage> images, int depth)
        {
            var area = canvas.DeviceClipBounds;
            if (area.Width <= 0 || area.Height <= 0) return;
            var matrix = canvas.TotalMatrix;
            double scale = Math.Min(Math.Sqrt(matrix.ScaleX * matrix.ScaleX + matrix.SkewY * matrix.SkewY),
                Math.Sqrt(matrix.ScaleY * matrix.ScaleY + matrix.SkewX * matrix.SkewX));
            int radius = (int)Math.Min(MostBlur, (int)Math.Max(0, shadow.BlurRadius) * scale);
            // What stands up to a radius outside the canvas throws a shadow onto it.
            area.Inflate(radius, radius);
            var info = new SKImageInfo(area.Width, area.Height, SKColorType.Bgra8888, SKAlphaType.Premul);
            var pixels = new byte[(long)info.Width * info.Height * 4];
            var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
            try
            {
                using var surface = SKSurface.Create(info, handle.AddrOfPinnedObject(), info.Width * 4);
                if (surface == null) return;
                var moved = matrix.PostConcat(SKMatrix.CreateTranslation(-area.Left, -area.Top));
                surface.Canvas.SetMatrix(in moved);
                Content(surface.Canvas, visual, images, depth);
                surface.Flush();
            }
            finally { handle.Free(); }
            Shade(pixels, info.Width, info.Height, radius, shadow.Color, (int)(Math.Clamp(shadow.Opacity, 0, 1) * 255));
            using var done = SKImage.FromPixelCopy(info, pixels, info.Width * 4);
            if (done == null) return;
            canvas.Save();
            canvas.ResetMatrix();
            canvas.DrawImage(done, area.Left, area.Top);
            canvas.Restore();
        }

        /// <summary>Puts the shadow of <paramref name="pixels"/>, which are
        /// premultiplied Bgra, under them, all but the outer
        /// <paramref name="radius"/> pixels, which lie off the canvas. The
        /// blur runs down each column and then along each line, and rounds
        /// after each, and the shares are cut to whole numbers, as in
        /// DropShadowEffect.cpp 271-331 and BlurEffect.cpp 2169-2216.</summary>
        static void Shade(byte[] pixels, int width, int height, int radius, Color color, int opacity)
        {
            if (opacity == 0) return;
            var alpha = new byte[width * height];
            int left = width, right = -1, top = height, bottom = -1;
            for (int y = 0, i = 0; y < height; y++)
                for (int x = 0; x < width; x++, i++)
                {
                    byte a = pixels[i * 4 + 3];
                    if (a == 0) continue;
                    alpha[i] = a;
                    if (x < left) left = x;
                    if (x > right) right = x;
                    if (y < top) top = y;
                    bottom = y;
                }
            if (right < 0) return;
            float[] shares = Gaussian(radius);
            var column = new byte[width];
            for (int y = Math.Max(radius, top - radius); y <= Math.Min(height - radius - 1, bottom + radius); y++)
            {
                for (int x = left; x <= right; x++)
                {
                    float sum = 0;
                    for (int k = 0, at = (y - radius) * width + x; k < shares.Length; k++, at += width) sum += shares[k] * alpha[at];
                    column[x] = (byte)Math.Clamp((int)MathF.Round(sum), 0, 255);
                }
                for (int x = Math.Max(radius, left - radius); x <= Math.Min(width - radius - 1, right + radius); x++)
                {
                    int own = alpha[y * width + x];
                    if (own == 255) continue;
                    float sum = 0;
                    for (int k = 0; k < shares.Length; k++) sum += shares[k] * column[x - radius + k];
                    int share = Math.Clamp((int)MathF.Round(sum), 0, 255) * (255 - own) * opacity / 65536;
                    int at = (y * width + x) * 4;
                    pixels[at] = (byte)(pixels[at] + share * color.B / 255);
                    pixels[at + 1] = (byte)(pixels[at + 1] + share * color.G / 255);
                    pixels[at + 2] = (byte)(pixels[at + 2] + share * color.R / 255);
                    pixels[at + 3] = (byte)(own + share);
                }
            }
        }

        /// <summary>The blur's shares from one radius before a pixel to one
        /// after it: a bell curve whose deviation is a third of the radius,
        /// evened out to add up to 1 (BlurEffect.cpp 286-406).</summary>
        static float[] Gaussian(int radius)
        {
            var half = new float[radius + 1];
            double deviation = radius / 3.0, sum = 0;
            for (int i = 0; i <= radius; i++)
            {
                half[i] = radius == 0 ? 1 : (float)(1.0 / (deviation * Math.Sqrt(2 * Math.PI)) * Math.Exp(-((double)i * i) / (2 * deviation * deviation)));
                sum += i == 0 ? half[i] : 2.0 * half[i];
            }
            float rest = (float)((1 - sum) / (2.0 * radius + 1));
            var shares = new float[2 * radius + 1];
            for (int i = 0; i <= radius; i++) shares[radius - i] = shares[radius + i] = half[i] + rest;
            return shares;
        }

        static void Play(SKCanvas canvas, List<Step> steps, Dictionary<ImageSource, SKImage> images, Hints hints = default)
        {
            if (steps == null) return;
            var pushed = new Stack<Pushed>();
            foreach (var step in steps)
            {
                switch (step)
                {
                    case ShapeStep shape:
                        DrawShape(canvas, shape, hints.Aliased);
                        break;
                    case GeometryStep geometry:
                        DrawGeometry(canvas, geometry, hints.Aliased);
                        break;
                    case LineStep line when hints.Aliased:
                        using (var linePath = BoxGeometry.PathOf(new LineGeometry(line.From, line.To)))
                            Draw(canvas, linePath, null, line.Pen, true);
                        break;
                    case LineStep line:
                        using (var linePaint = Stroke(line.Pen))
                            if (linePaint != null)
                                canvas.DrawLine((float)line.From.X, (float)line.From.Y, (float)line.To.X, (float)line.To.Y, linePaint);
                        break;
                    case ImageStep image:
                    {
                        var r = image.Rect;
                        if (r.Width <= 0 || r.Height <= 0 || ImageOf(image.Image, images) is not SKImage picture) break;
                        using var imagePaint = new SKPaint { IsAntialias = !hints.Aliased };
                        int before = canvas.Save();
                        // Skia rounds an edge that falls on a pixel's center to
                        // the right, and WPF to the left (Paint).
                        if (hints.Aliased) canvas.SetMatrix(canvas.TotalMatrix.PostConcat(SKMatrix.CreateTranslation(-1 / 32f, -1 / 32f)));
                        canvas.DrawImage(picture, SKRect.Create((float)r.X, (float)r.Y, (float)r.Width, (float)r.Height),
                            hints.Sampling, imagePaint);
                        canvas.RestoreToCount(before);
                        break;
                    }
                    case TextStep text:
                        BoxText.Draw(canvas, text.Layout, text.At);
                        break;
                    case PushStep push:
                        pushed.Push(Push(canvas, push));
                        break;
                    case PopStep:
                        if (pushed.Count > 0) Pop(canvas, pushed.Pop());
                        break;
                }
            }
            while (pushed.Count > 0) Pop(canvas, pushed.Pop());
        }

        /// <summary>What a push leaves for its pop: the canvas's count to go
        /// back to, and the gradient its layer is weighed by.</summary>
        readonly record struct Pushed(int Count, LinearGradientBrush Mask);

        static void Pop(SKCanvas canvas, Pushed pushed)
        {
            if (pushed.Mask != null)
            {
                using var shader = MaskOf(pushed.Mask);
                using var weigh = new SKPaint { Shader = shader, BlendMode = SKBlendMode.DstIn };
                canvas.DrawPaint(weigh);
            }
            canvas.RestoreToCount(pushed.Count);
        }

        /// <summary>A gradient's alpha as a mask. Its colors change nothing,
        /// as in WPF.</summary>
        static SKShader MaskOf(LinearGradientBrush brush)
        {
            var stops = new List<GradientStop>(brush.GradientStops);
            stops.Sort((a, b) => a.Offset.CompareTo(b.Offset));
            var colors = new SKColor[stops.Count];
            var places = new float[stops.Count];
            for (int i = 0; i < colors.Length; i++)
            {
                colors[i] = new SKColor(0, 0, 0, Alpha(stops[i].Color.A / 255.0, brush.Opacity));
                places[i] = (float)stops[i].Offset;
            }
            return SKShader.CreateLinearGradient(new SKPoint((float)brush.StartPoint.X, (float)brush.StartPoint.Y),
                new SKPoint((float)brush.EndPoint.X, (float)brush.EndPoint.Y), colors, places, SKShaderTileMode.Clamp);
        }

        static Pushed Push(SKCanvas canvas, PushStep push)
        {
            if (push.Opacity is double opacity)
            {
                using var layer = new SKPaint { Color = new SKColor(255, 255, 255, Alpha(1, opacity)) };
                return new Pushed(canvas.SaveLayer(layer), null);
            }
            if (push.Mask != null)
            {
                // A solid mask is an opacity. A linear gradient in the drawing's
                // own units weighs what is drawn under it, at its pop. Any other
                // mask is not applied.
                if (push.Mask is SolidColorBrush solid)
                {
                    using var layer = new SKPaint { Color = new SKColor(255, 255, 255, Alpha(solid.Color.A / 255.0, solid.Opacity)) };
                    return new Pushed(canvas.SaveLayer(layer), null);
                }
                if (push.Mask is LinearGradientBrush { MappingMode: BrushMappingMode.Absolute, SpreadMethod: GradientSpreadMethod.Pad, GradientStops.Count: >= 2 } gradient)
                    return new Pushed(canvas.SaveLayer(null), gradient);
                return new Pushed(canvas.Save(), null);
            }
            int saved = canvas.Save();
            if (push.Transform != null)
            {
                var m = MatrixOf(push.Transform);
                canvas.Concat(in m);
            }
            else if (push.Clip != null)
            {
                using var path = ClipPath(push.Clip);
                if (path == null) canvas.ClipRect(SKRect.Empty, SKClipOperation.Intersect, false);
                else canvas.ClipPath(path, SKClipOperation.Intersect, antialias: true);
            }
            return new Pushed(saved, null);
        }

        /// <summary>A rectangle's or an ellipse's outline as a clip, under
        /// the geometry's own transform. Null for any other geometry, which
        /// clips everything away.</summary>
        static SKPath ClipPath(Geometry geometry)
        {
            using var builder = new SKPathBuilder();
            switch (geometry)
            {
                case RectangleGeometry rect:
                {
                    var r = SKRect.Create((float)rect.Rect.X, (float)rect.Rect.Y, (float)rect.Rect.Width, (float)rect.Rect.Height);
                    if (rect.RadiusX > 0 && rect.RadiusY > 0) builder.AddRoundRect(r, (float)rect.RadiusX, (float)rect.RadiusY, SKPathDirection.Clockwise);
                    else builder.AddRect(r, SKPathDirection.Clockwise);
                    break;
                }
                case EllipseGeometry ellipse:
                    builder.AddOval(SKRect.Create((float)(ellipse.Center.X - ellipse.RadiusX), (float)(ellipse.Center.Y - ellipse.RadiusY),
                        (float)(ellipse.RadiusX * 2), (float)(ellipse.RadiusY * 2)), SKPathDirection.Clockwise);
                    break;
                default:
                    return null;
            }
            var path = builder.Detach();
            if (geometry.Transform != null) path.Transform(MatrixOf(geometry.Transform));
            return path;
        }

        static void DrawGeometry(SKCanvas canvas, GeometryStep geometry, bool whole)
        {
            using var path = BoxGeometry.PathOf(geometry.Shape);
            Draw(canvas, path, geometry.Fill, geometry.Pen, whole);
        }

        static void Draw(SKCanvas canvas, SKPath path, Brush brush, Pen pen, bool whole)
        {
            if (brush is SolidColorBrush solid)
            {
                using var fill = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Fill, Color = ColorOf(solid) };
                Paint(canvas, path, fill, whole);
            }
            using var stroke = Stroke(pen);
            if (stroke != null) Paint(canvas, path, stroke, whole);
        }

        /// <summary>Paints a path, or the line a pen draws along it. In whole
        /// pixels each is painted or not by WPF's rule: the pixel's center is
        /// inside, and a center on a left or a top edge counts as inside.
        /// Skia's own drawing in whole pixels takes the other side of that and
        /// bends small circles, measured beside WPF on Windows. So Skia's
        /// smooth drawing finds the pixels an edge crosses, and the path is
        /// asked about the center of each. WPF rounds a path to a sixteenth of
        /// a pixel first, so where a curve or a slope passes that close to a
        /// center, the two can differ in that pixel.</summary>
        static void Paint(SKCanvas canvas, SKPath path, SKPaint with, bool whole)
        {
            if (!whole)
            {
                canvas.DrawPath(path, with);
                return;
            }
            using var area = with.Style == SKPaintStyle.Stroke ? with.GetFillPath(path, 100f) : new SKPath(path);
            if (area == null) return;
            area.Transform(canvas.TotalMatrix);
            var box = SKRectI.Intersect(SKRectI.Ceiling(area.TightBounds, outwards: true), canvas.DeviceClipBounds);
            if (box.Width <= 0 || box.Height <= 0) return;

            using var mask = new SKBitmap(new SKImageInfo(box.Width, box.Height, SKColorType.Alpha8, SKAlphaType.Premul));
            mask.Erase(SKColors.Transparent);
            using (var on = new SKCanvas(mask))
            using (var edge = new SKPaint { IsAntialias = true })
            {
                on.Translate(-box.Left, -box.Top);
                on.DrawPath(area, edge);
            }
            const float center = 0.5f + 1 / 256f;
            var pixels = mask.GetPixelSpan();
            for (int y = 0; y < box.Height; y++)
            {
                var row = pixels.Slice(y * mask.RowBytes, box.Width);
                for (int x = 0; x < row.Length; x++)
                    if (row[x] is not (0 or 255)) row[x] = area.Contains(box.Left + x + center, box.Top + y + center) ? (byte)255 : (byte)0;
            }
            mask.NotifyPixelsChanged();

            using var color = new SKPaint { Color = with.Color };
            int saved = canvas.Save();
            canvas.ResetMatrix();
            canvas.DrawBitmap(mask, box.Left, box.Top, color);
            canvas.RestoreToCount(saved);
        }

        static void DrawShape(SKCanvas canvas, ShapeStep shape, bool whole)
        {
            if (whole)
            {
                Geometry outline = shape.Ellipse ? new EllipseGeometry(shape.Rect) : new RectangleGeometry(shape.Rect, shape.RadiusX, shape.RadiusY);
                using var path = BoxGeometry.PathOf(outline);
                Draw(canvas, path, shape.Fill, shape.Pen, true);
                return;
            }
            var r = SKRect.Create((float)shape.Rect.X, (float)shape.Rect.Y, (float)shape.Rect.Width, (float)shape.Rect.Height);
            void Fill(SKPaint with)
            {
                if (shape.Ellipse) canvas.DrawOval(r, with);
                else if (shape.RadiusX > 0 && shape.RadiusY > 0) canvas.DrawRoundRect(r, (float)shape.RadiusX, (float)shape.RadiusY, with);
                else canvas.DrawRect(r, with);
            }
            if (shape.Fill is SolidColorBrush solid)
            {
                using var fill = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Fill, Color = ColorOf(solid) };
                Fill(fill);
            }
            using var stroke = Stroke(shape.Pen);
            if (stroke != null) Fill(stroke);
        }

        /// <summary>A pen in a solid color as Skia's stroke, or null for a
        /// pen the box does not draw. Skia has one cap for the ends of a line
        /// and of its dashes. A dashed line takes the dashes'.</summary>
        internal static SKPaint Stroke(Pen pen)
        {
            if (pen == null || pen.Thickness <= 0 || pen.Brush is not SolidColorBrush brush) return null;
            var dashes = pen.DashStyle?.Dashes is { Count: >= 2 } d ? d : null;
            var paint = new SKPaint
            {
                IsAntialias = true,
                Style = SKPaintStyle.Stroke,
                Color = ColorOf(brush),
                StrokeWidth = (float)pen.Thickness,
                StrokeCap = (dashes != null ? pen.DashCap : pen.StartLineCap) switch { PenLineCap.Round => SKStrokeCap.Round, PenLineCap.Square => SKStrokeCap.Square, _ => SKStrokeCap.Butt },
                StrokeJoin = pen.LineJoin switch { PenLineJoin.Round => SKStrokeJoin.Round, PenLineJoin.Bevel => SKStrokeJoin.Bevel, _ => SKStrokeJoin.Miter },
                // A corner right at the limit keeps its point in WPF. A
                // triangle's is at 2, which PadForge's outline pen has.
                StrokeMiter = (float)Math.Max(1, pen.MiterLimit) * 1.001f,
            };
            if (dashes != null)
            {
                var intervals = new float[dashes.Count % 2 == 0 ? dashes.Count : dashes.Count * 2];
                for (int i = 0; i < intervals.Length; i++) intervals[i] = (float)Math.Max(0.01, dashes[i % dashes.Count] * pen.Thickness);
                paint.PathEffect = SKPathEffect.CreateDash(intervals, (float)(pen.DashStyle.Offset * pen.Thickness));
            }
            return paint;
        }

        internal static SKColor ColorOf(SolidColorBrush brush)
        {
            var c = brush.Color;
            return new SKColor(c.R, c.G, c.B, Alpha(c.A / 255.0, brush.Opacity));
        }

        static byte Alpha(double share, double opacity) =>
            (byte)Math.Round(Math.Clamp(share * (double.IsNaN(opacity) ? 1 : opacity), 0, 1) * 255);

        internal static SKMatrix MatrixOf(Transform transform)
        {
            switch (transform)
            {
                case MatrixTransform m:
                {
                    var x = m.Matrix;
                    return new SKMatrix((float)x.M11, (float)x.M21, (float)x.OffsetX, (float)x.M12, (float)x.M22, (float)x.OffsetY, 0, 0, 1);
                }
                case TranslateTransform t: return SKMatrix.CreateTranslation((float)t.X, (float)t.Y);
                case ScaleTransform s: return SKMatrix.CreateScale((float)s.ScaleX, (float)s.ScaleY, (float)s.CenterX, (float)s.CenterY);
                case RotateTransform r: return SKMatrix.CreateRotationDegrees((float)r.Angle, (float)r.CenterX, (float)r.CenterY);
                default: return SKMatrix.Identity;
            }
        }

        /// <summary>A picture's pixels as Skia's image, made once for each
        /// picture a render draws.</summary>
        internal static SKImage ImageOf(ImageSource source, Dictionary<ImageSource, SKImage> images)
        {
            if (source is not BitmapSource bitmap) return null;
            if (images.TryGetValue(bitmap, out var known)) return known;
            SKImage image = null;
            int width = bitmap.PixelWidth, height = bitmap.PixelHeight;
            byte[] pixels = bitmap.PixelsNow;
            if (pixels != null && width > 0 && height > 0)
            {
                bool pre = Is(bitmap.Format, PixelFormats.Pbgra32);
                byte[] bgra = pixels;
                int stride = bitmap.Stride;
                if (!pre && !Is(bitmap.Format, PixelFormats.Bgra32))
                {
                    bgra = Convert(pixels, bitmap.Stride, width, height, bitmap.Format, PixelFormats.Bgra32);
                    stride = width * 4;
                }
                if (bgra != null && stride >= width * 4 && (long)stride * (height - 1) + width * 4 <= bgra.Length)
                    image = SKImage.FromPixelCopy(new SKImageInfo(width, height, SKColorType.Bgra8888, pre ? SKAlphaType.Premul : SKAlphaType.Unpremul), bgra, stride);
            }
            images[bitmap] = image;
            return image;
        }
    }
}
