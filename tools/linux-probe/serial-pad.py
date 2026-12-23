#!/usr/bin/env python3
"""A Gravis Stinger's side of a serial line, for the box's serial reader.

serial-pad.py --pty LINK SECONDS   on a pseudo terminal LINK points at
serial-pad.py PORT SECONDS         on a port, such as a USB gadget's ttyGS0

The bytes are the SDL fork's (src/joystick/serial/SDL_serial_stinger_proto.c
at a322fcfced): the host writes " E5E5", the pad answers 0D 0A
"0600520058C272", then sends four bytes for each state. It moves the stick
right, left, up and down, then presses A, B, X, Y and Start one at a time,
each for 400 ms, and starts over.
"""
import fcntl
import os
import select
import sys
import termios
import time
import tty

ENABLE = b"\x20E5E5"
REPLY = b"\r\n0600520058C272"
STATES = [("rest", 0, 0, 0, 0), ("right", 63, 0, 0, 0), ("left", -64, 0, 0, 0), ("up", 0, 63, 0, 0), ("down", 0, -64, 0, 0),
          ("A", 0, 0, 0x20, 0), ("B", 0, 0, 0x10, 0), ("X", 0, 0, 0x04, 0), ("Y", 0, 0, 0, 0x20), ("Start", 0, 0, 0, 0x01)]


def packet(x, y, first, last):
    """SDL_Stinger_DecodePacket (31-73) the other way: x to the right, y up."""
    return bytes([0x40 | first | (1 if x < 0 else 0) | (2 if y < 0 else 0), x & 0x3F, y & 0x3F, last])


def main():
    held = None
    if sys.argv[1] == "--pty":
        link, seconds = sys.argv[2], float(sys.argv[3])
        port, held = os.openpty()
        tty.setraw(held)
        if os.path.lexists(link):
            os.unlink(link)
        os.symlink(os.ttyname(held), link)
    else:
        seconds = float(sys.argv[2])
        port = os.open(sys.argv[1], os.O_RDWR | os.O_NOCTTY)
        tty.setraw(port)
    end, heard, enabled, at, step = time.monotonic() + seconds, b"", False, 0.0, 0
    while time.monotonic() < end:
        if select.select([port], [], [], 0.02)[0]:
            try:
                heard = (heard + os.read(port, 256))[-64:]
            except OSError:
                time.sleep(0.05)
                continue
            if heard.endswith(ENABLE):
                heard, enabled, at, step = b"", True, time.monotonic() + 0.4, 0
                print("ENABLED", flush=True)
                os.write(port, REPLY)
                if held is not None:
                    # A real port forgets TIOCEXCL at its last close. This one stays open here, so the flag goes now and
                    # a program that starts again can open it.
                    fcntl.ioctl(held, termios.TIOCNXCL)
        if enabled and time.monotonic() >= at:
            name, x, y, first, last = STATES[step % len(STATES)]
            print("SENT", name, flush=True)
            os.write(port, packet(x, y, first, last))
            at, step = time.monotonic() + 0.4, step + 1


if __name__ == "__main__":
    main()
