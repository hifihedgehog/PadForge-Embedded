// The Devices page's Register / Manage NFC Tags and the dialog it opens, which
// the page shows (NfcTags.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureNfcTags(GraphWriter gw)
    {
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        // Register / Manage NFC Tags (DevicesPage.xaml 2775-2777):
        // RegisterNfcTag_Click (DevicesPage.xaml.cs 993-997 at bb59658c8, lines.json
        // DevicesPage.NfcTags.cs), which opens the dialog as the Devices view
        // model's RegisterNfcTagDialog. The button shows while the selected
        // row reads tags (ShowRegisterNfcTag) and the page shows the device
        // tools (2751), and a button out of sight takes no click. No arg.
        Add(gw, typeof(DevicesViewModel), "RegisterNfcTag_Click", (_, _, _) =>
        {
            if (_main.Devices is { ShowDeviceTools: true, SelectedDevice.ShowRegisterNfcTag: true })
                _devicesPage.RegisterNfcTag();
        });
        // The dialog, which the page shows from Devices.RegisterNfcTagDialog.
        // The page reads what its controls hold, and each tag's number and
        // name, and sets NameBoxText as the Name box is typed in.
        gw.Only[typeof(RegisterNfcTagDialog)] = RegisterNfcTagDialog.PageMembers;
        gw.Only[typeof(NfcTagRegistry.TagEntry)] = new[] { "Uid", "Name" };
        // Register (RegisterNfcTagDialog.xaml 59-61). No arg.
        Add(gw, typeof(RegisterNfcTagDialog), "RegisterButton_Click", (o, _, _) => ((RegisterNfcTagDialog)o).PressRegister());
        // Enter in the Name box (58). No arg.
        Add(gw, typeof(RegisterNfcTagDialog), "NameBox_KeyDown", (o, _, _) => ((RegisterNfcTagDialog)o).PressEnter());
        // A row's Remove (86-88). arg: { "$ref": row }.
        Add(gw, typeof(RegisterNfcTagDialog), "RemoveButton_Click", (o, a, ids) =>
        {
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r)
                && r.ValueKind == JsonValueKind.Number && ids.Find(r.GetInt64()) is NfcTagRegistry.TagEntry row)
                ((RegisterNfcTagDialog)o).PressRemove(row);
        });
        // Close, and Escape, since Close is IsCancel (27-28). No arg.
        Add(gw, typeof(RegisterNfcTagDialog), "Cancel", (o, _, _) => ((RegisterNfcTagDialog)o).PressClose());
    }
}
