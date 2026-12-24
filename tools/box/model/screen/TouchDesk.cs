// Where a finger on a touch panel goes. It belongs to what it landed on until it
// lifts: one of PadForge's overlays over a PC's picture, the picture itself and
// with it the PC, or the page that is up. Three fingers that rest beside the
// overlays for a second open the menu.
//
// The panels' thread calls in with the fingers, and the display's thread says
// what there is to touch and takes what is meant for the pages.
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using PadForge.Engine.RemotePlay;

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
/// <param name="Picture">Where that picture lies on the drawing.</param>
/// <param name="Zoom">What of it is shown larger.</param>
/// <param name="Pc">The way to the PC, or null while it takes no
/// fingers.</param>
internal readonly record struct TouchStand(TouchPlane Plane, bool Over, ScreenRect Picture = default, ScreenZoom Zoom = default, IPlayHand Pc = null);

/// <summary>What a finger did on a page, with its place on the
/// drawing.</summary>
/// <param name="Across">Its place on the display, in the display's own pixels. It
/// stays where the finger is while the drawing moves with the clear
/// edges.</param>
internal readonly record struct TouchPress(TouchStep Step, uint Finger, double X, double Y, double Across = 0, double Down = 0);

internal sealed class TouchDesk
{
    /// <summary>So many fingers for so long open the menu. PadForge's page for a
    /// phone has a button for that, which would stand over the picture
    /// here.</summary>
    internal const int MenuFingers = 3, MenuMs = 1000;
    /// <summary>A resting finger moves less than this, in hundredths of the
    /// drawing's shorter side.</summary>
    private const double Rest = 6;
    /// <summary>A tap is shorter than this (play_input.js, TAP_MS).</summary>
    private const int TapMs = 400;

    private enum Goes { Target, Page, Pc, Free, Nowhere }

    private sealed class Finger
    {
        internal Goes To;
        internal ITouchTarget Target;
        internal double X, Y;
        internal long Since;
        internal bool Rests = true;
        internal bool Taps; // it landed on the picture, and the PC takes no fingers
        // What the PC knows it by, from 0 to 9, and where it saw it last.
        internal PlayTouch There;
    }

    private readonly object _gate = new();
    private readonly Func<long> _clock;
    private readonly ITouchTarget[] _targets;
    private readonly Dictionary<uint, Finger> _fingers = [];
    private readonly ConcurrentQueue<TouchPress> _page = new();
    // What the PC's fingers did since the last frame.
    private readonly List<PlayTouch> _there = [];
    private TouchStand _stand;
    private volatile bool _called, _vain;

    /// <param name="targets">The highest first.</param>
    internal TouchDesk(Func<long> clock, params ITouchTarget[] targets) => (_clock, _targets) = (clock, targets);

    /// <summary>Has the display's thread look here. It is set before the first
    /// finger can come.</summary>
    internal Action Wake = () => { };

    // ----- the display's thread --------------------------------------------

    /// <summary>What is on the display now. What a finger held on an overlay or
    /// on the PC is let go when that is no longer to be seen. Without a display
    /// no finger is for anything.</summary>
    internal void Stands(TouchStand stand)
    {
        lock (_gate)
        {
            bool gone = _stand.Over && !stand.Over;
            // The PC that has the fingers is told, and not the one after it.
            if (gone || stand.Pc != _stand.Pc) Cancel();
            if (gone) _vain = false;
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

    /// <summary>Whether somebody tapped the picture since the last question while
    /// the PC took no fingers.</summary>
    internal bool TakeVain()
    {
        if (!_vain) return false;
        _vain = false;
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
                var lands = new Finger { To = goes, Target = target, X = x, Y = y, Since = _clock() };
                if (goes == Goes.Free) Land(lands);
                _fingers[n.Finger] = lands;
                target?.Down(p);
                if (goes == Goes.Page) Tell(n.Step, p, n);
                return;
            }
            if (!_fingers.TryGetValue(n.Finger, out var finger)) return;
            if (n.Step != TouchStep.Move) _fingers.Remove(n.Finger);
            if (Math.Max(Math.Abs(x - finger.X), Math.Abs(y - finger.Y)) > Rest / 100 * Math.Min(_stand.Plane.CanvasWidth, _stand.Plane.CanvasHeight)) finger.Rests = false;
            switch (finger.To)
            {
                case Goes.Pc when n.Palm || n.Step == TouchStep.Lost:
                    Tell(finger, PlayTouchPhase.Cancel);
                    finger.To = Goes.Nowhere;
                    break;
                case Goes.Pc:
                    var (across, down) = ScreenLens.Under(_stand.Zoom, _stand.Picture, x, y);
                    finger.There = finger.There with { X = Place(across), Y = Place(down) };
                    Tell(finger, n.Step == TouchStep.Move ? PlayTouchPhase.Move : PlayTouchPhase.Up);
                    break;
                case Goes.Target when n.Step == TouchStep.Move: finger.Target.Move(p); break;
                case Goes.Target when n.Step == TouchStep.Up: finger.Target.Up(p); break;
                case Goes.Target: finger.Target.Lose(n.Finger); break;
                case Goes.Page:
                    Tell(n.Palm ? TouchStep.Lost : n.Step, p, n);
                    if (n.Palm) finger.To = Goes.Nowhere;
                    break;
                case Goes.Free when !finger.Rests:
                    finger.To = Goes.Nowhere;
                    break;
                // Whoever has a finger on an overlay plays, and missed it.
                case Goes.Free when finger.Taps && n.Step == TouchStep.Up && _stand.Pc == null && _clock() - finger.Since < TapMs && _fingers.Values.All(f => f.To != Goes.Target):
                    _vain = true;
                    Wake();
                    break;
            }
        }
    }

