using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;

namespace BoxModel
{
    /// <summary>The board's USB device port. The gadget bridge
    /// (tools/usb-gadget/usbip-gadget.c), run by gadget-run, imports the
    /// device served on the port's socket and plays it on the
    /// board's USB controller to the computer the box plugs into. It takes
    /// the place of Windows' host controller, usbip-win2's vhci driver, which
    /// imports HIDMaestro's devices there. The bridge imports bus id 1-1 unless
    /// it is given another, and gadget-run drives the one controller
    /// under /sys/class/udc, so the box has one port.
    ///
    /// <para>With asRoot the script and the bridge run as root under sudo -n,
    /// for a board that the installer has not set up. An
    /// installed box (tools/box-install) runs them as its own user instead:
    /// Raw Gadget is loaded at boot and its node is open to the box's group,
    /// and the bridge needs nothing else: raw_gadget.c makes no capability
    /// check, the bridge's one device is /dev/raw-gadget, and it reads the
    /// controller's speed from /sys, which any user may (at_high_speed in
    /// usbip-gadget.c).</para>
    ///
    /// <para>The bridge starts as a process of its own (StartLocked) and stops
    /// on a signal: SIGTERM through pkill, sent again until the bridge ends
    /// (StopBridge), then SIGKILL after 5 s. SIGTERM ends the bridge's event
    /// loop and closes Raw Gadget, which takes the device off the computer
    /// (main in usbip-gadget.c). The bridge also ends on its own when its
    /// connection to the device ends (reader).</para>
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
    /// 264-270). The box has no such deletion, so it starts the bridge again
    /// after 1 s. One that ended five times in a row, never after a minute's
    /// run, is started once a minute from then on, for as long as its port is
    /// plugged in, and what it says each time is told once (Repeats).</para>
    ///
    /// <para>The port reports the computer's link to the device going down
    /// (<see cref="LinkDown"/>), where a real pad stops its motors: on the
    /// bridge's reset, disconnect and suspend lines (LinkDownWord), when a
    /// change of the port ends the bridge to start it anew, and when the
    /// bridge ends by itself while the port is plugged in. An unplug is
    /// PadForge's own teardown, which sets the slot's motors to zero itself
    /// (InputManager.Step5.VirtualDevices.cs 1611-1612 at b09a9a31c), so the port it frees
    /// reports nothing.</para></summary>
    public sealed class BoxGadget : IBoxGadget, IBoxPortLink
    {
        private const string Bridge = "usbip-gadget";
        private const int RestartLimit = 5, SteadyMs = 60000;
        private const int StopWaitMs = 5000, StopAgainMs = 200, KillWaitMs = 2000;

        private readonly string _script, _trace;
        private readonly bool _asRoot;
        private readonly Action<string> _line;
        private readonly object _lock = new();
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        // How often the bridge ended in a row, each time before it had run for
        // SteadyMs, and when it was started last.
        private int _ended;
        private long _started;
        // What was told since it ended RestartLimit times in a row (Repeats),
        // without the times in it.
        private readonly HashSet<string> _told = new();
        private const int ToldLimit = 500;
        private static readonly Regex s_times = new(@"^\d+\.\d+ |(?<=, uptime )[\d.]+$");
        private Process _process;
        private Timer _restart;
        private int _generation;

        // The plugged ports in order, each with its socket and device. One
        // bridge serves them all, as one composite when there are several
        // (usbip-gadget.c, present_composite). Plug and Unplug hold _ops
        // across the bridge's stop and start, so they come one at a time.
        private readonly SortedDictionary<int, (string Socket, BoxDeviceInfo Device)> _plugs = new();
        private readonly object _ops = new();

        // The layout each port's next relayout gives its device, with the
        // call for a refusal, while no relayout thread has taken it. A later
        // pick takes the place of one still waiting, and an unplug drops the
        // port's (Relayout).
        private readonly Dictionary<int, (bool GamepadAlone, Action Refused)> _wanted = new();

        /// <summary>The devices one port takes, the bridge's MAX_MEMBERS,
        /// and the IN and OUT endpoints it has beside endpoint 0 on a Pi's
        /// dwc2.</summary>
        private const int MaxPorts = 7, MaxEndpoints = 7;

