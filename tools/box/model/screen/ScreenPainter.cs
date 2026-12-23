// Draws the pages of the box's own display (ScreenPages.cs) into memory, with
// Skia and the box's text (shims/BoxText.cs), and says which part is new.
// BoxScreen.Draw takes that part to the display.
//
// A page is drawn as pieces that each know their place and what they show. Only
// the pieces that differ from the page before are drawn, since a whole display
// of 1920x1080 is 8 megabytes, and a Raspberry Pi 4 needs a processor core to
// itself to draw and copy those sixty times a second.
//
// The colors are those of PadForge's web pages (WebAssets/css/padforge.css), in
// the theme that is on. A controller's buttons look as on PadForge's on-screen
// keyboard (OnScreenKeyboardWindow.Glyph).
//
// All sizes are in one unit, which grows with the display: a page is about 1200
// units wide or 810 high, so that a TV across the room can be read. A small
// display gets a page of 800 by 600 in place of that.
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Media;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Common.Themes;
using PadForge.Services;
using PadForge.Views;
using SkiaSharp;

namespace BoxModel;

internal sealed partial class ScreenPainter : IDisposable
{
    /// <summary>One turn of the ring, as on PadForge's page, and the steps it is
    /// drawn in.</summary>
    internal const int TurnMs = 1100, Steps = 10;

    /// <summary>How many milliseconds until the ring moves on.</summary>
    internal static int UntilNextStep(long now) => TurnMs / Steps - (int)(now % (TurnMs / Steps));

    /// <summary>What stands where. Two pieces with the same place and the same
    /// What look the same.</summary>
    private readonly record struct Piece(ScreenRect Place, object What, Action<SKCanvas> Draw);

    private sealed record Look(SKColor Ground, SKColor Veil, SKColor Card, SKColor CardEdge, SKColor Raised, SKColor Edge,
        SKColor Line, SKColor Text, SKColor Quiet, SKColor Ember, SKColor EmberInk);

    private ScreenLanguage _language;

    private readonly int _width, _height;
    private readonly double _u;
    private readonly SKBitmap _bitmap;
    private readonly SKCanvas _canvas;
    private readonly SKImage _icon;
    private readonly Dictionary<int, SKImage> _icons = new(); // by their size here

    private List<Piece> _pieces = [];
    private ScreenPage _page;
    private WebThemeSheet.Dressing _dressing;
    private Look _look;
    private int _ring = -1, _step;
    private ScreenRect _shown;

    /// <param name="width">The drawing's size, as ScreenDisplay.CanvasWidth and
    /// CanvasHeight name it.</param>
    internal ScreenPainter(int width, int height)
    {
        (_width, _height) = (width, height);
        double w = width, h = height;
        _u = Math.Max(Math.Min(w / 1200, h / 810), Math.Min(0.75, Math.Min(w / 800, h / 600)));
        _bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
        _canvas = new SKCanvas(_bitmap);
        using var file = typeof(ScreenPainter).Assembly.GetManifestResourceStream("PadForge.Resource.Resources/PadForge-icon.png");
        if (file != null) _icon = SKImage.FromEncodedData(file);
    }

    /// <summary>The drawing: 32 bits a pixel, blue first, the color multiplied
    /// by the opacity.</summary>
    internal IntPtr Pixels => _bitmap.GetPixels();
    internal int Stride => _bitmap.RowBytes;

    /// <summary>One unit of the pages, in pixels.</summary>
    internal double Unit => _u;

    /// <summary>Puts a part of the drawing on another one of the same
    /// size.</summary>
    internal void CopyTo(SKCanvas canvas, SKRect part)
    {
        _canvas.Flush();
        canvas.DrawBitmap(_bitmap, part, part);
    }

    public void Dispose()
    {
        foreach (var icon in _icons.Values) icon.Dispose();
        _icon?.Dispose();
        _canvas.Dispose();
        _bitmap.Dispose();
    }

    /// <summary>Draws what differs from the page before.</summary>
    /// <param name="page">Null when nothing is to be seen.</param>
    /// <param name="now">Turns the ring, in milliseconds.</param>
    /// <returns>What is new, and what of the drawing belongs on the display.
    /// Outside of that, an older page may still stand in it.</returns>
    internal (ScreenRect Changed, ScreenRect Shown) Paint(ScreenPage page, long now)
    {
        if (page == null)
        {
            (_page, _pieces, _shown) = (null, [], default);
            return (default, default);
        }
        var before = _pieces;
        var dressing = WebThemeSheet.Current;
        // The words of a page are in the language already. Its font and what the
        // drawing adds are not among them.
        if (_look == null || dressing != _dressing || ScreenWords.Now != _language)
        {
            (_look, _dressing, _language) = (LookOf(dressing), dressing, ScreenWords.Now);
            (_page, before) = (null, []);
        }
        int step = (int)(now % TurnMs / (TurnMs / Steps));
        if (!page.Equals(_page))
        {
            (_pieces, _ring, _mirror) = ([], -1, _width);
            Arrange(page, step);
            (_page, _shown) = (page, _pieces[0].Place);
        }
        else if (_ring >= 0 && step != _step)
        {
            _pieces = [.. before];
            _pieces[_ring] = Ring(before[_ring].Place, step);
        }
        else return (default, _shown);
        _step = step;

        ScreenRect changed = default;
        foreach (var place in Differ(before, _pieces))
        {
            // What lies outside is not seen. A page that shows more draws it anew.
            var part = Both(place, _shown);
            if (part.Empty) continue;
            _canvas.Save();
            _canvas.ClipRect(new SKRect(part.X, part.Y, part.X + part.Width, part.Y + part.Height));
            _canvas.Clear(SKColors.Transparent);
            foreach (var piece in _pieces)
                if (!Both(piece.Place, part).Empty) piece.Draw(_canvas);
            _canvas.Restore();
            changed = changed.With(part);
        }
        return (changed, _shown);
    }

