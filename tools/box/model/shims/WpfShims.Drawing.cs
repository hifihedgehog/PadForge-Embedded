// WPF types the PadForge code on the box names, for drawing, imaging, input
// and Windows display facts. Pictures decode, convert, scale and draw
// through BoxModel.BoxPictures (BoxPictures.cs), and Windows-only facts
// read as absent.
using System.Collections.Generic;
using System.IO;

namespace System.Windows
{
    [BoxModel.WpfShim]
    public enum FontNumeralAlignment { Normal = 0, Proportional = 1, Tabular = 2 }

    /// <summary>Windows' system colors. The box has no Windows color scheme;
    /// these are read for high contrast, which is never on (SystemParameters).</summary>
    [BoxModel.WpfShim]
    public static class SystemColors
    {
        public static Media.Color WindowColor => default;
        public static Media.Color WindowTextColor => default;
        public static Media.Color GrayTextColor => default;
        public static Media.Color HighlightColor => default;
        public static Media.Color HighlightTextColor => default;
        public static Media.Color ControlTextColor => default;
    }

    [BoxModel.WpfShim]
    public class FrameworkContentElement : DependencyObject
    {
        public void SetResourceReference(DependencyProperty dp, object name)
        {
            var value = Application.Current?.TryFindResource(name);
            if (value != null) SetValue(dp, value);
        }
    }

    /// <summary>The box's clipboard: the text the last copy put there, which
    /// the next paste reads, as Windows' clipboard serves PadForge. Text
    /// copied in a page's call also goes to that page, which can put it on
    /// its own computer's clipboard. The box's
    /// dispatcher thread makes these calls, as WPF's run on its UI thread.
    /// SetText refuses null and GetText answers "" when nothing was copied,
    /// as WPF's do (wpf clipboard.cs 136 and 186).</summary>
    [BoxModel.WpfShim]
    public static class Clipboard
    {
        static string s_text;

        public static void SetText(string text)
        {
            ArgumentNullException.ThrowIfNull(text);
            s_text = text;
            BoxModel.Channel.Connection.Current?.Tell("clipboard", w => w.WriteString("text", text));
        }
        public static bool ContainsText() => s_text != null;
        public static string GetText() => s_text ?? string.Empty;

        /// <summary>Puts text a page read from its own computer's clipboard
        /// on the box's, as a copy in another program puts text on Windows'
        /// (PageRoot.Clipboard.cs, SetClipboardText). The page has the text,
        /// so nothing goes back to it.</summary>
        internal static void SetFromPage(string text) => s_text = text;
    }
}

namespace System.Windows.Resources
{
    [BoxModel.WpfShim]
    public sealed class StreamResourceInfo
    {
        public StreamResourceInfo(Stream stream, string contentType) { Stream = stream; ContentType = contentType; }
        public Stream Stream { get; }
        public string ContentType { get; }
    }
}

namespace System.Windows.Forms
{
    /// <summary>The PC's displays. The callers ask for the screens of the
    /// computer PadForge runs on, and the box has none of those. It draws on
    /// its own display without this list (screen/BoxScreen.cs).</summary>
    [BoxModel.WpfShim]
    public sealed class Screen
    {
        public static Screen[] AllScreens => Array.Empty<Screen>();
        public string DeviceName { get; }
        public bool Primary { get; }
        public Drawing.Rectangle Bounds { get; }
        public Drawing.Rectangle WorkingArea { get; }
    }
}

namespace System.IO
{
    [BoxModel.WpfShim]
    public class FileFormatException : FormatException
    {
        public FileFormatException(string message) : base(message) { }
    }
}

namespace System.IO.Packaging
{
    /// <summary>The pack scheme's name. Reading it registers the scheme with
    /// Uri, as WPF's PackUriHelper does in its static constructor (WindowsBase
    /// MS/Internal/IO/Packaging/PackUriHelper.cs 110-118), so a pack URI such
    /// as TextFaces' fonts folder (TextFaces.cs 39-43) parses.</summary>
    [BoxModel.WpfShim]
    public static class PackUriHelper
    {
        public static readonly string UriSchemePack = "pack";

        static PackUriHelper()
        {
            if (!UriParser.IsKnownScheme(UriSchemePack))
                UriParser.Register(new GenericUriParser(GenericUriParserOptions.GenericAuthority), UriSchemePack, -1);
        }
    }
}

