// The letters of a FormattedText as one geometry, for FormattedText's
// BuildGeometry. PadForge draws words that way where a part of a picture is
// drawn again by itself, so that the new part fits the old one.
using System.Text;
using System.Windows;
using System.Windows.Media;
using SkiaSharp;

namespace BoxModel
{
    static partial class BoxText
    {
        /// <summary>The outline of a layout's letters with its first line's top
        /// at <paramref name="at"/>: the shapes Draw draws, but with no line
        /// moved to a whole pixel, as WPF moves none in a geometry.</summary>
        internal static PathGeometry OutlineOf(Layout layout, Point at)
        {
            using var all = new SKPathBuilder { FillType = SKPathFillType.Winding };
            double grown = layout.EmSize / 50, y = at.Y;
            using var edge = new SKPaint { Style = SKPaintStyle.Stroke, StrokeWidth = (float)grown, StrokeJoin = SKStrokeJoin.Miter };
            foreach (var line in layout.Lines)
            {
                double x = at.X + line.Start + line.Lead, baseline = y + line.Baseline;
                foreach (var run in line.Runs)
                {
                    using var font = new SKFont(run.Face.Typeface, (float)layout.EmSize) { Hinting = SKFontHinting.None, LinearMetrics = true };
                    bool thick = run.Face.Embolden || (run.Glyphs != null && run.Face.Thicken);
                    void Add(SKPath letter, double left, double foot)
                    {
                        if (letter == null || letter.IsEmpty) return;
                        if (!thick)
                        {
                            all.AddPath(letter, (float)left, (float)foot, SKPathAddMode.Append);
                            return;
                        }
                        // The stroke adds half of the growth on every side, and
                        // the letter moves by that half right and up.
                        using var outline = edge.GetFillPath(letter);
                        using var union = outline?.Op(letter, SKPathOp.Union);
                        using var bold = (union ?? letter).ToWinding();
                        all.AddPath(bold ?? letter, (float)(left + grown / 2), (float)(foot - grown / 2), SKPathAddMode.Append);
                    }
                    if (run.Glyphs != null)
                        foreach (var g in run.Glyphs)
                        {
                            using var letter = font.GetGlyphPath(g.Id);
                            Add(letter, x + g.X * layout.EmSize, baseline - g.Y * layout.EmSize);
                        }
                    else if (!thick)
                    {
                        using var letters = font.GetTextPath(run.Text, new SKPoint(0, 0));
                        Add(letters, x, baseline);
                    }
                    else
                    {
                        double left = x;
                        foreach (var rune in run.Text.EnumerateRunes())
                        {
                            using var letter = font.GetTextPath(rune.ToString(), new SKPoint(0, 0));
                            Add(letter, left, baseline);
                            left += run.Face.Advance(rune.Value) * layout.EmSize;
                        }
                    }
                    x += run.Width;
                }
                y += line.Height;
            }
            using var whole = all.Detach();
            return new PathGeometry { Data = whole.ToSvgPathData(), FillRule = FillRule.Nonzero };
        }
    }
}