    /// <summary>The places to draw anew: where a piece is gone, and then every
    /// piece that is new or that stood partly in such a place. Each is drawn as a
    /// whole at the end, since Skia draws a curve that its clip cuts a little
    /// differently.</summary>
    private static List<ScreenRect> Differ(List<Piece> before, List<Piece> after)
    {
        var both = before.Select(p => (p.Place, p.What)).ToHashSet();
        both.IntersectWith(after.Select(p => (p.Place, p.What)));
        bool Stays(Piece p) => both.Contains((p.Place, p.What));
        // The ground, or the menu's card.
        if (!Stays(after[0])) return [after[0].Place];
        var gone = before.Where(p => !Stays(p)).Select(p => p.Place).ToList();
        return gone.Concat(after.Skip(1).Where(p => !Stays(p) || gone.Any(g => !Both(g, p.Place).Empty)).Select(p => p.Place)).Distinct().ToList();
    }

    private static ScreenRect Both(ScreenRect a, ScreenRect b)
    {
        int x = Math.Max(a.X, b.X), y = Math.Max(a.Y, b.Y);
        return new(x, y, Math.Min(a.X + a.Width, b.X + b.Width) - x, Math.Min(a.Y + a.Height, b.Y + b.Height) - y);
    }

    // Colors.

    private static string s_sheet;

    /// <summary>The colors of PadForge's web pages, with the theme's values in
    /// place of the stock ones where a theme is on.</summary>
    private static Look LookOf(WebThemeSheet.Dressing dressing)
    {
        if (s_sheet == null)
        {
            using var stream = typeof(ScreenPainter).Assembly.GetManifestResourceStream("PadForge.WebAssets.css.padforge.css");
            s_sheet = stream == null ? "" : new StreamReader(stream).ReadToEnd();
        }
        var colors = WebThemeSheet.Rows(s_sheet).ToDictionary(row => row.Name, row => Parse(row.StockValue));
        foreach (Match m in Regex.Matches(dressing?.Css ?? "", @"(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6}|rgba\([^)]*\));")) colors[m.Groups[1].Value] = Parse(m.Groups[2].Value);
        SKColor Of(string name) => colors.TryGetValue(name, out var color) ? color : SKColors.Gray;
        return new Look(Of("--ground"), Of("--veil"), Of("--card"), Of("--card-edge"), Of("--raised"), Of("--field-edge"),
            Of("--line-soft"), Of("--text-1"), Of("--text-2"), Of("--ember"), Of("--ember-ink"));
    }

    /// <summary>A color as the sheet writes it: #rrggbb, or rgba with an opacity
    /// from 0 to 1.</summary>
    private static SKColor Parse(string text)
    {
        if (text[0] == '#') return SKColor.Parse(text);
        double[] n = text[5..^1].Split(',').Select(part => double.Parse(part, CultureInfo.InvariantCulture)).ToArray();
        return new SKColor((byte)n[0], (byte)n[1], (byte)n[2], (byte)Math.Round(n[3] * 255));
    }

    private static SKColor Faint(SKColor color, double by) => color.WithAlpha((byte)Math.Round(color.Alpha * by));

    // Pieces.

    private double U(double units) => units * _u;

    private void AddAsIs(ScreenRect place, object what, Action<SKCanvas> draw) => _pieces.Add(new Piece(place, what, draw));

    /// <summary>In a language from right to left the pages are mirrored: a piece
    /// is drawn as it is, in the place that mirrors its own.</summary>
    private void Add(ScreenRect place, object what, Action<SKCanvas> draw)
    {
        int by = Mirrored(place).X - place.X;
        if (by == 0) AddAsIs(place, what, draw);
        else AddAsIs(Mirrored(place), what, c =>
        {
            c.Save();
            c.Translate(by, 0);
            draw(c);
            c.Restore();
        });
    }

    /// <summary>Twice the middle that the page is mirrored about.</summary>
    private int _mirror;

    private ScreenRect Mirrored(ScreenRect r) => _language.RightToLeft ? r with { X = _mirror - r.X - r.Width } : r;

    /// <summary>Where something inside of a piece begins, which goes from
    /// <paramref name="from"/> as far as <paramref name="to"/>.</summary>
    private double Within(double from, double to, double x, double width) => _language.RightToLeft ? from + to - x - width : x;

    /// <summary>The whole pixels around a place, and one more on each side, since
    /// a letter may stand out of its line a little.</summary>
    private static ScreenRect Around(double x, double y, double width, double height)
    {
        int left = (int)Math.Floor(x) - 1, top = (int)Math.Floor(y) - 1;
        return new(left, top, (int)Math.Ceiling(x + width) + 1 - left, (int)Math.Ceiling(y + height) + 1 - top);
    }

    /// <summary>With a pixel more on each side, so that no edge of a shape lies on
    /// the clip.</summary>
    private static ScreenRect Grown(ScreenRect r) => new(r.X - 1, r.Y - 1, r.Width + 2, r.Height + 2);

