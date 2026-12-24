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
        // handler asks the view model (DevicesPage.xaml.cs 1021-1031), and
        // MainWindow's own lines make the change (MainWindow.xaml.cs 1000-1001
        // and 2960-3005, lines.json). No arg.
        static void Press(object o, Func<DeviceRowViewModel, bool> shown, Action<DevicesViewModel> ask)
        {
            var devices = (DevicesViewModel)o;
            if (devices.SelectedDevice is { } row && shown(row)) ask(devices);
        }
        Add(gw, typeof(DevicesViewModel), "ReadAsICade_Click", (o, _, _) =>
            Press(o, r => r.ShowReadAsICade, d => d.RequestICadeMode(true)));
        Add(gw, typeof(DevicesViewModel), "ReadAsKeyboard_Click", (o, _, _) =>
            Press(o, r => r.ShowReadAsKeyboard, d => d.RequestICadeMode(false)));
        Add(gw, typeof(DevicesViewModel), "UsioTekken_Click", (o, _, _) =>
            Press(o, r => r.ShowUsioTekken, d => d.RequestUsioLayout(InputManager.UsioTekken)));
        Add(gw, typeof(DevicesViewModel), "UsioTaiko_Click", (o, _, _) =>
            Press(o, r => r.ShowUsioTaiko, d => d.RequestUsioLayout(InputManager.UsioTaiko)));
    }
}
