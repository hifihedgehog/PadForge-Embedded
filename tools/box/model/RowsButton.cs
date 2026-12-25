// The click on Stop of a recording, which is no input to record.
//
// PadForge leaves the left click of a mouse out of a shortcut or a macro
// trigger while the pointer is on a button of the row that is recording
// (RecordedClick, Common/Input/RecordedCombo.cs 35-46), since that mouse is an
// input device too. On the box the rows are on the page, and the pointer is
// that of the computer the page is open on. Its mouse is an input of the box
// only when that computer is a PC linked through Remote Link that shares it.
// A mouse at the box itself moves no pointer on the page, so its clicks are
// recorded wherever the page's pointer is.
using System.Linq;
using PadForge.Common.Input;
using PadForge.Engine.RemoteLink;

namespace BoxModel
{
    internal static class RowsButton
    {
        /// <summary>Whether a mouse points at a row's Record or Stop on the
        /// page, as the page said last (web/pages/pad-kit.js,
        /// recordsUnder).</summary>
        internal static volatile bool Pointed;

        /// <summary>Whether the click that is held now is one on that
        /// button.</summary>
        internal static bool IsClicked()
        {
            if (!Pointed || SettingsManager.UserDevices is not { } devices) return false;
            lock (devices.SyncRoot)
                return devices.Items.Any(ud => ud.IsOnline && ud.IsMouse && ud.Device is RemotePeerDevice
                    && ud.InputState?.Buttons is { Length: > 0 } buttons && buttons[0]);
        }
    }
}