    /// <summary>Lays a text out. One that has no room takes letters up to a
    /// quarter smaller before it ends in an ellipsis, since a translation can be
    /// half as long again as the English.</summary>
    /// <param name="plain">Somebody types or compares it, so it is in letters
    /// also where the pages are in Aurebesh.</param>
    internal static BoxText.Layout Lay(string text, double size, SKColor color, double width, int lines = 1, bool bold = false, bool centered = false, bool plain = false)
    {
        var language = ScreenWords.Now;
        var request = new BoxText.Request
        {
            Text = text, Culture = language.Culture, Family = plain ? language.Plain : language.Family, Weight = bold ? FontWeights.Bold : FontWeights.Normal, EmSize = size,
            KeepDigits = true, FindWords = true, ByLetters = language.RightToLeft && !plain,
            MaxWidth = Math.Max(1, width), MaxHeight = double.MaxValue, Alignment = centered ? TextAlignment.Center : TextAlignment.Left, Trimming = TextTrimming.CharacterEllipsis,
            Foreground = new SolidColorBrush(Color.FromArgb(color.Alpha, color.Red, color.Green, color.Blue)),
        };
        var layout = BoxText.Lay(request);
        bool Fits() => layout.Lines.Count <= lines && !layout.Lines.Exists(line => line.Cut);
        for (double part = 0.95; !Fits() && part > Smallest - 0.01; part -= 0.05)
        {
            request.EmSize = size * part;
            layout = BoxText.Lay(request);
        }
        if (Fits()) return layout;
        Cut?.Invoke(text);
        if (layout.Lines.Count <= lines) return layout;
        // Half a line of room does not hold another one, and the last that fits
        // ends in an ellipsis.
        request.MaxHeight = (lines + 0.5) * layout.Lines[0].Height;
        return BoxText.Lay(request);
    }

    private const double Smallest = 0.75;

    /// <summary>Hears of each text that had no room, for a test.</summary>
    internal static Action<string> Cut;

    /// <summary>How wide a text is on one line.</summary>
    private static double Wide(string text, double size, bool bold = false) => text.Length == 0 ? 0 : Lay(text, size, default, int.MaxValue, bold: bold).Width;

    /// <summary>Adds a text whose first line begins at the given height.</summary>
    /// <returns>Its height.</returns>
    private double Text(string text, double size, SKColor color, double x, double y, double width, int lines = 1, bool bold = false, bool centered = false, bool plain = false)
    {
        if (text.Length == 0) return 0;
        var layout = Lay(text, size, color, width, lines, bold, centered, plain);
        if (!centered) FromRight(layout);
        Add(Around(x + (centered ? (width - layout.Width) / 2 : 0), y, layout.Width, layout.Height), (text, size, color, bold), c => BoxText.Draw(c, layout, new Point(x, y)));
        return layout.Height;
    }

    /// <summary>Lets the lines of a paragraph begin at the right, in a language
    /// that is read from there.</summary>
    private void FromRight(BoxText.Layout layout)
    {
        if (!_language.RightToLeft) return;
        foreach (var line in layout.Lines) line.Start = layout.Width - line.Width;
    }

    /// <summary>Draws one line with the middle of its capital letters at the
    /// given height.</summary>
    internal static void Line(SKCanvas canvas, BoxText.Layout layout, double x, double middle)
        => BoxText.Draw(canvas, layout, new Point(x, middle + layout.EmSize * 0.35 - layout.Baseline));

    private static SKPaint Fill(SKColor color) => new() { Color = color, IsAntialias = true };

    private static SKPaint Stroke(SKColor color, double width)
        => new() { Color = color, IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = (float)width, StrokeCap = SKStrokeCap.Round, StrokeJoin = SKStrokeJoin.Round };

    /// <summary>A box with round corners and an edge inside of it.</summary>
    private static void Box(SKCanvas canvas, ScreenRect r, double radius, SKColor fill, SKColor edge, double thick)
    {
        var all = new SKRect(r.X, r.Y, r.X + r.Width, r.Y + r.Height);
        using (var paint = Fill(fill)) canvas.DrawRoundRect(all, (float)radius, (float)radius, paint);
        if (thick <= 0) return;
        all.Inflate((float)(-thick / 2), (float)(-thick / 2));
        using var line = Stroke(edge, thick);
        canvas.DrawRoundRect(all, (float)(radius - thick / 2), (float)(radius - thick / 2), line);
    }

    /// <summary>The pieces of the page that was drawn last. A row's begins with
    /// its ScreenRow and a button's with its ScreenHint (ScreenTouch.cs).</summary>
    internal IEnumerable<(ScreenRect Place, object What)> Parts => _pieces.Select(p => (p.Place, p.What));

    // The three kinds of a page.

    private void Arrange(ScreenPage page, int step)
    {
        if (page.Ground == ScreenGround.Beside)
        {
            Card(page);
            return;
        }
        var ground = page.Ground == ScreenGround.Full ? _look.Ground : _look.Veil;
        Add(new(0, 0, _width, _height), ground, c => c.DrawColor(ground, SKBlendMode.Src));
        if (page.Keys != null) Keyboard(page);
        else if (page.Address.Length > 0 || page.Lists) First(page);
        else Middle(page, step);
        if (page.Frame != ScreenFrame.None) Frame(page.Frame);
    }

