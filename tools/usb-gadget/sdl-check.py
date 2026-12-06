"""Reads the board's controller the way PadForge reads it: through the SDL3
library PadForge ships, with the hints PadForge sets.

Usage: python -I -B sdl-check.py PERSONAFILE SECONDS [--wait SECONDS] [--dll PATH]

The persona file gives the vendor and product IDs, the input report's length,
the offset of the test report counter (persona.py --count-bytes) and, when
the profile has one, the offset and rate of the sensor clock.

Part one uses SDL's HID calls, the layer SDL's PS5 driver reads through. It
lists every HID interface with those IDs and reads the feature reports that
driver reads when it opens a wired pad, with its buffer sizes
(SDL_hidapi_ps5.c, HIDAPI_DriverPS5_InitDevice and the sensor setup): 0x09
with 128 bytes, 0x20 and 0x05 with 64. It prints the length each read
returned. Then it reads input reports for SECONDS and counts them by the
counter, which goes up by one in every report the board writes. When the
persona has a sensor clock, it also checks the steps between clock values.
The board takes the clock value as it writes each report, so a large clock
step with no counter gap means the board wrote a report late, not that one
was lost.

Part two uses SDL's gamepad API, the calls PadForge makes. It opens the pad
and prints the name, type, IDs, firmware version, serial, path, connection,
power, touchpads and sensors. It turns the gyro and accelerometer on, reads
and discards events for a quarter second, then counts the events for SECONDS
and checks the steps between sensor timestamps. It reads the power state
again, since SDL reports the battery only once enhanced mode is on. Then it
sets the motors to 0x4000 and 0xc000 for half a second and the lightbar to
12 34 56, so the board's log shows the output reports SDL sent.

SDL3.dll is copied to a temporary folder before it is loaded, so the copy in
the PadForge tree is never held open.
"""
import ctypes
import os
import shutil
import sys
import tempfile
import time

DEFAULT_DLL = r"PadForge.App\Resources\SDL3\x64\SDL3.dll"
SDL_INIT_GAMEPAD = 0x2000
SDL_EVENT_GAMEPAD_ADDED = 0x653
SDL_EVENT_GAMEPAD_SENSOR_UPDATE = 0x659
SDL_SENSOR_ACCEL, SDL_SENSOR_GYRO = 1, 2
TYPES = {0: "unknown", 1: "standard", 2: "Xbox 360", 3: "Xbox One", 4: "PS3", 5: "PS4", 6: "PS5",
         7: "Switch Pro", 8: "Joy-Con left", 9: "Joy-Con right", 10: "Joy-Con pair", 11: "GameCube"}
POWER = {-1: "error", 0: "unknown", 1: "on battery", 2: "no battery", 3: "charging", 4: "charged"}
CONNECTION = {-1: "invalid", 0: "unknown", 1: "wired", 2: "wireless"}


class HidDeviceInfo(ctypes.Structure):
    pass


HidDeviceInfo._fields_ = [
    ("path", ctypes.c_char_p), ("vendor_id", ctypes.c_ushort), ("product_id", ctypes.c_ushort),
    ("serial_number", ctypes.c_wchar_p), ("release_number", ctypes.c_ushort),
    ("manufacturer_string", ctypes.c_wchar_p), ("product_string", ctypes.c_wchar_p),
    ("usage_page", ctypes.c_ushort), ("usage", ctypes.c_ushort), ("interface_number", ctypes.c_int),
    ("interface_class", ctypes.c_int), ("interface_subclass", ctypes.c_int), ("interface_protocol", ctypes.c_int),
    ("bus_type", ctypes.c_int), ("next", ctypes.POINTER(HidDeviceInfo))]


def read_persona(path):
    vid = pid = length = offset = clock = None
    with open(path, encoding="ascii") as f:
        for line in f:
            w = line.split()
            if not w or w[0].startswith("#"):
                continue
            if w[0] == "identity":
                vid, pid = int(w[1], 16), int(w[2], 16)
            elif w[0] == "input":
                length = len(w) - 4
            elif w[0] == "counter" and w[2] == "count":
                offset = int(w[3])
            elif w[0] == "counter" and w[2] == "clock":
                clock = (int(w[3]), int(w[5]))
    if None in (vid, pid, length, offset):
        sys.exit("the persona file lacks identity, input or a count counter")
    return vid, pid, length, offset, clock


