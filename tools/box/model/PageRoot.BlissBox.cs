// A Bliss-Box port's tools on the Devices page (#469): Player Number,
// Dreamcast Screen, Back Up Controller Pak and Restore Controller Pak, and
// the two dialogs the first two open, which the page shows (BlissBox.cs).
using System.Text.Json;
using System.Threading.Tasks;
using BoxModel.Channel;
using PadForge;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureBlissBox(GraphWriter gw)
    {
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        // The dialogs show on the settings from here on (BlissBox.cs).
        BlissBoxPlayerDialog.ShowsOn = _main.Settings;
        DreamcastScreenDialog.ShowsOn = _main.Settings;
        // Player Number (DevicesPage.xaml 2790-2794): BlissBoxPlayer_Click
        // (DevicesPage.xaml.cs 1034-1035 at bb59658c8, lines.json DevicesPage.BlissBox.cs),
        // which opens the dialog as the settings' BlissBoxPlayerDialog, and
        // sets the number the dialog leaves (MainWindow.BlissBox.cs 35-60).
        // Dreamcast Screen (2795-2799): DreamcastScreen_Click (1037-1038),
        // which opens the dialog as the settings' DreamcastScreenDialog, and
        // keeps what it saves (62-88). Each button shows while the selected
        // row's flag is true and the page shows the device tools (2751,
        // 2794 and 2799), and is on while the port is idle (2792 and 2797).
        // A button off or out of sight takes no click. No arg.
        Add(gw, typeof(DevicesViewModel), "BlissBoxPlayer_Click", (_, _, _) =>
        {
            if (BlissBoxTool(r => r.ShowBlissBoxPlayer)) _devicesPage.PressBlissBoxPlayer();
        });
        Add(gw, typeof(DevicesViewModel), "DreamcastScreen_Click", (_, _, _) =>
        {
            if (BlissBoxTool(r => r.ShowDreamcastScreen)) _devicesPage.PressDreamcastScreen();
        });
        // Back Up Controller Pak (2800-2804): PakBackup_Click (1040-1041),
        // whose save dialog answers with a path of the box's own while this
        // call armed it (Transfers.cs). MainWindow asks it before its first
        // wait (99 and 107), and writes the file once the backup's job ends
        // (115). When the file was written, the page gets { "op":
        // "transfer", "name": text, "url": text } and fetches the url once, as
        // Read Your Recording's Save hands its file (PageRoot.Settings.cs).
        // The button shows and is on as Player Number's does (2802 and 2804).
        // No arg.
        Add(gw, typeof(DevicesViewModel), "PakBackup_Click", async (_, _, _) =>
        {
            if (!BlissBoxTool(r => r.ShowControllerPak)) return;
            var connection = Connection.Current;
            Task running;
            var save = Transfers.ArmSave();
            try
            {
                _devicesPage.PressPakBackup();
                running = MainWindowServices.BlissBoxRunning;
            }
            finally { save.Dispose(); }
            await running;
            string token = save.Offer();
            if (token == null) return;
            string name = save.Name;
            connection?.Tell("transfer", w =>
            {
                w.WriteString("name", name);
                w.WriteString("url", PageServer.TransferPath + token);
            });
        });
        // Restore Controller Pak (2805-2809): PakRestore_Click (1043-1044),
        // whose open dialog answers with the file the page posted
        // (Transfers.cs, ArmOpen), and Cancel without one. MainWindow reads
        // the file after its first wait (129-131), so the file goes once the
        // restore is done. The confirm before the write is the settings'
        // (142-145, ConfirmOnPage.Ask). The button shows and is on as Player
        // Number's does (2807 and 2809). arg: { "token" }, the file the page
        // posted.
        Add(gw, typeof(DevicesViewModel), "PakRestore_Click", async (_, a, _) =>
        {
            if (!BlissBoxTool(r => r.ShowControllerPak)) return;
            string path = null;
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("token", out var token)
                && token.ValueKind == JsonValueKind.String && Transfers.TakeUpload(token.GetString(), out string taken))
                path = taken;
            try
            {
                Task running;
                if (path == null)
                {
                    _devicesPage.PressPakRestore();
                    running = MainWindowServices.BlissBoxRunning;
                }
                else
                {
                    using (Transfers.ArmOpen(path))
                    {
                        _devicesPage.PressPakRestore();
                        running = MainWindowServices.BlissBoxRunning;
                    }
                }
                await running;
            }
            finally
            {
                if (path != null) Transfers.Remove(path);
            }
        });

        // The Player Number dialog, which the page shows from
        // Settings.BlissBoxPlayerDialog. The page reads what its controls
        // hold and sets PlayerBoxSelectedIndex when a number is picked.
        gw.Only[typeof(BlissBoxPlayerDialog)] = BlissBoxPlayerDialog.PageMembers;
        // The number's reset (BlissBoxPlayerDialog.xaml 42), Set Player
        // (21-23) and Cancel, which Escape and Enter press (18-20). No arg.
        Add(gw, typeof(BlissBoxPlayerDialog), "ResetPlayer_Click", (o, _, _) => ((BlissBoxPlayerDialog)o).PressResetPlayer());
        Add(gw, typeof(BlissBoxPlayerDialog), "ActionButton_Click", (o, _, _) => ((BlissBoxPlayerDialog)o).PressAction());
        Add(gw, typeof(BlissBoxPlayerDialog), "Cancel", (o, _, _) => ((BlissBoxPlayerDialog)o).PressCancel());

        // The Dreamcast Screen dialog, which the page shows from
        // Settings.DreamcastScreenDialog. The page reads what its controls
        // hold and sets ModeBoxSelectedIndex when a mode is picked.
        gw.Only[typeof(DreamcastScreenDialog)] = DreamcastScreenDialog.PageMembers;
        // The mode's reset (DreamcastScreenDialog.xaml 56), the chosen
        // picture's reset (64), Remove Profile Picture (71-73), Save, which
        // Enter presses (20-21), and Cancel, which Escape presses (18-19).
        // No arg.
        Add(gw, typeof(DreamcastScreenDialog), "ResetMode_Click", (o, _, _) => ((DreamcastScreenDialog)o).PressResetMode());
        Add(gw, typeof(DreamcastScreenDialog), "ResetPicture_Click", (o, _, _) => ((DreamcastScreenDialog)o).PressResetPicture());
        Add(gw, typeof(DreamcastScreenDialog), "RemoveProfilePicture_Click", (o, _, _) =>
            ((DreamcastScreenDialog)o).PressRemoveProfilePicture());
        Add(gw, typeof(DreamcastScreenDialog), "SaveButton_Click", (o, _, _) => ((DreamcastScreenDialog)o).PressSave());
        Add(gw, typeof(DreamcastScreenDialog), "Cancel", (o, _, _) => ((DreamcastScreenDialog)o).PressCancel());
        // Choose Picture (61-63) and the profile's Choose Picture (69-70),
        // whose file dialog answers with the file the page posted, and
        // Cancel without one (WithPictureFiles, PageRoot.PictureSteps.cs).
        // The dialog reads the file at once (136). arg: { "tokens" }, the
        // file the page posted.
        Add(gw, typeof(DreamcastScreenDialog), "ChoosePicture_Click", (o, a, _) =>
            WithPictureFiles(a, ((DreamcastScreenDialog)o).PressChoosePicture));
        Add(gw, typeof(DreamcastScreenDialog), "ChooseProfilePicture_Click", (o, a, _) =>
            WithPictureFiles(a, ((DreamcastScreenDialog)o).PressChooseProfilePicture));
    }

    /// <summary>Whether a Bliss-Box tool takes a click: the page shows the
    /// device tools (DevicesPage.xaml 2751), the selected row's flag for the
    /// tool holds, and the port is idle (BlissBoxIdle, 2792).</summary>
    bool BlissBoxTool(System.Func<PadForge.ViewModels.DeviceRowViewModel, bool> shows)
        => _main.Devices is { ShowDeviceTools: true, SelectedDevice: { BlissBoxIdle: true } row } && shows(row);
}
