"""Opens a gamepad SDL finds with a vendor ID, through the SDL3 library
PadForge ships with the hints PadForge sets, prints SDL's gamepad type and
the IDs, counts the South button's presses and releases for a set time, and
with --rumble-at sets the motors to 0x4000 and 0xc000 for one second at that
second. Prints no name, serial or path.

Usage: python -I -B sdl-watch.py VID SECONDS [--wait S] [--rumble-at S] [--count N]

SDL3_DLL in the environment names the SDL3.dll PadForge ships.

With --count N it waits for N pads with the vendor ID, counts each one's
presses, and rumbles pad k (in SDL's order) at S + 3k seconds, pad 0 at
0x4000 and 0xc000 and the next ones with the two strengths swapped in turn.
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
SDL_INIT_GAMEPAD = 0x2000
SDL_EVENT_GAMEPAD_BUTTON_DOWN = 0x651
SDL_EVENT_GAMEPAD_BUTTON_UP = 0x652
TYPES = {0: "unknown", 1: "standard", 2: "Xbox 360", 3: "Xbox One", 4: "PS3", 5: "PS4", 6: "PS5",
         7: "Switch Pro", 8: "Joy-Con left", 9: "Joy-Con right", 10: "Joy-Con pair", 11: "GameCube"}


def load():
    if not os.path.isfile(DLL):
        sys.exit("set SDL3_DLL to the SDL3.dll PadForge ships")
    folder = tempfile.mkdtemp(prefix="sdl-watch-")
    copy = os.path.join(folder, "SDL3.dll")
    shutil.copyfile(DLL, copy)
    sdl = ctypes.CDLL(copy)
    sig = {
        "SDL_GetError": (ctypes.c_char_p, []),
        "SDL_SetHint": (ctypes.c_bool, [ctypes.c_char_p, ctypes.c_char_p]),
        "SDL_Init": (ctypes.c_bool, [ctypes.c_uint32]),
        "SDL_Quit": (None, []),
        "SDL_PollEvent": (ctypes.c_bool, [ctypes.c_void_p]),
        "SDL_GetGamepads": (ctypes.POINTER(ctypes.c_uint32), [ctypes.POINTER(ctypes.c_int)]),
        "SDL_free": (None, [ctypes.c_void_p]),
        "SDL_GetGamepadVendorForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_GetGamepadProductForID": (ctypes.c_ushort, [ctypes.c_uint32]),
        "SDL_OpenGamepad": (ctypes.c_void_p, [ctypes.c_uint32]),
        "SDL_CloseGamepad": (None, [ctypes.c_void_p]),
        "SDL_GetGamepadType": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_GetGamepadID": (ctypes.c_uint32, [ctypes.c_void_p]),
        "SDL_RumbleGamepad": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_ushort, ctypes.c_ushort, ctypes.c_uint32]),
    }
    for name, (res, args) in sig.items():
        fn = getattr(sdl, name)
        fn.restype, fn.argtypes = res, args
    return sdl


def main():
    args = sys.argv[1:]
    vid = int(args[0], 16)
    secs = float(args[1])
    wait, rumble_at = 30.0, None
    if "--wait" in args:
        wait = float(args[args.index("--wait") + 1])
    if "--rumble-at" in args:
        rumble_at = float(args[args.index("--rumble-at") + 1])
    sdl = load()
    sdl.SDL_SetHint(b"SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", b"1")
    sdl.SDL_SetHint(b"SDL_XINPUT_ENABLED", b"1")
    if not sdl.SDL_Init(SDL_INIT_GAMEPAD):
        print("SDL_Init failed")
        return
    event = (ctypes.c_ubyte * 128)()
    want = int(args[args.index("--count") + 1]) if "--count" in args else 1
    pads, t0 = {}, time.perf_counter()
    failed = set()
    while len(pads) < want and time.perf_counter() - t0 < wait:
        while sdl.SDL_PollEvent(event):
            pass
        count = ctypes.c_int(0)
        ids = sdl.SDL_GetGamepads(ctypes.byref(count))
        listed = set(ids[i] for i in range(count.value))
        for j in [j for j in pads if j not in listed]:
            sdl.SDL_CloseGamepad(pads.pop(j))
            print("pad %d left %.1f s after SDL_Init" % (j, time.perf_counter() - t0))
        for i in range(count.value):
            j = ids[i]
            if j in pads or sdl.SDL_GetGamepadVendorForID(j) != vid:
                continue
            pad = sdl.SDL_OpenGamepad(j)
            pid = sdl.SDL_GetGamepadProductForID(j)
            if pad:
                pads[j] = pad
                print("opened %04x:%04x %.1f s after SDL_Init" % (vid, pid, time.perf_counter() - t0))
            elif j not in failed:
                failed.add(j)
                err = sdl.SDL_GetError()
                print("listed %04x:%04x %.1f s after SDL_Init, open failed: %s" % (
                    vid, pid, time.perf_counter() - t0, (err or b"").decode("ascii", "replace")))
        if ids:
            sdl.SDL_free(ids)
        if len(pads) < want:
            time.sleep(0.05)
    if not pads:
        print("no gamepad with vendor %04x in %.0f s" % (vid, wait))
        sdl.SDL_Quit()
        return
    order = sorted(pads)
    for k, j in enumerate(order):
        t = sdl.SDL_GetGamepadType(pads[j])
        print("pad %d: type %d (%s)" % (k, t, TYPES.get(t, "?")))
    downs = dict((j, 0) for j in order)
    ups = dict((j, 0) for j in order)
    rumbled = set()
    start = time.perf_counter()
    while time.perf_counter() - start < secs:
        while sdl.SDL_PollEvent(event):
            etype = int.from_bytes(bytes(event[0:4]), "little")
            if etype in (SDL_EVENT_GAMEPAD_BUTTON_DOWN, SDL_EVENT_GAMEPAD_BUTTON_UP):
                which = int.from_bytes(bytes(event[16:20]), "little")
                button = event[20]
                if which in downs and button == 0:
                    if etype == SDL_EVENT_GAMEPAD_BUTTON_DOWN:
                        downs[which] += 1
                    else:
                        ups[which] += 1
        if rumble_at is not None:
            for k, j in enumerate(order):
                if k not in rumbled and time.perf_counter() - start >= rumble_at + 3 * k:
                    lo, hi = (0x4000, 0xC000) if k % 2 == 0 else (0xC000, 0x4000)
                    ok = sdl.SDL_RumbleGamepad(pads[j], lo, hi, 1000)
                    print("%.1f s: pad %d motors 0x%04x 0x%04x for 1 s, result %s at %s" % (
                        time.perf_counter() - start, k, lo, hi, ok, time.strftime("%H:%M:%S")))
                    rumbled.add(k)
        time.sleep(0.001)
    for k, j in enumerate(order):
        print("pad %d South: %d presses, %d releases in %.0f s" % (k, downs[j], ups[j], secs))
    for j in order:
        sdl.SDL_CloseGamepad(pads[j])
    sdl.SDL_Quit()


main()
