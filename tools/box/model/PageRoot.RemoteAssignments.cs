// Remote Link's Assign Shared Devices windows, which PadForge opens from a
// paired PC's row on the Extras page (RemoteAssignments.cs) and the page
// shows over any page from the Dashboard's RemoteAssignmentsDialogs.
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureRemoteAssignments(GraphWriter gw)
    {
        // The window, which the page shows from
        // Engine.RemoteAssignmentsDialogs. The page reads its title, its
        // lists, what is picked and turned off, and the lines.
        gw.Only[typeof(RemoteAssignmentsDialog)] = RemoteAssignmentsDialog.PageMembers;
        // A row of the other PC's controllers (RemoteAssignmentsDialog.xaml.cs
        // 29, XAML 56-61).
        gw.Only[RemoteAssignmentsDialog.SlotType] = RemoteAssignmentsDialog.SlotMembers;
        // A device this PC shares, which its row shows by its Name
        // (RemoteAssignmentsDialog.xaml 38).
        gw.Only[typeof(PadForge.Engine.RemoteLink.RemotePeerDeviceInfo)] = new[] { "Name" };
        // A pick in the devices' list (37-40). arg: {"index": the row's place}.
        Add(gw, typeof(RemoteAssignmentsDialog), "DeviceChanged", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((RemoteAssignmentsDialog)o).PickDevice(index);
        });
        // A controller's box (58-60). arg: {"index": the row's Index}.
        Add(gw, typeof(RemoteAssignmentsDialog), "AssignmentClicked", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((RemoteAssignmentsDialog)o).PressAssignment(index);
        });
        // Refresh (24-26). No arg.
        Add(gw, typeof(RemoteAssignmentsDialog), "RefreshClicked", (o, _, _) => ((RemoteAssignmentsDialog)o).PressRefresh());
        // Close (27-29), and Escape, since Close is IsCancel. No arg.
        Add(gw, typeof(RemoteAssignmentsDialog), "CloseClicked", (o, _, _) => ((RemoteAssignmentsDialog)o).PressClose());
    }
}