        /// <summary>The two ports past the controllers', for the box's own
        /// keyboard and mouse (BoxInput). They add no room: a device has one
        /// IN endpoint at least, so MaxEndpoints bounds the devices of all
        /// the ports together at the bridge's MAX_MEMBERS.</summary>
        internal const int PairPorts = 2;

        /// <summary>How long a bridge that ended by itself waits for its next
        /// start, at first and once it has ended RestartLimit times in a
        /// row.</summary>
        internal int RestartMs = 1000, RestartLateMs = 60000;

        /// <summary>Called when the box's own keyboard and mouse left the port
        /// for a controller, outside the port's locks (Plug).</summary>
        internal Action YieldedPort;

        /// <summary>Whether the devices on the port are high-speed ones. False
        /// with none on it.</summary>
        internal bool HighSpeed
        {
            get { lock (_lock) return _plugs.Count > 0 && _plugs.Values.First().Device.HighSpeed; }
        }

        /// <summary><paramref name="script"/> is gadget-run's path,
        /// <paramref name="trace"/> the bridge's trace file or null, and
        /// <paramref name="line"/> takes each line the bridge and the script
        /// print, and each line this port prints, which start with
        /// "box-gadget:". It is called on the threads that read the
        /// processes' output. <paramref name="asRoot"/> runs the script and
        /// pkill under sudo -n, false as this process's own user.</summary>
        public BoxGadget(string script, string trace = null, Action<string> line = null, bool asRoot = true)
        {
            _script = script ?? throw new ArgumentNullException(nameof(script));
            _trace = trace;
            _line = l => { if (!Repeats(l)) line?.Invoke(l); };
            _asRoot = asRoot;
        }

        /// <summary>Whether a line says once more what was told since the
        /// bridge took to its long waits. A board without the bridge's driver
        /// ends it at each start, and the same lines each minute would be as
        /// many writes to the card. A bridge that has run for SteadyMs is told
        /// in full again.</summary>
        private bool Repeats(string line)
        {
            lock (_lock)
            {
                if (_ended < RestartLimit || _clock.ElapsedMilliseconds - _started >= SteadyMs) return false;
                if (_told.Count >= ToldLimit) _told.Clear();
                return !_told.Add(s_times.Replace(line, ""));
            }
        }

        public int Ports => MaxPorts;

        public event Action<int, string> LinkDown;

        /// <summary>The bridge's word for the computer's link going down,
        /// read from the lines it prints (usbip-gadget.c): a line that starts
        /// with the time in seconds is read without it, and "reset",
        /// "disconnect" or "suspend" is the word. Null for any other
        /// line.</summary>
        public static string LinkDownWord(string line)
        {
            string text = line;
            int space = line.IndexOf(' ');
            if (space > 0 && double.TryParse(line.AsSpan(0, space), NumberStyles.Float, CultureInfo.InvariantCulture, out _))
                text = line[(space + 1)..];
            return text is "reset" or "disconnect" or "suspend" ? text : null;
        }

        /// <summary>Stops a bridge an earlier run left. The bridge is the
        /// script's child, not this process's, so it can outlive the program
        /// that started it. <paramref name="asRoot"/> is the
        /// constructor's.</summary>
        public static void ClearLeftovers(bool asRoot = true)
        {
            if (!Running()) return;
            var waited = Stopwatch.StartNew();
            do
            {
                Signal(asRoot, "-TERM");
                Thread.Sleep(50);
            }
            while (Running() && waited.ElapsedMilliseconds < StopWaitMs);
            if (Running()) Signal(asRoot, "-KILL");
        }

