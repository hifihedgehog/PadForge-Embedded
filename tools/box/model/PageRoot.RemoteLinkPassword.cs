// Remote Link's password dialog, which PadForge opens from InputService to
// set or unlock the pairing identity's password (RemoteLinkPassword.cs) and
// the page shows over any page from the Dashboard's RemoteLinkPasswordDialog.
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureRemoteLinkPassword(GraphWriter gw)
    {
        // The dialog, which the page shows from Engine.RemoteLinkPasswordDialog.
        // The page reads its title, its prompt, whether the second box shows,
        // and the error line. What is typed goes with OK alone.
        gw.Only[typeof(RemoteLinkPasswordDialog)] = RemoteLinkPasswordDialog.PageMembers;
        // OK (RemoteLinkPasswordDialog.xaml 18-20), and Enter in either box.
        // arg: {"password", "confirm"}.
        Add(gw, typeof(RemoteLinkPasswordDialog), "Ok_Click", (o, a, _) => ((RemoteLinkPasswordDialog)o).PressOk(a));
        // Cancel (16-17), and Escape. No arg.
        Add(gw, typeof(RemoteLinkPasswordDialog), "Cancel", (o, _, _) => ((RemoteLinkPasswordDialog)o).PressCancel());
    }
}
