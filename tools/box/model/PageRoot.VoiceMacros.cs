// The Devices page's Manage Voice Macros and the dialog it opens, which the
// page shows (VoiceMacros.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureVoiceMacros(GraphWriter gw)
    {
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        // Manage Voice Macros (DevicesPage.xaml 2778-2780):
        // ManageVoicePhrases_Click (DevicesPage.xaml.cs 1086-1090 at bb59658c8, lines.json
        // DevicesPage.VoiceMacros.cs), which opens the dialog as the Devices
        // view model's RegisterVoicePhraseDialog. The button shows while the
        // selected row has a microphone (ShowManageVoicePhrases) and the page
        // shows the device tools (2751), and a button out of sight takes no
        // click. No arg.
        Add(gw, typeof(DevicesViewModel), "ManageVoicePhrases_Click", (_, _, _) =>
        {
            if (_main.Devices is { ShowDeviceTools: true, SelectedDevice.ShowManageVoicePhrases: true })
                _devicesPage.ManageVoicePhrases();
        });
        // The dialog, which the page shows from
        // Devices.RegisterVoicePhraseDialog. The page reads what its controls
        // hold and each row's phrase, name and light, and the sentence under a
        // phrase that is never heard (Unheard). It sets PhraseBoxText
        // and NameBoxText as the boxes are typed in, VoiceMoreIsExpanded, and
        // the three settings under More.
        gw.Only[typeof(RegisterVoicePhraseDialog)] = RegisterVoicePhraseDialog.PageMembers;
        gw.Only[typeof(RegisterVoicePhraseDialog.PhraseRow)] = new[] { "Phrase", "Name", "IsActive", "Unheard" };
        // Register (RegisterVoicePhraseDialog.xaml 77-79). No arg.
        Add(gw, typeof(RegisterVoicePhraseDialog), "RegisterButton_Click", (o, _, _) => ((RegisterVoicePhraseDialog)o).PressRegister());
        // Enter in the phrase or the name box (72 and 76). No arg.
        Add(gw, typeof(RegisterVoicePhraseDialog), "PhraseBox_KeyDown", (o, _, _) => ((RegisterVoicePhraseDialog)o).PressEnter());
        // A row's Remove (102-104). arg: { "$ref": row }.
        Add(gw, typeof(RegisterVoicePhraseDialog), "RemoveButton_Click", (o, a, ids) =>
        {
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r)
                && r.ValueKind == JsonValueKind.Number && ids.Find(r.GetInt64()) is RegisterVoicePhraseDialog.PhraseRow row)
                ((RegisterVoicePhraseDialog)o).PressRemove(row);
        });
        // A setting's reset (126, 140 and 154). arg: { "tag": "Enabled",
        // "Mode" or "Confidence" }.
        Add(gw, typeof(RegisterVoicePhraseDialog), "ResetSetting_Click", (o, a, _) =>
            ((RegisterVoicePhraseDialog)o).PressReset(StringOf(a, "tag")));
        // Close, and Escape, since Close is IsCancel (35-36). No arg.
        Add(gw, typeof(RegisterVoicePhraseDialog), "Cancel", (o, _, _) => ((RegisterVoicePhraseDialog)o).PressClose());
    }
}
