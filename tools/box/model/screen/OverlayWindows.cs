// PadForge's three overlay windows on the box: the shift layer's flyout, the
// flyout of a profile switch, of the controllers turned on or off and of a
// device, and the menu overlay. PadForge's own code runs them (lines.json), on
// the thread that stands for its UI thread. This file holds what their XAML
// names, and hands what each one shows to the box's display as values that no
// longer change. OverlayLayers.cs draws them on the display's own thread, and
// plays their slides there.
//
// Nothing here runs in the input loop. A menu is built only while a display is
// there, since a menu may open many times a minute. The flyouts keep their
// timers without a display too, because the device overlays take turns by them.
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using System.Windows.Threading;
using PadForge.Common;
using PadForge.Engine.Menus;
using SkiaSharp;

namespace BoxModel
{
    /// <summary>What the overlay windows show now.</summary>
    internal static class Overlays
    {
        internal static readonly OverlaySlot<FlyoutPicture> Layer = new(), Switch = new();
        internal static readonly OverlaySlot<MenuPicture> Menu = new();

        private static readonly ConditionalWeakTable<ImageSource, SKImage> s_pictures = new();

        /// <summary>A picture's pixels as the display draws them. PadForge keeps
        /// the pictures of its icons, so each is read once.</summary>
        internal static SKImage PictureOf(ImageSource source)
        {
            if (source == null) return null;
            if (s_pictures.TryGetValue(source, out var known)) return known;
            var image = BoxPictures.ImageOf(source, new());
            if (image != null) s_pictures.AddOrUpdate(source, image);
            return image;
        }

        internal static SKColor InkOf(Brush brush) => brush is SolidColorBrush solid ? BoxPictures.ColorOf(solid) : SKColors.Transparent;

        private static readonly FontFamily s_body = new("Selawik");

        /// <summary>PadForge's body face, which is Selawik on the display's pages
        /// and the Aurebesh font in Galactic Basic (TextFaces).</summary>
        internal static FontFamily FaceOf(CultureInfo culture) => LanguageCatalog.Resolve(culture)?.IsAurebesh == true ? TextFaces.AurebeshBody : s_body;
    }

    /// <summary>What one window shows, on its way to the display's
    /// thread.</summary>
    internal sealed class OverlaySlot<T> where T : class
    {
        // The thread of a display that is there asks at least ten times a
        // second.
        private const int AsksMs = 1000;

        private volatile T _picture;
        private volatile Action _wake;
        private long _askedAt = -AsksMs;

        /// <summary>A display is there that would show it.</summary>
        internal bool IsWatched => MenuClock.NowMs - Volatile.Read(ref _askedAt) < AsksMs;

        /// <summary>What to show, or null. For the display's thread.</summary>
        internal T Look(Action wake, long now)
        {
            _wake = wake;
            Volatile.Write(ref _askedAt, now);
            return _picture;
        }

        internal void Put(T picture)
        {
            if (Equals(picture, _picture)) return;
            _picture = picture;
            if (IsWatched) _wake?.Invoke();
        }
    }

    /// <summary>A number that moves by one of WPF's animations. Whoever draws it
    /// asks for its value.</summary>
    /// <param name="Began">On MenuClock.</param>
    /// <param name="Length">One way, in milliseconds.</param>
    /// <param name="BackAndForth">It goes on until another takes its
    /// place.</param>
    internal sealed record OverlayMove(double From, double To, long Began, double Length, bool BackAndForth, IEasingFunction Easing)
    {
        /// <summary>Starts an animation. It reports its end when its time is
        /// over, also when another one took its place by then, as WPF's clocks
        /// do. The windows count their shows because of that.</summary>
        internal static OverlayMove Begin(AnimationTimeline animation)
        {
            if (animation is not DoubleAnimation { Duration.HasTimeSpan: true } a) return null;
            bool forever = a.RepeatBehavior == RepeatBehavior.Forever;
            if (!forever)
            {
                var end = new DispatcherTimer { Interval = a.Duration.TimeSpan };
                end.Tick += (_, _) =>
                {
                    end.Stop();
                    a.RaiseCompleted();
                };
                end.Start();
            }
            return new(a.From ?? 0, a.To ?? 0, MenuClock.NowMs, Math.Max(1, a.Duration.TimeSpan.TotalMilliseconds), forever && a.AutoReverse, a.EasingFunction);
        }

        internal bool Runs(long now) => BackAndForth || now - Began < Length;

