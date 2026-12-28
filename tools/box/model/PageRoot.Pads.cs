// What each pad the sidebar lists needs before the page reads it.
using System;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The facts of the device picked in the pad's Driven by list,
    /// by which the pad page shows and hides its groups. PadPage's own lines
    /// work them out for this pad, now and on each change that moves them
    /// (SelectedDeviceCaps.cs). And each section's last tab, raised as it
    /// moves, by which the page's section buttons open a section where it
    /// was left (Sections.cs). And the Centering card's chart lines, which
    /// the page draws the chart from (CenteringChart.cs). And the rows a
    /// Keyboard + Mouse slot's table leaves out (KbmRows.cs), and that slot's
    /// picture (KbmPicture.cs). And the saved inputs of its cards in words
    /// (InputWords.cs). And the layer of the Engage card, once its layer is
    /// gone (Layers.cs).</summary>
    partial void Wire(PadViewModel pad)
    {
        pad.WireSelectedDeviceCaps();
        pad.WireLastTabs();
        pad.WireCenteringChart();
        pad.WireKbmRows();
        pad.WireKbmPicture();
        pad.WireInputWords();
        pad.WireGyroLayer();
    }

    /// <summary>A pick of the entry a list of inputs already shows, or the
    /// list of a macro's axis directions, ends the recording for the input the
    /// list sets, as a pick of another entry does in its setter, and the next
    /// press replaces nothing (InputListPick.cs).
    /// arg: the property the list writes. The Shift Layer window's lists are
    /// named for themselves there, so theirs lose what the page adds to the
    /// name (Layers.cs).</summary>
    partial void ConfigurePicks(GraphWriter gw)
    {
        foreach (var type in new[] { typeof(MappingItem), typeof(MappingSourceItem), typeof(PadViewModel), typeof(MacroItem),
            typeof(MacroAction), typeof(MacroExpressionVariable), typeof(MenuEditorItem), typeof(KeyboardInputRow), typeof(ShiftActivatorDialog) })
            Add(gw, type, "PickedAgain", (o, a, _) =>
            {
                if (a.ValueKind == JsonValueKind.String) ((IRecordedInputs)o).EndRecording(a.GetString().Replace("SelectedItem", ""));
            });
    }
}
