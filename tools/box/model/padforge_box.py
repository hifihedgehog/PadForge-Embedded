# -- The pipe on Linux --
# On the device PadForge runs on, the pipe is a Unix socket: CoreFxPipe_ and the
# pipe's name in the temp folder, where .NET puts it (PipeStream.Unix.cs 185-227
# and NamedPipeClientStream.Unix.cs 30-60, .NET 10.0.16). Only root and
# PadForge's own user may connect, so a script there runs with sudo.

if _winapi is None:
    import socket
    import struct

    # PadForge's program and its user on the device.
    _PROGRAM = "CoreCheck"
    _USER = "_padforge"

    def _padforge_runs():
        """Whether PadForge runs on this device: a process of its program's
        name, which root or PadForge's own user started."""
        for pid in os.listdir("/proc"):
            if not pid.isdigit():
                continue
            try:
                with open("/proc/%s/comm" % pid) as name:
                    if name.read().strip() == _PROGRAM and os.stat("/proc/" + pid).st_uid in _padforge_users():
                        return True
            except OSError:
                pass
        return False

    def _padforge_users():
        """The users whose pipe is PadForge's: root, and PadForge's own."""
        import pwd
        try:
            return (0, pwd.getpwnam(_USER).pw_uid)
        except KeyError:
            return (0,)

    class _Pipe:
        """The socket, a stream both ways. Nothing is sent until the kernel
        says that root or PadForge's own user serves it, since any program may
        make a file of that name in the temp folder while PadForge is closed. A
        pipe of another name, which a test serves, is taken from this script's
        own user too."""

        def __init__(self, name, timeout):
            path = name if name.startswith("/") else os.path.join(os.environ.get("TMPDIR") or "/tmp", "CoreFxPipe_" + name)
            self._socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self._socket.settimeout(timeout)
            try:
                self._socket.connect(path)
                pid, uid, gid = struct.unpack("3i", self._socket.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            except (FileNotFoundError, ConnectionRefusedError):
                self._socket.close()
                if name != PIPE:
                    raise PadForgeError("closed", "Nothing serves the pipe %s." % name) from None
                if _padforge_runs():
                    raise PadForgeError(
                        "off", "PadForge is running, but Automation is off. Turn it on in Extras, Automation.") from None
                raise PadForgeError("closed", "PadForge is not running.") from None
            except PermissionError:
                self._socket.close()
                raise PadForgeError(
                    "refused", "This user may not connect to the pipe %s. Run the script with sudo." % name) from None
            except OSError as e:
                self._socket.close()
                raise PadForgeError("closed", "The pipe %s did not open: %s." % (name, e.strerror or e)) from None
            if uid not in _padforge_users() and (name.lower() in _OWN_NAMES or uid != os.getuid()):
                self._socket.close()
                raise PadForgeError(
                    "not-padforge",
                    "Another program holds the pipe %s. It is not PadForge, so nothing was sent to it." % name)
            self._socket.settimeout(None)
            self._write_lock = threading.Lock()
            self._closed = False

        def write(self, data):
            with self._write_lock:
                if self._closed:
                    raise PadForgeError("closed", "The connection to PadForge is closed.")
                try:
                    self._socket.sendall(data)
                except OSError:
                    raise PadForgeError("closed", "The connection to PadForge is closed.") from None

        def read(self):
            """Bytes, or b"" once the pipe is closed."""
            if self._closed:
                return b""
            try:
                return self._socket.recv(65536)
            except OSError:
                return b""

        def close(self):
            if self._closed:
                return
            self._closed = True
            # A shutdown ends a read that waits on another thread.
            try:
                self._socket.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            self._socket.close()
