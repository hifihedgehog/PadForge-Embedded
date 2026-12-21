// Get Profiles (#574): the Profiles page's Get Profiles, its drop tile
// and See All, and the dialog they open, which the page shows
// (GetProfiles.cs).
using System;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureGetProfiles(GraphWriter gw)
    {
        // The drop tile on the Profiles page (ProfilesPage.xaml 263):
        // DropTile_Click (ProfilesPage.xaml.cs 160-162), which opens Get
        // Profiles on Import a File through the settings' GetProfilesCommand.
        // Get Profiles (217-219) and See All (538-539) run that command
        // with "Starters" from the page. No arg.
        Add(gw, typeof(ProfilesPage), "DropTile_Click", (_, _, _) => _core.ProfilesPageView.DropTile());
        // The dialog, which the page shows from Settings.GetProfilesDialog.
        // The page reads what its controls hold, and its panel's.
        gw.Only[typeof(GetProfilesDialog)] = GetProfilesDialog.PageMembers;
        gw.Only[typeof(CommunityConfigsPanel)] = CommunityConfigsPanel.PageMembers;
        // A tab's radio (GetProfilesDialog.xaml 68-76). arg: { "tab": the
        // tab's Tag, Starters, Community or File }.
        Add(gw, typeof(GetProfilesDialog), "Tab_Checked", (o, a, _) => ((GetProfilesDialog)o).PressTab(StringOf(a, "tab")));
        // A starter's double-click (107-127). arg: { "index": the row's
        // place }.
        Add(gw, typeof(GetProfilesDialog), "StarterList_MouseDoubleClick", (o, a, _) =>
        {
            if (TryInt(a, "index", out int index)) ((GetProfilesDialog)o).PressStarterRow(index);
        });
        // A key on the starter list. arg: { "key": WPF's Key name }.
        Add(gw, typeof(GetProfilesDialog), "StarterList_KeyDown", (o, a, _) => ((GetProfilesDialog)o).PressStarterKey(StringOf(a, "key")));
        // Save Profile and Save and Apply (44-50). No arg.
        Add(gw, typeof(GetProfilesDialog), "Save_Click", (o, _, _) => ((GetProfilesDialog)o).PressSave());
        Add(gw, typeof(GetProfilesDialog), "SaveApply_Click", (o, _, _) => ((GetProfilesDialog)o).PressSaveApply());
        // Import... and the drop tile's click (52-54 and 141), each with
        // the file the page picked and sent first (PageServer.cs), and a
        // file dropped on the tile (142). arg: { "token" }. The box deletes
        // the file once its lines have read it, as the Profiles page's drop
        // does (Profiles.cs, Drop). A token the box does not hold does
        // nothing.
        Add(gw, typeof(GetProfilesDialog), "Import_Click", (o, a, _) => Picked(a, path => ((GetProfilesDialog)o).PressImport(path, false)));
        Add(gw, typeof(GetProfilesDialog), "FileDropZone_Click", (o, a, _) => Picked(a, path => ((GetProfilesDialog)o).PressImport(path, true)));
        Add(gw, typeof(GetProfilesDialog), "FileDropZone_Drop", (o, a, _) => Picked(a, path => ((GetProfilesDialog)o).PressDrop(path)));
        // Cancel, and Escape, since Cancel is IsCancel (40-42). No arg.
        Add(gw, typeof(GetProfilesDialog), "Cancel", (o, _, _) => ((GetProfilesDialog)o).PressCancel());
        // The Community panel's Enable Community Configs
        // (CommunityConfigsPanel.xaml 266-268). No arg.
        Add(gw, typeof(CommunityConfigsPanel), "EnableCommunityConfigs_Click", (o, _, _) =>
            _core.ViewModel?.Settings?.GetProfilesDialog?.PressEnableCommunityConfigs((CommunityConfigsPanel)o));
    }

    /// <summary>Runs a press with the file the page sent, then deletes it.</summary>
    static void Picked(JsonElement a, Action<string> press)
    {
        if (!Transfers.TakeUpload(StringOf(a, "token"), out string path)) return;
        try { press(path); }
        finally { Transfers.Remove(path); }
    }
}
