"""Reads what apex4-pad.c took in Xbox mode and compares it with the pictures
page-check/clicks/devices-apex4.js sends, worked out here from Space Station
for Mac (649b9f3): the frame from FlydigiKit's Screen.swift 15-43, the packets
from 97-138 and docs/protocol.md section 6.

usage: apex4-picture.py FILE [png|gif|part]...

One word for each send in FILE, in their order: the PNG, the GIF of two
frames, or a PNG that was cut off partway. A send runs from its A5 10 to its
A5 17. Prints a line for each and ends with 1 when one differs."""
import sys

W, H, CHUNK = 160, 80, 26


def many(x, y):
    return (x * 13 + y * 5) & 255, (x * 3 + y * 29) & 255, ((x * 7) ^ (y * 11)) & 255


COLORS = [(0, 0, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (200, 100, 50)]
PICTURES = {
    "png": [many],
    "gif": [lambda x, y: COLORS[1 + ((x >> 4) + (y >> 4)) % 5],
            lambda x, y: COLORS[1 + ((x >> 3) + (y >> 2) + 2) % 5]],
}


def frame(at):
    out = bytearray((4 | W << 10 | H << 21).to_bytes(4, "little"))
    for y in range(H):
        for x in range(W):
            r, g, b = at(x, y)
            pixel = min(31, (r + 4) // 8) << 11 | min(63, (g + 2) // 4) << 5 | min(31, (b + 4) // 8)
            out += pixel.to_bytes(2, "big")
    return bytes(out)


def packet(head, first, last, length=15):
    p = bytearray(head) + bytes(length - len(head))
    p[last + 1] = sum(p[first:last + 1]) & 255
    return bytes(p)


def upload(frames, period):
    for n, f in enumerate(frames, 1):
        size = len(f).to_bytes(2, "big")
        yield packet(b"\xa5\xd0\x09\x01\x01" + bytes((len(frames), n, period)) + size, 1, 9)
        for at in range(0, len(f), CHUNK):
            yield packet(b"\xa5\xd1" + at.to_bytes(2, "big") + f[at:at + CHUNK].ljust(CHUNK, b"\xff"), 1, 29, 31)
        yield packet(b"\xa5\xd2\x07\x01" + bytes((n,)) + size + b"\0", 1, 7)
    yield packet(b"\xa5\xd3\x07\x01" + bytes((len(frames), 0, 0, 0)), 1, 7)


INFO, BACK = packet(b"\xa5\x10", 0, 13), packet(b"\xa5\x17", 0, 13)


def main():
    lines = [bytes.fromhex(line) for line in open(sys.argv[1]).read().split()]
    taken = [p for p in lines if p[:1] == b"\xa5"]
    sends = []
    for p in taken:
        if p == INFO:
            sends.append([])
        if not sends:
            sys.exit("a packet came before the device info: " + p.hex())
        sends[-1].append(p)
    print(len(lines), "packets,", len(lines) - len(taken), "of them the kernel driver's,", len(sends), "sends")
    kinds, good = sys.argv[2:], True
    for n, kind in enumerate(kinds):
        got = sends[n] if n < len(sends) else []
        frames = [frame(at) for at in PICTURES["png" if kind == "part" else kind]]
        start = next((p for p in got if p[1:2] == b"\xd0"), bytes(15))
        want = [INFO, *upload(frames, start[7]), BACK]
        if kind == "part":
            # What came before the pad was sent back is the picture's own
            # start, and nothing ends it.
            body = got[:-1] if got[-1:] == [BACK] else got
            same = len(body) > 2 and body == want[:len(body)] and not any(p[1] in (0xD2, 0xD3) for p in body)
        else:
            same = got == want
        good &= same
        print("send", n + 1, kind + ":", len(got), "packets for", len(want), "worked out,", "the same" if same else "NOT the same",
              "| each frame", start[7] * 100, "ms | sent back to DInput mode:", got[-1:] == [BACK])
        if not same:
            at = next((i for i, (a, b) in enumerate(zip(got, want)) if a != b), min(len(got), len(want)))
            print("  first apart at", at, got[at].hex() if at < len(got) else "-", want[at].hex() if at < len(want) else "-")
    if len(sends) != len(kinds):
        print("the file holds", len(sends), "sends, not", len(kinds))
        good = False
    print("PASS" if good else "FAIL")
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(main())
