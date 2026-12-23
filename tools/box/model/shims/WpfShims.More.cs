// More of the WPF boundary (WpfShims.cs says what it is): the WPF, WPF-UI and
// Windows types PadForge's kept files name beside those. Each holds values
// and draws, animates, hooks and opens nothing, as there. The Media3D value
// types do WPF's arithmetic, so a framing computed on the box is the one WPF
// computes.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;

namespace System.Windows
{
    [BoxModel.WpfShim]
    public readonly struct DpiScale
    {
        public DpiScale(double dpiScaleX, double dpiScaleY)
        {
            DpiScaleX = dpiScaleX;
            DpiScaleY = dpiScaleY;
        }

        public double DpiScaleX { get; }
        public double DpiScaleY { get; }
        public double PixelsPerDip => DpiScaleY;
        public double PixelsPerInchX => 96.0 * DpiScaleX;
        public double PixelsPerInchY => 96.0 * DpiScaleY;
    }

    [BoxModel.WpfShim]
    [AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
    public sealed class TemplatePartAttribute : Attribute
    {
        public string Name { get; set; }
        public Type Type { get; set; }
    }

    [BoxModel.WpfShim]
    public static class SystemParameters
    {
        public static bool ClientAreaAnimation => false;
        // The box has no Windows display settings: no high contrast, no
        // desktop work area, and no setting ever changes.
        public static bool HighContrast => false;
        public static Rect WorkArea => Rect.Empty;
        public static event System.ComponentModel.PropertyChangedEventHandler StaticPropertyChanged { add { } remove { } }
    }
}

namespace System.Windows.Automation
{
    [BoxModel.WpfShim]
    public static class AutomationProperties
    {
        public static readonly DependencyProperty NameProperty =
            DependencyProperty.RegisterAttached("Name", typeof(string), typeof(AutomationProperties), new PropertyMetadata(string.Empty));
        public static readonly DependencyProperty HelpTextProperty =
            DependencyProperty.RegisterAttached("HelpText", typeof(string), typeof(AutomationProperties), new PropertyMetadata(string.Empty));
        public static readonly DependencyProperty AutomationIdProperty =
            DependencyProperty.RegisterAttached("AutomationId", typeof(string), typeof(AutomationProperties), new PropertyMetadata(string.Empty));
        public static readonly DependencyProperty AcceleratorKeyProperty =
            DependencyProperty.RegisterAttached("AcceleratorKey", typeof(string), typeof(AutomationProperties), new PropertyMetadata(string.Empty));
        public static readonly DependencyProperty SizeOfSetProperty =
            DependencyProperty.RegisterAttached("SizeOfSet", typeof(int), typeof(AutomationProperties), new PropertyMetadata(-1));
        public static readonly DependencyProperty PositionInSetProperty =
            DependencyProperty.RegisterAttached("PositionInSet", typeof(int), typeof(AutomationProperties), new PropertyMetadata(-1));

        public static string GetName(DependencyObject element) => (string)element.GetValue(NameProperty);
        public static void SetName(DependencyObject element, string value) => element.SetValue(NameProperty, value);
        public static string GetHelpText(DependencyObject element) => (string)element.GetValue(HelpTextProperty);
        public static void SetHelpText(DependencyObject element, string value) => element.SetValue(HelpTextProperty, value);
        public static string GetAutomationId(DependencyObject element) => (string)element.GetValue(AutomationIdProperty);
        public static void SetAutomationId(DependencyObject element, string value) => element.SetValue(AutomationIdProperty, value);
        public static string GetAcceleratorKey(DependencyObject element) => (string)element.GetValue(AcceleratorKeyProperty);
        public static void SetAcceleratorKey(DependencyObject element, string value) => element.SetValue(AcceleratorKeyProperty, value);
        public static int GetSizeOfSet(DependencyObject element) => (int)element.GetValue(SizeOfSetProperty);
        public static void SetSizeOfSet(DependencyObject element, int value) => element.SetValue(SizeOfSetProperty, value);
        public static int GetPositionInSet(DependencyObject element) => (int)element.GetValue(PositionInSetProperty);
        public static void SetPositionInSet(DependencyObject element, int value) => element.SetValue(PositionInSetProperty, value);
    }
}

namespace System.Windows.Automation.Peers
{
    [BoxModel.WpfShim]
    public enum PatternInterface
    {
        Invoke, Selection, Value, RangeValue, Scroll, ScrollItem, ExpandCollapse, Grid, GridItem,
        MultipleView, Window, SelectionItem, Dock, Table, TableItem, Toggle, Transform, Text,
        ItemContainer, VirtualizedItem, SynchronizedInput,
    }

    [BoxModel.WpfShim]
    public enum AutomationControlType
    {
        Button, Calendar, CheckBox, ComboBox, Edit, Hyperlink, Image, ListItem, List, Menu, MenuBar,
        MenuItem, ProgressBar, RadioButton, ScrollBar, Slider, Spinner, StatusBar, Tab, TabItem, Text,
        ToolBar, ToolTip, Tree, TreeItem, Custom, Group, Thumb, DataGrid, DataItem, Document, SplitButton,
        Window, Pane, Header, HeaderItem, Table, TitleBar, Separator,
    }

    [BoxModel.WpfShim]
    public abstract class AutomationPeer
    {
        public virtual object GetPattern(PatternInterface patternInterface) => null;
        public string GetName() => GetNameCore();
        public string GetClassName() => GetClassNameCore();
        public AutomationControlType GetAutomationControlType() => GetAutomationControlTypeCore();
        protected virtual string GetNameCore() => string.Empty;
        protected virtual string GetClassNameCore() => string.Empty;
        protected virtual AutomationControlType GetAutomationControlTypeCore() => AutomationControlType.Custom;
        protected virtual List<AutomationPeer> GetChildrenCore() => null;
    }

    [BoxModel.WpfShim]
    public class UIElementAutomationPeer : AutomationPeer
    {
        public UIElementAutomationPeer(UIElement owner) => Owner = owner;
        public UIElement Owner { get; }
    }

    [BoxModel.WpfShim]
    public class FrameworkElementAutomationPeer : UIElementAutomationPeer
    {
        public FrameworkElementAutomationPeer(FrameworkElement owner) : base(owner) { }
    }

