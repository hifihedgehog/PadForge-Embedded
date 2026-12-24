// The Devices page's Settings card (DevicesPage.xaml 2508-2830): the calls
// behind its Mouse DPI box, idle disconnect box and Quick Charge and native
// arrows switches. Reset All and each row's reset are the Devices
// view model's own commands (DevicesViewModel.SettingResets.cs).
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        partial void ConfigureDevicesSettings(GraphWriter gw)
        {
            _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
            // The Mouse DPI box's LostFocus (DevicesPage.xaml 2645-2648),
            // MouseDpi_LostFocus (DevicesPage.xaml.cs 785-793, lines.json
            // DevicesPage.SettingsCard.cs). WPF's binding writes the row's
            // MouseDpi when the box loses focus, and the handler saves the
            // row. The page sets MouseDpi first and then calls, so the
            // handler gets no TextBox to update and saves the row as it
            // stands. No arg.
            Add(gw, typeof(DevicesViewModel), "MouseDpi_LostFocus", (o, _, _) => _devicesPage.MouseDpiLostFocus());
            // The idle disconnect box's LostFocus (DevicesPage.xaml 2673-2675),
            // IdleDisconnect_LostFocus (DevicesPage.xaml.cs 794-811 at bb59658c8): the page
            // sets IdleDisconnectMinutes first, and the handler saves the row.
            // The Quick Charge switch's Click (2690-2693), QuickCharge_Click
            // (746-756): the page sets QuickChargeEnabled first, and the
            // handler saves the row. The native arrows switch's Click
            // (2706-2709), NativeArrows_Click (1046-1047): the view model's
            // Bliss-Box request. No arg.
            Add(gw, typeof(DevicesViewModel), "IdleDisconnect_LostFocus", (o, _, _) => _devicesPage.IdleDisconnectLostFocus());
            Add(gw, typeof(DevicesViewModel), "QuickCharge_Click", (o, _, _) => _devicesPage.QuickChargeClick());
            Add(gw, typeof(DevicesViewModel), "NativeArrows_Click", (o, _, _) => _devicesPage.NativeArrowsClick());
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        internal void MouseDpiLostFocus() => MouseDpi_LostFocus(this, new System.Windows.RoutedEventArgs());

        internal void IdleDisconnectLostFocus() => IdleDisconnect_LostFocus(this, new System.Windows.RoutedEventArgs());

        internal void QuickChargeClick() => QuickCharge_Click(this, new System.Windows.RoutedEventArgs());

        internal void NativeArrowsClick() => NativeArrows_Click(this, new System.Windows.RoutedEventArgs());
    }
}
