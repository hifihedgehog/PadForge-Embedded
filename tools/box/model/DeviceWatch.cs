// The box's device-change notice: a udev monitor whose events reach
// MainWindow's device-change hook (MainWindow.DeviceChange.cs, PadForge's
// lines from MainWindow.xaml.cs 6677-6713 at bb59658c8) as the WM_DEVICECHANGE Windows
// sends. MainWindow registers for the HID interface and COM port classes
// (MainWindow.xaml.cs 6602-6618), whose arrivals and removals come as
// DBT_DEVICEARRIVAL and DBT_DEVICEREMOVECOMPLETE, and Windows sends
// DBT_DEVNODES_CHANGED to every top-level window when any other device
// node comes or goes (6630-6633). The box's counterparts are hidraw for the
// HID interfaces, tty for the COM ports, and input devices and USB devices
// for the other nodes.
//
// The monitor is libudev's, set up and read as SDL sets it up and reads it
// (src/core/linux/SDL_udev.c 176-191 and 589-603 in SDL), on a thread of
// its own as libusb runs it (libusb/os/linux_udev.c 46-122 and 164-208):
// poll on the monitor and a control eventfd (libusb/os/events_posix.c 79
// and 155-160), retried on EINTR, ended by the control event. Its source is
// "udev", whose events go out after udev's rules ran and the device nodes
// exist (src/libudev/libudev-monitor.c 54-60 in systemd 257), so the walk
// an arrival asks for can open the node it finds. The socket does not
// block (229-232), so each wake reads events until none is left.
//
// Sound cards go to PadForge's endpoint clients and not to its window, as
// Windows' audio service reports them (EndpointNotices in
// shims/BoundaryAudioEndpoints.cs). The two events are PulseAudio's
// (src/modules/module-udev-detect.c 457-482 at 5ec2aec): a card's "change",
// which udev's rule raises once the card's nodes are made
// (rules.d/78-sound-card.rules 5-38 in systemd 257), and its "remove", which
// the kernel sends as it takes the card down, with any stream on it already
// cut off (sound/core/init.c 506-573 at raspberrypi-linux c9052a6).
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;

namespace BoxModel
{
    sealed class DeviceWatch
    {
        // Windows' notice kinds (include/dbt.h 33, 40 and 44 in Wine), the
        // wParam MainWindow's hook reads.
        internal const int NodesChanged = 0x0007;
        internal const int Arrival = 0x8000;
        internal const int Removal = 0x8004;

        // eventfd's flags are O_CLOEXEC and O_NONBLOCK
        // (include/uapi/linux/eventfd.h 8-9), 1 << 19 and 1 << 11
        // (include/uapi/asm-generic/fcntl.h 42 and 66), which arm64 keeps.
        // POLLIN is 1, POLLERR 8, POLLHUP 0x10, POLLNVAL 0x20 and EINTR 4
        // (include/uapi/asm-generic/poll.h 6 and 9-11, errno-base.h 8).
        const int EFD_CLOEXEC = 0x80000;
        const int EFD_NONBLOCK = 0x800;
        const short POLLIN = 0x0001;
        const short POLLERR = 0x0008;
        const short POLLHUP = 0x0010;
        const short POLLNVAL = 0x0020;
        const int EINTR = 4;

        [StructLayout(LayoutKind.Sequential)]
        struct PollFd
        {
            internal int Fd;
            internal short Events;
            internal short Revents;
        }

        const string Udev = "libudev.so.1";

        [DllImport(Udev)] static extern IntPtr udev_new();
        [DllImport(Udev)] static extern IntPtr udev_unref(IntPtr udev);
        [DllImport(Udev)] static extern IntPtr udev_monitor_new_from_netlink(IntPtr udev, string name);
        [DllImport(Udev)] static extern int udev_monitor_filter_add_match_subsystem_devtype(IntPtr monitor, string subsystem, string devtype);
        [DllImport(Udev)] static extern int udev_monitor_enable_receiving(IntPtr monitor);
        [DllImport(Udev)] static extern int udev_monitor_get_fd(IntPtr monitor);
        [DllImport(Udev)] static extern IntPtr udev_monitor_receive_device(IntPtr monitor);
        [DllImport(Udev)] static extern IntPtr udev_monitor_unref(IntPtr monitor);
        [DllImport(Udev)] static extern IntPtr udev_device_get_action(IntPtr device);
        [DllImport(Udev)] static extern IntPtr udev_device_get_subsystem(IntPtr device);
        [DllImport(Udev)] static extern IntPtr udev_device_get_sysname(IntPtr device);
        [DllImport(Udev)] static extern IntPtr udev_device_unref(IntPtr device);

        [DllImport("libc", SetLastError = true)] static extern int poll([In, Out] PollFd[] fds, nuint count, int timeout);
        [DllImport("libc", SetLastError = true)] static extern int eventfd(uint initial, int flags);
        [DllImport("libc", SetLastError = true)] static extern nint write(int fd, ref ulong value, nuint count);
        [DllImport("libc")] static extern int close(int fd);

        // The subsystems watched, and whether their arrivals and removals
        // are those of a class MainWindow registers for.
        static readonly (string Subsystem, string DevType, bool Registered)[] Watched =
        {
            ("hidraw", null, true),
            ("tty", null, true),
            ("input", null, false),
            ("usb", "usb_device", false),
            (Sound, null, false),
        };

        const string Sound = "sound";

        readonly Action<int> _notice;
        readonly Action<string> _line;
        IntPtr _udev, _monitor;
        int _monitorFd = -1, _control = -1;
        Thread _thread;