    /// <summary>A line along each edge of the drawing. The corner that moves is
    /// lit on both of its sides.</summary>
    private void Frame(ScreenFrame frame)
    {
        int thick = (int)Math.Round(U(8)), corner = (int)Math.Round(U(170));
        var (line, ember) = (_look.Quiet, _look.Ember);
        void Side(ScreenRect r, ScreenRect lit) => AddAsIs(r, ("frame", frame, line, ember), c =>
        {
            using var quiet = new SKPaint { Color = line };
            using var bright = new SKPaint { Color = ember };
            c.DrawRect(r.X, r.Y, r.Width, r.Height, quiet);
            c.DrawRect(lit.X, lit.Y, lit.Width, lit.Height, bright);
        });
        bool first = frame == ScreenFrame.TopLeft;
        Side(new(0, 0, _width, thick), first ? new(0, 0, corner, thick) : default);
        Side(new(0, thick, thick, _height - 2 * thick), first ? new(0, thick, thick, corner - thick) : default);
        Side(new(_width - thick, thick, thick, _height - 2 * thick), first ? default : new(_width - thick, _height - corner, thick, corner - thick));
        Side(new(0, _height - thick, _width, thick), first ? default : new(_width - corner, _height - thick, corner, thick));
    }

    /// <summary>The first page: what can be played at the left, the box's page in
    /// a browser at the right, and the buttons below. A list without that address
    /// stands in the middle.</summary>
    private void First(ScreenPage page)
    {
        bool small = _width < U(900), alone = page.Address.Length == 0;
        double edge = U(small ? 32 : 48), gap = alone ? 0 : U(small ? 32 : 64), right = alone ? 0 : U(small ? 230 : 290);
        double left = Math.Min(_width - 2 * U(small ? 40 : 64) - gap - right, U(760));
        double x = (_width - left - gap - right) / 2;
        double bottom = Hints(page, x, _height - edge, left + gap + right, centered: false) - U(24);

        double head = U(52);
        double line = Lay(page.Line, U(21), _look.Quiet, left, 4).Height, note = page.Note.Length == 0 ? 0 : U(20) + Lay(page.Note, U(19), _look.Quiet, left, 2).Height;
        double others = head + U(12) + line + (page.Rows.Count > 0 ? U(26) : 0) + note;
        var (fit, rows) = Room(page.Rows.Count, bottom - edge - others, U(63), U(9));
        double middle = (edge + bottom) / 2, y = Math.Max(edge, middle - (others + rows) / 2);

        Icon(x, y, head);
        Text(page.Title, U(36), _look.Text, x + head + U(16), y + head / 2 - U(36) * 0.73, left - head - U(16), bold: true);
        y += head + U(12);
        y += Text(page.Line, U(21), _look.Quiet, x, y, left, 4);
        if (page.Rows.Count > 0) Rows(page, x, y += U(26), left, fit, U(63), U(9), U(24), centered: false);
        if (note > 0) Text(page.Note, U(19), _look.Quiet, x, y + rows + U(20), left, 2);

        if (!alone) Browser(page.Address, page.Code, x + left + gap, edge, bottom, right);
    }

    /// <summary>The box's address as a code for a phone's camera, and as a text
    /// for everybody else. An access code that may be seen is in the first and
    /// stands under the second.</summary>
    private void Browser(string address, string access, double x, double top, double bottom, double width)
    {
        string link = access.Length == 0 ? address : address + "?code=" + access;
        double size = U(18);
        // A name longer than the place takes smaller letters.
        double word = BoxText.MinWidth(new BoxText.Request { Text = address, Culture = CultureInfo.InvariantCulture, Family = ScreenWords.Now.Plain, Weight = FontWeights.Bold, EmSize = size });
        size *= Math.Min(1, width / Math.Max(1, word));
        var place = Lay(address, size, _look.Text, width, 3, bold: true, plain: true);
        var words = Lay(ScreenWords.Browser, U(17), _look.Quiet, width, 5);
        BoxText.Layout name = null, digits = null;
        double code = 0;
        bool below = false;
        if (access.Length > 0)
        {
            digits = Lay(access, U(28), _look.Text, width, bold: true, plain: true);
            // The code stands beside its name, or below it where both are too wide.
            below = Wide(ScreenWords.Code, U(17)) + U(12) + digits.Width > width;
            name = Lay(ScreenWords.Code, U(17), _look.Quiet, width);
            code = digits.Height + (below ? name.Height : 0) + U(6);
        }
        var dark = QrCode.Encode(link);
        int count = dark == null ? 0 : dark.GetLength(0) + 8;
        double room = Math.Min(width, bottom - top - U(16) - place.Height - code - U(6) - words.Height);
        int module = count == 0 ? 0 : (int)(room / count), side = module * count;
        double all = side + (side > 0 ? U(16) : 0) + place.Height + code + U(6) + words.Height, y = Math.Max(top, (top + bottom - all) / 2);
        if (side > 0)
        {
            var r = new ScreenRect((int)Math.Round(x), (int)Math.Round(y), side, side);
            Add(Grown(r), link, c =>
            {
                // Four clear modules on each side belong to the code.
                Box(c, r, 2 * module, SKColors.White, default, 0);
                using var ink = new SKPaint { Color = SKColors.Black };
                for (int i = 0; i < count - 8; i++)
                    for (int j = 0; j < count - 8; j++)
                        if (dark[i, j]) c.DrawRect(r.X + (i + 4) * module, r.Y + (j + 4) * module, module, module, ink);
            });
            y += side + U(16);
        }
        y += Text(address, size, _look.Text, x, y, width, 3, bold: true, plain: true) + U(6);
        if (code > 0)
        {
            double middle = y + code - U(6) - digits.Height / 2, second = below ? x : x + name.Width + U(12);
            Add(Around(x, y, Math.Max(name.Width, second + digits.Width - x), code - U(6)), (access, _look), c =>
            {
                double end = below ? x + Math.Max(name.Width, digits.Width) : second + digits.Width;
                Line(c, name, Within(x, end, x, name.Width), below ? y + name.Height / 2 : middle);
                Line(c, digits, Within(x, end, second, digits.Width), middle);
            });
            y += code;
        }
        Text(ScreenWords.Browser, U(17), _look.Quiet, x, y, width, 5);
    }

