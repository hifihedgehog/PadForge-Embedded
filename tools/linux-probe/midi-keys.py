#!/usr/bin/env python3
"""A made-up USB MIDI keyboard on the board, for page-check/clicks/midi-keys.js and for hand tests of MIDI input.

    sudo python3 midi-keys.py UDC BRIDGE SECONDS [NAME]

UDC is a free dummy_udc port, never the one the box presents on, and BRIDGE the box's usbip-gadget program
(tools/usb-gadget/usbip-gadget.c), whose own MIDI function carries the keyboard. NAME is "PadForge Test Keys" unless given.

Until SECONDS are over it plays turns of three seconds. In the first half notes 60 and 61 are held, controller 7 stands at
100 and controller 20 sends one step up (0x41). In the second half the notes are up, controller 7 stands at 32 and
controller 20 sends one step down (0x3F). Then it is unplugged. A SIGTERM unplugs it at once."""
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time

if len(sys.argv) < 4:
    sys.exit(__doc__)
udc, bridge, seconds = sys.argv[1], sys.argv[2], float(sys.argv[3])
name = sys.argv[4] if len(sys.argv) > 4 else "PadForge Test Keys"
signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

with tempfile.TemporaryDirectory(prefix="midi-keys-") as folder:
    path = os.path.join(folder, "keys")
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(path)
    listener.listen(1)
    listener.settimeout(10)
    program = subprocess.Popen([bridge, udc, "midi:%s,%s" % (path, name)], stdout=subprocess.DEVNULL)
    try:
        keys, _ = listener.accept()

        def play(*messages):
            # USB MIDI event packets for cable 0: the code index number of a channel message is its status nibble.
            for m in messages:
                b = bytes.fromhex(m)
                keys.sendall(bytes([b[0] >> 4]) + b + bytes(3 - len(b)))

        end = time.monotonic() + seconds
        while time.monotonic() < end:
            play("903C64", "903D64", "B00764", "B01441")
            time.sleep(1.5)
            play("803C00", "803D00", "B00720", "B0143F")
            time.sleep(1.5)
    except (BrokenPipeError, ConnectionResetError):
        sys.exit("the keyboard is no longer plugged in")
    finally:
        program.terminate()
        program.wait()
