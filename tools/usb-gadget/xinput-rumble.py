"""Sets the motors of the first XInput pad that appears after the start, on
a fixed timeline, and prints each step.

Usage: python -I -B xinput-rumble.py [SECONDS]

A pad present at the start is left alone. Once it has gone away, a pad at
its index counts as new. From the new pad's appearance: at 2 s the motors
go to 0x4000 and 0xc000, at 5 s to zero, and at 7 s to 0x4000 and 0xc000
again, held until the pad goes away. A pad that comes back gets nothing
more until the end, when a pad this program set that is still there gets
zero. Each line gives the seconds since the start, the index and what
happened, and pads appearing and going away.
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

STEPS = [(2.0, 0x4000, 0xC000), (5.0, 0, 0), (7.0, 0x4000, 0xC000)]


def present():
    st = XINPUT_STATE()
    return {i for i in range(4) if xi.XInputGetState(i, ctypes.byref(st)) == ERROR_SUCCESS}


def motors(i, left, right):
    v = XINPUT_VIBRATION(left, right)
    return xi.XInputSetState(i, ctypes.byref(v))


def main():
    secs = float(sys.argv[1]) if len(sys.argv) > 1 else 60.0
    start = time.perf_counter()
    old = present()
    was = set(old)
    print("rumble probe for %.0f s, pads at the start: %s" % (secs, sorted(old) if old else "none"), flush=True)
    pad = None
    appeared = 0.0
    step = 0
    gone = False
    set_any = False
    while True:
        now = time.perf_counter() - start
        if now >= secs:
            break
        here = present()
        for i in sorted(here - was):
            print("%8.3f pad %d is here" % (now, i), flush=True)
        for i in sorted(was - here):
            print("%8.3f pad %d went away" % (now, i), flush=True)
        old -= was - here
        was = here
        if pad is None:
            new = sorted(here - old)
            if new:
                pad = new[0]
                appeared = now
                print("%8.3f pad %d is the one" % (now, pad), flush=True)
        elif not gone:
            if pad not in here:
                gone = True
            elif step < len(STEPS) and now - appeared >= STEPS[step][0]:
                _, left, right = STEPS[step]
                r = motors(pad, left, right)
                print("%8.3f pad %d motors 0x%04x 0x%04x: result %d" % (now, pad, left, right, r), flush=True)
                step += 1
                set_any = True
        time.sleep(0.01)
    if pad is not None and set_any and pad in present():
        r = motors(pad, 0, 0)
        print("%8.3f pad %d motors 0x0000 0x0000 at the end: result %d" % (time.perf_counter() - start, pad, r), flush=True)


if __name__ == "__main__":
    main()