namespace System.Windows.Media
{
    [BoxModel.WpfShim]
    public sealed class GradientStop : Freezable
    {
        public GradientStop() { }
        public GradientStop(Color color, double offset) { Color = color; Offset = offset; }
        public Color Color { get; set; }
        public double Offset { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class GradientStopCollection : List<GradientStop> { }

    [BoxModel.WpfShim]
    public enum BrushMappingMode { Absolute = 0, RelativeToBoundingBox = 1 }

    [BoxModel.WpfShim]
    public enum GradientSpreadMethod { Pad = 0, Reflect = 1, Repeat = 2 }

    [BoxModel.WpfShim]
    public abstract class GradientBrush : Brush
    {
        public GradientStopCollection GradientStops { get; set; } = new();
        public BrushMappingMode MappingMode { get; set; } = BrushMappingMode.RelativeToBoundingBox;
        public GradientSpreadMethod SpreadMethod { get; set; }

        /// <summary>A copy that can be changed, its stops copied too, as
        /// WPF's Clone copies a brush's whole tree.</summary>
        public new GradientBrush Clone()
        {
            var copy = (GradientBrush)base.Clone();
            copy.GradientStops = new GradientStopCollection();
            foreach (var stop in GradientStops) copy.GradientStops.Add(new GradientStop(stop.Color, stop.Offset));
            return copy;
        }
    }

    [BoxModel.WpfShim]
    public sealed class LinearGradientBrush : GradientBrush
    {
        public LinearGradientBrush() { }
        public LinearGradientBrush(Color startColor, Color endColor, double angle)
        {
            GradientStops.Add(new GradientStop(startColor, 0));
            GradientStops.Add(new GradientStop(endColor, 1));
        }
        public Point StartPoint { get; set; }
        public Point EndPoint { get; set; } = new Point(1, 1);
    }

    [BoxModel.WpfShim]
    public sealed class RadialGradientBrush : GradientBrush
    {
        public Point Center { get; set; } = new Point(0.5, 0.5);
        public Point GradientOrigin { get; set; } = new Point(0.5, 0.5);
        public double RadiusX { get; set; } = 0.5;
        public double RadiusY { get; set; } = 0.5;
    }

    /// <summary>WPF's Stretch (PresentationCore/System/Windows/Media/
    /// Generated/Stretch.cs 18-27, dotnet/wpf, MIT).</summary>
    [BoxModel.WpfShim]
    public enum Stretch { None = 0, Fill = 1, Uniform = 2, UniformToFill = 3 }

    /// <summary>WPF's TileBrush (PresentationCore/System/Windows/Media/
    /// Generated/TileBrush.cs, dotnet/wpf, MIT), as far as the part of its
    /// content it shows goes: Viewbox, the whole content unless set, in
    /// ViewboxUnits relative to the content, and Stretch, Fill unless set
    /// (371-374). The box draws no tile brush.</summary>
    [BoxModel.WpfShim]
    public abstract class TileBrush : Brush
    {
        public Rect Viewbox { get; set; } = new Rect(0, 0, 1, 1);
        public BrushMappingMode ViewboxUnits { get; set; } = BrushMappingMode.RelativeToBoundingBox;
        public Stretch Stretch { get; set; } = Stretch.Fill;
    }

    /// <summary>WPF's ImageBrush, a TileBrush over a picture (ImageBrush.cs
    /// 23-37 and Generated/ImageBrush.cs 121).</summary>
    [BoxModel.WpfShim]
    public sealed class ImageBrush : TileBrush
    {
        public ImageBrush() { }
        public ImageBrush(ImageSource image) => ImageSource = image;
        public ImageSource ImageSource { get; set; }
    }

    [BoxModel.WpfShim]
    public enum TextRenderingMode { Auto = 0, Aliased = 1, Grayscale = 2, ClearType = 3 }

    [BoxModel.WpfShim]
    public enum TextFormattingMode { Ideal = 0, Display = 1 }

    [BoxModel.WpfShim]
    public enum EdgeMode { Unspecified = 0, Aliased = 1 }

    [BoxModel.WpfShim]
    public enum BitmapScalingMode { Unspecified = 0, LowQuality = 1, HighQuality = 2, Linear = 1, Fant = 2, NearestNeighbor = 3 }

    /// <summary>Hints to WPF's renderer, which acts on them for a UIElement
    /// or a DrawingGroup alone. PadForge's screens set these on a
    /// DrawingVisual, so they are kept and nothing reads them.</summary>
    [BoxModel.WpfShim]
    public static class TextOptions
    {
        public static readonly DependencyProperty TextRenderingModeProperty =
            DependencyProperty.RegisterAttached("TextRenderingMode", typeof(TextRenderingMode), typeof(TextOptions));
        public static readonly DependencyProperty TextFormattingModeProperty =
            DependencyProperty.RegisterAttached("TextFormattingMode", typeof(TextFormattingMode), typeof(TextOptions));
        public static void SetTextRenderingMode(DependencyObject element, TextRenderingMode value) => element.SetValue(TextRenderingModeProperty, value);
        public static void SetTextFormattingMode(DependencyObject element, TextFormattingMode value) => element.SetValue(TextFormattingModeProperty, value);
    }

    /// <summary>Hints to WPF's renderer as well. BoxPictures follows both of
    /// them when they are set on an element (Hints).</summary>
    [BoxModel.WpfShim]
    public static class RenderOptions
    {
        public static readonly DependencyProperty EdgeModeProperty =
            DependencyProperty.RegisterAttached("EdgeMode", typeof(EdgeMode), typeof(RenderOptions));
        public static readonly DependencyProperty BitmapScalingModeProperty =
            DependencyProperty.RegisterAttached("BitmapScalingMode", typeof(BitmapScalingMode), typeof(RenderOptions));
        public static void SetEdgeMode(DependencyObject element, EdgeMode value) => element.SetValue(EdgeModeProperty, value);
        public static void SetBitmapScalingMode(DependencyObject element, BitmapScalingMode value) => element.SetValue(BitmapScalingModeProperty, value);
    }

    /// <summary>WPF's frame clock. The box renders no frame, so Rendering
    /// never fires.</summary>
    [BoxModel.WpfShim]
    public static class CompositionTarget
    {
        public static event EventHandler Rendering { add { } remove { } }
    }
}

namespace System.Windows.Media.Imaging
{
    [BoxModel.WpfShim]
    public sealed class BitmapSizeOptions
    {
        private BitmapSizeOptions() { }
        public static BitmapSizeOptions FromEmptyOptions() => new();
    }

