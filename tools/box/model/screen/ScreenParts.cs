// What stands on the box's own display beside the pages for a PC's picture:
// groups of pages that the first page leads to, such as the settings, and
// drawings that come and go by themselves, over a page and over a picture.
// StreamHost.cs makes both, and StreamClient.cs calls them on its own thread.
using System.Collections.Generic;
using SkiaSharp;

namespace BoxModel;

/// <summary>A group of pages with rows of its own on the first page. The
/// display's thread alone calls it. What happens elsewhere wakes that thread
/// (IStreamHost.NewParts), which then asks for the page anew.</summary>
internal interface IScreenPart : IDisposable
{
    /// <summary>Its rows on the first page, below the PCs. No other part has a
    /// row with the same Id.</summary>
    IEnumerable<ScreenRow> Entries(ScreenFacts f);

    /// <summary>It comes up by itself in place of the first page, as a question
    /// does that somebody has to answer.</summary>
    bool Calls(ScreenFacts f, long now) => false;

    /// <summary>What it calls for ends after a while, so it comes up over the
    /// pages of another part too. Those come back afterward. While a PC is
    /// played it waits all the same.</summary>
    bool Urgent => false;

    /// <summary>What the first page says while the box is on no network, or null
    /// when it is on one or nobody knows. The address of the box's page leads
    /// nowhere until then.</summary>
    /// <returns>The line under the title and the note under the rows, and nothing
    /// for both where the usual ones stay.</returns>
    (string Line, string Note)? NoNetwork => null;

    /// <summary>One of its rows was picked, or it called, and then the entry is
    /// empty.</summary>
    void Open(string entry, ScreenFacts f, long now);

    /// <summary>The page to show, or null when it is done and the first page is
    /// next. Asked at each turn of the thread, at least every tenth of a second
    /// while the screen has the controllers.</summary>
    ScreenPage Page(ScreenFacts f, long now);

    /// <summary>A press on its page. Up and Down move the pick before it hears
    /// of them, so they come here only from a page without rows.</summary>
    /// <param name="picked">The row the pick stands on, or null.</param>
    void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now);

    /// <summary>A finger tapped a piece of its page that is neither a row nor a
    /// hint that a controller has a press for. On a page with a keyboard every
    /// hint comes here but the one that calls for the controllers.</summary>
    /// <param name="what">The hint, or the piece as the page's drawing names it
    /// (ScreenPainter.Parts).</param>
    void Tap(object what, ScreenFacts f, long now) { }

    /// <summary>Its page is gone by something else: a picture begins, or the
    /// display left.</summary>
    void Close();
}

/// <summary>What a layer stands on.</summary>
/// <param name="Width">The drawing's size in pixels.</param>
/// <param name="Unit">One unit of the pages in pixels (ScreenPainter).</param>
/// <param name="Picture">Where the PC's picture lies on the drawing, or nothing
/// while none shows.</param>
/// <param name="Page">The page that is up, or null.</param>
internal readonly record struct ScreenStage(int Width, int Height, double Unit, ScreenRect Picture, ScreenPage Page);

/// <summary>A drawing over the pages and over a PC's picture, as PadForge's
/// overlays are over a game. The display's thread alone calls it, while the
/// display is lit, and on a black display when it asks for that.</summary>
internal interface IScreenLayer : IDisposable
{
    /// <summary>It shows on a black display too. The display goes black while
    /// somebody plays on another screen, and what the layer says is for
    /// them.</summary>
    bool OnBlack => false;

    /// <summary>Works out what is to be seen now. True when it looks different
    /// from the last time.</summary>
    bool Look(ScreenStage stage, long now);

    /// <summary>Where all of it lies on the drawing. Nothing while there is
    /// nothing to see.</summary>
    ScreenRect Place { get; }

    /// <summary>What of its place looks different since the last time, for a
    /// layer of which a small part changes often.</summary>
    ScreenRect Changed => Place;

    /// <summary>Draws it. The canvas is the whole drawing, cut to the part of
    /// its place that has to be drawn anew, and holds what lies below.</summary>
    void Draw(SKCanvas canvas);

    /// <summary>What the display hardware shows larger of the picture, at the
    /// same refresh as the drawing.</summary>
    ScreenZoom Zoom => default;

    /// <summary>How long it stays as it is without being woken, in
    /// milliseconds.</summary>
    int Rests(long now);
}

