// PadForge's Screen Overlay window (Views/ScreenOverlay.xaml and its code) on
// the box's own display. What it shows is drawn by PadForge's content view.
//
// On Windows a mouse moves and sizes an overlay while PadForge is in front, and
// each shows its outline then. The box has no mouse on its display. The page
// that lists the overlays moves and sizes them (PageRoot.Overlays.cs), and
// while somebody has it open each overlay shows its outline on the display.
using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using BoxModel;
using PadForge.Common;
using PadForge.Resources.Strings;
using PadForge.Services;
using PadForge.ViewModels;

namespace PadForge.Views
{
    public partial class ScreenOverlay : Window
    {
        private readonly ScreenOverlayContentView _content = new();
        private double _opacity = 1;
        private bool _shown, _arranging;
        private ScreenRect _place;

        // The drawings of what it shows and of its outline, and what is up.
        private BitmapSource _drawn, _outline;
        private (int Width, int Height, double Letters, string Hint) _outlineOf;
        private OverlayPicture _picture;

        /// <summary>A drag on Windows raises these. Here the page tells the
        /// overlay's item where it goes.</summary>
        public event Action PositionChanged { add { } remove { } }
        public event Action<Vector, bool> PanDragged { add { } remove { } }
        internal bool InGesture => false;

        /// <summary>Without a display no overlay is up.</summary>
        internal static bool HasDisplay => !OverlayDesktop.Display.Empty;

        public new bool IsVisible => _shown;
        public new double ActualWidth => _place.Width;
        public new double ActualHeight => _place.Height;

        /// <summary>PadForge shows a window and gives it its place right after,
        /// and there it is drawn.</summary>
        public new void Show() => _shown = true;

        public new void Hide()
        {
            _shown = false;
            _picture = null;
            _drawn = null;
            OverlayDesktop.Remove(this);
        }

        public new void Close() => Hide();

        /// <summary>Puts the window where <paramref name="item"/> belongs on
        /// the display.</summary>
        internal void PlaceOn(ScreenOverlayItem item)
        {
            var display = OverlayDesktop.Display;
            Take(PlaceOf(item, display.Width, display.Height));
        }

        /// <summary>Back to the middle, as Reset Position does.</summary>
        internal void Center(double step)
        {
            var display = OverlayDesktop.Display;
            Take(Middle((int)Width, (int)Height, display.Width, display.Height, step));
        }

        private void Take(ScreenRect place)
        {
            if (place.Width != _place.Width || place.Height != _place.Height) _drawn = null;
            _place = place;
            (Left, Top) = (place.X, place.Y);
            Publish();
        }

        /// <summary>Where an overlay stands on a display of a size: where it was
        /// put, if any of it shows there, and in the middle otherwise. One that
        /// was sized on a larger display is cut to this one.</summary>
        internal static ScreenRect PlaceOf(ScreenOverlayItem item, int width, int height)
        {
            int wide = (int)Math.Round(item.Width), high = (int)Math.Round(item.Height);
            if (!OverlayPlacement.HasPlace(item.Left, item.Top))
                return Middle(wide, high, width, height, (item.Number - 1) * InputService.ScreenOverlayStep);
            var place = new ScreenRect((int)Math.Round(item.Left), (int)Math.Round(item.Top), Math.Min(wide, width), Math.Min(high, height));
            return place.Within(width, height).Empty ? Middle(wide, high, width, height, 0) : place;
        }

        /// <summary>FlyoutPlacement.CenterOn's place, on the box's
        /// display.</summary>
        private static ScreenRect Middle(int wide, int high, int width, int height, double step)
        {
            (wide, high) = (Math.Min(wide, width), Math.Min(high, height));
            var (x, y) = FlyoutPlacement.At(new FlyoutPlacement.WorkArea(0, 0, width, height, 1), wide, high, 50, 50);
            int s = (int)Math.Round(step, MidpointRounding.AwayFromZero);
            return new ScreenRect(x + s, y + s, wide, high);
        }

        internal void ShowContent(ScreenOverlayContent content)
        {
            var before = _content.Shown;
            _content.Show(content);
            // The view keeps what it has when the same comes again.
            if (ReferenceEquals(before, _content.Shown)) return;
            _drawn = null;
            Publish();
        }

