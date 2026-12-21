// The box's text (FormattedText and DrawingContext.DrawText in
// shims/WpfShims.cs): FormattedText's lines, measured and drawn over
// SkiaSharp. PadForge draws text on the device screens: the keyboard
// screens (KeyboardScreenRenderer.FitText and RenderText,
// KeyboardScreenRenderer.cs 26-92), the VMU (DreamcastScreenService.cs
// 606-631) and the Flydigi screen (FlydigiScreenPictures.cs 122-139), which
// fit their text with FitText, and the keyboards' boot screen word
// (KeyboardScreenService.cs 1350-1365).
//
// How it compares with WPF:
//
// Faces. Segoe UI is a Windows font the box cannot ship. Its family names
// draw in Selawik, the open font Microsoft published as Segoe UI's
// replacement (github.com/microsoft/Selawik, release 1.01, SIL Open Font
// License 1.1), from fonts/selawkb.ttf at every weight. Selawik Bold's
// advance widths and Windows line metrics equal Segoe UI Bold's (checked
// against Windows' segoeuib.ttf 5.72 for the digits, the colon, the space,
// the period and the letters of PadForge, ABCWMmw), so a text PadForge fits
// takes the size, the lines and the width it takes on Windows. The glyphs
// differ in shape, Selawik has no kerning to match Segoe UI's, and it holds
// Latin alone (352 glyphs), so other scripts draw as missing glyphs where
// Windows falls back to other fonts. Aurebesh draws in PadForge's own
// Aurebesh.ttf (fonts/Aurebesh.ttf). A character a face lacks falls to the
// family's next face, as WPF falls through a family list. Aurebesh has no
// bold face, so WPF simulates one: each glyph with an outline advances a
// fiftieth of an em further, 20 of Aurebesh's 1024 units on Windows
// (measured against WPF with corecheck's text samples. Wine's DirectWrite,
// dlls/dwrite/freetype.c 227-232, adds it to outlined glyphs alone and
// rounds it up to 21). The box takes those advances and widens each outline
// as DirectWrite does. Measured in WPF at 1024 pixels an em, the left and
// bottom edges of a glyph stay and it grows by that fiftieth to the right
// and upward.
//
// Lines, as FormattedText lays them out (FormattedText.cs 960-1060 and
// 1342-1358): WrapWithOverflow at MaxTextWidth, or no wrapping when it is
// 0, with breaks after spaces, tabs, zero-width spaces and hyphens and at
// line ends. A word wider than its line overflows it and the line is cut
// with an ellipsis. A line whose next line would pass MaxTextHeight takes
// the rest of its paragraph unwrapped and is cut with an ellipsis, and a
// first line taller than MaxTextHeight leaves nothing. With Trimming None
// WPF breaks a long word (TextWrapping.Wrap), where the box keeps it whole.
//
// Metrics. Every line takes its height and baseline from the family list's
// first face, whatever face its characters fall to (Typeface.cs 273-281,
// TextShapeableCharacters.cs 477-494). The height is the face's ascent,
// descent and line gap, and the baseline its ascent and half its line gap
// (FontMetrics.h 109-124 in WPF's DirectWriteForwarder). Those are
// DirectWrite's: usWinAscent and usWinDescent, with the room the hhea
// table's lines take beyond them as the gap, or the typographic metrics
// where the font asks for them (Wine's dlls/dwrite/opentype.c 2023-2037 and
// 2058-2064). For Segoe UI that is 2724 of 2048 units with the baseline at
// 2210, and for Aurebesh 1116 of 1024 with it at 850, both as WPF lays them
// out. A line's width is the sum of its advance widths at their exact
// values, as in WPF's Ideal formatting, without kerning. Extent is the
// lines' height, not their ink.
//
// Drawing. Glyphs are filled as outlines in the text's solid brush,
// unhinted and antialiased, since Skia adjusts the contrast of text it
// draws as glyphs, by a rule that differs from one system to the next. A
// line's baseline is put on a whole pixel, which came closest to WPF of the
// ways tried. In Aurebesh, the one font both sides draw, the ink on the
// color screens is within 5 percent of WPF's. TextOptions on a DrawingVisual
// changes nothing, as in WPF (BoxPictures.Draw).
// A line starts at its alignment within MaxTextWidth, and at the origin
// when MaxTextWidth is 0, a case PadForge's screens do not draw. Lines run
// left to right whatever the flow direction.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Media;
using SkiaSharp;

