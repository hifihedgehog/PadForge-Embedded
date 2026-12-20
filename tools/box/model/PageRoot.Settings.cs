// The Settings page's calls on the page's root: the steps of
// SettingsPage.xaml.cs that the page's buttons run, and those of Read Your
// Recording and Home's waiting recording card, which the Settings page's
// recordings open.
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using BoxModel.Channel;
using PadForge.Common.Recording;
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

    /// <summary>The most lines of a recording's part that one read sends,
    /// the box's own number. The list shows about 22 at a time.</summary>
    const int MostLinesRead = 500;

    partial void ConfigureSettings(GraphWriter gw)
    {
        _settingsPage ??= new SettingsPage { DataContext = _main.Settings };
        // The gallery under the Theme row (SettingsPage.xaml 411), made once
        // and put on the Settings page (ThemeGallery.cs). The page reads its
        // Shown alone.
        if (_main.Settings.ThemeGallery == null)
        {
            var gallery = new PadForge.Views.Controls.ThemeGallery();
            _main.Settings.ThemeGallery = gallery;
            gallery.Show(_main.Settings);
        }
        gw.Only[typeof(PadForge.Views.Controls.ThemeGallery)] = PadForge.Views.Controls.ThemeGallery.PageMembers;
        // A tile the page picks with a click or an arrow key, which the
        // gallery's list selects and puts on (ThemeGallery.Pick). arg:
        // { "StockIndex": n, "Id": text }, the tile's own.
        Add(gw, typeof(PadForge.Views.Controls.ThemeGallery), "Tiles_SelectionChanged", (o, a, _) =>
        {
            if (a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("StockIndex", out var s) || s.ValueKind != JsonValueKind.Number || !s.TryGetInt32(out int stock))
                return;
            string id = a.TryGetProperty("Id", out var i) && i.ValueKind == JsonValueKind.String ? i.GetString() : null;
            ((PadForge.Views.Controls.ThemeGallery)o).Pick(stock, id);
        });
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
        // The Diagnostics card's Start or Stop Recording, Save a Snapshot and
        // Save the Last 60 Seconds (SettingsPage.xaml 1946-1955, 1959-1971
        // and 2074-2091), by the page's own handlers (SettingsPage.xaml.cs
        // 283-298), which ask MainWindow's recorder lines
        // (MainWindow.ProblemRecording.cs 138-161). What they make opens in
        // Read Your Recording, the main view model's RecordingReview. No arg.
        Add(gw, typeof(SettingsViewModel), "RecordProblem_Click", (_, _, _) => _settingsPage.RecordProblem());
        Add(gw, typeof(SettingsViewModel), "SaveDiagSnapshot_Click", (_, _, _) => _settingsPage.SaveDiagSnapshot());
        Add(gw, typeof(SettingsViewModel), "SaveLastMinute_Click", (_, _, _) => _settingsPage.SaveLastMinute());
        // Home's waiting recording card's Review and Delete
        // (RecordingWaitingCard.xaml.cs 21-29), which MainWindow takes
        // (MainWindow.ProblemRecording.cs 104-109). The card reads the
        // Dashboard view model's WaitingRecording. No arg.
        Add(gw, typeof(DashboardViewModel), "RecordingReview_Click", (_, _, _) => _core.HomePageView.RecordingWaitingCard.Review());
        Add(gw, typeof(DashboardViewModel), "RecordingDelete_Click", (_, _, _) => _core.HomePageView.RecordingWaitingCard.Delete());
        // Read Your Recording's calls, as RecordingReviewView.xaml.cs 49-71
        // passes the clicks to the review its view shows. A part's Show
        // (49-53). No arg: the call names the part's row.
        Add(gw, typeof(RecordingReviewModel.PartRow), "ShowPart_Click", (o, _, _) => _main.RecordingReview?.Select((RecordingReviewModel.PartRow)o));
        // Save (55-59), with the file handed to the page that asked. The
        // review's save box is armed for this call alone (Transfers.cs), and
        // the review asks it before its first wait (RecordingReviewModel.cs
        // 361-362), so the box's path comes back before the copy runs off
        // the dispatcher's thread. When the copy was written, the page gets
        // { "op": "transfer", "name": text, "url": text } and fetches the url
        // once. Save and Post (61-65) is left out:
        // nothing about the box goes to a public page before it is
        // announced. No arg.
        Add(gw, typeof(RecordingReviewModel), "Save_Click", async (o, _, _) =>
        {
            var connection = Connection.Current;
            Task saving;
            var save = Transfers.ArmSave();
            try { saving = ((RecordingReviewModel)o).SaveAsync(); }
            finally { save.Dispose(); }
            await saving;
            string token = save.Offer();
            if (token == null) return;
            string name = save.Name;
            connection?.Tell("transfer", w =>
            {
                w.WriteString("name", name);
                w.WriteString("url", PageServer.TransferPath + token);
            });
        });
        // Copy Summary (67), whose text goes to the page's clipboard through
        // the box's (ShellLaunch.SetClipboardText, WpfShims.Drawing.cs). No
        // arg.
        Add(gw, typeof(RecordingReviewModel), "CopySummary_Click", (o, _, _) => ((RecordingReviewModel)o).CopySummary());
        // Delete (69). No arg.
        Add(gw, typeof(RecordingReviewModel), "Delete_Click", (o, _, _) => ((RecordingReviewModel)o).Delete());
        // The X (71), and Escape. No arg.
        Add(gw, typeof(RecordingReviewModel), "Close_Click", (_, _, _) => _core.CloseRecordingReview());
        // The part shown, line by line (RecordingReviewView.xaml 132-164).
        // PadForge's ListBox virtualizes, and asks the review's line list
        // only for the lines it shows, by index (RecordingReview.cs 304-335).
        // A part can run to millions of lines (MostLines, RecordingReview.cs
        // 125), so the review goes to the page without its ShownLines, and
        // the page asks for the lines it shows in the same way. Each line
        // comes with its percent words, as the list's converter gives them
        // (RecordingPercentConverter.cs 11-12). The answer goes to the page
        // that asked: { "op": "lines", "id": the review, "shown": the part's
        // row, "total": n, "from": n, "lines": [[line, percent], ...] }, at
        // most MostLinesRead of them. arg: { "From": n, "Count": n }.
        gw.Only[typeof(RecordingReviewModel)] = AllBut(typeof(RecordingReviewModel), "ShownLines");
        Add(gw, typeof(RecordingReviewModel), "ShownLines_Read", (o, a, ids) =>
        {
            var review = (RecordingReviewModel)o;
            var shown = review.Shown;
            if (shown == null || a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("From", out var f) || f.ValueKind != JsonValueKind.Number || !f.TryGetInt32(out int from)
                || !a.TryGetProperty("Count", out var c) || c.ValueKind != JsonValueKind.Number || !c.TryGetInt32(out int count))
                return;
            var lines = review.ShownLines;
            int total = lines.Count;
            from = Math.Clamp(from, 0, total);
            count = Math.Clamp(count, 0, Math.Min(MostLinesRead, total - from));
            var read = new (string Line, string Percent)[count];
            try
            {
                for (int i = 0; i < count; i++)
                {
                    string line = lines[from + i];
                    read[i] = (line, RecordingPercent.Of(line));
                }
            }
            catch (IOException) { return; }
            long reviewId = ids.Of(review), shownId = ids.Of(shown);
            Connection.Current?.Tell("lines", w =>
            {
                w.WriteNumber("id", reviewId);
                w.WriteNumber("shown", shownId);
                w.WriteNumber("total", total);
                w.WriteNumber("from", from);
                w.WriteStartArray("lines");
                foreach (var (line, percent) in read)
                {
                    w.WriteStartArray();
                    w.WriteStringValue(line);
                    w.WriteStringValue(percent);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
            });
        });
    }
}
