// WPF types the PadForge code on the box names, for drawing, imaging, input
// and Windows display facts. The box draws nothing, so pictures keep their
// size and hold no pixels, and Windows-only facts read as absent.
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
        public static void SetDataObject(object data) { }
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
    /// <summary>The PC's displays. The box drives no display.</summary>
    [BoxModel.WpfShim]
    public sealed class Screen
    {
        public static Screen[] AllScreens => Array.Empty<Screen>();
        public static Screen PrimaryScreen => null;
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
        public FileFormatException() { }
        public FileFormatException(string message) : base(message) { }
        public FileFormatException(string message, Exception innerException) : base(message, innerException) { }
        public FileFormatException(Uri sourceUri) { SourceUri = sourceUri; }
        public FileFormatException(Uri sourceUri, string message) : base(message) { SourceUri = sourceUri; }
        public Uri SourceUri { get; }
    }
}

namespace System.IO.Packaging
{
    [BoxModel.WpfShim]
    public static class PackUriHelper
    {
        public static readonly string UriSchemePack = "pack";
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
    /// (371-374). The box draws no brush.</summary>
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

    /// <summary>Hints to WPF's renderer. The box renders nothing, so each is
    /// kept and read by no one.</summary>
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

    /// <summary>A picture in another pixel format. The box converts no
    /// pixels: the picture keeps its size and holds none.</summary>
    [BoxModel.WpfShim]
    public sealed class FormatConvertedBitmap : BitmapSource
    {
        public FormatConvertedBitmap(BitmapSource source, PixelFormat destinationFormat, BitmapPalette destinationPalette, double alphaThreshold)
        {
            PixelWidth = source.PixelWidth; PixelHeight = source.PixelHeight; DpiX = source.DpiX; DpiY = source.DpiY;
            Format = destinationFormat;
        }
    }

    /// <summary>A picture scaled by its transform. Its size follows a
    /// ScaleTransform. The box scales no pixels.</summary>
    [BoxModel.WpfShim]
    public sealed class TransformedBitmap : BitmapSource
    {
        public TransformedBitmap(BitmapSource source, Transform newTransform)
        {
            double sx = 1, sy = 1;
            if (newTransform is ScaleTransform scale) { sx = Math.Abs(scale.ScaleX); sy = Math.Abs(scale.ScaleY); }
            PixelWidth = (int)Math.Round(source.PixelWidth * sx); PixelHeight = (int)Math.Round(source.PixelHeight * sy);
            DpiX = source.DpiX; DpiY = source.DpiY; Format = source.Format;
        }
    }

    /// <summary>A rectangle of a picture, its pixels copied when the source
    /// holds any.</summary>
    [BoxModel.WpfShim]
    public sealed class CroppedBitmap : BitmapSource
    {
        public CroppedBitmap(BitmapSource source, Int32Rect sourceRect)
        {
            PixelWidth = sourceRect.Width; PixelHeight = sourceRect.Height; DpiX = source.DpiX; DpiY = source.DpiY;
            Format = source.Format;
            int bytes = Math.Max(1, source.Format.BitsPerPixel / 8);
            Stride = sourceRect.Width * bytes;
            if (source.Pixels == null || source.Stride <= 0) return;
            Pixels = new byte[Stride * sourceRect.Height];
            for (int y = 0; y < sourceRect.Height; y++)
            {
                int from = (sourceRect.Y + y) * source.Stride + sourceRect.X * bytes;
                if (from < 0 || from + Stride > source.Pixels.Length) break;
                Array.Copy(source.Pixels, from, Pixels, y * Stride, Stride);
            }
        }
    }

    [BoxModel.WpfShim]
    public sealed class BitmapFrame : BitmapSource
    {
        private BitmapFrame() { }
        public static BitmapFrame Create(BitmapSource source) => new()
        {
            PixelWidth = source.PixelWidth, PixelHeight = source.PixelHeight, DpiX = source.DpiX, DpiY = source.DpiY,
            Format = source.Format, Pixels = source.Pixels, Stride = source.Stride,
        };

        /// <summary>WPF picks a decoder by the stream's first bytes and throws
        /// NotSupportedException when no decoder takes them. The box has no
        /// image decoder, so it throws for every stream.</summary>
        public static BitmapFrame Create(System.IO.Stream bitmapStream, BitmapCreateOptions createOptions, BitmapCacheOption cacheOption) =>
            throw new NotSupportedException("The box has no image decoder.");
    }

    /// <summary>The box decodes no image file: a decoder finds no frame, as
    /// BoundedBitmap.FromBytes (40-52) reads a file with none, and no
    /// metadata (BitmapDecoder.cs 618).</summary>
    [BoxModel.WpfShim]
    public class BitmapDecoder
    {
        private protected BitmapDecoder() { }
        public static BitmapDecoder Create(Stream bitmapStream, BitmapCreateOptions createOptions, BitmapCacheOption cacheOption) => new();
        public IReadOnlyList<BitmapFrame> Frames { get; } = Array.Empty<BitmapFrame>();
        public virtual BitmapMetadata Metadata => null;
    }

    /// <summary>The decoder WPF's Create picks for a GIF
    /// (GifBitmapDecoder.cs 18). The box's Create makes none.</summary>
    [BoxModel.WpfShim]
    public sealed class GifBitmapDecoder : BitmapDecoder
    {
        private GifBitmapDecoder() { }
    }

    /// <summary>A picture's metadata, read by query (BitmapMetadata.cs 19
    /// and 1075). The box decodes no image file, so it makes none, and a
    /// query finds nothing.</summary>
    [BoxModel.WpfShim]
    public class BitmapMetadata : ImageMetadata
    {
        private BitmapMetadata() { }
        public object GetQuery(string query) => null;
    }

    /// <summary>The box encodes no image file.</summary>
    [BoxModel.WpfShim]
    public abstract class BitmapEncoder
    {
        public IList<BitmapFrame> Frames { get; } = new List<BitmapFrame>();
        public void Save(Stream stream) => throw new NotSupportedException("The box encodes no image file.");
    }

    [BoxModel.WpfShim]
    public sealed class PngBitmapEncoder : BitmapEncoder { }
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

    /// <summary>WPF's key and Windows virtual-key table. The table is not on
    /// the box yet, so a lookup fails loudly rather than answering 0.</summary>
    [BoxModel.WpfShim]
    public static class KeyInterop
    {
        public static int VirtualKeyFromKey(Key key) => throw new NotSupportedException("The virtual-key table is not on the box yet.");
        public static Key KeyFromVirtualKey(int virtualKey) => throw new NotSupportedException("The virtual-key table is not on the box yet.");
    }
}