    [BoxModel.WpfShim]
    public class ExpanderAutomationPeer : FrameworkElementAutomationPeer
    {
        public ExpanderAutomationPeer(Controls.Expander owner) : base(owner) { }
    }
}

namespace System.Windows.Documents
{
    [BoxModel.WpfShim]
    public abstract class Adorner : FrameworkElement
    {
        protected Adorner(UIElement adornedElement) => AdornedElement = adornedElement;
        public UIElement AdornedElement { get; }
    }

    [BoxModel.WpfShim]
    public class AdornerLayer : FrameworkElement
    {
        public static AdornerLayer GetAdornerLayer(Media.Visual visual) => null;
        public void Add(Adorner adorner) { }
        public void Remove(Adorner adorner) { }
        public void Update() { }
    }

    [BoxModel.WpfShim]
    // A FrameworkContentElement, as WPF's is, for its resource references.
    public abstract class TextElement : FrameworkContentElement
    {
        public static readonly DependencyProperty ForegroundProperty =
            DependencyProperty.RegisterAttached("Foreground", typeof(Media.Brush), typeof(TextElement));
        public static readonly DependencyProperty FontFamilyProperty =
            DependencyProperty.RegisterAttached("FontFamily", typeof(Media.FontFamily), typeof(TextElement));
        public static readonly DependencyProperty FontSizeProperty =
            DependencyProperty.RegisterAttached("FontSize", typeof(double), typeof(TextElement));
        public static readonly DependencyProperty FontWeightProperty =
            DependencyProperty.RegisterAttached("FontWeight", typeof(FontWeight), typeof(TextElement));

        public Media.Brush Foreground { get; set; }
        public Media.FontFamily FontFamily { get; set; }
        public double FontSize { get; set; }
        public FontWeight FontWeight { get; set; }
        public FontStyle FontStyle { get; set; }
        public FlowDirection FlowDirection { get; set; }

        public static Media.FontFamily GetFontFamily(DependencyObject element) => element.GetValue(FontFamilyProperty) as Media.FontFamily;
        public static void SetFontFamily(DependencyObject element, Media.FontFamily value) => element.SetValue(FontFamilyProperty, value);
    }

    [BoxModel.WpfShim]
    public abstract class Inline : TextElement { }

    [BoxModel.WpfShim]
    public class Run : Inline
    {
        public Run() { }
        public Run(string text) => Text = text;
        public string Text { get; set; }
    }

    [BoxModel.WpfShim]
    public static class Typography
    {
        public static readonly DependencyProperty NumeralAlignmentProperty =
            DependencyProperty.RegisterAttached("NumeralAlignment", typeof(FontNumeralAlignment), typeof(Typography));
        public static void SetNumeralAlignment(DependencyObject element, FontNumeralAlignment value) => element.SetValue(NumeralAlignmentProperty, value);
        public static FontNumeralAlignment GetNumeralAlignment(DependencyObject element) =>
            element.GetValue(NumeralAlignmentProperty) is FontNumeralAlignment a ? a : FontNumeralAlignment.Normal;
    }
}

namespace System.Windows.Interop
{
    [BoxModel.WpfShim]
    public struct MSG
    {
        public IntPtr hwnd;
        public int message;
        public IntPtr wParam;
        public IntPtr lParam;
        public int time;
        public int pt_x;
        public int pt_y;
    }

    [BoxModel.WpfShim]
    public delegate void ThreadMessageEventHandler(ref MSG msg, ref bool handled);

    /// <summary>No Win32 message loop runs on the box, so neither event
    /// fires.</summary>
    [BoxModel.WpfShim]
    public static class ComponentDispatcher
    {
#pragma warning disable CS0067
        public static event ThreadMessageEventHandler ThreadFilterMessage;
        public static event ThreadMessageEventHandler ThreadPreprocessMessage;
        public static event EventHandler ThreadIdle;
#pragma warning restore CS0067
        public static MSG CurrentKeyboardMessage => default;
    }

    [BoxModel.WpfShim]
    public delegate IntPtr HwndSourceHook(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled);

    [BoxModel.WpfShim]
    public class HwndTarget
    {
        public Media.Matrix TransformToDevice => Media.Matrix.Identity;
    }

    /// <summary>The box opens no window, so no handle has a source.</summary>
    [BoxModel.WpfShim]
    public class HwndSource : IDisposable
    {
        public static HwndSource FromHwnd(IntPtr hwnd) => null;
        public IntPtr Handle => IntPtr.Zero;
        public HwndTarget CompositionTarget => null;
        public void AddHook(HwndSourceHook hook) { }
        public void RemoveHook(HwndSourceHook hook) { }
        public void Dispose() { }
    }

    /// <summary>The box opens no window, so every handle is zero.</summary>
    [BoxModel.WpfShim]
    public sealed class WindowInteropHelper
    {
        public WindowInteropHelper(Window window) { }
        public IntPtr Handle => IntPtr.Zero;
        public IntPtr Owner { get; set; }
        public IntPtr EnsureHandle() => IntPtr.Zero;
    }

    [BoxModel.WpfShim]
    public static class Imaging
    {
        // A Windows icon handle: the box has none to read.
        public static Media.Imaging.BitmapSource CreateBitmapSourceFromHIcon(IntPtr icon, Int32Rect sourceRect,
            Media.Imaging.BitmapSizeOptions sizeOptions) => null;
    }
}

namespace System.Windows.Media.Effects
{
    [BoxModel.WpfShim]
    public enum RenderingBias { Performance, Quality }

    [BoxModel.WpfShim]
    public abstract class Effect : Animation.Animatable { }

    [BoxModel.WpfShim]
    public sealed class DropShadowEffect : Effect
    {
        public Color Color { get; set; } = Colors.Black;
        public double BlurRadius { get; set; } = 5;
        public double ShadowDepth { get; set; } = 5;
        public double Direction { get; set; } = 315;
        public double Opacity { get; set; } = 1;
        public RenderingBias RenderingBias { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class BlurEffect : Effect
    {
        public double Radius { get; set; } = 5;
        public RenderingBias RenderingBias { get; set; }
    }
}

namespace System.Windows.Media.Animation
{
    [BoxModel.WpfShim]
    public abstract class Animatable : Freezable { }

    [BoxModel.WpfShim]
    public enum FillBehavior { HoldEnd, Stop }

    [BoxModel.WpfShim]
    public enum EasingMode { EaseOut, EaseIn, EaseInOut }

