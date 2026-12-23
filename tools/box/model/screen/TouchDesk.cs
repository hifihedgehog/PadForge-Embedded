// Where a finger on a touch panel goes. It belongs to what it landed on until it
// lifts: one of PadForge's overlays over a PC's picture, or the page that is up.
// Three fingers that rest beside the overlays for a second open the menu.
//
// The panels' thread calls in with the fingers, and the display's thread says
// what there is to touch and takes what is meant for the pages.
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;

namespace BoxModel;

/// <summary>Where the drawing lies on the display. A panel covers the whole
/// display, with the edges that a user keeps clear.</summary>
/// <param name="Width">The display's size, and then the clear edges, all in its
/// own pixels.</param>
/// <param name="CanvasWidth">The drawing's size, which the display hardware
/// stretches to what is left (vc4_plane.c, vc4_plane_margins_adj).</param>
internal readonly record struct TouchPlane(int Width, int Height, int Left, int Top, int Right, int Bottom, int CanvasWidth, int CanvasHeight)
{
    internal static TouchPlane Of(ScreenDisplay on, ScreenWish wish) => on == null ? default
        : new(on.Width, on.Height, Edge(wish.Left), Edge(wish.Top), Edge(wish.Right), Edge(wish.Bottom), on.CanvasWidth, on.CanvasHeight);

    /// <summary>The edges as BoxScreen sets them.</summary>
    private static int Edge(int pixels) => Math.Clamp(pixels, 0, 100);

    /// <summary>A place on the panel as a place on the drawing. One in the clear
    /// edges lies outside of it.</summary>
    internal (double X, double Y) At(double x, double y)
        => (Place(x, Width, Left, Right, CanvasWidth), Place(y, Height, Top, Bottom, CanvasHeight));

    private static double Place(double part, int size, int before, int after, int canvas)
        => size - before - after <= 0 ? 0 : (part * size - before) * canvas / (size - before - after);
}

/// <summary>A finger on something that takes fingers.</summary>
/// <param name="X">Its place on the drawing, in pixels.</param>
internal readonly record struct TouchPoint(uint Finger, double X, double Y, bool Palm, int Panel);

/// <summary>Something over a PC's picture that takes fingers. The panels' thread
/// calls it, or the display's when that takes the fingers away. No call
/// waits.</summary>
internal interface ITouchTarget
{
    /// <summary>Whether a finger that lands there is for it.</summary>
    bool Takes(double x, double y);
    void Down(TouchPoint p);
    void Move(TouchPoint p);
    void Up(TouchPoint p);
    /// <summary>The finger is gone without having lifted.</summary>
    void Lose(uint finger);
}

/// <summary>What there is to touch.</summary>
/// <param name="Over">A PC's picture has the display to itself, so the overlays
/// are over it. A page takes every finger otherwise.</param>
internal readonly record struct TouchStand(TouchPlane Plane, bool Over);

/// <summary>What a finger did on a page, with its place on the
/// drawing.</summary>
internal readonly record struct TouchPress(TouchStep Step, uint Finger, double X, double Y);

internal sealed class TouchDesk
{
    /// <summary>So many fingers for so long open the menu. PadForge's page for a
    /// phone has a button for that, which would stand over the picture
    /// here.</summary>
    internal const int MenuFingers = 3, MenuMs = 1000;
    /// <summary>A resting finger moves less than this, in hundredths of the
    /// drawing's shorter side.</summary>
    private const double Rest = 6;

    private enum Goes { Target, Page, Free, Nowhere }

    private sealed class Finger
    {
        internal Goes To;
        internal ITouchTarget Target;
        internal double X, Y;
        internal long Since;
    }

    private readonly object _gate = new();
    private readonly Func<long> _clock;
    private readonly ITouchTarget[] _targets;
    private readonly Dictionary<uint, Finger> _fingers = [];
    private readonly ConcurrentQueue<TouchPress> _page = new();
    private TouchStand _stand;
    private volatile bool _called;

    /// <param name="targets">The highest first.</param>
    internal TouchDesk(Func<long> clock, params ITouchTarget[] targets) => (_clock, _targets) = (clock, targets);

