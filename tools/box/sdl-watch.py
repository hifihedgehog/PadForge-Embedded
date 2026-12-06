"""Watches a pad on a PC the way PadForge reads it: through the SDL3
library PadForge ships, with the hints PadForge sets before SDL_Init
(PadForge.App/Common/Input/InputManager.cs).

Usage: python -I -B sdl-watch.py VID:PID SECONDS [--wait SECONDS] [--dll PATH] [--rumble]

VID:PID is in hex, as 057e:2009, or the word new for any pad. The program
notes the pads SDL lists at start, then waits up to --wait seconds (30 by
default) for a new pad with those IDs, so start it before the board presents
the identity. It prints the pad's name, type, IDs, serial, path and sensors,
then counts SDL's axis and button events for SECONDS: per axis the number of
changes, the distinct values and the range, per button the number of
presses. padsend.py on the board steps left X through 16 values and toggles
the south button with each reading, so a working chain shows 16 distinct
left X values, or fewer where the profile's resolution merges some, and
south presses for about half the readings the host read. With --rumble it
then sets the motors to 0x4000 and 0xc000 for half a second, and the feed's
log on the board shows the motor message the identity passed on.

SDL3.dll and libusb-1.0.dll are copied to a temporary folder before SDL3.dll
is loaded, so the copies in the PadForge tree are never held open.
"""
import ctypes
import os
import shutil
import sys
import tempfile
import time

DEFAULT_DLL = r"PadForge.App\Resources\SDL3\x64\SDL3.dll"
SDL_INIT_GAMEPAD = 0x2000
AXIS_MOTION, BUTTON_DOWN, BUTTON_UP, ADDED, REMOVED = 0x650, 0x651, 0x652, 0x653, 0x654
SDL_SENSOR_ACCEL, SDL_SENSOR_GYRO = 1, 2
TYPES = {0: "unknown", 1: "standard", 2: "Xbox 360", 3: "Xbox One", 4: "PS3", 5: "PS4", 6: "PS5",
         7: "Switch Pro", 8: "Joy-Con left", 9: "Joy-Con right", 10: "Joy-Con pair", 11: "GameCube"}
CONNECTION = {-1: "invalid", 0: "unknown", 1: "wired", 2: "wireless"}
AXES = ["left x", "left y", "right x", "right y", "left trigger", "right trigger"]
BUTTONS = ["south", "east", "west", "north", "back", "guide", "start", "left stick", "right stick",
           "left shoulder", "right shoulder", "dpad up", "dpad down", "dpad left", "dpad right", "misc1",
           "right paddle1", "left paddle1", "right paddle2", "left paddle2", "touchpad", "misc2", "misc3",
           "misc4", "misc5", "misc6"]
# The hints PadForge sets before SDL_Init that bear on which driver opens a
# pad (InputManager.cs, HidapiIgnoreDevices, JoystickBlacklistDevices and
# the SDL_SetHint calls beside them).
HINTS = [
    (b"SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", b"1"),
    (b"SDL_XINPUT_ENABLED", b"1"),
    (b"SDL_HIDAPI_IGNORE_DEVICES", b"0x146b/0x0603"),
    (b"SDL_JOYSTICK_BLACKLIST_DEVICES", b"0x054c/0x03d5,0x054c/0x0c5e,0x054c/0x042f"),
    (b"SDL_JOYSTICK_HIDAPI_SWITCH2", b"1"),
    (b"SDL_JOYSTICK_HIDAPI_SWITCH_SHAPED_RUMBLE", b"1"),
]


def load_sdl(dll):
    folder = tempfile.mkdtemp(prefix="sdl-watch-")
    for name in ("SDL3.dll", "libusb-1.0.dll"):
        source = os.path.join(os.path.dirname(dll), name)
        if os.path.exists(source):
            shutil.copyfile(source, os.path.join(folder, name))
    os.add_dll_directory(folder)
    sdl = ctypes.CDLL(os.path.join(folder, "SDL3.dll"))
    sig = {
        "SDL_GetError": (ctypes.c_char_p, []),
        "SDL_SetHint": (ctypes.c_bool, [ctypes.c_char_p, ctypes.c_char_p]),
        "SDL_Init": (ctypes.c_bool, [ctypes.c_uint32]),
        "SDL_Quit": (None, []),
        "SDL_GetVersion": (ctypes.c_int, []),
        "SDL_PollEvent": (ctypes.c_bool, [ctypes.c_void_p]),
        "SDL_GetGamepads": (ctypes.POINTER(ctypes.c_uint32), [ctypes.POINTER(ctypes.c_int)]),
        "SDL_free": (None, [ctypes.c_void_p]),
        "SDL_GetGamepadVendorForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_GetGamepadProductForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_OpenGamepad": (ctypes.c_void_p, [ctypes.c_uint32]),
        "SDL_CloseGamepad": (None, [ctypes.c_void_p]),
        "SDL_GetGamepadName": (ctypes.c_char_p, [ctypes.c_void_p]),
        "SDL_GetGamepadPath": (ctypes.c_char_p, [ctypes.c_void_p]),
        "SDL_GetGamepadType": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_GetGamepadVendor": (ctypes.c_ushort, [ctypes.c_void_p]),
        "SDL_GetGamepadProduct": (ctypes.c_ushort, [ctypes.c_void_p]),
        "SDL_GetGamepadSerial": (ctypes.c_char_p, [ctypes.c_void_p]),
        "SDL_GetGamepadConnectionState": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_GamepadHasSensor": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_int]),
        "SDL_RumbleGamepad": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_ushort, ctypes.c_ushort, ctypes.c_uint32]),
    }
    for name, (res, args) in sig.items():
        fn = getattr(sdl, name)
        fn.restype, fn.argtypes = res, args
    return sdl


