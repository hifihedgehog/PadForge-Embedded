"""Times an HTTPS request to the Web Controller alone, with a silent TCP
connection held open to the same port for HOLD_SECONDS (8 unless given),
and after that connection closes. .NET's Linux HttpListener runs each TLS
handshake in its accept callback before it accepts the next connection
(HttpEndPointListener.cs 139-144, HttpConnection.cs 108, .NET 10), and the
box bounds each handshake read at 10 s
(httplistener/HttpListener.Certificates.cs).

Usage: python3 tls-stall.py HOST PORT [HOLD_SECONDS]

The certificate is not verified, as a phone's user takes the box's
self-signed one past the warning. The output carries the status line, the
TLS version and times, never an address.
"""
import socket
import ssl
import sys
import threading
import time

host, port = sys.argv[1], int(sys.argv[2])
hold = float(sys.argv[3]) if len(sys.argv) > 3 else 8.0
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE


def get():
    t = time.time()
    try:
        with socket.create_connection((host, port), timeout=30) as raw:
            with ctx.wrap_socket(raw, server_hostname=host) as s:
                s.sendall(b"GET /controller.html HTTP/1.1\r\nHost: %s:%d\r\nConnection: close\r\n\r\n" % (host.encode(), port))
                first = s.recv(256).split(b"\r\n")[0].decode("ascii", "replace")
                return first, s.version(), time.time() - t
    except Exception as e:
        return type(e).__name__, "no TLS", time.time() - t


print("alone: %s over %s in %.2f s" % get())
silent = socket.create_connection((host, port))
time.sleep(0.5)
threading.Timer(hold, silent.close).start()
print(("with a silent connection open for %g s: " % hold) + "%s over %s in %.2f s" % get())
print("after it closed: %s over %s in %.2f s" % get())
