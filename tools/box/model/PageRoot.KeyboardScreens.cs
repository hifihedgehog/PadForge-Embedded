// A Screen Overlay's Choose (#560): the keyboard screen dialog it opens,
// which the page shows (KeyboardScreens.cs). The card's Choose is the
// overlay's own ChooseCommand.
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureKeyboardScreens(GraphWriter gw)
    {
        // The dialog, which the page shows from Settings.KeyboardScreenDialog.
        // The page reads what its controls hold, and each mode's and slot's
        // Value and Name (KeyboardScreenDialog.xaml.cs 41-44).
        gw.Only[typeof(KeyboardScreenDialog)] = KeyboardScreenDialog.PageMembers;
        // The mode's reset (KeyboardScreenDialog.xaml 74), Remove Profile
        // Picture (89-91), the slot's reset (104) and Save, which Enter sends
        // too (39-40). No arg.
        Add(gw, typeof(KeyboardScreenDialog), "ResetMode_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressResetMode());
        Add(gw, typeof(KeyboardScreenDialog), "RemoveProfilePicture_Click", (o, _, _) =>
            ((KeyboardScreenDialog)o).PressRemoveProfilePicture());
        Add(gw, typeof(KeyboardScreenDialog), "ResetLightbarSlot_Click", (o, _, _) =>
            ((KeyboardScreenDialog)o).PressResetLightbarSlot());
        Add(gw, typeof(KeyboardScreenDialog), "SaveButton_Click", (o, _, _) => ((KeyboardScreenDialog)o).PressSave());
        // Cancel, and Escape, since Cancel is IsCancel (37-38). No arg.
        Add(gw, typeof(KeyboardScreenDialog), "Cancel", (o, _, _) => ((KeyboardScreenDialog)o).PressCancel());
    }
}
