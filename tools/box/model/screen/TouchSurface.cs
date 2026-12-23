// PadForge's Touchpad Overlay on the box's own display: the touch surface that
// is the touchpad of the controller its device is assigned to.
//
// The window's own code is PadForge's (TouchpadOverlay.xaml.cs, lines.json): the
// fingers and their slots, the click bar, the double tap, the drag with three
// fingers and what the device reads. This file holds what its XAML names, sends
// it the fingers of a touch panel as WPF does, and hands the display what it
// looks like. The window is there while a touch panel is, and it is seen over a
// PC's picture.
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using BoxModel;
using SkiaSharp;
using TouchPoint = BoxModel.TouchPoint;

namespace PadForge.Views
{
    /// <summary>PadForge's interface thread calls it, except for
    /// <see cref="Now"/> and <see cref="Finger"/>.</summary>
    public partial class TouchpadOverlay
    {
        // TouchpadOverlay.xaml, in its order: its size, the surface, the dots
        // under the first two fingers, the click bar and the grip that resizes.
        internal const double BarHeight = 32;
        internal static readonly Color s_edge = Color.FromArgb(0x60, 0xFF, 0xFF, 0xFF);
        internal static readonly Color s_first = Color.FromArgb(0x80, 0xFF, 0x66, 0x00), s_second = Color.FromArgb(0x80, 0x00, 0x66, 0xFF);

        internal Border Surface, ClickBar;
        internal Canvas RootCanvas;
        internal Ellipse Finger0Dot, Finger1Dot;
        internal Path ResizeGrip;

        private void InitializeComponent()
        {
            (MinWidth, MinHeight, Width, Height) = (150, 80, 500, 250);
            Surface = new Border { Name = "Surface", Background = new SolidColorBrush(Color.FromArgb(0x30, 0xFF, 0xFF, 0xFF)) };
            RootCanvas = new Canvas { Name = "RootCanvas" };
            Finger0Dot = new Ellipse { Name = "Finger0Dot", Width = 20, Height = 20, Visibility = Visibility.Collapsed };
            Finger1Dot = new Ellipse { Name = "Finger1Dot", Width = 20, Height = 20, Visibility = Visibility.Collapsed };
            ClickBar = new Border { Name = "ClickBar", Background = new SolidColorBrush(Color.FromArgb(0x40, 0xFF, 0xFF, 0xFF)) };
            ResizeGrip = new Path { Name = "ResizeGrip" };
        }

        /// <summary>What it looks like. It never changes.</summary>
        /// <param name="First">Where the first finger's dot begins on the
        /// surface.</param>
        internal sealed record Picture(double Left, double Top, double Width, double Height, Color Surface, Color Bar, Point? First, Point? Second);

        private static volatile TouchpadOverlay s_open; // from Show to Hide
        private static volatile Picture s_picture;
        private static bool s_panel;

        /// <summary>Has the display's thread look again.</summary>
        internal static volatile Action Wake;

        /// <summary>What there is to see, or null. Any thread may ask.</summary>
        internal static Picture Now => s_picture;

        /// <summary>A touch panel is there, or the last one went.</summary>
        internal static void Panel(bool there)
        {
            s_panel = there;
            s_open?.See(there);
        }

        public new void Show()
        {
            s_open = this;
            See(s_panel);
        }

        /// <summary>The next Show gives it its place, or none for the
        /// middle.</summary>
        public new void Hide()
        {
            if (s_open == this) s_open = null;
            See(false);
            (Left, Top) = (double.NaN, double.NaN);
        }

        public new void Close() => Hide();

        private void See(bool seen)
        {
            if (seen != IsVisible)
            {
                _on.Clear();
                Visibility = seen ? Visibility.Visible : Visibility.Collapsed;
                OnIsVisibleChanged(this, default);
                UpdateClickBarVisual();
            }
            if (seen) EnsureOnScreen(0);
            Lay();
        }

        /// <summary>Puts it in the middle of the display when it has no place on
        /// it (OverlayPlacement.EnsureOnScreen).</summary>
        public void EnsureOnScreen(int preferredMonitor)
        {
            var on = TouchWindows.Display;
            if (Left + Width > on.X && Left < on.X + on.Width && Top + Height > on.Y && Top < on.Y + on.Height) return;
            Left = on.X + (on.Width - Width) / 2;
            Top = on.Y + (on.Height - Height) / 2;
        }

        /// <summary>The display was changed for another.</summary>
        internal static void Again() => s_open?.See(s_panel);

