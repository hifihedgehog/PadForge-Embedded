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
        // The gallery under the Theme row (SettingsPage.xaml 413), made once
        // and put on the Settings page (ThemeGallery.cs). The page reads its
        // Shown alone.
        if (_main.Settings.ThemeGallery == null)
        {
            var gallery = new PadForge.Views.Controls.ThemeGallery();
            _main.Settings.ThemeGallery = gallery;
            gallery.Show(_main.Settings);
        }
        _settingsPage.ThemeGalleryView = _main.Settings.ThemeGallery;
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
        // A theme file's tile's Remove (ThemeGallery.xaml 102-106), which
        // asks and then takes the file off the list and off the card
        // (ThemeGallery.RemoveTile). arg: { "Id": text }, the tile's own.
        Add(gw, typeof(PadForge.Views.Controls.ThemeGallery), "RemoveTile_Click", (o, a, _) =>
        {
            if (StringOf(a, "Id") is string id) ((PadForge.Views.Controls.ThemeGallery)o).RemoveTile(id);
        });
        // A key on a tile while the tile itself has the focus
        // (ThemeGallery.TileKey): Delete, which asks and takes a theme file
        // off the list, or Enter, which opens the builder on it. arg:
        // { "StockIndex": n, "Id": text, "Key": "Delete" or "Enter" }.
        Add(gw, typeof(PadForge.Views.Controls.ThemeGallery), "Tiles_PreviewKeyDown", (o, a, _) =>
        {
            if (a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("StockIndex", out var s) || s.ValueKind != JsonValueKind.Number || !s.TryGetInt32(out int stock))
                return;
            var key = StringOf(a, "Key") switch
            {
                nameof(System.Windows.Input.Key.Delete) => System.Windows.Input.Key.Delete,
                nameof(System.Windows.Input.Key.Enter) => System.Windows.Input.Key.Enter,
                _ => System.Windows.Input.Key.None,
            };
            if (key != System.Windows.Input.Key.None) ((PadForge.Views.Controls.ThemeGallery)o).TileKey(stock, StringOf(a, "Id"), key);
        });
        // A theme file's tile's Edit (ThemeGallery.xaml 97-101), which opens
        // the builder on the file (ThemeGallery.EditTile). arg: { "Id": text },
        // the tile's own.
        Add(gw, typeof(PadForge.Views.Controls.ThemeGallery), "EditTile_Click", (o, a, _) =>
        {
            if (StringOf(a, "Id") is string id) ((PadForge.Views.Controls.ThemeGallery)o).EditTile(id);
        });
        // The reset of the computer's keyboard layout (KeyboardLayouts.cs),
        // whose pick the page sets as Settings.ComputerKeyboard.Layout. No
        // arg.
        Add(gw, typeof(KeyboardLayoutPick), "ResetSetting_Click", (o, _, _) => ((KeyboardLayoutPick)o).Reset());
        // New Theme (SettingsPage.xaml 399-401): NewTheme_Click
        // (SettingsPage.xaml.cs 297) opens the builder on the look in force
        // (ThemeGallery.xaml.cs 332), as Settings.ThemeBuilderDialog
        // (ThemeBuilder.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "NewTheme_Click", (_, _, _) => _settingsPage.NewTheme());
        // The builder, which the page shows from Settings.ThemeBuilderDialog.
        // The page reads what its controls hold, and sets NameBoxText as the
        // name box is typed in, BaseBoxSelectedIndex as a base is picked,
        // GameSearchBoxText as the search box is typed in,
        // PositionSliderValue as Position is dragged, LogoSwitchChecked as
        // Show the Game's Logo is switched, and PickerRed, PickerGreen and
        // PickerBlue as the picker is dragged.
        gw.Only[typeof(ThemeBuilderDialog)] = ThemeBuilderDialog.PageMembers;
        gw.Only[typeof(ThemeBuilderDialog.ShadeRow)] = new[]
        {
            "Label", "Tip", "SwatchName", "SwatchTip", "Picking", "Chip", "HexText", "HexName", "HexMaxLength",
        };
        // A color's swatch. arg: { "Index": n }, the row's place.
        Add(gw, typeof(ThemeBuilderDialog), "Swatch_Click", (o, a, _) =>
        {
            if (IndexOf(a) is int i) ((ThemeBuilderDialog)o).SwatchClick(i);
        });
        // A color's box as it is typed in. arg: { "Index": n, "Text": text }.
        Add(gw, typeof(ThemeBuilderDialog), "Hex_TextChanged", (o, a, _) =>
        {
            if (IndexOf(a) is int i && StringOf(a, "Text") is string text) ((ThemeBuilderDialog)o).HexText(i, text);
        });
        // A color's box losing the focus. arg: { "Index": n }.
        Add(gw, typeof(ThemeBuilderDialog), "Hex_LostFocus", (o, a, _) =>
        {
            if (IndexOf(a) is int i) ((ThemeBuilderDialog)o).HexLostFocus(i);
        });
        // From a File... arg: { "token": text }, the picture file the page
        // posted, marked for an open dialog (PageServer.OpenHeader). The
        // dialog reads it whole within the call (ThemeBuilderDialog.xaml.cs
        // 334), so it goes again when the call ends.
        Add(gw, typeof(ThemeBuilderDialog), "FromFile_Click", (o, a, _) => Picked(a, path => ((ThemeBuilderDialog)o).FromFile(path)));
        // No Picture, Match the Picture, From a Steam Game..., Enable
        // Community Configs, and Enter in the search box. No arg.
        Add(gw, typeof(ThemeBuilderDialog), "NoPicture_Click", (o, _, _) => ((ThemeBuilderDialog)o).NoPicture());
        Add(gw, typeof(ThemeBuilderDialog), "Match_Click", (o, _, _) => ((ThemeBuilderDialog)o).MatchPicture());
        Add(gw, typeof(ThemeBuilderDialog), "FromGame_Click", (o, _, _) => ((ThemeBuilderDialog)o).FromGame());
        Add(gw, typeof(ThemeBuilderDialog), "EnableLookup_Click", (o, _, _) => ((ThemeBuilderDialog)o).EnableLookup());
        Add(gw, typeof(ThemeBuilderDialog), "GameSearchBox_KeyDown", (o, _, _) => ((ThemeBuilderDialog)o).SearchNow());
        // A game picked in the list. arg: { "Index": n, "Name": text }.
        Add(gw, typeof(ThemeBuilderDialog), "GameList_SelectionChanged", (o, a, _) =>
        {
            if (IndexOf(a) is int i && StringOf(a, "Name") is string name) ((ThemeBuilderDialog)o).PickGame(i, name);
        });
        // The resets of Position and Show the Game's Logo. No arg.
        Add(gw, typeof(ThemeBuilderDialog), "ResetPosition_Click", (o, _, _) => ((ThemeBuilderDialog)o).ResetPosition());
        Add(gw, typeof(ThemeBuilderDialog), "ResetLogo_Click", (o, _, _) => ((ThemeBuilderDialog)o).ResetLogo());
        // Save, and Enter. No arg.
        Add(gw, typeof(ThemeBuilderDialog), "SaveButton_Click", (o, _, _) => ((ThemeBuilderDialog)o).Save());
        // Cancel, Escape and its close button. No arg.
        Add(gw, typeof(ThemeBuilderDialog), "Cancel", (o, _, _) => ((ThemeBuilderDialog)o).Cancel());
        // Add Theme... (SettingsPage.xaml 400-402 at 7c6027999): AddTheme_Click
        // (SettingsPage.xaml.cs 268) runs the gallery's AddTheme
        // (ThemeGallery.xaml.cs 341-353), whose file dialog answers with the
        // file the page posted first, marked for an open dialog
        // (PageServer.OpenHeader), since the box's other uploads take only
        // the kinds of file a profile imports. On Windows the dialog lists a
        // file where it is (ThemeManager.cs 167-191). On the box the page's
        // file is kept beside the program under the dialog's extension
        // (Keep), where PadForge stores it by a path from the program's
        // folder (MakeStoredPath, 214-219) and reads it at each start
        // (LoadRegistry, 138-149), and the copy goes again when PadForge did
        // not list it. A file that holds no theme gets PadForge's own
        // notice (349). arg: { "token": text }.
        Add(gw, typeof(SettingsViewModel), "AddTheme_Click", (_, a, _) => AddTheme(StringOf(a, "token")));
        // Save a Copy... (SettingsPage.xaml 405-407): SaveThemeCopy_Click
        // (SettingsPage.xaml.cs 301) runs the gallery's SaveCopy
        // (ThemeGallery.xaml.cs 370-395), whose save box is armed for this
        // call alone (Transfers.cs). When the copy was written, the page gets
        // { "op": "transfer", "name": text, "url": text } and fetches the url
        // once. No arg.
        Add(gw, typeof(SettingsViewModel), "SaveThemeCopy_Click", (_, _, _) =>
        {
            var connection = Connection.Current;
            var save = Transfers.ArmSave();
            try { _settingsPage.SaveThemeCopy(); }
            finally { save.Dispose(); }
            string token = save.Offer();
            if (token == null) return;
            string name = save.Name;
            connection?.Tell("transfer", w =>
            {
                w.WriteString("name", name);
                w.WriteString("url", PageServer.TransferPath + token);
            });
        });
        // Battery Alerts' Test Notification (SettingsPage.xaml 1052-1065):
        // TestBatteryNotify_Click (SettingsPage.xaml.cs 305-306) runs
        // InputService.TestBatteryNotification (InputService.cs 6279-6310),
        // which puts the low-battery notice for the first online device, at
        // the threshold, on the status line and buzzes that device while Also
        // Vibrate the Controller is on. Its tray balloon shows nothing on the
        // box, whose window has no view (shims/BoundaryScreens.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "TestBatteryNotify_Click", (_, _, _) => _core.Input?.TestBatteryNotification());
        // The Controller Database row's Add Rows (SettingsPage.xaml 754-756),
        // which opens the SDL mapping dialog in its Add Rows mode as
        // Settings.SdlMappingDialog (DownloadFrom.cs). The dialog starts with
        // the box's clipboard when its text passes the check
        // (SettingsPage.xaml.cs 350, SdlMappingDialog.xaml.cs 117-118), so the
        // page puts its computer's clipboard there first where it can
        // (SetClipboardText, PageRoot.Clipboard.cs). Its buttons are the SDL
        // mapping dialog's calls (PageRoot.SdlMapping.cs). No arg.
        Add(gw, typeof(SettingsViewModel), "AddDatabaseRows_Click", (_, _, _) => _settingsPage.AddDatabaseRows());
        // Download From's Change (SettingsPage.xaml 721-723), which opens the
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
        // Save the Last 60 Seconds (SettingsPage.xaml 1948-1957, 1961-1973
        // and 2076-2093), by the page's own handlers (SettingsPage.xaml.cs
        // 314-329), which ask MainWindow's recorder lines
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
        // once. No arg.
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
        // Save and Post (61-65): the same save, then the summary on the
        // clipboard and the page where reports go, opened in the browser
        // (RecordingReviewModel.cs 352-357 and 383-385). The review
        // copies and opens after the save's awaits (372-373), where no
        // page's message is being applied, so while its save runs it copies
        // and opens for the page that pressed the button, as the SDL
        // Mapping card's copy does (PageRoot.SdlMapping.cs). That page gets
        // { "op": "clipboard" } and { "op": "open" } as the save ends, then
        // the file's { "op": "transfer" }. A save that does not happen
        // copies and opens nothing (355-356). No arg.
        Add(gw, typeof(RecordingReviewModel), "SaveAndPost_Click", async (o, _, _) =>
        {
            var review = (RecordingReviewModel)o;
            if (!review.CanSave) return;
            var connection = Connection.Current;
            var copyText = review.CopyText;
            var openPage = review.OpenPage;
            review.CopyText = text =>
            {
                copyText?.Invoke(text);
                if (Connection.Current == null) connection?.Tell("clipboard", w => w.WriteString("text", text));
            };
            review.OpenPage = url => connection?.Tell("open", w => w.WriteString("url", PageOpen.Address(url)));
            Task saving;
            var save = Transfers.ArmSave();
            try { saving = review.SaveAndPostAsync(); }
            finally { save.Dispose(); }
            try { await saving; }
            finally
            {
                review.CopyText = copyText;
                review.OpenPage = openPage;
            }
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
        // The part shown, line by line (RecordingReviewView.xaml 132-168).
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
        // The letters typed on that list, which WPF's text search looks up
        // over every item (TextSearch.cs, FindMatchingPrefix). The page
        // holds only the lines near the ones it shows, so it keeps the
        // letters and the box looks. A part of millions of lines takes a
        // while to go through, so the look runs beside the page's calls and
        // stops once the part or the review is no longer shown. The answer
        // goes to the page that asked: { "op": "lineFound", "id": the
        // review, "shown": the part's row, "ask": n, "at": the line or -1,
        // "used": whether it starts with Next }.
        // arg: { "From": n, "Next": letters, "Prior": letters, "Ask": n }.
        Add(gw, typeof(RecordingReviewModel), "ShownLines_Find", (o, a, ids) =>
        {
            var review = (RecordingReviewModel)o;
            var shown = review.Shown;
            var page = Connection.Current;
            if (page == null || shown == null || a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("From", out var f) || f.ValueKind != JsonValueKind.Number || !f.TryGetInt32(out int from)
                || !a.TryGetProperty("Ask", out var n) || n.ValueKind != JsonValueKind.Number || !n.TryGetInt32(out int ask)
                || !a.TryGetProperty("Next", out var t) || t.ValueKind != JsonValueKind.String
                || !a.TryGetProperty("Prior", out var p) || p.ValueKind != JsonValueKind.String)
                return;
            string next = t.GetString(), prior = p.GetString();
            if (next.Length == 0) return;
            var lines = review.ShownLines;
            long reviewId = ids.Of(review), shownId = ids.Of(shown);
            _ = Task.Run(() =>
            {
                var (at, used) = FindLine(lines, from, next, prior,
                    () => ReferenceEquals(_main.RecordingReview, review) && ReferenceEquals(review.Shown, shown));
                page.Tell("lineFound", w =>
                {
                    w.WriteNumber("id", reviewId);
                    w.WriteNumber("shown", shownId);
                    w.WriteNumber("ask", ask);
                    w.WriteNumber("at", at);
                    w.WriteBoolean("used", used);
                });
            });
        });
    }

    /// <summary>WPF's look for a typed prefix (TextSearch.cs,
    /// FindMatchingPrefix): the first line that starts with next in any
    /// case, from the line from on and round the part, else the first past
    /// from that starts with prior, when there is one. The box holds no
    /// language's data, so letters compare by their case alone. A file that
    /// stops reading finds nothing.</summary>
    static (int At, bool Used) FindLine(IReadOnlyList<string> lines, int from, string next, string prior, Func<bool> goOn)
    {
        int total = lines.Count, fallback = -1;
        if (from < 0) return (-1, false);
        try
        {
            for (int i = from; i < total;)
            {
                if ((i & 1023) == 0 && !goOn()) return (-1, false);
                string line = lines[i];
                if (line.StartsWith(next, StringComparison.OrdinalIgnoreCase)) return (i, true);
                if (prior.Length > 0 && fallback < 0 && i != from && line.StartsWith(prior, StringComparison.OrdinalIgnoreCase)) fallback = i;
                if (++i >= total) i = 0;
                if (i == from) break;
            }
        }
        catch (IOException) { return (-1, false); }
        return (fallback, false);
    }

    /// <summary>Add Theme with the file the page posted: kept beside the
    /// program (Keep), it answers the gallery's file dialog. A copy this
    /// call made goes again when the dialog did not take it or PadForge did
    /// not list it, as Add Package... drops a file that is no package
    /// (AddPackages). Without a file the dialog answers as canceled.</summary>
    void AddTheme(string token)
    {
        string upload = null;
        try
        {
            string kept = null;
            bool made = false;
            if (token != null && Transfers.TakeUpload(token, out upload))
                kept = Keep(upload, PadForge.Common.Themes.ThemeFile.Extension, ProgramFolder, out made);
            if (kept == null)
            {
                _settingsPage.AddTheme();
                return;
            }
            bool used;
            using (var open = Transfers.ArmOpen(kept))
            {
                _settingsPage.AddTheme();
                used = open.Used;
            }
            if (made && (!used || !ThemeListed(kept))) TryDelete(kept);
        }
        finally
        {
            if (upload != null) Transfers.Remove(upload);
        }
    }

    /// <summary>An object arg's Index, a whole number, or null.</summary>
    static int? IndexOf(JsonElement a) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("Index", out var v) && v.ValueKind == JsonValueKind.Number
            && v.TryGetInt32(out int i) ? i : null;

    /// <summary>Deletes a theme file whose tile was removed. Only one that
    /// lies beside the settings, as every theme the page added or built does,
    /// and that no other tile lists.</summary>
    internal static void DropTheme(string path)
    {
        if (string.Equals(Path.GetDirectoryName(Path.GetFullPath(path)), Path.TrimEndingDirectorySeparator(Path.GetFullPath(ProgramFolder)), StringComparison.Ordinal)
            && !ThemeListed(path)) TryDelete(path);
    }

    /// <summary>Whether a theme file PadForge lists is the file there.</summary>
    static bool ThemeListed(string path)
    {
        string full = Path.GetFullPath(path);
        return PadForge.Common.Themes.ThemeManager.SaveRegistry().Any(f =>
            PadForge.Common.Themes.ThemeManager.ResolvePath(f.Path) is string at
            && string.Equals(Path.GetFullPath(at), full, StringComparison.Ordinal));
    }
}
