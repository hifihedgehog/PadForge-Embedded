// Home's card moves and the About page's version on the page's root. The
// calls and the version run MainWindow's own lines, which MainWindowHome
// carries (lines.json, MainWindow.Home.cs, written by
// a script).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The SettingsViewModel members the About page reads: the
    /// version beside the name and the build line under the pointer
    /// (AboutPage.xaml 85-86, whose DataContext is MainViewModel.Settings,
    /// MainWindow.xaml.cs 354). The rest of the Settings page's model stays
    /// off the graph.</summary>
    public static readonly string[] SettingsMembers = { "VersionNumber", "ApplicationVersion" };

    /// <summary>MainWindow's steps for these calls, made once for the root,
    /// since Configure runs for each page connection.</summary>
    PadForge.MainWindowHome _home;

    partial void ConfigureHome(GraphWriter gw)
    {
        gw.Only[typeof(SettingsViewModel)] = SettingsMembers;
        if (_home == null)
        {
            _home = new PadForge.MainWindowHome(_core);
            // MainWindow sets the version once, as its window loads
            // (OnLoaded, MainWindow.xaml.cs 3469, 3514-3515).
            _home.SetVersion();
        }
        // A card dragged onto another card of its group: HomePage raises
        // SlotSwapRequested with both slots (HomePage.xaml.cs 79, 606-612),
        // and MainWindow's handler runs (MainWindow.xaml.cs 2508-2512).
        // arg: { "PadIndexA": n, "PadIndexB": n }.
        Add(gw, typeof(PageRoot), "SlotSwapRequested", (_, a, _) =>
        {
            if (TryInt(a, "PadIndexA", out int padA) && TryInt(a, "PadIndexB", out int padB))
                _home.SlotSwapRequested((padA, padB));
        });
        // A card dragged to a new place in its group: SlotMoveRequested with
        // the slot and the place in its group's order (HomePage.xaml.cs 82,
        // 613-647), and MainWindow's handler runs (2514-2518).
        // arg: { "SourcePadIndex": n, "TargetVisualPos": n }.
        Add(gw, typeof(PageRoot), "SlotMoveRequested", (_, a, _) =>
        {
            if (TryInt(a, "SourcePadIndex", out int pad) && TryInt(a, "TargetVisualPos", out int pos))
                _home.SlotMoveRequested((pad, pos));
        });
        // Home's engine button: the engine card's flame, and the first
        // page's Start while the engine is off, raise EngineToggleRequested
        // (HomePage.xaml.cs 91, 134-144), and MainWindow runs ToggleEngine
        // (MainWindow.xaml.cs 2501, MainWindow.Automation.cs 340-344). The
        // page sends it to the Dashboard it reads, as HomePage raises it with
        // the Dashboard as its DataContext. No arg.
        Add(gw, typeof(DashboardViewModel), "EngineToggleRequested", (_, _, _) => _home.ToggleEngine());
    }

    /// <summary>A whole number an arg names. InputService checks the slots
    /// and the place itself (SwapSlots and MoveSlot, InputService.cs
    /// 23056-23070 and 23089-23106), so the page's arg is checked here for
    /// its shape only, and a call with a bad one does nothing.</summary>
    static bool TryInt(JsonElement a, string name, out int value)
    {
        value = 0;
        return a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v)
            && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out value);
    }
}
