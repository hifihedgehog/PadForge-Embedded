// The Settings page's calls on the page's root: the steps of
// SettingsPage.xaml.cs that the page's buttons run.
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureSettings(GraphWriter gw)
    {
        // Battery Alerts' Test Notification (SettingsPage.xaml 1050-1063):
        // TestBatteryNotify_Click (SettingsPage.xaml.cs 274-275) runs
        // InputService.TestBatteryNotification (InputService.cs 6238-6269),
        // which puts the low-battery notice for the first online device, at
        // the threshold, on the status line and buzzes that device while Also
        // Vibrate the Controller is on. Its tray balloon shows nothing on the
        // box, whose window has no view (shims/BoundaryScreens.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "TestBatteryNotify_Click", (_, _, _) => _core.Input?.TestBatteryNotification());
    }
}
