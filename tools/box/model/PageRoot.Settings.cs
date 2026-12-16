// The Settings page's calls on the page's root: the steps of
// SettingsPage.xaml.cs that the page's buttons run.
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The Settings page for the Settings view model, made once for
    /// the root, since Configure runs for each page connection. Its
    /// Controller Database handlers are PadForge's own (lines.json
    /// SettingsPage.ControllerDatabase.cs).</summary>
    SettingsPage _settingsPage;

    partial void ConfigureSettings(GraphWriter gw)
    {
        _settingsPage ??= new SettingsPage { DataContext = _main.Settings };
        // Battery Alerts' Test Notification (SettingsPage.xaml 1050-1063):
        // TestBatteryNotify_Click (SettingsPage.xaml.cs 274-275) runs
        // InputService.TestBatteryNotification (InputService.cs 6238-6269),
        // which puts the low-battery notice for the first online device, at
        // the threshold, on the status line and buzzes that device while Also
        // Vibrate the Controller is on. Its tray balloon shows nothing on the
        // box, whose window has no view (shims/BoundaryScreens.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "TestBatteryNotify_Click", (_, _, _) => _core.Input?.TestBatteryNotification());
        // The Controller Database row's Add Rows (SettingsPage.xaml 752-754),
        // which opens the SDL mapping dialog in its Add Rows mode as
        // Settings.SdlMappingDialog (DownloadFrom.cs). The dialog starts with
        // the box's clipboard when its text passes the check
        // (SettingsPage.xaml.cs 319, SdlMappingDialog.xaml.cs 117-118), so the
        // page puts its computer's clipboard there first where it can
        // (SetClipboardText, PageRoot.Clipboard.cs). Its buttons are the SDL
        // mapping dialog's calls (PageRoot.SdlMapping.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "AddDatabaseRows_Click", (_, _, _) => _settingsPage.AddDatabaseRows());
        // Download From's Change (SettingsPage.xaml 719-721), which opens the
        // Download From dialog as Settings.DownloadFromDialog
        // (DownloadFrom.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "ChangeDatabaseAddress_Click", (_, _, _) => _settingsPage.ChangeDatabaseAddress());
        // The Download From dialog, which the page shows from
        // Settings.DownloadFromDialog. The page reads what its controls hold,
        // and sets AddressBoxText as the box is typed in.
        gw.Only[typeof(DownloadFromDialog)] = DownloadFromDialog.PageMembers;
        // Its OK, and Enter. No arg.
        Add(gw, typeof(DownloadFromDialog), "Ok_Click", (o, _, _) => ((DownloadFromDialog)o).Ok());
        // Its Cancel, Escape and its close button. No arg.
        Add(gw, typeof(DownloadFromDialog), "Cancel", (o, _, _) => ((DownloadFromDialog)o).Cancel());
    }
}
