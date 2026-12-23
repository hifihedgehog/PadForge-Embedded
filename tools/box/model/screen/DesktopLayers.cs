// PadForge's Screen Overlays and crosshairs on the box's own display. Their
// windows draw themselves on another thread (shims/BoxOverlays.cs). Here each
// finished picture goes on the display's drawing.
//
// Each window has a layer of its own, so that a clock in one corner is drawn
// anew without what stands in another.
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Media.Imaging;
using PadForge.Common.Input.KeyboardScreens;
using PadForge.Services;
using SkiaSharp;

namespace BoxModel;

/// <summary>One window of <see cref="OverlayDesktop"/>, by its place among
/// those that are up.</summary>
internal sealed class DesktopLayer : IScreenLayer
{
    private readonly bool _crosshair;
    private readonly int _at;
    private OverlayPicture _seen;

    private DesktopLayer(bool crosshair, int at) => (_crosshair, _at) = (crosshair, at);

    /// <summary>The page of the browser that sets it up.</summary>
    private OverlayDesktop.SetupPage Page => _crosshair ? OverlayDesktop.CrosshairsPage : OverlayDesktop.OverlaysPage;

    /// <summary>Whoever sets it up in the browser looks for it on the display,
    /// though that has gone black.</summary>
    public bool OnBlack => Page.Open;

    /// <summary>The layers for as many overlays as there can be.</summary>
    /// <param name="wake">Has the display's thread look again.</param>
    internal static IEnumerable<IScreenLayer> Overlays(Action wake) => Of(false, KeyboardScreenInfo.MaxOverlays, wake);

    /// <summary>The layers for as many crosshairs as there can be. They belong
    /// above all others, as PadForge keeps them over its magnifier.</summary>
    internal static IEnumerable<IScreenLayer> Crosshairs(Action wake) => Of(true, CrosshairData.MaxCrosshairs, wake);

    private static IEnumerable<IScreenLayer> Of(bool crosshair, int most, Action wake)
    {
        OverlayDesktop.Wake = wake;
        return Enumerable.Range(0, most).Select(at => new DesktopLayer(crosshair, at)).ToArray();
    }

    public bool Look(ScreenStage stage, long now)
    {
        // One of them tells where the PC's picture lies.
        if (_at == 0) OverlayDesktop.SeesPicture(stage.Picture);
        var up = _crosshair ? OverlayDesktop.Crosshairs : OverlayDesktop.Overlays;
        // A crosshair marks the middle of a game. The display's own pages have
        // none, so there it shows only while somebody sets it up. An overlay may
        // be a clock for a display that rests at the first page. It makes way for
        // every other one, whose rows and questions somebody has to read.
        bool shows = Page.Open || (_crosshair ? !stage.Picture.Empty && stage.Page == null : stage.Page is null or { Id: ScreenFlow.StartId });
        var picture = shows && _at < up.Length ? up[_at] : null;
        if (ReferenceEquals(picture, _seen)) return false;
        _seen = picture;
        return true;
    }

    public ScreenRect Place => _seen?.Place ?? default;

    public void Draw(SKCanvas canvas)
    {
        if (_seen is not { } picture) return;
        Lay(canvas, picture.Content, picture.Place, picture.Opacity);
        Lay(canvas, picture.Over, picture.Place, 1);
    }

    /// <summary>Lays a picture of the window's size on the drawing. The pixels
    /// stay where they are, since the canvas has read them when the call
    /// returns.</summary>
    private static void Lay(SKCanvas canvas, BitmapSource picture, ScreenRect place, double opacity)
    {
        if (picture?.PixelsNow is not { } pixels || opacity <= 0) return;
        var handle = GCHandle.Alloc(pixels, GCHandleType.Pinned);
        try
        {
            using var image = SKImage.FromPixels(new SKImageInfo(picture.PixelWidth, picture.PixelHeight, SKColorType.Bgra8888, SKAlphaType.Premul),
                handle.AddrOfPinnedObject(), picture.Stride);
            using var paint = new SKPaint { Color = SKColors.White.WithAlpha((byte)Math.Round(Math.Clamp(opacity, 0, 1) * 255)) };
            canvas.DrawImage(image, place.X, place.Y, paint);
        }
        finally { handle.Free(); }
    }

    /// <summary>A window wakes the display when it has something new. A page of
    /// the browser that goes away says nothing.</summary>
    public int Rests(long now) => Page.Rests is > 0 and var rests ? rests : int.MaxValue;

    public void Dispose() { }
}
