#!/usr/bin/env python3
"""A stand-in for a precision touchpad, a media keyboard, a pen tablet or a
touchscreen, made with uhid, so the kernel, the box's shim and PadForge read
it as they read a plugged-in one.

  touch-standins.py touchpad|media|pen|touchscreen

It does what its standard input says, one action a line, and takes the device
away at the input's end:

  wait MS              keeps on for that long
  touch X Y [X Y ...]  touchpad and touchscreen: the fingers' places
  glide X Y MS         touchpad and touchscreen: moves the first finger there
  lift                 every finger or the pen leaves
  press, release       touchpad: the pad's click
  press USAGE          media: a Consumer usage in hex, until release
  pen X Y PRESSURE [BUTTONS]
                       pen: 0 hovers, BUTTONS 1 is the barrel's, 2 the eraser

The descriptors are a Dell XPS 9360's touchpad (0 to 1216 by 0 to 680, five
fingers), an XP-Pen tablet's pen (0 to 32767 each way, pressure to 16383) and
an ActionStar touchscreen (0 to 19967 by 0 to 11263, two fingers), from
hid-tools at f4a3253 (tests_kernel/test_multitouch.py 3094-3130 and
1281-1295, test_tablet.py 2067-2080). The media keyboard is a boot keyboard
(HID 1.11, appendix B.1) with the Consumer Control collection of
test_ite_keyboard.py. A line is printed for each feature report the host
sets, which shows the Input Mode the kernel's hid-multitouch puts a touchpad
in, and for each open and close. Run as root, and only where nothing else
reads the machine's input.
"""
import os
import select
import signal
import struct
import sys
import time

TOUCHPAD = bytes.fromhex(
    "05010902a10185020901a100050919012902150025017501950281029506810105010930"
    "09311581257f750895028106c0c0050d0905a1018503050d0922a1021500250109470942"
    "950275018102950175032505095181027501950381030501150026c0047510550e651109"
    "30350046f5039501810246360226a80209318102c0050d0922a102150025010947094295"
    "0275018102950175032505095181027501950381030501150026c0047510550e65110930"
    "350046f5039501810246360226a80209318102c0050d0922a10215002501094709429502"
    "75018102950175032505095181027501950381030501150026c0047510550e6511093035"
    "0046f5039501810246360226a80209318102c0050d0922a1021500250109470942950275"
    "018102950175032505095181027501950381030501150026c0047510550e651109303500"
    "46f5039501810246360226a80209318102c0050d0922a102150025010947094295027501"
    "8102950175032505095181027501950381030501150026c0047510550e65110930350046"
    "f5039501810246360226a80209318102c0050d550c66011047ffff000027ffff00007510"
    "9501095681020954257f95017508810205090901250175019501810295078103050d8508"
    "0955095975049502250fb102850d09607501950115002501b1029507b10385070600ff09"
    "c5150026ff007508960001b102c0050d090ea10185040922a10209521500250a75089501"
    "b102c00922a100850609570958750195022501b1029506b103c0c00600ff0901a1018509"
    "0902150026ff00750895149102850a0903150026ff00750895149102850b0904150026ff"
    "007508953d8102850c0905150026ff007508953d8102850f0906150026ff0075089503b1"
    "02850e0907150026ff0075089501b102c0")
PEN = bytes.fromhex(
    "050d0902a10185070920a100094209440945093c15002501750195048102950181030932"
    "150025019501810295028103751095013500a4050109306513550d46ff3426ff7f810209"
    "3146202126ff7f8102b40930450026ff3f8142093d1581257f750895018102093e158125"
    "7f8102c0c0")
FINGER = ("09 42 15 00 25 01 75 01 95 01 81 02 09 32 81 02 09 47 81 02 95 05 81 03 09 51 75 08 95 01"
          "81 02 05 01 35 00 55 0e 65 33 75 10 95 01 09 30 26 ff 4d 46 70 03 81 02 09 31 26 ff 2b 46 f1 01"
          "81 02 46 00 00 c0")
