#!/usr/bin/env python3
"""Makes the key table in winshim.c: for each Linux key code, the scan code
Windows gives that key and the virtual-key code of the United States layout.

Every value is read from the reference clones, none is typed in here:

  linux-input   include/uapi/linux/input-event-codes.h   the KEY_ names
  wine          dlls/winewayland.drv/wayland_keyboard.c key2scan, Linux key
                                                         code to scan code
  wine          include/kbd.h                            the T, X and Y codes
                                                         of a type 4 keyboard
  wine          include/winuser.rh                       the VK_ values
  Windows-driver-samples
                input/layout/kbdus/kbdus.c               the United States
                                                         layout's scan code to
                                                         virtual-key tables
  linux-input   drivers/hid/hid-input.c                  hid_keyboard, USB
                                                         usage to Linux key
  SDL           src/events/scancodes_windows.h           Windows scan code to
                                                         SDL scancode
  SDL           include/SDL3/SDL_scancode.h              SDL scancodes, which
                                                         are the usages of USB
                                                         page 0x07 up to 0xE7
  reactos       sdk/lib/drivers/hidparser/api.c          KeyboardScanCodes, USB
                                                         usage to scan code,
                                                         used as a check

key2scan is the table, with one rule over it. A USB or Bluetooth keyboard
sends a usage of page 0x07, Linux turns it into a key code (hid_keyboard),
and Windows turns the same usage into a scan code. Where SDL's table gives
that usage a scan code and key2scan's is not among them, the key takes
Windows' scan code, and a key whose scan code the layout gives no virtual
key drops out, as it would on Windows. Pause is the exception: Windows sends
it as E1 1D 45, which SDL reads ahead of its table (SDL_windowsevents.c,
WIN_HandleRawKeyboardInput), and the table's E0 46 for it is Ctrl+Break.
key2scan's E1 1D is kept for it. ReactOS's table, where a row holds a scan
code and not the Linux key code it copies past usage 0x67, must agree.

  keymap.py --sdl DIR [--refs DIR]            prints the table
  keymap.py --sdl DIR [--refs DIR] --check F  exits 1 unless F holds the
                                              table as made
  keymap.py --sdl DIR [--refs DIR] --diff     lists the keys the rule moves
                                              off key2scan
"""
import argparse
import os
import re
import sys

# The Pause key's usage, which keeps key2scan's E1 1D (see the docstring).
PAUSE_USAGE = 0x48

KBDEXT, KBDMULTIVK, KBDSPECIAL, KBDNUMPAD = 0x100, 0x200, 0x400, 0x800
FLAG_NAMES = {"KBDEXT": KBDEXT, "KBDMULTIVK": KBDMULTIVK, "KBDSPECIAL": KBDSPECIAL, "KBDNUMPAD": KBDNUMPAD}


def read(refs, *parts):
    with open(os.path.join(refs, *parts), encoding="utf-8", errors="replace") as f:
        return f.read()


def linux_keys(refs):
    """KEY_ names to codes, from input-event-codes.h, aliases resolved."""
    text = read(refs, "linux-input", "include", "uapi", "linux", "input-event-codes.h")
    raw = dict(re.findall(r"^#define\s+((?:KEY|BTN)_\w+)\s+(\w+)", text, re.M))
    codes = {}

    def value(name, depth=0):
        if name in codes:
            return codes[name]
        v = raw.get(name)
        if v is None or depth > 8:
            return None
        if re.fullmatch(r"0x[0-9a-fA-F]+|\d+", v):
            n = int(v, 0)
        else:
            n = value(v, depth + 1)
        codes[name] = n
        return n

    for name in raw:
        value(name)
    names = {}
    for name, n in sorted(codes.items(), key=lambda kv: list(raw).index(kv[0])):
        if n is not None and name.startswith("KEY_") and n not in names:
            names[n] = name
    return {k: v for k, v in codes.items() if v is not None}, names