    /// <summary>A picture in another pixel format, converted when its
    /// pixels are first read: Bgra32 or Pbgra32 from the formats
    /// BoxModel.BoxPictures reads, rounded as WIC rounds. Any other
    /// conversion keeps the size and holds no pixels.</summary>
    [BoxModel.WpfShim]
    public sealed class FormatConvertedBitmap : BitmapSource
    {
        public FormatConvertedBitmap(BitmapSource source, PixelFormat destinationFormat, BitmapPalette destinationPalette, double alphaThreshold)
        {
            PixelWidth = source.PixelWidth; PixelHeight = source.PixelHeight; DpiX = source.DpiX; DpiY = source.DpiY;
            Format = destinationFormat;
            Pending = self =>
            {
                byte[] pixels = source.PixelsNow;
                byte[] converted = BoxModel.BoxPictures.Convert(pixels, source.Stride, self.PixelWidth, self.PixelHeight, source.Format, destinationFormat);
                if (converted == null) return;
                self.Stride = self.PixelWidth * 4;
                self.Pixels = converted;
            };
        }
    }

    /// <summary>A picture scaled, turned by quarters and mirrored by its
    /// scale or its matrix, at WPF's size (TransformedBitmap.cs 106-152 and
    /// 173-174). Its pixels are made when first read: scaled by Fant's method
    /// as WIC scales them (189), then turned. A picture in a format other
    /// than Bgra32 or Pbgra32 comes out as Bgra32. A matrix that turns by
    /// less than a quarter is refused, as in WPF (41).</summary>
    [BoxModel.WpfShim]
    public sealed class TransformedBitmap : BitmapSource
    {
        public TransformedBitmap(BitmapSource source, Transform newTransform)
        {
            var m = newTransform switch
            {
                ScaleTransform scale => new Matrix(scale.ScaleX, 0, 0, scale.ScaleY, 0, 0),
                MatrixTransform matrix => matrix.Matrix,
                _ => Matrix.Identity,
            };
            bool straight = Zero(m.M12) && Zero(m.M21);
            if (!straight && !(Zero(m.M11) && Zero(m.M22)))
                throw new InvalidOperationException("Transform must be a combination of scales, flips, and 90 degree rotations.");
            double sx = Math.Abs(straight ? m.M11 : m.M12), sy = Math.Abs(straight ? m.M22 : m.M21);
            // A point's place is across = x M11 + y M21, down = x M12 + y M22.
            bool across = (straight ? m.M11 : m.M21) < 0, down = (straight ? m.M22 : m.M12) < 0;
            bool same = Math.Abs(sx - 1) < 1e-15 && Math.Abs(sy - 1) < 1e-15;
            int scaledWidth = same ? source.PixelWidth : (int)Math.Max(1, (uint)(sx * source.PixelWidth + 0.5));
            int scaledHeight = same ? source.PixelHeight : (int)Math.Max(1, (uint)(sy * source.PixelHeight + 0.5));
            (PixelWidth, PixelHeight) = straight ? (scaledWidth, scaledHeight) : (scaledHeight, scaledWidth);
            (DpiX, DpiY) = straight ? (source.DpiX, source.DpiY) : (source.DpiY, source.DpiX);
            bool pre = source.Format.Equals(PixelFormats.Pbgra32);
            Format = pre ? PixelFormats.Pbgra32 : BoxModel.BoxPictures.Readable(source.Format) ? PixelFormats.Bgra32 : source.Format;
            Pending = self =>
            {
                byte[] pixels = source.PixelsNow;
                int width = source.PixelWidth, height = source.PixelHeight;
                byte[] bgra = BoxModel.BoxPictures.Convert(pixels, source.Stride, width, height, source.Format, pre ? PixelFormats.Pbgra32 : PixelFormats.Bgra32);
                if (bgra == null) return;
                byte[] scaled = same ? bgra
                    : BoxModel.BoxPictures.Scale(bgra, width, height, scaledWidth, scaledHeight, straight: !pre);
                self.Stride = self.PixelWidth * 4;
                self.Pixels = straight && !across && !down ? scaled
                    : BoxModel.BoxPictures.Turn(scaled, scaledWidth, scaledHeight, !straight, across, down);
            };
        }