    /// <summary>A page that says one thing: PadForge's mark, a title, a line and
    /// a button or two, in the middle.</summary>
    private void Middle(ScreenPage page, int step)
    {
        double edge = U(40), width = Math.Min(_width - 2 * edge, U(720)), x = (_width - width) / 2;
        double bottom = Hints(page, x, _height - edge, width, centered: true) - U(20);
        // Rows with a state or a choice make a list, which needs more room than
        // buttons do.
        bool list = page.Rows.Any(r => r.Kind != ScreenRowKind.Action || r.Value.Length > 0);
        // They are as wide as the longest of them needs.
        double button = Math.Min(width, page.Rows.Select(r => Wide(r.Text, U(24), bold: !list) + (r.Value.Length > 0 ? Wide(r.Value, U(24) * 0.86) + U(16) : 0)
            + (r.Kind == ScreenRowKind.Action ? 0 : U(64)) + U(40)).Append(U(list ? 600 : 380)).Max());
        double mark = U(92);
        double title = Lay(page.Title, U(33), _look.Text, width, 2, bold: true).Height, line = page.Line.Length == 0 ? 0 : U(8) + Lay(page.Line, U(21), _look.Quiet, width, 5).Height;
        double others = mark + U(18) + title + line + (page.Rows.Count > 0 ? U(30) : 0);
        var (fit, rows) = Room(page.Rows.Count, bottom - edge - others, U(63), U(10));
        // A long list needs the mark's place.
        bool marked = fit == page.Rows.Count || page.PairCode.Length > 0 || page.Busy;
        if (!marked)
        {
            others -= mark + U(18);
            (fit, rows) = Room(page.Rows.Count, bottom - edge - others, U(63), U(10));
        }
        double y = Math.Max(edge, (edge + bottom - others - rows) / 2);

        var ring = Around((_width - mark) / 2, y, mark, mark);
        if (page.PairCode.Length > 0) PairCode(page.PairCode, y, mark);
        else if (page.Busy)
        {
            _ring = _pieces.Count;
            _pieces.Add(Ring(ring, step));
        }
        else if (marked)
        {
            var color = _look.Line;
            Add(ring, ("ring", color), c => Circle(c, ring, color));
        }
        // Its corners stay off the ring.
        if (marked && page.PairCode.Length == 0) Icon((_width - mark * 0.62) / 2, y + mark * 0.19, mark * 0.62);
        if (marked) y += mark + U(18);
        y += Text(page.Title, U(33), _look.Text, x, y, width, 2, bold: true, centered: true);
        if (line > 0) Text(page.Line, U(21), _look.Quiet, x, y + U(8), width, 5, centered: true);
        if (page.Rows.Count > 0) Rows(page, (_width - button) / 2, y + line + U(30), button, fit, U(63), U(10), U(24), centered: !list);
    }

    /// <summary>A code in a box of its own, as PadForge's dialogs show
    /// one.</summary>
    private void PairCode(string code, double y, double height)
    {
        var look = _look;
        var text = Lay(code, U(62), look.Text, _width, bold: true, plain: true);
        double width = text.Width + 2 * U(34);
        var r = new ScreenRect((int)Math.Round((_width - width) / 2), (int)Math.Round(y), (int)Math.Round(width), (int)Math.Round(height));
        Add(Grown(r), ("code", code, look), c =>
        {
            Box(c, r, U(16), look.Raised, look.Edge, Math.Max(1, U(1.3)));
            Line(c, text, r.X + (r.Width - text.Width) / 2, r.Y + r.Height / 2.0);
        });
    }

    /// <summary>The menu, at the picture's right edge.</summary>
    private void Card(ScreenPage page)
    {
        double away = U(24), pad = U(20), width = Math.Min(U(430), _width - 2 * away), inner = width - 2 * pad;
        double title = Lay(page.Title, U(26), _look.Text, inner, 1, bold: true).Height, line = Lay(page.Line, U(18), _look.Quiet, inner, 2).Height;
        double hints = Hints(page, 0, 0, inner, centered: false, draw: false);
        double others = pad + title + line + U(16) + U(18) + hints + pad;
        var (fit, rows) = Room(page.Rows.Count, _height - 2 * away - others, U(56), U(7));
        double height = others + rows, x = _width - away - width, y = Math.Max(away, (_height - height) / 2);
        var r = new ScreenRect((int)Math.Round(x), (int)Math.Round(y), (int)Math.Round(width), (int)Math.Round(height));
        // The card stays where it is, and what is on it is mirrored.
        _mirror = 2 * r.X + r.Width;
        var (fill, border) = (_look.Card, _look.CardEdge);
        double radius = U(20), thick = Math.Max(1, U(1.3));
        Add(Grown(r), ("card", fill, border), c => Box(c, r, radius, fill, border, thick));
        Hints(page, x + pad, y + height - pad, inner, centered: false);
        x += pad;
        y += pad;
        y += Text(page.Title, U(26), _look.Text, x, y, inner, bold: true);
        y += Text(page.Line, U(18), _look.Quiet, x, y, inner, 2);
        Rows(page, x, y + U(16), inner, fit, U(56), U(7), U(20), centered: false);
    }

