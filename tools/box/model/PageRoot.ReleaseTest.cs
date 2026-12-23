// The Release Test's calls on the page's root. The Centering card's foot runs
// PadForge's own handler on the pad's page, which opens PadForge's Release
// Test window, the pad's ReleaseTestDialog (ReleaseTest.cs). The page shows
// the window and works it through the window's members and calls.
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureReleaseTest(GraphWriter gw)
    {
        // The Centering card's foot, Release Test (PadPage.xaml 8491-8523):
        // CenteringReleaseTest_Click (PadPage.xaml.cs 2772-2781) on the
        // pad's page opens the window on the selected wheel. No arg.
        Add(gw, typeof(PadViewModel), "CenteringReleaseTest_Click", (o, _, _) =>
            ((PadViewModel)o).ReleaseTestPage?.CenteringReleaseTest_Click());

        // The window: its title, its subtitle, its chart's lines and what
        // its controls hold (ReleaseTest.cs), and none of the window's own
        // members.
        gw.Only[typeof(ReleaseTestDialog)] = ReleaseTestDialog.PageMembers;
        // Start and Run Again, and Enter while Start is the default
        // (ReleaseTestDialog.xaml 20-22 and 25-27). No arg.
        Add(gw, typeof(ReleaseTestDialog), "Start_Click", (o, _, _) => ((ReleaseTestDialog)o).Start());
        // Stop (28-30). No arg.
        Add(gw, typeof(ReleaseTestDialog), "Stop_Click", (o, _, _) => ((ReleaseTestDialog)o).Stop());
        // Apply, and Enter once it is the default (31-33). No arg.
        Add(gw, typeof(ReleaseTestDialog), "Apply_Click", (o, _, _) => ((ReleaseTestDialog)o).Apply());
        // Cancel, Escape and the window's close button (23-24). No arg.
        Add(gw, typeof(ReleaseTestDialog), "Cancel", (o, _, _) => ((ReleaseTestDialog)o).Cancel());
    }

    /// <summary>The last page has closed. A Release Test window still open
    /// is canceled, which stops a test that runs: the wheel turns by itself
    /// while one runs, and PadForge closes its window by any way only with
    /// the test stopped (ReleaseTestDialog.xaml.cs 22-24 and 52-56). On the
    /// box the page is the window's only way to be seen, so a test with no
    /// page left would run unwatched.</summary>
    internal void LastPageClosed()
    {
        foreach (var pad in Pads) pad.ReleaseTestDialog?.Cancel();
        // No page shows the pads of the Touch Controller either.
        FollowTouchController(null);
        // A Bluetooth search runs only while a page shows the pairing part.
        _bluetooth?.Search(false);
        // The first page that opens has them looked at again
        // (PageRoot.RemotePlay.cs).
        _playLooks?.Stop();
    }
}
