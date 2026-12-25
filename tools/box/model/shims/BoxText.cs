// The box's text (FormattedText and DrawingContext.DrawText in
// shims/WpfShims.cs): FormattedText's lines, measured and drawn over
// SkiaSharp. PadForge draws text on the device screens: the keyboard
// screens (KeyboardScreenRenderer.FitText and RenderText,
// KeyboardScreenRenderer.cs 25-103), the VMU (DreamcastScreenService.cs
// 606-631 at 87cb34a07) and the Flydigi screen (FlydigiScreenPictures.cs 122-139), which
// fit their text with FitText, and the keyboards' boot screen word
// (KeyboardScreenService.cs 1350-1365).
//
// How it compares with WPF:
//
// Faces. Segoe UI is a Windows font the box cannot ship. Its family names
// draw in Selawik, the open font Microsoft published as Segoe UI's
// replacement (github.com/microsoft/Selawik, release 1.01, SIL Open Font
// License 1.1), from fonts/selawkb.ttf at every weight. A text that names
// Selawik itself, as the box's own display does (screen/ScreenPainter.cs),
// draws in fonts/selawk.ttf below semi-bold. Selawik Bold's
// advance widths and Windows line metrics equal Segoe UI Bold's (checked
// against Windows' segoeuib.ttf 5.72 for the digits, the colon, the space,
// the period and the letters of PadForge, ABCWMmw), so a text PadForge fits
// takes the size, the lines and the width it takes on Windows. The glyphs
// differ in shape, Selawik has no kerning to match Segoe UI's, and it holds
// Latin alone (352 glyphs), so other scripts draw in Debian's fonts, where
// Windows falls back to its own (BoxTextFallback.cs). An emoji a user picked
// as an icon (TextFaces.Emoji) draws in Noto Emoji, whose outlines take the
// text's color as WPF's do, on Selawik's line, whose measures are Segoe UI
// Emoji's (fonts/NotoEmoji-Regular.ttf, version 3.006). Aurebesh draws in
// PadForge's own Aurebesh.ttf (fonts/Aurebesh.ttf). A character a face lacks
// falls to the family's next face, as WPF falls through a family list, and
// then to those fonts. Aurebesh has no bold face, so WPF simulates one: each
// glyph with an outline advances a fiftieth of an em further, 20 of
// Aurebesh's 1024 units on Windows (measured against WPF with corecheck's
// text samples. Wine's DirectWrite, dlls/dwrite/freetype.c 227-232, adds it
// to outlined glyphs alone and rounds it up to 21). The box takes those
// advances and widens each outline as DirectWrite does. Measured in WPF at
// 1024 pixels an em, the left and bottom edges of a glyph stay and it grows
// by that fiftieth to the right and upward.
//
// Lines, as FormattedText lays them out (FormattedText.cs 960-1060 and
// 1342-1358): WrapWithOverflow at MaxTextWidth, or no wrapping when it is
// 0, with breaks after spaces, at line ends and where Unicode's pair table
// has them (BoxTextFallback.cs). A word wider than its line overflows it and
// the line is cut with an ellipsis. A line whose next line would pass
// MaxTextHeight takes the rest of its paragraph unwrapped and is cut with an
// ellipsis, and a first line taller than MaxTextHeight leaves nothing. With
// Trimming None WPF breaks a long word (TextWrapping.Wrap), where the box
// keeps it whole.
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
// when MaxTextWidth is 0, a case PadForge's screens do not draw. A paragraph
// runs left to right whatever the flow direction, with its Hebrew and Arabic
// words turned (BoxTextFallback.cs).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows;
using System.Windows.Media;
using SkiaSharp;

namespace BoxModel
{
    static partial class BoxText
    {
        /// <summary>A font file the box ships or a Debian package brings,
        /// with the metrics WPF lays text out by, in ems.</summary>
        internal sealed class Face
        {
            internal SKTypeface Typeface;
            internal string Path;
            internal int UnitsPerEm;
            internal double Baseline, LineSpacing;
            /// <summary>Drawn as a simulated bold, its advances widened
            /// too (Embolden) or left as they are (Thicken).</summary>
            internal bool Embolden, Thicken;
            /// <summary>A regular face, whose text takes the regular files of the
            /// other scripts' fonts too.</summary>
            internal bool Light;
            internal Face Plain;
            readonly Dictionary<int, double> _advances = new();
            SKFont _measure;
            HarfBuzzSharp.Font _shaper;