namespace BoxModel
{
    static class BoxText
    {
        /// <summary>A font file the box ships, with the metrics WPF lays
        /// text out by, in ems.</summary>
        internal sealed class Face
        {
            internal SKTypeface Typeface;
            internal int UnitsPerEm;
            internal double Baseline, LineSpacing;
            internal bool Embolden;
            internal Face Plain;
            readonly Dictionary<int, double> _advances = new();
            SKFont _measure;

            // The font advances are measured with: the em's own size,
            // unhinted. Callers hold the lock on _advances.
            SKFont Measure() => _measure ??= new SKFont(Typeface, UnitsPerEm) { LinearMetrics = true, Hinting = SKFontHinting.None, Subpixel = true };

            internal bool Has(int codePoint)
            {
                lock (_advances) return Measure().ContainsGlyph(codePoint);
            }

            /// <summary>A character's advance width in ems, at its exact
            /// value.</summary>
            internal double Advance(int codePoint)
            {
                lock (_advances)
                {
                    if (_advances.TryGetValue(codePoint, out double a)) return a;
                    a = Measure().MeasureText(char.ConvertFromUtf32(codePoint));
                    if (Embolden && a != 0 && HasOutline(codePoint)) a += UnitsPerEm / 50;
                    a /= UnitsPerEm;
                    _advances[codePoint] = a;
                    return a;
                }
            }

            // Whether a character's glyph has contours, which a simulated
            // bold widens. Callers hold the lock on _advances.
            bool HasOutline(int codePoint)
            {
                using SKPath path = Measure().GetGlyphPath(Measure().GetGlyph(codePoint));
                return path != null && !path.IsEmpty;
            }

            /// <summary>The same face as a simulated bold, with the regular
            /// face's line metrics (FontFamily.cpp 46-53 in WPF's
            /// DirectWriteForwarder).</summary>
            internal Face Bold() => new()
            {
                Typeface = Typeface, UnitsPerEm = UnitsPerEm, Baseline = Baseline, LineSpacing = LineSpacing,
                Embolden = true, Plain = this,
            };
        }

        static readonly object Gate = new();
        static bool _loaded, _warned;
        static Face _selawik, _aurebesh, _aurebeshBold;

        /// <summary>The fonts the box ships, beside the program.</summary>
        internal static string Folder => Path.Combine(AppContext.BaseDirectory, "fonts");

        static void LoadAll()
        {
            lock (Gate)
            {
                if (_loaded) return;
                _loaded = true;
                if (!BoxPictures.Ready) return;
                _selawik = Load("selawkb.ttf");
                _aurebesh = Load("Aurebesh.ttf");
                _aurebeshBold = _aurebesh?.Bold();
                if (_selawik == null && !_warned)
                {
                    _warned = true;
                    Console.Error.WriteLine("text: fonts/selawkb.ttf did not load from " + Folder + ", so the box draws no text");
                }
            }
        }

        static ushort U16(byte[] t, int at) => (ushort)(t[at] << 8 | t[at + 1]);
        static short S16(byte[] t, int at) => (short)U16(t, at);