TOUCHSCREEN = bytes.fromhex("05 0d 09 04 a1 01 85 01 09 22 a1 02" + FINGER + "a1 02 05 0d" + FINGER +
                            "05 0d 09 54 75 08 95 01 81 02 05 0d 85 02 09 55 25 02 75 08 95 01 b1 02 c0")
MEDIA = bytes.fromhex(
    "05 01 09 06 a1 01 85 01 05 07 19 e0 29 e7 15 00 25 01 75 01 95 08 81 02 95 01 75 08 81 01 95 05"
    "75 01 05 08 19 01 29 05 91 02 95 01 75 03 91 01 95 06 75 08 15 00 25 65 05 07 19 00 29 65 81 00 c0"
    "05 0c 09 01 a1 01 85 02 19 00 2a 3c 02 15 00 26 3c 02 75 10 95 01 81 00 c0")

# linux/uhid.h 27-43.
START, OPEN, CLOSE, GET_REPORT, GET_REPORT_REPLY = 2, 4, 5, 9, 10
CREATE2, INPUT2, SET_REPORT, SET_REPORT_REPLY = 11, 12, 13, 14
BUS_USB = 3
EIO = 5

# Each device's name, product ID, descriptor and the feature reports it
# answers. The touchpad's report 8 says five contacts and a pad that clicks
# whole (Button Type 0), 4 its Input Mode, 6 its switches and 7 the
# certification blob, whose content no one here reads.
DEVICES = {
    "touchpad": ("Touchpad stand-in", 0x0011, TOUCHPAD,
                 {8: b"\x05", 4: b"\x00", 6: b"\x03", 7: bytes(256)}),
    "media": ("Media keyboard stand-in", 0x0012, MEDIA, {}),
    "pen": ("Pen tablet stand-in", 0x0013, PEN, {}),
    "touchscreen": ("Touchscreen stand-in", 0x0014, TOUCHSCREEN, {2: b"\x02"}),
}


