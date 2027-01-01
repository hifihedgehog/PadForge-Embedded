// The menu beside a controller's colorway picker on the box. PadForge's own
// lines list the files a person adds, pick the one for this controller, say
// what is wrong with the others, and make the bytes that Save a Copy writes
// (lines.json ColorwayMenu.Files.cs). This file holds what the menu's window
// gives those lines. The page draws the picker and the menu, and
// PageRoot.Shells.cs has their calls.
using PadForge.ViewModels;

namespace PadForge.Views.Controls
{
    /// <summary>The menu for one call of a page.</summary>
    internal sealed partial class ColorwayMenu(SettingsViewModel settings)
    {
        /// <summary>ConfirmDialog.Notice, which the page shows. Its owner, the
        /// main window, is left out: the page centers the notice.</summary>
        void ShowNotice(ConfirmDialog notice) => settings.ShowConfirmDialog(notice, () => { });
    }
}