def key2scan_table(refs, keys):
    """key2scan as wayland_keyboard.c writes it: keys up to KEY_KPDOT are
    their own scan code, the switch names the rest, and any other key gets a
    made-up E1 code."""
    text = read(refs, "wine", "dlls", "winewayland.drv", "wayland_keyboard.c")
    body = re.search(r"static WORD key2scan\(UINT key\)\s*\{(.*?)\n\}", text, re.S).group(1)
    if "if (key <= KEY_KPDOT) return key;" not in body:
        sys.exit("key2scan's base rule changed")
    if "return 0x200 | (key & 0x7f);" not in body:
        sys.exit("key2scan's made-up rule changed")
    cases = {}
    for label, scan in re.findall(r"case\s+(\w+)\s*(?:/\*.*?\*/)?\s*:\s*return\s+(0x[0-9a-fA-F]+);", body):
        code = int(label) if label.isdigit() else keys[label]
        cases[code] = int(scan, 16)

    def key2scan(code):
        if code <= keys["KEY_KPDOT"]:
            return code
        if code in cases:
            return cases[code]
        return 0x200 | (code & 0x7F)

    return key2scan


def vk_values(refs):
    text = read(refs, "wine", "include", "winuser.rh")
    vks = {name: int(v, 16) for name, v in re.findall(r"^#define\s+(VK_\w+)\s+(0x[0-9a-fA-F]+)", text, re.M)}
    kbd = read(refs, "wine", "include", "kbd.h")
    for name, v in re.findall(r"^#define\s+(VK_\w+)\s+(0x[0-9a-fA-F]+)", kbd, re.M):
        vks.setdefault(name, int(v, 16))
    return vks


def layout_codes(refs, vks):
    """T, X and Y names to virtual-key codes, as kbd.h defines them for
    KBD_TYPE 4, its default."""
    text = read(refs, "wine", "include", "kbd.h")
    if not re.search(r"#ifndef KBD_TYPE\s*\n#define KBD_TYPE 4", text):
        sys.exit("kbd.h's default keyboard type changed")
    codes = {}
    for name, value in re.findall(r"^#define\s+([TXY][0-9A-F]{2})\s+(.+?)\s*$", text, re.M):
        m = re.fullmatch(r"'(.)'", value)
        if m:
            codes[name] = ord(m.group(1))
            continue
        m = re.fullmatch(r"_EQ\((\w+)\)", value)
        if m:
            # None for a name winuser.rh does not define (X5E's VK_POWER),
            # which no entry of the United States layout uses.
            codes[name] = vks.get("VK_" + m.group(1))
            continue
        m = re.fullmatch(r"_NE\(([^)]*)\)", value)
        if m:
            args = [a.strip() for a in m.group(1).split(",")]
            codes[name] = vks.get("VK_" + args[3])
            continue
        sys.exit("kbd.h: cannot read " + name)
    return codes


def code_of(codes, name):
    if codes.get(name) is None:
        sys.exit("kbdus.c uses %s, which kbd.h and winuser.rh give no key" % name)
    return codes[name]


def flags_of(expr):
    flags = 0
    for part in expr.split("|")[1:]:
        flags |= FLAG_NAMES[part.strip()]
    return flags


def kbdus_tables(refs, codes):
    """ausVK, aE0VscToVk and aE1VscToVk of Microsoft's United States layout,
    each entry a virtual-key code with its KBD flags."""
    text = read(refs, "Windows-driver-samples", "input", "layout", "kbdus", "kbdus.c")
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//[^\n]*", "", text)
    aus = re.search(r"USHORT ausVK\[\]\s*=\s*\{(.*?)\};", text, re.S).group(1)
    base = []
    for item in [i.strip() for i in aus.split(",") if i.strip()]:
        name = item.split("|")[0].strip()
        base.append(code_of(codes, name) | flags_of(item))
    if len(base) != 0x7F:
        sys.exit("ausVK has %d entries, not 127" % len(base))

    def pairs(table):
        body = re.search(r"VSC_VK " + table + r"\[\]\s*=\s*\{(.*?)\n\};", text, re.S).group(1)
        out = {}
        for vsc, item in re.findall(r"\{\s*(0x[0-9A-Fa-f]+)\s*,\s*([^}]+?)\s*\}", body):
            name = item.split("|")[0].strip()
            out[int(vsc, 16)] = code_of(codes, name) | flags_of(item)
        return out

    return base, pairs("aE0VscToVk"), pairs("aE1VscToVk")