    // The mark.

    /// <summary>PadForge's icon. It is scaled once for each size, since the ring
    /// around it is drawn ten times a second.</summary>
    private void Icon(double x, double y, double side)
    {
        if (_icon == null) return;
        var r = new ScreenRect((int)Math.Round(x), (int)Math.Round(y), (int)Math.Round(side), (int)Math.Round(side));
        if (!_icons.TryGetValue(r.Width, out var icon))
        {
            using var surface = SKSurface.Create(new SKImageInfo(r.Width, r.Height, SKColorType.Bgra8888, SKAlphaType.Premul));
            double by = (double)r.Width / Math.Max(_icon.Width, _icon.Height);
            float w = (float)(_icon.Width * by), h = (float)(_icon.Height * by), left = (r.Width - w) / 2, top = (r.Height - h) / 2;
            surface.Canvas.DrawImage(_icon, new SKRect(left, top, left + w, top + h), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
            _icons[r.Width] = icon = surface.Snapshot();
        }
        Add(r, "icon", c => c.DrawImage(icon, r.X, r.Y));
    }

    private Piece Ring(ScreenRect place, int step)
    {
        var (line, ember) = (_look.Line, _look.Ember);
        return new(place, ("ring", line, ember, step), c =>
        {
            var circle = Circle(c, place, line);
            using var paint = Stroke(ember, U(4));
            paint.StrokeCap = SKStrokeCap.Butt;
            // A quarter in short lines. The helpers of a curve as wide as this
            // lie outside of the circle, and with that outside of the clip.
            const int parts = 48;
            var quarter = new SKPoint[parts + 1];
            for (int i = 0; i <= parts; i++)
            {
                double at = Math.Tau * step / Steps - Math.Tau * 3 / 8 + Math.Tau / 4 * i / parts;
                quarter[i] = new((float)(circle.MidX + circle.Width / 2 * Math.Cos(at)), (float)(circle.MidY + circle.Height / 2 * Math.Sin(at)));
            }
            using var path = new SKPath();
            path.AddPoly(quarter, close: false);
            c.DrawPath(path, paint);
        });
    }

    private SKRect Circle(SKCanvas canvas, ScreenRect place, SKColor color)
    {
        var circle = new SKRect(place.X, place.Y, place.X + place.Width, place.Y + place.Height);
        circle.Inflate((float)-U(3), (float)-U(3));
        using var paint = Stroke(color, U(4));
        canvas.DrawOval(circle, paint);
        return circle;
    }

    // Rows.

    /// <summary>How many rows have room, and how high they stand together. A list
    /// that is longer has a mark above and below that there is more.</summary>
    private (int Fit, double Height) Room(int rows, double space, double height, double gap)
    {
        if (rows == 0) return (0, 0);
        int Fits(double room) => Math.Clamp((int)((room + gap) / (height + gap)), 1, rows);
        int fit = Fits(space);
        bool more = fit < rows;
        if (more) fit = Fits(space - 2 * U(More));
        return (fit, fit * (height + gap) - gap + (more ? 2 * U(More) : 0));
    }

    private const double More = 22;

    private void Rows(ScreenPage page, double x, double y, double width, int fit, double height, double gap, double size, bool centered)
    {
        int picked = Math.Max(0, page.Rows.ToList().FindIndex(r => r.Id == page.Picked)), first = Math.Clamp(page.Top ?? picked - fit / 2, 0, page.Rows.Count - fit);
        if (fit < page.Rows.Count)
        {
            if (first > 0) Chevron(x + width / 2, y + U(More / 2 - 2), up: true);
            y += U(More);
            if (first + fit < page.Rows.Count) Chevron(x + width / 2, y + fit * (height + gap) - gap + U(More / 2 + 2), up: false);
        }
        for (int i = first; i < first + fit; i++, y += height + gap)
        {
            var row = page.Rows[i];
            var place = new ScreenRect((int)Math.Round(x), (int)Math.Round(y), (int)Math.Round(width), (int)Math.Round(height));
            Row(row, Mirrored(place), size, row.Id == page.Picked, page.Live, centered);
        }

        void Chevron(double cx, double cy, bool up)
        {
            var color = _look.Quiet;
            Add(Around(cx - U(11), cy - U(7), U(22), U(14)), (up, color), c => Arrow(c, cx, cy, up ? 0 : 180, color));
        }
    }

    /// <summary>An open arrow that points up, turned by the given degrees.</summary>
    private void Arrow(SKCanvas canvas, double x, double y, float degrees, SKColor color)
    {
        using var paint = Stroke(color, U(2.6));
        canvas.Save();
        canvas.Translate((float)x, (float)y);
        canvas.RotateDegrees(degrees);
        float half = (float)U(7.5), high = (float)U(4);
        canvas.DrawLine(-half, high, 0, -high, paint);
        canvas.DrawLine(0, -high, half, high, paint);
        canvas.Restore();
    }

    private void Row(ScreenRow row, ScreenRect r, double size, bool picked, bool live, bool centered)
    {
        bool lit = picked && live && !row.Off;
        var look = _look;
        var (fill, edge, thick) = lit ? (look.Ember, look.Ember, 0.0) : (look.Raised, picked ? look.Ember : look.Edge, Math.Max(1, U(picked ? 2.6 : 1.3)));
        var ink = lit ? look.EmberInk : row.Off ? Faint(look.Text, 0.5) : look.Text;
        var second = lit ? look.EmberInk : look.Quiet;
        // A network's bars stand before its name, and its lock at the end.
        double bars = row.Wifi.Bars > 0 ? U(42) : 0, key = row.Wifi.Locked ? U(34) : 0;
        double pad = U(18), middle = r.Y + r.Height / 2.0, inner = r.Width - 2 * pad - bars - key, small = size * 0.86;

        // The name keeps its place before a choice's value, and a state before a
        // name that somebody gave a PC.
        double needs = Wide(row.Text, size, bold: centered) + (row.Value.Length > 0 ? Wide(row.Value, small) + U(16) : 0) + (row.Kind == ScreenRowKind.Choice ? U(44) : 0);
        if (row.Value.Length > 0 && needs > inner) (size, small) = (size * Math.Max(Smallest, inner / needs), small * Math.Max(Smallest, inner / needs));
        BoxText.Layout name, value = null;
        double valueAt = 0, arrows = U(22);
        if (row.Kind == ScreenRowKind.Choice)
        {
            name = Lay(row.Text, size, ink, inner);
            value = Lay(row.Value, small, second, inner - name.Width - U(14) - 2 * arrows);
            valueAt = r.X + r.Width - pad - arrows - value.Width;
        }
        else if (row.Kind == ScreenRowKind.Switch) name = Lay(row.Text, size, ink, inner - U(64));
        else
        {
            if (row.Value.Length > 0)
            {
                value = Lay(row.Value, small, second, inner / 2);
                valueAt = r.X + r.Width - pad - key - value.Width;
            }
            name = Lay(row.Text, size, ink, inner - (value == null ? 0 : value.Width + U(16)), bold: centered);
        }
        double nameAt = centered && value == null ? r.X + (r.Width - name.Width) / 2 : r.X + pad + bars;
        double At(double x, double width = 0) => Within(r.X, r.X + r.Width, x, width);
        nameAt = At(nameAt, name.Width);
        if (value != null) valueAt = At(valueAt, value.Width);
        // Left and right on the D-pad are what they are in every language.
        double lessAt = valueAt - U(14), moreAt = valueAt + (value?.Width ?? 0) + U(14);

        AddAsIs(Grown(r), (row, size, picked, live, centered, look, lessAt, moreAt), c =>
        {
            Box(c, r, U(14), fill, edge, thick);
            Line(c, name, nameAt, middle);
            if (value != null) Line(c, value, valueAt, middle);
            if (bars > 0)
            {
                // What is missing of the four is faint.
                Symbol(c, s_wifi[^1], At(r.X + pad + U(14)), middle, U(32), Faint(ink, 0.25));
                Symbol(c, s_wifi[row.Wifi.Bars - 1], At(r.X + pad + U(14)), middle, U(32), ink);
            }
            if (key > 0) Symbol(c, s_lock, At(r.X + r.Width - pad - U(12)), middle, U(26), second);
            if (row.Kind == ScreenRowKind.Choice)
            {
                Arrow(c, lessAt, middle, -90, row.Less ? second : Faint(second, 0.3));
                Arrow(c, moreAt, middle, 90, row.More ? second : Faint(second, 0.3));
            }
            else if (row.Kind == ScreenRowKind.Switch)
            {
                // A pill whose knob stands at its end when it is on.
                double w = U(52), h = U(28), left = At(r.X + r.Width - pad - w, w), knob = h / 2 - U(4);
                var pill = new SKRect((float)left, (float)(middle - h / 2), (float)(left + w), (float)(middle + h / 2));
                if (row.On)
                    using (var paint = Fill(lit ? look.EmberInk : look.Ember)) c.DrawRoundRect(pill, (float)(h / 2), (float)(h / 2), paint);
                else
                {
                    pill.Inflate((float)-U(1), (float)-U(1));
                    using var paint = Stroke(second, U(2));
                    c.DrawRoundRect(pill, pill.Height / 2, pill.Height / 2, paint);
                }
                using var dot = Fill(row.On ? lit ? look.Ember : look.EmberInk : second);
                c.DrawCircle((float)(row.On != _language.RightToLeft ? left + w - h / 2 : left + h / 2), (float)middle, (float)knob, dot);
            }
        });
    }

    /// <summary>Where the arrows of a choice stand, for a finger. It is told a
    /// row's piece.</summary>
    internal static (double Less, double More) ArrowsOf(object what)
        => what is System.Runtime.CompilerServices.ITuple row ? ((double)row[6], (double)row[7]) : default;

    // The buttons.

    /// <summary>Adds what the buttons do, with its lower edge at the given
    /// height.</summary>
    /// <returns>The upper edge. Without drawing, the height.</returns>
    private double Hints(ScreenPage page, double x, double bottom, double width, bool centered, bool draw = true)
    {
        double height = U(30), gap = U(page.Ground == ScreenGround.Beside ? 22 : 36), size = U(page.Ground == ScreenGround.Beside ? 17 : 19);
        // One after the other, and on another line what has no room.
        var lines = new List<List<(ScreenHint Hint, double Marks, BoxText.Layout Words, double Width)>> { new() };
        double used = 0;
        foreach (var hint in page.Hints)
        {
            double marks = MarkWidth(hint.Button, page.Labels, hint.Key) + (hint.With == OskInput.None || hint.Key != null ? 0 : U(6) + MarkWidth(hint.With, page.Labels)) + U(10);
            var words = Lay(hint.Text, size, _look.Quiet, width - marks, 3);
            FromRight(words);
            double all = marks + words.Width;
            if (used > 0 && used + gap + all > width)
            {
                lines.Add(new());
                used = 0;
            }
            lines[^1].Add((hint, marks, words, all));
            used += (used > 0 ? gap : 0) + all;
        }
        if (page.Hints.Count == 0) return draw ? bottom : 0;
        double Height(List<(ScreenHint, double, BoxText.Layout Words, double)> line) => Math.Max(height, line.Max(h => h.Words.Height));
        double total = lines.Sum(Height) + (lines.Count - 1) * U(8);
        if (!draw) return total;
        double y = bottom - total;
        foreach (var line in lines)
        {
            double at = centered ? x + (width - line.Sum(h => h.Width) - (line.Count - 1) * gap) / 2 : x, high = Height(line), middle = y + high / 2;
            foreach (var (hint, marks, words, all) in line)
            {
                double from = at, top = middle - words.Height / 2;
                var (labels, look) = (page.Labels, _look);
                Add(Around(from, y, all, high), (hint, labels, look, size), c =>
                {
                    double next = Mark(c, Within(from, from + all, from, marks - U(10)), middle, hint.Button, labels, hint.Key);
                    if (hint.With != OskInput.None && hint.Key == null) Mark(c, next + U(6), middle, hint.With, labels);
                    double wordsAt = Within(from, from + all, from + marks, words.Width);
                    if (words.Lines.Count == 1) Line(c, words, wordsAt, middle);
                    else BoxText.Draw(c, words, new Point(wordsAt, top));
                });
                at += all + gap;
            }
            y += high + U(8);
        }
        return bottom - total;
    }

    // The marks that are shapes, as GlyphText names them. They are drawn, since
    // the box's font has no such characters.
    private const string CrossMark = "\u2715", CircleMark = "\u25CB", SquareMark = "\u25A1", TriangleMark = "\u25B3", MinusMark = "\u2212";

    private static bool IsShape(string text) => text is CrossMark or CircleMark or SquareMark or TriangleMark or MinusMark;

    /// <summary>What stands on a button. The D-pad's name is the one word of
    /// them that has a translation.</summary>
    private static string MarkText(OskInput input, OskFamily family)
        => input == OskInput.Dpad ? ScreenWords.Of("Osk_Input_Dpad") : OnScreenKeyboardWindow.GlyphText(input, family);

    private double MarkWidth(OskInput input, OskFamily family, string key = null)
    {
        string text = key ?? MarkText(input, family);
        return IsShape(text) || text.Length < 2 ? U(30) : Math.Max(U(30), Lay(text, U(15.5), _look.Text, U(300), bold: true).Width + U(18));
    }

    /// <summary>One button, as PadForge's on-screen keyboard shows it.</summary>
    /// <param name="key">A keyboard's key in its place, or null.</param>
    /// <returns>Where it ends.</returns>
    private double Mark(SKCanvas canvas, double x, double middle, OskInput input, OskFamily family, string key = null)
    {
        string text = key ?? MarkText(input, family);
        var face = key != null ? null : OnScreenKeyboardWindow.ColorOf(family, input) as SolidColorBrush;
        bool filled = face != null && family == OskFamily.Xbox;
        SKColor color = face == null ? _look.Text : BoxPictures.ColorOf(face), ink = filled ? new SKColor(0x10, 0x12, 0x14) : color;
        double width = MarkWidth(input, family, key), height = U(30), thick = Math.Max(1, U(1.3));
        var pill = new SKRect((float)x, (float)(middle - height / 2), (float)(x + width), (float)(middle + height / 2));
        using (var paint = Fill(filled ? color : _look.Raised)) canvas.DrawRoundRect(pill, pill.Height / 2, pill.Height / 2, paint);
        pill.Inflate((float)(-thick / 2), (float)(-thick / 2));
        using (var paint = Stroke(_look.Edge, thick)) canvas.DrawRoundRect(pill, pill.Height / 2, pill.Height / 2, paint);
        float cx = (float)(x + width / 2), cy = (float)middle, half = (float)U(6);
        if (!IsShape(text))
        {
            var word = Lay(text, U(text.Length < 2 ? 17 : 15.5), ink, U(300), bold: true);
            Line(canvas, word, cx - word.Width / 2, middle);
            return x + width;
        }
        using var line = Stroke(ink, U(2.2));
        switch (text)
        {
            case CrossMark:
                canvas.DrawLine(cx - half, cy - half, cx + half, cy + half, line);
                canvas.DrawLine(cx - half, cy + half, cx + half, cy - half, line);
                break;
            case CircleMark:
                canvas.DrawCircle(cx, cy, half * 1.1f, line);
                break;
            case SquareMark:
                canvas.DrawRect(cx - half, cy - half, 2 * half, 2 * half, line);
                break;
            case TriangleMark:
                using (var path = new SKPath())
                {
                    path.MoveTo(cx, cy - half * 1.15f);
                    path.LineTo(cx + half * 1.1f, cy + half * 0.8f);
                    path.LineTo(cx - half * 1.1f, cy + half * 0.8f);
                    path.Close();
                    canvas.DrawPath(path, line);
                }
                break;
            default:
                canvas.DrawLine(cx - half, cy, cx + half, cy, line);
                break;
        }
        return x + width;
    }
}