    /// <summary>All fingers of one moment were told, and the PC gets them in one
    /// piece.</summary>
    internal void Frame()
    {
        lock (_gate) Send();
    }

    // ----- the PC's fingers ------------------------------------------------

    /// <summary>A finger that lands on the picture is the PC's while that takes
    /// fingers. What lies beside a picture of another shape is nobody's, and so
    /// is one finger more than the PC can tell apart.</summary>
    private void Land(Finger finger)
    {
        if (_stand.Picture.Empty) return;
        var (across, down) = ScreenLens.Under(_stand.Zoom, _stand.Picture, finger.X, finger.Y);
        if (across is not (>= 0 and <= 1) || down is not (>= 0 and <= 1)) return;
        if (_stand.Pc == null)
        {
            finger.Taps = true;
            return;
        }
        int number = Enumerable.Range(0, PlayTouch.MostFingers + 1).First(n => !_fingers.Values.Any(f => f.To == Goes.Pc && f.There.Finger == n));
        if (number == PlayTouch.MostFingers) return;
        finger.To = Goes.Pc;
        finger.There = new PlayTouch(number, PlayTouchPhase.Down, Place(across), Place(down));
        Tell(finger, PlayTouchPhase.Down);
    }

    /// <summary>A part of the picture's width or height as the PC counts it. A
    /// finger that slid off the picture is at its edge.</summary>
    internal static int Place(double part) => (int)Math.Round(Math.Clamp(part, 0, 1) * 65535);

    private void Tell(Finger finger, PlayTouchPhase phase) => _there.Add(finger.There with { Phase = phase });

    private void Send()
    {
        if (_there.Count == 0) return;
        bool heard = _stand.Pc?.Touch(CollectionsMarshal.AsSpan(_there)) ?? true;
        _there.Clear();
        // The PC has not answered for too long, and let everything go.
        if (!heard) Leave();
    }

    /// <summary>Takes the fingers from the PC. They are dead until they
    /// lift.</summary>
    private void Cancel()
    {
        foreach (var finger in _fingers.Values)
            if (finger.To == Goes.Pc) Tell(finger, PlayTouchPhase.Cancel);
        Leave();
        Send();
    }

    private void Leave()
    {
        foreach (var finger in _fingers.Values)
            if (finger.To == Goes.Pc) finger.To = Goes.Nowhere;
    }

    private void Tell(TouchStep step, TouchPoint p, TouchNews n = default)
    {
        _page.Enqueue(new TouchPress(step, p.Finger, p.X, p.Y, n.X * _stand.Plane.Width, n.Y * _stand.Plane.Height));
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
            var rest = _fingers.Values.Where(f => f.Rests && f.To is Goes.Free or Goes.Pc).ToArray();
            if (rest.Length < MenuFingers) return long.MaxValue;
            long due = rest.Select(f => f.Since).Order().ElementAt(MenuFingers - 1) + MenuMs;
            if (now < due) return due;
            Cancel();
            foreach (var finger in rest) finger.To = Goes.Nowhere;
            _called = true;
        }
        Wake();
        return long.MaxValue;
    }
}