        static bool Zero(double value) => Math.Abs(value) < 1e-14;
    }

    /// <summary>A rectangle of a picture, its pixels copied when first read
    /// if the source holds any.</summary>
    [BoxModel.WpfShim]
    public sealed class CroppedBitmap : BitmapSource
    {
        public CroppedBitmap(BitmapSource source, Int32Rect sourceRect)
        {
            PixelWidth = sourceRect.Width; PixelHeight = sourceRect.Height; DpiX = source.DpiX; DpiY = source.DpiY;
            Format = source.Format;
            int bytes = Math.Max(1, source.Format.BitsPerPixel / 8);
            Stride = sourceRect.Width * bytes;
            Pending = self =>
            {
                byte[] pixels = source.PixelsNow;
                if (pixels == null || source.Stride <= 0) return;
                var own = new byte[self.Stride * sourceRect.Height];
                for (int y = 0; y < sourceRect.Height; y++)
                {
                    int from = (sourceRect.Y + y) * source.Stride + sourceRect.X * bytes;
                    if (from < 0 || from + self.Stride > pixels.Length) break;
                    Array.Copy(pixels, from, own, y * self.Stride, self.Stride);
                }
                self.Pixels = own;
            };
        }
    }

    /// <summary>A picture that another one's pixels are kept in
    /// (CachedBitmap.cs 23-36, dotnet/wpf at 3cff265, MIT). With OnLoad they
    /// are read here, so that a damaged file fails for the caller who loads it
    /// and not for whoever draws it.</summary>
    [BoxModel.WpfShim]
    public sealed class CachedBitmap : BitmapSource
    {
        public CachedBitmap(BitmapSource source, BitmapCreateOptions createOptions, BitmapCacheOption cacheOption)
        {
            ArgumentNullException.ThrowIfNull(source);
            PixelWidth = source.PixelWidth; PixelHeight = source.PixelHeight; DpiX = source.DpiX; DpiY = source.DpiY;
            Format = source.Format;
            Pending = self =>
            {
                byte[] pixels = source.PixelsNow;
                self.Stride = source.Stride;
                self.Pixels = pixels;
            };
            if (cacheOption == BitmapCacheOption.OnLoad) _ = PixelsNow;
        }
    }

