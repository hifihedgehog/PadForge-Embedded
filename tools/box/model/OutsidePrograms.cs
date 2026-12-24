// Outside programs, scripts and assistants on the box. They are left out: the
// box is a device of its own, which no program on a computer can call. It holds
// Automation shut, so its pipes, its network door and its answer page open for
// nothing a settings file from a PC may hold, and the page draws none of its
// parts.
//
// Automation's host is still made. Test Controller and Replay, the two
// plugins PadForge has inside itself, declare their devices in it
// (PluginsHost.cs), and they need nothing it serves.
//
// PADFORGE_OUTSIDE_PROGRAMS=1 in the program's environment offers all of it,
// for the tests that cover it. The installed service sets no such name.
#nullable disable
using PadForge.Services;
using PadForge.ViewModels;

namespace BoxModel
{
    internal static class OutsidePrograms
    {
        /// <summary>Whether the box offers them.</summary>
        internal static readonly bool Offered = Environment.GetEnvironmentVariable("PADFORGE_OUTSIDE_PROGRAMS") == "1";
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>Automation's switch goes off again as a load turns it on,
        /// ahead of the host's own handler (MainWindow.Automation.cs 97-102 at bb59658c8),
        /// so the pipes never open. The answer page asks for no listener,
        /// whatever keys and paired devices the file holds
        /// (WebAnswer.Wanted). The network's door goes off at each load and
        /// each change (KeepTheWebSwitchOff, Automation.cs).</summary>
        private void KeepOutsideProgramsOut()
        {
            if (BoxModel.OutsidePrograms.Offered) return;
            var dash = _viewModel.Dashboard;
            dash.PropertyChanged += (s, e) =>
            {
                if (e.PropertyName == nameof(DashboardViewModel.EnableAutomation)) dash.EnableAutomation = false;
            };
            dash.EnableAutomation = false;
            // Ahead of the door's own handler, which comes with it later.
            Services.Automation.Web.WebAccessStore.Shared.Changed += (s, e) => KeepTheWebSwitchOff();
            WebAnswer.Shared.RowShows = () => false;
        }
    }
}
