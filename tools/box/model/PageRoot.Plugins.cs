// The Extras page's Plugins (#600): the two steps the page takes in code.
// Everything else on Plugins is the Dashboard view model's own
// (DashboardViewModel.Plugins.cs): the switches, the Test Controller's
// settings (TestControllerSettings), Replay's lines and its Play and Stop.
using System;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using BoxModel.Channel;
using PadForge.Services.Plugins;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The posted recording Replay has open. Replay reads its file
    /// again at every Play and every repeat (Replay.cs, PlayOnce), so the
    /// file stays until another takes its place. The folder posted files
    /// stand in is emptied at the next start (Transfers.Start), and PadForge
    /// opens no recording by itself at a start.</summary>
    string _replayUpload;

    partial void ConfigurePlugins(GraphWriter gw)
    {
        _extrasPage ??= new ExtrasPage { DataContext = _main.Dashboard };
        _extrasPage.NoticeSettings = _main.Settings;
        // Open a Recording... (ExtrasPage.xaml 4170): OpenRecording_Click
        // (ExtrasPage.xaml.cs 585-603, lines.json ExtrasPage.Plugins.cs),
        // whose file dialog answers with the file the page posted
        // (Transfers.cs, ArmOpen), or Cancel without one. A recording that
        // does not open shows PadForge's notice as Settings.ConfirmDialog,
        // which the page shows over any page.
        // arg: { "token" }, the file the page posted.
        Add(gw, typeof(DashboardViewModel), "OpenRecording_Click", async (_, a, _) =>
        {
            if (!Transfers.TakeUpload(StringOf(a, "token"), out string upload)) return;
            try
            {
                Task opened;
                using (Transfers.ArmOpen(upload)) opened = _extrasPage.OpenRecording();
                await opened;
            }
            finally
            {
                string open = PluginsController.Current?.BuiltIns.File?.Path;
                if (!string.Equals(open, upload, StringComparison.Ordinal)) Transfers.Remove(upload);
                else
                {
                    if (_replayUpload != null) Transfers.Remove(_replayUpload);
                    _replayUpload = upload;
                }
            }
        });
        // A pad of By Hand's (PluginSettingsView.xaml 260), which writes
        // both of its axes as one value (PluginSettingItems.cs 216-232). The
        // item's Value holds them as text, X then Y, each -100 to 100.
        // arg: { "x", "y" }.
        Add(gw, typeof(PluginSettingItem), "SetPad", (o, a, _) =>
        {
            if (a.ValueKind == JsonValueKind.Object
                && a.TryGetProperty("x", out var x) && x.ValueKind == JsonValueKind.Number
                && a.TryGetProperty("y", out var y) && y.ValueKind == JsonValueKind.Number)
                ((PluginSettingItem)o).SetPad(x.GetDouble(), y.GetDouble());
        });
    }
}
