// The Parametric EQ line's Import from File on the pad's Audio card
// (PadPage.xaml 13313-13315). PadForge's command opens a file dialog
// (PadViewModel.AudioDsp.cs 181-209), which on the box answers with a file
// the page posted (Transfers.cs, ArmOpen). Import from Clipboard needs no
// call of its own: it reads the box's clipboard, which the page fills
// first where its browser lets it read its own (PageRoot.Clipboard.cs,
// SetClipboardText).
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureAudioEq(GraphWriter gw)
    {
        // Import from File with a file the page posted first, marked for an
        // open dialog (PageServer.cs, OpenHeader), since the dialog offers
        // All Files beside AutoEq's text files (FileDialog_AutoEqFilter,
        // Strings.resx 3639). The command reads the file before it returns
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
    }
}