    /// <summary>A frame: of a file a decoder read (BitmapDecoder), its
    /// pixels decoded when first read, or of a picture in memory.</summary>
    [BoxModel.WpfShim]
    public sealed class BitmapFrame : BitmapSource
    {
        private BitmapFrame() { }
        BitmapMetadata _metadata;

        /// <summary>A GIF frame's metadata, by the queries WPF's GIF decoder
        /// answers (FlydigiScreenPictures.cs 89-92): its place and size on
        /// the canvas, its delay in hundredths of a second and its disposal.
        /// Skia reads a disposal of 0 and of 1 alike, and both read as 0
        /// here. A photo's carries how it stands in its file, when the file
        /// says so (BoundedBitmap.cs 125). Any other frame carries no
        /// metadata.</summary>
        public override ImageMetadata Metadata => _metadata;

        public static BitmapFrame Create(BitmapSource source)
        {
            var frame = new BitmapFrame
            {
                PixelWidth = source.PixelWidth, PixelHeight = source.PixelHeight, DpiX = source.DpiX, DpiY = source.DpiY,
                Format = source.Format,
            };
            frame.Pending = self =>
            {
                byte[] pixels = source.PixelsNow;
                self.Stride = source.Stride;
                self.Pixels = pixels;
            };
            return frame;
        }

        internal static BitmapFrame Of(BoxModel.BoxPictures.Picture picture, int index)
        {
            var at = picture.Frames[index];
            var frame = new BitmapFrame { PixelWidth = at.Width, PixelHeight = at.Height, Format = PixelFormats.Bgra32 };
            frame.Pending = self =>
            {
                byte[] pixels = BoxModel.BoxPictures.DecodeFrame(picture, index);
                self.Stride = at.Width * 4;
                self.Pixels = pixels;
            };
            if (picture.Kind == BoxModel.BoxPictures.Kind.Gif)
                frame._metadata = new BitmapMetadata(new Dictionary<string, object>
                {
                    ["/imgdesc/Left"] = (ushort)at.Left,
                    ["/imgdesc/Top"] = (ushort)at.Top,
                    ["/imgdesc/Width"] = (ushort)at.Width,
                    ["/imgdesc/Height"] = (ushort)at.Height,
                    ["/grctlext/Delay"] = (ushort)Math.Min(ushort.MaxValue, at.Delay),
                    ["/grctlext/Disposal"] = (byte)at.Disposal,
                });
            else if (picture.Turn > 0)
                frame._metadata = new BitmapMetadata(new Dictionary<string, object> { ["System.Photo.Orientation"] = (ushort)picture.Turn });
            return frame;
        }

        /// <summary>WPF picks a decoder by the stream's first bytes and takes
        /// its first frame, and throws NotSupportedException when no decoder
        /// takes them.</summary>
        public static BitmapFrame Create(System.IO.Stream bitmapStream, BitmapCreateOptions createOptions, BitmapCacheOption cacheOption)
        {
            var decoder = BitmapDecoder.Create(bitmapStream, createOptions, cacheOption);
            if (decoder.Frames.Count == 0) throw new NotSupportedException("No imaging component suitable to complete this operation was found.");
            return decoder.Frames[0];
        }
    }

    /// <summary>A decoder for a PNG, JPEG, BMP, GIF, WebP, ICO or TIFF file
    /// (BoxModel.BoxPictures), read from the stream's start as WPF reads
    /// it. Its frames take their sizes from the file's header and decode
    /// when their pixels are first read, or here with OnLoad, so that a
    /// damaged file fails for the caller who loads it and not for whoever
    /// draws it. Of a GIF's frames, which may be many, only the largest does
    /// so, the one PadForge takes for a still picture
    /// (CrosshairPictures.Load). Bytes no decoder on the box takes give no
    /// frame, as BoundedBitmap.FromBytes reads a file
    /// with none, where WPF throws NotSupportedException, which every PadForge
    /// caller on the box catches. Only a GIF's decoder has metadata.</summary>
    [BoxModel.WpfShim]
    public class BitmapDecoder
    {
        private protected BitmapDecoder() => Frames = Array.Empty<BitmapFrame>();

        private protected BitmapDecoder(BoxModel.BoxPictures.Picture picture)
        {
            var frames = new BitmapFrame[picture.Frames.Length];
            for (int i = 0; i < frames.Length; i++) frames[i] = BitmapFrame.Of(picture, i);
            Frames = frames;
        }

