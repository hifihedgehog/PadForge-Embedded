// A keyboard screen's row on the Devices page (#519): its Screen button and
// the dialog it opens, which the page shows (KeyboardScreens.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureKeyboardScreens(GraphWriter gw)
    {
        // The Screen button (DevicesPage.xaml 2810-2812): KeyboardScreen_Click
        // (DevicesPage.xaml.cs 1051-1052 at bb59658c8, lines.json
        // DevicesPage.KeyboardScreens.cs), which opens the dialog for the
        // selected row's screen (MainWindow.KeyboardScreens.cs 63-76). It
        // shows while the page shows the device tools (2751) and the row is a
        // keyboard screen (ShowKeyboardScreen, 2812), and a button out of
        // sight takes no click. No arg.
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        Add(gw, typeof(DevicesViewModel), "KeyboardScreen_Click", (_, _, _) =>
        {
            if (_main.Devices is { ShowDeviceTools: true, SelectedDevice.ShowKeyboardScreen: true }) _devicesPage.KeyboardScreen();
        });
        // The dialog, which the page shows from Settings.KeyboardScreenDialog.
        // A Screen Overlay's Choose What It Shows opens it too.
        // The page reads what its controls hold, and each mode's and slot's
        // Value and Name (KeyboardScreenDialog.xaml.cs 41-44).
        gw.Only[typeof(KeyboardScreenDialog)] = KeyboardScreenDialog.PageMembers;
        // Choose Picture (KeyboardScreenDialog.xaml 79-81) and the profile's
        // Choose Picture (87-88), whose file dialog answers with the file the
        // page posted, and Cancel without one. The settings and the profile
        // keep the file's path (KeyboardScreenDialog.xaml.cs 225-252), so the
        // box keeps the file (WithKeptPicture, PageRoot.PictureSteps.cs).
        // arg: { "tokens" }, the file the page posted.
        Add(gw, typeof(KeyboardScreenDialog), "ChoosePicture_Click", (o, a, _) =>
        {
            var d = (KeyboardScreenDialog)o;
            d.KeepCopy(WithKeptPicture(a, d.PressChoosePicture, d.HoldsPicture));
        });
        Add(gw, typeof(KeyboardScreenDialog), "ChooseProfilePicture_Click", (o, a, _) =>
        {
            var d = (KeyboardScreenDialog)o;
            d.KeepCopy(WithKeptPicture(a, d.PressChooseProfilePicture, d.HoldsProfilePicture));
        });
        // The chosen picture's reset (82) and the pan's (131). No arg.
        Add(gw, typeof(KeyboardScreenDialog), "ResetPicture_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressResetPicture());
        Add(gw, typeof(KeyboardScreenDialog), "ResetPan_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressResetPan());
        // The zoom's reset, for an overlay's picture. No arg.
        Add(gw, typeof(KeyboardScreenDialog), "ResetZoom_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressResetZoom());
        // A box of the pan loses the focus, or the zoom's box. arg: { "zoom",
        // "x", "y" }, the text of each box that shows.
        Add(gw, typeof(KeyboardScreenDialog), "PanBox_LostFocus", (o, a, _) =>
            ((KeyboardScreenDialog)o).PressPan(Typed(a, "zoom"), Typed(a, "x"), Typed(a, "y")));
        Add(gw, typeof(KeyboardScreenDialog), "ZoomBox_LostFocus", (o, a, _) =>
            ((KeyboardScreenDialog)o).PressZoom(Typed(a, "zoom"), Typed(a, "x"), Typed(a, "y")));
        // The mode's reset (74), Remove Profile Picture (89-91) and the
        // slot's reset (104). No arg.
        Add(gw, typeof(KeyboardScreenDialog), "ResetMode_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressResetMode());
        Add(gw, typeof(KeyboardScreenDialog), "RemoveProfilePicture_Click", (o, _, _) =>
            ((KeyboardScreenDialog)o).PressRemoveProfilePicture());
        Add(gw, typeof(KeyboardScreenDialog), "ResetLightbarSlot_Click", (o, _, _) =>
            ((KeyboardScreenDialog)o).PressResetLightbarSlot());
        // Save, which Enter sends too. Enter leaves the box being typed in
        // focused, so Save reads the boxes itself (ReadBoxes). arg: none, or
        // { "zoom", "x", "y" }, the text of each box that shows.
        Add(gw, typeof(KeyboardScreenDialog), "SaveButton_Click", (o, a, _) =>
        {
            var d = (KeyboardScreenDialog)o;
            d.TypeBoxes(Typed(a, "zoom"), Typed(a, "x"), Typed(a, "y"));
            d.PressSave();
        });
        // Cancel, and Escape, since Cancel is IsCancel (37-38). No arg.
        Add(gw, typeof(KeyboardScreenDialog), "Cancel", (o, _, _) => ((KeyboardScreenDialog)o).PressCancel());
    }

    /// <summary>The text a box of the dialog holds, from a call's arg, or null
    /// when the call names none or more than a person types there.</summary>
    static string Typed(JsonElement a, string name)
        => a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            && v.GetString() is { Length: <= 32 } text ? text : null;
}
