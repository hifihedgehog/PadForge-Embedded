// The MIDI card's calls on the page's root: PadForge's own handlers for the
// card under the picture's card (PadPage.xaml 4538-4628) run on the pad's
// page (MidiCard.cs, lines.json PadPage.MidiConfigBar.cs and
// PadPage.MidiSettingResets.cs). The page sets the boxes' text through the
// card's members, and sends what WPF raises after: a box's LostFocus and
// Enter, and the resets' Clicks.
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureMidiCard(GraphWriter gw)
    {
        // What the card's boxes hold, and none of its own members.
        gw.Only[typeof(MidiConfigBar)] = MidiConfigBar.PageMembers;
        // A box losing the focus, which runs MidiConfig_Changed (4572, 4594,
        // 4601, 4608, 4615 and 4622). arg: {"box": the box's x:Name}.
        Add(gw, typeof(MidiConfigBar), "LostFocus", (o, a, _) => ((MidiConfigBar)o).BoxLostFocus(StringOf(a, "box")));
        // A key in a box, which runs MidiConfig_KeyDown. arg: {"box": the
        // box's x:Name, "key": "Enter"}. Another key does nothing.
        Add(gw, typeof(MidiConfigBar), "KeyDown", (o, a, _) =>
            ((MidiConfigBar)o).BoxKeyDown(StringOf(a, "box"), StringOf(a, "key")));
        // Reset All (4544-4552): ResetMidiAll_Click. No arg.
        Add(gw, typeof(MidiConfigBar), "ResetMidiAll_Click", (o, _, _) => ((MidiConfigBar)o).ResetAll());
        // A row's reset (4574, 4596, 4603, 4610, 4617 and 4624):
        // ResetMidiSetting_Click. arg: {"tag": the button's Tag}.
        Add(gw, typeof(MidiConfigBar), "ResetMidiSetting_Click", (o, a, _) =>
            ((MidiConfigBar)o).ResetSetting(StringOf(a, "tag")));
    }
}
