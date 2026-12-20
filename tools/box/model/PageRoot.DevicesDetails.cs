// The Devices page's Details card (DevicesPage.xaml 2859-3035): the calls
// behind Force Raw Joystick Mode's switch, Copy Details and Submit Device
// Mapping, and the warning flyout's Proceed, which the Settings card's
// Consume Mapped Inputs switch opens (2568-2590). Force Raw's reset is the Devices view model's own command
// (DevicesViewModel.SettingResets.cs 10-33), and Remove Device is the
// page's confirm and the RemoveDevice call (PageRoot.cs).
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        partial void ConfigureDevicesDetails(GraphWriter gw)
        {
            _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
            // Force Raw Joystick Mode's Click (DevicesPage.xaml 3011),
            // HidingToggle_Click (DevicesPage.xaml.cs 684-721, lines.json
            // DevicesPage.DetailsCard.cs). The switch toggles and then raises
            // Click (wpf ToggleButton.cs 245-249, ButtonBase.cs 57-63), and
            // its TwoWay binding writes the row's ForceRawJoystickMode as
            // IsChecked changes, so the handler saves the row as it stands.
            // The page sets the member first and then calls. No arg.
            Add(gw, typeof(DevicesViewModel), "HidingToggle_Click", (o, _, _) => _devicesPage.HidingToggleClick());
            // The warning flyout's Proceed (DevicesPage.xaml.cs 894-906),
            // which the page draws over Consume Mapped Inputs' switch when a
            // click turns it on for a keyboard or mouse (690-714): the row's
            // ConsumeInputEnabled goes on and the row is saved. Hide from
            // Games, the flyout's other switch, is not on the page. No arg.
            Add(gw, typeof(DevicesViewModel), "HidingWarning_Proceed", (o, _, _) => _devicesPage.HidingWarningProceed(false));
            // Copy Details (3020-3022), CopyDossier_Click (1109-1129): the
            // picked devices' details on the box's clipboard, which tells the
            // page that made the call. No arg.
            Add(gw, typeof(DevicesViewModel), "CopyDossier_Click", (o, _, _) => _devicesPage.CopyDossierClick());
            // Submit Device Mapping (3023-3026), SubmitMapping_Click
            // (911-943): PadForge's address for the selected device, which
            // goes to the page that made the call. No arg.
            Add(gw, typeof(DevicesViewModel), "SubmitMapping_Click", (o, _, _) => _devicesPage.SubmitMappingClick());
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        internal void HidingToggleClick() => HidingToggle_Click(this, new System.Windows.RoutedEventArgs());
        internal void CopyDossierClick() => CopyDossier_Click(this, new System.Windows.RoutedEventArgs());
        internal void SubmitMappingClick() => SubmitMapping_Click(this, new System.Windows.RoutedEventArgs());

        /// <summary>Hands an address PadForge would open in the PC's browser
        /// to the page whose call opened it, as
        /// <c>{ "op": "open", "url" }</c>. Outside a
        /// page's call nothing goes out.</summary>
        static void OpenOnPage(string url) =>
            BoxModel.Channel.Connection.Current?.Tell("open", w => w.WriteString("url", url));
    }
}
