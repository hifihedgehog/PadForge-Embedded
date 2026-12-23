// PadForge's overlays on the box's own display, over its pages and over a PC's
// picture. What they show comes from PadForge's windows (OverlayWindows.cs), and
// this file draws it as the windows' XAML lays it out.
//
// Their sizes are WPF's, 96 to the inch on a desk. The display is a TV across the
// room, so one of them is more than one pixel here (Scale), as on a PC whose
// display is set to a larger scale. Each overlay is drawn once and kept. A slide,
// a flash or another pick in a menu changes a small part of the display.
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Media;
using PadForge.Common;
using PadForge.Views;
using SkiaSharp;

namespace BoxModel;

internal static class OverlayLayers
{
    /// <summary>The menu lowest. A flyout stands at the bottom center, where a
    /// menu may stand too, and goes again by itself.</summary>
    internal static IScreenLayer[] All(Action wake) => [new MenuLayer(wake), new FlyoutLayer(Overlays.Layer, wake), new FlyoutLayer(Overlays.Switch, wake)];

    /// <summary>One of WPF's units in pixels: 1.8 on 1920 by 1080.</summary>
    internal static double Scale(ScreenStage stage) => 1.35 * stage.Unit;

    /// <summary>The whole pixels a place reaches into.</summary>
    internal static SKRectI Around(SKRect r, double scale)
        => new((int)Math.Floor(r.Left * scale), (int)Math.Floor(r.Top * scale), (int)Math.Ceiling(r.Right * scale), (int)Math.Ceiling(r.Bottom * scale));

    internal static readonly SKSamplingOptions Smooth = new(SKFilterMode.Linear, SKMipmapMode.Linear);

    /// <summary>A picture in a square, in its own proportions.</summary>
    internal static void Picture(SKCanvas canvas, SKImage picture, SKRect room)
    {
        float by = Math.Min(room.Width / picture.Width, room.Height / picture.Height), w = picture.Width * by, h = picture.Height * by;
        canvas.DrawImage(picture, SKRect.Create(room.MidX - w / 2, room.MidY - h / 2, w, h), Smooth);
    }
}

/// <summary>A flyout at the bottom center, as ProfileSwitchOverlay.xaml and
/// ShiftLayerFlyout.xaml lay it out: an icon, one line and for a layer its color,
/// on a panel that slides up from the edge.</summary>
internal sealed class FlyoutLayer(OverlaySlot<FlyoutPicture> slot, Action wake) : IScreenLayer
{
    // The panel's margins, its border with the room inside of it, and the room
    // beside a line's icon and a layer's dot.
    private const double Side = 10, Top = 10, Bottom = 14, PadX = 1 + 16, PadY = 1 + 13, Gap = 10, Dot = 10;
    private const double LineSize = 14, GlyphSize = 16, EmojiSize = 18, PictureSize = 20;
    // The flash goes through its shades in steps of this many milliseconds.
    private const int FlashMs = 50;

    private FlyoutPicture _picture;
    private (int Width, int Bottom, double Scale) _room;
    private SKImage _panel, _icon;
    private SKPointI _iconAt;
    private ScreenRect _window;
    private int _down;
    private byte _shade;

    public ScreenRect Place { get; private set; }

    /// <summary>While it stands still, the icon that flashes.</summary>
    public ScreenRect Changed { get; private set; }

    /// <summary>PadForge's overlays are for whoever plays, and somebody may play
    /// on another screen.</summary>
    public bool OnBlack => true;

    public void Dispose()
    {
        _panel?.Dispose();
        _icon?.Dispose();
        (_panel, _icon, _picture, Place) = (null, null, null, default);
    }

