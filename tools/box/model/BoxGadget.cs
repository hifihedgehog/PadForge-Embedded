using System.Diagnostics;

namespace BoxModel
{
    /// <summary>The board's USB device port. The gadget bridge
    /// (tools/usb-gadget/usbip-gadget.c), run as root by gadget-run.sh,
    /// imports the device served on the port's socket and plays it on the
    /// board's USB controller to the computer the box plugs into. It takes
    /// the place of Windows' host controller, usbip-win2's vhci driver, which
    /// imports HIDMaestro's devices there. The bridge imports bus id 1-1 only
    /// (usbip-gadget.c 456-479), and gadget-run.sh drives the one controller
    /// under /sys/class/udc, so the box has one port.
    ///
    /// <para>The bridge starts as Supervisor starts it
    /// (Supervisor.cs 264-296) and stops as it stops it (321-342): SIGTERM
    /// through pkill, then SIGKILL after 5 s. SIGTERM ends the bridge's event
    /// loop and closes Raw Gadget, which takes the device off the computer
    /// (usbip-gadget.c 1247-1281). The bridge also ends on its own when its
    /// connection to the device ends (445-453).</para>
    ///
    /// <para>A bridge that ends while its port is plugged in is started
    /// again. On Windows, a connection that drops without a plug-out makes
    /// usbip-win2 plug the device out and import it again (usbip-win2 0.9.8.1,
    /// wsk_receive_events.cpp 110-121, device.cpp 795-800), and the new import
    /// claims the device afresh (UsbipEmulatedDevice.TryClaimConnection, once
    /// UsbipServer.Connection.End has let the old one go). usbip-win2 waits
    /// 30 s before its first try, a wait its source ties to Windows' device
    /// deletion (persistent.cpp 517-539), then tries again at growing
    /// intervals for about two hours (usbip2_ude.inf 78-80, vhci.cpp
    /// 264-270). The box has no such deletion, so it keeps
    /// the Supervisor's rule for its bridge: start again after 1 s, five
    /// times a minute at most (Supervisor.cs 189-226).</para></summary>
    public sealed class BoxGadget : IBoxGadget
    {
        private const string Bridge = "usbip-gadget";
        private const int RestartDelayMs = 1000, RestartLimit = 5, RestartWindowMs = 60000;
        private const int StopWaitMs = 5000, KillWaitMs = 2000;

        private readonly string _script, _trace;
        private readonly Action<string> _line;
        private readonly object _lock = new();
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private readonly Queue<long> _restarts = new();
        private Process _process;
        private Timer _restart;
        private string _socket;
        private bool _plugged;
        private int _generation;

        /// <summary><paramref name="script"/> is gadget-run.sh's path,
        /// <paramref name="trace"/> the bridge's trace file or null, and
        /// <paramref name="line"/> takes each line the bridge and the script
        /// print, and each line this port prints, which start with
        /// "box-gadget:". It is called on the threads that read the
        /// processes' output.</summary>
        public BoxGadget(string script, string trace = null, Action<string> line = null)
        {
            _script = script ?? throw new ArgumentNullException(nameof(script));
            _trace = trace;
            _line = line ?? (_ => { });
        }

        public int Ports => 1;

        /// <summary>Stops a bridge an earlier run left, as the Supervisor
        /// does at its start (Supervisor.cs 98-114). The bridge runs as root
        /// under sudo, so it can outlive the program that started it.</summary>
        public static void ClearLeftovers()
        {
            if (!Running()) return;
            Sudo("pkill", "-TERM", "-x", Bridge);
            var waited = Stopwatch.StartNew();
            while (Running() && waited.ElapsedMilliseconds < StopWaitMs) Thread.Sleep(50);
            if (Running()) Sudo("pkill", "-KILL", "-x", Bridge);
        }