        /// <summary>How opaque the content is. The outline keeps its full
        /// strength.</summary>
        internal void SetContentOpacity(double opacity)
        {
            _opacity = Math.Clamp(opacity, 0.0, 1.0);
            Publish();
        }

        /// <summary>PadForge asks at every tick whether it is in front. Here the
        /// page that places the overlays says when it is open.</summary>
        internal void SetArranging(bool inFront)
        {
            bool open = OverlayDesktop.OverlaysPage.Open;
            if (_arranging == open) return;
            _arranging = open;
            Publish();
        }

        private void Publish()
        {
            if (!_shown || _place.Empty) return;
            bool empty = _content.Shown.IsEmpty || _opacity <= 0;
            if (!empty) _drawn ??= OverlayDesktop.Render(_content, _place.Width, _place.Height);
            if (!_arranging) _outline = null;
            var picture = new OverlayPicture(empty && !_arranging ? default : _place, empty ? null : _drawn, _opacity)
            {
                Over = _arranging ? Outline() : null,
            };
            if (picture == _picture) return;
            _picture = picture;
            OverlayDesktop.Put(this, picture, raise: false);
        }

        /// <summary>The window's outline, and in an empty one why it is empty,
        /// in letters that can be read from a sofa.</summary>
        private BitmapSource Outline()
        {
            var s = Strings.Instance;
            string hint = !_content.Shown.IsEmpty ? "" : _content.Shown.Blank switch
            {
                KeyboardScreenService.Blank.NoPicture => s.ScreenOverlay_Blank_NoPicture,
                KeyboardScreenService.Blank.NoLightbar => s.ScreenOverlay_Blank_NoLightbar,
                _ => s.ScreenOverlay_Empty,
            };
            int width = _place.Width, height = _place.Height;
            double letters = Math.Max(12, OverlayDesktop.Display.Height / 45.0);
            if (_outline != null && _outlineOf == (width, height, letters, hint)) return _outline;

            double line = Math.Max(1, Math.Round(letters / 8));
            var visual = new DrawingVisual();
            using (var dc = visual.RenderOpen())
            {
                if (hint.Length > 0) DrawHint(dc, hint, width, height, letters);
                dc.DrawRectangle(null, new Pen(Ember, line), new Rect(line / 2, line / 2, width - line, height - line));
            }
            var drawn = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
            drawn.Render(visual);
            drawn.Freeze();
            (_outline, _outlineOf) = (drawn, (width, height, letters, hint));
            return drawn;
        }

        /// <summary>App.xaml's EmberBrush.</summary>
        private static readonly Brush Ember = new SolidColorBrush(Color.FromRgb(0xFF, 0x6B, 0x2C));

        /// <summary>The window's EmptyHint: white on a dark field in the
        /// middle, on as many lines as it needs.</summary>
        private static void DrawHint(DrawingContext dc, string hint, int width, int height, double letters)
        {
            double margin = letters * 2 / 3, side = letters / 2, above = letters / 4;
            double most = width - 2 * (margin + side), tall = height - 2 * (margin + above);
            if (most < letters || tall < letters) return;
            var text = new FormattedText(hint, System.Globalization.CultureInfo.CurrentUICulture, FlowDirection.LeftToRight,
                new Typeface(TextFaces.StandardBody, FontStyles.Normal, FontWeights.Normal, FontStretches.Normal), letters, Brushes.White, 1)
            {
                MaxTextWidth = most, MaxTextHeight = tall, TextAlignment = TextAlignment.Center,
            };
            var field = new Rect((width - text.Width) / 2 - side, (height - text.Height) / 2 - above, text.Width + 2 * side, text.Height + 2 * above);
            dc.DrawRectangle(new SolidColorBrush(Color.FromArgb(0xA0, 0, 0, 0)), null, field);
            dc.DrawText(text, new Point((width - most) / 2, (height - text.Height) / 2));
        }

        /// <summary>No window of another program lies over the box's
        /// display.</summary>
        internal void KeepOnTop() { }
        internal static bool IsOurWindow(IntPtr hwnd) => false;
        internal static void KeepAboveOthers(IntPtr hwnd, Func<IntPtr, bool> isOurs) { }
    }
}
