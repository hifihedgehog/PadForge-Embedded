// The Extras page's Words Viewers Can Type (#555): Manage Chat Commands,
// which opens the chat commands dialog the page shows (ChatCommands.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The Extras page for the Dashboard view model, made once for
    /// the root, since Configure runs for each page connection. Its Manage
    /// Chat Commands handler is PadForge's own (lines.json
    /// ExtrasPage.ChatCommands.cs).</summary>
    ExtrasPage _extrasPage;

    partial void ConfigureChatCommands(GraphWriter gw)
    {
        _extrasPage ??= new ExtrasPage { DataContext = _main.Dashboard };
        // Manage Chat Commands (ExtrasPage.xaml 1280-1283):
        // ManageChatCommands_Click (ExtrasPage.xaml.cs 192-196), which opens
        // the dialog as the Dashboard's ChatCommandsDialog. No arg.
        Add(gw, typeof(DashboardViewModel), "ManageChatCommands_Click", (_, _, _) => _extrasPage.ManageChatCommands());
        // The dialog, which the page shows from Engine.ChatCommandsDialog.
        // The page reads what its controls hold, and each row's word and
        // the word as viewers type it (ChatCommandsDialog.xaml.cs 20-26).
        gw.Only[typeof(ChatCommandsDialog)] = ChatCommandsDialog.PageMembers;
        gw.Only[typeof(ChatCommandsDialog.WordRow)] = new[] { "Word", "Display" };
        // Add (ChatCommandsDialog.xaml 44-46), with the Word box's text as
        // the page holds it. arg: { "text" }.
        Add(gw, typeof(ChatCommandsDialog), "AddButton_Click", (o, a, _) =>
            ((ChatCommandsDialog)o).PressAdd(StringOf(a, "text")));
        // Enter in the Word box (39), with its text. arg: { "text" }.
        Add(gw, typeof(ChatCommandsDialog), "WordBox_KeyDown", (o, a, _) =>
            ((ChatCommandsDialog)o).PressEnter(StringOf(a, "text")));
        // A row's Remove (70-72). arg: { "$ref": row }.
        Add(gw, typeof(ChatCommandsDialog), "RemoveButton_Click", (o, a, ids) =>
        {
            if (WordRowOf(a, ids) is { } row) ((ChatCommandsDialog)o).PressRemove(row);
        });
        // Restore Usual Words (25-28). No arg.
        Add(gw, typeof(ChatCommandsDialog), "RestoreButton_Click", (o, _, _) =>
            ((ChatCommandsDialog)o).PressRestore());
        // Close, and Escape, since Close is IsCancel (29-30). No arg.
        Add(gw, typeof(ChatCommandsDialog), "Cancel", (o, _, _) => ((ChatCommandsDialog)o).PressClose());
    }

    static ChatCommandsDialog.WordRow WordRowOf(JsonElement a, ObjectIds ids) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r) && r.ValueKind == JsonValueKind.Number
            ? ids.Find(r.GetInt64()) as ChatCommandsDialog.WordRow
            : null;
}
