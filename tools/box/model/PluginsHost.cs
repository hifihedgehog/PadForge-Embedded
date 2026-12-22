// Plugins (#600) on the box: the part of MainWindow's Automation host that
// PadForge's plugins stand on. MainWindow makes the host once the settings
// are read (MainWindow.xaml.cs 2693, MainWindow.Automation.cs 57), hands it
// to the engine (89) and makes the plugins' part with it (2696, lines.json
// MainWindow.Plugins.cs). The two plugins PadForge has inside itself, Test
// Controller and Replay, declare their devices in the host's own registry
// (BuiltInPlugins.cs, ProgramDevices.DeclareBuiltIn), so they need the host
// and nothing it serves.
//
// The host serves nothing here. Another maker's plugin is a program that
// PadForge starts in a Windows job (PluginLauncher.cs) and that adds its
// devices over a Windows named pipe, whose access list and callers' accounts
// are Windows' own (AutomationPipe.cs, AutomationClientIdentity.cs). The box
// has neither.
using System;
using PadForge.Engine.Common;
using PadForge.Services.Automation;

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        private AutomationHost _automation;

        /// <summary>The host, then the plugins' part, with the settings read
        /// and before the engine starts (MainWindow.xaml.cs
        /// 2689-2696).</summary>
        internal void StartPluginsHost()
        {
            StartAutomationHost();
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

        /// <summary>The plugins' part, then the host, ahead of the rest of
        /// the close (MainWindow.xaml.cs 3673-3675).</summary>
        internal void StopPluginsHost()
        {
            StopPlugins();
            _automation?.Dispose();
        }

        /// <summary>MainWindow.Automation.cs 57 and 86-89: the host made and
        /// handed to the engine, which polls its devices. The Plugins switch
        /// asks the host for its pipe (AutomationHost.cs 254-266), and
        /// PadForge's own OffLimitsForTest answers for it at the pipe's first
        /// line (AutomationPipe.cs 119), ahead of the one that asks Windows
        /// for this desktop's user (122). The host reads its own program's
        /// Authenticode signer as it is made (138-140). A program for Linux
        /// carries none, which is what the seam says.</summary>
        private void StartAutomationHost()
        {
            AutomationPipe.OffLimitsForTest = true;
            AuthenticodeSigner.Seam = _ => null;
            _automation = new AutomationHost(new NoProgram(), new DispatcherAutomationUi(Dispatcher));
            _automation.ProfileName = () => _inputService?.ActiveProfileForState().Name;
            _inputService?.AttachAutomation(_automation);
        }

        /// <summary>What a program's line does to PadForge
        /// (AutomationTarget.cs 102-170). No program reaches the box's host,
        /// so none of these runs, and one that did says so in the box's
        /// log.</summary>
        private sealed class NoProgram : IAutomationTarget
        {
            static NotSupportedException Unreached => new("No program reaches the box's Automation host.");

            public string ActivateProfile(string nameOrId) => throw Unreached;
            public string DeactivateProfile() => throw Unreached;
            public ProfileStarts NetworkStarts(string nameOrId) => throw Unreached;
            public string QueryProfile() => throw Unreached;
            public void ShowWindow() => throw Unreached;
            public bool HideToTray() => throw Unreached;
            public void MinimizeWindow() => throw Unreached;
            public void MaximizeWindow() => throw Unreached;
            public void Exit() => throw Unreached;
            public EngineChange SetEngine(bool on) => throw Unreached;
            public void SetAllControllers(bool on) => throw Unreached;
            public bool SetController(int number, bool on) => throw Unreached;
            public string SaveSnapshot() => throw Unreached;
            public AutomationState ReadState() => throw Unreached;
        }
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
