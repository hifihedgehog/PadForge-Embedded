// Switches of PadForge that belong to a PC and that the box's page does not
// have. A settings file or a profile from a PC may hold one turned on. It goes
// off again as it comes.
//
// Head tracking on the box takes OpenTrack's poses over the network.
// PadForge's other two sources belong to a PC: FreeTrack is memory that a
// tracker's program shares with the programs beside it, and OpenXR reads the
// headset of the PC. The page offers neither, so neither may count as on.
//
// Game Mods hears what a mod in a game sends to 127.0.0.1, port 6969
// (GameModServer.cs), and no game runs on the box.
//
// Continue Polling When Window Loses Focus is turned the other way: off, it
// stops the engine while another program is in front. The box has no window,
// so none of its own is ever in front, and off would stop it for good. The
// page has no switch for it.
//
// The diagnostics log is the third. PadForge turns it on where it reads the
// settings, so those lines are left out there (SettingsService.cs in
// lines.json).
#nullable disable
using PadForge.ViewModels;

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>Turns them off as soon as anything turns one on: a switch
        /// that holds one, as Head Tracking's does with FreeTrack
        /// (DashboardViewModel.Extras.cs, HeadTrackingStartingSources), a
        /// profile, or Reload with a settings file from a PC. The file that the
        /// start reads is in by now, so what it turned on goes off here. The
        /// sources that Head Tracking's switch brings back hold the network one,
        /// or it would turn on nothing. Polling with no window in front goes
        /// back on the same way.</summary>
        private void KeepPcSwitchesOff()
        {
            var dash = _viewModel.Dashboard;
            const int Udp = DashboardViewModel.HeadTrackingUdpBit;
            dash.PropertyChanged += (s, e) =>
            {
                switch (e.PropertyName)
                {
                    case nameof(DashboardViewModel.HeadTrackingFreeTrack):
                        dash.HeadTrackingFreeTrack = false;
                        break;
                    case nameof(DashboardViewModel.HeadTrackingOpenXr):
                        dash.HeadTrackingOpenXr = false;
                        break;
                    case nameof(DashboardViewModel.HeadTrackingLastSources):
                        // Zero is a switch that has turned nothing off yet.
                        if (dash.HeadTrackingLastSources != 0) dash.HeadTrackingLastSources = Udp;
                        break;
                    case nameof(DashboardViewModel.EnableGameModServer):
                        dash.EnableGameModServer = false;
                        break;
                }
            };
            dash.HeadTrackingFreeTrack = false;
            dash.HeadTrackingOpenXr = false;
            if (dash.HeadTrackingLastSources != 0) dash.HeadTrackingLastSources = Udp;
            dash.EnableGameModServer = false;
            var settings = _viewModel.Settings;
            settings.PropertyChanged += (s, e) =>
            {
                if (e.PropertyName == nameof(SettingsViewModel.EnablePollingOnFocusLoss)) settings.EnablePollingOnFocusLoss = true;
            };
            settings.EnablePollingOnFocusLoss = true;
        }
    }
}
