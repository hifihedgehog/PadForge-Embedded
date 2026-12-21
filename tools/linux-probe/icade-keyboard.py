#!/usr/bin/env python3
"""A stand-in for a pad in iCade mode, which pairs as a Bluetooth keyboard and
types one letter when a control is pressed and another when it is let go.

uhid makes the keyboard on the Bluetooth bus with a boot keyboard's report,
so the kernel, the box's shim and PadForge read it as they read a paired
one. No Bluetooth link takes part. It holds one control for half a second
and lets it go for half a second, over and over.

  icade-keyboard.py VENDOR PRODUCT SECONDS [LETTERS]

VENDOR and PRODUCT are hex. 15E4 0132 is the ION iCade cabinet, which PadForge
reads with no setting. LETTERS is the control's press and release letters,
"yt" unless given (SDL_icade_proto.c at the SDL fork's a322fcfced). Run as
root. The end, or a signal, takes the keyboard away.
"""
import os
import select
import signal
import struct
import sys
import time

# HID 1.11, appendix B.1: eight modifier bits, a reserved byte, five LEDs and
# their padding, and six keys.
REPORT = bytes([
    0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00, 0x25, 0x01,
    0x75, 0x01, 0x95, 0x08, 0x81, 0x02, 0x95, 0x01, 0x75, 0x08, 0x81, 0x01, 0x95, 0x05, 0x75, 0x01,
    0x05, 0x08, 0x19, 0x01, 0x29, 0x05, 0x91, 0x02, 0x95, 0x01, 0x75, 0x03, 0x91, 0x01, 0x95, 0x06,
    0x75, 0x08, 0x15, 0x00, 0x25, 0x65, 0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00, 0xC0,
])
UHID_CREATE2, UHID_INPUT2 = 11, 12
BUS_BLUETOOTH = 5


def main():
    vendor, product = int(sys.argv[1], 16), int(sys.argv[2], 16)
    until = time.monotonic() + float(sys.argv[3])
    letters = sys.argv[4] if len(sys.argv) > 4 else "yt"
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    node = os.open("/dev/uhid", os.O_RDWR)
    os.write(node, struct.pack("<I128s64s64sHHIIII4096s", UHID_CREATE2, b"iCade stand-in", b"", b"icade-stand-in",
                               len(REPORT), BUS_BLUETOOTH, vendor, product, 0x0100, 0, REPORT))

    def report(key):
        os.write(node, struct.pack("<IH8s", UHID_INPUT2, 8, bytes([0, 0, key, 0, 0, 0, 0, 0])))

    turn = 0
    while time.monotonic() < until:
        key = 4 + ord(letters[turn % 2]) - ord("a")
        report(key)
        report(0)
        turn += 1
        half = time.monotonic() + 0.5
        # The kernel's own events, the LEDs' writes among them, need no answer.
        while (left := half - time.monotonic()) > 0:
            if select.select([node], [], [], left)[0]:
                os.read(node, 8192)


main()
