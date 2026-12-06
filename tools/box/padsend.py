"""Sends changing readings to an identity's state socket, in the feed's
PadWire format (StateMapper.cs): 'P', a flags byte, six little-endian int16
values (left X, left Y, right X, right Y, left trigger, right trigger) and the
buttons as a little-endian uint32.

Usage: python3 padsend.py STATE_SOCKET SECONDS [INTERVAL] [--log FILE]

Each reading moves left X by 4096 and toggles the south button, so every one
differs from the last. INTERVAL is in seconds, 0.1 by default. With --log,
each reading's CLOCK_BOOTTIME send time in nanoseconds and its left X value go
to FILE, one pair a line, for pairing with usbip-gadget's report trace.
"""
import os
import socket
import struct
import sys
import time


def main():
    args = [a for a in sys.argv[1:]]
    log = None
    if "--log" in args:
        i = args.index("--log")
        log = open(args[i + 1], "w")
        del args[i:i + 2]
    target = args[0]
    seconds = float(args[1])
    interval = float(args[2]) if len(args) > 2 else 0.1
    me = target + ".test"
    try:
        os.unlink(me)
    except FileNotFoundError:
        pass
    s = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
    s.bind(me)
    end = time.monotonic() + seconds
    sent = 0
    try:
        while time.monotonic() < end:
            lx = (sent * 4096) % 65536 - 32768
            buttons = sent & 1
            packet = struct.pack("<cB6hI", b"P", 0, lx, 0, 0, 0, 0, 0, buttons)
            t = time.clock_gettime_ns(time.CLOCK_BOOTTIME)
            try:
                s.sendto(packet, target)
            except OSError:
                pass
            if log:
                log.write("%d %d\n" % (t, lx))
            sent += 1
            time.sleep(interval)
    finally:
        os.unlink(me)
        if log:
            log.close()
    print("sent", sent)


main()
