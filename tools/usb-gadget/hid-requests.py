"""Sends the HID class requests the streaming rows never sent and prints what
Windows returned. The board's log shows how the persona answered each one,
or that a request never reached the board.

Usage: python -I -B hid-requests.py PERSONAFILE [--wait SECONDS]

It finds the HID interface with the persona's vendor and product IDs and
calls the Windows HID API (hid.dll), the calls SDL's Windows HID code makes
(hid.c: HidD_GetFeature, HidD_SetFeature, HidD_GetInputReport,
HidD_SetOutputReport). The report lengths come from the report descriptor in
the persona file, and the answers to compare from its feature table. In order:

  1. GET_REPORT(Input) for the input report.
  2. GET_REPORT(Feature) for every feature report the descriptor declares,
     each with a buffer of its declared length.
  3. GET_REPORT(Feature) for the first declared report the table answers
     without a size list, with a buffer four bytes shorter than its shortest
     answer.
  4. GET_REPORT(Feature) for a report ID the table answers and the descriptor
     does not declare, with a buffer of each size the table lists for it and
     one byte shorter than the smallest.
  5. SET_REPORT(Feature) for the first declared feature report the table has
     no answer for, all zeros after the ID.
  6. SET_REPORT(Output) for the first declared output report, all zeros after
     the ID.

GET_IDLE has no call in the Windows HID API, so it is not sent.
"""
import ctypes
import ctypes.wintypes as wt
import sys
import time

DIGCF_PRESENT, DIGCF_DEVICEINTERFACE = 0x02, 0x10
GENERIC_READ, GENERIC_WRITE = 0x80000000, 0x40000000
FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING = 1, 2, 3
INVALID_HANDLE = ctypes.c_void_p(-1).value
HIDP_STATUS_SUCCESS = 0x00110000


class GUID(ctypes.Structure):
    _fields_ = [("Data1", wt.DWORD), ("Data2", wt.WORD), ("Data3", wt.WORD), ("Data4", ctypes.c_ubyte * 8)]


class SP_DEVICE_INTERFACE_DATA(ctypes.Structure):
    _fields_ = [("cbSize", wt.DWORD), ("InterfaceClassGuid", GUID), ("Flags", wt.DWORD),
                ("Reserved", ctypes.c_void_p)]


class HIDD_ATTRIBUTES(ctypes.Structure):
    _fields_ = [("Size", wt.ULONG), ("VendorID", wt.USHORT), ("ProductID", wt.USHORT), ("VersionNumber", wt.USHORT)]


class HIDP_CAPS(ctypes.Structure):
    _fields_ = [("Usage", wt.USHORT), ("UsagePage", wt.USHORT), ("InputReportByteLength", wt.USHORT),
                ("OutputReportByteLength", wt.USHORT), ("FeatureReportByteLength", wt.USHORT),
                ("Reserved", wt.USHORT * 17), ("Counts", wt.USHORT * 10)]


hid = ctypes.WinDLL("hid.dll", use_last_error=True)
setupapi = ctypes.WinDLL("setupapi.dll", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32.dll", use_last_error=True)
setupapi.SetupDiGetClassDevsW.restype = ctypes.c_void_p
setupapi.SetupDiGetClassDevsW.argtypes = [ctypes.POINTER(GUID), wt.LPCWSTR, wt.HWND, wt.DWORD]
setupapi.SetupDiEnumDeviceInterfaces.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(GUID), wt.DWORD,
                                                 ctypes.POINTER(SP_DEVICE_INTERFACE_DATA)]
setupapi.SetupDiGetDeviceInterfaceDetailW.argtypes = [ctypes.c_void_p, ctypes.POINTER(SP_DEVICE_INTERFACE_DATA),
                                                      ctypes.c_void_p, wt.DWORD, ctypes.POINTER(wt.DWORD),
                                                      ctypes.c_void_p]
setupapi.SetupDiDestroyDeviceInfoList.argtypes = [ctypes.c_void_p]
kernel32.CreateFileW.restype = ctypes.c_void_p
kernel32.CreateFileW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD, ctypes.c_void_p, wt.DWORD, wt.DWORD, ctypes.c_void_p]
kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
for name in ("HidD_GetInputReport", "HidD_GetFeature", "HidD_SetFeature", "HidD_SetOutputReport"):
    fn = getattr(hid, name)
    fn.restype, fn.argtypes = wt.BOOLEAN, [ctypes.c_void_p, ctypes.c_void_p, wt.ULONG]
