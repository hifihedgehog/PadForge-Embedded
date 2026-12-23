// WPF's geometry as Skia's paths, for the shapes PadForge draws with
// DrawGeometry and measures with Bounds, GetRenderBounds and
// GetWidenedPathGeometry: the crosshairs (CrosshairShape).
using System;
using System.Linq;
using System.Windows;
using System.Windows.Media;
using SkiaSharp;

namespace BoxModel
{
    /// <summary>What WPF works out from a geometry. Every number is in the
    /// geometry's own units.</summary>
    internal static class BoxGeometry
    {
        /// <summary>The geometry's outline under its transform. The caller
        /// disposes it. A geometry the box knows no shape for gives an empty
        /// path.</summary>
        internal static SKPath PathOf(Geometry geometry)
        {
            using var builder = new SKPathBuilder();
            SKPath path;
            switch (geometry)
            {
                case RectangleGeometry rect when !rect.Rect.IsEmpty:
                {
                    var r = SKRect.Create((float)rect.Rect.X, (float)rect.Rect.Y, (float)rect.Rect.Width, (float)rect.Rect.Height);
                    if (rect.RadiusX > 0 && rect.RadiusY > 0) builder.AddRoundRect(r, (float)rect.RadiusX, (float)rect.RadiusY, SKPathDirection.Clockwise);
                    else builder.AddRect(r, SKPathDirection.Clockwise);
                    path = builder.Detach();
                    break;
                }
                case EllipseGeometry ellipse:
                    builder.AddOval(SKRect.Create((float)(ellipse.Center.X - ellipse.RadiusX), (float)(ellipse.Center.Y - ellipse.RadiusY),
                        (float)(ellipse.RadiusX * 2), (float)(ellipse.RadiusY * 2)), SKPathDirection.Clockwise);
                    path = builder.Detach();
                    break;
                case LineGeometry line:
                    builder.MoveTo(P(line.StartPoint));
                    builder.LineTo(P(line.EndPoint));
                    path = builder.Detach();
                    break;
                case PathGeometry { Data: { } data } drawn:
                    path = Parsed(data, drawn.FillRule);
                    break;
                case PathGeometry figures:
                    builder.FillType = Fill(figures.FillRule);
                    foreach (var figure in figures.Figures)
                    {
                        builder.MoveTo(P(figure.StartPoint));
                        foreach (var line in figure.Segments.OfType<LineSegment>()) builder.LineTo(P(line.Point));
                        if (figure.IsClosed) builder.Close();
                    }
                    path = builder.Detach();
                    break;
                case GeometryGroup group:
                    builder.FillType = Fill(group.FillRule);
                    foreach (var child in group.Children)
                    {
                        using var part = PathOf(child);
                        builder.AddPath(part, SKPathAddMode.Append);
                    }
                    path = builder.Detach();
                    break;
                default:
                    return new SKPath();
            }
            if (geometry.Transform != null) path.Transform(BoxPictures.MatrixOf(geometry.Transform));
            return path;
        }

        /// <summary>WPF's path language is SVG's, with the fill rule before it:
        /// F0, which is the usual one, or F1.</summary>
        private static SKPath Parsed(string data, FillRule rule)
        {
            data = data.Trim();
            if (data.Length > 1 && data[0] is 'F' or 'f' && data[1] is '0' or '1')
            {
                rule = data[1] == '1' ? FillRule.Nonzero : FillRule.EvenOdd;
                data = data[2..];
            }
            using var read = SKPath.ParseSvgPathData(data);
            if (read == null) return new SKPath();
            using var builder = new SKPathBuilder(read) { FillType = Fill(rule) };
            return builder.Detach();
        }

        private static SKPoint P(Point p) => new((float)p.X, (float)p.Y);

        private static SKPathFillType Fill(FillRule rule) => rule == FillRule.Nonzero ? SKPathFillType.Winding : SKPathFillType.EvenOdd;

        /// <summary>The smallest upright rectangle around the outline,
        /// WPF's Bounds.</summary>
        internal static Rect BoundsOf(Geometry geometry)
        {
            using var path = PathOf(geometry);
            return Around(path);
        }

        private static Rect Around(SKPath path)
        {
            if (path.IsEmpty) return Rect.Empty;
            var r = path.TightBounds;
            return new Rect(r.Left, r.Top, r.Width, r.Height);
        }

        /// <summary>The rectangle around the shape filled and drawn round with
        /// a pen.</summary>
        internal static Rect RenderBoundsOf(Geometry geometry, Pen pen)
        {
            using var path = PathOf(geometry);
            var all = Around(path);
            using var line = Along(path, pen);
            if (line != null) all.Union(Around(line));
            return all;
        }

        /// <summary>What a pen along the outline covers, as a shape of its own.
        /// It is kept as path data, so nothing of Skia's has to be given
        /// back.</summary>
        internal static PathGeometry WidenedOf(Geometry geometry, Pen pen)
        {
            using var path = PathOf(geometry);
            using var line = Along(path, pen);
            return line == null ? new PathGeometry() : new PathGeometry { Data = line.ToSvgPathData(), FillRule = FillRule.Nonzero };
        }

        /// <summary>The pen's line as a filled path, or null for a pen that
        /// draws none. A curve keeps to a hundredth of a unit, which is far
        /// less than a pixel at the sizes PadForge draws.</summary>
        private static SKPath Along(SKPath path, Pen pen)
        {
            using var paint = BoxPictures.Stroke(pen);
            if (paint == null || path.IsEmpty) return null;
            return paint.GetFillPath(path, 100f);
        }
    }
}