        internal double At(long now)
        {
            double t = Math.Max(0, now - Began) / Length;
            if (BackAndForth) t = t % 2 <= 1 ? t % 2 : 2 - t % 2;
            else if (t >= 1) return To;
            return From + (To - From) * (Easing?.Ease(t) ?? t);
        }
    }

    /// <summary>The icon before a flyout's line: a glyph of Segoe Fluent Icons,
    /// one of DeviceTypeGlyph's drawings, an emoji or a picture.</summary>
    internal sealed record FlyoutIcon(string Glyph, string Drawing, string Emoji, SKImage Picture, SKColor Ink);

    /// <param name="Dot">A layer's color after its name.</param>
    /// <param name="Language">Its text's. A flyout mirrors in a right-to-left
    /// one.</param>
    internal sealed record FlyoutFace(FlyoutIcon Icon, string Text, SKColor Ink, SKColor? Dot, SKColor Ground, SKColor Edge, CultureInfo Language);

    /// <param name="Y">How far down the panel stands, unless it slides.</param>
    internal sealed record FlyoutPicture(FlyoutFace Face, double Y, OverlayMove Slide, OverlayMove Flash);

    /// <summary>One thing on a menu, in the menu's own measure.</summary>
    /// <param name="Place">All of its ink lies in it.</param>
    internal abstract record MenuPart(SKRect Place);
    internal sealed record MenuCell(SKRect Place, SKPath Outline, SKColor Fill, SKColor Edge, float Thickness) : MenuPart(Place);
    internal sealed record MenuIcon(SKRect Place, SKImage Picture) : MenuPart(Place);
    internal sealed record MenuWords(SKRect Place, BoxText.Layout Text, Point At, SKColor Ink) : MenuPart(Place);

    /// <param name="X">The menu's Screen Position, in percent, as is
    /// Y.</param>
    internal sealed record MenuPicture(IReadOnlyList<MenuPart> Parts, double Width, double Height, double X, double Y, double Opacity);

    /// <summary>What PadForge's overlay windows are here in place of a WPF window:
    /// up or not, and what they show goes to the display.</summary>
    public abstract class OverlayWindow : Window
    {
        /// <summary>The names under which the windows' code animates and colors
        /// the glyph (UIElement and Control in WPF).</summary>
        public static readonly DependencyProperty OpacityProperty = DependencyProperty.Register("Opacity", typeof(double), typeof(OverlayWindow));
        public static readonly DependencyProperty ForegroundProperty = TextBlock.ForegroundProperty;

        private bool _asked, _closed;

        public new void Show()
        {
            if (_closed) return;
            Visibility = Visibility.Visible;
            Changed();
        }

        public new void Hide()
        {
            Visibility = Visibility.Collapsed;
            Changed();
        }

        /// <summary>It is gone from the display at once. A slide's end or a timer
        /// that comes later must not touch the window that follows.</summary>
        public new void Close()
        {
            Hide();
            HandOver();
            _closed = true;
        }

        /// <summary>It looks different. What changes in one go reaches the display
        /// as one picture, since a line may change just before the flyout goes
        /// back down to slide in.</summary>
        internal void Changed()
        {
            if (_asked || _closed) return;
            _asked = true;
            Dispatcher.BeginInvoke(() =>
            {
                _asked = false;
                if (!_closed) HandOver();
            });
        }

        /// <summary>Puts what it shows in its slot, or null while it is
        /// hidden.</summary>
        private protected abstract void HandOver();
    }

    /// <summary>A flyout's slide, as its code calls WPF's
    /// TranslateTransform.</summary>
    internal sealed class OverlaySlide(double x, double y) : Transform
    {
        public static readonly DependencyProperty YProperty = DependencyProperty.Register("Y", typeof(double), typeof(OverlaySlide));

        private double _y = y;
        internal Action Changed;

        public double X { get; } = x;

        public double Y
        {
            get => _y;
            set
            {
                _y = value;
                Changed?.Invoke();
            }
        }

        internal OverlayMove Move { get; private set; }

        public void BeginAnimation(DependencyProperty _, AnimationTimeline animation)
        {
            Move = OverlayMove.Begin(animation);
            Changed?.Invoke();
        }
    }

    /// <summary>A flyout's panel, which slides.</summary>
    internal sealed class OverlayPanel(Action changed) : Grid
    {
        private OverlaySlide _slide;

        public new OverlaySlide RenderTransform
        {
            get => _slide;
            set
            {
                _slide = value;
                value.Changed = changed;
            }
        }
    }

    /// <summary>The glyph before a flyout's line, which flashes while the
    /// controllers start.</summary>
    internal sealed class OverlayGlyph : TextBlock
    {
        internal OverlayMove Flash { get; private set; }

