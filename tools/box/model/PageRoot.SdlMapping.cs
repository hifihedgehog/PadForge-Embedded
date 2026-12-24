// The Devices page's SDL Mapping card (#600 items 45 to 48): its Copy, and its
// Paste, Find and Guess, which open the SDL mapping dialog the page shows
// (SdlMapping.cs). Remove Mine and Map Again are the card's own commands, and
// the controller picker is its PickedController, which the page sets.
using BoxModel.Channel;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The Devices page for the Devices view model, made once for
    /// the root, since Configure runs for each page connection. Its SDL
    /// Mapping handlers are PadForge's own (lines.json
    /// DevicesPage.SdlMapping.cs).</summary>
    DevicesPage _devicesPage;

    partial void ConfigureSdlMapping(GraphWriter gw)
    {
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        // Copy (DevicesPage.xaml 2401): the card's CopyCommand. Its copy
        // lands after an await (SdlMappingCard.cs 299-321), when no page's
        // message is being applied, so the box's clipboard tells no page.
        // The copy goes on the box's clipboard as PadForge's does, and to the
        // page that pressed Copy as { "op": "clipboard", "text": text }.
        // The command takes one run at a time
        // (CommunityToolkit.Mvvm 8.4.2, AsyncRelayCommandOptions.None: "a
        // command is disabled if there is a pending asynchronous execution
        // running"), so a Copy that comes while one runs is refused, and the
        // page a copy goes to is the one that started it. No arg.
        Add(gw, typeof(SdlMappingCard), "Copy", (o, _, _) =>
        {
            var card = (SdlMappingCard)o;
            if (!card.CopyCommand.CanExecute(null)) return;
            var page = Connection.Current;
            card.SetClipboard = text =>
            {
                PadForge.Common.ShellLaunch.SetClipboardText(text);
                if (Connection.Current == null) page?.Tell("clipboard", w => w.WriteString("text", text));
            };
            card.CopyCommand.Execute(null);
        });
        // Paste, Find and Guess (DevicesPage.xaml 2411, 2416 and 2420), which
        // open the dialog for the card's device. Paste's dialog takes the
        // box's clipboard when its text passes the check
        // (SdlMappingDialog.xaml.cs 97-105), so the page puts its computer's
        // clipboard there first where it can (SetClipboardText,
        // PageRoot.Clipboard.cs). No arg.
        Add(gw, typeof(SdlMappingCard), "SdlPaste_Click", (o, _, _) => _devicesPage.SdlPaste());
        Add(gw, typeof(SdlMappingCard), "SdlFind_Click", (o, _, _) => _devicesPage.SdlFind());
        Add(gw, typeof(SdlMappingCard), "SdlGuess_Click", (o, _, _) => _devicesPage.SdlGuess());
        // The dialog, which the page shows from Devices.SdlMappingDialog. The
        // page reads what its controls hold, and each Find row's two lines and
        // the words a screen reader says for it, and no row's ID.
        gw.Only[typeof(SdlMappingDialog)] = SdlMappingDialog.PageMembers;
        gw.Only[typeof(SdlFindRow)] = new[] { "Name", "Detail", "ReadName" };
        // Its primary button, Paste or Apply, and Enter. No arg.
        Add(gw, typeof(SdlMappingDialog), "Primary_Click", (o, _, _) => ((SdlMappingDialog)o).Primary());
        // Its Cancel, Escape and its close button. No arg.
        Add(gw, typeof(SdlMappingDialog), "Cancel", (o, _, _) => ((SdlMappingDialog)o).Cancel());
        // A click on a row of Find's list, and a left double click on one.
        // arg: { "index": the row's place, from 0 }. Select with -1 lets the
        // picked row go (SdlMapping.cs).
        Add(gw, typeof(SdlMappingDialog), "Select", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((SdlMappingDialog)o).Select(index);
        });
        Add(gw, typeof(SdlMappingDialog), "FindList_MouseDoubleClick", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((SdlMappingDialog)o).DoubleClick(index);
        });
        // Add Rows' Open a File (SdlMappingDialog.xaml 26-28) with a file
        // the page posted first, marked for an open dialog (PageServer.cs,
        // OpenHeader), since the dialog offers All Files beside its text
        // files (SdlMappingDialog.xaml.cs 419-423). arg: { "token": text }.
        // A token the box does not hold does nothing.
        Add(gw, typeof(SdlMappingDialog), "OpenFile_Click", (o, a, _) =>
        {
            if (Transfers.TakeUpload(StringOf(a, "token"), out string path)) ((SdlMappingDialog)o).OpenFile(path);
        });
        // Text for the search box or the row box that is too long for a
        // page's message (PageServer.cs, MaxPageMessage), such as a whole
        // gamecontrollerdb.txt, which Paste takes (Strings.resx,
        // SdlMappingDialog_Refused_Empty). The page posts it to /transfer/
        // as a paste, and the call sets the member as a set does. arg:
        // { "member": "SearchBoxText" or "RowBoxText", "token" }. A token
        // reads once.
        Add(gw, typeof(SdlMappingDialog), "SetBoxText", (o, a, _) =>
        {
            var dialog = (SdlMappingDialog)o;
            string member = StringOf(a, "member");
            if (member != "SearchBoxText" && member != "RowBoxText") return;
            if (Transfers.TakePaste(StringOf(a, "token")) is not string text) return;
            if (member == "SearchBoxText") dialog.SearchBoxText = text;
            else dialog.RowBoxText = text;
        });
    }
}