        static Face Load(string file)
        {
            string path = Path.Combine(Folder, file);
            if (!File.Exists(path)) return null;
            SKTypeface typeface;
            try { typeface = SKTypeface.FromFile(path); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
            if (typeface == null) return null;
            const uint head = 0x68656164, os2 = 0x4F532F32, hhea = 0x68686561;
            if (!typeface.TryGetTableData(head, out byte[] h) || h.Length < 20
                || !typeface.TryGetTableData(os2, out byte[] o) || o.Length < 78
                || !typeface.TryGetTableData(hhea, out byte[] hh) || hh.Length < 10)
            {
                typeface.Dispose();
                return null;
            }
            int upm = U16(h, 18);
            if (upm <= 0) { typeface.Dispose(); return null; }
            int ascent = U16(o, 74), descent = Math.Abs(S16(o, 76));
            int gap = Math.Max(0, S16(hh, 4) + Math.Abs(S16(hh, 6)) + S16(hh, 8) - ascent - descent);
            if ((U16(o, 62) & 0x80) != 0)
            {
                ascent = S16(o, 68);
                descent = Math.Max(0, -S16(o, 70));
                gap = S16(o, 72);
            }
            return new Face
            {
                Typeface = typeface, UnitsPerEm = upm,
                Baseline = (ascent + gap * 0.5) / upm, LineSpacing = (double)(ascent + descent + gap) / upm,
            };
        }

        /// <summary>The faces a family list draws in, in its order: Segoe
        /// UI's names in Selawik, "./#Aurebesh" in Aurebesh, and Selawik
        /// where the list names no face the box has.</summary>
        internal static List<Face> FacesOf(FontFamily family, FontWeight weight)
        {
            LoadAll();
            var faces = new List<Face>();
            if (_selawik == null) return faces;
            bool bold = weight.ToOpenTypeWeight() >= 600;
            foreach (string part in (family?.Source ?? "").Split(','))
            {
                string name = part.Trim();
                int hash = name.LastIndexOf('#');
                if (hash >= 0) name = name.Substring(hash + 1).Trim();
                Face face = null;
                if (name.Equals("Aurebesh", StringComparison.OrdinalIgnoreCase)) face = bold ? _aurebeshBold : _aurebesh;
                else if (name.StartsWith("Segoe UI", StringComparison.OrdinalIgnoreCase)) face = _selawik;
                if (face != null && !faces.Contains(face)) faces.Add(face);
            }
            if (faces.Count == 0) faces.Add(_selawik);
            return faces;
        }

        /// <summary>A stretch of a line in one face.</summary>
        internal sealed class Run
        {
            internal string Text;
            internal Face Face;
            internal double Width;
        }

        internal sealed class Line
        {
            internal readonly List<Run> Runs = new();
            internal double Width, WidthWithSpaces, Height, Baseline, Start;
        }

        /// <summary>The lines of a FormattedText and the metrics WPF reads
        /// from them (FormattedText.cs 1700-1790).</summary>
        internal sealed class Layout
        {
            internal readonly List<Line> Lines = new();
            internal double EmSize, Width, WidthWithSpaces, Height, Baseline;
            internal Brush Foreground;
        }

        /// <summary>What a FormattedText holds that its layout depends on.</summary>
        internal struct Request
        {
            internal string Text;
            internal FontFamily Family;
            internal FontWeight Weight;
            internal double EmSize, MaxWidth, MaxHeight;
            internal TextAlignment Alignment;
            internal TextTrimming Trimming;
            internal Brush Foreground;
        }

        // One character of the text: its code point, its face, its width
        // at the text's size, and what may follow it.
        struct Cell
        {
            internal int CodePoint;
            internal Face Face;
            internal double Width;
            internal bool Space, BreakAfter;
        }

        static bool IsLineEnd(int c) => c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029;

        /// <summary>The paragraphs of a text, split at its line ends, each
        /// as cells.</summary>
        static List<Cell[]> Paragraphs(in Request r, List<Face> faces)
        {
            var paragraphs = new List<Cell[]>();
            var cells = new List<Cell>();
            string text = r.Text ?? "";
            bool ended = false;
            for (int i = 0; i < text.Length;)
            {
                int c, length = 1;
                if (char.IsSurrogatePair(text, i)) { c = char.ConvertToUtf32(text[i], text[i + 1]); length = 2; }
                else c = char.IsSurrogate(text[i]) ? 0xFFFD : text[i];
                ended = IsLineEnd(c);
                if (ended)
                {
                    paragraphs.Add(cells.ToArray());
                    cells.Clear();
                    i += c == '\r' && i + 1 < text.Length && text[i + 1] == '\n' ? 2 : 1;
                    continue;
                }
                Face face = faces[0];
                foreach (var f in faces) if (f.Has(c)) { face = f; break; }
                cells.Add(new Cell
                {
                    CodePoint = c, Face = face, Width = face.Advance(c) * r.EmSize,
                    Space = c == ' ' || c == '\t',
                });
                i += length;
            }
            // A text that ends in a line end has no line after it: the end
            // belongs to the line before (FormattedText.cs 1009).
            if (!ended || paragraphs.Count == 0) paragraphs.Add(cells.ToArray());
            foreach (var p in paragraphs)
                for (int i = 0; i < p.Length; i++)
                {
                    int c = p[i].CodePoint;
                    bool nextSpace = i + 1 < p.Length && p[i + 1].Space;
                    bool nextDigit = i + 1 < p.Length && p[i + 1].CodePoint is >= '0' and <= '9';
                    p[i].BreakAfter = i + 1 < p.Length && !nextSpace
                        && (p[i].Space || c == 0x200B || c == 0x2010 || c == 0x2013 || (c == '-' && !nextDigit));
                }
            return paragraphs;
        }

        /// <summary>The width of cells start to end, less their trailing
        /// spaces, and with them.</summary>
        static (double Width, double WithSpaces) Measure(Cell[] p, int start, int end)
        {
            double with = 0;
            for (int i = start; i < end; i++) with += p[i].Width;
            int last = end;
            while (last > start && p[last - 1].Space) last--;
            double width = 0;
            for (int i = start; i < last; i++) width += p[i].Width;
            return (width, with);
        }

        /// <summary>Where the line from <paramref name="start"/> ends under
        /// WrapWithOverflow: after the last break that keeps it within
        /// <paramref name="max"/>, or after its first word, which then
        /// overflows it.</summary>
        static int Wrap(Cell[] p, int start, double max, out bool overflowed)
        {
            overflowed = false;
            if (max <= 0) return p.Length;
            int fit = -1;
            for (int i = start; i < p.Length; i++)
            {
                bool end = p[i].BreakAfter || i == p.Length - 1;
                if (!end) continue;
                if (Measure(p, start, i + 1).Width <= max) fit = i + 1;
                else break;
            }
            if (fit > start) return fit;
            int first = start;
            while (first < p.Length && !(p[first].BreakAfter || first == p.Length - 1)) first++;
            int stop = Math.Min(p.Length, first + 1);
            overflowed = Measure(p, start, stop).Width > max;
            return stop;
        }

        static Line LineOf(Cell[] p, int start, int end, in Request r, List<Face> faces)
        {
            var line = new Line();
            Run run = null;
            for (int i = start; i < end; i++)
            {
                if (run == null || run.Face != p[i].Face)
                {
                    run = new Run { Text = "", Face = p[i].Face };
                    line.Runs.Add(run);
                }
                run.Text += char.ConvertFromUtf32(p[i].CodePoint);
                run.Width += p[i].Width;
            }
            (line.Width, line.WidthWithSpaces) = Measure(p, start, end);
            Size(line, faces, r.EmSize);
            return line;
        }

        static void Size(Line line, List<Face> faces, double emSize)
        {
            line.Height = faces[0].LineSpacing * emSize;
            line.Baseline = faces[0].Baseline * emSize;
        }

        /// <summary>The cells start to end, cut so that they and an ellipsis
        /// fit <paramref name="max"/>: at any character, or at a word's end
        /// for WordEllipsis (TextTrailingCharacterEllipsis and
        /// TextTrailingWordEllipsis).</summary>
        static Line Collapse(Cell[] p, int start, int end, in Request r, List<Face> faces, double max)
        {
            int keep = end;
            Face face = end > start ? p[end - 1].Face : faces[0];
            const int ellipsis = 0x2026;
            if (!face.Has(ellipsis)) foreach (var f in faces) if (f.Has(ellipsis)) { face = f; break; }
            double dots = face.Advance(ellipsis) * r.EmSize;
            while (keep > start && Measure(p, start, keep).Width + dots > max) keep--;
            if (r.Trimming == TextTrimming.WordEllipsis && keep < end)
            {
                int word = keep;
                while (word > start && !p[word - 1].BreakAfter) word--;
                keep = word;
            }
            while (keep > start && p[keep - 1].Space) keep--;
            var line = LineOf(p, start, keep, r, faces);
            line.Runs.Add(new Run { Text = "\u2026", Face = face, Width = dots });
            line.Width += dots;
            line.WidthWithSpaces = line.Width;
            Size(line, faces, r.EmSize);
            return line;
        }

        /// <summary>The text laid out in lines, as FormattedText's line
        /// enumerator makes them (FormattedText.cs 960-1060): each line that
        /// fits MaxTextHeight, and where the next would not, the current one
        /// again unwrapped to its paragraph's end and cut with an
        /// ellipsis.</summary>
        internal static Layout Lay(in Request r)
        {
            var layout = new Layout { EmSize = r.EmSize, Foreground = r.Foreground };
            var faces = FacesOf(r.Family, r.Weight);
            if (faces.Count == 0 || string.IsNullOrEmpty(r.Text)) return layout;
            bool trim = r.Trimming != TextTrimming.None;
            var paragraphs = Paragraphs(r, faces);
            var spans = new List<(int P, int Start, int End, bool Overflowed)>();
            for (int pi = 0; pi < paragraphs.Count; pi++)
            {
                int start = 0;
                do
                {
                    int end = Wrap(paragraphs[pi], start, r.MaxWidth, out bool overflowed);
                    spans.Add((pi, start, end, overflowed));
                    start = end;
                }
                while (start < paragraphs[pi].Length);
            }
            var request = r;
            Line Make(int k)
            {
                var (pi, s, e, over) = spans[k];
                var p = paragraphs[pi];
                return trim && over ? Collapse(p, s, e, request, faces, request.MaxWidth) : LineOf(p, s, e, request, faces);
            }
            double total = 0;
            for (int k = 0; k < spans.Count; k++)
            {
                var line = Make(k);
                if (total + line.Height > r.MaxHeight) break;
                if (k + 1 < spans.Count && total + line.Height + Make(k + 1).Height > r.MaxHeight)
                {
                    if (trim && !spans[k].Overflowed)
                    {
                        var (pi, s, _, _) = spans[k];
                        var p = paragraphs[pi];
                        bool over = r.MaxWidth > 0 && Measure(p, s, p.Length).Width > r.MaxWidth;
                        line = over ? Collapse(p, s, p.Length, r, faces, r.MaxWidth) : LineOf(p, s, p.Length, r, faces);
                    }
                    layout.Lines.Add(line);
                    break;
                }
                layout.Lines.Add(line);
                total += line.Height;
            }
            return Finish(layout, r);
        }

        static Layout Finish(Layout layout, in Request r)
        {
            bool first = true;
            foreach (var line in layout.Lines)
            {
                layout.Height += line.Height;
                layout.Width = Math.Max(layout.Width, line.Width);
                layout.WidthWithSpaces = Math.Max(layout.WidthWithSpaces, line.WidthWithSpaces);
                if (first) { layout.Baseline = line.Baseline; first = false; }
                line.Start = r.MaxWidth <= 0 ? 0 : r.Alignment switch
                {
                    TextAlignment.Center => (r.MaxWidth - line.Width) / 2,
                    TextAlignment.Right => r.MaxWidth - line.Width,
                    _ => 0,
                };
            }
            return layout;
        }

        /// <summary>The widest word, which no line can be narrower than
        /// (TextFormatter.FormatMinMaxParagraphWidth, FormattedText.cs
        /// 1510-1525).</summary>
        internal static double MinWidth(in Request r)
        {
            var faces = FacesOf(r.Family, r.Weight);
            if (faces.Count == 0 || string.IsNullOrEmpty(r.Text)) return 0;
            double widest = 0;
            foreach (var p in Paragraphs(r, faces))
            {
                int start = 0;
                for (int i = 0; i < p.Length; i++)
                {
                    if (!(p[i].BreakAfter || i == p.Length - 1)) continue;
                    widest = Math.Max(widest, Measure(p, start, i + 1).Width);
                    start = i + 1;
                }
            }
            return widest;
        }

        /// <summary>Draws a layout with its first line's top at
        /// <paramref name="at"/>, as FormattedText.Draw draws its lines
        /// (FormattedText.cs 1735-1770).</summary>
        internal static void Draw(SKCanvas canvas, Layout layout, Point at)
        {
            if (layout == null || layout.Lines.Count == 0 || layout.Foreground is not SolidColorBrush solid) return;
            using var paint = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Fill, Color = BoxPictures.ColorOf(solid) };
            double grown = layout.EmSize / 50;
            using var edge = new SKPaint { Style = SKPaintStyle.Stroke, StrokeWidth = (float)grown, StrokeJoin = SKStrokeJoin.Miter };
            double y = at.Y;
            foreach (var line in layout.Lines)
            {
                double x = at.X + line.Start, baseline = OnPixel(canvas, y + line.Baseline);
                foreach (var run in line.Runs)
                {
                    using var font = new SKFont(run.Face.Typeface, (float)layout.EmSize) { Hinting = SKFontHinting.None, LinearMetrics = true };
                    if (!run.Face.Embolden)
                    {
                        using var text = font.GetTextPath(run.Text, new SKPoint((float)x, (float)baseline));
                        if (text != null) canvas.DrawPath(text, paint);
                    }
                    else
                    {
                        // The stroke adds half of the growth on every side,
                        // and the glyph moves by that half right and up.
                        double left = x + grown / 2;
                        foreach (var rune in run.Text.EnumerateRunes())
                        {
                            using var glyph = font.GetTextPath(rune.ToString(), new SKPoint((float)left, (float)(baseline - grown / 2)));
                            left += run.Face.Advance(rune.Value) * layout.EmSize;
                            if (glyph == null || glyph.IsEmpty) continue;
                            using var outline = edge.GetFillPath(glyph);
                            using var bold = outline?.Op(glyph, SKPathOp.Union);
                            canvas.DrawPath(bold ?? glyph, paint);
                        }
                    }
                    x += run.Width;
                }
                y += line.Height;
            }
        }

        // The height of a baseline moved to the nearest whole pixel of the
        // picture drawn to, unless the canvas is turned.
        static double OnPixel(SKCanvas canvas, double y)
        {
            var m = canvas.TotalMatrix;
            if (m.SkewX != 0 || m.SkewY != 0 || m.ScaleY == 0) return y;
            return (Math.Round(y * m.ScaleY + m.TransY, MidpointRounding.AwayFromZero) - m.TransY) / m.ScaleY;
        }
    }
}
