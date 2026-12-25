// The Devices page's Map Key Lights (#557): the button, and the dialog it
// opens, which the page shows (MapKeyLights.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureMapKeyLights(GraphWriter gw)
    {
        // Map Key Lights (DevicesPage.xaml 2787-2789): MapKeyLights_Click
        // (DevicesPage.xaml.cs 1073-1082 at bb59658c8, lines.json
        // DevicesPage.MapKeyLights.cs), which opens the dialog as the Devices
        // view model's MapKeyLightsDialog. The button shows while the
        // selected row's ShowMapKeyLights is true (2789), and a collapsed
        // button takes no click. No arg.
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        Add(gw, typeof(DevicesViewModel), "MapKeyLights_Click", (_, _, _) =>
        {
            if (_main.Devices?.SelectedDevice?.ShowMapKeyLights == true) _devicesPage.MapKeyLights();
        });
        // The dialog, which the page shows from Devices.MapKeyLightsDialog.
        // The page reads its title, the view model its markup binds, its
        // picture, whose calls are every key picture's
        // (PageRoot.KeyLights.cs), and what NoteText holds.
        gw.Only[typeof(MapKeyLightsDialog)] = MapKeyLightsDialog.PageMembers;
        gw.Only[typeof(MapKeyLightsViewModel)] = MapKeyLightsDialog.ModelMembers;
        // Start, Back, Skip, Forget and Stop (MapKeyLightsDialog.xaml 61-75).
        // No arg.
        Add(gw, typeof(MapKeyLightsDialog), "StartButton_Click", (o, _, _) => ((MapKeyLightsDialog)o).PressStart());
        Add(gw, typeof(MapKeyLightsDialog), "BackButton_Click", (o, _, _) => ((MapKeyLightsDialog)o).PressBack());
        Add(gw, typeof(MapKeyLightsDialog), "SkipButton_Click", (o, _, _) => ((MapKeyLightsDialog)o).PressSkip());
        Add(gw, typeof(MapKeyLightsDialog), "ForgetButton_Click", (o, _, _) => ((MapKeyLightsDialog)o).PressForget());
        Add(gw, typeof(MapKeyLightsDialog), "StopButton_Click", (o, _, _) => ((MapKeyLightsDialog)o).PressStop());
        // Forget All (25-27). No arg.
        Add(gw, typeof(MapKeyLightsDialog), "ForgetAllButton_Click", (o, _, _) =>
            ((MapKeyLightsDialog)o).PressForgetAll());
        // Export (21-22), with the file handed to the page that asked, as a
        // profile's Export is (PageRoot.Profiles.cs, ExportProfile). No arg.
        Add(gw, typeof(MapKeyLightsDialog), "ExportButton_Click", (o, _, _) =>
        {
            using var save = Transfers.ArmSave();
            ((MapKeyLightsDialog)o).PressExport();
            string token = save.Offer();
            if (token == null) return;
            string name = save.Name;
            Connection.Current?.Tell("transfer", w =>
            {
                w.WriteString("name", name);
                w.WriteString("url", PageServer.TransferPath + token);
            });
        });
        // Import (23-24), with the file the page posted, which the box took
        // under a token (Transfers.cs, Receive). arg: { "token": s }. A token
        // that finds no file opens nothing.
        Add(gw, typeof(MapKeyLightsDialog), "ImportButton_Click", (o, a, _) =>
        {
            if (Transfers.TakeUpload(StringOf(a, "token"), out string path)) ((MapKeyLightsDialog)o).PressImport(path);
        });
        // Close, and Escape while the dialog does not listen, since Close is
        // IsCancel (28-29). No arg.
        Add(gw, typeof(MapKeyLightsDialog), "Cancel", (o, _, _) => ((MapKeyLightsDialog)o).PressClose());
        // A key pressed while the dialog listens (OnPreviewKeyDown,
        // MapKeyLightsDialog.xaml.cs 67-83). arg: { "scanKey": n, "vk": n,
        // "repeat": bool, "ctrl": bool }, the scan key as a key message
        // carries it (0x100 for the E0 form, 0 for none), its key code,
        // whether the key repeats and whether a Ctrl is down
        // (Keyboard.Modifiers, 74).
        Add(gw, typeof(MapKeyLightsDialog), "KeyDown", (o, a, _) =>
        {
            if (!TryInt(a, "scanKey", out int scanKey) || !TryInt(a, "vk", out int vk)) return;
            if (scanKey < 0 || scanKey > 0x1FF || vk < 0 || vk > 0xFF) return;
            bool repeat = a.TryGetProperty("repeat", out var r) && r.ValueKind == JsonValueKind.True;
            bool ctrl = a.TryGetProperty("ctrl", out var c) && c.ValueKind == JsonValueKind.True;
            ((MapKeyLightsDialog)o).KeyDown(scanKey, vk, repeat, ctrl);
        });
        // The page lost the focus to another window (52-53).
        Add(gw, typeof(MapKeyLightsDialog), "Deactivated", (o, _, _) => ((MapKeyLightsDialog)o).Left());
        // A key released while the dialog listens (OnPreviewKeyUp, 100-110).
        // arg: { "scanKey": n, "vk": n }.
        Add(gw, typeof(MapKeyLightsDialog), "KeyUp", (o, a, _) =>
        {
            if (!TryInt(a, "scanKey", out int scanKey) || !TryInt(a, "vk", out int vk)) return;
            if (scanKey < 0 || scanKey > 0x1FF || vk < 0 || vk > 0xFF) return;
            ((MapKeyLightsDialog)o).KeyUp(scanKey, vk);
        });
    }
}