hid.HidD_GetAttributes.restype, hid.HidD_GetAttributes.argtypes = wt.BOOLEAN, [ctypes.c_void_p, ctypes.POINTER(HIDD_ATTRIBUTES)]
hid.HidD_GetPreparsedData.restype = wt.BOOLEAN
hid.HidD_GetPreparsedData.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
hid.HidD_FreePreparsedData.argtypes = [ctypes.c_void_p]
hid.HidP_GetCaps.restype, hid.HidP_GetCaps.argtypes = ctypes.c_long, [ctypes.c_void_p, ctypes.POINTER(HIDP_CAPS)]
hid.HidD_GetHidGuid.argtypes = [ctypes.POINTER(GUID)]


def read_persona(path):
    vid = pid = desc = None
    table, in_rid = {}, None
    with open(path, encoding="ascii") as f:
        for line in f:
            w = line.split()
            if not w or w[0].startswith("#"):
                continue
            if w[0] == "identity":
                vid, pid = int(w[1], 16), int(w[2], 16)
            elif w[0] == "report":
                desc = bytes(int(x, 16) for x in w[2:])
            elif w[0] == "feature":
                sizes = [] if w[4] == "-" else [int(s) for s in w[4].split(",")]
                table[int(w[1], 16)] = (int(w[2]), int(w[3]), sizes, bytes(int(x, 16) for x in w[5:]))
            elif w[0] == "input":
                in_rid = None if w[3] == "none" else int(w[3], 16)
    if None in (vid, pid, desc):
        sys.exit("the persona file lacks identity or a report descriptor")
    return vid, pid, desc, table, in_rid


