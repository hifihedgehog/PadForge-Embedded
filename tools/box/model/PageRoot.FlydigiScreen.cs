// A Flydigi Apex pad's Controller Screen (#586): the Devices page's button
// and the dialog it opens, which the page shows (FlydigiScreen.cs).
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureFlydigiScreen(GraphWriter gw)
    {
        // Controller Screen (DevicesPage.xaml 2813-2816): FlydigiScreen_Click
        // (DevicesPage.xaml.cs 1054-1055 at bb59658c8, lines.json
        // DevicesPage.FlydigiScreen.cs), which opens the dialog as the
        // settings' FlydigiScreenDialog. The button shows while the selected
        // row's ShowFlydigiScreen is true (2816), and a collapsed button takes
        // no click. No arg.
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        Add(gw, typeof(DevicesViewModel), "FlydigiScreen_Click", (_, _, _) =>
        {
            if (_main.Devices?.SelectedDevice?.ShowFlydigiScreen == true) _devicesPage.FlydigiScreen();
        });
        // The dialog, which the page shows from Settings.FlydigiScreenDialog.
        // The page reads what its controls hold.
        gw.Only[typeof(FlydigiScreenDialog)] = FlydigiScreenDialog.PageMembers;
        // Choose Picture (FlydigiScreenDialog.xaml 64-66) and the profile's
        // Choose Picture (71-72), whose file dialog answers with the file the
        // page posted, and Cancel without one. Both keep the file's path
        // (FlydigiScreenDialog.xaml.cs 263-277), so the box keeps the file
        // (WithKeptPicture, PageRoot.PictureSteps.cs). The chosen picture is
        // for the one upload and saved nowhere (32-33), so its copy goes
        // when another picture or the dialog's close lets go of it. arg:
        // { "tokens" }, the file the page posted.
        Add(gw, typeof(FlydigiScreenDialog), "ChoosePicture_Click", (o, a, _) =>
        {
            var d = (FlydigiScreenDialog)o;
            if (WithKeptPicture(a, d.PressChoosePicture, d.HoldsPicture) is string copy) d.KeepCopy(copy);
        });
        Add(gw, typeof(FlydigiScreenDialog), "ChooseProfilePicture_Click", (o, a, _) =>
        {
            var d = (FlydigiScreenDialog)o;
            WithKeptPicture(a, d.PressChooseProfilePicture, d.HoldsProfilePicture);
        });
        // Remove Profile Picture (73-75) and Send,
        // which Enter sends too (20-21). No arg.
        Add(gw, typeof(FlydigiScreenDialog), "RemoveProfilePicture_Click", (o, _, _) =>
            ((FlydigiScreenDialog)o).PressRemoveProfilePicture());
        Add(gw, typeof(FlydigiScreenDialog), "SendButton_Click", (o, _, _) => ((FlydigiScreenDialog)o).PressSend());
        // Close, and Escape, since Close is IsCancel (18-19). While a send
        // runs, the close asks first (FlydigiScreenDialog.xaml.cs 386-402).
        // No arg.
        Add(gw, typeof(FlydigiScreenDialog), "Cancel", (o, _, _) => ((FlydigiScreenDialog)o).PressCancel());
    }
}
