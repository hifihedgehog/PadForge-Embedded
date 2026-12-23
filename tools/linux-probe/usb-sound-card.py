#!/usr/bin/env python3
# A stand-in USB sound card with nothing plugged in, for the kernel's own
# snd-usb-audio driver: a stereo speaker and a microphone, each with a mute
# switch and a volume, as a USB Audio 1.0 device (Universal Serial Bus Device
# Class Definition for Audio Devices 1.0). It is served through the kernel's
# USB/IP host controller, vhci_hcd, since dummy_hcd has no isochronous
# endpoints (drivers/usb/gadget/udc/dummy_hcd.c 142) and so no sound gadget
# binds there. The kernel makes the card, its mixer and its events itself.
#
# It hands vhci_hcd one end of a socket pair (drivers/usb/usbip/vhci_sysfs.c,
# attach_store: port, descriptor, device ID and speed) and answers the USB/IP
# messages on the other (Documentation/usb/usbip_protocol.rst, USBIP_CMD_SUBMIT
# and USBIP_CMD_UNLINK). Sound sent to the speaker is counted and dropped, and
# the microphone gives silence, or the recordings it is given in turn, each
# with two and a half seconds of silence after it, over and over. Each
# isochronous transfer is answered once its time has passed, a packet a
# millisecond.
#
# Usage: usb-sound-card.py SECONDS [WAV...] (as root, with vhci_hcd loaded).
# A WAV file has one channel of 16-bit sound at 48,000 Hz. It prints its times
# in UTC and what the host asks of it. SIGTERM or SIGINT ends it, and the card
# goes as an unplugged one does.
import collections
import datetime
import signal
import socket
import struct
import sys
import time
import wave

VHCI = "/sys/devices/platform/vhci_hcd.0/"
VENDOR, PRODUCT = 0x1209, 0x0001  # pid.codes' ID for tests
RATE = 48000

HEADER = struct.Struct(">IIIII")
SUBMIT = struct.Struct(">IiIII8s")
PACKET = struct.Struct(">IIIi")


def say(line):
    print(datetime.datetime.now(datetime.timezone.utc).strftime("%H:%M:%S.%f")[:12], line, flush=True)


def d(*parts):
    body = b"".join(bytes([p]) if isinstance(p, int) else p for p in parts)
    return bytes([len(body) + 1]) + body


def le16(v):
    return struct.pack("<H", v)


def le24(v):
    return struct.pack("<I", v)[:3]