    [BoxModel.WpfShim]
    public interface IEasingFunction
    {
        double Ease(double normalizedTime);
    }

    [BoxModel.WpfShim]
    public abstract class Timeline : Animatable
    {
        public Duration Duration { get; set; }
        public FillBehavior FillBehavior { get; set; }
        public TimeSpan? BeginTime { get; set; } = TimeSpan.Zero;
        public bool AutoReverse { get; set; }
        public RepeatBehavior RepeatBehavior { get; set; }
        public event EventHandler Completed;
        /// <summary>For what plays the timeline, at its end.</summary>
        internal void RaiseCompleted() => Completed?.Invoke(this, EventArgs.Empty);
    }

    [BoxModel.WpfShim]
    public abstract class AnimationTimeline : Timeline { }

    /// <summary>The box draws nothing, so no animation runs: the property
    /// keeps its value. PadForge's overlay windows, which the box's display
    /// draws, play theirs (screen/OverlayWindows.cs).</summary>
    [BoxModel.WpfShim]
    public class DoubleAnimation : AnimationTimeline
    {
        public DoubleAnimation() { }
        public DoubleAnimation(double toValue, Duration duration) { To = toValue; Duration = duration; }
        public DoubleAnimation(double fromValue, double toValue, Duration duration) { From = fromValue; To = toValue; Duration = duration; }
        public double? From { get; set; }
        public double? To { get; set; }
        public IEasingFunction EasingFunction { get; set; }
    }
}

namespace System.Windows
{
    [BoxModel.WpfShim]
    public readonly struct Duration
    {
        public Duration(TimeSpan timeSpan) { TimeSpan = timeSpan; HasTimeSpan = true; }
        public TimeSpan TimeSpan { get; }
        public bool HasTimeSpan { get; }
        public static Duration Automatic => default;
        public static implicit operator Duration(TimeSpan timeSpan) => new(timeSpan);
    }
}

namespace System.Windows.Controls
{
    [BoxModel.WpfShim]
    public enum Orientation { Horizontal, Vertical }

    [BoxModel.WpfShim]
    public class TextBlock : FrameworkElement
    {
        public TextBlock() { }
        public TextBlock(Documents.Inline inline) { }
        // WPF's TextBlock adds itself as an owner of TextElement's, so the
        // two are one property (TextBlock.cs, AddOwner).
        public static readonly DependencyProperty ForegroundProperty = Documents.TextElement.ForegroundProperty;
        public string Text { get; set; }
        public Media.Brush Foreground { get; set; }
        public Media.Brush Background { get; set; }
        public Media.FontFamily FontFamily { get; set; }
        public double FontSize { get; set; }
        public FontWeight FontWeight { get; set; }
        public FontStyle FontStyle { get; set; }
        public TextAlignment TextAlignment { get; set; }
        public TextWrapping TextWrapping { get; set; }
        public TextTrimming TextTrimming { get; set; }
        public List<Documents.Inline> Inlines { get; } = new();
    }

    [BoxModel.WpfShim]
    public class Decorator : FrameworkElement
    {
        public UIElement Child { get; set; }
    }

    [BoxModel.WpfShim]
    public class Border : Decorator
    {
        public Media.Brush Background { get; set; }

        /// <summary>WPF's BorderBrush (Border.cs 97-101 and 169-170,
        /// dotnet/wpf at 3cff265, MIT), a dependency property, so a resource
        /// reference to it keeps its key, which the page draws from
        /// (SetResourceReference).</summary>
        public static readonly DependencyProperty BorderBrushProperty =
            DependencyProperty.Register("BorderBrush", typeof(Media.Brush), typeof(Border));

        public Media.Brush BorderBrush
        {
            get => (Media.Brush)GetValue(BorderBrushProperty);
            set => SetValue(BorderBrushProperty, value);
        }

        public Thickness BorderThickness { get; set; }
        public Thickness Padding { get; set; }
        public CornerRadius CornerRadius { get; set; }
    }

    /// <summary>WPF's DockPanel (PresentationFramework/System/Windows/
    /// Controls/DockPanel.cs 55, dotnet/wpf at 3cff265, MIT) as the panel it
    /// is. The box lays nothing out, so its docking is not here.</summary>
    [BoxModel.WpfShim]
    public class DockPanel : Panel { }

    /// <summary>WPF's Viewbox (PresentationFramework/System/Windows/
    /// Controls/Viewbox.cs 49, dotnet/wpf at 3cff265, MIT) as the decorator
    /// it is. The box lays nothing out, so its stretch is not here.</summary>
    [BoxModel.WpfShim]
    public class Viewbox : Decorator { }

    [BoxModel.WpfShim]
    public class StackPanel : Panel
    {
        public Orientation Orientation { get; set; } = Orientation.Vertical;
    }

    [BoxModel.WpfShim]
    public class HeaderedContentControl : ContentControl
    {
        public object Header { get; set; }
    }

    [BoxModel.WpfShim]
    public class Expander : HeaderedContentControl
    {
        public bool IsExpanded { get; set; }
        protected virtual void OnExpanded() { }
        protected virtual void OnCollapsed() { }
#pragma warning disable CS0067
        public event RoutedEventHandler Expanded;
        public event RoutedEventHandler Collapsed;
#pragma warning restore CS0067
    }

    [BoxModel.WpfShim]
    public class HeaderedItemsControl : ItemsControl
    {
        public object Header { get; set; }
    }

    [BoxModel.WpfShim]
    public class MenuItem : HeaderedItemsControl
    {
        public static readonly DependencyProperty CommandProperty =
            DependencyProperty.Register("Command", typeof(System.Windows.Input.ICommand), typeof(MenuItem));
        public System.Windows.Input.ICommand Command
        {
            get => (System.Windows.Input.ICommand)GetValue(CommandProperty);
            set => SetValue(CommandProperty, value);
        }
        public object CommandParameter { get; set; }
        public object Icon { get; set; }
        public bool IsCheckable { get; set; }
        public bool IsChecked { get; set; }
#pragma warning disable CS0067
        public event RoutedEventHandler Click;
#pragma warning restore CS0067
    }

    [BoxModel.WpfShim]
    public class UserControl : ContentControl { }

