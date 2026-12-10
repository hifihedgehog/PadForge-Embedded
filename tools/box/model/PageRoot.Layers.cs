// The layer bar's calls on the page's root: PadForge's own handlers add,
// configure, rename and delete the pad's shift layers on the pad's page
// (Layers.cs, lines.json PadPage.Layers.cs). The page shows the Shift Layer
// window, the rename popup and the delete's confirm, and makes each call
// where the handler goes on past its dialog.
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Engine.Data;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureLayers(GraphWriter gw)
    {
        // The Shift Layer window's Save after + Shift Layer
        // (PadPage.xaml.cs 3239-3291): AddShiftLayer_Click on the pad's page.
        // arg: the window's Result, an object of ShiftActivator's property
        // names (ShiftActivator.cs). The box derives its LayerMask.
        Add(gw, typeof(PadViewModel), "AddShiftLayer_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.AddShiftLayer_Click(ActivatorOf(a)));
        // The window's Save after a tab's Configure (3394-3538). arg:
        // {"mask": the tab's mask, "result": the window's Result}.
        Add(gw, typeof(PadViewModel), "ShiftLayer_Configure_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Configure_Click(StringOf(a, "mask"),
                a.ValueKind == JsonValueKind.Object && a.TryGetProperty("result", out var r) ? ActivatorOf(r) : null));
        // A tab's Rename (3648-3688), which opens the pad's
        // RenameLayerPopup. arg: {"mask": the tab's mask}.
        Add(gw, typeof(PadViewModel), "ShiftLayer_Rename_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Rename_Click(StringOf(a, "mask")));
        // The popup's Save, and Enter in its box (3690-3696 and 3704-3748).
        // arg: {"text": the box's text}.
        Add(gw, typeof(PadViewModel), "RenameLayerSave_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.RenameLayerSave_Click(StringOf(a, "text")));
        // The popup's Cancel, and Escape in its box (3697-3701 and
        // 3750-3754). No arg.
        Add(gw, typeof(PadViewModel), "RenameLayerCancel_Click", (o, _, _) =>
            ((PadViewModel)o).LayersPage?.RenameLayerCancel_Click());
        // The confirm's Delete after a tab's Delete or the window's Delete
        // Layer (3917-3972). arg: {"mask": the layer's mask}.
        Add(gw, typeof(PadViewModel), "ConfirmAndDeleteLayer", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ConfirmAndDeleteLayer(StringOf(a, "mask")));
    }

    /// <summary>A ShiftActivator from an object of its property names,
    /// converted as the channel converts a command's argument (Channel.cs,
    /// TryConvert). A property the object leaves out keeps the class's
    /// default. Null for anything but an object.</summary>
    static ShiftActivator ActivatorOf(JsonElement a) =>
        a.ValueKind == JsonValueKind.Object ? JsonSerializer.Deserialize<ShiftActivator>(a.GetRawText()) : null;

    /// <summary>An object arg's string member, or null.</summary>
    static string StringOf(JsonElement a, string name) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString() : null;
}
