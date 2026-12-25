#!/usr/bin/env python3
"""An I-Force device's side of a serial line, for the box's serial reader and
the force feedback it sends.

serial-iforce.py --pty LINK SECONDS [joystick]   on a pseudo terminal LINK points at
serial-iforce.py PORT SECONDS [joystick]         on a port, such as a USB gadget's ttyGS0

The bytes are the SDL fork's (src/joystick/SDL_iforce_proto.c and the replies
in test/testserialiforce.c at 7bd9f13988). A frame is 2B, its type, the
length of its data, the data and the XOR of all of that. The host asks with
type FF and a letter, and this answers as a Boeder Force Feedback Wheel, or as
a Logitech WingMan Force with joystick, that holds 10 effects in 200 bytes.
After the last question it turns, or leans left and right, from end to end and
back every four seconds. It prints each command it hears as HEARD and the
command with its data in hex, and a frame with a wrong XOR as DAMAGED.
"""
import os
import select
import sys
import time
import tty

REPLIES = {b"O": "4F", b"M": "4D EF 05", b"P": "50 86 88", b"B": "42 C8 00", b"N": "4E 0A", b"C": "43", b"E": "45 01 00",
           b"V": "56 01 02 03"}
WINGMAN = {b"M": "4D 6D 04", b"P": "50 81 C2"}
QUERY, JOYSTICK, WHEEL = 0xFF, 0x01, 0x03
FULL = 1920  # an axis's end, SDL_iforce_proto.c, IForce_Stick


def frame(kind, data):
    whole = bytes([0x2B, kind, len(data)]) + data
    check = 0
    for b in whole:
        check ^= b
    return whole + bytes([check])


def turned(now, joystick):
    """The device's place, its pedals or throttle up, no button down and the hat at rest."""
    way = now % 4 / 2
    at = round(FULL * (2 * (way if way <= 1 else 2 - way) - 1)).to_bytes(2, "little", signed=True)
    return frame(JOYSTICK, at + bytes([0, 0, 0xFF, 0, 0xF0])) if joystick else frame(WHEEL, at + bytes([0xFF, 0xFF, 0, 0, 0xF0]))


def frames(heard):
    """The whole frames at the start of HEARD, and what is left of it."""
    found = []
    while True:
        at = heard.find(b"\x2B")
        heard = heard[at:] if at >= 0 else b""
        if len(heard) < 3 or len(heard) < heard[2] + 4:
            return found, heard
        whole, heard = heard[:heard[2] + 4], heard[heard[2] + 4:]
        found.append(whole)


def opened(name):
    port = os.open(name, os.O_RDWR | os.O_NOCTTY)
    tty.setraw(port)
    return port


def main():
    held, joystick = None, sys.argv[-1] == "joystick"
    replies = {**REPLIES, **WINGMAN} if joystick else REPLIES
    if sys.argv[1] == "--pty":
        link, seconds = sys.argv[2], float(sys.argv[3])
        port, held = os.openpty()
        tty.setraw(held)
        if os.path.lexists(link):
            os.unlink(link)
        os.symlink(os.ttyname(held), link)
    else:
        seconds = float(sys.argv[2])
        port = opened(sys.argv[1])
    end, heard, known, at = time.monotonic() + seconds, b"", False, 0.0
    while time.monotonic() < end:
        try:
            if port is None:
                port = opened(sys.argv[1])
            if select.select([port], [], [], 0.02)[0]:
                got = os.read(port, 512)
                if not got:
                    raise OSError("the port hung up")
                heard += got
            found, heard = frames(heard)
            for whole in found:
                kind, data = whole[1], whole[3:-1]
                if frame(kind, data) != whole:
                    print("DAMAGED", whole.hex(" ").upper(), flush=True)
                elif kind == QUERY and data in replies:
                    os.write(port, frame(QUERY, bytes.fromhex(replies[data])))
                    if data == b"V":
                        known = True
                        print("KNOWN", flush=True)
                else:
                    print("HEARD", bytes([kind]).hex().upper(), data.hex(" ").upper(), flush=True)
            if known and time.monotonic() >= at:
                os.write(port, turned(time.monotonic(), joystick))
                at = time.monotonic() + 0.05
        except OSError:
            # The host pulled the port. That hangs a gadget's tty up for good,
            # so it is opened again, and the host asks again when it is back.
            heard, known = b"", False
            if held is None and port is not None:
                os.close(port)
                port = None
            time.sleep(0.05)


if __name__ == "__main__":
    main()
