// One short line over a PC's picture that goes by itself, for what somebody has
// to know who touches, types or clicks here.
using SkiaSharp;

namespace BoxModel;

internal sealed class ScreenNote : IScreenLayer
{
    /// <summary>As long as the line on PadForge's page for a phone
    /// (play_client.js, NOTE_MS).</summary>
    internal const int StaysMs = 8000;

    private static readonly SKColor s_ground = new(0, 0, 0, 0xA6), s_ink = SKColors.White;

    private ScreenStage _stage;
    private string _text = "", _laid = "";
    private long _until;
    private BoxText.Layout _line;

    public ScreenRect Place { get; private set; }

    /// <summary>What it says now.</summary>
    internal string Text => Place.Empty ? "" : _laid;

    /// <summary>Says something, in place of what it said before.</summary>
    internal void Say(string text, long now) => (_text, _until) = (text, now + StaysMs);

    internal void Hide() => _text = "";

    public bool Look(ScreenStage stage, long now)
    {
        if (now >= _until) _text = "";
        // A page over the picture has words of its own.
        string text = stage.Picture.Empty || stage.Page != null ? "" : _text;
        if (text == _laid && (text.Length == 0 || (stage.Width, stage.Height, stage.Unit) == (_stage.Width, _stage.Height, _stage.Unit))) return false;
        (_stage, _laid, Place) = (stage, text, default);
        if (text.Length == 0) return true;
        // Below the numbers, which have the corner (ScreenGauge).
        double u = stage.Unit, room = stage.Width - 2 * 20 * u;
        _line = ScreenPainter.Lay(text, 19 * u, s_ink, room - 2 * 14 * u, lines: 3);
        int width = (int)Math.Ceiling(_line.Width + 2 * 14 * u), height = (int)Math.Ceiling(_line.Height + 2 * 7 * u);
        Place = new((stage.Width - width) / 2, (int)Math.Round(64 * u), width, height);
        return true;
    }

    public void Draw(SKCanvas canvas)
    {
        var r = Place;
        double u = _stage.Unit;
        using var ground = new SKPaint { Color = s_ground, IsAntialias = true };
        canvas.DrawRoundRect(new SKRect(r.X, r.Y, r.X + r.Width, r.Y + r.Height), (float)(10 * u), (float)(10 * u), ground);
        BoxText.Draw(canvas, _line, new System.Windows.Point(r.X + 14 * u, r.Y + 7 * u));
    }

    public int Rests(long now) => _text.Length == 0 ? int.MaxValue : (int)Math.Clamp(_until - now, 0, StaysMs);

    public void Dispose() { }
}
