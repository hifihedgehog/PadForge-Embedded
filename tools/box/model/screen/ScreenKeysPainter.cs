// Draws the on-screen keyboard of the box's own display (ScreenKeys.cs) and the
// line it types into, as PadForge's window draws its keys
// (OnScreenKeyboardWindow.Restyle). The colors are those of the pages.
using PadForge.Common.Input.OnScreenKeyboard;
using SkiaSharp;

namespace BoxModel;

internal sealed partial class ScreenPainter
{
    /// <summary>A latched Shift, as PadForge colors it, and what is written on
    /// it while it is locked.</summary>
    private static readonly SKColor s_latch = new(0xE8, 0xB8, 0x4D), s_onLatch = new(0x1A, 0x1A, 0x1A);

    /// <summary>What is asked for, the line, the keys and what the buttons
    /// do.</summary>
    private void Keyboard(ScreenPage page)
    {
        var board = page.Keys.Board;
        double edge = U(28), width = Math.Min(_width - 2 * edge, U(1200)), x = (_width - width) / 2, gap = U(6);
        double bottom = Hints(page, x, _height - edge, width, centered: true) - U(18);
        double head = U(40), field = U(54), line = page.Line.Length == 0 ? 0 : U(6) + Lay(page.Line, U(20), _look.Quiet, width, 2).Height;
        double others = head + line + U(12) + field + U(14), wide = (width + gap) / board.MaxW;
        double high = Math.Min(wide * 0.95, (bottom - edge - others + gap) / board.Rows.Length);
        double y = Math.Max(edge, (edge + bottom - others - high * board.Rows.Length + gap) / 2);

        Icon(x, y, head);
        Text(page.Title, U(28), _look.Text, x + head + U(14), y + head / 2 - U(28) * 0.73, width - head - U(14), bold: true);
        y += head;
        if (line > 0) Text(page.Line, U(20), _look.Quiet, x, y + U(6), width, 2);
        y += line + U(12);
        Field(page.Keys, Cell(x, y, width, field), page.Live);
        y += field + U(14);
        for (int row = 0; row < board.Rows.Length; row++)
            for (int i = 0; i < board.Rows[row].Length; i++)
            {
                var key = board.Rows[row][i];
                var place = Cell(x + key.Start * wide, y + row * high, key.W * wide - gap, high - gap);
                Key(new(row, i), key, page.Keys.Page, place, Math.Min(wide, high) - gap, row == board.FocusRow && i == board.FocusIndex, page.Live);
            }
    }

    private static ScreenRect Cell(double x, double y, double width, double height)
    {
        int left = (int)Math.Round(x), top = (int)Math.Round(y);
        return new(left, top, (int)Math.Round(x + width) - left, (int)Math.Round(y + height) - top);
    }

    /// <summary>The line, with the place the next character goes to. A text that
    /// is longer than its room moves along with that place.</summary>
    private void Field(ScreenKeysView keys, ScreenRect r, bool live)
    {
        var look = _look;
        double size = U(25), pad = U(18), room = r.Width - 2 * pad, middle = r.Y + r.Height / 2.0;
        // A space at the end counts too.
        double Width(string text) => Lay(text + "|", size, look.Text, int.MaxValue, plain: true).Width - Lay("|", size, look.Text, int.MaxValue, plain: true).Width;
        var all = Lay(keys.Text, size, look.Text, int.MaxValue, plain: true);
        double at = Width(keys.Text[..keys.Caret]), from = Math.Max(0, at + U(3) - room);
        AddAsIs(Grown(r), (keys.Text, keys.Caret, look, live), c =>
        {
            Box(c, r, U(14), look.Raised, live ? look.Ember : look.Edge, Math.Max(1, U(live ? 2.6 : 1.3)));
            c.Save();
            c.ClipRect(new SKRect((float)(r.X + pad - U(2)), r.Y, (float)(r.X + r.Width - pad + U(2)), r.Y + r.Height));
            Line(c, all, r.X + pad - from, middle);
            using var caret = Stroke(look.Text, U(2.4));
            float cx = (float)(r.X + pad - from + at + U(1.5));
            c.DrawLine(cx, (float)(middle - U(15)), cx, (float)(middle + U(15)), caret);
            c.Restore();
        });
    }