    /// <summary>Has the display's thread look here. It is set before the first
    /// finger can come.</summary>
    internal Action Wake = () => { };

    // ----- the display's thread --------------------------------------------

    /// <summary>What is on the display now. What a finger held on an overlay is
    /// let go when that is no longer to be seen. Without a display no finger is
    /// for anything.</summary>
    internal void Stands(TouchStand stand)
    {
        lock (_gate)
        {
            bool gone = _stand.Over && !stand.Over;
            _stand = stand;
            if (!gone && !Dark) return;
            foreach (var (number, finger) in _fingers)
            {
                if (finger.To == Goes.Target) finger.Target.Lose(number);
                else if (finger.To == Goes.Page && Dark) Tell(TouchStep.Lost, new TouchPoint(number, finger.X, finger.Y, false, 0));
                if (finger.To != Goes.Page || Dark) finger.To = Goes.Nowhere;
            }
        }
    }

    /// <summary>There is no display, though its panel may be there.</summary>
    private bool Dark => _stand.Plane.Width == 0;

    /// <summary>The next thing a finger did on a page.</summary>
    internal bool TryTake(out TouchPress press) => _page.TryDequeue(out press);

    /// <summary>Whether fingers called for the menu since the last
    /// question.</summary>
    internal bool TakeCall()
    {
        if (!_called) return false;
        _called = false;
        return true;
    }

    // ----- the panels' thread ----------------------------------------------

    internal void Take(TouchNews n)
    {
        lock (_gate)
        {
            var (x, y) = _stand.Plane.At(n.X, n.Y);
            var p = new TouchPoint(n.Finger, x, y, n.Palm, n.Panel);
            if (n.Step == TouchStep.Down)
            {
                var target = _stand.Over ? _targets.FirstOrDefault(t => t.Takes(x, y)) : null;
                var goes = target != null ? Goes.Target : n.Palm || Dark ? Goes.Nowhere : _stand.Over ? Goes.Free : Goes.Page;
                _fingers[n.Finger] = new Finger { To = goes, Target = target, X = x, Y = y, Since = _clock() };
                target?.Down(p);
                if (goes == Goes.Page) Tell(n.Step, p);
                return;
            }
            if (!_fingers.TryGetValue(n.Finger, out var finger)) return;
            if (n.Step != TouchStep.Move) _fingers.Remove(n.Finger);
            switch (finger.To)
            {
                case Goes.Target when n.Step == TouchStep.Move: finger.Target.Move(p); break;
                case Goes.Target when n.Step == TouchStep.Up: finger.Target.Up(p); break;
                case Goes.Target: finger.Target.Lose(n.Finger); break;
                case Goes.Page:
                    Tell(n.Palm ? TouchStep.Lost : n.Step, p);
                    if (n.Palm) finger.To = Goes.Nowhere;
                    break;
                case Goes.Free when Math.Max(Math.Abs(x - finger.X), Math.Abs(y - finger.Y)) > Rest / 100 * Math.Min(_stand.Plane.CanvasWidth, _stand.Plane.CanvasHeight):
                    finger.To = Goes.Nowhere;
                    break;
            }
        }
    }

    private void Tell(TouchStep step, TouchPoint p)
    {
        _page.Enqueue(new TouchPress(step, p.Finger, p.X, p.Y));
        Wake();
    }

    /// <summary>Calls for the menu once enough fingers have rested for long
    /// enough.</summary>
    /// <returns>When to ask again, or long.MaxValue for the next time a finger
    /// does something.</returns>
    internal long Due(long now)
    {
        lock (_gate)
        {
            var free = _fingers.Values.Where(f => f.To == Goes.Free).ToArray();
            if (free.Length < MenuFingers) return long.MaxValue;
            long due = free.Select(f => f.Since).Order().ElementAt(MenuFingers - 1) + MenuMs;
            if (now < due) return due;
            foreach (var finger in free) finger.To = Goes.Nowhere;
            _called = true;
        }
        Wake();
        return long.MaxValue;
    }
}
