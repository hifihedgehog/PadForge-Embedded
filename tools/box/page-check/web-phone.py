"""A stand-in for a phone on the Web Controller. It joins as PadForge's page
does (controller_client.js 62-74), stays SECONDS from its first greeting,
then leaves. Run it on the box beside a click test that takes a phone's
device (own-confirms.js and audio-macros.js, with phone in their settings).
Usage: python3 web-phone.py PORT SECONDS [WAIT]
WAIT is how long to keep trying to join, 120 s unless given."""
import base64, json, os, socket, ssl, struct, sys, time

port, stay, wait = int(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]) if len(sys.argv) > 3 else 120.0


def join(tls):
    s = socket.create_connection(("127.0.0.1", port), timeout=5)
    if tls:
        c = ssl.create_default_context()
        c.check_hostname = False
        c.verify_mode = ssl.CERT_NONE
        s = c.wrap_socket(s, server_hostname="localhost")
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall(("GET /ws?id=clicktestphone&layout=xbox360 HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nUpgrade: websocket\r\n"
               "Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % (port, key)).encode())
    head = b""
    while b"\r\n\r\n" not in head:
        b = s.recv(1)
        if not b:
            raise OSError("closed in the handshake")
        head += b
    if b" 101 " not in head.split(b"\r\n")[0]:
        raise OSError(head.split(b"\r\n")[0].decode("ascii", "replace"))
    return s


def frame(op, data):
    m = os.urandom(4)
    n = len(data)
    head = bytes([0x80 | op]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n))
    return head + m + bytes(b ^ m[i % 4] for i, b in enumerate(data))


end = time.time() + wait
s = None
last = ""
while s is None and time.time() < end:
    for tls in (True, False):
        try:
            s = join(tls)
            break
        except (OSError, ssl.SSLError) as e:
            last = type(e).__name__ + " " + str(e)[:80]
    else:
        time.sleep(0.5)
if s is None:
    sys.exit("did not join: " + last)
print("joined over", "wss" if isinstance(s, ssl.SSLSocket) else "ws", flush=True)
s.sendall(frame(1, json.dumps({"type": "caps", "vibrate": False}).encode()))
t = time.time() + stay
s.settimeout(1.0)
while time.time() < t:
    try:
        b = s.recv(4096)
        if not b:
            sys.exit("the box closed the socket")
    except (socket.timeout, TimeoutError, ssl.SSLWantReadError):
        pass
s.sendall(frame(8, struct.pack(">H", 1000)))
s.close()
print("left after", stay, "s", flush=True)
