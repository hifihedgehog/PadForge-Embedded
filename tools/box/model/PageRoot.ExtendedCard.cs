// The Extended card's calls on the page's root: PadForge's own handlers for
// the card under the picture's card (PadPage.xaml 4423-4521) run on the pad's
// page (ExtendedCard.cs, lines.json PadPage.ExtendedCard.cs and
// PadPage.ExtendedSettingResets.cs). The page sets the Customize switch and
// the boxes' text through the card's members, and sends what WPF raises
// after: a box's LostFocus and Enter, and the buttons' Clicks, Clone Device
// 1:1's among them (lines.json PadPage.ExtendedClone.cs). Controller
// Presets... opens PadForge's dialog, whose calls are here too
// (ManagePresets.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureExtendedCard(GraphWriter gw)
    {
        // What the card's controls hold, and none of its own members.
        gw.Only[typeof(ExtendedConfigBar)] = ExtendedConfigBar.PageMembers;
        // A box losing the focus, which runs the LostFocus handler the XAML
        // attaches to it: ExtendedOverride_Changed for the product string
        // and the two ids (4464, 4479 and 4485), ExtendedCustomValue_Changed
        // for the four counts (4491, 4497, 4503 and 4509). arg: {"box": the
        // box's x:Name}.
        Add(gw, typeof(ExtendedConfigBar), "LostFocus", (o, a, _) =>
            ((ExtendedConfigBar)o).BoxLostFocus(StringOf(a, "box")));
        // A key in a box, which runs its KeyDown handler, as LostFocus does
        // by the box. arg: {"box": the box's x:Name, "key": "Enter"}. Another
        // key does nothing, as in PadForge (4774-4777 and 5776-5780).
        Add(gw, typeof(ExtendedConfigBar), "KeyDown", (o, a, _) =>
            ((ExtendedConfigBar)o).BoxKeyDown(StringOf(a, "box"), StringOf(a, "key")));
        // Reset All (4430-4434): ExtendedResetDefaults_Click (PadPage.xaml.cs
        // 5607-5651 at bb59658c8). No arg.
        Add(gw, typeof(ExtendedConfigBar), "ExtendedResetDefaults_Click", (o, _, _) =>
            ((ExtendedConfigBar)o).ResetDefaults());
        // A row's reset (4455-4517): ResetExtendedSetting_Click
        // (PadPage.SettingResets.cs 10-44). arg: {"tag": the button's Tag}.
        Add(gw, typeof(ExtendedConfigBar), "ResetExtendedSetting_Click", (o, a, _) =>
            ((ExtendedConfigBar)o).ResetSetting(StringOf(a, "tag")));
        // Clone Device 1:1 (4442-4445): ExtendedCloneBtn_Click
        // (PadPage.xaml.cs 5844-5907 at bb59658c8), which shows a notice or asks the
        // confirm as the pad's ConfirmDialog. No arg.
        Add(gw, typeof(ExtendedConfigBar), "ExtendedCloneBtn_Click", (o, _, _) =>
            ((ExtendedConfigBar)o).Clone());
        // Controller Presets... (4438-4441): ExtendedImportBtn_Click
        // (PadPage.xaml.cs 5809-5834 at bb59658c8), which opens the dialog as the
        // settings' ManageProfilesDialog. No arg.
        Add(gw, typeof(ExtendedConfigBar), "ExtendedImportBtn_Click", (o, _, _) =>
            ((ExtendedConfigBar)o).Import());
        // The dialog, which the page shows from Settings.ManageProfilesDialog.
        // The page reads what its controls hold, and each preset row's name,
        // id and problem (ManageProfilesDialog.xaml 59-85).
        gw.Only[typeof(ManageProfilesDialog)] = ManageProfilesDialog.PageMembers;
        gw.Only[typeof(ManageProfilesDialog.ImportedProfileRow)] = new[] { "Id", "Name", "Problem" };
        // A connected device's row: its name and the line under it (28-39).
        // What HIDMaestro read of the device stays on the box.
        gw.Only[typeof(ManageProfilesDialog.DeviceRow)] = new[] { "DisplayName", "DetailLine" };
        // Import from File... (104-106) with a file the page posted first,
        // marked for an open dialog (PageServer.cs, OpenHeader), since the
        // dialog offers All Files (ManageProfilesDialog.xaml.cs 190-196).
        // arg: { "token": text }. A token the box does not hold does
        // nothing.
        Add(gw, typeof(ManageProfilesDialog), "ImportFromFileButton_Click", (o, a, _) =>
        {
            if (Transfers.TakeUpload(StringOf(a, "token"), out string path)) ((ManageProfilesDialog)o).ImportFromFile(path);
        });
        // A row's Export (87-89), with the file handed to the page that
        // asked, as a profile's Export is (PageRoot.Profiles.cs,
        // ExportProfile). arg: { "$ref": row }.
        Add(gw, typeof(ManageProfilesDialog), "ExportRow_Click", (o, a, ids) =>
        {
            if (RowOf(a, ids) is not { } row) return;
            using var save = Transfers.ArmSave();
            ((ManageProfilesDialog)o).ExportRow(row);
            string token = save.Offer();
            if (token == null) return;
            string name = save.Name;
            Connection.Current?.Tell("transfer", w =>
            {
                w.WriteString("name", name);
                w.WriteString("url", PageServer.TransferPath + token);
            });
        });
        // A row's Delete (92-95), which asks first, as the pad's confirm.
        // arg: { "$ref": row }.
        Add(gw, typeof(ManageProfilesDialog), "DeleteRow_Click", (o, a, ids) =>
        {
            if (RowOf(a, ids) is { } row) ((ManageProfilesDialog)o).DeleteRow(row);
        });
        // The connected devices' picker (113-116): its list opening, which
        // reads the devices again, with no arg, and a pick, with arg
        // { "$ref": row }.
        Add(gw, typeof(ManageProfilesDialog), "DeviceList_DropDownOpened", (o, _, _) =>
            ((ManageProfilesDialog)o).OpenDeviceList());
        Add(gw, typeof(ManageProfilesDialog), "DeviceList_SelectionChanged", (o, a, ids) =>
        {
            if (Referenced(a, ids) is ManageProfilesDialog.DeviceRow row) ((ManageProfilesDialog)o).PickDevice(row);
        });
        // Import (117-119), which makes a preset of the picked device. No arg.
        Add(gw, typeof(ManageProfilesDialog), "ImportButton_Click", (o, _, _) =>
            ((ManageProfilesDialog)o).ImportDevice());
        // Close, and Escape, since Close is IsCancel (40-42). No arg.
        Add(gw, typeof(ManageProfilesDialog), "CloseButton_Click", (o, _, _) =>
            ((ManageProfilesDialog)o).PressClose());
    }

    static ManageProfilesDialog.ImportedProfileRow RowOf(JsonElement a, ObjectIds ids) =>
        Referenced(a, ids) as ManageProfilesDialog.ImportedProfileRow;

    /// <summary>The object an arg of { "$ref": id } names, or null.</summary>
    static object Referenced(JsonElement a, ObjectIds ids) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r) && r.ValueKind == JsonValueKind.Number
            ? ids.Find(r.GetInt64())
            : null;
}