    public bool Look(ScreenStage stage, long now)
    {
        var picture = slot.Look(wake, now);
        if (picture == null)
        {
            bool stood = !Place.Empty;
            Dispose();
            return stood;
        }
        // Not over the page's buttons, which stand in its lowest line.
        double scale = OverlayLayers.Scale(stage);
        var room = (stage.Width, stage.Height - (stage.Page?.Hints.Count > 0 ? (int)Math.Round(HintsRoom * stage.Unit) : 0), scale);
        bool anew = _panel == null || room != _room || picture.Face != _picture?.Face;
        (_picture, _room) = (picture, room);
        if (anew) Render(picture.Face);
        int down = (int)Math.Round((picture.Slide?.At(now) ?? picture.Y) * scale);
        byte shade = (byte)Math.Round(255 * (picture.Flash?.At(now - (now - picture.Flash.Began) % FlashMs) ?? 1));
        // Slid down by its own height, nothing of it is left to see.
        var place = down < _window.Height ? _window : default;
        bool whole = anew || down != _down || place != Place, differs = !place.Empty && (whole || shade != _shade) || place != Place;
        Changed = whole ? place : new ScreenRect(_window.X + _iconAt.X, _window.Y + down + _iconAt.Y, _icon.Width, _icon.Height);
        (_down, _shade, Place) = (down, shade, place);
        return differs;
    }

    /// <summary>The page's edge and one line of its buttons (ScreenPainter).</summary>
    private const double HintsRoom = 76;

    public int Rests(long now)
    {
        if (_picture == null) return int.MaxValue;
        if (_picture.Slide?.Runs(now) == true) return 15;
        return _picture.Flash is { } flash && !Place.Empty ? FlashMs - (int)((now - flash.Began) % FlashMs) : int.MaxValue;
    }

    /// <summary>The window ends where its place does, so the panel comes up out of
    /// that edge.</summary>
    public void Draw(SKCanvas canvas)
    {
        canvas.DrawImage(_panel, _window.X, _window.Y + _down);
        if (_icon == null) return;
        using var paint = new SKPaint { Color = SKColors.Black.WithAlpha(_shade) };
        canvas.DrawImage(_icon, _window.X + _iconAt.X, _window.Y + _down + _iconAt.Y, paint);
    }

    private void Render(FlyoutFace face)
    {
        var (width, bottom, scale) = _room;
        var area = new FlyoutPlacement.WorkArea(0, 0, width, bottom, scale);
        double most = FlyoutPlacement.LineWidth(area);
        // As ShiftLayerFlyout.ShowFlyout leaves room for the dot.
        if (face.Dot != null) most = Math.Max(FlyoutPlacement.LeastLine, most - Gap - Dot);
        var line = Lay(face.Text, LineSize, Overlays.FaceOf(face.Language), face.Language, face.Ink, most);
        var emoji = face.Icon.Emoji is { Length: > 0 } sign ? Lay(sign, EmojiSize, TextFaces.Emoji, face.Language, face.Icon.Ink, double.PositiveInfinity) : null;
        double icon = face.Icon switch
        {
            { Picture: not null } => PictureSize,
            { Emoji: not null } => emoji?.Width ?? 0,
            { Drawing: not null } => GlyphSize * 17 / 18,
            _ => GlyphSize,
        };
        double iconHeight = emoji?.Height ?? icon;
        double inner = icon + Gap + line.Width + (face.Dot != null ? Gap + Dot : 0), high = Math.Max(iconHeight, Math.Max(line.Height, face.Dot != null ? Dot : 0));
        double w = 2 * (Side + PadX) + inner, h = Top + Bottom + 2 * PadY + high, middle = Top + PadY + high / 2;
        var (x, y) = FlyoutPlacement.BottomCenter(area, w, h);
        _window = new ScreenRect(x, y, (int)Math.Ceiling(w * scale), (int)Math.Ceiling(h * scale));

        // From the left, or from the right in a language that is read that way.
        bool mirrored = LanguageCatalog.IsRightToLeft(face.Language);
        double At(double from, double size) => mirrored ? w - Side - PadX - from - size : Side + PadX + from;

        _panel?.Dispose();
        using (var surface = Surface(_window.Width, _window.Height, scale))
        {
            var canvas = surface.Canvas;
            var panel = new SKRect((float)Side, (float)Top, (float)(w - Side), (float)(h - Bottom));
            // The shadow lies under the panel alone, so it shows around it.
            using (var shadow = new SKPaint { Color = SKColors.Black.WithAlpha(77), IsAntialias = true, MaskFilter = SKMaskFilter.CreateBlur(SKBlurStyle.Normal, 5) })
                canvas.DrawRoundRect(SKRect.Create(panel.Left, panel.Top + 3, panel.Width, panel.Height), 8, 8, shadow);
            panel.Inflate(-0.5f, -0.5f);
            using (var ground = new SKPaint { Color = face.Ground, IsAntialias = true }) canvas.DrawRoundRect(panel, 8, 8, ground);
            using (var edge = new SKPaint { Color = face.Edge, IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 1 }) canvas.DrawRoundRect(panel, 8, 8, edge);
            BoxText.Draw(canvas, line, new Point(At(icon + Gap, line.Width), middle - line.Height / 2));
            if (face.Dot is { } color)
            {
                using var dot = new SKPaint { Color = color, IsAntialias = true };
                canvas.DrawCircle((float)(At(icon + Gap + line.Width + Gap, Dot) + Dot / 2), (float)middle, (float)(Dot / 2), dot);
            }
            _panel = surface.Snapshot();
        }

        // The icon by itself, since it may flash over a panel that stands still.
        _icon?.Dispose();
        double iconLeft = At(0, icon), iconTop = middle - iconHeight / 2;
        // A letter's ink may stand out of its room.
        var room = OverlayLayers.Around(new SKRect((float)iconLeft - 2, (float)iconTop - 2, (float)(iconLeft + icon) + 2, (float)(iconTop + iconHeight) + 2), scale);
        _iconAt = room.Location;
        using (var surface = Surface(room.Width, room.Height, scale))
        {
            var canvas = surface.Canvas;
            canvas.Translate((float)(-room.Left / scale), (float)(-room.Top / scale));
            var square = SKRect.Create((float)iconLeft, (float)iconTop, (float)icon, (float)iconHeight);
            if (face.Icon.Picture != null) OverlayLayers.Picture(canvas, face.Icon.Picture, square);
            else if (emoji != null) BoxText.Draw(canvas, emoji, new Point(iconLeft, iconTop));
            else OverlayGlyphs.Draw(canvas, face.Icon, square);
            _icon = surface.Snapshot();
        }
    }