/// <summary>Puts the layers over the page. Without a layer to see, the page's
/// own drawing goes to the display as it is.</summary>
internal sealed class ScreenStack : IDisposable
{
    private readonly int _width, _height;
    private readonly ScreenPainter _painter;
    private readonly IReadOnlyList<IScreenLayer> _layers;
    private readonly ScreenRect[] _places;
    // The page with the layers over it. All of it is right at any time, and
    // clear where nothing stands.
    private SKBitmap _both;
    private SKCanvas _canvas;
    private ScreenRect _page;
    private bool _black;

    internal ScreenStack(int width, int height, IReadOnlyList<IScreenLayer> layers)
    {
        (_width, _height, _layers) = (width, height, layers);
        _painter = new ScreenPainter(width, height);
        _places = new ScreenRect[layers.Count];
    }

    /// <summary>The page's pieces and its unit, for a finger on it.</summary>
    internal IEnumerable<(ScreenRect Place, object What)> Parts => _painter.Parts;
    internal double Unit => _painter.Unit;

    internal IntPtr Pixels => _both?.GetPixels() ?? _painter.Pixels;
    internal int Stride => _both?.RowBytes ?? _painter.Stride;

    /// <summary>What is shown larger, by the first layer that asks for
    /// it.</summary>
    internal ScreenZoom Zoom { get; private set; }

    public void Dispose()
    {
        _canvas?.Dispose();
        _both?.Dispose();
        _painter.Dispose();
    }

    /// <summary>Draws what is new.</summary>
    /// <param name="picture">Where the PC's picture lies on the drawing.</param>
    /// <param name="black">The display went black, so there is no page and no
    /// picture.</param>
    /// <returns>What changed, and what belongs on the display.</returns>
    internal (ScreenRect Changed, ScreenRect Shown) Paint(ScreenPage page, ScreenRect picture, long now, bool black = false)
    {
        _black = black;
        var (changed, shown) = _painter.Paint(page, now);
        var stage = new ScreenStage(_width, _height, _painter.Unit, picture, page);
        ScreenRect moved = default, all = shown;
        Zoom = default;
        for (int i = 0; i < _layers.Count; i++)
        {
            bool shows = !black || _layers[i].OnBlack;
            bool differs = shows && _layers[i].Look(stage, now);
            if (shows && Zoom == default) Zoom = _layers[i].Zoom;
            var place = shows ? _layers[i].Place.Within(_width, _height) : default;
            if (place != _places[i]) moved = moved.With(_places[i]).With(place);
            else if (differs) moved = moved.With(_layers[i].Changed.Within(_width, _height));
            _places[i] = place;
            all = all.With(place);
        }
        if (_both == null)
        {
            if (moved.Empty) return (changed, shown);
            _both = new SKBitmap(new SKImageInfo(_width, _height, SKColorType.Bgra8888, SKAlphaType.Premul));
            _canvas = new SKCanvas(_both);
            _canvas.Clear(SKColors.Transparent);
            // The display's memory still holds the pages so far, and this
            // drawing is clear where nothing of them is left.
            changed = new(0, 0, _width, _height);
        }
        else if (shown != _page) changed = changed.With(_page).With(shown);
        _page = shown;
        var anew = changed.With(moved);
        if (!anew.Empty) Compose(anew, shown);
        return (anew, all);
    }

    /// <summary>How long nothing here changes by itself, in
    /// milliseconds.</summary>
    internal int Rests(long now)
    {
        int rests = int.MaxValue;
        foreach (var layer in _layers)
            if (!_black || layer.OnBlack) rests = Math.Min(rests, Math.Max(0, layer.Rests(now)));
        return rests;
    }

    private void Compose(ScreenRect part, ScreenRect shown)
    {
        _canvas.Save();
        _canvas.ClipRect(Rect(part));
        _canvas.Clear(SKColors.Transparent);
        // Outside of what it shows, the page's drawing may hold an older page.
        if (!shown.Empty) _painter.CopyTo(_canvas, Rect(shown));
        for (int i = 0; i < _layers.Count; i++)
        {
            if (_places[i].Empty || !Meet(_places[i], part)) continue;
            _canvas.Save();
            _canvas.ClipRect(Rect(_places[i]));
            _layers[i].Draw(_canvas);
            _canvas.Restore();
        }
        _canvas.Restore();
        _canvas.Flush();
    }

    private static bool Meet(ScreenRect a, ScreenRect b) => a.X < b.X + b.Width && b.X < a.X + a.Width && a.Y < b.Y + b.Height && b.Y < a.Y + a.Height;

    private static SKRect Rect(ScreenRect r) => new(r.X, r.Y, r.X + r.Width, r.Y + r.Height);
}