        public new void BeginAnimation(DependencyProperty _, AnimationTimeline animation) => Flash = OverlayMove.Begin(animation);

        /// <summary>The accent on the line Active. Without PadForge's application
        /// it is the ember the menu overlay falls back to.</summary>
        public new void SetResourceReference(DependencyProperty _, object name)
            => Foreground = TryFindResource(name) as Brush ?? new SolidColorBrush(Color.FromRgb(0xF2, 0x5C, 0x1F));
    }

    /// <summary>PadForge's KindIcon as far as the flyout sets it.</summary>
    internal sealed class OverlayKind : FrameworkElement
    {
        public string Glyph { get; set; }
        public Geometry Shape { get; set; }
        public Brush Foreground { get; set; }
    }

    /// <summary>A text on a menu. The menu's code measures it to place
    /// it.</summary>
    internal sealed class OverlayLabel : TextBlock
    {
        internal BoxText.Layout Layout { get; private set; }

        /// <summary>Where the layout begins in the room it was centered in.</summary>
        internal double Lead => double.IsInfinity(MaxWidth) ? 0 : (MaxWidth - Layout.Width) / 2;

        public new void Measure(Size _)
        {
            var culture = CultureInfo.CurrentUICulture;
            Layout = BoxText.Lay(new BoxText.Request
            {
                Text = Text, Culture = culture, Family = FontFamily ?? Overlays.FaceOf(culture), Weight = FontWeights.Normal, EmSize = FontSize,
                MaxWidth = double.IsInfinity(MaxWidth) ? 0 : MaxWidth, MaxHeight = double.IsInfinity(MaxHeight) ? double.MaxValue : MaxHeight,
                Alignment = TextAlignment, Trimming = TextTrimming, Foreground = Foreground,
            });
            DesiredSize = new Size(Layout.Width, Layout.Height);
        }
    }
}

namespace PadForge.Views
{
    using BoxModel;

    /// <summary>What ProfileSwitchOverlay.xaml names.</summary>
    public partial class ProfileSwitchOverlay : OverlayWindow
    {
        private OverlayPanel FlyoutPanel;
        private readonly Border ShadowBorder = new(), ContentBorder = new();
        private readonly OverlayGlyph StatusIcon = new();
        private readonly OverlayKind KindIcon = new() { Visibility = Visibility.Collapsed };
        private readonly TextBlock StatusText = new();

        private void InitializeComponent() => FlyoutPanel = new OverlayPanel(Changed);

        private protected override void HandOver()
        {
            var slide = FlyoutPanel.RenderTransform;
            var icon = KindIcon.IsVisible
                ? new FlyoutIcon(KindIcon.Glyph, (KindIcon.Shape as PathGeometry)?.Data, null, null, Overlays.InkOf(KindIcon.Foreground))
                : new FlyoutIcon(StatusIcon.Text, null, null, null, Overlays.InkOf(StatusIcon.Foreground));
            Overlays.Switch.Put(!IsVisible ? null : new(new(icon, StatusText.Text ?? "", Overlays.InkOf(StatusText.Foreground), null,
                Overlays.InkOf(ContentBorder.Background), Overlays.InkOf(ContentBorder.BorderBrush), CultureInfo.CurrentUICulture), slide.Y, slide.Move, StatusIcon.Flash));
        }
    }

    /// <summary>What ShiftLayerFlyout.xaml names.</summary>
    public partial class ShiftLayerFlyout : OverlayWindow
    {
        private OverlayPanel FlyoutPanel;
        private readonly Border ShadowBorder = new(), ContentBorder = new();
        private readonly TextBlock StatusIcon = new(), LayerNameText = new();
        private readonly System.Windows.Controls.Image StatusImage = new() { Visibility = Visibility.Collapsed };
        private readonly Ellipse ColorDot = new();

        private void InitializeComponent() => FlyoutPanel = new OverlayPanel(Changed);

        private protected override void HandOver()
        {
            var slide = FlyoutPanel.RenderTransform;
            var icon = new FlyoutIcon(null, null, StatusIcon.IsVisible ? StatusIcon.Text : null, StatusImage.IsVisible ? Overlays.PictureOf(StatusImage.Source) : null,
                Overlays.InkOf(StatusIcon.Foreground));
            Overlays.Layer.Put(!IsVisible ? null : new(new(icon, LayerNameText.Text ?? "", Overlays.InkOf(LayerNameText.Foreground), Overlays.InkOf(ColorDot.Fill),
                Overlays.InkOf(ContentBorder.Background), Overlays.InkOf(ContentBorder.BorderBrush), CultureInfo.CurrentUICulture), slide.Y, slide.Move, null));
        }
    }

