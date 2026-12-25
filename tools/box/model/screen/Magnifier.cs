// PadForge's Magnifier over a PC's picture on the box's own display. On a PC it
// is Windows' magnifier behind windows of PadForge's (MagnifierService.cs). Here
// the service keeps what is to be seen, and the layer works out where it goes:
// the display hardware enlarges the picture (ScreenZoom.cs), and what the layer
// draws is the ring around the lens and the shade around the spotlight.
//
// The box is not told where the PC's pointer stands, since the pointer is part of
// the picture. A magnifier that is to follow it stays in the middle.
using System;
using System.Threading;
using System.Windows;
using BoxModel;
using PadForge.Common.Crosshairs;
using SkiaSharp;

namespace PadForge.Services
{
    /// <summary>The service InputService shows and hides the magnifier through,
    /// with the members of PadForge's own. One thread, the dispatcher's, calls
    /// it.</summary>
    internal sealed class MagnifierService
    {
        private static MagnifierLook s_shown;

        /// <summary>What is to be seen, or null. Any thread may read
        /// it.</summary>
        internal static MagnifierLook Shown => Volatile.Read(ref s_shown);

        /// <summary><see cref="Shown"/> is another one. On the dispatcher's
        /// thread.</summary>
        internal static event Action Changed;

        private MagnifierData _look;

        /// <param name="log">PadForge's writes here what Windows refused. Nothing
        /// is refused on the box: the magnifier waits until there is a
        /// picture.</param>
        public MagnifierService(Action<string> log) { }

        public string Failure => null;

        /// <summary>It is asked for. It is to be seen while a PC's picture has
        /// the display.</summary>
        public bool IsShowing => _look != null;

        /// <summary>PadForge leaves its crosshairs' windows out of the lens. On
        /// the box a crosshair is drawn above the picture and is never part of
        /// it.</summary>
        public Func<IntPtr[]> CrosshairWindows { get; set; }

        public Func<(string Display, double OffsetX, double OffsetY)?> FirstCrosshair { get; set; }

        public void Show(MagnifierData look)
        {
            _look = look;
            Tell();
        }

        public void Hide()
        {
            _look = null;
            Tell();
        }

        public void Close() => Hide();

        /// <summary>Once a second: the crosshair it follows may be
        /// another.</summary>
        public void Tend() => Tell();

        public void RefreshLeftOut() { }

        private void Tell()
        {
            var now = _look == null ? null : new MagnifierLook(_look,
                _look.Follow == MagnifierFollow.Crosshair && FirstCrosshair?.Invoke() is { } crosshair ? (crosshair.OffsetX, crosshair.OffsetY) : (0, 0));
            if (now == s_shown) return;
            Volatile.Write(ref s_shown, now);
            Changed?.Invoke();
        }
    }

    /// <summary>What the user set for the magnifier, in whole pixels as
    /// PadForge's service rounds them.</summary>
    /// <param name="Border">The width of the lens's border, 0 without
    /// one.</param>
    /// <param name="Circle">The width of the spotlight's circle.</param>
    /// <param name="OffsetX">How far the point it centers on lies from the
    /// display's center.</param>
    internal sealed record MagnifierLook(MagnifierMode Mode, double Zoom, int Width, int Height, bool Round, int Border, SKColor Color, int Circle, byte Shade,
        double OffsetX, double OffsetY)
    {
        internal MagnifierLook(MagnifierData d, (double X, double Y) offset) : this(d.Mode, d.Zoom, (int)Math.Round(d.LensWidth), (int)Math.Round(d.LensHeight),
            d.LensShape == LensShape.Circle, d.Border ? (int)Math.Round(d.BorderThickness) : 0, new SKColor(d.BorderR, d.BorderG, d.BorderB),
            Math.Max(2, (int)Math.Round(d.SpotlightSize) / 2 * 2), (byte)Math.Round(d.SpotlightDim * 255), offset.X, offset.Y)
        { }
    }
}