    private static SKSurface Surface(int width, int height, double scale)
    {
        var surface = SKSurface.Create(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
        surface.Canvas.Clear(SKColors.Transparent);
        surface.Canvas.Scale((float)scale);
        return surface;
    }

    /// <summary>One line, with an ellipsis where it would be wider than there is
    /// room.</summary>
    private static BoxText.Layout Lay(string text, double size, FontFamily family, CultureInfo culture, SKColor ink, double most)
    {
        var request = new BoxText.Request
        {
            Text = text, Culture = culture, Family = family, Weight = FontWeights.Normal, EmSize = size, MaxWidth = double.IsInfinity(most) ? 0 : most,
            MaxHeight = double.MaxValue, Trimming = TextTrimming.CharacterEllipsis,
            Foreground = new SolidColorBrush(Color.FromArgb(ink.Alpha, ink.Red, ink.Green, ink.Blue)),
        };
        var layout = BoxText.Lay(request);
        if (layout.Lines.Count <= 1) return layout;
        // Room for a line and a half holds one.
        request.MaxHeight = layout.Lines[0].Height * 1.5;
        return BoxText.Lay(request);
    }
}

/// <summary>The menu overlay: a ring, a grid or a bar of cells at the menu's Screen
/// Position. MenuOverlayWindow places the cells and picks one.</summary>
internal sealed class MenuLayer(Action wake) : IScreenLayer
{
    private MenuPicture _picture;
    private ScreenStage _stage;
    private SKSurface _surface;
    private double _scale;

    public ScreenRect Place { get; private set; }

    /// <summary>After another pick, the cells that look different.</summary>
    public ScreenRect Changed { get; private set; }

    /// <summary>PadForge's overlays are for whoever plays, and somebody may play
    /// on another screen.</summary>
    public bool OnBlack => true;

    public void Dispose()
    {
        _surface?.Dispose();
        (_surface, _picture, Place) = (null, null, default);
    }