        /// <summary>Plugs a device into the port beside the ones it holds: the
        /// bridge starts again with every plugged socket, so the computer
        /// sees the composite plugged in again. A device that does not fit
        /// beside them fails the create as a full port does
        /// (<see cref="Refusal"/>), unless it fits without the box's own
        /// keyboard and mouse. A controller comes first: those two then leave
        /// in the same start of the bridge (<see cref="YieldedPort"/>).</summary>
        public void Plug(int port, string socketPath, BoxDeviceInfo device)
        {
            if (port < 0 || port >= MaxPorts + PairPorts)
                throw new ArgumentOutOfRangeException(nameof(port), port, $"The box has {MaxPorts} USB device ports.");
            var left = new List<KeyValuePair<int, (string Socket, BoxDeviceInfo Device)>>();
            lock (_ops)
            {
                lock (_lock)
                {
                    if (_plugs.ContainsKey(port)) throw new InvalidOperationException("The box's USB device port is plugged in already.");
                    string refusal = Refusal(device, _plugs.Values.Select(v => v.Device).ToList());
                    if (refusal != null && !device.Yields && _plugs.Values.Any(v => v.Device.Yields))
                    {
                        refusal = Refusal(device, _plugs.Values.Select(v => v.Device).Where(d => !d.Yields).ToList());
                        if (refusal == null) left.AddRange(_plugs.Where(p => p.Value.Device.Yields));
                    }
                    if (refusal != null)
                        throw new HIDMaestro.HMResourceInUseException(refusal, "the box's USB device port", null);
                }
                // The devices on the port leave the computer while the bridge
                // starts again, as an unplug: their motors stop.
                Report("disconnect");
                StopBridge();
                lock (_lock)
                {
                    foreach (var p in left) _plugs.Remove(p.Key);
                    _plugs[port] = (socketPath, device);
                    _generation++;
                    try
                    {
                        StartLocked();
                    }
                    catch
                    {
                        // The devices that were on the port come back without it.
                        _plugs.Remove(port);
                        foreach (var p in left) _plugs[p.Key] = p.Value;
                        if (_plugs.Count > 0)
                        {
                            try { StartLocked(); } catch (Exception e) { _line("box-gadget: the bridge could not start: " + e.Message); }
                        }
                        throw;
                    }
                }
            }
            if (left.Count > 0) YieldedPort?.Invoke();
        }

        /// <summary>Unplugs a device: the bridge stops, and starts again with
        /// the devices left.</summary>
        public void Unplug(int port)
        {
            lock (_ops)
            {
                // A create whose plug was refused ends its import with an
                // unplug (PortDevice.EndImport). That port holds nothing, and
                // the devices on the port stay as they are.
                lock (_lock)
                {
                    if (!_plugs.Remove(port)) return;
                    // A relayout still waiting was asked for this device.
                    _wanted.Remove(port);
                }
                StartLeft();
            }
        }

        /// <summary>Unplugs the box's own keyboard and mouse together (BoxInput),
        /// so the devices left start again once.</summary>
        internal void UnplugPair()
        {
            lock (_ops)
            {
                lock (_lock)
                {
                    var pair = _plugs.Where(p => p.Value.Device.Yields).Select(p => p.Key).ToList();
                    if (pair.Count == 0) return;
                    foreach (int port in pair) _plugs.Remove(port);
                }
                StartLeft();
            }
        }

