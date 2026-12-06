"""Reads the test pad's input reports on Windows and counts them.
It opens and reads the device the way SDL's hidapi backend does
(src/hidapi/windows/hid.c in the SDL fork): the HID interface list from the
configuration manager, CreateFileW with read and write access and
FILE_FLAG_OVERLAPPED, HidD_SetNumInputBuffers, the input report length from
HidP_GetCaps, and one overlapped ReadFile per report.
Usage: python -I -B read-pad.py [SECONDS] [--serial HOSTNAME] [--buffers N] [--wait SECONDS]
Prints the device's strings and report length, then one line a second: reports
received, counter values skipped, repeats, and the spread of the gaps between
reports as this process saw them. Windows puts report ID 0 in front of the 13
bytes the Pi sent, so the Pi's counter is in bytes 12 and 13.
"""
import argparse
import ctypes
import ctypes.wintypes as wt
import sys
import time

VID, PID = 0x1D6B, 0x0104
GENERIC_READ, GENERIC_WRITE = 0x80000000, 0x40000000
FILE_SHARE_READ, FILE_SHARE_WRITE = 1, 2
OPEN_EXISTING = 3
FILE_FLAG_OVERLAPPED = 0x40000000
ERROR_IO_PENDING = 997
WAIT_OBJECT_0, WAIT_TIMEOUT = 0, 0x102
CR_SUCCESS, CR_BUFFER_SMALL = 0, 0x1A
HIDP_STATUS_SUCCESS = 0x00110000
INVALID_HANDLE = wt.HANDLE(-1).value


class GUID(ctypes.Structure):
    _fields_ = [("Data1", wt.DWORD), ("Data2", wt.WORD), ("Data3", wt.WORD), ("Data4", ctypes.c_ubyte * 8)]


class HIDD_ATTRIBUTES(ctypes.Structure):
    _fields_ = [("Size", wt.ULONG), ("VendorID", wt.USHORT), ("ProductID", wt.USHORT),
                ("VersionNumber", wt.USHORT)]


class HIDP_CAPS(ctypes.Structure):
    _fields_ = [("Usage", wt.USHORT), ("UsagePage", wt.USHORT),
                ("InputReportByteLength", wt.USHORT), ("OutputReportByteLength", wt.USHORT),
                ("FeatureReportByteLength", wt.USHORT), ("Reserved", wt.USHORT * 17),
                ("NumberLinkCollectionNodes", wt.USHORT),
                ("NumberInputButtonCaps", wt.USHORT), ("NumberInputValueCaps", wt.USHORT),
                ("NumberInputDataIndices", wt.USHORT),
                ("NumberOutputButtonCaps", wt.USHORT), ("NumberOutputValueCaps", wt.USHORT),
                ("NumberOutputDataIndices", wt.USHORT),
                ("NumberFeatureButtonCaps", wt.USHORT), ("NumberFeatureValueCaps", wt.USHORT),
                ("NumberFeatureDataIndices", wt.USHORT)]


class OVERLAPPED(ctypes.Structure):
    _fields_ = [("Internal", ctypes.c_size_t), ("InternalHigh", ctypes.c_size_t),
                ("Offset", wt.DWORD), ("OffsetHigh", wt.DWORD), ("hEvent", wt.HANDLE)]


k32 = ctypes.WinDLL("kernel32", use_last_error=True)
hid = ctypes.WinDLL("hid", use_last_error=True)
cfg = ctypes.WinDLL("cfgmgr32")

k32.CreateFileW.restype = wt.HANDLE
k32.CreateFileW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD, ctypes.c_void_p, wt.DWORD, wt.DWORD, wt.HANDLE]
k32.CreateEventW.restype = wt.HANDLE
k32.CreateEventW.argtypes = [ctypes.c_void_p, wt.BOOL, wt.BOOL, wt.LPCWSTR]
k32.ReadFile.restype = wt.BOOL
k32.ReadFile.argtypes = [wt.HANDLE, ctypes.c_void_p, wt.DWORD, ctypes.POINTER(wt.DWORD), ctypes.POINTER(OVERLAPPED)]
k32.WaitForSingleObject.restype = wt.DWORD
k32.WaitForSingleObject.argtypes = [wt.HANDLE, wt.DWORD]
k32.GetOverlappedResult.restype = wt.BOOL
k32.GetOverlappedResult.argtypes = [wt.HANDLE, ctypes.POINTER(OVERLAPPED), ctypes.POINTER(wt.DWORD), wt.BOOL]
k32.ResetEvent.argtypes = [wt.HANDLE]
k32.CancelIo.argtypes = [wt.HANDLE]
k32.CloseHandle.argtypes = [wt.HANDLE]
hid.HidD_GetHidGuid.argtypes = [ctypes.POINTER(GUID)]
hid.HidD_GetHidGuid.restype = None
for _name in ("HidD_GetManufacturerString", "HidD_GetProductString", "HidD_GetSerialNumberString"):
    getattr(hid, _name).argtypes = [wt.HANDLE, ctypes.c_void_p, wt.ULONG]
    getattr(hid, _name).restype = wt.BOOLEAN