        /// <summary>Reset Position on a window that is up. PadForge's own handler,
        /// which has run before, moves a window of Windows and saves its
        /// place (InputService, OnResetTouchpadOverlayPosition).</summary>
        internal static void Center()
        {
            if (s_open is not { } window) return;
            (window.Left, window.Top) = (double.NaN, double.NaN);
            if (!window.IsVisible) return;
            window.See(true);
            window.PositionChanged?.Invoke();
        }

        private Point PointToScreen(Point p) => new(Left + p.X, Top + p.Y);

        /// <summary>The surface fills what the bar leaves. What it looks like goes
        /// to the display once PadForge's own work for it, which was queued
        /// before, is done.</summary>
        private void Lay()
        {
            (RootCanvas.ActualWidth, RootCanvas.ActualHeight) = (Width, Math.Max(1, Height - BarHeight));
            Dispatcher.BeginInvoke(() =>
            {
                static Point? At(Ellipse dot) => dot.IsVisible ? new Point(Canvas.GetLeft(dot), Canvas.GetTop(dot)) : null;
                static Color Of(Border border) => ((SolidColorBrush)border.Background).Color;
                var picture = IsVisible ? new Picture(Left, Top, Width, Height, Of(Surface), Of(ClickBar), At(Finger0Dot), At(Finger1Dot)) : null;
                if (s_open != null && s_open != this || picture == s_picture) return;
                s_picture = picture;
                Wake?.Invoke();
            });
        }

        // The fingers. A touch goes to the element it lands on and bubbles to the
        // window, which captures it.

        private sealed class Touch(int id) : TouchDevice(id);

        private enum On { Window, Bar, Grip }

        private readonly Dictionary<uint, On> _on = [];

        /// <summary>How far from the lower right corner a finger still takes the
        /// grip, which a mouse drags on a PC. The box's display has no
        /// mouse.</summary>
        internal const double GripReach = 32;

        /// <summary>What a finger did. The panels' thread calls it.</summary>
        internal static void Finger(TouchStep step, TouchPoint p)
        {
            if (s_open is { } window) window.Dispatcher.BeginInvoke(() => window.Take(step, p));
        }

        private void Take(TouchStep step, TouchPoint p)
        {
            if (!IsVisible) return;
            var at = new Point(p.X - Left, p.Y - Top);
            var touch = new TouchEventArgs(new Touch((int)p.Finger), at);
            if (step == TouchStep.Lost)
            {
                // No TouchUp comes for it, which PadForge heals as it does for a
                // window that was hidden.
                _on.Clear();
                ResetTouchTracking();
                UpdateClickBarVisual();
            }
            else if (step == TouchStep.Down)
            {
                if (p.Palm) return;
                var on = at.X >= Width - GripReach && at.Y >= Height - GripReach ? On.Grip : at.Y >= Height - BarHeight ? On.Bar : On.Window;
                _on[p.Finger] = on;
                if (on == On.Window) OnTouchDown(touch);
                else if (on == On.Bar) ClickBar_TouchDown(ClickBar, touch);
                else ResizeGrip_MouseLeftButtonDown(ResizeGrip, new MouseButtonEventArgs(MouseButton.Left, at, MouseButtonState.Pressed));
            }
            else if (_on.TryGetValue(p.Finger, out var on))
            {
                // A finger that turned out to be a palm lifts.
                if (step == TouchStep.Up || p.Palm) _on.Remove(p.Finger);
                if (_on.ContainsKey(p.Finger))
                {
                    if (on == On.Window) OnTouchMove(touch);
                    else if (on == On.Grip) ResizeGrip_MouseMove(ResizeGrip, new MouseEventArgs(at, MouseButtonState.Pressed));
                    else if (at.Y < Height - BarHeight || at.Y >= Height || at.X < 0 || at.X >= Width)
                    {
                        _on.Remove(p.Finger);
                        ClickBar_TouchLeave(ClickBar, touch);
                    }
                }
                else if (on == On.Window) OnTouchUp(touch);
                else if (on == On.Bar) ClickBar_TouchUp(ClickBar, touch);
                else ResizeGrip_MouseLeftButtonUp(ResizeGrip, new MouseButtonEventArgs(MouseButton.Left, at, MouseButtonState.Released));
            }
            Lay();
        }
    }
}

namespace BoxModel
{
    /// <summary>The Touchpad Overlay as something that fingers land on.</summary>
    internal sealed class TouchSurface : ITouchTarget
    {
        public bool Takes(double x, double y)
            => PadForge.Views.TouchpadOverlay.Now is { } p && x >= p.Left && y >= p.Top && x < p.Left + p.Width && y < p.Top + p.Height;

