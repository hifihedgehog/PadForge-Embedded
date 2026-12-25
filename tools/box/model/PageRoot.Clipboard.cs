// Each pad's Copy, Paste and Copy From, and the Macros tab's. The buttons
// are the pad's own commands, which the page invokes, and PadForge's
// handlers take their events (lines.json MainWindow.Pads.cs). They read and
// write the box's clipboard (WpfShims.Drawing.cs), and Copy From opens a
// dialog the page shows (CopyFrom.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>MainWindow's steps for each pad's Copy and Paste, made once
    /// for the root, since Configure runs for each page connection.</summary>
    PadForge.MainWindowPads _pads;

    partial void ConfigurePads(GraphWriter gw)
    {
        if (_pads == null)
        {
            _pads = new PadForge.MainWindowPads(_core);
            // MainWindow takes each pad's copy and paste events once, as its
            // window is made (MainWindow.xaml.cs 2383-2393).
            _pads.Subscribe();
        }
        // A paste of text the page read from its own computer's clipboard,
        // which the box cannot read: PadForge's paste of given text
        // (PadViewModel.cs 8867 and 6399 at bb59658c8), the path its program's Paste
        // takes. Copied settings run past the 64 KB a page's message may
        // hold, so the page posts the text to /transfer/ with the
        // X-PadForge-Paste header first (PageServer.cs) and the call names the
        // answer: arg { "token" }. A token reads once. The settings paste
        // runs only when the pad's Paste could (8857-8861). The box's
        // clipboard keeps what it held.
        Add(gw, typeof(PadViewModel), "PasteSettingsText", (o, a, _) =>
        {
            var pad = (PadViewModel)o;
            if (Transfers.TakePaste(StringOf(a, "token")) is string text && pad.PasteSettingsCommand.CanExecute(null))
                pad.PasteSettingsText(text);
        });
        Add(gw, typeof(PadViewModel), "PasteMacroText", (o, a, _) =>
        {
            if (Transfers.TakePaste(StringOf(a, "token")) is string text) ((PadViewModel)o).PasteMacroText(text);
        });
        // Text the page read from its own computer's clipboard, put on the
        // box's clipboard, as a copy in another program puts it on Windows'.
        // Each paste of PadForge's that reads the clipboard then takes it,
        // and two read nothing else: an AutoEq profile's import
        // (PadViewModel.AudioDsp.cs 211-232) and the SDL mapping dialog's
        // (SdlMappingDialog.xaml.cs 48-52). arg: { "token" }, posted as
        // above. Nothing goes back to the page.
        Add(gw, typeof(PageRoot), "SetClipboardText", (_, a, _) =>
        {
            if (Transfers.TakePaste(StringOf(a, "token")) is string text) System.Windows.Clipboard.SetFromPage(text);
        });
        // Whether a mouse points at a row's Record or Stop (RowsButton.cs).
        // arg: { "on": bool }.
        Add(gw, typeof(PageRoot), "RowsButtonPointed", (_, a, _) =>
            RowsButton.Pointed = a.TryGetProperty("on", out var on) && on.ValueKind == JsonValueKind.True);
        // Copy From's dialog, which the page shows from
        // Main.Settings.CopyFromDialog (CopyFrom.cs). The page reads the line
        // under the title, the rows' two lines and the picked row, and no
        // row's device or settings.
        gw.Only[typeof(CopyFromDialog)] = new[] { "Subtitle", "DeviceListItems", "DeviceListSelectedIndex" };
        gw.Only[typeof(CopyFromDialog.DeviceEntry)] = new[] { "Name", "Detail" };
        // Its Copy, and Enter (CopyFromDialog.xaml 28), and a double click on
        // a row (36). arg: { "index": the picked row }.
        Add(gw, typeof(CopyFromDialog), "OkButton_Click", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) _pads.Copy((CopyFromDialog)o, index);
        });
        Add(gw, typeof(CopyFromDialog), "DeviceList_MouseDoubleClick", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) _pads.DoubleClick((CopyFromDialog)o, index);
        });
        // Its Cancel, and Escape (26). No arg.
        Add(gw, typeof(CopyFromDialog), "CancelButton_Click", (o, _, _) => _pads.Cancel((CopyFromDialog)o));
    }
}
