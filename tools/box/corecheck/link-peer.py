#!/usr/bin/env python3
# The other end of CoreCheck --link SDL_LIBRARY --real: a computer that holds
# a Bluetooth link to the board under test, as a controller's radio would. It
# opens an L2CAP channel to the board's service discovery (PSM 1), which asks
# for no pairing, so BlueZ on the board sees a connected device. When the
# board ends the link the channel ends with it, and the peer makes both again
# 3 s later. The board must answer a page, so it is made discoverable for the
# run. It reads the board's address from its input and prints none.
# Usage: python3 THIS_FILE LINKS SECONDS < ADDRESS
import socket, sys, time
links, end, address = int(sys.argv[1]), time.monotonic() + float(sys.argv[2]), sys.stdin.readline().strip()
made = 0
while made < links and time.monotonic() < end:
    s = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_SEQPACKET, socket.BTPROTO_L2CAP)
    s.settimeout(15)
    try:
        s.connect((address, 1))
    except OSError as e:
        print(time.strftime('%H:%M:%S'), 'no link,', e.strerror or type(e).__name__, flush=True)
        s.close()
        time.sleep(2)
        continue
    made += 1
    at = time.monotonic()
    print(time.strftime('%H:%M:%S'), 'link', made, 'up', flush=True)
    s.settimeout(max(1, end - at))
    try:
        how = 'closed' if not s.recv(64) else 'data'
    except socket.timeout:
        how = 'still up at the end of the run'
    except OSError as e:
        how = e.strerror or type(e).__name__
    s.close()
    print(time.strftime('%H:%M:%S'), 'link', made, 'ended after %.1f s,' % (time.monotonic() - at), how, flush=True)
    time.sleep(3)
