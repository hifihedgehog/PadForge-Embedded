"""Collects a short EventPipe trace with stack samples and rundown from a
running .NET process through its diagnostics socket.

Usage: python3 stackcollect.py SOCKET OUT SECONDS

The messages follow the runtime's diagnostics IPC (src/native/eventpipe at
dotnet/runtime 47e0d08a): a 20-byte header, "DOTNET_IPC_V1" and its NUL,
the size of the whole message, the command set and the command id
(ds-protocol.h 44-52, ds-types.h 53-77 and 121). CollectTracing2 (0x02,
0x03) carries the circular buffer in MB, the format (1, nettrace), a
one-byte rundown flag and the providers, each its keywords, its level and
two UTF-16 strings counted in characters with their NUL
(ds-eventpipe-protocol.c 500-530 and 669-690, ds-protocol.c 321-352). The
answer is OK (0xFF, 0x00) with the session's id (ds-types.h 106-108,
ds-eventpipe-protocol.c 895-905), and then the trace on the same
connection. StopTracing (0x02, 0x01) carries the id (915-925).

Run it as root or as the process's user, since the socket is the process
user's (mode 600). The nettrace file goes to stackread on the PC, which
prints each thread's stack.
"""
import socket
import struct
import sys
import threading
import time

MAGIC = b"DOTNET_IPC_V1\0"


def message(commandset, commandid, payload):
    return MAGIC + struct.pack("<HBBH", 20 + len(payload), commandset, commandid, 0) + payload


def utf16(text):
    if text is None:
        return struct.pack("<I", 0)
    b = (text + "\0").encode("utf-16-le")
    return struct.pack("<I", len(b) // 2) + b


def exactly(s, n):
    got = b""
    while len(got) < n:
        b = s.recv(n - len(got))
        if not b:
            raise SystemExit("the connection closed after %d of %d bytes" % (len(got), n))
        got += b
    return got


def answer(s):
    head = exactly(s, 20)
    if head[:14] != MAGIC:
        raise SystemExit("the answer has no IPC magic")
    size, cs, cid = struct.unpack("<HBB", head[14:18])
    body = exactly(s, size - 20)
    if cs != 0xFF or cid != 0x00:
        code = struct.unpack("<I", body[:4])[0] if len(body) >= 4 else 0
        raise SystemExit("the runtime refused the command: 0x%02x 0x%02x, code 0x%08x" % (cs, cid, code))
    return body


def main():
    path, out, seconds = sys.argv[1], sys.argv[2], float(sys.argv[3])
    providers = [("Microsoft-DotNETCore-SampleProfiler", 0, 5)]
    configs = b"".join(struct.pack("<QI", k, lv) + utf16(name) + utf16(None) for name, k, lv in providers)
    payload = struct.pack("<II", 256, 1) + b"\x01" + struct.pack("<I", len(providers)) + configs
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.connect(path)
    s.sendall(message(0x02, 0x03, payload))
    session = struct.unpack("<Q", answer(s)[:8])[0]
    total = [0]
    f = open(out, "wb")

    def pump():
        while True:
            b = s.recv(65536)
            if not b:
                break
            f.write(b)
            total[0] += len(b)

    t = threading.Thread(target=pump)
    t.start()
    time.sleep(seconds)
    stop = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    stop.connect(path)
    stop.sendall(message(0x02, 0x01, struct.pack("<Q", session)))
    answer(stop)
    stop.close()
    t.join(60)
    f.close()
    print("trace bytes", total[0], "finished", not t.is_alive())


if __name__ == "__main__":
    main()