    public bool Look(ScreenStage stage, long now)
    {
        var picture = Overlays.Menu.Look(wake, now);
        if (picture == null)
        {
            bool stood = !Place.Empty;
            Dispose();
            return stood;
        }
        if (ReferenceEquals(picture, _picture) && stage.Width == _stage.Width && stage.Height == _stage.Height) return false;
        // A menu may be drawn four times its size, more than a display holds.
        double scale = Math.Min(OverlayLayers.Scale(stage), Math.Min(stage.Width / picture.Width, stage.Height / picture.Height));
        int width = (int)Math.Ceiling(picture.Width * scale - 1e-6), height = (int)Math.Ceiling(picture.Height * scale - 1e-6);
        var (before, opacity) = (_picture?.Parts, _picture?.Opacity);
        if (_surface == null || scale != _scale || Place.Width != width || Place.Height != height)
        {
            _surface?.Dispose();
            _surface = SKSurface.Create(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
            before = null;
        }
        (_picture, _stage, _scale) = (picture, stage, scale);
        var (x, y) = FlyoutPlacement.AtInPixels(new(0, 0, stage.Width, stage.Height, scale), width, height, picture.X, picture.Y);
        Place = new ScreenRect(x, y, width, height);
        if (before?.Count != picture.Parts.Count)
        {
            Paint(new SKRectI(0, 0, width, height));
            Changed = Place;
            return true;
        }
        Changed = opacity == picture.Opacity ? default : Place;
        for (int i = 0; i < before.Count; i++)
            if (before[i] != picture.Parts[i])
                foreach (var place in new[] { before[i].Place, picture.Parts[i].Place }.Distinct())
                {
                    var cell = OverlayLayers.Around(place, scale);
                    Paint(cell);
                    Changed = Changed.With(new ScreenRect(x + cell.Left, y + cell.Top, cell.Width, cell.Height));
                }
        return true;
    }

    public int Rests(long now) => int.MaxValue;

    public void Draw(SKCanvas canvas)
    {
        using var paint = new SKPaint { Color = SKColors.Black.WithAlpha((byte)Math.Round(255 * _picture.Opacity)) };
        canvas.DrawSurface(_surface, Place.X, Place.Y, paint);
    }

    /// <summary>Draws a part of the menu anew.</summary>
    private void Paint(SKRectI pixels)
    {
        var canvas = _surface.Canvas;
        canvas.Save();
        canvas.ClipRect(pixels);
        canvas.Clear(SKColors.Transparent);
        canvas.Scale((float)_scale);
        var room = new SKRect((float)(pixels.Left / _scale), (float)(pixels.Top / _scale), (float)(pixels.Right / _scale), (float)(pixels.Bottom / _scale));
        foreach (var part in _picture.Parts)
            if (part.Place.IntersectsWith(room)) Paint(canvas, part);
        canvas.Restore();
    }

    private static void Paint(SKCanvas canvas, MenuPart part)
    {
        switch (part)
        {
            case MenuCell cell:
                using (var fill = new SKPaint { Color = cell.Fill, IsAntialias = true }) canvas.DrawPath(cell.Outline, fill);
                using (var edge = new SKPaint { Color = cell.Edge, IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = cell.Thickness, StrokeMiter = 10 }) canvas.DrawPath(cell.Outline, edge);
                break;
            case MenuIcon icon:
                OverlayLayers.Picture(canvas, icon.Picture, icon.Place);
                break;
            case MenuWords words:
                // Only this thread draws the layout, and nobody reads its color.
                words.Text.Foreground = new SolidColorBrush(Color.FromArgb(words.Ink.Alpha, words.Ink.Red, words.Ink.Green, words.Ink.Blue));
                BoxText.Draw(canvas, words.Text, words.At);
                break;
        }
    }
}

/// <summary>The glyphs of Segoe Fluent Icons the flyout shows, a font of Windows
/// that cannot ship. The page's stand-ins take their place, as on the page
/// (controls.js, KIND_GLYPHS and standInView).</summary>
internal static class OverlayGlyphs
{
    /// <summary>The stand-in for each glyph, and the box the glyph inks, in 32nds of
    /// its size from the top left.</summary>
    internal static readonly Dictionary<int, (string Symbol, SKRect Ink)> StandIns = new()
    {
        // The flyout's own (ProfileSwitchOverlay.xaml.cs).
        [0xE8F1] = ("Library24", new(2, 3.64f, 30.86f, 28.11f)),
        [0xE895] = ("ArrowSync24", new(0, 0, 32, 32)),
        [0xE73E] = ("Checkmark24", new(3.3f, 7.3f, 28.7f, 25.42f)),
        [0xE7BA] = ("Warning24", new(0, 0, 30, 30)),
        [0xE7E8] = ("Power24", new(2, 0, 30, 32)),
        // The kinds of devices (DeviceTypeGlyph.For).
        [0xE7FC] = ("Games24", new(0, 6, 32, 26)),
        [0xE765] = ("Keyboard24", new(0, 6, 30, 24)),
        [0xE962] = ("CursorClick24", new(4, 0, 26, 32)),
        [0xEFA5] = ("Tablet24", new(0, 4, 30, 28)),
        [0xE8D6] = ("MusicNote224", new(2, 2, 30, 30)),
        [0xE9A1] = ("ArrowSwap24", new(0, 0, 32, 32)),
        [0xEA69] = ("MoviesAndTv24", new(0, 2, 32, 30)),
        [0xE7F6] = ("Headphones24", new(4, 2, 28, 28)),
        [0xE720] = ("Mic24", new(4, 0, 26, 32)),
        [0xE7F8] = ("Laptop24", new(2, 6, 32, 26)),
        [0xE77B] = ("Person24", new(2, 0, 30, 32)),
        [0xF119] = ("HeadsetVr24", new(0, 6, 32, 24)),
        [0xF0E2] = ("Grid24", new(0, 0, 30, 30)),
        [0xE781] = ("LightbulbFilament24", new(0, 0, 30, 32)),
        [0xE877] = ("PhoneVibrate24", new(0, 0, 32, 32)),
        [0xEC4A] = ("Gauge24", new(0, 0, 30, 30)),
        [0xE8F2] = ("ChatMultiple24", new(0, 0, 32, 30)),
        [0xE943] = ("Braces24", new(2, 0, 30, 30)),
    };

