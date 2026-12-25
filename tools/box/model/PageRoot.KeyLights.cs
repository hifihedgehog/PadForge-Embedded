// The page's calls on a key picture (KeyLights.cs): what the picture's own
// handlers take in PadForge (KeyLightsView.cs), from the picture the page
// draws (pages/key-lights.js).
using System.Collections.Generic;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureKeyLights(GraphWriter gw)
    {
        // A click on a light, its ClickBorder's Click (KeyLightsView.cs
        // 455-459). arg: { "index": n }, the light's index in the map.
        Add(gw, typeof(KeyLightsView), "Click", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((KeyLightsView)o).Click(index);
        });
        // A drag's end (OnCanvasUp, 679-692). arg: { "indexes": [n, ...] },
        // the lights whose boxes the band meets.
        Add(gw, typeof(KeyLightsView), "DragEnd", (o, a, _) =>
        {
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("indexes", out var list)
                || list.ValueKind != JsonValueKind.Array) return;
            var covered = new List<int>();
            foreach (var item in list.EnumerateArray())
                if (item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out int index)) covered.Add(index);
            ((KeyLightsView)o).DragEnd(covered);
        });
        // A key pressed while the picture has the focus (OnPreviewKeyDown,
        // 707-728). arg: { "scanKey": n, "vk": n, "repeat": bool }, the scan
        // key as a key message carries it (0x100 for the E0 form, 0 for
        // none) and its key code.
        Add(gw, typeof(KeyLightsView), "KeyDown", (o, a, _) =>
        {
            if (!TryInt(a, "scanKey", out int scanKey) || !TryInt(a, "vk", out int vk)) return;
            if (scanKey < 0 || scanKey > 0x1FF || vk < 0 || vk > 0xFF) return;
            bool repeat = a.TryGetProperty("repeat", out var r) && r.ValueKind == JsonValueKind.True;
            ((KeyLightsView)o).KeyDown(scanKey, vk, repeat);
        });
        // Ctrl+Tab or Ctrl+Shift+Tab while picking (714-723). No arg.
        Add(gw, typeof(KeyLightsView), "LeaveByTab", (o, _, _) => ((KeyLightsView)o).LeaveByTab());
        // A key released (OnPreviewKeyUp, 747-758). arg: { "scanKey": n,
        // "vk": n }.
        Add(gw, typeof(KeyLightsView), "KeyUp", (o, a, _) =>
        {
            if (!TryInt(a, "scanKey", out int scanKey) || !TryInt(a, "vk", out int vk)) return;
            if (scanKey < 0 || scanKey > 0x1FF || vk < 0 || vk > 0xFF) return;
            ((KeyLightsView)o).KeyUp(scanKey, vk);
        });
        // The picture has the focus, said again while it lasts, for the keys
        // of the keyboards at the box. No arg.
        Add(gw, typeof(KeyLightsView), "Focused", (o, _, _) => ((KeyLightsView)o).Focused());
        // The focus left the picture (141-145). No arg.
        Add(gw, typeof(KeyLightsView), "FocusLost", (o, _, _) => ((KeyLightsView)o).FocusLost());
    }
}
