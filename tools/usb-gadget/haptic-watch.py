"""Opens the first joystick SDL finds with a vendor and product ID,
through the SDL3 library PadForge ships, asks SDL whether it has force
feedback (on Windows, DirectInput's), and if so plays constant forces of a few
levels, each for a set time with a pause after it. Prints SDL's answers and
errors. Prints no name, serial or path.

Usage: python -I -B haptic-watch.py VID PID [--wait S] [--levels 6000,-4000] [--ms 600]

SDL3_DLL in the environment names the SDL3.dll PadForge ships.
"""
import ctypes
import os
import shutil
import sys
import tempfile
import time

# The SDL3.dll PadForge ships (PadForge.App/Resources/SDL3/x64), from the
# environment.
DLL = os.environ.get("SDL3_DLL", "")
SDL_INIT_JOYSTICK = 0x200
SDL_INIT_HAPTIC = 0x1000
SDL_HAPTIC_CONSTANT = 1 << 0
SDL_HAPTIC_CARTESIAN = 1
FEATURES = {0: "constant", 1: "sine", 2: "square", 3: "triangle", 4: "sawtoothup", 5: "sawtoothdown",
            6: "ramp", 7: "spring", 8: "damper", 9: "inertia", 10: "friction", 11: "leftright",
            16: "gain", 17: "autocenter", 18: "status", 19: "pause"}


class Direction(ctypes.Structure):
    _fields_ = [("type", ctypes.c_uint8), ("dir", ctypes.c_int32 * 3)]


class Constant(ctypes.Structure):
    _fields_ = [("type", ctypes.c_uint16), ("direction", Direction), ("length", ctypes.c_uint32),
                ("delay", ctypes.c_uint16), ("button", ctypes.c_uint16), ("interval", ctypes.c_uint16),
                ("level", ctypes.c_int16), ("attack_length", ctypes.c_uint16), ("attack_level", ctypes.c_uint16),
                ("fade_length", ctypes.c_uint16), ("fade_level", ctypes.c_uint16)]


class Effect(ctypes.Union):
    # The union's largest member is the custom effect, well under 128 bytes.
    _fields_ = [("type", ctypes.c_uint16), ("constant", Constant), ("pad", ctypes.c_ubyte * 128)]


def load():
    if not os.path.isfile(DLL):
        sys.exit("set SDL3_DLL to the SDL3.dll PadForge ships")
    folder = tempfile.mkdtemp(prefix="haptic-watch-")
    copy = os.path.join(folder, "SDL3.dll")
    shutil.copyfile(DLL, copy)
    sdl = ctypes.CDLL(copy)
    sig = {
        "SDL_GetError": (ctypes.c_char_p, []),
        "SDL_Init": (ctypes.c_bool, [ctypes.c_uint32]),
        "SDL_Quit": (None, []),
        "SDL_PumpEvents": (None, []),
        "SDL_GetJoysticks": (ctypes.POINTER(ctypes.c_uint32), [ctypes.POINTER(ctypes.c_int)]),
        "SDL_free": (None, [ctypes.c_void_p]),
        "SDL_GetJoystickVendorForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_GetJoystickProductForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_OpenJoystick": (ctypes.c_void_p, [ctypes.c_uint32]),
        "SDL_CloseJoystick": (None, [ctypes.c_void_p]),
        "SDL_IsJoystickHaptic": (ctypes.c_bool, [ctypes.c_void_p]),
        "SDL_OpenHapticFromJoystick": (ctypes.c_void_p, [ctypes.c_void_p]),
        "SDL_CloseHaptic": (None, [ctypes.c_void_p]),
        "SDL_GetHapticFeatures": (ctypes.c_uint32, [ctypes.c_void_p]),
        "SDL_GetNumHapticAxes": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_CreateHapticEffect": (ctypes.c_int, [ctypes.c_void_p, ctypes.POINTER(Effect)]),
        "SDL_RunHapticEffect": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_int, ctypes.c_uint32]),
        "SDL_DestroyHapticEffect": (None, [ctypes.c_void_p, ctypes.c_int]),
    }
    for name, (res, args) in sig.items():
        fn = getattr(sdl, name)
        fn.restype, fn.argtypes = res, args
    return sdl


def err(sdl):
    e = sdl.SDL_GetError()
    return (e or b"").decode("ascii", "replace")


def main():
    args = sys.argv[1:]
    vid, pid = int(args[0], 16), int(args[1], 16)
    wait, levels, ms = 30.0, [6000, -4000], 600
    if "--wait" in args:
        wait = float(args[args.index("--wait") + 1])
    if "--levels" in args:
        levels = [int(v) for v in args[args.index("--levels") + 1].split(",")]
    if "--ms" in args:
        ms = int(args[args.index("--ms") + 1])
    sdl = load()
    if not sdl.SDL_Init(SDL_INIT_JOYSTICK | SDL_INIT_HAPTIC):
        print("SDL_Init failed: " + err(sdl))
        return
    joy, t0 = None, time.perf_counter()
    while joy is None and time.perf_counter() - t0 < wait:
        sdl.SDL_PumpEvents()
        count = ctypes.c_int(0)
        ids = sdl.SDL_GetJoysticks(ctypes.byref(count))
        for i in range(count.value):
            j = ids[i]
            if sdl.SDL_GetJoystickVendorForID(j) == vid and sdl.SDL_GetJoystickProductForID(j) == pid:
                joy = sdl.SDL_OpenJoystick(j)
                print("joystick %04x:%04x %s %.1f s after SDL_Init" % (
                    vid, pid, "opened" if joy else "listed, open failed: " + err(sdl), time.perf_counter() - t0))
                break
        if ids:
            sdl.SDL_free(ids)
        if joy is None:
            time.sleep(0.05)
    if not joy:
        print("no joystick %04x:%04x in %.0f s" % (vid, pid, wait))
        sdl.SDL_Quit()
        return
    haptic_flag = sdl.SDL_IsJoystickHaptic(joy)
    print("SDL_IsJoystickHaptic: %s%s" % (haptic_flag, "" if haptic_flag else ", " + err(sdl)))
    if haptic_flag:
        h = sdl.SDL_OpenHapticFromJoystick(joy)
        if not h:
            print("SDL_OpenHapticFromJoystick failed: " + err(sdl))
        else:
            feats = sdl.SDL_GetHapticFeatures(h)
            names = [n for b, n in sorted(FEATURES.items()) if feats & (1 << b)]
            print("features 0x%08x: %s, axes %d" % (feats, " ".join(names), sdl.SDL_GetNumHapticAxes(h)))
            for level in levels:
                e = Effect()
                e.constant.type = SDL_HAPTIC_CONSTANT
                e.constant.direction.type = SDL_HAPTIC_CARTESIAN
                e.constant.direction.dir[0] = 1
                e.constant.length = ms
                e.constant.level = level
                eid = sdl.SDL_CreateHapticEffect(h, ctypes.byref(e))
                if eid < 0:
                    print("level %d: create failed: %s" % (level, err(sdl)))
                    continue
                ran = sdl.SDL_RunHapticEffect(h, eid, 1)
                print("level %d: effect %d, run %s%s at %s" % (
                    level, eid, ran, "" if ran else " (" + err(sdl) + ")", time.strftime("%H:%M:%S")))
                time.sleep(ms / 1000.0 + 0.8)
                sdl.SDL_DestroyHapticEffect(h, eid)
            sdl.SDL_CloseHaptic(h)
    sdl.SDL_CloseJoystick(joy)
    sdl.SDL_Quit()


if __name__ == "__main__":
    main()
