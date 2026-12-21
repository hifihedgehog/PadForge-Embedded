// The Devices page's Read as iCade Controller and Read as Keyboard
// (hifihedgehog/SDL#33 Part 16), and the Namco USIO's two layouts (Part 14).
using System;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureReadAs(GraphWriter gw)
    {
        // Each button (DevicesPage.xaml 2760-2774) shows while its flag of the
        // selected row is true, and a collapsed button takes no click. Its
        // handler asks the view model (DevicesPage.xaml.cs 1020-1030), and
        // MainWindow's own lines make the change (MainWindow.xaml.cs 994-995
        // and 2952-2997, lines.json). No arg.
        void Tool(string name, Func<DeviceRowViewModel, bool> shown, Action<DevicesViewModel> press) =>
            Add(gw, typeof(DevicesViewModel), name, (o, _, _) =>
            {
                var devices = (DevicesViewModel)o;
                if (devices.SelectedDevice is { } row && shown(row)) press(devices);
            });
        Tool("ReadAsICade_Click", r => r.ShowReadAsICade, d => d.RequestICadeMode(true));
        Tool("ReadAsKeyboard_Click", r => r.ShowReadAsKeyboard, d => d.RequestICadeMode(false));
        Tool("UsioTekken_Click", r => r.ShowUsioTekken, d => d.RequestUsioLayout(InputManager.UsioTekken));
        Tool("UsioTaiko_Click", r => r.ShowUsioTaiko, d => d.RequestUsioLayout(InputManager.UsioTaiko));
    }
}
