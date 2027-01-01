// Get Profiles (#574): the Profiles page's Get Profiles, its drop tile
// and See All, and the dialog they open, which the page shows
// (GetProfiles.cs).
using System;
using System.Collections.Generic;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureGetProfiles(GraphWriter gw)
    {
        // The drop tile on the Profiles page (ProfilesPage.xaml 264):
        // DropTile_Click (ProfilesPage.xaml.cs 160-162), which opens Get
        // Profiles on Import a File through the settings' GetProfilesCommand.
        // Get Profiles (218-220) and See All (539-540) run that command
        // with "Starters" from the page. No arg.
        Add(gw, typeof(ProfilesPage), "DropTile_Click", (_, _, _) => _core.ProfilesPageView.DropTile());
        // The dialog, which the page shows from Settings.GetProfilesDialog.
        // The page reads what its controls hold, and its panel's.
        gw.Only[typeof(GetProfilesDialog)] = GetProfilesDialog.PageMembers;
        gw.Only[typeof(CommunityConfigsPanel)] = CommunityConfigsPanel.PageMembers;
        // The panel's items, by what its templates read (CommunityConfigsPanel.xaml).
        gw.Only[typeof(WorkshopGameItem)] = new[] { "Name", "Initial", "SubLine", "Portrait", "IsLetterbox" };
        gw.Only[typeof(WorkshopConfigItem)] = new[] { "Title", "MetaLine", "IsLegacy", "Tags" };
        gw.Only[typeof(WorkshopTagChipItem)] = new[] { "Label", "IsCold", "IsActive" };
        gw.Only[typeof(WorkshopPresetChipItem)] = new[] { "Label", "IsIncluded" };
        gw.Only[typeof(WorkshopManifestRowItem)] = new[] { "Source", "Target", "Reason", "DotColor" };
        // The controller preview's picture (WorkshopControllerPreview.Render).
        gw.Only[typeof(WorkshopPreviewPicture)] = new[] { "Width", "Height", "Image", "Under", "Over", "Callouts" };
        gw.Only[typeof(WorkshopPreviewPart)] = new[] { "Image", "X", "Y", "Width", "Height" };
        gw.Only[typeof(WorkshopPreviewCallout)] = new[] { "Image", "X", "Y", "Width", "Height", "Text" };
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
        // the file the page picked and sent first, marked for an open
        // dialog, since ChooseFile's dialog offers All Files
        // (GetProfilesDialog.xaml.cs 280-284, PageServer.cs). arg:
        // { "token" }. The box deletes the file once its lines have read
        // it, as the Profiles page's drop does (Profiles.cs, Drop). A token
        // the box does not hold does nothing.
        Add(gw, typeof(GetProfilesDialog), "Import_Click", (o, a, _) => Picked(a, path => ((GetProfilesDialog)o).PressImport(path, false)));
        Add(gw, typeof(GetProfilesDialog), "FileDropZone_Click", (o, a, _) => Picked(a, path => ((GetProfilesDialog)o).PressImport(path, true)));
        // A drop on the tile (142), with the files the page sent first, in
        // the order they were dropped. DropFiles reads the files of one
        // drop together, stops at the first one refused and closes the
        // dialog when any landed (326-337), so a drop is one call. arg:
        // { "tokens": [text] }.
        Add(gw, typeof(GetProfilesDialog), "FileDropZone_Drop", (o, a, _) => PickedAll(a, paths => ((GetProfilesDialog)o).PressDrop(paths)));
        // Cancel, and Escape, since Cancel is IsCancel (40-42). No arg.
        Add(gw, typeof(GetProfilesDialog), "Cancel", (o, _, _) => ((GetProfilesDialog)o).PressCancel());
        // A key in the search box (GetProfilesDialog.xaml 85-99). The box's
        // text is SearchBoxText, which the page sets as it is typed in. arg:
        // { "key": "Enter" or "Down" }.
        Add(gw, typeof(GetProfilesDialog), "SearchBox_KeyDown", (o, a, _) => ((GetProfilesDialog)o).PressSearchKey(StringOf(a, "key")));
        // The Community panel's own controls (CommunityConfigsPanel.xaml),
        // each by its handler's name. Those with no arg:
        OnPanel(gw, "EnableCommunityConfigs_Click", (p, _, _) => p.PressEnable());
        OnPanel(gw, "SearchRetry_Click", (p, _, _) => p.PressSearchRetry());
        OnPanel(gw, "BackToSearch_Click", (p, _, _) => p.PressBack());
        OnPanel(gw, "SortChip_Click", (p, _, _) => p.PressSort());
        OnPanel(gw, "SortDir_Click", (p, _, _) => p.PressSortDirection());
        OnPanel(gw, "ConfigsRetry_Click", (p, _, _) => p.PressConfigsRetry());
        OnPanel(gw, "ManifestRetry_Click", (p, _, _) => p.PressManifestRetry());
        // Open in Steam, whose address the page opens in a tab (PageOpen).
        OnPanel(gw, "OpenInSteam_Click", (p, _, _) => p.PressOpenInSteam());
        // A game's click. arg: { "$ref": game }.
        OnPanel(gw, "ShelfList_MouseLeftButtonUp", (p, a, ids) => { if (RowOf<WorkshopGameItem>(a, ids) is { } g) p.PressGame(g); });
        // A key on the games and in the configs' search box. arg: { "key" }.
        OnPanel(gw, "ShelfList_KeyDown", (p, a, _) => p.PressGameKey(StringOf(a, "key")));
        OnPanel(gw, "ConfigSearch_KeyDown", (p, a, _) => p.PressConfigSearchKey(StringOf(a, "key")));
        // A chip over the configs and a layer's chip. arg: { "$ref": chip }.
        OnPanel(gw, "TagChip_Click", (p, a, ids) => { if (RowOf<WorkshopTagChipItem>(a, ids) is { } c) p.PressTagChip(c); });
        OnPanel(gw, "PresetChip_Click", (p, a, ids) => { if (RowOf<WorkshopPresetChipItem>(a, ids) is { } c) p.PressPresetChip(c); });
        // A Becomes choice. arg: { "tag": Xbox, PlayStation or KeyboardMouse }.
        OnPanel(gw, "Becomes_Checked", (p, a, _) => p.PressBecomes(StringOf(a, "tag")));
        // The configs scrolled or came. arg: { "offset", "extent",
        // "viewport" }, in one unit of the page's.
        OnPanel(gw, "ConfigList_ScrollChanged", (p, a, _) =>
        {
            if (TryNumber(a, "offset", out double offset) && TryNumber(a, "extent", out double extent)
                && TryNumber(a, "viewport", out double viewport)) p.ScrollConfigs(offset, extent, viewport);
        });
    }

    /// <summary>A call on the Community panel, which reaches the panel of the
    /// dialog that is open.</summary>
    void OnPanel(GraphWriter gw, string name, Action<CommunityConfigsPanel, JsonElement, ObjectIds> press) =>
        Add(gw, typeof(CommunityConfigsPanel), name, (o, a, ids) =>
            _core.ViewModel?.Settings?.GetProfilesDialog?.PressPanel((CommunityConfigsPanel)o, p => press(p, a, ids)));

    /// <summary>The item an arg names as { "$ref": id }, or null.</summary>
    static T RowOf<T>(JsonElement a, ObjectIds ids) where T : class =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r) && r.ValueKind == JsonValueKind.Number
            ? ids.Find(r.GetInt64()) as T : null;

    /// <summary>An object arg's number, when it is one a length can be.</summary>
    static bool TryNumber(JsonElement a, string name, out double value)
    {
        value = 0;
        return a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v)
            && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out value) && double.IsFinite(value) && value >= 0;
    }

    /// <summary>Runs a press with the file the page sent, then deletes it.</summary>
    static void Picked(JsonElement a, Action<string> press)
    {
        if (!Transfers.TakeUpload(StringOf(a, "token"), out string path)) return;
        try { press(path); }
        finally { Transfers.Remove(path); }
    }

    /// <summary>Runs a press with the files the page sent, in their order,
    /// then deletes them. Tokens the box does not hold are left out.</summary>
    static void PickedAll(JsonElement a, Action<string[]> press)
    {
        var paths = new List<string>();
        foreach (string token in Tokens(a))
            if (Transfers.TakeUpload(token, out string path)) paths.Add(path);
        if (paths.Count == 0) return;
        // A profile of DS4Windows and the file of its special actions can come
        // together, in either order (ImportNotes.cs).
        var profiles = paths.Where(path => !ImportNotes.KeepsActions(path)).ToArray();
        try { press(profiles.Length > 0 ? profiles : paths.ToArray()); }
        finally { foreach (string path in paths) Transfers.Remove(path); }
    }
}