        public void Down(TouchPoint p) => PadForge.Views.TouchpadOverlay.Finger(TouchStep.Down, p);
        public void Move(TouchPoint p) => PadForge.Views.TouchpadOverlay.Finger(TouchStep.Move, p);
        public void Up(TouchPoint p) => PadForge.Views.TouchpadOverlay.Finger(TouchStep.Up, p);
        public void Lose(uint finger) => PadForge.Views.TouchpadOverlay.Finger(TouchStep.Lost, new TouchPoint(finger, 0, 0, false, 0));
    }

    /// <summary>The Touchpad Overlay as it is seen, over a PC's picture that has
    /// the display to itself.</summary>
    internal sealed class SurfaceLayer : IScreenLayer
    {
        private PadForge.Views.TouchpadOverlay.Picture _drawn;

        internal SurfaceLayer(Action wake) => PadForge.Views.TouchpadOverlay.Wake = wake;

        public ScreenRect Place { get; private set; }
        public ScreenRect Changed { get; private set; }

        public bool Look(ScreenStage stage, long now)
        {
            var picture = stage.Page == null && !stage.Picture.Empty ? PadForge.Views.TouchpadOverlay.Now : null;
            if (picture == _drawn) return false;
            var before = _drawn;
            _drawn = picture;
            Place = picture == null ? default : Around(picture.Left, picture.Top, picture.Width, picture.Height);
            // The dots alone moved, as they do with every report of the panel.
            Changed = picture != null && before != null && picture == before with { First = picture.First, Second = picture.Second }
                ? Dot(before, before.First).With(Dot(before, before.Second)).With(Dot(picture, picture.First)).With(Dot(picture, picture.Second))
                : Place;
            return true;
        }

        private static ScreenRect Around(double x, double y, double width, double height)
        {
            int left = (int)Math.Floor(x), top = (int)Math.Floor(y);
            return new(left, top, (int)Math.Ceiling(x + width) - left, (int)Math.Ceiling(y + height) - top);
        }

        private static ScreenRect Dot(PadForge.Views.TouchpadOverlay.Picture p, Point? dot)
            => dot is { } at ? Around(p.Left + at.X - 1, p.Top + at.Y - 1, 22, 22) : default;

        public void Draw(SKCanvas canvas)
        {
            if (_drawn is not { } p) return;
            canvas.Save();
            canvas.Translate((float)p.Left, (float)p.Top);
            float width = (float)p.Width, bar = (float)(p.Height - PadForge.Views.TouchpadOverlay.BarHeight);
            Border(canvas, new SKRect(0, 0, width, bar), 8, p.Surface);
            canvas.Save();
            canvas.ClipRect(new SKRect(0, 0, width, bar));
            Round(p.First, PadForge.Views.TouchpadOverlay.s_first);
            Round(p.Second, PadForge.Views.TouchpadOverlay.s_second);
            canvas.Restore();
            Border(canvas, new SKRect(0, bar, width, (float)p.Height), 6, p.Bar);
            // The grip, 12 wide and 4 off the corner: M 0,12 L 12,0 L 12,12 Z.
            using var outline = new SKPathBuilder();
            outline.MoveTo(width - 16, (float)p.Height - 4);
            outline.LineTo(width - 4, (float)p.Height - 16);
            outline.LineTo(width - 4, (float)p.Height - 4);
            outline.Close();
            using var corner = outline.Detach();
            using var fill = new SKPaint { IsAntialias = true, Color = Of(PadForge.Views.TouchpadOverlay.s_edge) };
            canvas.DrawPath(corner, fill);
            canvas.Restore();

            void Round(Point? dot, Color color)
            {
                if (dot is not { } at) return;
                using var paint = new SKPaint { IsAntialias = true, Color = Of(color) };
                canvas.DrawOval(new SKRect((float)at.X, (float)at.Y, (float)at.X + 20, (float)at.Y + 20), paint);
            }
        }

        /// <summary>WPF's Border with an edge of 1: the edge along the middle of
        /// its width, and the ground inside of it (Border.cs, OnRender).</summary>
        private static void Border(SKCanvas canvas, SKRect r, float radius, Color ground)
        {
            var edge = r;
            edge.Inflate(-0.5f, -0.5f);
            using var line = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 1, Color = Of(PadForge.Views.TouchpadOverlay.s_edge) };
            canvas.DrawRoundRect(edge, radius, radius, line);
            r.Inflate(-1, -1);
            using var fill = new SKPaint { IsAntialias = true, Color = Of(ground) };
            canvas.DrawRoundRect(r, radius - 0.5f, radius - 0.5f, fill);
        }

        private static SKColor Of(Color c) => new(c.R, c.G, c.B, c.A);

        /// <summary>The window wakes the display when it looks
        /// different.</summary>
        public int Rests(long now) => int.MaxValue;

        public void Dispose() => PadForge.Views.TouchpadOverlay.Wake = null;
    }
}
