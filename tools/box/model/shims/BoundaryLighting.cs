// The box's side of the lighting tables generated from QMK's layout data,
// which PadForge's LICENSE (bb59658c8, lines 1441-1454) puts under
// GPL-2.0-or-later. Until they are in the box's build, the PadForge files
// that read them get the declarations below, each empty, so no QMK layout
// places a light and no QMK board is matched.
using System;

namespace PadForge.Common.Input.Peripherals.HidFamilies
{
    /// <summary>PluginQmkTables.g.cs 6-2594, the boards generated from
    /// qmk-plugins and QMK's own folders. PluginDevices.QmkBoards
    /// (PluginDevices.cs 1092-1094) then yields none.</summary>
    internal static partial class PluginQmkTables
    {
        internal static readonly PluginQmkBoard[] Boards = Array.Empty<PluginQmkBoard>();
    }
}

namespace PadForge.Views
{
    /// <summary>The key sets of KeyboardFamilies.g.cs, generated from QMK's
    /// layout data (GPL), are not on the box. Each set is empty, so no QMK
    /// layout places a light (ScreenPicture.cs BestLayout) and the key
    /// picker's generic map has no keys (KeyTargetPickerViewModel.cs
    /// 255-275).</summary>
    internal static partial class KeyboardFamilies
    {
        internal static readonly LayoutKey[] FullsizeAnsi = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] FullsizeIso = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] FullsizeExtended = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Tkl = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SeventyFive = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SixtyFive = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SixtyFiveBlocker = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Sixty = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Hhkb = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] HhkbJis = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] KeychronQ6 = Array.Empty<LayoutKey>();
    }
}