def text(b):
    return b.decode("utf-8", "replace") if b else None


def pump(sdl, event):
    while sdl.SDL_PollEvent(event):
        pass


def listed(sdl):
    count = ctypes.c_int(0)
    ids = sdl.SDL_GetGamepads(ctypes.byref(count))
    found = [ids[i] for i in range(count.value)]
    if ids:
        sdl.SDL_free(ids)
    return found


def main():
    args = sys.argv[1:]
    wait, dll, rumble = 30.0, DEFAULT_DLL, False
    if "--rumble" in args:
        args.remove("--rumble")
        rumble = True
    for flag in ("--wait", "--dll"):
        if flag in args:
            k = args.index(flag)
            value = args[k + 1]
            del args[k:k + 2]
            if flag == "--wait":
                wait = float(value)
            else:
                dll = value
    if len(args) != 2:
        sys.exit(__doc__)
    want = None if args[0] == "new" else tuple(int(x, 16) for x in args[0].split(":"))
    secs = float(args[1])
    sdl = load_sdl(dll)
    for name, value in HINTS:
        sdl.SDL_SetHint(name, value)
    v = sdl.SDL_GetVersion()
    if not sdl.SDL_Init(SDL_INIT_GAMEPAD):
        sys.exit("SDL_Init failed: %s" % text(sdl.SDL_GetError()))
    event = (ctypes.c_ubyte * 128)()
    settle = time.perf_counter() + 0.5
    while time.perf_counter() < settle:
        pump(sdl, event)
        time.sleep(0.02)
    before = set(listed(sdl))
    print("SDL %d.%d.%d, %d pads listed at start, waiting %.0f s for a new pad %s"
          % (v // 1000000, v // 1000 % 1000, v % 1000, len(before), wait,
             "%04X:%04X" % want if want else "with any IDs"), flush=True)
    pad, pad_id, t0 = None, None, time.perf_counter()
    refused = None
    end = t0 + wait
    while pad is None and time.perf_counter() < end:
        pump(sdl, event)
        for j in listed(sdl):
            if j in before:
                continue
            ids = (sdl.SDL_GetGamepadVendorForID(j), sdl.SDL_GetGamepadProductForID(j))
            if want and ids != want:
                continue
            pad, pad_id = sdl.SDL_OpenGamepad(j), j
            if not pad and refused is None:
                # SDL lists a pad its driver may still refuse to open.
                refused = (time.perf_counter() - t0, ids, text(sdl.SDL_GetError()))
            break
        if pad is None:
            time.sleep(0.05)
    if not pad:
        if refused:
            print("a new pad %04x:%04x was listed %.1f s after start, and SDL would not open it: %s"
                  % (refused[1][0], refused[1][1], refused[0], refused[2]))
        else:
            print("no new pad was listed")
        sdl.SDL_Quit()
        sys.exit(1)
    t = sdl.SDL_GetGamepadType(pad)
    c = sdl.SDL_GetGamepadConnectionState(pad)
    print("opened %.1f s after start: name %r, type %d (%s), %04x:%04x, serial %r, connection %s, gyro %s, accelerometer %s"
          % (time.perf_counter() - t0, text(sdl.SDL_GetGamepadName(pad)), t, TYPES.get(t, "?"),
             sdl.SDL_GetGamepadVendor(pad), sdl.SDL_GetGamepadProduct(pad), text(sdl.SDL_GetGamepadSerial(pad)),
             CONNECTION.get(c, "?"), sdl.SDL_GamepadHasSensor(pad, SDL_SENSOR_GYRO),
             sdl.SDL_GamepadHasSensor(pad, SDL_SENSOR_ACCEL)))
    print("path %r" % text(sdl.SDL_GetGamepadPath(pad)), flush=True)

    changes = [0] * len(AXES)
    values = [set() for _ in AXES]
    presses = [0] * len(BUTTONS)
    removed = False
    start = time.perf_counter()
    while time.perf_counter() < start + secs and not removed:
        while sdl.SDL_PollEvent(event):
            etype = int.from_bytes(bytes(event[0:4]), "little")
            which = int.from_bytes(bytes(event[16:20]), "little")
            if which != pad_id:
                continue
            if etype == AXIS_MOTION:
                axis = event[20]
                if axis < len(AXES):
                    changes[axis] += 1
                    values[axis].add(int.from_bytes(bytes(event[24:26]), "little", signed=True))
            elif etype == BUTTON_DOWN and event[20] < len(BUTTONS):
                presses[event[20]] += 1
            elif etype == REMOVED:
                removed = True
        time.sleep(0.001)
    print("over %.1f s%s:" % (time.perf_counter() - start, ", until the pad was removed" if removed else ""))
    for k, name in enumerate(AXES):
        if changes[k]:
            print("  %s: %d changes, %d distinct values from %d to %d"
                  % (name, changes[k], len(values[k]), min(values[k]), max(values[k])))
    for k, name in enumerate(BUTTONS):
        if presses[k]:
            print("  %s: %d presses" % (name, presses[k]))
    if not any(changes) and not any(presses):
        print("  no axis or button events")
    if rumble and not removed:
        r = sdl.SDL_RumbleGamepad(pad, 0x4000, 0xC000, 500)
        print("motors set to 0x4000 0xc000 for 500 ms: %s" % r)
        settle = time.perf_counter() + 0.8
        while time.perf_counter() < settle:
            pump(sdl, event)
            time.sleep(0.01)
    sdl.SDL_CloseGamepad(pad)
    sdl.SDL_Quit()


if __name__ == "__main__":
    main()