def usb_tables(refs):
    """hid_keyboard (USB usage to Linux key) and KeyboardScanCodes (USB usage
    to scan code, 0xE0xx for an E0 key)."""
    text = read(refs, "linux-input", "drivers", "hid", "hid-input.c")
    body = re.search(r"static const unsigned char hid_keyboard\[256\]\s*=\s*\{(.*?)\};", text, re.S).group(1)
    hid = [None if v == "unk" else int(v) for v in re.findall(r"unk|\d+", body)]
    if len(hid) != 256:
        sys.exit("hid_keyboard has %d entries" % len(hid))
    text = read(refs, "reactos", "sdk", "lib", "drivers", "hidparser", "api.c")
    body = re.search(r"static ULONG KeyboardScanCodes\[256\]\s*=\s*\{(.*?)\};", text, re.S).group(1)
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.S)
    scans = [int(v, 16) for v in re.findall(r"0x[0-9a-fA-F]+", body)]
    if len(scans) != 256:
        sys.exit("KeyboardScanCodes has %d entries" % len(scans))
    return hid, scans


def sdl_tables(sdl):
    """For each usage of page 0x07 up to 0xE7, the Windows scan codes SDL's
    table reads as it, in key2scan's form (0x1xx for E0)."""
    head = read(sdl, "include", "SDL3", "SDL_scancode.h")
    values = {name: int(v) for name, v in re.findall(r"^\s*(SDL_SCANCODE_\w+)\s*=\s*(\d+)", head, re.M)}
    text = read(sdl, "src", "events", "scancodes_windows.h")
    body = re.search(r"windows_scancode_table\[\]\s*=\s*\{(.*?)\n\};", text, re.S).group(1)
    entries = re.findall(r"/\*(0x[0-9a-f]+)\*/\s*(SDL_SCANCODE_\w+)", body)
    if len(entries) != 256:
        sys.exit("windows_scancode_table has %d entries" % len(entries))
    by_usage = {}
    for index, (label, name) in enumerate(entries):
        scan = index if index < 0x80 else 0xE000 | (index & 0x7F)
        if int(label, 16) != scan:
            sys.exit("windows_scancode_table's entry %d is labeled %s" % (index, label))
        usage = values[name]
        if 0x04 <= usage <= 0xE7:
            by_usage.setdefault(usage, []).append(0x100 | (scan & 0xFF) if scan >> 8 == 0xE0 else scan)
    return by_usage


def vk_of(scan, base, e0, e1):
    """The layout's entry for a scan code in key2scan's form (0x1xx E0,
    0x2xx E1), or 0."""
    if scan >> 8 == 0:
        return base[scan] if scan < len(base) else 0
    if scan >> 8 == 1:
        return e0.get(scan & 0xFF, 0)
    if scan >> 8 == 2:
        return e1.get(scan & 0xFF, 0)
    return 0


def usb_scan(scan):
    """KeyboardScanCodes' form (0xE0xx) in key2scan's form (0x1xx)."""
    return 0x100 | (scan & 0xFF) if scan >> 8 == 0xE0 else scan