def load_sdl(dll):
    folder = tempfile.mkdtemp(prefix="sdl-check-")
    copy = os.path.join(folder, "SDL3.dll")
    shutil.copyfile(dll, copy)
    sdl = ctypes.CDLL(copy)
    sig = {
        "SDL_GetError": (ctypes.c_char_p, []),
        "SDL_SetHint": (ctypes.c_bool, [ctypes.c_char_p, ctypes.c_char_p]),
        "SDL_Init": (ctypes.c_bool, [ctypes.c_uint32]),
        "SDL_Quit": (None, []),
        "SDL_GetVersion": (ctypes.c_int, []),
        "SDL_hid_init": (ctypes.c_int, []),
        "SDL_hid_exit": (ctypes.c_int, []),
        "SDL_hid_enumerate": (ctypes.POINTER(HidDeviceInfo), [ctypes.c_ushort, ctypes.c_ushort]),
        "SDL_hid_free_enumeration": (None, [ctypes.POINTER(HidDeviceInfo)]),
        "SDL_hid_open_path": (ctypes.c_void_p, [ctypes.c_char_p]),
        "SDL_hid_close": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_hid_read_timeout": (ctypes.c_int, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int]),
        "SDL_hid_get_feature_report": (ctypes.c_int, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]),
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
        "SDL_GetGamepadFirmwareVersion": (ctypes.c_ushort, [ctypes.c_void_p]),
        "SDL_GetGamepadSerial": (ctypes.c_char_p, [ctypes.c_void_p]),
        "SDL_GetGamepadConnectionState": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_GetGamepadPowerInfo": (ctypes.c_int, [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int)]),
        "SDL_GetNumGamepadTouchpads": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_GamepadHasSensor": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_int]),
        "SDL_SetGamepadSensorEnabled": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_int, ctypes.c_bool]),
        "SDL_RumbleGamepad": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_ushort, ctypes.c_ushort, ctypes.c_uint32]),
        "SDL_SetGamepadLED": (ctypes.c_bool, [ctypes.c_void_p, ctypes.c_ubyte, ctypes.c_ubyte, ctypes.c_ubyte]),
    }
    for name, (res, args) in sig.items():
        fn = getattr(sdl, name)
        fn.restype, fn.argtypes = res, args
    return sdl


def text(b):
    return b.decode("utf-8", "replace") if b else None


