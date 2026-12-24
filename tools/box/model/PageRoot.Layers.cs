// The layer bar's calls on the page's root: PadForge's own handlers add,
// configure, rename, copy, paste, clear and delete the pad's shift layers on
// the pad's page (Layers.cs, lines.json PadPage.Layers.cs). + Shift Layer and
// a tab's Configure open PadForge's Shift Layer window, the pad's ShiftDialog
// (ShiftDialog.cs), which the page shows and works through the window's
// members and calls. A layer's Delete, from a tab or from the window's Delete
// Layer, opens PadForge's confirm, the pad's ConfirmDialog (Confirm.cs), which
// the page shows and answers through its two calls. The page shows the rename
// popup and calls the handler where it goes on past it.
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureLayers(GraphWriter gw)
    {
        // + Shift Layer (PadPage.xaml.cs 3239-3291 at bb59658c8): AddShiftLayer_Click on
        // the pad's page opens the Shift Layer window. No arg.
        Add(gw, typeof(PadViewModel), "AddShiftLayer_Click", (o, _, _) =>
            ((PadViewModel)o).LayersPage?.AddShiftLayer_Click());
        // A tab's Configure (3394-3538), which opens the window for the
        // layer of the tab's mask, in its Base look for Base (3403-3420).
        // arg: {"mask": the tab's mask}.
        Add(gw, typeof(PadViewModel), "ShiftLayer_Configure_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Configure_Click(StringOf(a, "mask")));
        // A tab's Rename (3648-3688), which opens the pad's
        // RenameLayerPopup. arg: {"mask": the tab's mask}.
        Add(gw, typeof(PadViewModel), "ShiftLayer_Rename_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Rename_Click(StringOf(a, "mask")));
        // The popup's Save, and Enter in its box (3690-3696 and 3704-3748).
        // arg: {"text": the box's text}.
        Add(gw, typeof(PadViewModel), "RenameLayerSave_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.RenameLayerSave_Click(StringOf(a, "text")));
        // The popup's Cancel, and Escape in its box (3697-3701 and
        // 3750-3754). No arg.
        Add(gw, typeof(PadViewModel), "RenameLayerCancel_Click", (o, _, _) =>
            ((PadViewModel)o).LayersPage?.RenameLayerCancel_Click());
        // A tab's Copy, Paste, Clear and Delete (3801-3819, 3821-3885,
        // 3887-3912 and 3914-3972). A person's Paste and Clear run at once,
        // and Delete asks the confirm first (3948-3950). arg: {"mask": the
        // tab's mask}.
        Add(gw, typeof(PadViewModel), "ShiftLayer_Copy_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Copy_Click(StringOf(a, "mask")));
        Add(gw, typeof(PadViewModel), "ShiftLayer_Paste_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Paste_Click(StringOf(a, "mask")));
        Add(gw, typeof(PadViewModel), "ShiftLayer_Clear_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Clear_Click(StringOf(a, "mask")));
        Add(gw, typeof(PadViewModel), "ShiftLayer_Delete_Click", (o, a, _) =>
            ((PadViewModel)o).LayersPage?.ShiftLayer_Delete_Click(StringOf(a, "mask")));

        // Clear All in the header's More and in the Mappings card's More:
        // ClearAllMappings_Click after its confirm, which the page draws
        // (lines.json PadPage.ClearAll.cs). It clears the active layer's rows,
        // and on the Base layer it also cancels a mapping that a Bliss-Box
        // port still owes the slot. No arg.
        Add(gw, typeof(PadViewModel), "ClearAllMappings_Click", (o, _, _) =>
            PadPage.ClearAllMappingsConfirmed((PadViewModel)o, _core.Settings));

        // PadForge's confirm: its title, its line, the thing at stake and
        // its two buttons (Confirm.cs), and none of the window's own members.
        gw.Only[typeof(ConfirmDialog)] = ConfirmDialog.PageMembers;
        // The action's Click (ConfirmDialog.xaml 22). No arg.
        Add(gw, typeof(ConfirmDialog), "ActionButton_Click", (o, _, _) => ((ConfirmDialog)o).Act());
        // Cancel, and Escape, since Cancel is IsCancel (ConfirmDialog.xaml
        // 21). No arg.
        Add(gw, typeof(ConfirmDialog), "Cancel", (o, _, _) => ((ConfirmDialog)o).Cancel());

        // The Shift Layer window: its title, its subtitle and what its
        // controls hold (ShiftDialog.cs), and none of the window's own
        // members. The page sets the controls through the members that have
        // a setter, each of which runs the handler the XAML attaches to it.
        gw.Only[typeof(ShiftActivatorDialog)] = ShiftActivatorDialog.PageMembers;
        // Save, and Enter in the window, since Save is IsDefault
        // (ShiftActivatorDialog.xaml 83-85). The page sends what a value box
        // holds before Save, since on the box no box holds the keyboard's
        // focus for Save's lines to commit (ShiftActivatorDialog.xaml.cs
        // 899-900). No arg.
        Add(gw, typeof(ShiftActivatorDialog), "SaveButton_Click", (o, _, _) => ((ShiftActivatorDialog)o).Save());
        // Cancel, and Escape (ShiftActivatorDialog.xaml 81-82). No arg.
        Add(gw, typeof(ShiftActivatorDialog), "Cancel", (o, _, _) => ((ShiftActivatorDialog)o).Cancel());
        // Delete Layer (74-76), which closes the window. The handler's lines
        // after the window then open the confirm (PadPage.xaml.cs 3460-3464 at bb59658c8).
        // No arg.
        Add(gw, typeof(ShiftActivatorDialog), "DeleteLayerButton_Click", (o, _, _) => ((ShiftActivatorDialog)o).DeleteLayer());
        // The two pickers' Record buttons (136 and 167). A press starts a
        // recording and the next one ends it. No arg.
        Add(gw, typeof(ShiftActivatorDialog), "InputRecord_Click", (o, _, _) => ((ShiftActivatorDialog)o).InputRecord());
        Add(gw, typeof(ShiftActivatorDialog), "ChordSecondRecord_Click", (o, _, _) => ((ShiftActivatorDialog)o).ChordSecondRecord());
        // The two pickers' Clear buttons (139 and 170). No arg.
        Add(gw, typeof(ShiftActivatorDialog), "InputClear_Click", (o, _, _) => ((ShiftActivatorDialog)o).InputClear());
        Add(gw, typeof(ShiftActivatorDialog), "ChordSecondClear_Click", (o, _, _) => ((ShiftActivatorDialog)o).ChordSecondClear());
        // A row's reset (189-379). arg: {"tag": the button's Tag}.
        Add(gw, typeof(ShiftActivatorDialog), "ResetSetting_Click", (o, a, _) => ((ShiftActivatorDialog)o).ResetSetting(StringOf(a, "tag")));
        // The delay's and the auto-cancel's resets (337 and 359), the color's
        // Clear (392) and the three channel resets (430, 442 and 454). No arg.
        Add(gw, typeof(ShiftActivatorDialog), "ResetDelay_Click", (o, _, _) => ((ShiftActivatorDialog)o).ResetDelay());
        Add(gw, typeof(ShiftActivatorDialog), "ResetAutoCancel_Click", (o, _, _) => ((ShiftActivatorDialog)o).ResetAutoCancel());
        Add(gw, typeof(ShiftActivatorDialog), "ClearColor_Click", (o, _, _) => ((ShiftActivatorDialog)o).ClearColor());
        Add(gw, typeof(ShiftActivatorDialog), "ResetRed_Click", (o, _, _) => ((ShiftActivatorDialog)o).ResetRed());
        Add(gw, typeof(ShiftActivatorDialog), "ResetGreen_Click", (o, _, _) => ((ShiftActivatorDialog)o).ResetGreen());
        Add(gw, typeof(ShiftActivatorDialog), "ResetBlue_Click", (o, _, _) => ((ShiftActivatorDialog)o).ResetBlue());
        // The hex box's Enter and its losing the focus (KeyDown and
        // LostFocus, 420), which apply what the page set in it. KeyDown's
        // arg: {"key": "Enter"}. Another key does nothing, as in PadForge.
        Add(gw, typeof(ShiftActivatorDialog), "ColorHexBox_KeyDown", (o, a, _) =>
        {
            if (StringOf(a, "key") == "Enter") ((ShiftActivatorDialog)o).ColorHexEnter();
        });
        Add(gw, typeof(ShiftActivatorDialog), "ColorHexBox_LostFocus", (o, _, _) => ((ShiftActivatorDialog)o).ColorHexLostFocus());
    }

    /// <summary>An object arg's string member, or null.</summary>
    static string StringOf(JsonElement a, string name) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString() : null;
}
