// The Extended card's calls on the page's root: PadForge's own handlers for
// the card under the picture's card (PadPage.xaml 4423-4521) run on the pad's
// page (ExtendedCard.cs, lines.json PadPage.ExtendedCard.cs and
// PadPage.ExtendedSettingResets.cs). The page sets the Customize switch and
// the boxes' text through the card's members, and sends what WPF raises
// after: a box's LostFocus and Enter, and the buttons' Clicks, Clone Device
// 1:1's among them (lines.json PadPage.ExtendedClone.cs).
using BoxModel.Channel;
using PadForge.ViewModels;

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
        // 5607-5651). No arg.
        Add(gw, typeof(ExtendedConfigBar), "ExtendedResetDefaults_Click", (o, _, _) =>
            ((ExtendedConfigBar)o).ResetDefaults());
        // A row's reset (4455-4517): ResetExtendedSetting_Click
        // (PadPage.SettingResets.cs 10-44). arg: {"tag": the button's Tag}.
        Add(gw, typeof(ExtendedConfigBar), "ResetExtendedSetting_Click", (o, a, _) =>
            ((ExtendedConfigBar)o).ResetSetting(StringOf(a, "tag")));
        // Clone Device 1:1 (4442-4445): ExtendedCloneBtn_Click
        // (PadPage.xaml.cs 5844-5907), which shows a notice or asks the
        // confirm as the pad's ConfirmDialog. No arg.
        Add(gw, typeof(ExtendedConfigBar), "ExtendedCloneBtn_Click", (o, _, _) =>
            ((ExtendedConfigBar)o).Clone());
    }
}