def step_report(label, steps, unit_us):
    if not steps:
        return
    ordered = sorted(steps)
    median = ordered[len(ordered) // 2]
    big = [(i, s) for i, s in enumerate(steps) if s > 1.5 * median]
    print("%s steps: median %.1f us, min %.1f us, max %.1f us, %d over 1.5 times the median"
          % (label, median * unit_us, ordered[0] * unit_us, ordered[-1] * unit_us, len(big)))
    if big:
        print("%s steps over 1.5 times the median, as step number:microseconds (first 30): %s"
              % (label, " ".join("%d:%.1f" % (i + 1, s * unit_us) for i, s in big[:30])))


def raw_part(sdl, vid, pid, length, offset, clock, secs, wait):
    if sdl.SDL_hid_init() != 0:
        print("SDL_hid_init failed: %s" % text(sdl.SDL_GetError()))
        return False
    end = time.perf_counter() + wait
    paths = []
    while True:
        head = sdl.SDL_hid_enumerate(vid, pid)
        node, paths = head, []
        while node:
            d = node.contents
            print("hid interface %d: usage page 0x%04x, usage 0x%04x, release 0x%04x, product %r, serial %r, bus %d"
                  % (d.interface_number, d.usage_page, d.usage, d.release_number, d.product_string,
                     d.serial_number, d.bus_type))
            paths.append(d.path)
            node = d.next
        sdl.SDL_hid_free_enumeration(head)
        if paths or time.perf_counter() >= end:
            break
        time.sleep(0.25)
    if not paths:
        print("no HID interface with %04X:%04X" % (vid, pid))
        sdl.SDL_hid_exit()
        return False
    dev = sdl.SDL_hid_open_path(paths[0])
    if not dev:
        print("SDL_hid_open_path failed: %s" % text(sdl.SDL_GetError()))
        sdl.SDL_hid_exit()
        return False
    buf = (ctypes.c_ubyte * 256)()
    for rid, size in ((0x09, 128), (0x20, 64), (0x05, 64)):
        ctypes.memset(buf, 0, 256)
        buf[0] = rid
        n = sdl.SDL_hid_get_feature_report(dev, buf, size)
        print("feature 0x%02x, %d-byte buffer: returned %d%s" % (rid, size, n,
              ": " + bytes(buf[:max(n, 0)]).hex(" ") if n > 0 else ", " + str(text(sdl.SDL_GetError()))))

    start = time.perf_counter()
    window, stop_at = start, start + secs
    reads = advance = jumps = largest = odd = errors = 0
    total = dict(reads=0, advance=0, jumps=0, odd=0, errors=0)
    total_largest, first, last, lengths = 0, None, None, {}
    clock_last, clock_steps = None, []
    while True:
        n = sdl.SDL_hid_read_timeout(dev, buf, length, 100)
        now = time.perf_counter()
        if n < 0:
            errors += 1
        elif n > 0:
            reads += 1
            lengths[n] = lengths.get(n, 0) + 1
            if n >= offset + 4:
                c = buf[offset] | buf[offset + 1] << 8 | buf[offset + 2] << 16 | buf[offset + 3] << 24
                if first is None:
                    first = c
                if last is not None:
                    step = (c - last) & 0xFFFFFFFF
                    advance += step
                    jumps += step > 1
                    largest = max(largest, step)
                last = c
                if clock and n >= clock[0] + 4:
                    k = clock[0]
                    t = buf[k] | buf[k + 1] << 8 | buf[k + 2] << 16 | buf[k + 3] << 24
                    if clock_last is not None:
                        clock_steps.append((t - clock_last) & 0xFFFFFFFF)
                    clock_last = t
            else:
                odd += 1
        if now - window >= 1.0 or now >= stop_at:
            print("%.3f reads=%d reports=%d steps_over_one=%d largest_step=%d odd=%d errors=%d"
                  % (now - start, reads, advance, jumps, largest, odd, errors))
            for k, v in (("reads", reads), ("advance", advance), ("jumps", jumps), ("odd", odd), ("errors", errors)):
                total[k] += v
            total_largest = max(total_largest, largest)
            reads = advance = jumps = largest = odd = errors = 0
            window = now
            if now >= stop_at:
                break
    elapsed = now - start
    print("total: %d reads, %d reports by the counter in %.3f s, %.1f reports a second, %d steps over one, "
          "largest step %d, %d short reads, %d errors, read lengths %s"
          % (total["reads"], total["advance"], elapsed, total["advance"] / elapsed, total["jumps"], total_largest,
             total["odd"], total["errors"], lengths))
    if first is not None:
        print("over the run: counter advanced %d" % ((last - first) & 0xFFFFFFFF))
    if clock:
        step_report("clock", clock_steps, 1e6 / clock[1])
    sdl.SDL_hid_close(dev)
    sdl.SDL_hid_exit()
    return True


def gamepad_part(sdl, vid, pid, secs, wait):
    sdl.SDL_SetHint(b"SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", b"1")
    sdl.SDL_SetHint(b"SDL_XINPUT_ENABLED", b"1")
    t0 = time.perf_counter()
    if not sdl.SDL_Init(SDL_INIT_GAMEPAD):
        print("SDL_Init failed: %s" % text(sdl.SDL_GetError()))
        return
    print("SDL_Init took %.0f ms" % ((time.perf_counter() - t0) * 1000))
    event = (ctypes.c_ubyte * 128)()
    pad, end = None, time.perf_counter() + wait
    while pad is None and time.perf_counter() < end:
        while sdl.SDL_PollEvent(event):
            pass
        count = ctypes.c_int(0)
        ids = sdl.SDL_GetGamepads(ctypes.byref(count))
        for i in range(count.value):
            j = ids[i]
            if sdl.SDL_GetGamepadVendorForID(j) == vid and sdl.SDL_GetGamepadProductForID(j) == pid:
                pad = sdl.SDL_OpenGamepad(j)
                print("gamepad id %d opened %.0f ms after SDL_Init" % (j, (time.perf_counter() - t0) * 1000))
                break
        if ids:
            sdl.SDL_free(ids)
        if pad is None:
            time.sleep(0.05)
    if not pad:
        print("no gamepad with %04X:%04X: %s" % (vid, pid, text(sdl.SDL_GetError())))
        sdl.SDL_Quit()
        return
    pct = ctypes.c_int(-1)
    state = sdl.SDL_GetGamepadPowerInfo(pad, ctypes.byref(pct))
    t = sdl.SDL_GetGamepadType(pad)
    print("name %r, type %d (%s), %04x:%04x, firmware 0x%04x, serial %r"
          % (text(sdl.SDL_GetGamepadName(pad)), t, TYPES.get(t, "?"), sdl.SDL_GetGamepadVendor(pad),
             sdl.SDL_GetGamepadProduct(pad), sdl.SDL_GetGamepadFirmwareVersion(pad), text(sdl.SDL_GetGamepadSerial(pad))))
    c = sdl.SDL_GetGamepadConnectionState(pad)
    print("path %r, connection %d (%s), power %d (%s) at %d percent, touchpads %d, gyro %s, accelerometer %s"
          % (text(sdl.SDL_GetGamepadPath(pad)), c, CONNECTION.get(c, "?"), state, POWER.get(state, "?"), pct.value,
             sdl.SDL_GetNumGamepadTouchpads(pad), sdl.SDL_GamepadHasSensor(pad, SDL_SENSOR_GYRO),
             sdl.SDL_GamepadHasSensor(pad, SDL_SENSOR_ACCEL)))
    for s, name in ((SDL_SENSOR_GYRO, "gyro"), (SDL_SENSOR_ACCEL, "accelerometer")):
        if not sdl.SDL_SetGamepadSensorEnabled(pad, s, True):
            print("enabling the %s failed: %s" % (name, text(sdl.SDL_GetError())))
    # Windows keeps 64 input reports for SDL (hid.c, HidD_SetNumInputBuffers),
    # so reports that arrived while this program printed and turned the
    # sensors on can be dropped. Read and discard events for a quarter second
    # before the count starts.
    settle = time.perf_counter() + 0.25
    while time.perf_counter() < settle:
        while sdl.SDL_PollEvent(event):
            pass
        time.sleep(0.001)

    counts, stamps = {SDL_SENSOR_GYRO: 0, SDL_SENSOR_ACCEL: 0}, []
    start = time.perf_counter()
    stop_at, window, seen = start + secs, start, 0
    while True:
        while sdl.SDL_PollEvent(event):
            etype = int.from_bytes(bytes(event[0:4]), "little")
            if etype == SDL_EVENT_GAMEPAD_SENSOR_UPDATE:
                sensor = int.from_bytes(bytes(event[20:24]), "little", signed=True)
                if sensor in counts:
                    counts[sensor] += 1
                if sensor == SDL_SENSOR_GYRO:
                    stamps.append(int.from_bytes(bytes(event[40:48]), "little"))
        now = time.perf_counter()
        if now - window >= 1.0 or now >= stop_at:
            print("%.3f gyro events=%d accelerometer events=%d"
                  % (now - start, counts[SDL_SENSOR_GYRO] - seen, counts[SDL_SENSOR_ACCEL]))
            seen = counts[SDL_SENSOR_GYRO]
            window = now
            if now >= stop_at:
                break
        time.sleep(0.001)
    elapsed = now - start
    steps = [b - a for a, b in zip(stamps, stamps[1:])]
    if steps:
        print("sensors: %d gyro and %d accelerometer events in %.3f s, %.1f gyro events a second, "
              "gyro timestamps span %.3f s"
              % (counts[SDL_SENSOR_GYRO], counts[SDL_SENSOR_ACCEL], elapsed, counts[SDL_SENSOR_GYRO] / elapsed,
                 (stamps[-1] - stamps[0]) / 1e9))
        step_report("sensor timestamp", steps, 1e-3)
    else:
        print("sensors: no gyro events")
    # SDL's PS5 driver reports the battery only once enhanced mode is
    # available (SDL_hidapi_ps5.c, HIDAPI_DriverPS5_SetEnhancedModeAvailable
    # sets report_battery, and HIDAPI_DriverPS5_SetEnhancedMode calls it).
    # Turning the sensors on turns enhanced mode on, so the power state read at
    # open is read again here.
    state = sdl.SDL_GetGamepadPowerInfo(pad, ctypes.byref(pct))
    print("power after the sensor window: %d (%s) at %d percent" % (state, POWER.get(state, "?"), pct.value))
    r = sdl.SDL_RumbleGamepad(pad, 0x4000, 0xC000, 500)
    print("%.3f motors set to 0x4000 0xc000 for 500 ms: %s" % (time.perf_counter() - start, r))
    r = sdl.SDL_SetGamepadLED(pad, 0x12, 0x34, 0x56)
    print("%.3f lightbar set to 12 34 56: %s" % (time.perf_counter() - start, r))
    end = time.perf_counter() + 0.8
    while time.perf_counter() < end:
        while sdl.SDL_PollEvent(event):
            pass
        time.sleep(0.01)
    sdl.SDL_CloseGamepad(pad)
    sdl.SDL_Quit()


def main():
    args = sys.argv[1:]
    wait, dll = 20.0, DEFAULT_DLL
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
    vid, pid, length, offset, clock = read_persona(args[0])
    secs = float(args[1])
    sdl = load_sdl(dll)
    v = sdl.SDL_GetVersion()
    print("SDL %d.%d.%d from %s, looking for %04X:%04X, %d-byte reports, counter at byte %d, sensor clock %s"
          % (v // 1000000, v // 1000 % 1000, v % 1000, dll, vid, pid, length, offset,
             "at byte %d, %d ticks a second" % clock if clock else "none"))
    if raw_part(sdl, vid, pid, length, offset, clock, secs, wait):
        gamepad_part(sdl, vid, pid, secs, wait)


if __name__ == "__main__":
    main()