class Device:
    def __init__(self, kind):
        self.kind = kind
        self.name, product, descriptor, features = DEVICES[kind]
        self.features = dict(features)
        self.fingers, self.gone = [], []
        self.button = 0
        self.pen = None
        self.node = os.open("/dev/uhid", os.O_RDWR)
        os.write(self.node, struct.pack("<I128s64s64sHHIIII4096s", CREATE2, self.name.encode(), b"", b"",
                                        len(descriptor), BUS_USB, 0x1209, product, 0x0100, 0, descriptor))

    def send(self, report):
        os.write(self.node, struct.pack("<IH", INPUT2, len(report)) + report)

    def answer(self):
        """One of the kernel's own events."""
        event = os.read(self.node, 8192)
        kind = struct.unpack_from("<I", event)[0]
        if kind == GET_REPORT:
            number, report = struct.unpack_from("<IB", event, 4)
            data = self.features.get(report)
            body = bytes([report]) + data if data is not None else b""
            os.write(self.node, struct.pack("<IIHH", GET_REPORT_REPLY, number, 0 if body else EIO, len(body)) + body)
        elif kind == SET_REPORT:
            number, report, _, size = struct.unpack_from("<IBBH", event, 4)
            data = event[12:12 + size]
            if report in self.features:
                self.features[report] = data[1:]
            print("the host set feature report %d to %s" % (report, data[1:9].hex(" ")), flush=True)
            os.write(self.node, struct.pack("<IIH", SET_REPORT_REPLY, number, 0))
        elif kind in (START, OPEN, CLOSE):
            print({START: "started", OPEN: "opened", CLOSE: "closed"}[kind], flush=True)

    def state(self):
        """The report of what is held now, or None when nothing is."""
        if self.kind == "touchpad" and (self.fingers or self.gone or self.button):
            report = bytearray(30)
            report[0] = 3
            down = [(i, 3, place) for i, place in enumerate(self.fingers)] + [(i, 1, place) for i, place in self.gone]
            for slot, (i, flags, (x, y)) in enumerate(down):
                struct.pack_into("<BHH", report, 1 + 5 * slot, flags | i << 2, x, y)
            struct.pack_into("<HBB", report, 26, int(time.monotonic() * 10000) & 0xFFFF, len(down), self.button)
            self.gone = []
            return bytes(report)
        if self.kind == "touchscreen" and (self.fingers or self.gone):
            report = bytearray(14)
            report[0] = 1
            down = [(i, 7, place) for i, place in enumerate(self.fingers)] + [(i, 4, place) for i, place in self.gone]
            for slot, (i, flags, (x, y)) in enumerate(down):
                struct.pack_into("<BBHH", report, 1 + 6 * slot, flags, i, x, y)
            report[13] = len(down)
            self.gone = []
            return bytes(report)
        if self.kind == "pen" and self.pen:
            x, y, pressure, buttons = self.pen
            flags = 0x20 | (1 if pressure else 0) | (2 if buttons & 1 else 0) | (4 if buttons & 2 else 0)
            return struct.pack("<BBHHHbb", 7, flags, x, y, pressure, 0, 0)
        return None

    def place(self, fingers):
        most = 5 if self.kind == "touchpad" else 2
        fingers = fingers[:most]
        self.gone = [(i, self.fingers[i]) for i in range(len(fingers), len(self.fingers))]
        self.fingers = fingers

    def act(self, words):
        """Does one action. Returns how long it takes, in seconds."""
        what, numbers = words[0], words[1:]
        if what == "wait":
            return float(numbers[0]) / 1000
        if what == "touch":
            values = [int(n) for n in numbers]
            self.place(list(zip(values[::2], values[1::2])))
        elif what == "lift":
            self.place([])
            if self.pen:
                self.pen = None
                self.send(struct.pack("<BBHHHbb", 7, 0, 0, 0, 0, 0, 0))
        elif what == "pen":
            values = [int(n) for n in numbers] + [0]
            self.pen = tuple(values[:4])
        elif what in ("press", "release") and self.kind == "touchpad":
            self.button = 1 if what == "press" else 0
            if not self.button and not self.fingers:
                self.send(struct.pack("<B25xHBB", 3, int(time.monotonic() * 10000) & 0xFFFF, 0, 0))
        elif what in ("press", "release") and self.kind == "media":
            self.send(struct.pack("<BH", 2, int(numbers[0], 16) if what == "press" else 0))
        else:
            raise ValueError("no action " + " ".join(words))
        return 0


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in DEVICES:
        sys.exit(__doc__)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    device = Device(sys.argv[1])
    actions, text, ended = [], b"", False
    until = next_report = time.monotonic()
    path = None  # a glide: from, to, start, seconds
    while True:
        now = time.monotonic()
        if path:
            begin, end, start, seconds = path
            part = min(1.0, (now - start) / seconds)
            device.fingers[0] = tuple(round(a + (b - a) * part) for a, b in zip(begin, end))
            path = None if part >= 1 else path
        if now >= until and not path:
            if actions:
                words = actions.pop(0)
                print("%.3f %s" % (now, " ".join(words)), flush=True)
                if words[0] == "glide":
                    x, y, ms = (int(n) for n in words[1:])
                    path = (device.fingers[0], (x, y), now, ms / 1000)
                else:
                    until = now + device.act(words)
            elif ended:
                return
        if now >= next_report:
            next_report = now + 0.008
            report = device.state()
            if report:
                device.send(report)
        ready = select.select([device.node] + ([] if ended else [0]), [], [], 0.002)[0]
        if device.node in ready:
            device.answer()
        if 0 in ready:
            more = os.read(0, 4096)
            ended = not more
            lines = (text + more).split(b"\n")
            text = b"" if ended else lines.pop()
            actions += [line.decode().split() for line in lines if line.split()]


if __name__ == "__main__":
    main()
