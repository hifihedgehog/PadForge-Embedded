// Plugins (#600) on the box: PadForge's plugins started and ended in
// MainWindow's order (lines.json MainWindow.Plugins.cs). MainWindow makes
// their part once the Automation host is made (MainWindow.xaml.cs 2696 at bb59658c8) and
// ends it before the host (3673). The two plugins PadForge has inside itself,
// Test Controller and Replay, declare their devices in the host's own
// registry (BuiltInPlugins.cs, ProgramDevices.DeclareBuiltIn), so they need
// the host and nothing it serves.
//
// Another maker's plugin is a program that PadForge starts in a Windows job
// (PluginLauncher.cs), a script's through the interpreter that Windows'
// registry names (PluginPrograms.cs). The box starts none.
namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>The plugins' part, once Initialize has made the host and
        /// before the engine starts (MainWindow.xaml.cs 2695-2702).</summary>
        internal void StartPluginsHost()
        {
            StartPlugins();
            // PluginDeviceCard.OnCultureChanged (PluginsController.cs 805-809).
            Resources.Strings.Strings.CultureChanged += RewordPluginDevices;
        }

        /// <summary>A change of language words each device's Added By line
        /// again. Strings holds the handler weakly (Strings.Designer.cs 46,
        /// 71).</summary>
        private void RewordPluginDevices()
        {
            foreach (var row in _viewModel.Devices.Devices) row.RewordPluginAddedBy();
        }

        /// <summary>The plugins' part ended, ahead of the close, which ends
        /// the host first (MainWindow.xaml.cs 3685-3687).</summary>
        internal void StopPluginsHost() => StopPlugins();
    }
}

namespace PadForge.ViewModels
{
    public partial class DeviceRowViewModel
    {
        /// <summary>The line on a device's card that names the plugin that
        /// added it (DevicesPage.xaml 1082-1087), and null for any other
        /// device. The panel makes it from the row's InstanceGuid with
        /// PluginDeviceCardConverter (PluginsController.cs 819-828), and the
        /// page reads it on the row. The panel's other part, the card with
        /// the device's own settings (DevicesPage.xaml 2830-2858), shows
        /// only settings a plugin declared for its device, and a built-in's
        /// device has none (PluginsController.cs 787-788).</summary>
        public string PluginAddedBy => Services.Plugins.PluginsController.Current?.CardFor(InstanceGuid)?.AddedBy;

        internal void RewordPluginAddedBy() => OnPropertyChanged(nameof(PluginAddedBy));
    }
}