        public void Plug(int port, string socketPath, BoxDeviceInfo device)
        {
            if (port != 0) throw new ArgumentOutOfRangeException(nameof(port), port, "The box has one USB device port.");
            lock (_lock)
            {
                if (_plugged) throw new InvalidOperationException("The box's USB device port is plugged in already.");
                _plugged = true;
                _socket = socketPath;
                _generation++;
                try
                {
                    StartLocked();
                }
                catch
                {
                    _plugged = false;
                    throw;
                }
            }
        }

        public void Unplug(int port)
        {
            Process p;
            lock (_lock)
            {
                _plugged = false;
                _generation++;
                _restart?.Dispose();
                _restart = null;
                p = _process;
                _process = null;
            }
            if (p == null) return;
            try
            {
                if (!p.HasExited)
                {
                    Sudo("pkill", "-TERM", "-x", Bridge);
                    if (!p.WaitForExit(StopWaitMs))
                    {
                        _line("box-gadget: the bridge did not stop in 5 s and is killed");
                        Sudo("pkill", "-KILL", "-x", Bridge);
                        p.WaitForExit(KillWaitMs);
                    }
                }
            }
            catch (InvalidOperationException) { }
            p.Dispose();
        }

        /// <summary>sudo -n sh gadget-run.sh - SOCKET, each argument its own,
        /// as the Supervisor starts it.</summary>
        private void StartLocked()
        {
            var psi = new ProcessStartInfo("sudo")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            foreach (string a in new[] { "-n", "sh", _script, "-", _socket }) psi.ArgumentList.Add(a);
            if (_trace != null)
            {
                psi.ArgumentList.Add("--trace");
                psi.ArgumentList.Add(_trace);
            }
            var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            int generation = _generation;
            p.OutputDataReceived += (_, e) => { if (e.Data != null) _line(e.Data); };
            p.ErrorDataReceived += (_, e) => { if (e.Data != null) _line(e.Data); };
            p.Exited += (_, _) => OnExited(p, generation);
            // Set first, so an exit that is reported at once finds it.
            _process = p;
            try
            {
                p.Start();
            }
            catch
            {
                _process = null;
                p.Dispose();
                throw;
            }
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }

        private void OnExited(Process p, int generation)
        {
            // The bridge's own status is on gadget-run.sh's last line. The
            // script's status here is its echo's.
            string message;
            lock (_lock)
            {
                if (!_plugged || generation != _generation || !ReferenceEquals(_process, p)) return;
                long now = _clock.ElapsedMilliseconds;
                while (_restarts.Count > 0 && now - _restarts.Peek() > RestartWindowMs) _restarts.Dequeue();
                if (_restarts.Count >= RestartLimit)
                {
                    message = "box-gadget: the bridge ended while its port was plugged in, five times in a minute. Not starting it again.";
                }
                else
                {
                    _restarts.Enqueue(now);
                    _restart?.Dispose();
                    _restart = new Timer(_ => Restart(generation), null, RestartDelayMs, Timeout.Infinite);
                    message = "box-gadget: the bridge ended while its port was plugged in. Starting it again.";
                }
            }
            _line(message);
        }

        private void Restart(int generation)
        {
            string failure = null;
            lock (_lock)
            {
                if (!_plugged || generation != _generation) return;
                _process?.Dispose();
                _process = null;
                try
                {
                    StartLocked();
                }
                catch (Exception e)
                {
                    failure = "box-gadget: the bridge could not start: " + e.Message;
                }
            }
            if (failure != null) _line(failure);
        }

        private static bool Running()
        {
            var psi = new ProcessStartInfo("pgrep") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
            psi.ArgumentList.Add("-x");
            psi.ArgumentList.Add(Bridge);
            using var p = Process.Start(psi);
            if (p == null) return false;
            p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            return p.ExitCode == 0;
        }

        private static void Sudo(params string[] args)
        {
            var psi = new ProcessStartInfo("sudo") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
            psi.ArgumentList.Add("-n");
            foreach (string a in args) psi.ArgumentList.Add(a);
            using var p = Process.Start(psi);
            if (p != null && !p.WaitForExit(StopWaitMs))
            {
                try { p.Kill(); } catch (InvalidOperationException) { }
            }
        }
    }
}