hid.HidD_GetAttributes.argtypes = [wt.HANDLE, ctypes.POINTER(HIDD_ATTRIBUTES)]
hid.HidD_GetAttributes.restype = wt.BOOLEAN
hid.HidD_SetNumInputBuffers.argtypes = [wt.HANDLE, wt.ULONG]
hid.HidD_SetNumInputBuffers.restype = wt.BOOLEAN
hid.HidD_GetPreparsedData.argtypes = [wt.HANDLE, ctypes.POINTER(ctypes.c_void_p)]
hid.HidD_GetPreparsedData.restype = wt.BOOLEAN
hid.HidD_FreePreparsedData.argtypes = [ctypes.c_void_p]
hid.HidD_FreePreparsedData.restype = wt.BOOLEAN
hid.HidP_GetCaps.argtypes = [ctypes.c_void_p, ctypes.POINTER(HIDP_CAPS)]
hid.HidP_GetCaps.restype = ctypes.c_long
cfg.CM_Get_Device_Interface_List_SizeW.argtypes = [ctypes.POINTER(wt.ULONG), ctypes.POINTER(GUID), wt.LPCWSTR, wt.ULONG]
cfg.CM_Get_Device_Interface_List_SizeW.restype = wt.DWORD
cfg.CM_Get_Device_Interface_ListW.argtypes = [ctypes.POINTER(GUID), wt.LPCWSTR, ctypes.c_void_p, wt.ULONG, wt.ULONG]
cfg.CM_Get_Device_Interface_ListW.restype = wt.DWORD


def interface_paths():
    guid = GUID()
    hid.HidD_GetHidGuid(ctypes.byref(guid))
    while True:
        size = wt.ULONG()
        if cfg.CM_Get_Device_Interface_List_SizeW(ctypes.byref(size), ctypes.byref(guid), None, 0) != CR_SUCCESS:
            return []
        buf = ctypes.create_unicode_buffer(size.value)
        cr = cfg.CM_Get_Device_Interface_ListW(ctypes.byref(guid), None, buf, size.value, 0)
        if cr == CR_SUCCESS:
            break
        if cr != CR_BUFFER_SMALL:
            return []
    return [p for p in ctypes.wstring_at(ctypes.addressof(buf), size.value).split("\0") if p]


def open_path(path, access):
    h = k32.CreateFileW(path, access, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING,
                        FILE_FLAG_OVERLAPPED, None)
    return None if h in (None, INVALID_HANDLE) else h


def hid_string(h, fn):
    buf = ctypes.create_unicode_buffer(256)
    return buf.value if fn(h, buf, ctypes.sizeof(buf)) else "(none)"


def find_pad(serial=None):
    paths = interface_paths()
    for path in paths:
        h = open_path(path, 0)
        if h is None:
            continue
        a = HIDD_ATTRIBUTES(Size=ctypes.sizeof(HIDD_ATTRIBUTES))
        ok = hid.HidD_GetAttributes(h, ctypes.byref(a))
        found = ok and a.VendorID == VID and a.ProductID == PID and (
            serial is None or hid_string(h, hid.HidD_GetSerialNumberString).lower() == serial.lower())
        k32.CloseHandle(h)
        if found:
            return path, a.VersionNumber, len(paths)
    return None, None, len(paths)