    /// <summary>A radio button (RadioButton.cs 20, dotnet/wpf, MIT) and the
    /// name of its group (GroupName, 199-209). The box unchecks no other
    /// button of the group: the lines set each button's IsChecked
    /// themselves, and the page draws the buttons from that.</summary>
    [BoxModel.WpfShim]
    public class RadioButton : Primitives.ToggleButton
    {
        public string GroupName { get; set; } = string.Empty;
    }

    /// <summary>A button (Button.cs, dotnet/wpf at 3cff265, MIT) as far as
    /// its window keys go: IsDefault (67-71) and IsCancel (131-135), each
    /// false until set.</summary>
    [BoxModel.WpfShim]
    public class Button : Primitives.ButtonBase
    {
        public bool IsDefault { get; set; }
        public bool IsCancel { get; set; }
    }
}

namespace System.Windows
{
    [BoxModel.WpfShim]
    public enum TextWrapping { WrapWithOverflow, NoWrap, Wrap }

    [BoxModel.WpfShim]
    public enum TextTrimming { None, CharacterEllipsis, WordEllipsis }

    [BoxModel.WpfShim]
    public readonly struct CornerRadius
    {
        public CornerRadius(double uniformRadius) { TopLeft = TopRight = BottomRight = BottomLeft = uniformRadius; }
        public CornerRadius(double topLeft, double topRight, double bottomRight, double bottomLeft)
        {
            TopLeft = topLeft; TopRight = topRight; BottomRight = bottomRight; BottomLeft = bottomLeft;
        }
        public double TopLeft { get; }
        public double TopRight { get; }
        public double BottomRight { get; }
        public double BottomLeft { get; }
    }
}

namespace System.Windows.Data
{
    [BoxModel.WpfShim]
    public interface IMultiValueConverter
    {
        object Convert(object[] values, Type targetType, object parameter, CultureInfo culture);
        object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture);
    }

    [BoxModel.WpfShim]
    public abstract class BindingBase
    {
        public object FallbackValue { get; set; }
        public string StringFormat { get; set; }
    }
}

namespace System.Windows.Media.Imaging
{
    [BoxModel.WpfShim]
    public enum BitmapCacheOption { Default, OnDemand, OnLoad, None }

    [BoxModel.WpfShim]
    [Flags]
    public enum BitmapCreateOptions { None = 0, PreservePixelFormat = 1, DelayCreation = 2, IgnoreColorProfile = 4, IgnoreImageCache = 8 }

    /// <summary>A picture file decoded at EndInit as WPF's BitmapImage
    /// decodes one (BitmapImage.cs 330-470): its first frame, at
    /// DecodePixelWidth by DecodePixelHeight, the one not set following
    /// the picture's shape (399-412), as Bgra32 at 96 dots an inch
    /// (BoxModel.BoxPictures). WPF keeps the file's own format and dots
    /// an inch. A stream is read from its start, a URI must name a file,
    /// and bytes the box does not decode throw NotSupportedException, as
    /// WPF throws for bytes no decoder takes. The constructor with a URI
    /// decodes nothing, where WPF's decodes at once: no PadForge code on the
    /// box makes one.</summary>
    [BoxModel.WpfShim]
    public sealed class BitmapImage : BitmapSource
    {
        public BitmapImage() { }
        public BitmapImage(Uri uriSource) => UriSource = uriSource;
        public Uri UriSource { get; set; }
        public System.IO.Stream StreamSource { get; set; }
        public BitmapCacheOption CacheOption { get; set; }
        public BitmapCreateOptions CreateOptions { get; set; }
        public int DecodePixelWidth { get; set; }
        public int DecodePixelHeight { get; set; }
        public void BeginInit() { }
        public void EndInit()
        {
            byte[] bytes;
            if (StreamSource != null) bytes = BitmapDecoder.ReadAll(StreamSource);
            else if (UriSource == null) throw new InvalidOperationException("Property 'UriSource' or property 'StreamSource' must be set.");
            else if (UriSource.IsAbsoluteUri && UriSource.IsFile) bytes = System.IO.File.ReadAllBytes(UriSource.LocalPath);
            else throw new NotSupportedException("The URI prefix is not recognized.");
            var picture = BoxModel.BoxPictures.Read(bytes)
                ?? throw new NotSupportedException("No imaging component suitable to complete this operation was found.");
            int width = picture.Frames[0].Width, height = picture.Frames[0].Height;
            int finalWidth = DecodePixelWidth, finalHeight = DecodePixelHeight;
            if (finalWidth == 0 && finalHeight == 0)
            {
                finalWidth = width;
                finalHeight = height;
            }
            else if (finalWidth == 0) finalWidth = (width * finalHeight) / height;
            else if (finalHeight == 0) finalHeight = (height * finalWidth) / width;
            // A TransformedBitmap is never smaller than 1 (TransformedBitmap.cs 173-174).
            finalWidth = Math.Max(1, finalWidth);
            finalHeight = Math.Max(1, finalHeight);
            Pixels = BoxModel.BoxPictures.DecodeAt(picture, finalWidth, finalHeight);
            PixelWidth = finalWidth;
            PixelHeight = finalHeight;
            DpiX = 96;
            DpiY = 96;
            Format = PixelFormats.Bgra32;
            Stride = finalWidth * 4;
        }
    }
}

namespace System.Windows.Media.Media3D
{
    [BoxModel.WpfShim]
    public struct Vector3D
    {
        public Vector3D(double x, double y, double z) { X = x; Y = y; Z = z; }
        public double X { get; set; }
        public double Y { get; set; }
        public double Z { get; set; }
        public readonly double Length => Math.Sqrt(X * X + Y * Y + Z * Z);
        public readonly double LengthSquared => X * X + Y * Y + Z * Z;

        public void Normalize()
        {
            double length = Length;
            X /= length;
            Y /= length;
            Z /= length;
        }

        public static double DotProduct(Vector3D a, Vector3D b) => a.X * b.X + a.Y * b.Y + a.Z * b.Z;

        public static Vector3D CrossProduct(Vector3D a, Vector3D b) =>
            new(a.Y * b.Z - a.Z * b.Y, a.Z * b.X - a.X * b.Z, a.X * b.Y - a.Y * b.X);

