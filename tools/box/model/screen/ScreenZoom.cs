// What the display hardware shows larger of a PC's picture. The picture goes from
// the decoder to the display with no copy, so nothing here touches a pixel: it
// works out rectangles, and BoxScreen.cs hands them to the hardware.
//
// - All of the picture larger is the same picture at a larger place, most of
//   which lies beyond the display.
// - A lens is a part of the same picture once more, on a layer of its own over
//   it. A layer is a rectangle, and the hardware has no mask for a round one. A
//   round lens is therefore made of several rectangles in steps along its edge.
//   The ring that the drawing lays over the edge covers the steps, and where it
//   is too narrow for them it stands in a dark rim that does (Rim).
using System;
using System.Collections.Generic;

namespace BoxModel;

/// <summary>A part of the picture in the pixels of a drawing, which it need not
/// meet.</summary>
internal readonly record struct ScreenPart(double X, double Y, double Width, double Height);

/// <summary>What is shown larger, in the pixels of a drawing. The default is
/// nothing.</summary>
/// <param name="Whole">The place of the whole picture in place of its own, or
/// nothing.</param>
/// <param name="From">What the lens shows, where it lies in the picture that is
/// not enlarged.</param>
/// <param name="To">The lens, or nothing without one.</param>
/// <param name="Round">It is a circle, or an ellipse where the picture is not
/// high enough for one.</param>
/// <param name="Ring">How many pixels the ring reaches outward from a round
/// lens's edge. It covers one more inside. 0 without a ring.</param>
internal readonly record struct ScreenZoom(ScreenRect Whole, ScreenPart From, ScreenRect To, bool Round, int Ring);

/// <summary>One layer of the lens.</summary>
/// <param name="From">In 1/65536 of a pixel of the picture.</param>
/// <param name="To">In the display's pixels.</param>
internal readonly record struct LensPart(ScreenRect From, ScreenRect To);

internal static class ScreenLens
{
    /// <summary>The most layers a lens takes, which is what a Raspberry Pi 4 has
    /// beside the picture's and the drawing's. A Raspberry Pi 5 has two fewer, and
    /// boxdisp_lenses says so.</summary>
    internal const int MostParts = 15;

    /// <summary>What a Raspberry Pi 5 has.</summary>
    private const int FewestParts = MostParts - 2;

    /// <summary>The most pixels of the picture's width that all parts may have
    /// together. The scaler keeps lines of each layer in a memory for 15,360
    /// pixels of width in all (vc4_plane.c, vc4_lbm_size, and vc4_hvs.c). The
    /// picture and a scaled drawing take 1,920 each, and a lens that changes its
    /// size needs its new share before the old one is free. A Raspberry Pi 5 has
    /// room for 16,384 and counts a scaled drawing twice. The largest lenses do
    /// not fit there beside such a drawing while they change their size, so
    /// boxdisp_commit takes the old one off first.</summary>
    internal const int MostWidth = 5500;

    /// <summary>The kernel refuses a part of less than two whole pixels, the size
    /// of one color sample (vc4_plane_setup_clipping_and_scaling). The rest is
    /// for the rounding.</summary>
    private const double Least = 2.1;

    /// <summary>Where the whole picture goes when all of it is enlarged with
    /// <paramref name="x"/> and <paramref name="y"/> as near to the display's
    /// center as the picture's edges let them come. PadForge's offsets
    /// (MagnifierMath.FullScreenOffset) for a picture as large as the display.
    /// Black bars fill with the picture as it grows, and a picture that does
    /// not fill the display yet stays in its middle.</summary>
    internal static ScreenRect Whole(ScreenRect picture, int width, int height, int x, int y, double zoom)
    {
        var (left, across) = Along(picture.X, picture.Width, width, x, zoom);
        var (top, down) = Along(picture.Y, picture.Height, height, y, zoom);
        return new(left, top, across, down);
    }

    private static (int At, int Size) Along(int start, int size, int display, int point, double zoom)
    {
        double seen = display / zoom, last = start + size - seen;
        double offset = size > seen ? Math.Clamp(point - seen / 2, start, last) : start - (seen - size) / 2;
        // PadForge's offsets are whole pixels. One that was rounded past the
        // picture's edge would show a black line there.
        offset = Math.Round(offset, MidpointRounding.AwayFromZero);
        if (size > seen) offset = Math.Clamp(offset, start, Math.Max(start, Math.Floor(last)));
        int at = (int)Math.Round((start - offset) * zoom);
        return (at, (int)Math.Round((start + size - offset) * zoom) - at);
    }

    /// <summary>What a lens at <paramref name="lens"/> shows: its size divided by
    /// the zoom, centered on the point and kept on the picture, as
    /// MagnifierMath.Source has it. That one is in whole pixels, which at sixteen
    /// times would be another zoom.</summary>
    internal static ScreenPart Source(ScreenRect picture, int x, int y, ScreenRect lens, double zoom)
    {
        double width = lens.Width / zoom, height = lens.Height / zoom;
        return new(Keep(x - width / 2, picture.X, picture.Width, width), Keep(y - height / 2, picture.Y, picture.Height, height), width, height);
    }

