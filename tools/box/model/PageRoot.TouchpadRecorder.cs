// The Record a Gesture dialog, which the Touchpad card's Record opens and the
// page shows from its pad's TouchpadRecorder (TouchpadRecorder.cs).
using System.Linq;
using System.Text.Json;
using System.Windows;
using System.Windows.Input;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureTouchpadRecorder(GraphWriter gw)
    {
        // What the dialog's controls hold and what its surface shows. The
        // page sets the name box's text, the sample count and whether More is
        // open.
        gw.Only[typeof(TouchpadGestureRecorderDialog)] =
            TouchpadGestureRecorderDialog.PageMembers.Append(nameof(TouchpadGestureRecorderDialog.Marks)).ToArray();
        // The mouse on the surface (TouchpadGestureRecorderDialog.xaml 46-48).
        // arg: {"x", "y"} in the surface's units (SurfaceWidth and
        // SurfaceHeight), "button", 0 to 4 as the page's pointer event numbers
        // them (left, middle, right, back, forward), and "left", whether the
        // left button is down after the event. A move carries no button.
        Add(gw, typeof(TouchpadGestureRecorderDialog), "DrawingCanvas_MouseDown", (o, a, _) =>
            ((TouchpadGestureRecorderDialog)o).PressMouse(PointOf(a), ButtonOf(a), LeftOf(a)));
        Add(gw, typeof(TouchpadGestureRecorderDialog), "DrawingCanvas_MouseMove", (o, a, _) =>
            ((TouchpadGestureRecorderDialog)o).MoveMouse(PointOf(a), LeftOf(a)));
        Add(gw, typeof(TouchpadGestureRecorderDialog), "DrawingCanvas_MouseUp", (o, a, _) =>
            ((TouchpadGestureRecorderDialog)o).ReleaseMouse(PointOf(a), ButtonOf(a), LeftOf(a)));
        // The foot: Clear (21-23), Cancel and Escape (24-25), Save (26-28).
        // No arg.
        Add(gw, typeof(TouchpadGestureRecorderDialog), "TryAgainBtn_Click", (o, _, _) => ((TouchpadGestureRecorderDialog)o).Clear());
        Add(gw, typeof(TouchpadGestureRecorderDialog), "Cancel", (o, _, _) => ((TouchpadGestureRecorderDialog)o).Cancel());
        Add(gw, typeof(TouchpadGestureRecorderDialog), "SaveBtn_Click", (o, _, _) => ((TouchpadGestureRecorderDialog)o).Save());
        // The sample count's reset (96). No arg.
        Add(gw, typeof(TouchpadGestureRecorderDialog), "ResetSampleCount_Click", (o, _, _) =>
            ((TouchpadGestureRecorderDialog)o).ResetSampleCount());
    }

    /// <summary>The arg's point, which must hold two finite numbers.</summary>
    static Point PointOf(JsonElement a)
    {
        double x = a.GetProperty("x").GetDouble(), y = a.GetProperty("y").GetDouble();
        if (!double.IsFinite(x) || !double.IsFinite(y)) throw new JsonException("the point is not finite");
        return new Point(x, y);
    }

    /// <summary>The arg's button, numbered as a pointer event numbers it
    /// (0 the main button, 1 the middle, 2 the second, 3 back, 4 forward),
    /// as WPF names them (MouseButton.cs 13-39).</summary>
    static MouseButton ButtonOf(JsonElement a) => a.GetProperty("button").GetInt32() switch
    {
        0 => MouseButton.Left,
        1 => MouseButton.Middle,
        2 => MouseButton.Right,
        3 => MouseButton.XButton1,
        4 => MouseButton.XButton2,
        var n => throw new JsonException($"no mouse button {n}"),
    };

    static bool LeftOf(JsonElement a) => a.GetProperty("left").GetBoolean();
}
