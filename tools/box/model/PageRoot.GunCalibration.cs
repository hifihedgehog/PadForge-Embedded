// The Devices page's Calibrate for a light gun and the screen it opens, which
// the page that asked draws over its whole screen (GunCalibration.cs).
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureGunCalibration(GraphWriter gw)
    {
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        // Calibrate (DevicesPage.xaml 2724-2728): GunCalibrate_Click
        // (DevicesPage.xaml.cs 764-780, lines.json
        // DevicesPage.GunCalibration.cs). The button shows while the selected
        // row's ShowGunCalibration holds and is on while its gun is connected.
        // arg: { "page" }, the name the page gives itself.
        Add(gw, typeof(DevicesViewModel), "GunCalibrate_Click", (_, a, _) =>
        {
            if (StringOf(a, "page") is { Length: > 0 and <= 64 } page
                && _main.Devices?.SelectedDevice is { ShowGunCalibration: true, CanCalibrateGun: true })
                _devicesPage.GunCalibrate(page);
        });
        gw.Only[typeof(GunCalibrationSurface)] = GunCalibrationSurface.PageMembers;
        // Escape (GunCalibrationScreen.cs 140-144). No arg.
        Add(gw, typeof(GunCalibrationSurface), "Escape", (o, _, _) => ((GunCalibrationSurface)o).PressEscape());
        // The page draws the screen, sent once a second while it does. No arg.
        Add(gw, typeof(GunCalibrationSurface), "Shown", (o, _, _) => ((GunCalibrationSurface)o).Shown());
    }
}