        /// <summary>The bridge stopped, and started again with the devices
        /// left. Under _ops.</summary>
        private void StartLeft()
        {
            Report("disconnect");
            StopBridge();
            string failure = null;
            lock (_lock)
            {
                if (_plugs.Count == 0) return;
                _generation++;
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

        /// <summary>Why <paramref name="device"/> cannot share the port with
        /// <paramref name="plugged"/>, or null when it can. A port of one
        /// device takes any device it has the endpoints for
        /// (<see cref="TooLarge"/>). Several make the bridge's composite, which
        /// takes devices of one speed whose interfaces are HID or Audio 1.0,
        /// with interface, endpoint, HID class and audio class descriptors
        /// and no audio endpoint that names a sync endpoint, within the port's
        /// endpoints (usbip-gadget.c, composite_refusal). A DualSense with its
        /// audio and the box's MIDI function are such devices. Each device's
        /// endpoints are counted in the layout it presents: an Xbox 360 pad
        /// with its game controller interface alone takes 1 IN and 1 OUT
        /// (GamepadInterfaceAlone). A device with a vendor interface shares
        /// the port only while the port is the board's loopback host and the
        /// interface is one of a retail Xbox 360 pad's four
        /// (usbip-gadget.c, xusb_interfaces and on_loopback). A GIP gamepad
        /// shares it with no other device: a composite of two GIP gamepads
        /// stops Windows 11 with bugcheck 7E (usbip-gadget.c, the comment
        /// above composite_refusal).</summary>
        internal static string Refusal(BoxDeviceInfo device, IReadOnlyList<BoxDeviceInfo> plugged)
        {
            if (plugged.Count == 0) return TooLarge(device);
            string name = device.ProfileId;
            if (plugged.Any(d => d.HighSpeed != device.HighSpeed))
                return $"The box's USB device port holds devices of one speed together, so {name} cannot join the devices on it.";
            string mixed = $"The box's USB device port holds HID and audio devices together only, so {name} cannot join the devices on it.";
            bool loopback = OnLoopback();
            int ins = 0, outs = 0;
            // The first of the box's own two devices joins only where the
            // second, with its one IN endpoint, fits too.
            if (device.Yields && !plugged.Any(d => d.Yields)) ins++;
            foreach (var d in plugged.Append(device))
            {
                byte[] c = d.GamepadAlone ? GamepadInterfaceAlone(d.Configuration) : d.Configuration;
                if (c == null || c.Length < 9)
                    return $"The box's USB device port cannot read the descriptors of {d.ProfileId}.";
                var seen = new HashSet<int>();
                var named = new HashSet<int>();
                // Audio interfaces carry class descriptors, and the bridge
                // renumbers the streaming interfaces an Audio 1.0 header names
                // (usbip-gadget.c, present_composite). An Xbox 360
                // interface's class descriptor names its own endpoints, which
                // the bridge renumbers.
                int cls = -1, subclass = -1, row = -1;
                for (int i = c[0]; i + 2 <= c.Length && c[i] >= 2 && i + c[i] <= c.Length; i += c[i])
                {
                    byte type = c[i + 1];
                    if (type == 4 && c[i] >= 9)
                    {
                        cls = c[i + 5];
                        subclass = c[i + 6];
                        row = cls == 0xFF && loopback ? XusbRow(c[i + 6], c[i + 7]) : -1;
                        if (cls != 3 && cls != 1 && row < 0)
                            return mixed;
                    }
                    if (row >= 0 && type != 4 && type != 5)
                    {
                        var x = XusbInterfaces[row];
                        if (type != x.Type || c[i] != x.Length)
                            return mixed;
                        foreach (int at in x.At) named.Add(c[i + at]);
                    }
                    if (row < 0 && type != 4 && type != 5 && type != 0x21 && !(cls == 1 && (type == 0x24 || type == 0x25)))
                        return mixed;
                    if (cls == 1 && subclass == 1 && type == 0x24 && c[i] >= 3 && c[i + 2] == 1
                        && (c[i] < 8 || c[i + 3] != 0x00 || c[i + 4] != 0x01 || c[i] < 8 + c[i + 7]))
                        return mixed;
                    if (type == 5 && c[i] >= 9 && c[i + 8] != 0)
                        return mixed;
                    if (type == 5 && c[i] >= 7 && seen.Add(c[i + 2]))
                    {
                        if ((c[i + 2] & 0x80) != 0) ins++;
                        else outs++;
                    }
                }
                if (named.Any(a => !seen.Contains(a)))
                    return mixed;
            }
            return ins > MaxEndpoints || outs > MaxEndpoints ? Full(name) : null;
        }

        private static string Full(string name) =>
            $"The box's USB device port has {MaxEndpoints} IN and {MaxEndpoints} OUT endpoints, and {name} needs more than are free.";

        /// <summary>Why the port cannot hold <paramref name="device"/> even
        /// alone, or null when it can: the device has more endpoints than the
        /// port. The receiver for wireless Xbox 360 pads has 8 each
        /// way.</summary>
        private static string TooLarge(BoxDeviceInfo device)
        {
            byte[] c = device.GamepadAlone ? GamepadInterfaceAlone(device.Configuration) : device.Configuration;
            if (c == null || c.Length < 9) return null;
            var seen = new HashSet<int>();
            for (int i = c[0]; i + 2 <= c.Length && c[i] >= 2 && i + c[i] <= c.Length; i += c[i])
                if (c[i + 1] == 5 && c[i] >= 7) seen.Add(c[i + 2]);
            int ins = seen.Count(a => (a & 0x80) != 0);
            return Math.Max(ins, seen.Count - ins) > MaxEndpoints ? Full(device.ProfileId) : null;
        }

        /// <summary>The profile of a device on the port that shares it with
        /// no other, one with an interface that is neither HID nor audio
        /// (<see cref="Refusal"/>), or null when none on it is such a
        /// device.</summary>
        internal string HeldAloneBy
        {
            get
            {
                BoxDeviceInfo[] on;
                lock (_lock) on = _plugs.Values.Select(p => p.Device).ToArray();
                bool loopback = OnLoopback();
                foreach (var d in on)
                {
                    byte[] c = d.Configuration;
                    for (int i = c is { Length: > 0 } ? c[0] : 0; c != null && i + 9 <= c.Length && c[i] >= 2; i += c[i])
                        if (c[i + 1] == 4 && c[i] >= 9 && c[i + 5] != 3 && c[i + 5] != 1
                            && !(c[i + 5] == 0xFF && loopback && XusbRow(c[i + 6], c[i + 7]) >= 0))
                            return d.ProfileId;
                }
                return null;
            }
        }

        /// <summary>A retail wired Xbox 360 pad's four interfaces under class
        /// FF, by subclass and protocol, each with its class descriptor's
        /// type and length and the bytes where it names the interface's
        /// endpoints: the bridge's xusb_interfaces (usbip-gadget.c), from
        /// HIDMaestro's wired XUSB function, GP2040-CE's XInput
        /// descriptors and Santroller's.</summary>
        static readonly (byte Subclass, byte Protocol, byte Type, byte Length, int[] At)[] XusbInterfaces =
        {
            (0x5D, 0x01, 0x21, 17, new[] { 6, 13 }),
            (0x5D, 0x03, 0x21, 27, new[] { 6, 9, 12, 20 }),
            (0x5D, 0x02, 0x21, 9, new[] { 6 }),
            (0xFD, 0x13, 0x41, 6, Array.Empty<int>()),
        };

        static int XusbRow(byte subclass, byte protocol)
        {
            for (int r = 0; r < XusbInterfaces.Length; r++)
                if (XusbInterfaces[r].Subclass == subclass && XusbInterfaces[r].Protocol == protocol) return r;
            return -1;
        }

        /// <summary>The configuration an Xbox 360 pad presents with its game
        /// controller interface alone: the configuration descriptor, then
        /// interface 0 with the descriptors after it, one interface counted
        /// (usbip-gadget.c, strip_to_gamepad).</summary>
        internal static byte[] GamepadInterfaceAlone(byte[] c)
        {
            if (c == null || c.Length < 9) return c;
            var o = new List<byte>(c.Take(9));
            bool keep = false;
            for (int i = c[0]; i + 2 <= c.Length && c[i] >= 2 && i + c[i] <= c.Length; i += c[i])
            {
                if (c[i + 1] == 4 && c[i] >= 9) keep = c[i + 2] == 0;
                if (keep) o.AddRange(c.Skip(i).Take(c[i]));
            }
            var b = o.ToArray();
            b[2] = (byte)b.Length;
            b[3] = (byte)(b.Length >> 8);
            b[4] = 1;
            return b;
        }

        /// <summary>Whether the port's controller is the board's loopback
        /// host: the first controller under /sys/class/udc, which
        /// box-install's gadget-run hands the bridge, named dummy_udc in its
        /// uevent as dummy_hcd names its gadget (usbip-gadget.c,
        /// read_udc_driver and on_loopback).</summary>
        internal static bool OnLoopback()
        {
            try
            {
                string first = Directory.GetFileSystemEntries("/sys/class/udc").Select(Path.GetFileName)
                    .OrderBy(n => n, StringComparer.Ordinal).FirstOrDefault();
                if (first == null) return false;
                foreach (string line in File.ReadLines(Path.Combine("/sys/class/udc", first, "uevent")))
                    if (line.StartsWith("USB_UDC_NAME=", StringComparison.Ordinal))
                        return line["USB_UDC_NAME=".Length..] == "dummy_udc";
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            return false;
        }

        /// <summary>The controller the script runs the bridge on, from its
        /// own line, "gadget-run: controller" and the name
        /// (box-install/gadget-run).</summary>
        private const string ControllerLine = "gadget-run: controller ";
        private static volatile string s_controller;

        /// <summary>The sysfs folder of the board's own USB host that the
        /// port is wired to, or null for a port that leaves the board.
        /// dummy_hcd makes each controller, dummy_udc and a number, with a
        /// host of the same number, dummy_hcd (dummy_hcd.c 56-59 and
        /// 2838-2847), both platform devices. Whatever this program presents
        /// there comes back to the board as a USB device below that
        /// folder.</summary>
        internal static string OwnHost
        {
            get
            {
                string name = s_controller;
                int at = name == null ? -1 : name.IndexOf("udc.", StringComparison.Ordinal);
                return at < 0 ? null : "/sys/devices/platform/" + name[..at] + "hcd." + name[(at + 4)..];
            }
        }

        /// <summary>Presents the device on <paramref name="port"/> again, with
        /// its game controller interface alone or with all its interfaces.
        /// Returns at once why the new layout does not fit beside the other
        /// devices (<see cref="Refusal"/>), and then changes nothing.
        /// Otherwise the bridge starts again with every plugged socket on a
        /// thread of its own, as for a plug, since the page's write that
        /// asks for it runs on the box's UI thread. That thread gives the
        /// device the last layout asked for while it waited, so two picks a
        /// moment apart end in the later one, and a pick that matches the
        /// device's layout leaves it as it is. An unplug drops the layout, so
        /// a device plugged into the port after it takes none. A plug that
        /// reaches the port before that thread does can leave no room for
        /// the layout, which that thread then refuses, and it calls the last
        /// pick's <paramref name="refused"/> outside the port's locks.</summary>
        internal string Relayout(int port, bool gamepadAlone, Action refused = null)
        {
            lock (_lock)
            {
                string refusal = RelayoutRefusal(port, gamepadAlone, out bool change);
                if (refusal != null) return refusal;
                bool waiting = _wanted.ContainsKey(port);
                if (!change && !waiting) return null;
                _wanted[port] = (gamepadAlone, refused);
                if (waiting) return null;
            }
            Task.Run(() =>
            {
                var (late, refusedNow) = RelayoutNow(port);
                if (late == null) return;
                _line("box-gadget: " + late);
                refusedNow?.Invoke();
            });
            return null;
        }

        /// <summary>Prints a line of this port's own.</summary>
        internal void Note(string line) => _line("box-gadget: " + line);

        /// <summary>The relayout on its own thread: why the device on
        /// <paramref name="port"/> cannot take the last layout asked for,
        /// with that pick's call for a refusal, or nulls once the bridge
        /// starts again with it, or when there is nothing to change.</summary>
        (string Late, Action Refused) RelayoutNow(int port)
        {
            lock (_ops)
            {
                lock (_lock)
                {
                    // A thread started for an earlier pick took this one, or
                    // an unplug dropped it.
                    if (!_wanted.Remove(port, out var want)) return (null, null);
                    // A plug or an unplug of another port may have come first.
                    string late = RelayoutRefusal(port, want.GamepadAlone, out bool change);
                    if (late != null) return (late, want.Refused);
                    if (!change) return (null, null);
                    // The device takes the layout now, so a pick made while
                    // the bridge starts again is weighed against it.
                    var plug = _plugs[port];
                    _plugs[port] = (plug.Socket, plug.Device with { GamepadAlone = want.GamepadAlone });
                }
                // The devices on the port leave the computer while the
                // bridge starts again, as for a plug: their motors stop.
                Report("disconnect");
                StopBridge();
                lock (_lock)
                {
                    _generation++;
                    try
                    {
                        StartLocked();
                    }
                    catch (Exception e)
                    {
                        _line("box-gadget: the bridge could not start: " + e.Message);
                    }
                }
                return (null, null);
            }
        }

        /// <summary>Why the device on <paramref name="port"/> cannot take the
        /// layout beside the other devices, or null, with whether the layout
        /// is a change for a plugged port.</summary>
        string RelayoutRefusal(int port, bool gamepadAlone, out bool change)
        {
            lock (_lock)
            {
                change = _plugs.TryGetValue(port, out var plug) && plug.Device.GamepadAlone != gamepadAlone;
                if (!change) return null;
                return Refusal(plug.Device with { GamepadAlone = gamepadAlone },
                    _plugs.Where(p => p.Key != port).Select(p => p.Value.Device).ToList());
            }
        }

        /// <summary>Stops the bridge, waiting up to 5 s before it kills it.
        /// pkill finds the bridge by its name, so a stop sent before the
        /// script has started the bridge reaches nothing. One that lands
        /// between the bridge's look at its stop flag and its wait for the
        /// next event does not end that wait (usbip-gadget.c, main). So the
        /// stop is sent again every 200 ms until the script has ended, as the
        /// bridge signals its own threads until they end (usbip-gadget.c,
        /// join).</summary>
        private void StopBridge()
        {
            Process p;
            lock (_lock)
            {
                _generation++;
                _restart?.Dispose();
                _restart = null;
                // The devices on the port change, so the bridge has its five
                // starts anew. A device that goes while the computer sends to
                // it ends the bridge before its port is unplugged, and that
                // was counted as well.
                _ended = 0;
                _told.Clear();
                p = _process;
                _process = null;
            }
            if (p == null) return;
            try
            {
                if (!p.HasExited)
                {
                    long asked = _clock.ElapsedMilliseconds;
                    do Signal(_asRoot, "-TERM");
                    while (!p.WaitForExit(StopAgainMs) && _clock.ElapsedMilliseconds - asked < StopWaitMs);
                    if (!p.HasExited)
                    {
                        _line("box-gadget: the bridge did not stop in 5 s and is killed");
                        Signal(_asRoot, "-KILL");
                        p.WaitForExit(KillWaitMs);
                    }
                }
            }
            catch (InvalidOperationException) { }
            p.Dispose();
        }

        /// <summary>The bridge's argument for each device, in the order it
        /// takes them: SOCKET,BUSID with the bus ID HIDMaestro gave the device
        /// on its socket (usbip-gadget.c, main), and gamepad: before it for an
        /// Xbox 360 pad with its game controller interface alone
        /// (strip_to_gamepad). The composite has the IDs and names of its
        /// first device (present_composite), and Steam does not know a
        /// gamepad that stands behind a keyboard's. So the controllers come
        /// first, and keyboards, mice and MIDI after them, each by
        /// port.</summary>
        internal static string[] Members(IEnumerable<(string Socket, BoxDeviceInfo Device)> plugs) =>
            plugs.OrderBy(p => Follows(p.Device) ? 1 : 0)
                .Select(p => (p.Device.GamepadAlone ? "gamepad:" : "")
                    + (string.IsNullOrEmpty(p.Device.BusId) ? p.Socket : p.Socket + "," + p.Device.BusId)).ToArray();

        private static bool Follows(BoxDeviceInfo device) =>
            device.Kind == "Midi" || PadForge.Common.Input.HMaestroProfileCatalog.GetProfileById(device.ProfileId)?.Type?.ToLowerInvariant() is "keyboard" or "mouse";

        /// <summary>sudo -n sh gadget-run - SOCKET, each argument its own, or
        /// sh gadget-run - SOCKET as this process's user.</summary>
        private void StartLocked()
        {
            var psi = new ProcessStartInfo(_asRoot ? "sudo" : "sh")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            if (_asRoot)
            {
                psi.ArgumentList.Add("-n");
                psi.ArgumentList.Add("sh");
            }
            psi.ArgumentList.Add(_script);
            psi.ArgumentList.Add("-");
            foreach (string member in Members(_plugs.Values)) psi.ArgumentList.Add(member);
            if (_trace != null)
            {
                psi.ArgumentList.Add("--trace");
                psi.ArgumentList.Add(_trace);
            }
            var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            int generation = _generation;
            p.OutputDataReceived += (_, e) => { if (e.Data != null) OnLine(e.Data, generation); };
            p.ErrorDataReceived += (_, e) => { if (e.Data != null) OnLine(e.Data, generation); };
            p.Exited += (_, _) => OnExited(p, generation);
            // Set first, so an exit that is reported at once finds it.
            _process = p;
            _started = _clock.ElapsedMilliseconds;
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

        /// <summary>Each line of the bridge and its script. A line that says
        /// the computer's link went down is reported when it comes from the
        /// bridge of the plug the port still has.</summary>
        private void OnLine(string line, int generation)
        {
            _line(line);
            if (line.StartsWith(ControllerLine, StringComparison.Ordinal)) s_controller = line[ControllerLine.Length..].Trim();
            string word = LinkDownWord(line);
            if (word == null) return;
            lock (_lock)
                if (_plugs.Count == 0 || generation != _generation) return;
            Report(word);
        }

        /// <summary>Tells every plugged port its link went down: the bridge's
        /// one link carries them all.</summary>
        private void Report(string word)
        {
            int[] ports;
            lock (_lock) ports = _plugs.Keys.ToArray();
            try
            {
                foreach (int port in ports) LinkDown?.Invoke(port, word);
            }
            catch (Exception e)
            {
                _line("box-gadget: the link-down report threw " + e.GetType().Name + ": " + e.Message);
            }
        }

        private void OnExited(Process p, int generation)
        {
            // The bridge's own status is on gadget-run's last line. The
            // script's status here is its echo's.
            string message;
            lock (_lock)
            {
                if (_plugs.Count == 0 || generation != _generation || !ReferenceEquals(_process, p)) return;
                if (_clock.ElapsedMilliseconds - _started >= SteadyMs)
                {
                    _ended = 0;
                    _told.Clear();
                }
                message = RestartLocked(generation)
                    ? "box-gadget: the bridge ended while its port was plugged in, five times in a row. Starting it again in a minute."
                    : "box-gadget: the bridge ended while its port was plugged in. Starting it again.";
            }
            _line(message);
            Report("exit");
        }

        /// <summary>Starts the bridge again in a while. True when it has ended
        /// so often that the wait is the long one.</summary>
        private bool RestartLocked(int generation)
        {
            bool often = _ended >= RestartLimit;
            if (!often) _ended++;
            _restart?.Dispose();
            _restart = new Timer(_ => Restart(generation), null, often ? RestartLateMs : RestartMs, Timeout.Infinite);
            return often;
        }

        private void Restart(int generation)
        {
            string failure = null;
            lock (_lock)
            {
                if (_plugs.Count == 0 || generation != _generation) return;
                _process?.Dispose();
                _process = null;
                try
                {
                    StartLocked();
                }
                catch (Exception e)
                {
                    failure = "box-gadget: the bridge could not start: " + e.Message;
                    RestartLocked(generation);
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

        /// <summary>pkill SIGNAL -x usbip-gadget, under sudo -n when
        /// <paramref name="asRoot"/>.</summary>
        private static void Signal(bool asRoot, string signal)
        {
            var psi = new ProcessStartInfo(asRoot ? "sudo" : "pkill") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
            if (asRoot)
            {
                psi.ArgumentList.Add("-n");
                psi.ArgumentList.Add("pkill");
            }
            foreach (string a in new[] { signal, "-x", Bridge }) psi.ArgumentList.Add(a);
            using var p = Process.Start(psi);
            if (p != null && !p.WaitForExit(StopWaitMs))
            {
                try { p.Kill(); } catch (InvalidOperationException) { }
            }
        }
    }

    /// <summary>A port that reports the computer's link to its device going
    /// down.</summary>
    public interface IBoxPortLink
    {
        /// <summary>The port and the bridge's word: "reset", "disconnect" or
        /// "suspend" for the computer's own, "exit" for the bridge's end while
        /// the port is plugged in. Raised on the thread that reads the
        /// bridge's output, on the one that hears of the bridge's end, or on
        /// the one that changes the port, which holds the port's lock then.
        /// A handler must not wait.</summary>
        event Action<int, string> LinkDown;
    }
}
