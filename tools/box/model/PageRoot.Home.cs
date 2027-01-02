// Home's card moves and the About page's version on the page's root. The
// calls and the version run MainWindow's own lines, which MainWindowHome
// carries (lines.json, MainWindow.Home.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>MainWindow's steps for these calls, made once for the root,
    /// since Configure runs for each page connection.</summary>
    PadForge.MainWindowHome _home;

    partial void ConfigureHome(GraphWriter gw)
    {
        if (_home == null)
        {
            _home = _core.Home;
            // MainWindow sets the versions once, as its window loads
            // (OnLoaded, MainWindow.xaml.cs 3481, 3526-3545).
            _home.SetVersion();
        }
        // A card dragged onto another card of its group: HomePage raises
        // SlotSwapRequested with both slots (HomePage.xaml.cs 88, 615-621),
        // and MainWindow's handler runs (MainWindow.xaml.cs 2515-2519).
        // arg: { "PadIndexA": n, "PadIndexB": n }.
        Add(gw, typeof(PageRoot), "SlotSwapRequested", (_, a, _) =>
        {
            if (TryInt(a, "PadIndexA", out int padA) && TryInt(a, "PadIndexB", out int padB))
                _home.SlotSwapRequested((padA, padB));
        });
        // A card dragged to a new place in its group: SlotMoveRequested with
        // the slot and the place in its group's order (HomePage.xaml.cs 88,
        // 619-653), and MainWindow's handler runs (2519-2523).
        // arg: { "SourcePadIndex": n, "TargetVisualPos": n }.
        Add(gw, typeof(PageRoot), "SlotMoveRequested", (_, a, _) =>
        {
            if (TryInt(a, "SourcePadIndex", out int pad) && TryInt(a, "TargetVisualPos", out int pos))
                _home.SlotMoveRequested((pad, pos));
        });
        // Home's engine button: the engine card's flame, and the first
        // page's Start while the engine is off, raise EngineToggleRequested
        // (HomePage.xaml.cs 100, 143-153), and MainWindow runs ToggleEngine
        // (MainWindow.xaml.cs 2508, MainWindow.Automation.cs 371-375). The
        // page sends it to the Dashboard it reads, as HomePage raises it with
        // the Dashboard as its DataContext. No arg.
        Add(gw, typeof(DashboardViewModel), "EngineToggleRequested", (_, _, _) => _home.ToggleEngine());
    }

    /// <summary>A whole number an arg names. InputService checks the slots
    /// and the place itself (SwapSlots and MoveSlot, InputService.cs
    /// 24439-24453 and 24472-24489), so the page's arg is checked here for
    /// its shape only, and a call with a bad one does nothing.</summary>
    static bool TryInt(JsonElement a, string name, out int value)
    {
        value = 0;
        return a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v)
            && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out value);
    }
}