    /// <summary>What MenuOverlayWindow.xaml names.</summary>
    public partial class MenuOverlayWindow : OverlayWindow
    {
        private readonly Canvas MenuCanvas = new();

        private void InitializeComponent() { }

        private protected override void HandOver()
        {
            Overlays.Menu.Put(!IsVisible || _menu == null || !(MenuCanvas.Width > 0) || !(MenuCanvas.Height > 0) ? null
                : new(MenuCanvas.Children.Select(child => PartOf((FrameworkElement)child)).Where(part => part != null).ToArray(),
                    MenuCanvas.Width, MenuCanvas.Height, _menu.PosXPercent, _menu.PosYPercent, Opacity));
        }

        private static MenuPart PartOf(FrameworkElement child)
        {
            double left = Canvas.GetLeft(child), top = Canvas.GetTop(child);
            (left, top) = (double.IsNaN(left) ? 0 : left, double.IsNaN(top) ? 0 : top);
            switch (child)
            {
                case Shape shape:
                    // Its place is settled, and only its colors change from here.
                    var outline = (SKPath)(shape.Tag ??= OutlineOf(shape, left, top));
                    if (outline == null) return null;
                    var room = outline.Bounds;
                    room.Inflate((float)shape.StrokeThickness, (float)shape.StrokeThickness);
                    return new MenuCell(room, outline, Overlays.InkOf(shape.Fill), Overlays.InkOf(shape.Stroke), (float)shape.StrokeThickness);
                case System.Windows.Controls.Image image:
                    return Overlays.PictureOf(image.Source) is { } picture
                        ? new MenuIcon(SKRect.Create((float)left, (float)top, (float)image.Width, (float)image.Height), picture) : null;
                case OverlayLabel label:
                    // A letter may stand out of its line a little.
                    var words = SKRect.Create((float)left, (float)top, (float)label.Layout.Width, (float)label.Layout.Height);
                    words.Inflate((float)(label.FontSize / 4), (float)(label.FontSize / 4));
                    return new MenuWords(words, label.Layout, new Point(left - label.Lead, top), Overlays.InkOf(label.Foreground));
                default:
                    return null;
            }
        }

        /// <summary>The line a shape's stroke runs along. A rectangle and an
        /// ellipse keep their stroke inside of their size, and a path has it on
        /// both sides of its outline.</summary>
        private static SKPath OutlineOf(Shape shape, double left, double top)
        {
            using var path = new SKPathBuilder();
            double half = shape.StrokeThickness / 2;
            var box = SKRect.Create((float)(left + half), (float)(top + half), (float)(shape.Width - 2 * half), (float)(shape.Height - 2 * half));
            SKPoint At(Point p) => new((float)(p.X + left), (float)(p.Y + top));
            switch (shape)
            {
                case Rectangle rectangle:
                    path.AddRoundRect(box, (float)rectangle.RadiusX, (float)rectangle.RadiusY, SKPathDirection.Clockwise);
                    break;
                case Ellipse:
                    path.AddOval(box, SKPathDirection.Clockwise);
                    break;
                case System.Windows.Shapes.Path { Data: GeometryGroup group }:
                    path.FillType = SKPathFillType.EvenOdd;
                    foreach (var ellipse in group.Children.OfType<EllipseGeometry>())
                        path.AddCircle((float)(ellipse.Center.X + left), (float)(ellipse.Center.Y + top), (float)ellipse.RadiusX, SKPathDirection.Clockwise);
                    break;
                case System.Windows.Shapes.Path { Data: PathGeometry geometry }:
                    foreach (var figure in geometry.Figures)
                    {
                        path.MoveTo(At(figure.StartPoint));
                        foreach (var segment in figure.Segments)
                            if (segment is LineSegment line) path.LineTo(At(line.Point));
                            else if (segment is ArcSegment arc)
                                path.ArcTo(new((float)arc.Size.Width, (float)arc.Size.Height), (float)arc.RotationAngle, arc.IsLargeArc ? SKPathArcSize.Large : SKPathArcSize.Small,
                                    arc.SweepDirection == SweepDirection.Clockwise ? SKPathDirection.Clockwise : SKPathDirection.CounterClockwise, At(arc.Point));
                        if (figure.IsClosed) path.Close();
                    }
                    break;
                default:
                    return null;
            }
            return path.Detach();
        }
    }
}