        public static BitmapDecoder Create(Stream bitmapStream, BitmapCreateOptions createOptions, BitmapCacheOption cacheOption)
        {
            ArgumentNullException.ThrowIfNull(bitmapStream);
            var picture = BoxModel.BoxPictures.Read(ReadAll(bitmapStream));
            if (picture == null) return new BitmapDecoder();
            var decoder = picture.Kind == BoxModel.BoxPictures.Kind.Gif ? new GifBitmapDecoder(picture) : new BitmapDecoder(picture);
            if (cacheOption != BitmapCacheOption.OnLoad || decoder.Frames.Count == 0) return decoder;
            // A GIF's frame decodes on a canvas of the file's size.
            if ((long)picture.Width * picture.Height > BoxModel.BoxPictures.PixelBudget)
                throw new NotSupportedException("The picture is larger than the box decodes.");
            _ = decoder.Frames.MaxBy(f => (long)f.PixelWidth * f.PixelHeight).PixelsNow;
            return decoder;
        }

        public IReadOnlyList<BitmapFrame> Frames { get; }
        public virtual BitmapMetadata Metadata => null;

        /// <summary>A stream's bytes from its start.</summary>
        internal static byte[] ReadAll(Stream stream)
        {
            if (stream.CanSeek && stream.Position != 0) stream.Seek(0, SeekOrigin.Begin);
            using var copy = new MemoryStream();
            stream.CopyTo(copy);
            return copy.ToArray();
        }
    }

    /// <summary>The decoder WPF's Create picks for a GIF
    /// (GifBitmapDecoder.cs 18), with the size of the file's canvas
    /// (FlydigiScreenPictures.cs 79-80).</summary>
    [BoxModel.WpfShim]
    public sealed class GifBitmapDecoder : BitmapDecoder
    {
        readonly BitmapMetadata _metadata;

        internal GifBitmapDecoder(BoxModel.BoxPictures.Picture picture) : base(picture)
        {
            _metadata = new BitmapMetadata(new Dictionary<string, object>
            {
                ["/logscrdesc/Width"] = (ushort)picture.Width,
                ["/logscrdesc/Height"] = (ushort)picture.Height,
            });
        }

        public override BitmapMetadata Metadata => _metadata;
    }

    /// <summary>A picture's metadata, read by query (BitmapMetadata.cs 19
    /// and 1075): the values a frame of a GIF or of a photo carries, and
    /// nothing for a query it does not hold.</summary>
    [BoxModel.WpfShim]
    public class BitmapMetadata : ImageMetadata
    {
        readonly IReadOnlyDictionary<string, object> _values;
        internal BitmapMetadata(IReadOnlyDictionary<string, object> values) => _values = values;
        public object GetQuery(string query)
        {
            ArgumentNullException.ThrowIfNull(query);
            return _values != null && _values.TryGetValue(query, out var value) ? value : null;
        }
    }

    /// <summary>Saves a picture as a file. PadForge saves PNG files alone
    /// (ThemePicture.cs 118 and KeyboardScreenService.cs 1355). With no frame
    /// a save throws, as WPF's does (BitmapEncoder.cs 335-339, dotnet/wpf at
    /// 3cff265).</summary>
    [BoxModel.WpfShim]
    public abstract class BitmapEncoder
    {
        public IList<BitmapFrame> Frames { get; } = new List<BitmapFrame>();
        public abstract void Save(Stream stream);
    }

    [BoxModel.WpfShim]
    public sealed class PngBitmapEncoder : BitmapEncoder
    {
        public override void Save(Stream stream)
        {
            if (Frames.Count == 0) throw new NotSupportedException("Cannot save an image with no frames.");
            stream.Write(BoxModel.BoxPictures.EncodePng(Frames[0]));
        }
    }

    /// <summary>JpegBitmapEncoder (PresentationCore/System/Windows/Media/
    /// Imaging/JpegBitmapEncoder.cs, dotnet/wpf): the quality is 1 to 100,
    /// and 75 unless set.</summary>
    [BoxModel.WpfShim]
    public sealed class JpegBitmapEncoder : BitmapEncoder
    {
        int _quality = 75;

        public int QualityLevel
        {
            get => _quality;
            set => _quality = value is >= 1 and <= 100 ? value : throw new ArgumentOutOfRangeException(nameof(value));
        }