namespace BoxModel
{
    using PadForge.Services;

    /// <summary>The magnifier as the display's thread sees it. It is there while
    /// a PC's picture has the display to itself, since a page over the picture
    /// has to be readable.</summary>
    internal sealed class MagnifierLayer : IScreenLayer
    {
        private readonly Action _wake;
        private MagnifierLook _look;
        private (int Width, int Height, ScreenRect Picture) _on;
        private ScreenRect _lens;
        private int _x, _y, _rim;

        internal MagnifierLayer(Action wake) => MagnifierService.Changed += _wake = wake;

        public void Dispose() => MagnifierService.Changed -= _wake;

        public ScreenRect Place { get; private set; }

        public ScreenZoom Zoom { get; private set; }

        public int Rests(long now) => int.MaxValue;

        public bool Look(ScreenStage stage, long now)
        {
            var look = stage.Picture.Empty || stage.Page != null ? null : MagnifierService.Shown;
            var on = (stage.Width, stage.Height, stage.Picture);
            if (look == _look && (look == null || on == _on)) return false;
            (_look, _on, Place, Zoom) = (look, on, default, default);
            if (look == null) return true;

            var picture = stage.Picture;
            var display = new Int32Rect(picture.X, picture.Y, picture.Width, picture.Height);
            (_x, _y) = CrosshairPlace.Center(new Int32Rect(0, 0, stage.Width, stage.Height), look.OffsetX, look.OffsetY);
            switch (look.Mode)
            {
                case MagnifierMode.Lens:
                    var lens = MagnifierMath.Lens(display, _x, _y, look.Width, look.Height);
                    _lens = new(lens.X, lens.Y, lens.Width, lens.Height);
                    Zoom = new(default, ScreenLens.Source(picture, _x, _y, _lens, look.Zoom), _lens, look.Round, look.Border);
                    _rim = ScreenLens.Rim(Zoom, picture);
                    int around = look.Border + _rim;
                    if (look.Border > 0) Place = new(lens.X - around, lens.Y - around, lens.Width + around * 2, lens.Height + around * 2);
                    break;
                case MagnifierMode.FullScreen:
                    Zoom = new(ScreenLens.Whole(picture, stage.Width, stage.Height, _x, _y, look.Zoom), default, default, false, 0);
                    break;
                case MagnifierMode.Spotlight:
                    Place = picture;
                    break;
            }
            return true;
        }

        public void Draw(SKCanvas canvas)
        {
            using var paint = new SKPaint { IsAntialias = true };
            if (_look.Mode == MagnifierMode.Spotlight)
            {
                using var shade = new SKPath { FillType = SKPathFillType.EvenOdd };
                shade.AddRect(new SKRect(Place.X, Place.Y, Place.X + Place.Width, Place.Y + Place.Height));
                shade.AddCircle(_x, _y, _look.Circle / 2f);
                paint.Color = SKColors.Black.WithAlpha(_look.Shade);
                canvas.DrawPath(shade, paint);
                return;
            }
            // From the border's outer edge to a pixel inside the lens
            // (LensFrameView.Show).
            float pen = _look.Border + 1, inset = pen / 2 - _look.Border;
            var line = new SKRect(_lens.X + inset, _lens.Y + inset, _lens.X + _lens.Width - inset, _lens.Y + _lens.Height - inset);
            paint.Style = SKPaintStyle.Stroke;
            if (_rim > 0)
            {
                // Under the border, and as far out of it on both sides as the
                // steps of the lens (ScreenLens.Rim).
                (paint.StrokeWidth, paint.Color) = (pen + _rim * 2, SKColors.Black);
                canvas.DrawOval(line, paint);
            }
            (paint.StrokeWidth, paint.Color) = (pen, _look.Color);
            if (_look.Round) canvas.DrawOval(line, paint);
            else canvas.DrawRect(line, paint);
        }
    }
}