        DeviceWatch(Action<int> notice, Action<string> line)
        {
            _notice = notice;
            _line = line;
        }

        /// <summary>Starts watching, or returns null where the box has no
        /// udev, which it says once. <paramref name="notice"/> takes each
        /// change's kind on the watch's thread.</summary>
        internal static DeviceWatch Start(Action<int> notice, Action<string> line)
        {
            if (!OperatingSystem.IsLinux()) return null;
            var watch = new DeviceWatch(notice, line);
            string failed;
            try { failed = watch.Open(); }
            catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException) { failed = e.Message; }
            if (failed != null)
            {
                watch.Release();
                line("device watch: " + failed + ", so a device that comes or goes is found at the next walk");
                return null;
            }
            watch._thread = new Thread(watch.Run) { IsBackground = true, Name = "device watch" };
            watch._thread.Start();
            line("device watch: udev on hidraw, tty, input and USB devices and sound cards");
            return watch;
        }

        string Open()
        {
            _udev = udev_new();
            if (_udev == IntPtr.Zero) return "udev_new failed";
            _monitor = udev_monitor_new_from_netlink(_udev, "udev");
            if (_monitor == IntPtr.Zero) return "udev's monitor did not open";
            foreach (var w in Watched)
                if (udev_monitor_filter_add_match_subsystem_devtype(_monitor, w.Subsystem, w.DevType) < 0)
                    return "udev's filter for " + w.Subsystem + " failed";
            if (udev_monitor_enable_receiving(_monitor) < 0) return "udev's monitor did not start";
            _monitorFd = udev_monitor_get_fd(_monitor);
            if (_monitorFd < 0) return "udev's monitor has no socket";
            _control = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
            if (_control < 0) return "eventfd failed with " + Marshal.GetLastPInvokeError();
            return null;
        }

        void Run()
        {
            Cards(EndpointNotices.Begin);
            try { Watch(); }
            catch (Exception e) { _line("device watch: ended on " + e.GetType().Name + ": " + e.Message); }
            finally { EndpointNotices.End(); }
        }

        /// <summary>Reads the sound cards. A box with no ALSA library says so,
        /// and the watch goes on for the other devices.</summary>
        void Cards(Action read)
        {
            try { read(); }
            catch (Exception e) { _line("device watch: the sound cards did not read: " + e.GetType().Name + ": " + e.Message); }
        }

        void Watch()
        {
            var fds = new[]
            {
                new PollFd { Fd = _control, Events = POLLIN },
                new PollFd { Fd = _monitorFd, Events = POLLIN },
            };
            while (true)
            {
                fds[0].Revents = fds[1].Revents = 0;
                if (poll(fds, 2, -1) < 0)
                {
                    int error = Marshal.GetLastPInvokeError();
                    if (error == EINTR) continue;
                    _line("device watch: poll failed with " + error + ", so the watch ends");
                    return;
                }
                if (fds[0].Revents != 0) return;
                short revents = fds[1].Revents;
                if ((revents & (POLLNVAL | POLLHUP)) != 0)
                {
                    _line("device watch: udev's socket closed, so the watch ends");
                    return;
                }
                // An overrun of the socket drops events, which the error
                // reports once. A walk then looks for whatever came or went.
                if ((revents & POLLERR) != 0)
                {
                    _line("device watch: udev's events overran the socket, so the host walks again");
                    Notify(Arrival);
                    Cards(() => EndpointNotices.Look(-1));
                }
                if (revents != 0) Drain();
            }
        }

        void Notify(int kind)
        {
            try { _notice(kind); }
            catch (Exception e) { _line("device watch: a notice failed: " + e.Message); }
        }

        void Drain()
        {
            IntPtr device;
            while ((device = udev_monitor_receive_device(_monitor)) != IntPtr.Zero)
            {
                string action, subsystem, name;
                try
                {
                    action = Marshal.PtrToStringUTF8(udev_device_get_action(device));
                    subsystem = Marshal.PtrToStringUTF8(udev_device_get_subsystem(device));
                    name = Marshal.PtrToStringUTF8(udev_device_get_sysname(device));
                }
                finally { udev_device_unref(device); }
                if (subsystem == Sound)
                {
                    // The card itself, card0 and up (sound/core/init.c 358),
                    // and none of its nodes.
                    if (action is "change" or "remove" && name != null && name.StartsWith("card", StringComparison.Ordinal)
                        && int.TryParse(name.AsSpan(4), out int card))
                    {
                        _line("device watch: " + action + " " + name);
                        Cards(() => EndpointNotices.Look(action == "remove" ? card : -1));
                    }
                    continue;
                }
                bool registered = Array.Exists(Watched, w => w.Registered && w.Subsystem == subsystem);
                int kind = registered && action == "add" ? Arrival
                    : registered && action == "remove" ? Removal
                    : NodesChanged;
                if (kind != NodesChanged) _line("device watch: " + action + " " + subsystem);
                Notify(kind);
            }
        }

        /// <summary>Ends the watch's thread and releases the monitor, as
        /// libusb's stop does (linux_udev.c 128-158).</summary>
        internal void Stop()
        {
            if (_thread != null)
            {
                ulong one = 1;
                write(_control, ref one, sizeof(ulong));
                _thread.Join();
                _thread = null;
            }
            Release();
        }

        void Release()
        {
            if (_control >= 0) { close(_control); _control = -1; }
            if (_monitor != IntPtr.Zero) { udev_monitor_unref(_monitor); _monitor = IntPtr.Zero; }
            if (_udev != IntPtr.Zero) { udev_unref(_udev); _udev = IntPtr.Zero; }
            _monitorFd = -1;
        }
    }
}