def declared_reports(desc):
    """{(kind, report ID): length in bytes} for every report the descriptor
    declares, the ID byte counted when the descriptor uses IDs. Walks the short
    items (HID 1.11 6.2.2): Report Size, Report Count, Report ID, Push and Pop
    globals, and the Input, Output and Feature main items."""
    size = count = rid = 0
    stack, bits = [], {}
    i = 0
    while i < len(desc):
        b = desc[i]
        if b == 0xFE:
            i += 3 + desc[i + 1]
            continue
        n = 4 if (b & 3) == 3 else b & 3
        v = int.from_bytes(desc[i + 1:i + 1 + n], "little")
        tag = b & 0xFC
        if tag == 0x74:
            size = v
        elif tag == 0x94:
            count = v
        elif tag == 0x84:
            rid = v
        elif tag == 0xA4:
            stack.append((size, count, rid))
        elif tag == 0xB4 and stack:
            size, count, rid = stack.pop()
        elif tag in (0x80, 0x90, 0xB0):
            kind = {0x80: "input", 0x90: "output", 0xB0: "feature"}[tag]
            bits[(kind, rid)] = bits.get((kind, rid), 0) + size * count
        i += 1 + n
    ids = any(r for _, r in bits)
    return {k: (v + 7) // 8 + (1 if ids else 0) for k, v in bits.items()}


def open_device(vid, pid, wait):
    guid = GUID()
    hid.HidD_GetHidGuid(ctypes.byref(guid))
    end = time.perf_counter() + wait
    while True:
        info = setupapi.SetupDiGetClassDevsW(ctypes.byref(guid), None, None, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE)
        found = None
        k = 0
        while found is None:
            data = SP_DEVICE_INTERFACE_DATA()
            data.cbSize = ctypes.sizeof(data)
            if not setupapi.SetupDiEnumDeviceInterfaces(info, None, ctypes.byref(guid), k, ctypes.byref(data)):
                break
            k += 1
            need = wt.DWORD(0)
            setupapi.SetupDiGetDeviceInterfaceDetailW(info, ctypes.byref(data), None, 0, ctypes.byref(need), None)
            detail = ctypes.create_string_buffer(need.value)
            ctypes.c_uint32.from_buffer(detail).value = 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6
            if not setupapi.SetupDiGetDeviceInterfaceDetailW(info, ctypes.byref(data), detail, need, None, None):
                continue
            path = ctypes.wstring_at(ctypes.addressof(detail) + 4)
            h = kernel32.CreateFileW(path, GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, None,
                                     OPEN_EXISTING, 0, None)
            if h in (None, INVALID_HANDLE):
                continue
            attrs = HIDD_ATTRIBUTES()
            attrs.Size = ctypes.sizeof(attrs)
            if hid.HidD_GetAttributes(h, ctypes.byref(attrs)) and (attrs.VendorID, attrs.ProductID) == (vid, pid):
                found = (h, path, attrs.VersionNumber)
            else:
                kernel32.CloseHandle(h)
        setupapi.SetupDiDestroyDeviceInfoList(info)
        if found or time.perf_counter() >= end:
            return found
        time.sleep(0.25)


def call(h, fn, rid, length, fill=None):
    buf = (ctypes.c_ubyte * max(length, 1))()
    buf[0] = rid
    if fill:
        for j, b in enumerate(fill[:length]):
            buf[j] = b
    t = time.perf_counter()
    ok = getattr(hid, fn)(h, buf, length)
    err = ctypes.get_last_error()
    ms = (time.perf_counter() - t) * 1000
    return bool(ok), err, bytes(buf[:length]), ms


def show(label, ok, err, data, ms, expect=None):
    head = "%s: %s in %.1f ms" % (label, "ok" if ok else "failed, error %d" % err, ms)
    if ok and data:
        head += ", %d bytes: %s" % (len(data), data[:16].hex(" ") + (" ..." if len(data) > 16 else ""))
        if expect is not None:
            head += ", matches the table" if data == expect else ", differs from the table: %s" % expect[:16].hex(" ")
    print(head)


def main():
    args = sys.argv[1:]
    wait = 20.0
    if "--wait" in args:
        k = args.index("--wait")
        wait = float(args[k + 1])
        del args[k:k + 2]
    if len(args) != 1:
        sys.exit(__doc__)
    vid, pid, desc, table, in_rid = read_persona(args[0])
    reports = declared_reports(desc)
    print("persona %04X:%04X: declared %s" % (vid, pid, ", ".join(
        "%s 0x%02x %d bytes" % (kind, r, n) for (kind, r), n in sorted(reports.items()))))
    found = open_device(vid, pid, wait)
    if not found:
        sys.exit("no HID interface with %04X:%04X" % (vid, pid))
    h, path, version = found
    print("opened %s, version 0x%04x" % (path, version))
    pp = ctypes.c_void_p()
    if hid.HidD_GetPreparsedData(h, ctypes.byref(pp)):
        caps = HIDP_CAPS()
        if hid.HidP_GetCaps(pp, ctypes.byref(caps)) == HIDP_STATUS_SUCCESS:
            print("Windows report lengths: input %d, output %d, feature %d"
                  % (caps.InputReportByteLength, caps.OutputReportByteLength, caps.FeatureReportByteLength))
        hid.HidD_FreePreparsedData(pp)

    print("== 1. GET_REPORT(Input)")
    rid = in_rid or 0
    n = reports.get(("input", rid))
    if n:
        show("input 0x%02x, %d-byte buffer" % (rid, n), *call(h, "HidD_GetInputReport", rid, n))

    print("== 2. GET_REPORT(Feature), every declared feature report")
    declared = sorted(r for kind, r in reports if kind == "feature")
    for r in declared:
        n = reports[("feature", r)]
        entry = table.get(r)
        ok, err, data, ms = call(h, "HidD_GetFeature", r, n)
        expect = None
        if entry and ok:
            size, _, sizes, answer = entry
            served = next((s for s in sizes if s <= n), None) if sizes else min(size, n)
            expect = answer[:served] + bytes(n - served) if served is not None else None
        show("feature 0x%02x, %d-byte buffer, %s" % (r, n, "in the table" if entry else "not in the table"),
             ok, err, data, ms, expect)

    print("== 3. GET_REPORT(Feature), a buffer shorter than the answer")
    short = next((r for r in declared if r in table and not table[r][2] and table[r][1] > 4), None)
    if short is not None:
        n = table[short][1] - 4
        show("feature 0x%02x, %d-byte buffer, shortest answer %d" % (short, n, table[short][1]),
             *call(h, "HidD_GetFeature", short, n))

    print("== 4. GET_REPORT(Feature), a report ID the descriptor does not declare")
    extra = next((r for r in sorted(table) if r not in declared and table[r][2]), None)
    if extra is None:
        extra = next((r for r in sorted(table) if r not in declared), None)
    if extra is not None:
        size, minimum, sizes, answer = table[extra]
        for n in (sizes or [size]) + [min(sizes or [size]) - 1]:
            show("feature 0x%02x, %d-byte buffer" % (extra, n), *call(h, "HidD_GetFeature", extra, n))

    print("== 5. SET_REPORT(Feature)")
    target = next((r for r in declared if r not in table), None)
    if target is not None:
        n = reports[("feature", target)]
        show("feature 0x%02x, %d bytes of zeros after the ID" % (target, n - 1),
             *call(h, "HidD_SetFeature", target, n))

    print("== 6. SET_REPORT(Output)")
    out = next((r for kind, r in sorted(reports) if kind == "output"), None)
    if out is not None:
        n = reports[("output", out)]
        show("output 0x%02x, %d bytes of zeros after the ID" % (out, n - 1),
             *call(h, "HidD_SetOutputReport", out, n))
    kernel32.CloseHandle(h)


if __name__ == "__main__":
    main()