            // The font advances are measured with: the em's own size,
            // unhinted. Callers hold the lock on _advances.
            SKFont Measure() => _measure ??= new SKFont(Typeface, UnitsPerEm) { LinearMetrics = true, Hinting = SKFontHinting.None, Subpixel = true };

            internal bool Has(int codePoint)
            {
                lock (_advances) return Measure().ContainsGlyph(codePoint);
            }

            /// <summary>Whether the face draws a whole cluster, a base with
            /// its marks, as it is spelled or composed. A joiner or another
            /// character that is never seen needs no glyph.</summary>
            internal bool HasAll(string cluster)
            {
                if (HasEach(cluster)) return true;
                if (cluster.Length == 1) return false;
                string composed;
                try { composed = cluster.Normalize(NormalizationForm.FormC); }
                catch (ArgumentException) { return false; }
                return composed != cluster && HasEach(composed);
            }

            bool HasEach(string text)
            {
                foreach (var rune in text.EnumerateRunes())
                    if (!IsUnseen(rune.Value) && !Has(rune.Value)) return false;
                return true;
            }

            /// <summary>Shapes what a buffer holds, in font units.</summary>
            internal void ShapeInto(HarfBuzzSharp.Buffer buffer)
            {
                lock (_advances)
                {
                    if (_shaper == null)
                    {
                        using var blob = HarfBuzzSharp.Blob.FromFile(Path);
                        using var face = new HarfBuzzSharp.Face(blob, 0);
                        var shaper = new HarfBuzzSharp.Font(face);
                        shaper.SetFunctionsOpenType();
                        shaper.SetScale(UnitsPerEm, UnitsPerEm);
                        _shaper = shaper;
                    }
                    _shaper.Shape(buffer);
                }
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
                Typeface = Typeface, Path = Path, UnitsPerEm = UnitsPerEm, Baseline = Baseline, LineSpacing = LineSpacing,
                Embolden = true, Plain = this,
            };
        }

