// The Automation host (#600) for the plugins alone (PluginsHost.cs), which the
// box makes while it runs no Automation. MainWindow makes the host once the
// settings are read (MainWindow.xaml.cs 2693, MainWindow.Automation.cs 57)
// and hands it to the engine (89). This one serves nothing: the host's pipe
// is a Windows named pipe, whose access list and callers' accounts are
// Windows' own (AutomationPipe.cs, AutomationClientIdentity.cs).
//
// A box that runs MainWindow.Automation.cs's own lines makes the host by them
// and drops this file, with the two calls PluginsHost.cs has into it.
using System;
using PadForge.Engine.Common;
using PadForge.Services.Automation;

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        private AutomationHost _automation;

        /// <summary>MainWindow.Automation.cs 57 and 86-89: the host made and
        /// handed to the engine, which polls its devices. The Plugins switch
        /// asks the host for its pipe (AutomationHost.cs 254-266), and
        /// PadForge's own OffLimitsForTest answers for it at the pipe's first
        /// line (AutomationPipe.cs 119), ahead of the one that asks Windows
        /// for this desktop's user (122). The host reads its own program's
        /// Authenticode signer as it is made (AutomationHost.cs 138-140). A
        /// program for Linux carries none, which is what the seam
        /// says.</summary>
        private void StartHostAlone()
        {
            AutomationPipe.OffLimitsForTest = true;
            AuthenticodeSigner.Seam = _ => null;
            _automation = new AutomationHost(new NoProgram(), new DispatcherAutomationUi(Dispatcher));
            _automation.ProfileName = () => _inputService?.ActiveProfileForState().Name;
            _inputService?.AttachAutomation(_automation);
        }

        /// <summary>The host ended after the plugins (MainWindow.xaml.cs
        /// 3675).</summary>
        private void StopHostAlone() => _automation?.Dispose();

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
