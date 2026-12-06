"""Reads the XInput pad that x360-pad presents and counts the reports Windows
delivered, from the counter the board writes into the left stick.

Usage: python -I -B xinput-read.py [SECONDS] [--wait SECONDS] [--rumble]

x360-pad writes a 24-bit report counter into the left stick, 12 bits per axis:
X = (count & 0xfff) - 2048 and Y = ((count >> 12) & 0xfff) - 2048. This program
polls XInputGetState from xinput1_4.dll in a loop. Once a second it prints the
number of polls, the number of changes in dwPacketNumber, and how far the
counter advanced. A counter step above one between two changes means that
reports reached the driver between two polls. At the end it prints how far
the packet number and the counter advanced over the whole run. Every report
differs from the one before it, so the two advance alike when the driver
counts each report as a new state.

--wait gives the pad that long to appear. With --rumble the program then sets
the motors to 0x4000 and 0xc000 for half a second and back to zero, and the
board's log shows the OUT packets the driver sent.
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


class XINPUT_CAPABILITIES(ctypes.Structure):
    _fields_ = [("Type", ctypes.c_ubyte), ("SubType", ctypes.c_ubyte), ("Flags", wintypes.WORD),
                ("Gamepad", XINPUT_GAMEPAD), ("Vibration", XINPUT_VIBRATION)]


class XINPUT_BATTERY_INFORMATION(ctypes.Structure):
    _fields_ = [("BatteryType", ctypes.c_ubyte), ("BatteryLevel", ctypes.c_ubyte)]


xi = ctypes.WinDLL("xinput1_4.dll")
xi.XInputGetState.argtypes = [wintypes.DWORD, ctypes.POINTER(XINPUT_STATE)]
xi.XInputGetState.restype = wintypes.DWORD
xi.XInputSetState.argtypes = [wintypes.DWORD, ctypes.POINTER(XINPUT_VIBRATION)]
xi.XInputSetState.restype = wintypes.DWORD
xi.XInputGetCapabilities.argtypes = [wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(XINPUT_CAPABILITIES)]
xi.XInputGetCapabilities.restype = wintypes.DWORD
xi.XInputGetBatteryInformation.argtypes = [wintypes.DWORD, ctypes.c_ubyte, ctypes.POINTER(XINPUT_BATTERY_INFORMATION)]
xi.XInputGetBatteryInformation.restype = wintypes.DWORD


def counter(g):
    """Returns the board's counter from a gamepad state, or None if the state holds anything else."""
    x, y = g.sThumbLX + 2048, g.sThumbLY + 2048
    if not (0 <= x < 4096 and 0 <= y < 4096):
        return None
    if g.wButtons or g.bLeftTrigger or g.bRightTrigger or g.sThumbRX or g.sThumbRY:
        return None
    return (y << 12) | x


def find_pad(wait):
    """Returns the user index whose counter advances, and the indexes that answered."""
    st = XINPUT_STATE()
    end = time.perf_counter() + wait
    while True:
        seen = {}
        for i in range(4):
            if xi.XInputGetState(i, ctypes.byref(st)) == ERROR_SUCCESS:
                seen[i] = counter(st.Gamepad)
        time.sleep(0.1)
        for i, c in seen.items():
            if c is not None and xi.XInputGetState(i, ctypes.byref(st)) == ERROR_SUCCESS:
                later = counter(st.Gamepad)
                if later is not None and later != c:
                    return i, sorted(seen)
        if time.perf_counter() >= end:
            return None, sorted(seen)
        time.sleep(0.2)


def main():
    args = sys.argv[1:]
    rumble = "--rumble" in args
    args = [a for a in args if a != "--rumble"]
    wait = 0.0
    if "--wait" in args:
        k = args.index("--wait")
        wait = float(args[k + 1])
        del args[k:k + 2]
    secs = float(args[0]) if args else 10.0

    idx, answered = find_pad(wait)
    print("user indexes that answered: %s" % answered)
    if idx is None:
        print("no pad with an advancing counter")
        sys.exit(1)
    caps = XINPUT_CAPABILITIES()
    r = xi.XInputGetCapabilities(idx, 0, ctypes.byref(caps))
    g = caps.Gamepad
    print("pad at user index %d. capabilities: result %d, type %d, subtype %d, flags 0x%04x, buttons 0x%04x, "
          "triggers %d %d, sticks %d %d %d %d, motors 0x%04x 0x%04x"
          % (idx, r, caps.Type, caps.SubType, caps.Flags, g.wButtons, g.bLeftTrigger, g.bRightTrigger,
             g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY,
             caps.Vibration.wLeftMotorSpeed, caps.Vibration.wRightMotorSpeed))
    bat = XINPUT_BATTERY_INFORMATION()
    r = xi.XInputGetBatteryInformation(idx, 0, ctypes.byref(bat))
    print("battery: result %d, type %d, level %d" % (r, bat.BatteryType, bat.BatteryLevel))

    st = XINPUT_STATE()
    ref = ctypes.byref(st)
    get = xi.XInputGetState
    get(idx, ref)
    first_packet = last_packet = st.dwPacketNumber
    first_count = last_count = counter(st.Gamepad)
    print("first state: packet %d, left stick %d %d, counter %s"
          % (st.dwPacketNumber, st.Gamepad.sThumbLX, st.Gamepad.sThumbLY, first_count))

    start = time.perf_counter()
    window, end = start, start + secs
    polls = changes = advance = jumps = largest = odd = errors = 0
    total = dict(polls=0, changes=0, advance=0, jumps=0, odd=0, errors=0)
    total_largest = 0
    while True:
        r = get(idx, ref)
        now = time.perf_counter()
        polls += 1
        if r != ERROR_SUCCESS:
            errors += 1
        elif st.dwPacketNumber != last_packet:
            changes += 1
            last_packet = st.dwPacketNumber
            c = counter(st.Gamepad)
            if c is None or last_count is None:
                odd += 1
            else:
                step = (c - last_count) & 0xFFFFFF
                advance += step
                jumps += step > 1
                largest = max(largest, step)
            if c is not None:
                last_count = c
        if now - window >= 1.0 or now >= end:
            print("%.3f polls=%d changes=%d reports=%d steps_over_one=%d largest_step=%d odd=%d errors=%d"
                  % (now - start, polls, changes, advance, jumps, largest, odd, errors))
            for k, v in (("polls", polls), ("changes", changes), ("advance", advance), ("jumps", jumps),
                         ("odd", odd), ("errors", errors)):
                total[k] += v
            total_largest = max(total_largest, largest)
            polls = changes = advance = jumps = largest = odd = errors = 0
            window = now
            if now >= end:
                break
    elapsed = now - start
    print("total: %d polls, %d packet changes, %d reports by the counter in %.3f s, %.1f reports a second, "
          "%d steps over one, largest step %d, %d states without the counter, %d errors"
          % (total["polls"], total["changes"], total["advance"], elapsed, total["advance"] / elapsed,
             total["jumps"], total_largest, total["odd"], total["errors"]))
    if first_count is not None and last_count is not None:
        print("over the run: packet number advanced %d, counter advanced %d"
              % ((last_packet - first_packet) & 0xFFFFFFFF, (last_count - first_count) & 0xFFFFFF))

    if rumble:
        for left, right, hold in ((0x4000, 0xC000, 0.5), (0, 0, 0.2)):
            v = XINPUT_VIBRATION(left, right)
            r = xi.XInputSetState(idx, ctypes.byref(v))
            print("%.3f motors set to 0x%04x 0x%04x: result %d" % (time.perf_counter() - start, left, right, r))
            time.sleep(hold)


if __name__ == "__main__":
    main()
