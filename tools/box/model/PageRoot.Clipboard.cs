// Each pad's Copy and Paste, and the Macros tab's. The buttons are the pad's
// own commands, which the page invokes, and PadForge's handlers take their
// events (lines.json MainWindow.Pads.cs). They read and write the box's
// clipboard (WpfShims.Drawing.cs).
using BoxModel.Channel;
using PadForge.ViewModels;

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
            // window is made (MainWindow.xaml.cs 2377-2387).
            _pads.Subscribe();
        }
        // A paste of text the page read from its own computer's clipboard,
        // which the box cannot read: PadForge's paste of given text
        // (PadViewModel.cs 8867 and 6399), the path its program's Paste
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
    }
}
