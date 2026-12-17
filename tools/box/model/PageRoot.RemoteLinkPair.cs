// Remote Link's first-contact pairing dialog, which PadForge's handshake
// opens from InputService (RemoteLinkPair.cs) and the page shows over any
// page from the Dashboard's RemoteLinkPairDialog.
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureRemoteLinkPair(GraphWriter gw)
    {
        // The dialog, which the page shows from Engine.RemoteLinkPairDialog.
        // The page reads the code, the identity and the two boxes, and sets
        // the boxes as they are clicked.
        gw.Only[typeof(RemoteLinkPairDialog)] = RemoteLinkPairDialog.PageMembers;
        // Pair (RemoteLinkPairDialog.xaml 22-24). No arg.
        Add(gw, typeof(RemoteLinkPairDialog), "Pair_Click", (o, _, _) => ((RemoteLinkPairDialog)o).PressPair());
        // Reject (19-21), and Enter and Escape, since Reject is IsDefault and
        // IsCancel. No arg.
        Add(gw, typeof(RemoteLinkPairDialog), "Reject_Click", (o, _, _) => ((RemoteLinkPairDialog)o).PressReject());
        // A box's reset (50 and 58). arg: {"tag": the reset's Tag},
        // "GamepadOnly" or "AllowAssignments", as the Shift Layer dialog's
        // resets send it (PageRoot.Layers.cs).
        Add(gw, typeof(RemoteLinkPairDialog), "ResetSetting_Click", (o, a, _) =>
            ((RemoteLinkPairDialog)o).PressReset(StringOf(a, "tag")));
    }
}