    private void Key(ScreenKeySpot at, OskViewKey key, int page, ScreenRect r, double size, bool focus, bool live)
    {
        var look = _look;
        bool special = key.Kind == OskKeyKind.Special, lit = focus && live;
        string text = special ? ScreenKeys.Label(key, page) : key.Label ?? "", second = key.Corner ?? "";
        var (fill, edge, ink) = key.State switch
        {
            1 => (look.Raised, s_latch, s_latch),
            2 => (s_latch, s_latch, s_onLatch),
            _ => (look.Raised, look.Edge, special ? look.Quiet : look.Text),
        };
        if (lit) (fill, edge, ink) = (look.Ember, look.Ember, look.EmberInk);
        else if (focus) edge = look.Ember;
        var corner = lit ? look.EmberInk : look.Quiet;
        if (!key.Enabled) (fill, edge, ink, corner) = (Faint(fill, 0.35), Faint(edge, 0.35), Faint(ink, 0.35), Faint(corner, 0.35));
        // PadForge's sizes, on a key of 42.
        double unit = size / 42, thick = Math.Max(1, unit * (focus ? 2 : 1.2)), letters = unit * (special && text is { Length: > 2 } ? 13 : 19);
        double cx = r.X + r.Width / 2.0, cy = r.Y + r.Height / 2.0;
        // A word in another language may need smaller letters.
        if (special && text is { Length: > 2 }) letters *= Math.Clamp((r.Width - unit * 4) / Math.Max(1, Wide(text, letters)), 0.6, 1);
        var label = text == null ? null : Lay(text, letters, ink, r.Width - unit * 4, plain: !special);
        var above = second.Length == 0 ? null : Lay(second, unit * 12, corner, r.Width, plain: true);
        AddAsIs(Grown(r), (at, key.Special, text, second, size, key.State, key.Enabled, focus, live, look), c =>
        {
            Box(c, r, unit * 7, fill, edge, thick);
            if (label != null) Line(c, label, cx - label.Width / 2, cy);
            else Mark(c, key.Special, cx, cy, unit, ink);
            if (above != null) Line(c, above, r.X + unit * 5, r.Y + unit * 9);
        });
    }

    /// <summary>An arrow, or the backspace key's mark. The box's font has
    /// neither.</summary>
    private static void Mark(SKCanvas canvas, OskSpecial special, double x, double y, double unit, SKColor color)
    {
        using var paint = Stroke(color, unit * 1.8);
        float cx = (float)x, cy = (float)y, a = (float)unit;
        if (special == OskSpecial.Backspace)
        {
            using var tag = new SKPath();
            tag.AddPoly([new(cx - 11 * a, cy), new(cx - 4 * a, cy - 7 * a), new(cx + 10 * a, cy - 7 * a), new(cx + 10 * a, cy + 7 * a), new(cx - 4 * a, cy + 7 * a)], close: true);
            canvas.DrawPath(tag, paint);
            canvas.DrawLine(cx, cy - 3 * a, cx + 6 * a, cy + 3 * a, paint);
            canvas.DrawLine(cx, cy + 3 * a, cx + 6 * a, cy - 3 * a, paint);
            return;
        }
        float to = special == OskSpecial.Left ? -a : a;
        canvas.DrawLine(cx - 8 * to, cy, cx + 8 * to, cy, paint);
        canvas.DrawLine(cx + 8 * to, cy, cx + 3 * to, cy - 5 * a, paint);
        canvas.DrawLine(cx + 8 * to, cy, cx + 3 * to, cy + 5 * a, paint);
    }
}
