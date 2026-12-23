// Fingers on the box's own pages. A finger picks the row it lands on and presses
// it when it lifts there. A hint does what it says, and a list that is longer
// than the page follows the finger. One finger counts at a time.
using System.Linq;
using System.Runtime.CompilerServices;
using PadForge.Common.Input.OnScreenKeyboard;

namespace BoxModel;

/// <summary>The display's thread alone uses it.</summary>
internal sealed class ScreenTouch(ScreenFlow flow)
{
    /// <summary>How far a finger moves before it pulls the list, and how far
    /// beside an arrow or a hint it may land, in units of the pages.</summary>
    private const double Slack = 14, Beside = 10;

    /// <summary>What a finger is on: a row with the arrow of it that is near, a
    /// hint, a mark that there is more of the list, another piece of a part's
    /// page, or what lies beside the menu.</summary>
    private readonly record struct Spot(string Row, PadKey Key, ScreenHint? Hint, int More, object Other, bool Out)
    {
        internal bool Something => Row != null || Hint != null || More != 0 || Other != null || Out;
    }

    private uint _finger; // 0 is none
    private string _page;
    private Spot _spot;
    private double _from, _pitch;
    private int _first, _fit;
    private bool _pulls;

    /// <summary>A finger rests on a row, which then looks as one that a
    /// controller's press would reach.</summary>
    internal bool OnRow => _finger != 0 && _spot.Row != null && !_pulls;

    /// <param name="page">The page that is on the display.</param>
    /// <param name="drawn">How it is drawn there.</param>
    internal void Take(TouchPress press, ScreenPage page, ScreenStack drawn, ScreenFacts f, long now)
    {
        if (press.Step == TouchStep.Down)
        {
            // A key types as a finger lands, and the next finger may land before
            // this one lifts.
            if (page?.Keys != null && KeyAt(press, drawn) is { } key)
            {
                flow.Tap(key, f, now);
                return;
            }
            if (_finger != 0 || page == null) return;
            (_finger, _page, _spot, _from, _pulls) = (press.Finger, page.Id, At(press, page, drawn), press.Y, false);
            List(page, drawn);
            if (_spot.Row != null) flow.Point(_spot.Row, _first, f, now);
            return;
        }
        if (press.Finger != _finger) return;
        if (press.Step != TouchStep.Move) _finger = 0;
        // What it landed on is gone, so it does nothing more.
        if (page?.Id != _page) (_page, _spot) = (null, default);
        if (_page == null || press.Step == TouchStep.Lost) return;
        if (press.Step == TouchStep.Move)
        {
            double by = press.Y - _from;
            if (_fit >= page.Rows.Count || !_pulls && Math.Abs(by) < Slack * drawn.Unit) return;
            _pulls = true;
            flow.Scroll(Math.Clamp(_first - (int)Math.Round(by / _pitch), 0, page.Rows.Count - _fit), f, now);
            return;
        }
        if (_pulls || !_spot.Something || At(press, page, drawn) != _spot) return;
        if (_spot.Row != null)
        {
            flow.Point(_spot.Row, _first, f, now);
            flow.Press(_spot.Key, f, now);
        }
        else if (_spot.Hint is { } hint) Press(hint, f, now);
        else if (_spot.More != 0) flow.Scroll(Math.Clamp(_first + _spot.More * _fit, 0, page.Rows.Count - _fit), f, now);
        else if (_spot.Out) flow.Press(PadKey.Back, f, now);
        else flow.Tap(_spot.Other, f, now);
    }

    private void Press(ScreenHint hint, ScreenFacts f, long now)
    {
        // Two buttons that are held take the controllers, or open the menu.
        if (hint.With != OskInput.None)
        {
            if (f.Holds) flow.Press(PadKey.Both, f, now);
            else flow.Called(f);
        }
        else if (hint.Button == OskInput.South) flow.Press(PadKey.Accept, f, now);
        else if (hint.Button == OskInput.East) flow.Press(PadKey.Back, f, now);
        else flow.Tap(hint, f, now);
    }

    /// <summary>Which rows the page shows, and how far they stand
    /// apart.</summary>
    private void List(ScreenPage page, ScreenStack drawn)
    {
        var rows = drawn.Parts.Where(p => First(p.What) is ScreenRow).ToArray();
        (_first, _fit, _pitch) = (0, rows.Length, 1);
        if (rows.Length == 0) return;
        string first = ((ScreenRow)First(rows[0].What)).Id;
        _first = Math.Max(0, page.Rows.ToList().FindIndex(r => r.Id == first));
        _pitch = rows.Length > 1 ? rows[1].Place.Y - rows[0].Place.Y : rows[0].Place.Height;
    }

    /// <summary>How many rows of its list the page shows.</summary>
    internal static int Seen(ScreenStack drawn) => drawn.Parts.Count(p => First(p.What) is ScreenRow);

    private static object First(object what) => what is ITuple { Length: > 0 } all ? all[0] : what;

    private static ScreenKeySpot? KeyAt(TouchPress press, ScreenStack drawn)
    {
        foreach (var (r, what) in drawn.Parts)
            if (First(what) is ScreenKeySpot key && press.X >= r.X && press.Y >= r.Y && press.X < r.X + r.Width && press.Y < r.Y + r.Height) return key;
        return null;
    }

    private static Spot At(TouchPress press, ScreenPage page, ScreenStack drawn)
    {
        double near = Beside * drawn.Unit;
        bool In(ScreenRect r, double more) => press.X >= r.X - more && press.Y >= r.Y - more && press.X < r.X + r.Width + more && press.Y < r.Y + r.Height + more;
        var parts = drawn.Parts.ToArray();
        // The first piece is the ground, or the menu's card.
        if (parts.Length == 0 || !In(parts[0].Place, 0)) return page.Ground == ScreenGround.Beside ? new Spot { Out = true } : default;
        foreach (var (place, what) in parts.Skip(1))
            if (First(what) is ScreenRow row && In(place, 0)) return new Spot { Row = row.Id, Key = KeyOn(row, place, what) };
        foreach (var (place, what) in parts.Skip(1))
        {
            if (!In(place, near)) continue;
            if (First(what) is ScreenHint hint) return new Spot { Hint = hint };
            if (First(what) is bool up) return new Spot { More = up ? -1 : 1 };
        }
        // Another piece has its drawing's name alone, so a page that has such
        // ones to tap gives them a name of their own.
        var last = parts.Skip(1).LastOrDefault(p => In(p.Place, 0)).What;
        return new Spot { Other = last };

        PadKey KeyOn(ScreenRow row, ScreenRect place, object what)
        {
            if (row.Kind != ScreenRowKind.Choice) return PadKey.Accept;
            var (less, more) = ScreenPainter.ArrowsOf(place, what, drawn.Unit);
            double reach = 24 * drawn.Unit;
            return Math.Abs(press.X - less) < reach ? PadKey.Left : Math.Abs(press.X - more) < reach ? PadKey.Right : PadKey.Accept;
        }
    }
}
