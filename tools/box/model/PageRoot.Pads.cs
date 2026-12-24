// What each pad the sidebar lists needs before the page reads it.
using PadForge.ViewModels;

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
}