def descriptors():
    device = d(0x01, le16(0x0110), 0, 0, 0, 64, le16(VENDOR), le16(PRODUCT), le16(0x0100), 1, 2, 0, 1)
    # Audio control: 1 to 3 the speaker (stream, feature unit, speaker), 4 to 6
    # the microphone (microphone, feature unit, stream). Each feature unit has
    # its mute and volume on the master channel.
    units = b"".join((
        d(0x24, 0x02, 1, le16(0x0101), 0, 2, le16(0x0003), 0, 0),
        d(0x24, 0x06, 2, 1, 1, 0x03, 0x00, 0x00, 0),
        d(0x24, 0x03, 3, le16(0x0301), 0, 2, 0),
        d(0x24, 0x02, 4, le16(0x0201), 0, 1, le16(0x0000), 0, 0),
        d(0x24, 0x06, 5, 4, 1, 0x03, 0x00, 0),
        d(0x24, 0x03, 6, le16(0x0101), 0, 5, 0),
    ))
    control = d(0x04, 0, 0, 0, 1, 1, 0, 0) + d(0x24, 0x01, le16(0x0100), le16(10 + len(units)), 2, 1, 2) + units

    def stream(number, terminal, channels, endpoint):
        return b"".join((
            d(0x04, number, 0, 0, 1, 2, 0, 0),
            d(0x04, number, 1, 1, 1, 2, 0, 0),
            d(0x24, 0x01, terminal, 1, le16(0x0001)),
            d(0x24, 0x02, 0x01, channels, 2, 16, 1, le24(RATE)),
            d(0x05, endpoint, 0x0D if endpoint & 0x80 else 0x09, le16(RATE // 1000 * 2 * channels), 1, 0, 0),
            d(0x25, 0x01, 0x00, 0, le16(0)),
        ))

    rest = control + stream(1, 1, 2, 0x01) + stream(2, 6, 1, 0x82)
    config = d(0x02, le16(9 + len(rest)), 3, 1, 0, 0x80, 50) + rest
    strings = {0: d(0x03, le16(0x0409)), 1: d(0x03, "PadForge".encode("utf-16-le")), 2: d(0x03, "Test Sound".encode("utf-16-le"))}
    return device, config, strings


def recorded(files):
    """What the microphone hears, as its samples' bytes."""
    heard = b""
    for name in files:
        with wave.open(name) as w:
            if (w.getframerate(), w.getsampwidth(), w.getnchannels()) != (RATE, 2, 1):
                sys.exit("%s is not one channel of 16-bit sound at %d Hz" % (name, RATE))
            heard += w.readframes(w.getnframes()) + bytes(RATE * 5)
    return heard


class Card:
    def __init__(self, sock, heard=b""):
        self.sock = sock
        self.heard, self.at = heard, 0
        self.device, self.config, self.strings = descriptors()
        self.alt = {0: 0, 1: 0, 2: 0}
        self.unit = {(2, 1): b"\0", (2, 2): b"\0\0", (5, 1): b"\0", (5, 2): b"\0\0"}
        self.waiting = collections.deque()
        self.free_at = {0x01: 0.0, 0x82: 0.0}
        self.played = 0
        # A program can keep the speaker running and send it silence, so a sound
        # is told by samples other than zero: "sound begins", and "sound ends"
        # once 200 ms of silence followed. loud is when the last one came.
        self.loud = None

    def control(self, setup, data):
        """The answer to a control request, or None to stall it."""
        kind, request, value, index, length = struct.unpack("<BBHHH", setup)
        if kind == 0x80 and request == 0x06:
            what, at = value >> 8, value & 0xFF
            answer = {1: self.device, 2: self.config}.get(what) or (self.strings.get(at) if what == 3 else None)
            return answer and answer[:length]
        if kind == 0x80 and request == 0x00:
            return b"\0\0"
        if (kind, request) == (0x80, 0x08):
            return b"\1"
        if (kind, request) == (0x81, 0x0A):
            return bytes([self.alt.get(index, 0)])
        if (kind, request) == (0x81, 0x00) or (kind, request) == (0x82, 0x00):
            return b"\0\0"
        if (kind, request) == (0x01, 0x0B):
            if self.alt.get(index) != value:
                say("%s %s" % ({1: "speaker", 2: "microphone"}.get(index, "control"), "starts" if value else "stops"))
            self.alt[index] = value
            return b""
        if kind in (0x00, 0x02) and request in (0x01, 0x03, 0x05, 0x09):
            return b""
        # The feature units' mute and volume, the class's Mute Control and
        # Volume Control, volume in 1/256 dB from -48 to 0 in steps of 1.
        key = (index >> 8, value >> 8)
        if kind == 0x21 and request == 0x01 and key in self.unit:
            if key[1] == 1:
                say("%s %s" % ("speaker" if key[0] == 2 else "microphone", "muted" if data[:1] != b"\0" else "unmuted"))
            self.unit[key] = bytes(data)
            return b""
        if kind == 0xA1 and key in self.unit:
            fixed = {0x82: -48 * 256, 0x83: 0, 0x84: 256}
            if request == 0x81:
                return self.unit[key][:length]
            if request in fixed and key[1] == 2:
                return struct.pack("<h", fixed[request])
        # The sample rate of an endpoint, its Sampling Frequency Control.
        if kind == 0x22 and request == 0x01:
            return b""
        if kind == 0xA2 and request == 0x81:
            return le24(RATE)[:length]
        return None

    def answer(self, seq, status, actual, data=b"", frame=0, packets=()):
        self.sock.sendall(HEADER.pack(3, seq, 0, 0, 0)
                          + struct.pack(">iIIII8x", status, actual, frame, len(packets), 0)
                          + data + b"".join(PACKET.pack(*p) for p in packets))

    def read(self, count):
        got = b""
        while len(got) < count:
            part = self.sock.recv(count - len(got))
            if not part:
                raise EOFError
            got += part
        return got

    def message(self):
        command, seq, _, into, endpoint = HEADER.unpack(self.read(20))
        flags, length, frame, count, _, setup = SUBMIT.unpack(self.read(28))
        if command == 2:
            victim = flags
            kept = [w for w in self.waiting if w[1] != victim]
            found = len(kept) != len(self.waiting)
            self.waiting = collections.deque(kept)
            self.sock.sendall(HEADER.pack(4, seq, 0, 0, 0) + struct.pack(">i24x", -104 if found else 0))
            return
        data = self.read(length) if not into and length > 0 else b""
        if endpoint == 0:
            reply = self.control(setup, data)
            if reply is None:
                self.answer(seq, -32, 0)
            elif into:
                self.answer(seq, 0, len(reply), reply)
            else:
                self.answer(seq, 0, length)
            return
        packets = [PACKET.unpack(self.read(16)) for _ in range(count)] if 0 < count < 1024 else []
        address = endpoint | (0x80 if into else 0)
        if address == 0x01 and any(data):
            if self.loud is None:
                say("sound begins")
            self.loud = time.monotonic()
        due = max(self.free_at[address], time.monotonic()) + len(packets) / 1000
        self.free_at[address] = due
        self.waiting.append((due, seq, into, frame, packets))

    def complete(self, now):
        for w in sorted(w for w in self.waiting if w[0] <= now):
            self.waiting.remove(w)
            _, seq, into, frame, packets = w
            total = sum(p[1] for p in packets)
            if not into:
                self.played += total
            done = [(p[0], p[1], p[1], 0) for p in packets]
            self.answer(seq, 0, total, self.listen(total) if into else b"", frame, done)

    def listen(self, count):
        if not self.heard:
            return bytes(count)
        got = b""
        while len(got) < count:
            part = self.heard[self.at:self.at + count - len(got)]
            got += part
            self.at = (self.at + len(part)) % len(self.heard)
        return got

    def run(self, seconds):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            now = time.monotonic()
            self.complete(now)
            if self.loud is not None and now - self.loud > 0.2:
                self.loud = None
                say("sound ends")
            wait = min([w[0] for w in self.waiting] + [now + 0.5, end]) - now
            self.sock.settimeout(max(0.0005, wait))
            try:
                if self.sock.recv(1, socket.MSG_PEEK) == b"":
                    return
            except (socket.timeout, BlockingIOError):
                continue
            self.sock.settimeout(5)
            self.message()


def free_port():
    """A free port of the full-speed hub (vhci_sysfs.c, status_show: hub, port,
    status and so on, 4 for a port with nothing on it)."""
    with open(VHCI + "status") as f:
        for line in f.read().splitlines()[1:]:
            part = line.split()
            if part[0] == "hs" and int(part[2]) == 4:
                return int(part[1])
    sys.exit("no free port on vhci_hcd")


def main():
    seconds = float(sys.argv[1])
    heard = recorded(sys.argv[2:])
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *_: sys.exit(0))
    ours, kernels = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
    port = free_port()
    with open(VHCI + "attach", "w") as f:
        f.write("%d %d %d %d" % (port, kernels.fileno(), 0x10002, 2))
    kernels.close()
    say("plugged in at port %d" % port)
    card = Card(ours, heard)
    try:
        card.run(seconds)
    except (EOFError, ConnectionError):
        pass
    finally:
        try:
            with open(VHCI + "detach", "w") as f:
                f.write(str(port))
        except OSError:
            pass
        say("unplugged, %d bytes played" % card.played)


if __name__ == "__main__":
    main()