    private static double Keep(double at, double start, double size, double part) => Math.Max(start, Math.Min(at, start + size - part));

    /// <summary>What of the picture is to be seen at a place of the drawing, as
    /// a part of its width and one of its height. It lies beside the picture
    /// with one that is below 0 or above 1.</summary>
    /// <param name="picture">Where the picture lies on the drawing, not
    /// enlarged.</param>
    internal static (double Across, double Down) Under(in ScreenZoom zoom, ScreenRect picture, double x, double y)
    {
        var (from, to) = (zoom.From, zoom.To);
        if (!to.Empty)
        {
            // From the lens's center to its edge is 1 both ways.
            double across = (x - to.X) / to.Width * 2 - 1, down = (y - to.Y) / to.Height * 2 - 1;
            if (zoom.Round ? across * across + down * down <= 1 : Math.Abs(across) <= 1 && Math.Abs(down) <= 1)
                (x, y) = (from.X + (across + 1) / 2 * from.Width, from.Y + (down + 1) / 2 * from.Height);
        }
        var all = zoom.Whole.Empty ? picture : zoom.Whole;
        return ((x - all.X) / all.Width, (y - all.Y) / all.Height);
    }

    /// <summary>The same place on a display with more pixels than the drawing
    /// has.</summary>
    internal static ScreenRect Scaled(ScreenRect r, double across, double down)
    {
        int x = (int)Math.Round(r.X * across), y = (int)Math.Round(r.Y * down);
        return new(x, y, (int)Math.Round((r.X + (double)r.Width) * across) - x, (int)Math.Round((r.Y + (double)r.Height) * down) - y);
    }

    /// <summary>One direction of the way from the display's pixels to the
    /// picture's: a place at <c>At</c> is <c>Start + At * Step</c>, and nothing
    /// lies outside <c>First</c> to <c>Last</c>.</summary>
    private readonly record struct Way(double Start, double Step, int First, int Last)
    {
        internal double In(double at) => Start + at * Step;
        internal int Out(double source) => (int)Math.Round((source - Start) / Step);
    }

    private static Way Find(double from, double part, double to, double lens, double start, double size, int pixels, double scale, double least)
    {
        double each = pixels / size;                                       // of the picture in one of the drawing
        double wanted = Math.Min(Math.Max(part, least / each), size);
        from = Keep(from + (part - wanted) / 2, start, size, wanted);
        double step = wanted / lens * each / scale, begin = (from - start) * each - to * scale * step;
        // The scaler never reads beyond the picture, and the lens never covers
        // what is no picture.
        int first = Math.Max((int)Math.Ceiling(-begin / step - 1e-6), (int)Math.Round(start * scale));
        int last = Math.Min((int)Math.Floor((pixels - begin) / step + 1e-6), (int)Math.Round((start + size) * scale));
        return new(begin, step, first, last);
    }

    /// <summary>The layers of a lens, the later ones on top. Empty without a
    /// lens.</summary>
    /// <param name="picture">Where the picture lies on the drawing, not
    /// enlarged.</param>
    /// <param name="width">The picture's own pixels.</param>
    /// <param name="across">The display's pixels in one of the drawing.</param>
    /// <param name="most">How many layers there are to use.</param>
    internal static List<LensPart> Parts(in ScreenZoom zoom, ScreenRect picture, int width, int height, double across, double down, int most)
    {
        var parts = new List<LensPart>();
        if (zoom.To.Empty || picture.Empty || width <= 0 || height <= 0 || most <= 0) return parts;
        // The smallest round lens is one square inside the circle, which is a
        // sixth smaller than the circle.
        double least = zoom.Round ? Least * 1.25 : Least;
        var x = Find(zoom.From.X, zoom.From.Width, zoom.To.X, zoom.To.Width, picture.X, picture.Width, width, across, least);
        var y = Find(zoom.From.Y, zoom.From.Height, zoom.To.Y, zoom.To.Height, picture.Y, picture.Height, height, down, least);
        if (!zoom.Round)
        {
            var all = Scaled(zoom.To, across, down);
            Add(parts, x, y, all.X, all.Y, all.X + all.Width, all.Y + all.Height, width, height);
            return parts;
        }
        // The fewest steps that the ring covers. Without a ring, and where it is
        // too narrow for the lens, as many as the hardware takes.
        for (int steps = 1; steps * 2 - 1 <= most; steps++)
        {
            if (Steps(zoom, x, y, width, height, across, down, steps) is not { } next) break;
            parts = next;
            if (zoom.Ring > 0 && Off(steps) * Math.Max(Middle(zoom.To.Width, zoom.Ring), Middle(zoom.To.Height, zoom.Ring)) <= (zoom.Ring + 1) / 2.0) break;
        }
        return parts;
    }