def build(refs, sdl):
    keys, names = linux_keys(refs)
    key2scan = key2scan_table(refs, keys)
    vks = vk_values(refs)
    codes = layout_codes(refs, vks)
    base, e0, e1 = kbdus_tables(refs, codes)
    hid, scans = usb_tables(refs)
    windows = sdl_tables(sdl)
    vk_names = {}
    for name, v in vks.items():
        vk_names.setdefault(v, name)
    for c in range(0x30, 0x3A):
        vk_names[c] = "'%c'" % c
    for c in range(0x41, 0x5B):
        vk_names[c] = "'%c'" % c

    def has_vk(scan):
        vk = vk_of(scan, base, e0, e1) & 0xFF
        return vk not in (0, 0xFF)

    # The usages each key code comes from, and the scan codes Windows gives
    # them.
    sources = {}
    for usage in range(0x04, 0xE8):
        code = hid[usage]
        if code and usage in windows:
            sources.setdefault(code, []).append(usage)
    overrides = {}
    for code, usages in sources.items():
        if usages == [PAUSE_USAGE]:
            continue
        theirs = [s for u in usages for s in windows[u]]
        if key2scan(code) in theirs:
            continue
        picks = sorted({s for s in theirs if has_vk(s)})
        if len(picks) > 1:
            sys.exit("usages %s give %s several keys" % (usages, names.get(code, code)))
        overrides[code] = picks[0] if picks else None

    rows = []
    for code in range(1, 256):
        scan = overrides.get(code, key2scan(code))
        if scan is None:
            continue
        entry = vk_of(scan, base, e0, e1)
        vk = entry & 0xFF
        if vk == 0 or vk == 0xFF:
            continue
        rows.append((code, names.get(code, str(code)), scan, vk, bool(entry & KBDNUMPAD), code in overrides))

    # ReactOS's rows, where they hold a scan code, give the same key.
    table = {code: scan for code, name, scan, vk, numpad, usb in rows}
    for usage in range(0x04, 0xE8):
        code, theirs = hid[usage], scans[usage]
        if not code or not theirs or theirs == code or usage == PAUSE_USAGE or code not in table:
            continue
        if table[code] != usb_scan(theirs):
            sys.exit("KeyboardScanCodes gives usage 0x%02X (%s) 0x%04X, the table 0x%03X"
                     % (usage, names.get(code, code), theirs, table[code]))
    return rows, vk_names, (keys, names, key2scan, base, e0, e1, overrides)


def render(rows, vk_names):
    out = ["/* Made by keymap.py. Index: Linux key code. scan: Windows' scan code,",
           "   0x1xx for an E0 key and 0x2xx for an E1 key. vk: the United States",
           "   layout's virtual-key code. numpad: KBDNUMPAD, a key NumLock turns into",
           "   a digit. */",
           "static const struct key_entry key_map[256] = {"]
    for code, name, scan, vk, numpad, usb in rows:
        note = "%s, %s%s" % (name, vk_names.get(vk, "0x%02X" % vk), ", USB usage's" if usb else "")
        out.append("    [%3d] = { 0x%03X, 0x%02X, %d }, /* %s */" % (code, scan, vk, 1 if numpad else 0, note))
    out.append("};")
    return "\n".join(out) + "\n"


# The folder of clones beside the repository, as the build scripts take it.
SOURCES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), *[".."] * 4, "sources"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--refs", default=os.environ.get("SOURCES", SOURCES), help="the folder of clones, %s or SOURCES unless given" % SOURCES)
    ap.add_argument("--sdl", required=True, help="an SDL 3 source tree")
    ap.add_argument("--check")
    ap.add_argument("--diff", action="store_true")
    a = ap.parse_args()
    rows, vk_names, parts = build(a.refs, a.sdl)
    table = render(rows, vk_names)
    if a.diff:
        keys, names, key2scan, base, e0, e1, overrides = parts
        for code, scan in sorted(overrides.items()):
            ours = key2scan(code)
            print("%-22s key2scan 0x%03X vk 0x%02X   Windows %s"
                  % (names.get(code, code), ours, vk_of(ours, base, e0, e1) & 0xFF,
                     "0x%03X vk 0x%02X" % (scan, vk_of(scan, base, e0, e1) & 0xFF) if scan is not None
                     else "no key"))
        return 0
    if a.check:
        with open(a.check, encoding="utf-8") as f:
            text = f.read().replace("\r\n", "\n")
        if table not in text:
            print("the key table in %s is not the one keymap.py makes" % a.check)
            return 1
        print("key table matches (%d keys)" % len(rows))
        return 0
    sys.stdout.write(table)
    return 0


if __name__ == "__main__":
    sys.exit(main())
