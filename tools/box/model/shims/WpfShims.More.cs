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
    }

    [BoxModel.WpfShim]
    public static class SystemParameters
    {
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

        public static string GetName(DependencyObject element) => (string)element.GetValue(NameProperty);
        public static void SetName(DependencyObject element, string value) => element.SetValue(NameProperty, value);
        public static void SetHelpText(DependencyObject element, string value) => element.SetValue(HelpTextProperty, value);
        public static string GetAutomationId(DependencyObject element) => (string)element.GetValue(AutomationIdProperty);
        public static void SetAutomationId(DependencyObject element, string value) => element.SetValue(AutomationIdProperty, value);
    }
}

namespace System.Windows.Automation.Peers
{
    [BoxModel.WpfShim]
    public abstract class AutomationPeer { }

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
    // A FrameworkContentElement, as WPF's is, for its resource references.
    public abstract class TextElement : FrameworkContentElement
    {
        public static readonly DependencyProperty ForegroundProperty =
            DependencyProperty.RegisterAttached("Foreground", typeof(Media.Brush), typeof(TextElement));
        public static readonly DependencyProperty FontFamilyProperty =
            DependencyProperty.RegisterAttached("FontFamily", typeof(Media.FontFamily), typeof(TextElement));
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
#pragma warning restore CS0067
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
        public void Dispose() { }
    }

    /// <summary>The box opens no window, so every handle is zero.</summary>
    [BoxModel.WpfShim]
    public sealed class WindowInteropHelper
    {
        public WindowInteropHelper(Window window) { }
        public IntPtr Handle => IntPtr.Zero;
        public IntPtr Owner { get; set; }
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
        public event DispatcherHookEventHandler OperationPosted;
        public event DispatcherHookEventHandler OperationStarted;
        public event DispatcherHookEventHandler OperationCompleted;
        public event DispatcherHookEventHandler OperationAborted;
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
