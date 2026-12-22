// The parts of PadForge's network door that are Windows' own, on the box: the
// start of the web helper (Services/Plugins/PluginLauncher.cs, for
// Services/Automation/Web/WebDoor.cs 270-276) and the firewall rule that lets
// the door's port in on a private network alone (NetworkDoor.cs, Apply).
//
// Windows' HTTP server gives a port only to a user it is reserved for, so
// PadForge makes a reservation and a rule with netsh. .NET's own listener
// serves the page's door on Linux and needs neither: netsh is not run.
#nullable disable
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using PadForge.Services.Plugins;

namespace BoxModel;

/// <summary>What stands in for the network door's Windows calls.</summary>
internal static class BoxDoor
{
    /// <summary>netsh's answer to each command the door runs: nothing is
    /// excluded, and nothing is set up.</summary>
    internal static string Netsh(string command) => string.Empty;

    /// <summary>Whether a caller is on a private network, as PadForge's
    /// firewall rule asks of Windows' Private profile and as the words of the
    /// door's question promise: a private IPv4 address (NetworkDoor.IsPrivate),
    /// one of a link with no address server, or this board.</summary>
    internal static bool FromHere(IPAddress caller)
    {
        if (caller == null) return false;
        if (caller.IsIPv4MappedToIPv6) caller = caller.MapToIPv4();
        if (IPAddress.IsLoopback(caller)) return true;
        if (caller.AddressFamily != AddressFamily.InterNetwork) return false;
        if (PadForge.Services.Automation.Web.NetworkDoor.IsPrivate(caller)) return true;
        byte[] b = caller.GetAddressBytes();
        return b[0] == 169 && b[1] == 254;
    }
}

/// <summary>Starts the web helper: the box's own program with --web, which runs
/// PadForge's WebHelper and nothing else (corecheck/Program.cs). It ends when
/// PadForge's end of its pipe closes (WebHelper.RunAsync), and systemd ends it
/// with the service. PadForge's launcher starts a plugin's program from its
/// plugins folder the same way, which the box does not have.</summary>
internal sealed class BoxHelperLauncher : IPluginLauncher
{
    public PluginLaunch Start(PluginCommand command, IReadOnlyDictionary<string, string> variables)
    {
        var start = new ProcessStartInfo(command.Program) { UseShellExecute = false, WorkingDirectory = command.Folder };
        // A box run through dotnet is dotnet and the program's file.
        if (Path.GetFileNameWithoutExtension(command.Program) == "dotnet")
            start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "CoreCheck.dll"));
        start.ArgumentList.Add("--web");
        foreach (var (name, value) in variables) start.Environment[name] = value;
        try { return new PluginLaunch { Process = new Child(System.Diagnostics.Process.Start(start)) }; }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or IOException)
        {
            return PluginLaunch.Refused(PluginRefusal.Failed);
        }
    }

    private sealed class Child : IPluginProcess
    {
        private readonly Process _process;
        private readonly object _sync = new();
        private Action<int> _exited;
        private bool _ended;
        private int _code;

        internal Child(Process process)
        {
            _process = process;
            Id = process.Id;
            process.EnableRaisingEvents = true;
            process.Exited += (_, _) => End();
            if (process.HasExited) End();
        }

        public int Id { get; }

        public bool Owns(int processId) => processId == Id;

        /// <summary>A listener added after the end is told at once, so a
        /// helper that ended between its start and the door's own line is not
        /// taken for one that runs.</summary>
        public event Action<int> Exited
        {
            add
            {
                lock (_sync)
                {
                    _exited += value;
                    if (!_ended) return;
                }
                int code = _code;
                ThreadPool.QueueUserWorkItem(_ => value(code));
            }
            remove { lock (_sync) _exited -= value; }
        }

        private void End()
        {
            Action<int> told;
            lock (_sync)
            {
                if (_ended) return;
                try { _code = _process.ExitCode; }
                catch (InvalidOperationException) { _code = -1; }
                _ended = true;
                told = _exited;
            }
            told?.Invoke(_code);
        }

        public void Stop()
        {
            try { _process.Kill(entireProcessTree: true); }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or AggregateException) { }
        }

        public void Dispose() => _process.Dispose();
    }
}