        public static Vector3D operator +(Vector3D a, Vector3D b) => new(a.X + b.X, a.Y + b.Y, a.Z + b.Z);
        public static Vector3D operator -(Vector3D a, Vector3D b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
        public static Vector3D operator -(Vector3D v) => new(-v.X, -v.Y, -v.Z);
        public static Vector3D operator *(Vector3D v, double s) => new(v.X * s, v.Y * s, v.Z * s);
        public static Vector3D operator *(double s, Vector3D v) => new(v.X * s, v.Y * s, v.Z * s);
        public static Vector3D operator /(Vector3D v, double s) => new(v.X / s, v.Y / s, v.Z / s);
        public static explicit operator Point3D(Vector3D v) => new(v.X, v.Y, v.Z);
    }

    [BoxModel.WpfShim]
    public struct Point3D
    {
        public Point3D(double x, double y, double z) { X = x; Y = y; Z = z; }
        public double X { get; set; }
        public double Y { get; set; }
        public double Z { get; set; }
        public static Point3D operator +(Point3D p, Vector3D v) => new(p.X + v.X, p.Y + v.Y, p.Z + v.Z);
        public static Point3D operator -(Point3D p, Vector3D v) => new(p.X - v.X, p.Y - v.Y, p.Z - v.Z);
        public static Vector3D operator -(Point3D a, Point3D b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
        public static explicit operator Vector3D(Point3D p) => new(p.X, p.Y, p.Z);
    }

    [BoxModel.WpfShim]
    public struct Rect3D
    {
        public Rect3D(double x, double y, double z, double sizeX, double sizeY, double sizeZ)
        {
            X = x; Y = y; Z = z; SizeX = sizeX; SizeY = sizeY; SizeZ = sizeZ;
        }

        public double X { get; set; }
        public double Y { get; set; }
        public double Z { get; set; }
        public double SizeX { get; set; }
        public double SizeY { get; set; }
        public double SizeZ { get; set; }

        /// <summary>WPF's empty box: positive infinity at, negative infinity
        /// in size.</summary>
        public static Rect3D Empty => new(double.PositiveInfinity, double.PositiveInfinity, double.PositiveInfinity,
            double.NegativeInfinity, double.NegativeInfinity, double.NegativeInfinity);

        public readonly bool IsEmpty => SizeX < 0;
    }

    /// <summary>WPF's 4x4 matrix for row vectors: a point (x, y, z, 1) times
    /// the matrix, the offsets in the fourth row.</summary>
    [BoxModel.WpfShim]
    public struct Matrix3D
    {
        public Matrix3D(double m11, double m12, double m13, double m14,
                        double m21, double m22, double m23, double m24,
                        double m31, double m32, double m33, double m34,
                        double offsetX, double offsetY, double offsetZ, double m44)
        {
            M11 = m11; M12 = m12; M13 = m13; M14 = m14;
            M21 = m21; M22 = m22; M23 = m23; M24 = m24;
            M31 = m31; M32 = m32; M33 = m33; M34 = m34;
            OffsetX = offsetX; OffsetY = offsetY; OffsetZ = offsetZ; M44 = m44;
        }

        public double M11 { get; set; }
        public double M12 { get; set; }
        public double M13 { get; set; }
        public double M14 { get; set; }
        public double M21 { get; set; }
        public double M22 { get; set; }
        public double M23 { get; set; }
        public double M24 { get; set; }
        public double M31 { get; set; }
        public double M32 { get; set; }
        public double M33 { get; set; }
        public double M34 { get; set; }
        public double OffsetX { get; set; }
        public double OffsetY { get; set; }
        public double OffsetZ { get; set; }
        public double M44 { get; set; }

        public static Matrix3D Identity => new(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

        public static Matrix3D operator *(Matrix3D a, Matrix3D b) => new(
            a.M11 * b.M11 + a.M12 * b.M21 + a.M13 * b.M31 + a.M14 * b.OffsetX,
            a.M11 * b.M12 + a.M12 * b.M22 + a.M13 * b.M32 + a.M14 * b.OffsetY,
            a.M11 * b.M13 + a.M12 * b.M23 + a.M13 * b.M33 + a.M14 * b.OffsetZ,
            a.M11 * b.M14 + a.M12 * b.M24 + a.M13 * b.M34 + a.M14 * b.M44,
            a.M21 * b.M11 + a.M22 * b.M21 + a.M23 * b.M31 + a.M24 * b.OffsetX,
            a.M21 * b.M12 + a.M22 * b.M22 + a.M23 * b.M32 + a.M24 * b.OffsetY,
            a.M21 * b.M13 + a.M22 * b.M23 + a.M23 * b.M33 + a.M24 * b.OffsetZ,
            a.M21 * b.M14 + a.M22 * b.M24 + a.M23 * b.M34 + a.M24 * b.M44,
            a.M31 * b.M11 + a.M32 * b.M21 + a.M33 * b.M31 + a.M34 * b.OffsetX,
            a.M31 * b.M12 + a.M32 * b.M22 + a.M33 * b.M32 + a.M34 * b.OffsetY,
            a.M31 * b.M13 + a.M32 * b.M23 + a.M33 * b.M33 + a.M34 * b.OffsetZ,
            a.M31 * b.M14 + a.M32 * b.M24 + a.M33 * b.M34 + a.M34 * b.M44,
            a.OffsetX * b.M11 + a.OffsetY * b.M21 + a.OffsetZ * b.M31 + a.M44 * b.OffsetX,
            a.OffsetX * b.M12 + a.OffsetY * b.M22 + a.OffsetZ * b.M32 + a.M44 * b.OffsetY,
            a.OffsetX * b.M13 + a.OffsetY * b.M23 + a.OffsetZ * b.M33 + a.M44 * b.OffsetZ,
            a.OffsetX * b.M14 + a.OffsetY * b.M24 + a.OffsetZ * b.M34 + a.M44 * b.M44);

        /// <summary>The point times the matrix, divided by w when the matrix
        /// is not affine.</summary>
        public readonly Point3D Transform(Point3D p)
        {
            double x = p.X * M11 + p.Y * M21 + p.Z * M31 + OffsetX;
            double y = p.X * M12 + p.Y * M22 + p.Z * M32 + OffsetY;
            double z = p.X * M13 + p.Y * M23 + p.Z * M33 + OffsetZ;
            if (M14 != 0 || M24 != 0 || M34 != 0 || M44 != 1)
            {
                double w = p.X * M14 + p.Y * M24 + p.Z * M34 + M44;
                x /= w;
                y /= w;
                z /= w;
            }
            return new Point3D(x, y, z);
        }
    }

