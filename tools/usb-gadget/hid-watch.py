"""Reads the raw input reports of the first HID interface with a
vendor and product ID through SDL's HID calls, for a set time, and counts
them by report ID and length. For each byte offset it counts how many times
the byte changed, and prints the offsets that changed with their distinct
values (up to eight). Prints no name, serial or path.

Usage: python -I -B hid-watch.py VID PID SECONDS [--wait S]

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


class HidDeviceInfo(ctypes.Structure):
    pass


HidDeviceInfo._fields_ = [
    ("path", ctypes.c_char_p), ("vendor_id", ctypes.c_ushort), ("product_id", ctypes.c_ushort),
    ("serial_number", ctypes.c_wchar_p), ("release_number", ctypes.c_ushort),
    ("manufacturer_string", ctypes.c_wchar_p), ("product_string", ctypes.c_wchar_p),
    ("usage_page", ctypes.c_ushort), ("usage", ctypes.c_ushort), ("interface_number", ctypes.c_int),
    ("interface_class", ctypes.c_int), ("interface_subclass", ctypes.c_int), ("interface_protocol", ctypes.c_int),
    ("bus_type", ctypes.c_int), ("next", ctypes.POINTER(HidDeviceInfo))]


def load():
    if not os.path.isfile(DLL):
        sys.exit("set SDL3_DLL to the SDL3.dll PadForge ships")
    folder = tempfile.mkdtemp(prefix="hid-watch-")
    copy = os.path.join(folder, "SDL3.dll")
    shutil.copyfile(DLL, copy)
    sdl = ctypes.CDLL(copy)
    sig = {
        "SDL_hid_init": (ctypes.c_int, []),
        "SDL_hid_exit": (ctypes.c_int, []),
        "SDL_hid_enumerate": (ctypes.POINTER(HidDeviceInfo), [ctypes.c_ushort, ctypes.c_ushort]),
        "SDL_hid_free_enumeration": (None, [ctypes.POINTER(HidDeviceInfo)]),
        "SDL_hid_open_path": (ctypes.c_void_p, [ctypes.c_char_p]),
        "SDL_hid_close": (ctypes.c_int, [ctypes.c_void_p]),
        "SDL_hid_read_timeout": (ctypes.c_int, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int]),
    }
    for name, (res, args) in sig.items():
        fn = getattr(sdl, name)
        fn.restype, fn.argtypes = res, args
    return sdl


def main():
    args = sys.argv[1:]
    vid, pid, secs = int(args[0], 16), int(args[1], 16), float(args[2])
    wait = float(args[args.index("--wait") + 1]) if "--wait" in args else 30.0
    sdl = load()
    sdl.SDL_hid_init()
    end = time.perf_counter() + wait
    path = None
    while path is None and time.perf_counter() < end:
        head = sdl.SDL_hid_enumerate(vid, pid)
        node = head
        while node:
            d = node.contents
            print("interface %d: usage page 0x%04x, usage 0x%04x" % (d.interface_number, d.usage_page, d.usage))
            if path is None and d.usage_page == 1:
                path = d.path
            node = d.next
        sdl.SDL_hid_free_enumeration(head)
        if path is None:
            time.sleep(0.25)
    if path is None:
        print("no HID interface with %04x:%04x" % (vid, pid))
        return
    dev = sdl.SDL_hid_open_path(path)
    if not dev:
        print("open failed")
        return
    buf = (ctypes.c_ubyte * 512)()
    kinds, changes, values, last = {}, {}, {}, None
    errors = 0
    start = time.perf_counter()
    while time.perf_counter() - start < secs:
        n = sdl.SDL_hid_read_timeout(dev, buf, 512, 100)
        if n < 0:
            errors += 1
            continue
        if n == 0:
            continue
        data = bytes(buf[:n])
        key = (data[0], n)
        kinds[key] = kinds.get(key, 0) + 1
        if last is not None and len(last) == n and last[0] == data[0]:
            for i in range(n):
                if data[i] != last[i]:
                    changes[i] = changes.get(i, 0) + 1
                    values.setdefault(i, set()).add(data[i])
        last = data
    sdl.SDL_hid_close(dev)
    sdl.SDL_hid_exit()
    print("reports in %.0f s: %s, read errors %d" % (secs, ", ".join("id 0x%02x len %d: %d" % (k[0], k[1], v) for k, v in sorted(kinds.items())), errors))
    for i in sorted(changes):
        vs = sorted(values[i])
        print("byte %d changed %d times, values %s%s" % (i, changes[i], " ".join("%02x" % v for v in vs[:8]), " ..." if len(vs) > 8 else ""))
    if last is not None:
        print("last report: " + last[:16].hex(" "))


main()
