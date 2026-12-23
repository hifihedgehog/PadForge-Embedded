// The Extras page's Touch Controller, and its Arrange, which the page draws
// (ArrangeOnPage.cs).
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Windows;
using System.Windows.Input;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>ExtrasPage's FollowTouchController: the list of pads and their
    /// pictures are made once a page shows the extra, and Remove asks with
    /// PadForge's own confirmation. A page that shows another extra beside it
    /// does not stop the list, which ends with the last page.</summary>
    void FollowTouchController(string extra)
    {
        if (extra != "TouchController") return;
        var page = _main.Dashboard.TouchControllerPage;
        page.ConfirmRemove = ConfirmPadRemove;
        page.PageShown = true;
    }

    void NoTouchController() => _main.Dashboard.TouchControllerPage.PageShown = false;

    /// <summary>ExtrasPage's ConfirmPadRemove.</summary>
    bool ConfirmPadRemove(string name, IReadOnlyList<string> profiles)
    {
        var s = PadForge.Resources.Strings.Strings.Instance;
        string list = string.Join(CultureInfo.CurrentCulture.TextInfo.ListSeparator + " ", profiles);
        return ConfirmOnPage.Ask(_main.Settings, s.Extras_TouchController_RemoveTitle,
            string.Format(CultureInfo.CurrentCulture, s.Extras_TouchController_RemoveMessage_Format, name, list), s.Common_Remove);
    }

    partial void ConfigureTouchController(GraphWriter gw)
    {
        gw.Only[typeof(TouchControllerArrangeWindow)] = TouchControllerArrangeWindow.PageMembers;
        void On(string name, Action<TouchControllerArrangeWindow, JsonElement> call)
            => Add(gw, typeof(TouchControllerArrangeWindow), name, (o, a, _) => call((TouchControllerArrangeWindow)o, a));

        // The page draws the window, said once a second while it does. arg: true
        // as it begins to. It holds no pointer down then, and one that was down
        // on a page that is gone never lifts.
        On("Shown", (w, a) =>
        {
            w.Shown(Environment.TickCount64);
            if (a.ValueKind == JsonValueKind.True) w.LetGo();
        });
        // A pointer on the pad. arg: {"x", "y"} in the display's pixels, "id",
        // the page's number for the pointer, "touch", whether it is a finger,
        // and for Down "scale", the size the page draws one of the display's
        // pixels at.
        static int IdOf(JsonElement a) => TryInt(a, "id", out int id) ? id : 0;
        static bool Touches(JsonElement a) => a.TryGetProperty("touch", out var t) && t.ValueKind == JsonValueKind.True;
        static int PointerOf(JsonElement a) => Touches(a) ? Math.Max(0, IdOf(a)) : TouchControllerArrangeWindow.MousePointer;
        On("Down", (w, a) =>
        {
            double scale = a.GetProperty("scale").GetDouble();
            w.Press(IdOf(a), PointOf(a), Touches(a), scale is > 0.01 and < 100 ? scale : 1);
        });
        On("Move", (w, a) => w.PointerMove(PointerOf(a), PointOf(a)));
        On("Up", (w, a) => w.PointerUp(PointerOf(a)));
        On("Lost", (w, a) => w.PointerLost(PointerOf(a)));
        // A key while no box is typed in (OnPreviewKeyDown). arg: {"key"}, as
        // the browser names it, and "shift".
        On("Key", (w, a) =>
        {
            Key? key = StringOf(a, "key") switch
            {
                "PageDown" => Key.PageDown,
                "PageUp" => Key.PageUp,
                "Delete" => Key.Delete,
                "ArrowLeft" => Key.Left,
                "ArrowRight" => Key.Right,
                "ArrowUp" => Key.Up,
                "ArrowDown" => Key.Down,
                _ => null,
            };
            if (key is { } known) w.PressKey(known, a.TryGetProperty("shift", out var s) && s.ValueKind == JsonValueKind.True);
        });
        // The tools. Add's arg: {"kind", "code"}, an entry of AddList. Grid's
        // and Choose's arg: true or false, the text boxes' the text.
        On("Add", (w, a) => { if (TryInt(a, "code", out int code)) w.Add(StringOf(a, "kind"), code); });
        On("Remove", (w, _) => w.Remove());
        On("Grid", (w, a) => w.SetGrid(a.GetBoolean()));
        On("Name", (w, a) => w.TypeName(a.GetString()));
        On("Label", (w, a) => w.TypeLabel(a.GetString()));
        On("Choose", (w, a) => w.Choose(a.GetBoolean()));
        On("AutoFit", (w, _) => w.AutoFit());
        On("Done", (w, _) => w.Done());
        On("Cancel", (w, _) => w.Cancel());
    }
}