        public override void Save(Stream stream)
        {
            if (Frames.Count == 0) throw new NotSupportedException("Cannot save an image with no frames.");
            stream.Write(BoxModel.BoxPictures.EncodeJpeg(Frames[0], _quality));
        }
    }
}

namespace System.Windows.Data
{
    /// <summary>CollectionViewGroup (PresentationFramework/System/Windows/
    /// Data/CollectionViewGroup.cs, dotnet/wpf, MIT): a group's name, its
    /// items and their count, which a subclass keeps.</summary>
    [BoxModel.WpfShim]
    public abstract class CollectionViewGroup : System.ComponentModel.INotifyPropertyChanged
    {
        private readonly System.Collections.ObjectModel.ObservableCollection<object> _itemsRW = new();
        private int _itemCount;

        protected CollectionViewGroup(object name)
        {
            Name = name;
            Items = new System.Collections.ObjectModel.ReadOnlyObservableCollection<object>(_itemsRW);
        }

        public object Name { get; }
        public System.Collections.ObjectModel.ReadOnlyObservableCollection<object> Items { get; }
        public int ItemCount => _itemCount;
        public abstract bool IsBottomLevel { get; }

        event System.ComponentModel.PropertyChangedEventHandler System.ComponentModel.INotifyPropertyChanged.PropertyChanged
        {
            add => PropertyChanged += value;
            remove => PropertyChanged -= value;
        }

        protected virtual event System.ComponentModel.PropertyChangedEventHandler PropertyChanged;

        protected virtual void OnPropertyChanged(System.ComponentModel.PropertyChangedEventArgs e) => PropertyChanged?.Invoke(this, e);

        protected System.Collections.ObjectModel.ObservableCollection<object> ProtectedItems => _itemsRW;

        protected int ProtectedItemCount
        {
            get => _itemCount;
            set
            {
                _itemCount = value;
                OnPropertyChanged(new System.ComponentModel.PropertyChangedEventArgs(nameof(ItemCount)));
            }
        }
    }
}

namespace System.Windows.Controls
{
    [BoxModel.WpfShim]
    public class ContextMenu : ItemsControl
    {
        public UIElement PlacementTarget { get; set; }
        public bool IsOpen { get; set; }
    }

    [BoxModel.WpfShim]
    public class ToolTip : ContentControl
    {
        public UIElement PlacementTarget { get; set; }
        public bool IsOpen { get; set; }
    }
}

namespace System.Windows.Input
{
    /// <summary>WindowsBase/System/Windows/Input/Key.cs (dotnet/wpf, MIT),
    /// its members in their order, so each has WPF's value.</summary>
    [BoxModel.WpfShim]
    public enum Key
    {
        None,
        Cancel,
        Back,
        Tab,
        LineFeed,
        Clear,
        Return,
        Enter = Return,
        Pause,
        Capital,
        CapsLock = Capital,
        KanaMode,
        HangulMode = KanaMode,
        JunjaMode,
        FinalMode,
        HanjaMode,
        KanjiMode = HanjaMode,
        Escape,
        ImeConvert,
        ImeNonConvert,
        ImeAccept,
        ImeModeChange,
        Space,
        Prior,
        PageUp = Prior,
        Next,
        PageDown = Next,
        End,
        Home,
        Left,
        Up,
        Right,
        Down,
        Select,
        Print,
        Execute,
        Snapshot,
        PrintScreen = Snapshot,
        Insert,
        Delete,
        Help,
        D0,
        D1,
        D2,
        D3,
        D4,
        D5,
        D6,
        D7,
        D8,
        D9,
        A,
        B,
        C,
        D,
        E,
        F,
        G,
        H,
        I,
        J,
        K,
        L,
        M,
        N,
        O,
        P,
        Q,
        R,
        S,
        T,
        U,
        V,
        W,
        X,
        Y,
        Z,
        LWin,
        RWin,
        Apps,
        Sleep,
        NumPad0,
        NumPad1,
        NumPad2,
        NumPad3,
        NumPad4,
        NumPad5,
        NumPad6,
        NumPad7,
        NumPad8,
        NumPad9,
        Multiply,
        Add,
        Separator,
        Subtract,
        Decimal,
        Divide,
        F1,
        F2,
        F3,
        F4,
        F5,
        F6,
        F7,
        F8,
        F9,
        F10,
        F11,
        F12,
        F13,
        F14,
        F15,
        F16,
        F17,
        F18,
        F19,
        F20,
        F21,
        F22,
        F23,
        F24,
        NumLock,
        Scroll,
        LeftShift,
        RightShift,
        LeftCtrl,
        RightCtrl,
        LeftAlt,
        RightAlt,
        BrowserBack,
        BrowserForward,
        BrowserRefresh,
        BrowserStop,
        BrowserSearch,
        BrowserFavorites,
        BrowserHome,
        VolumeMute,
        VolumeDown,
        VolumeUp,
        MediaNextTrack,
        MediaPreviousTrack,
        MediaStop,
        MediaPlayPause,
        LaunchMail,
        SelectMedia,
        LaunchApplication1,
        LaunchApplication2,
        Oem1,
        OemSemicolon = Oem1,
        OemPlus,
        OemComma,
        OemMinus,
        OemPeriod,
        Oem2,
        OemQuestion = Oem2,
        Oem3,
        OemTilde = Oem3,
        AbntC1,
        AbntC2,
        Oem4,
        OemOpenBrackets = Oem4,
        Oem5,
        OemPipe = Oem5,
        Oem6,
        OemCloseBrackets = Oem6,
        Oem7,
        OemQuotes = Oem7,
        Oem8,
        Oem102,
        OemBackslash = Oem102,
        ImeProcessed,
        System,
        OemAttn,
        DbeAlphanumeric = OemAttn,
        OemFinish,
        DbeKatakana = OemFinish,
        OemCopy,
        DbeHiragana = OemCopy,
        OemAuto,
        DbeSbcsChar = OemAuto,
        OemEnlw,
        DbeDbcsChar = OemEnlw,
        OemBackTab,
        DbeRoman = OemBackTab,
        Attn,
        DbeNoRoman = Attn,
        CrSel,
        DbeEnterWordRegisterMode = CrSel,
        ExSel,
        DbeEnterImeConfigureMode = ExSel,
        EraseEof,
        DbeFlushString = EraseEof,
        Play,
        DbeCodeInput = Play,
        Zoom,
        DbeNoCodeInput = Zoom,
        NoName,
        DbeDetermineString = NoName,
        Pa1,
        DbeEnterDialogConversionMode = Pa1,
        OemClear,
        DeadCharProcessed,
    }