    [BoxModel.WpfShim]
    public abstract class Transform3D : Animation.Animatable
    {
        public abstract Matrix3D Value { get; }
    }

    [BoxModel.WpfShim]
    public sealed class MatrixTransform3D : Transform3D
    {
        public MatrixTransform3D() => Matrix = Matrix3D.Identity;
        public MatrixTransform3D(Matrix3D matrix) => Matrix = matrix;
        public Matrix3D Matrix { get; set; }
        public override Matrix3D Value => Matrix;
    }

    [BoxModel.WpfShim]
    public sealed class TranslateTransform3D : Transform3D
    {
        public TranslateTransform3D() { }
        public TranslateTransform3D(double offsetX, double offsetY, double offsetZ) { OffsetX = offsetX; OffsetY = offsetY; OffsetZ = offsetZ; }
        public double OffsetX { get; set; }
        public double OffsetY { get; set; }
        public double OffsetZ { get; set; }
        public override Matrix3D Value => new(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, OffsetX, OffsetY, OffsetZ, 1);
    }

    /// <summary>Scales about the origin, as the constructors used here
    /// make it.</summary>
    [BoxModel.WpfShim]
    public sealed class ScaleTransform3D : Transform3D
    {
        public ScaleTransform3D() { ScaleX = ScaleY = ScaleZ = 1; }
        public ScaleTransform3D(double scaleX, double scaleY, double scaleZ) { ScaleX = scaleX; ScaleY = scaleY; ScaleZ = scaleZ; }
        public double ScaleX { get; set; }
        public double ScaleY { get; set; }
        public double ScaleZ { get; set; }
        public override Matrix3D Value => new(ScaleX, 0, 0, 0, 0, ScaleY, 0, 0, 0, 0, ScaleZ, 0, 0, 0, 0, 1);
    }

    [BoxModel.WpfShim]
    public abstract class Model3D : Animation.Animatable
    {
        public Transform3D Transform { get; set; }
        public Rect3D Bounds => Rect3D.Empty;
    }

    [BoxModel.WpfShim]
    public sealed class Model3DCollection : List<Model3D> { }

    [BoxModel.WpfShim]
    public sealed class Model3DGroup : Model3D
    {
        public Model3DCollection Children { get; set; } = new();
    }

    [BoxModel.WpfShim]
    public abstract class Geometry3D : Animation.Animatable { }

    [BoxModel.WpfShim]
    public sealed class Point3DCollection : List<Point3D> { }

    [BoxModel.WpfShim]
    public sealed class MeshGeometry3D : Geometry3D
    {
        public Point3DCollection Positions { get; set; } = new();
    }

    [BoxModel.WpfShim]
    public sealed class GeometryModel3D : Model3D
    {
        public Geometry3D Geometry { get; set; }
    }
}

namespace System.Windows.Threading
{
    [BoxModel.WpfShim]
    public sealed class DispatcherHookEventArgs : EventArgs
    {
        public DispatcherHookEventArgs(DispatcherOperation operation) => Operation = operation;
        public DispatcherOperation Operation { get; }
    }

    [BoxModel.WpfShim]
    public delegate void DispatcherHookEventHandler(object sender, DispatcherHookEventArgs e);

    /// <summary>The model thread's dispatcher raises none of these: the
    /// UI-thread meter that listens to them hears nothing.</summary>
    [BoxModel.WpfShim]
    public sealed class DispatcherHooks
    {
#pragma warning disable CS0067
        public event EventHandler DispatcherInactive;
        public event DispatcherHookEventHandler OperationPosted;
        public event DispatcherHookEventHandler OperationStarted;
        public event DispatcherHookEventHandler OperationCompleted;
        public event DispatcherHookEventHandler OperationAborted;
        public event DispatcherHookEventHandler OperationPriorityChanged;
#pragma warning restore CS0067
    }
}

namespace Microsoft.Win32
{
    [BoxModel.WpfShim]
    public enum PowerModes { Resume = 1, StatusChange = 2, Suspend = 3 }

    [BoxModel.WpfShim]
    public class PowerModeChangedEventArgs : EventArgs
    {
        public PowerModeChangedEventArgs(PowerModes mode) => Mode = mode;
        public PowerModes Mode { get; }
    }

    [BoxModel.WpfShim]
    public delegate void PowerModeChangedEventHandler(object sender, PowerModeChangedEventArgs e);

    /// <summary>Windows' session and power broadcasts. The box gets none,
    /// so no event fires.</summary>
    [BoxModel.WpfShim]
    public static class SystemEvents
    {
#pragma warning disable CS0067
        public static event PowerModeChangedEventHandler PowerModeChanged;
        public static event EventHandler DisplaySettingsChanged;
        public static event EventHandler UserPreferenceChanged;
#pragma warning restore CS0067
    }
}

namespace Wpf.Ui.Appearance
{
    [BoxModel.WpfShim]
    public enum ApplicationTheme { Unknown, Dark, Light, HighContrast }

    /// <summary>WPF UI's Windows themes, in its order (src/Wpf.Ui/
    /// Appearance/SystemTheme.cs at 4.3.0).</summary>
    [BoxModel.WpfShim]
    public enum SystemTheme { Unknown, Custom, Light, Dark, HCWhite, HCBlack, HC1, HC2, Glow, CapturedMotion, Sunrise, Flow }