def spread(gaps):
    g = sorted(gaps)
    return "gap_us min=%.0f p50=%.0f p99=%.0f max=%.0f" % (
        g[0] / 1e3, g[len(g) // 2] / 1e3, g[min(len(g) - 1, int(len(g) * 0.99))] / 1e3, g[-1] / 1e3)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("seconds", type=float, nargs="?", default=10)
    p.add_argument("--buffers", type=int, default=64, help="for HidD_SetNumInputBuffers. SDL's hidapi asks for 64")
    p.add_argument("--wait", type=float, default=0, help="seconds to wait for the pad to appear")
    p.add_argument("--serial", help="read only the pad with this serial, the board's host name")
    a = p.parse_args()
    deadline = time.monotonic() + a.wait
    while True:
        path, version, scanned = find_pad(a.serial)
        if path or time.monotonic() >= deadline:
            break
        time.sleep(0.5)
    if not path:
        sys.exit("no HID device with VID %04X PID %04X among %d HID interfaces" % (VID, PID, scanned))
    h = open_path(path, GENERIC_READ | GENERIC_WRITE)
    if h is None:
        sys.exit("CreateFileW failed: error %d" % ctypes.get_last_error())
    if not hid.HidD_SetNumInputBuffers(h, a.buffers):
        sys.exit("HidD_SetNumInputBuffers(%d) failed: error %d" % (a.buffers, ctypes.get_last_error()))
    pp = ctypes.c_void_p()
    caps = HIDP_CAPS()
    if not hid.HidD_GetPreparsedData(h, ctypes.byref(pp)) or hid.HidP_GetCaps(pp, ctypes.byref(caps)) != HIDP_STATUS_SUCCESS:
        sys.exit("could not read the report descriptor's caps")
    hid.HidD_FreePreparsedData(pp)
    n = caps.InputReportByteLength
    print("device: %s, %s, serial %s, version %04X" % (hid_string(h, hid.HidD_GetManufacturerString),
          hid_string(h, hid.HidD_GetProductString), hid_string(h, hid.HidD_GetSerialNumberString), version))
    print("caps: usage page %04X usage %04X, input report %d bytes, %d input value caps, %d input button caps, buffers %d"
          % (caps.UsagePage, caps.Usage, n, caps.NumberInputValueCaps, caps.NumberInputButtonCaps, a.buffers))
    if n < 14:
        sys.exit("input report is %d bytes, expected 14" % n)

    buf = (ctypes.c_ubyte * n)()
    ev = k32.CreateEventW(None, False, False, None)
    ov = OVERLAPPED()
    ov.hEvent = ev
    got = wt.DWORD()
    start = time.perf_counter_ns()
    end = start + int(a.seconds * 1e9)
    window = start
    prev = last_t = first = None
    gaps, all_gaps = [], []
    sec = dict(reports=0, skipped=0, repeats=0, resets=0, changed=0, short=0, silent=0)
    tot = dict(sec)
    error = None
    pending = False
    while True:
        have = False
        if not pending:
            k32.ResetEvent(ev)
            if k32.ReadFile(h, buf, n, ctypes.byref(got), ctypes.byref(ov)):
                have = True
            else:
                err = ctypes.get_last_error()
                if err == ERROR_IO_PENDING:
                    pending = True
                else:
                    error = "ReadFile failed: error %d" % err
        if pending:
            # As hid_read_timeout does: wait, and on a timeout leave the read running.
            w = k32.WaitForSingleObject(ev, 1000)
            if w == WAIT_OBJECT_0:
                pending = False
                if k32.GetOverlappedResult(h, ctypes.byref(ov), ctypes.byref(got), False):
                    have = True
                else:
                    error = "GetOverlappedResult failed: error %d" % ctypes.get_last_error()
            elif w == WAIT_TIMEOUT:
                sec["silent"] += 1  # a whole second with no report
            else:
                error = "WaitForSingleObject returned %d" % w
        t = time.perf_counter_ns()
        if have:
            data = bytes(buf[:got.value])
            if len(data) < 14:
                sec["short"] += 1
            else:
                if first is None:
                    first = data
                seq = data[12] | (data[13] << 8)
                if data[1:12] != bytes(11):
                    sec["changed"] += 1
                if prev is not None:
                    d = (seq - prev) & 0xFFFF
                    if d == 0:
                        sec["repeats"] += 1
                    elif d > 0x8000:
                        sec["resets"] += 1
                    elif d > 1:
                        sec["skipped"] += d - 1
                prev = seq
                if last_t is not None:
                    gaps.append(t - last_t)
                last_t = t
                sec["reports"] += 1
        if t - window >= 1_000_000_000 or t >= end or error:
            line = "%.3f " % ((t - start) / 1e9) + " ".join("%s=%d" % kv for kv in sec.items())
            if gaps:
                line += " " + spread(gaps)
            print(line + (" seq=%d" % prev if prev is not None else ""), flush=True)
            for k in tot:
                tot[k] += sec[k]
                sec[k] = 0
            all_gaps += gaps
            gaps = []
            window = t
        if t >= end or error:
            break
    if pending:
        k32.CancelIo(h)
        k32.GetOverlappedResult(h, ctypes.byref(ov), ctypes.byref(got), True)
    k32.CloseHandle(ev)
    k32.CloseHandle(h)
    secs = (time.perf_counter_ns() - start) / 1e9
    if error:
        print(error)
    if first is not None:
        print("first report: " + first.hex(" "))
    print("total: %d reports in %.3f s, %.1f a second, %d skipped, %d repeats, %d resets, %d with changed fields, %d short, %d silent seconds"
          % (tot["reports"], secs, tot["reports"] / secs, tot["skipped"], tot["repeats"], tot["resets"],
             tot["changed"], tot["short"], tot["silent"]))
    if all_gaps:
        print("total " + spread(all_gaps))


if __name__ == "__main__":
    main()
