// The Devices page's Settings card (DevicesPage.xaml 2508-2830): the call
// behind its Mouse DPI box. Reset All and each row's reset are the Devices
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
            // MouseDpi_LostFocus (DevicesPage.xaml.cs 784-792, lines.json
            // DevicesPage.SettingsCard.cs). WPF's binding writes the row's
            // MouseDpi when the box loses focus, and the handler saves the
            // row. The page sets MouseDpi first and then calls, so the
            // handler gets no TextBox to update and saves the row as it
            // stands. No arg.
            Add(gw, typeof(DevicesViewModel), "MouseDpi_LostFocus", (o, _, _) => _devicesPage.MouseDpiLostFocus());
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        internal void MouseDpiLostFocus() => MouseDpi_LostFocus(this, new System.Windows.RoutedEventArgs());
    }
}