    /// <summary>WPF-UI's theme switch, which swaps the application's theme
    /// dictionary for the theme's (BoxModel.StockLooks.Swap). Its accent
    /// pass from Windows' color (ApplicationThemeManager.cs 71-78) is left
    /// out: PadForge puts its own accent on after every switch
    /// (EmberTheme.cs 64-73, ThemeManager.cs 321-323), which writes every
    /// key that pass writes.</summary>
    [BoxModel.WpfShim]
    public static class ApplicationThemeManager
    {
        static ApplicationTheme _theme = ApplicationTheme.Unknown;
        public static void Apply(ApplicationTheme applicationTheme)
        {
            _theme = applicationTheme;
            BoxModel.StockLooks.Swap(applicationTheme);
        }
        /// <summary>The theme PadForge's System choice follows, which WPF-UI
        /// reads from Windows (ApplicationThemeManager.cs 222-225 at 4.3.0).
        /// The box has no desktop: its screen is the page, which draws
        /// PadForge's dark look (web/shell/shell.css), so
        /// System is Dark here. Save a Copy reads it for the copy of System's
        /// look (ThemeGallery.xaml.cs 443-449).</summary>
        public static SystemTheme GetSystemTheme() => SystemTheme.Dark;
        /// <summary>WPF UI's ApplySystemTheme (ApplicationThemeManager.cs
        /// 182-202): the application theme for the system's, so the look
        /// put on and the copy Save a Copy writes agree. Left Unknown,
        /// EmberTheme took its light brushes for a dark page (EmberTheme.cs
        /// 66 and 80), and the recorder drew its first finger in ColdBrush's
        /// light value.</summary>
        public static void ApplySystemTheme()
        {
            var system = GetSystemTheme();
            Apply(system is SystemTheme.Dark or SystemTheme.CapturedMotion or SystemTheme.Glow ? ApplicationTheme.Dark
                : system is SystemTheme.HC1 or SystemTheme.HC2 or SystemTheme.HCBlack or SystemTheme.HCWhite ? ApplicationTheme.HighContrast
                : ApplicationTheme.Light);
        }
        public static ApplicationTheme GetAppTheme() => _theme;
    }

    /// <summary>WPF UI's accent manager (src/Wpf.Ui/Appearance/
    /// ApplicationAccentColorManager.cs 162-203 and 253-383 at 4.3.0,
    /// lepoco/wpfui, MIT) on the path PadForge's two calls take
    /// (EmberTheme.cs 73 and 582). Each names its accent and no glass color,
    /// so the three shades come from WPF UI's color math alone
    /// (ColorExtensions.cs 54-59, 151-193, 255-302, 331-396 and 448-485), ported
    /// below with its float steps.</summary>
    [BoxModel.WpfShim]
    public static class ApplicationAccentColorManager
    {
        const double BackgroundBrightnessThresholdValue = 80d;
        const float ByteMax = byte.MaxValue;

        public static void Apply(System.Windows.Media.Color systemAccent, ApplicationTheme applicationTheme = ApplicationTheme.Light, bool systemGlassColor = false)
        {
            System.Windows.Media.Color primaryAccent, secondaryAccent, tertiaryAccent;
            if (applicationTheme == ApplicationTheme.Dark)
            {
                primaryAccent = Update(systemAccent, 17, -30f);
                secondaryAccent = Update(systemAccent, 17, -45f);
                tertiaryAccent = Update(systemAccent, 17, -65f);
            }
            else
            {
                primaryAccent = Update(systemAccent, -10);
                secondaryAccent = Update(systemAccent, -25);
                tertiaryAccent = Update(systemAccent, -40);
            }
            UpdateColorResources(applicationTheme, systemAccent, primaryAccent, secondaryAccent, tertiaryAccent);
        }

        static void UpdateColorResources(ApplicationTheme applicationTheme, System.Windows.Media.Color systemAccent,
            System.Windows.Media.Color primaryAccent, System.Windows.Media.Color secondaryAccent, System.Windows.Media.Color tertiaryAccent)
        {
            var app = System.Windows.Application.Current;
            if (app == null) return;
            var res = app.Resources;
            if (ToHsv(secondaryAccent).Value > BackgroundBrightnessThresholdValue)
            {
                res["TextOnAccentFillColorPrimary"] = System.Windows.Media.Color.FromArgb(0xFF, 0x00, 0x00, 0x00);
                res["TextOnAccentFillColorSecondary"] = System.Windows.Media.Color.FromArgb(0x80, 0x00, 0x00, 0x00);
                res["TextOnAccentFillColorDisabled"] = System.Windows.Media.Color.FromArgb(0x77, 0x00, 0x00, 0x00);
                res["TextOnAccentFillColorSelectedText"] = System.Windows.Media.Color.FromArgb(0x00, 0x00, 0x00, 0x00);
                res["AccentTextFillColorDisabled"] = System.Windows.Media.Color.FromArgb(0x5D, 0x00, 0x00, 0x00);
            }
            else
            {
                res["TextOnAccentFillColorPrimary"] = System.Windows.Media.Color.FromArgb(0xFF, 0xFF, 0xFF, 0xFF);
                res["TextOnAccentFillColorSecondary"] = System.Windows.Media.Color.FromArgb(0x80, 0xFF, 0xFF, 0xFF);
                res["TextOnAccentFillColorDisabled"] = System.Windows.Media.Color.FromArgb(0x87, 0xFF, 0xFF, 0xFF);
                res["TextOnAccentFillColorSelectedText"] = System.Windows.Media.Color.FromArgb(0xFF, 0xFF, 0xFF, 0xFF);
                res["AccentTextFillColorDisabled"] = System.Windows.Media.Color.FromArgb(0x5D, 0xFF, 0xFF, 0xFF);
            }

            res["SystemAccentColor"] = systemAccent;
            res["SystemAccentColorPrimary"] = primaryAccent;
            res["SystemAccentColorSecondary"] = secondaryAccent;
            res["SystemAccentColorTertiary"] = tertiaryAccent;

            res["SystemAccentBrush"] = new System.Windows.Media.SolidColorBrush(systemAccent);
            res["SystemFillColorAttentionBrush"] = new System.Windows.Media.SolidColorBrush(secondaryAccent);

            res["AccentTextFillColorPrimaryBrush"] = new System.Windows.Media.SolidColorBrush(secondaryAccent);
            res["AccentTextFillColorSecondaryBrush"] = new System.Windows.Media.SolidColorBrush(tertiaryAccent);
            res["AccentTextFillColorTertiaryBrush"] = new System.Windows.Media.SolidColorBrush(primaryAccent);

            res["AccentFillColorSelectedTextBackgroundBrush"] = new System.Windows.Media.SolidColorBrush(systemAccent);

            var themeAccent = applicationTheme == ApplicationTheme.Dark ? secondaryAccent : primaryAccent;
            res["AccentFillColorDefault"] = themeAccent;
            res["AccentFillColorDefaultBrush"] = new System.Windows.Media.SolidColorBrush(themeAccent);
            res["AccentFillColorSecondary"] = System.Windows.Media.Color.FromArgb(229, themeAccent.R, themeAccent.G, themeAccent.B);
            res["AccentFillColorSecondaryBrush"] = new System.Windows.Media.SolidColorBrush(themeAccent) { Opacity = 0.9 };
            res["AccentFillColorTertiary"] = System.Windows.Media.Color.FromArgb(204, themeAccent.R, themeAccent.G, themeAccent.B);
            res["AccentFillColorTertiaryBrush"] = new System.Windows.Media.SolidColorBrush(themeAccent) { Opacity = 0.8 };
        }

