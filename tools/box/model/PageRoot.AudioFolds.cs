// The calls of the pad's Audio card's fold list (PadPage.xaml 13057-13439)
// that are not commands. The Parametric EQ line's Import from File
// (13313-13315) runs PadForge's command, whose file dialog on the box
// answers with a file the page posted (Transfers.cs, ArmOpen). Import from
// Clipboard needs no call of its own: it reads the box's clipboard, which
// the page fills first where its browser lets it read its own
// (PageRoot.Clipboard.cs, SetClipboardText). A row of the Sound Macros
// line runs PadForge's click handler for it.
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureAudioFolds(GraphWriter gw)
    {
        // The Sound Macros line's rows. SoundMacros builds a new list on
        // every read (PadViewModel.cs 7247-7248), of the pad's own macros,
        // which Macros holds with their ids, so its items go out as those
        // macros and a row can name its macro back.
        gw.KeptItems.Add((typeof(PadViewModel), nameof(PadViewModel.SoundMacros)));
        // Import from File with a file the page posted first, marked for an
        // open dialog (PageServer.cs, OpenHeader), since the dialog offers
        // All Files beside AutoEq's text files (FileDialog_AutoEqFilter,
        // Strings.resx 3695). The command reads the file before it returns
        // (PadViewModel.AudioDsp.cs 201), so the box deletes it then. The
        // import's status line names the file as the page named it, the
        // name the box keeps it under (Transfers.cs, Receive). arg:
        // { "token" }. A token the box does not hold does nothing.
        Add(gw, typeof(PadViewModel), "ImportAutoEqFile", (o, a, _) =>
        {
            if (!Transfers.TakeUpload(StringOf(a, "token"), out string path)) return;
            try
            {
                using (Transfers.ArmOpen(path))
                    ((PadViewModel)o).ImportAutoEqFileCommand.Execute(null);
            }
            finally { Transfers.Remove(path); }
        });
        // A sound macro's row in the Sound Macros line (13385-13395):
        // SoundMacroRow_Click (PadPage.xaml.cs 2675-2679) runs the pad's
        // OpenSoundMacro with the row's macro (PadViewModel.cs 7383-7388 at bb59658c8),
        // which picks it and opens Macros & Menus. arg: the macro, as
        // {"$ref": id}. A row holds one of the pad's own macros, so a
        // reference to no macro of the pad's does nothing.
        Add(gw, typeof(PadViewModel), "SoundMacroRow_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r)
                && r.ValueKind == JsonValueKind.Number && ids.Find(r.GetInt64()) is MacroItem macro
                && pad.Macros.Contains(macro))
                pad.OpenSoundMacro(macro);
        });
    }
}