        static readonly object Gate = new();
        static bool _loaded, _warned;
        static Face _selawik, _selawikRegular, _aurebesh, _aurebeshBold, _emoji;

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
                _selawikRegular = Load("selawk.ttf");
                if (_selawikRegular != null) _selawikRegular.Light = true;
                else _selawikRegular = _selawik;
                _aurebesh = Load("Aurebesh.ttf");
                _aurebeshBold = _aurebesh?.Bold();
                _emoji = Load("NotoEmoji-Regular.ttf");
                if (_selawik == null && !_warned)
                {
                    _warned = true;
                    Console.Error.WriteLine("text: fonts/selawkb.ttf did not load from " + Folder + ", so the box draws no text");
                }
            }
        }

        static ushort U16(byte[] t, int at) => (ushort)(t[at] << 8 | t[at + 1]);
        static short S16(byte[] t, int at) => (short)U16(t, at);

        static Face Load(string file) => LoadFile(Path.Combine(Folder, file));

        static Face LoadFile(string path)
        {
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
                Typeface = typeface, Path = path, UnitsPerEm = upm,
                Baseline = (ascent + gap * 0.5) / upm, LineSpacing = (double)(ascent + descent + gap) / upm,
            };
        }

        /// <summary>The faces a family list draws in, in its order: Segoe
        /// UI's names in Selawik Bold, "./#Aurebesh" in Aurebesh, Selawik in
        /// its own two faces, Noto Sans in its two, and Selawik Bold where the
        /// list names no face the box has.</summary>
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
                else if (name.Equals("Selawik", StringComparison.OrdinalIgnoreCase)) face = bold ? _selawik : _selawikRegular;
                else if (name.Equals("Noto Sans", StringComparison.OrdinalIgnoreCase)) face = Fallback(ScriptFonts["Latn"], light: !bold);
                if (face != null && !faces.Contains(face)) faces.Add(face);
                if (name.Equals("Segoe UI Emoji", StringComparison.OrdinalIgnoreCase) && _emoji != null) faces.Add(_emoji);
            }
            if (faces.Count == 0) faces.Add(_selawik);
            return faces;
        }

        /// <summary>A stretch of a line in one face: a text whose glyphs
        /// are taken one by one, or glyphs HarfBuzz placed.</summary>
        internal sealed class Run
        {
            internal string Text;
            internal List<Glyph> Glyphs;
            internal Face Face;
            internal double Width;
        }

        internal sealed class Line
        {
            internal readonly List<Run> Runs = new();
            /// <summary>Lead is how far the first run starts before the
            /// line, for a right-to-left line whose trailing space hangs at
            /// its left.</summary>
            internal double Width, WidthWithSpaces, Height, Baseline, Start, Lead;
            /// <summary>It ends in an ellipsis, since there was no room for all of
            /// it.</summary>
            internal bool Cut;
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
            internal CultureInfo Culture;
            internal FontFamily Family;
            internal FontWeight Weight;
            internal double EmSize, MaxWidth, MaxHeight;
            internal TextAlignment Alignment;
            internal TextTrimming Trimming;
            internal Brush Foreground;
            /// <summary>The digits stay 0 to 9 in every language, since the text
            /// holds an address or a code that somebody types elsewhere.</summary>
            internal bool KeepDigits;
            /// <summary>A line may break between two words of Thai, Lao, Khmer
            /// and Burmese, which are written without spaces. WPF breaks them at
            /// spaces alone.</summary>
            internal bool FindWords;
            /// <summary>A text with a letter that runs from right to left is a
            /// paragraph in that direction: its first word stands at the right.
            /// PadForge's screens ask WPF for the other direction in every
            /// language.</summary>
            internal bool ByLetters;
            internal readonly bool RightToLeft => ByLetters && HasRightToLeft(Text);
        }

        // One character of the text, or in a shaped paragraph one cluster, a
        // base with its marks: its code point, its face, its width in ems,
        // its class for line breaks and what may follow it. A
        // shaped paragraph adds where the cluster stands in the text, its
        // script and bidirectional level, whether HarfBuzz draws it, and
        // whether it has no glyph of its own, joined to the one before it.
        struct Cell
        {
            internal int CodePoint, At, Length, Class;
            internal Face Face;
            internal double Width;
            internal bool Space, BreakAfter, Shaped, Joined;
            internal string Script;
            internal byte Level;
        }

        /// <summary>A text between two line ends, as cells: Source as it
        /// was given and Text with its digits as they are drawn. Shaped says
        /// whether its lines go through HarfBuzz (BoxTextFallback.cs),
        /// Arabic whether the letter before it is an Arabic one, and Anew
        /// whether each line has to be read as if it began the
        /// paragraph. Rests holds what was read so, by where it begins in
        /// Source.</summary>
        sealed class Paragraph
        {
            internal string Source, Text;
            internal Cell[] Cells;
            internal bool Shaped, Arabic, Anew;
            internal Dictionary<int, Paragraph> Rests;
        }

        static bool IsLineEnd(int c) => c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029;

        /// <summary>The most characters of a paragraph and of a text that are
        /// laid out, which is more than anybody reads on one screen. A name or a
        /// label from somebody's profile can be as long as the file, and a
        /// menu's labels are laid out on the thread that every page waits
        /// for.</summary>
        const int MostOfParagraph = 4_000, MostOfText = 100_000;

        /// <summary>The longest text whose lines are each read as if they began
        /// their paragraph. That takes a time that grows with the square of the
        /// length, so the lines of a longer text stay as they were read with the
        /// whole.</summary>
        const int MostReadAnew = 300;

        /// <summary>The paragraphs of a text and what else they depend on.
        /// PadForge asks for a text's lengths at one size after another to find
        /// the largest that fits a screen (KeyboardScreenRenderer.cs 66-103), and
        /// the paragraphs are the same at each. So every thread keeps those of its
        /// last text, when that is no longer than MostKept.</summary>
        sealed record LastText(string Text, string Culture, List<Face> Faces, bool Shaping, bool KeepDigits, bool FindWords, bool ByLetters, List<Paragraph> Paragraphs);

        const int MostKept = 1_000;

        [ThreadStatic] static LastText _last;

        static List<Paragraph> ParagraphsOf(in Request r, List<Face> faces, double most = double.MaxValue)
        {
            if (r.Text.Length > MostKept) return Paragraphs(r, faces, most);
            string culture = (r.Culture ?? CultureInfo.InvariantCulture).Name;
            bool shaping = _shaping;
            var last = _last;
            if (last == null || last.Text != r.Text || last.Culture != culture || last.Shaping != shaping || last.KeepDigits != r.KeepDigits || last.FindWords != r.FindWords
                || last.ByLetters != r.ByLetters || !last.Faces.SequenceEqual(faces))
                _last = last = new(r.Text, culture, faces, shaping, r.KeepDigits, r.FindWords, r.ByLetters, Paragraphs(r, faces));
            return last.Paragraphs;
        }

        /// <summary>The paragraphs of a text, split at its line ends, each
        /// as cells.</summary>
        /// <param name="most">How many lines there is room for. The paragraphs
        /// after them are left out.</param>
        static List<Paragraph> Paragraphs(in Request r, List<Face> faces, double most = double.MaxValue)
        {
            var paragraphs = new List<Paragraph>();
            string text = r.Text ?? "";
            text = text[..Whole(text, 0, MostOfText)];
            int from = 0;
            for (int i = 0; i < text.Length && paragraphs.Count <= most; i++)
            {
                if (!IsLineEnd(text[i])) continue;
                paragraphs.Add(ParagraphOf(text.Substring(from, Math.Min(i - from, Whole(text, from, MostOfParagraph))), r, faces));
                if (text[i] == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
                from = i + 1;
            }
            // A text that ends in a line end has no line after it: the end
            // belongs to the line before (FormattedText.cs 1009).
            if (from < text.Length || paragraphs.Count == 0)
                paragraphs.Add(ParagraphOf(text.Substring(from, Whole(text, from, MostOfParagraph)), r, faces));
            return paragraphs;
        }

        /// <summary>How much of a text to take from a place on, with no pair of
        /// characters cut in two.</summary>
        internal static int Whole(string text, int from, int most)
        {
            int length = Math.Min(text.Length - from, most);
            return length > 0 && from + length < text.Length && char.IsSurrogatePair(text, from + length - 1) ? length - 1 : length;
        }

        static Paragraph ParagraphOf(string source, in Request r, List<Face> faces, bool arabic = false)
        {
            var culture = r.Culture ?? CultureInfo.InvariantCulture;
            string text = _shaping && !r.KeepDigits ? WithDigits(source, culture, arabic) : source;
            var paragraph = new Paragraph { Source = source, Text = text, Arabic = arabic, Anew = text != source };
            Cell[] p = null;
            if (NeedsShaping(text, faces) && ShapedCells(source, text, faces, culture, r.RightToLeft) is Cell[] shaped)
            {
                p = (Cell[])shaped.Clone();
                foreach (var cell in p) paragraph.Anew |= cell.Level != 0;
                paragraph.Shaped = true;
            }
            else
            {
                if (!_shaping) { paragraph.Text = text = source; paragraph.Anew = false; }
                var cells = new List<Cell>();
                for (int i = 0; i < text.Length;)
                {
                    int c, length = 1;
                    if (char.IsSurrogatePair(text, i)) { c = char.ConvertToUtf32(text[i], text[i + 1]); length = 2; }
                    else c = char.IsSurrogate(text[i]) ? 0xFFFD : text[i];
                    Face face = faces[0];
                    foreach (var f in faces) if (f.Has(c)) { face = f; break; }
                    cells.Add(new Cell
                    {
                        CodePoint = c, Face = face, Width = face.Advance(c),
                        Space = c == ' ' || c == '\t', Class = BreakClass(c),
                    });
                    i += length;
                }
                p = cells.ToArray();
            }
            for (int i = 0; i + 1 < p.Length; i++)
                p[i].BreakAfter = !p[i + 1].Space && (p[i].Space || MayBreak(p[i].Class, p[i + 1].Class));
            if (r.FindWords && paragraph.Shaped) BreakBetweenWords(text, p, culture);
            paragraph.Cells = p;
            return paragraph;
        }

        /// <summary>The width of cells start to end at a size, less their
        /// trailing spaces, and with them.</summary>
        static (double Width, double WithSpaces) Measure(Cell[] p, int start, int end, double emSize)
        {
            double with = 0;
            for (int i = start; i < end; i++) with += p[i].Width * emSize;
            int last = end;
            while (last > start && p[last - 1].Space) last--;
            double width = 0;
            for (int i = start; i < last; i++) width += p[i].Width * emSize;
            return (width, with);
        }

        /// <summary>Where the line from <paramref name="start"/> ends under
        /// WrapWithOverflow: after the last break that keeps it within
        /// <paramref name="max"/>, or after its first word, which then
        /// overflows it.</summary>
        static int Wrap(Cell[] p, int start, double max, double emSize, out bool overflowed)
        {
            overflowed = false;
            if (max <= 0) return p.Length;
            int fit = -1;
            // The width up to each cell as Measure gives it, in one pass.
            double all = 0, width = 0;
            for (int i = start; i < p.Length; i++)
            {
                all += p[i].Width * emSize;
                if (!p[i].Space) width = all;
                bool end = p[i].BreakAfter || i == p.Length - 1;
                if (!end) continue;
                if (width <= max) fit = i + 1;
                else break;
            }
            if (fit > start) return fit;
            int first = start;
            while (first < p.Length && !(p[first].BreakAfter || first == p.Length - 1)) first++;
            int stop = Math.Min(p.Length, first + 1);
            overflowed = Measure(p, start, stop, emSize).Width > max;
            return stop;
        }

        static Line LineOf(Paragraph paragraph, int start, int end, in Request r, List<Face> faces)
        {
            if (paragraph.Shaped) return ShapedLine(paragraph, start, end, r, faces);
            var p = paragraph.Cells;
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
                run.Width += p[i].Width * r.EmSize;
            }
            (line.Width, line.WidthWithSpaces) = Measure(p, start, end, r.EmSize);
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
        /// TextTrailingWordEllipsis). The ellipsis comes last, at the right,
        /// from the family's faces.</summary>
        static Line Collapse(Paragraph paragraph, int start, int end, in Request r, List<Face> faces, double max)
        {
            var p = paragraph.Cells;
            Face face = end > start && !p[end - 1].Shaped ? p[end - 1].Face : faces[0];
            const int ellipsis = 0x2026;
            if (!face.Has(ellipsis)) foreach (var f in faces) if (f.Has(ellipsis)) { face = f; break; }
            double dots = face.Advance(ellipsis) * r.EmSize;
            // As many cells as leave room for the ellipsis. The spaces after
            // the last word take none.
            int keep = start;
            double all = 0;
            for (int i = start; i < end; i++)
            {
                all += p[i].Width * r.EmSize;
                if (!p[i].Space && all + dots > max) break;
                keep = i + 1;
            }
            if (r.Trimming == TextTrimming.WordEllipsis && keep < end)
            {
                int word = keep;
                while (word > start && !p[word - 1].BreakAfter) word--;
                keep = word;
            }
            // A cut between two letters drawn as one goes before both, and a
            // letter that now ends its word may take a wider shape.
            Line line;
            while (true)
            {
                while (keep > start && (p[keep - 1].Space || (keep < end && p[keep].Joined))) keep--;
                line = LineOf(paragraph, start, keep, r, faces);
                if (!paragraph.Shaped || line.Width + dots <= max || keep == start) break;
                keep--;
            }
            line.Runs.Insert(r.RightToLeft ? 0 : line.Runs.Count, new Run { Text = "\u2026", Face = face, Width = dots });
            line.Cut = true;
            line.Width += dots;
            line.WidthWithSpaces = line.Width;
            Size(line, faces, r.EmSize);
            return line;
        }

        /// <summary>Where each line of a text begins and ends.</summary>
        static List<(Paragraph P, int Start, int End, bool Overflowed)> Spans(in Request r, List<Face> faces)
        {
            var spans = new List<(Paragraph P, int Start, int End, bool Overflowed)>();
            // Every line has the first face's height. Two lines more than there
            // is room for say that the text goes on, and the rest is not read.
            double most = r.MaxHeight / (faces[0].LineSpacing * r.EmSize) + 2;
            foreach (var paragraph in ParagraphsOf(r, faces, most))
            {
                var p = paragraph;
                int start = 0, from = 0;
                do
                {
                    int end = Wrap(p.Cells, start, r.MaxWidth, r.EmSize, out bool overflowed);
                    spans.Add((p, start, end, overflowed));
                    start = end;
                    if (!p.Anew || start == p.Cells.Length || r.Text.Length > MostReadAnew) continue;
                    from += p.Cells[start].At;
                    p = Rest(paragraph, from, r, faces);
                    start = 0;
                }
                while (start < p.Cells.Length && spans.Count <= most);
                if (spans.Count > most) break;
            }
            return spans;
        }

        /// <summary>The height that Lay gives a text, without its lines, since
        /// each of them goes through HarfBuzz again.</summary>
        internal static double HeightOf(in Request r)
        {
            var faces = FacesOf(r.Family, r.Weight);
            if (faces.Count == 0 || string.IsNullOrEmpty(r.Text)) return 0;
            double line = faces[0].LineSpacing * r.EmSize, height = 0;
            for (int left = Spans(r, faces).Count; left > 0 && height + line <= r.MaxHeight; left--) height += line;
            return height;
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
            var spans = Spans(r, faces);
            var request = r;
            Line Make(int k)
            {
                var (p, s, e, over) = spans[k];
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
                        var (p, s, _, _) = spans[k];
                        bool over = r.MaxWidth > 0 && Measure(p.Cells, s, p.Cells.Length, r.EmSize).Width > r.MaxWidth;
                        line = over ? Collapse(p, s, p.Cells.Length, r, faces, r.MaxWidth) : LineOf(p, s, p.Cells.Length, r, faces);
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
            foreach (var paragraph in ParagraphsOf(r, faces))
            {
                var p = paragraph.Cells;
                int start = 0;
                for (int i = 0; i < p.Length; i++)
                {
                    if (!(p[i].BreakAfter || i == p.Length - 1)) continue;
                    widest = Math.Max(widest, Measure(p, start, i + 1, r.EmSize).Width);
                    start = i + 1;
                }
            }
            return widest;
        }

        /// <summary>The most glyphs of a text that are made bold where their
        /// font has no bold of its own. That takes longer than all the rest, a
        /// quarter of a millisecond for a Chinese character on a fast PC. The
        /// letters of a longer text are a few pixels high.</summary>
        const int MostBold = 300;

        /// <summary>Draws a layout with its first line's top at
        /// <paramref name="at"/>, as FormattedText.Draw draws its lines
        /// (FormattedText.cs 1735-1770).</summary>
        internal static void Draw(SKCanvas canvas, Layout layout, Point at)
        {
            if (layout == null || layout.Lines.Count == 0 || layout.Foreground is not SolidColorBrush solid) return;
            using var paint = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Fill, Color = BoxPictures.ColorOf(solid) };
            double grown = layout.EmSize / 50;
            using var edge = new SKPaint { Style = SKPaintStyle.Stroke, StrokeWidth = (float)grown, StrokeJoin = SKStrokeJoin.Miter };
            var around = layout.Lines.Sum(line => line.Runs.Sum(run => run.Glyphs?.Count ?? (run.Face.Embolden ? run.Text.Length : 0))) <= MostBold ? edge : null;
            double y = at.Y;
            foreach (var line in layout.Lines)
            {
                double x = at.X + line.Start + line.Lead, baseline = OnPixel(canvas, y + line.Baseline);
                foreach (var run in line.Runs)
                {
                    using var font = new SKFont(run.Face.Typeface, (float)layout.EmSize) { Hinting = SKFontHinting.None, LinearMetrics = true };
                    if (run.Glyphs != null) DrawGlyphs(canvas, font, run, x, baseline, layout.EmSize, paint, around, grown);
                    else if (!run.Face.Embolden)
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
                            if (around == null) { canvas.DrawPath(glyph, paint); continue; }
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