        // ColorExtensions.cs 151-193, with no luminance factor, which the
        // calls above never pass.
        static System.Windows.Media.Color Update(System.Windows.Media.Color color, float brightnessFactor, float saturationFactor = 0)
        {
            (float hue, float rawSaturation, float rawBrightness) = ToHsv(color);
            (int red, int green, int blue) = FromHsvToRgb(hue, ToPercentage(rawSaturation + saturationFactor), ToPercentage(rawBrightness + brightnessFactor));
            return System.Windows.Media.Color.FromArgb(color.A, ToColorByte(red), ToColorByte(green), ToColorByte(blue));
        }

        // ColorExtensions.cs 255-302.
        static (float Hue, float Saturation, float Value) ToHsv(System.Windows.Media.Color color)
        {
            int red = color.R;
            int green = color.G;
            int blue = color.B;
            var max = Math.Max(red, Math.Max(green, blue));
            var min = Math.Min(red, Math.Min(green, blue));
            var fDelta = (max - min) / ByteMax;
            float hue;
            if (max <= 0) return (0f, 0f, 0f);
            float saturation = fDelta / (max / ByteMax);
            float value = max / ByteMax;
            if (fDelta <= 0.0) return (0f, saturation * 100f, value * 100f);
            if (max == red) hue = ((green - blue) / ByteMax) / fDelta;
            else if (max == green) hue = 2f + (((blue - red) / ByteMax) / fDelta);
            else hue = 4f + (((red - green) / ByteMax) / fDelta);
            if (hue < 0) hue += 360;
            return (hue * 60f, saturation * 100f, value * 100f);
        }

        // ColorExtensions.cs 331-396.
        static (int R, int G, int B) FromHsvToRgb(float hue, float saturation, float brightness)
        {
            int red = 0, green = 0, blue = 0;
            if (AlmostEquals(saturation, 0, 0.01f))
            {
                red = green = blue = (int)(((brightness / 100f) * ByteMax) + 0.5f);
                return (red, green, blue);
            }
            hue /= 360f;
            brightness /= 100f;
            saturation /= 100f;
            var hueAngle = (hue - (float)Math.Floor(hue)) * 6.0f;
            var f = hueAngle - (float)Math.Floor(hueAngle);
            var p = brightness * (1.0f - saturation);
            var q = brightness * (1.0f - (saturation * f));
            var t = brightness * (1.0f - (saturation * (1.0f - f)));
            switch ((int)hueAngle)
            {
                case 0: red = (int)((brightness * 255.0f) + 0.5f); green = (int)((t * 255.0f) + 0.5f); blue = (int)((p * 255.0f) + 0.5f); break;
                case 1: red = (int)((q * 255.0f) + 0.5f); green = (int)((brightness * 255.0f) + 0.5f); blue = (int)((p * 255.0f) + 0.5f); break;
                case 2: red = (int)((p * 255.0f) + 0.5f); green = (int)((brightness * 255.0f) + 0.5f); blue = (int)((t * 255.0f) + 0.5f); break;
                case 3: red = (int)((p * 255.0f) + 0.5f); green = (int)((q * 255.0f) + 0.5f); blue = (int)((brightness * 255.0f) + 0.5f); break;
                case 4: red = (int)((t * 255.0f) + 0.5f); green = (int)((p * 255.0f) + 0.5f); blue = (int)((brightness * 255.0f) + 0.5f); break;
                case 5: red = (int)((brightness * 255.0f) + 0.5f); green = (int)((p * 255.0f) + 0.5f); blue = (int)((q * 255.0f) + 0.5f); break;
            }
            return (red, green, blue);
        }

        // ColorExtensions.cs 448-485.
        static bool AlmostEquals(float numberOne, float numberTwo, float precision = 0)
        {
            if (precision <= 0) precision = float.Epsilon;
            return numberOne >= (numberTwo - precision) && numberOne <= (numberTwo + precision);
        }

        static float ToPercentage(float value) => value switch
        {
            > 100f => 100f,
            < 0f => 0f,
            _ => value,
        };

        static byte ToColorByte(int value)
        {
            if (value > byte.MaxValue) value = byte.MaxValue;
            else if (value < byte.MinValue) value = byte.MinValue;
            return Convert.ToByte(value);
        }
    }
}

namespace Wpf.Ui.Controls
{
    [BoxModel.WpfShim]
    public class Button : System.Windows.Controls.Button { }

    /// <summary>wpfui's TextBox (src/Wpf.Ui/Controls/TextBox/TextBox.cs 16,
    /// lepoco/wpfui, MIT), which is WPF's TextBox.</summary>
    [BoxModel.WpfShim]
    public class TextBox : System.Windows.Controls.TextBox { }

    /// <summary>wpfui's NumberBox (src/Wpf.Ui/Controls/NumberBox/
    /// NumberBox.cs 26, 40-49 and 137-141, lepoco/wpfui, MIT) as far as its
    /// value goes: Value, null until set. The box reads no keys, so the
    /// value changes only when code sets it.</summary>
    [BoxModel.WpfShim]
    public class NumberBox : TextBox
    {
        public double? Value { get; set; }
    }
}


namespace System.Windows.Media
{
    [BoxModel.WpfShim]
    public struct Matrix
    {
        public Matrix(double m11, double m12, double m21, double m22, double offsetX, double offsetY)
        {
            M11 = m11; M12 = m12; M21 = m21; M22 = m22; OffsetX = offsetX; OffsetY = offsetY;
        }
        public double M11 { get; set; }
        public double M12 { get; set; }
        public double M21 { get; set; }
        public double M22 { get; set; }
        public double OffsetX { get; set; }
        public double OffsetY { get; set; }
        public static Matrix Identity => new(1, 0, 0, 1, 0, 0);
        public readonly Point Transform(Point p) => new(p.X * M11 + p.Y * M21 + OffsetX, p.X * M12 + p.Y * M22 + OffsetY);
    }
}
