"""A DSU (cemuhook) client: asks a Motion Server for its version, its four
ports and every slot's pad data, and prints what came back.

Usage: python3 dsu-client.py HOST [PORT] [SECONDS]

The requests are Dolphin's (DualShockUDPProto.h at 0d93fc0355: VersionRequest,
ListPorts and PadDataRequest, 20, 28 and 28 bytes, magic DSUC, protocol 1001,
the header's CRC-32 taken over the whole message with the CRC field zeroed).
The replies are read at PadForge's offsets (DsuMotionServer.cs, WriteHeader,
SendControllerInfo and BuildPadDataPacket). A pad data request with no flags
subscribes to every slot, and a subscription lapses after 5 s
(HandlePadDataRequest, ClientTimeoutMs), so it is sent again every second.
The socket binds an ephemeral port. The output carries counts, states and
values, never an address.
"""
import socket
import struct
import sys
import time
import zlib

host = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 26760
seconds = float(sys.argv[3]) if len(sys.argv) > 3 else 10.0
UID = 0x00C11E47
VERSION, PORTS, PAD = 0x100000, 0x100001, 0x100002


def message(kind, payload=b""):
    body = struct.pack("<I", kind) + payload
    blank = b"DSUC" + struct.pack("<HHII", 1001, len(body), 0, UID) + body
    crc = zlib.crc32(blank) & 0xFFFFFFFF
    return b"DSUC" + struct.pack("<HHII", 1001, len(body), crc, UID) + body


def read(data):
    """(kind, payload, server id) for a whole DSUS message whose CRC holds,
    ("bad", None, None) for one whose CRC does not, None for anything else."""
    if len(data) < 20 or data[:4] != b"DSUS":
        return None
    ver, length, crc, sid = struct.unpack_from("<HHII", data, 4)
    if ver > 1001 or length < 4 or 16 + length > len(data):
        return None
    if zlib.crc32(data[:8] + b"\0\0\0\0" + data[12:16 + length]) & 0xFFFFFFFF != crc:
        return ("bad", None, None)
    return (struct.unpack_from("<I", data, 16)[0], data[16:16 + length], sid)


sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind(("0.0.0.0", 0))
sock.settimeout(0.2)
target = (socket.gethostbyname(host), port)
bad = other = 0
sids = set()


def take(until):
    """Every message read before the time until."""
    global bad, other
    got = []
    while time.time() < until:
        try:
            data, _ = sock.recvfrom(2048)
        except socket.timeout:
            continue
        m = read(data)
        if m is None:
            other += 1
        elif m[0] == "bad":
            bad += 1
        else:
            sids.add(m[2])
            got.append((time.time(), m[0], m[1]))
    return got


sock.sendto(message(VERSION), target)
versions = [p for _, k, p in take(time.time() + 1.0) if k == VERSION]
print("version replies %d%s" % (len(versions), (", protocol %d" % struct.unpack_from("<H", versions[0], 4)[0]) if versions else ""))

sock.sendto(message(PORTS, struct.pack("<i", 4) + bytes([0, 1, 2, 3])), target)
ports = [p for _, k, p in take(time.time() + 1.0) if k == PORTS]
print("port replies %d: %s" % (len(ports), ", ".join(
    "slot %d state %d model %d battery %d" % (p[4], p[5], p[6], p[14]) for p in ports)))

slots = {}
start = time.time()
end = start + seconds
while time.time() < end:
    sock.sendto(message(PAD, bytes([0, 0]) + b"\0" * 6), target)
    for t, k, p in take(min(end, time.time() + 1.0)):
        if k != PAD or len(p) < 84:
            continue
        s = slots.setdefault(p[4], {"n": 0, "first": None, "last": None, "c0": None, "c1": None,
                                    "stamps": set(), "states": set(), "models": set(),
                                    "accel": [], "gyro": []})
        s["n"] += 1
        s["first"] = s["first"] or t
        s["last"] = t
        c = struct.unpack_from("<I", p, 16)[0]
        s["c0"] = c if s["c0"] is None else s["c0"]
        s["c1"] = c
        s["stamps"].add(struct.unpack_from("<Q", p, 52)[0])
        s["states"].add(p[5])
        s["models"].add(p[6])
        s["accel"].append(struct.unpack_from("<3f", p, 60))
        s["gyro"].append(struct.unpack_from("<3f", p, 72))

print("pad data over %.1f s:" % seconds)
for slot in sorted(slots):
    s = slots[slot]
    span = (s["last"] - s["first"]) or 1e-9
    ax = [round(min(v[i] for v in s["accel"]), 3) for i in range(3)], [round(max(v[i] for v in s["accel"]), 3) for i in range(3)]
    gy = [round(min(v[i] for v in s["gyro"]), 3) for i in range(3)], [round(max(v[i] for v in s["gyro"]), 3) for i in range(3)]
    print("  slot %d: %d packets, %.0f a second, counter %d to %d, %d timestamps, states %s, models %s, accel min %s max %s, gyro min %s max %s"
          % (slot, s["n"], s["n"] / span, s["c0"], s["c1"], len(s["stamps"]), sorted(s["states"]), sorted(s["models"]),
             ax[0], ax[1], gy[0], gy[1]))
if not slots:
    print("  none")
print("server ids %d, bad CRC %d, other datagrams %d" % (len(sids), bad, other))