    /// <summary>WPF's table of its keys and Windows' virtual-key codes
    /// (WindowsBase, KeyInterop.cs, MIT license). The table is fixed and asks
    /// no keyboard layout, so a key's name reads here as the code it is on
    /// Windows.</summary>
    [BoxModel.WpfShim]
    public static class KeyInterop
    {
        // WPF's table names its keys one by one. Its keys and Windows' codes
        // run side by side for long stretches, so a row here is one stretch:
        // the first key, its code and how many keys follow on. WPF gives no
        // code to None, LineFeed, System and DeadCharProcessed.
        private static readonly (Key First, int Code, int Count)[] s_stretches =
        {
            (Key.Cancel, 0x03, 1),
            (Key.Back, 0x08, 2),          // to Tab
            (Key.Clear, 0x0C, 2),         // to Return
            (Key.Pause, 0x13, 3),         // to KanaMode
            (Key.JunjaMode, 0x17, 3),     // to HanjaMode
            (Key.Escape, 0x1B, 31),       // to D9
            (Key.A, 0x41, 29),            // to Apps
            (Key.Sleep, 0x5F, 41),        // to F24
            (Key.NumLock, 0x90, 2),       // to Scroll
            (Key.LeftShift, 0xA0, 24),    // to LaunchApplication2
            (Key.Oem1, 0xBA, 9),          // to AbntC2
            (Key.Oem4, 0xDB, 5),          // to Oem8
            (Key.Oem102, 0xE2, 1),
            (Key.ImeProcessed, 0xE5, 1),
            (Key.OemAttn, 0xF0, 15),      // to OemClear
        };

        public static int VirtualKeyFromKey(Key key)
        {
            foreach (var (first, code, count) in s_stretches)
                if (key >= first && key < first + count) return code + (key - first);
            return 0;
        }

        public static Key KeyFromVirtualKey(int virtualKey)
        {
            // Shift, Ctrl and Alt of no given side are WPF's left ones.
            virtualKey = virtualKey switch { 0x10 => 0xA0, 0x11 => 0xA2, 0x12 => 0xA4, _ => virtualKey };
            foreach (var (first, code, count) in s_stretches)
                if (virtualKey >= code && virtualKey < code + count) return first + (virtualKey - code);
            return Key.None;
        }
    }
}
