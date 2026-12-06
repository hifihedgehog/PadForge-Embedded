"""Prints every XInput state change on this PC, for a set time.

Usage: python -I -B xinput-watch.py [SECONDS] [--rumble]

Polls XInputGetState from xinput1_4.dll for user indexes 0 to 3 about once a
millisecond. Each time a pad's buttons, triggers or sticks change, it prints
the time, the index, the packet number and the new state. A pad that sends
the same state again moves its packet number without a line. It also prints
when a pad appears or goes away. At the end it prints, per index, the state
changes and the packet number's advance. With --rumble, each pad found gets
its motors set to 0x4000 and 0xc000 for one second, then zero, three seconds
into the run.
"""
import ctypes
import sys
import time
from ctypes import wintypes

ERROR_SUCCESS = 0


class XINPUT_GAMEPAD(ctypes.Structure):
    _fields_ = [("wButtons", wintypes.WORD), ("bLeftTrigger", ctypes.c_ubyte), ("bRightTrigger", ctypes.c_ubyte),
                ("sThumbLX", ctypes.c_short), ("sThumbLY", ctypes.c_short),
                ("sThumbRX", ctypes.c_short), ("sThumbRY", ctypes.c_short)]


class XINPUT_STATE(ctypes.Structure):
    _fields_ = [("dwPacketNumber", wintypes.DWORD), ("Gamepad", XINPUT_GAMEPAD)]


class XINPUT_VIBRATION(ctypes.Structure):
    _fields_ = [("wLeftMotorSpeed", wintypes.WORD), ("wRightMotorSpeed", wintypes.WORD)]


xi = ctypes.WinDLL("xinput1_4.dll")
xi.XInputGetState.argtypes = [wintypes.DWORD, ctypes.POINTER(XINPUT_STATE)]
xi.XInputGetState.restype = wintypes.DWORD
xi.XInputSetState.argtypes = [wintypes.DWORD, ctypes.POINTER(XINPUT_VIBRATION)]
xi.XInputSetState.restype = wintypes.DWORD

# XINPUT_GAMEPAD_* button bits, Xinput.h.
NAMES = [(0x0001, "up"), (0x0002, "down"), (0x0004, "left"), (0x0008, "right"), (0x0010, "start"),
         (0x0020, "back"), (0x0040, "ls"), (0x0080, "rs"), (0x0100, "lb"), (0x0200, "rb"),
         (0x0400, "guide"), (0x1000, "a"), (0x2000, "b"), (0x4000, "x"), (0x8000, "y")]


def buttons(w):
    names = [n for bit, n in NAMES if w & bit]
    return "+".join(names) if names else "-"


def main():
    args = sys.argv[1:]
    rumble = "--rumble" in args
    args = [a for a in args if a != "--rumble"]
    secs = float(args[0]) if args else 30.0
    st = XINPUT_STATE()
    last = {}
    first_packet = {}
    packet = {}
    counts = {}
    start = time.perf_counter()
    rumbled = not rumble
    print("watching XInput for %.0f s" % secs, flush=True)
    while True:
        now = time.perf_counter() - start
        for i in range(4):
            r = xi.XInputGetState(i, ctypes.byref(st))
            if r != ERROR_SUCCESS:
                if i in last:
                    print("%8.3f pad %d went away (result %d)" % (now, i, r), flush=True)
                    del last[i]
                continue
            g = st.Gamepad
            state = (g.wButtons, g.bLeftTrigger, g.bRightTrigger, g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY)
            packet[i] = st.dwPacketNumber
            if i not in last:
                print("%8.3f pad %d is here, packet %d" % (now, i, st.dwPacketNumber), flush=True)
                first_packet.setdefault(i, st.dwPacketNumber)
            elif last[i] == state:
                continue
            else:
                counts[i] = counts.get(i, 0) + 1
            last[i] = state
            print("%8.3f pad %d packet %6d buttons 0x%04x %-18s triggers %3d %3d left %6d %6d right %6d %6d"
                  % (now, i, st.dwPacketNumber, g.wButtons, buttons(g.wButtons), g.bLeftTrigger, g.bRightTrigger,
                     g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY), flush=True)
        if not rumbled and now >= 3.0:
            rumbled = True
            for i in sorted(last):
                for left, right, hold in ((0x4000, 0xC000, 1.0), (0, 0, 0.0)):
                    v = XINPUT_VIBRATION(left, right)
                    r = xi.XInputSetState(i, ctypes.byref(v))
                    print("%8.3f pad %d motors 0x%04x 0x%04x: result %d"
                          % (time.perf_counter() - start, i, left, right, r), flush=True)
                    time.sleep(hold)
        if now >= secs:
            break
        time.sleep(0.001)
    for i in sorted(first_packet):
        print("pad %d: %d state changes, packet number advanced %d"
              % (i, counts.get(i, 0), (packet[i] - first_packet[i]) & 0xFFFFFFFF))
    if not first_packet:
        print("no pad answered")


if __name__ == "__main__":
    main()
