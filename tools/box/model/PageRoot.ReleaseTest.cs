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
        // The Centering card's foot, Release Test (PadPage.xaml 8495-8527):
        // CenteringReleaseTest_Click (PadPage.xaml.cs 2800-2809) on the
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

    /// <summary>The last page has closed. What goes on by itself while a
    /// window is open, and only that window can end, ends here, since on the
    /// box a page is a window's only way to be seen. A window that only holds
    /// what was typed in it stays for the next page.</summary>
    internal void LastPageClosed()
    {
        // Every slot's pad, not only those the sidebar lists now.
        foreach (var pad in _main.Pads)
        {
            // The wheel turns by itself while a test runs, and PadForge closes
            // the window by any way only with the test stopped
            // (ReleaseTestDialog.xaml.cs 22-24 and 52-56).
            pad.ReleaseTestDialog?.Cancel();
            // The engine hands the recorder every pass of a touchpad.
            pad.TouchpadRecorder?.Cancel();
            // Map All takes the next input pressed as a mapping.
            if (pad.IsMapAllActive) pad.StopMapAll();
        }
        // One light stays lit over every controller's color while Map Key
        // Lights asks for its key, and no tag runs its macro while NFC Tags is
        // open.
        _main.Devices?.MapKeyLightsDialog?.PressClose();
        _main.Devices?.RegisterNfcTagDialog?.PressClose();
        // No page shows the pads of the Touch Controller either.
        NoTouchController();
        // The Pair dialog closes, and with it PadForge's own search for a Wii
        // controller. The box's own runs only while a page shows it.
        ClosePair();
        _bluetooth?.Search(false);
        // The first page that opens has them looked at again
        // (PageRoot.RemotePlay.cs).
        _playLooks?.Stop();
    }
}