    private static Dictionary<string, string> s_outlines;

    /// <summary>The outlines the page draws its icons with, each in a square of 500
    /// (web/controls/symbols.js).</summary>
    internal static string OutlineOf(string symbol)
    {
        if (s_outlines == null)
        {
            using var stream = typeof(OverlayGlyphs).Assembly.GetManifestResourceStream("BoxModel.symbols.js");
            string text = stream == null ? "" : new StreamReader(stream).ReadToEnd();
            // The filled ones come after the regular ones, by the same names.
            int filled = text.IndexOf("filled:", StringComparison.Ordinal);
            s_outlines = Regex.Matches(filled < 0 ? text : text[..filled], "(\\w+): \"(M[^\"]*)\"").ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value);
        }
        return s_outlines.GetValueOrDefault(symbol);
    }

    /// <summary>Draws a glyph or a device's drawing in a square of its size. One
    /// that has no stand-in leaves its room empty.</summary>
    internal static void Draw(SKCanvas canvas, FlyoutIcon icon, SKRect square)
    {
        bool lines = icon.Drawing != null;
        string outline = lines ? icon.Drawing : icon.Glyph is { Length: 1 } && StandIns.TryGetValue(icon.Glyph[0], out var stand) ? OutlineOf(stand.Symbol) : null;
        if (outline == null) return;
        using var path = SKPath.ParseSvgPathData(outline);
        if (path == null) return;
        var ink = path.TightBounds;
        using var paint = new SKPaint { Color = icon.Ink, IsAntialias = true };
        canvas.Save();
        canvas.Translate(square.MidX, square.MidY);
        if (lines)
        {
            // KindIcon.OnRender: a line of 1.5 in 17, and the drawing fills what
            // it leaves.
            float line = square.Width * 1.5f / 17, by = (square.Width - line) / Math.Max(ink.Width, ink.Height);
            canvas.Scale(by);
            (paint.Style, paint.StrokeWidth, paint.StrokeCap, paint.StrokeJoin) = (SKPaintStyle.Stroke, line / by, SKStrokeCap.Round, SKStrokeJoin.Round);
        }
        else
        {
            // As large as fits in the box the glyph inks, and in its middle.
            var room = StandIns[icon.Glyph[0]].Ink;
            float unit = square.Width / 32;
            canvas.Translate((room.MidX - 16) * unit, (room.MidY - 16) * unit);
            canvas.Scale(Math.Min(room.Width * unit / ink.Width, room.Height * unit / ink.Height));
        }
        canvas.Translate(-ink.MidX, -ink.MidY);
        canvas.DrawPath(path, paint);
        canvas.Restore();
    }
}