    /// <summary>How far the steps of a round lens stand out of its ring, inward
    /// and outward, in pixels of the drawing. 0 where the ring covers them, and
    /// without a ring.</summary>
    /// <param name="picture">Where the picture lies on the drawing, which its own
    /// pixels are taken for. One with fewer gives smaller steps.</param>
    internal static int Rim(in ScreenZoom zoom, ScreenRect picture)
    {
        if (!zoom.Round || zoom.Ring <= 0) return 0;
        int parts = Parts(zoom, picture, picture.Width, picture.Height, 1, 1, FewestParts).Count;
        if (parts == 0) return 0;
        double away = Off((parts + 1) / 2) * Math.Max(Middle(zoom.To.Width, zoom.Ring), Middle(zoom.To.Height, zoom.Ring)) - (zoom.Ring + 1) / 2.0;
        return Math.Max(0, (int)Math.Ceiling(away));
    }

    /// <summary>From the lens's center to the middle of its ring, or to its edge
    /// without one.</summary>
    private static double Middle(int size, int ring) => size / 2.0 + (ring > 0 ? (ring - 1) / 2.0 : 0);

    /// <summary>How far the steps' corners lie from the circle they follow, to
    /// both sides, in parts of its radius. With this many steps in a quarter the
    /// inner corners lie on a circle that is sqrt(n / (n + 1)) of the outer
    /// ones', which is the least that so many can do.</summary>
    internal static double Off(int steps)
    {
        double inner = Math.Sqrt(steps / (steps + 1.0));
        return (1 - inner) / (1 + inner);
    }

    /// <summary>A circle in steps: one wide part across the middle, and above
    /// and below it narrower ones to the top and the bottom. Null when a part
    /// would be too small for the hardware, or all of them too wide.</summary>
    private static List<LensPart> Steps(in ScreenZoom zoom, Way x, Way y, int width, int height, double across, double down, int steps)
    {
        double inner = 1 - Off(steps), rx = Middle(zoom.To.Width, zoom.Ring) * inner * across, ry = Middle(zoom.To.Height, zoom.Ring) * inner * down;
        double cx = (zoom.To.X + zoom.To.Width / 2.0) * across, cy = (zoom.To.Y + zoom.To.Height / 2.0) * down;
        var parts = new List<LensPart>();
        double wide = 0;
        for (int i = 1; i <= steps; i++)
        {
            double a = rx * Math.Sqrt(1 - (i - 1.0) / steps), b = ry * Math.Sqrt((double)i / steps);
            int left = (int)Math.Round(cx - a), right = (int)Math.Round(cx + a), top = (int)Math.Round(cy - b), bottom = (int)Math.Round(cy + b);
            if (i == 1)
            {
                if (!Add(parts, x, y, left, top, right, bottom, width, height)) return null;
            }
            else
            {
                // A layer mixes no pixels from beyond its own part, so its edge
                // would show as a line in the lens. Each part therefore reaches
                // over the wider one before it, to the middle of a row of the
                // picture, where there is nothing to mix. That also closes the
                // gap that rounding could leave when the display hardware
                // shrinks everything for a TV's edges
                // (vc4_plane_margins_adj), and gives a thin part the rows that
                // the hardware needs.
                double before = ry * Math.Sqrt((i - 1.0) / steps);
                double low = Math.Ceiling(y.In(cy - before) + 0.5) + 0.5, high = Math.Floor(y.In(cy + before) - 0.5) - 0.5;
                double least = y.In(Math.Max(top, y.First)) + Least, most = y.In(Math.Min(bottom, y.Last)) - Least;
                if (low < least) low = Math.Ceiling(least - 0.5) + 0.5;
                if (high > most) high = Math.Floor(most + 0.5) - 0.5;
                int upper = y.Out(low), lower = y.Out(high);
                if (upper > bottom || lower < top) return null;
                if (!Add(parts, x, y, left, top, right, upper, width, height) || !Add(parts, x, y, left, lower, right, bottom, width, height)) return null;
            }
        }
        // A part that begins within a pixel takes one more, and the hardware
        // gives out its memory in steps of sixteen.
        foreach (var part in parts) wide += Math.Ceiling(part.From.Width / 65536.0) + 16;
        return wide <= MostWidth ? parts : null;
    }

    private static bool Add(List<LensPart> parts, Way x, Way y, int left, int top, int right, int bottom, int width, int height)
    {
        (left, right) = (Math.Max(left, x.First), Math.Min(right, x.Last));
        (top, bottom) = (Math.Max(top, y.First), Math.Min(bottom, y.Last));
        if (right <= left || bottom <= top) return false;
        var (u, across) = Fine(x.In(left), x.In(right), width);
        var (v, down) = Fine(y.In(top), y.In(bottom), height);
        parts.Add(new(new(u, v, across, down), new(left, top, right - left, bottom - top)));
        return across >= 2 << 16 && down >= 2 << 16;
    }

    private static (int At, int Size) Fine(double from, double to, int pixels)
    {
        int a = (int)Math.Round(Math.Clamp(from, 0, pixels) * 65536), b = (int)Math.Round(Math.Clamp(to, 0, pixels) * 65536);
        return (a, b - a);
    }
}
