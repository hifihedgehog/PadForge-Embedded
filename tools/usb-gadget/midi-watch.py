"""Waits for a MIDI input whose name starts with a set prefix, through
Windows' winmm MIDI API, reads it for a set time, and counts the messages by
kind: notes on and off with their note numbers, control changes with their
controller numbers and value range. Prints the matched input's index and the
count of other inputs, never another input's name.

Usage: python -I -B midi-watch.py PREFIX SECONDS [--wait S]
"""
import ctypes
import ctypes.wintypes as wt
import sys
import threading
import time

winmm = ctypes.WinDLL("winmm")
MIM_DATA = 0x3C3
CALLBACK_FUNCTION = 0x30000


class MIDIINCAPSW(ctypes.Structure):
    _fields_ = [("wMid", wt.WORD), ("wPid", wt.WORD), ("vDriverVersion", wt.UINT),
                ("szPname", wt.WCHAR * 32), ("dwSupport", wt.DWORD)]


PROC = ctypes.WINFUNCTYPE(None, wt.HANDLE, wt.UINT, ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t)
winmm.midiInGetNumDevs.restype = wt.UINT
winmm.midiInGetDevCapsW.argtypes = [ctypes.c_size_t, ctypes.POINTER(MIDIINCAPSW), wt.UINT]
winmm.midiInOpen.argtypes = [ctypes.POINTER(wt.HANDLE), wt.UINT, PROC, ctypes.c_size_t, wt.DWORD]
winmm.midiInStart.argtypes = [wt.HANDLE]
winmm.midiInStop.argtypes = [wt.HANDLE]
winmm.midiInClose.argtypes = [wt.HANDLE]

lock = threading.Lock()
counts = {"on": 0, "off": 0, "cc": 0, "other": 0}
notes, ccs = {}, {}


def on_midi(handle, msg, inst, p1, p2):
    if msg != MIM_DATA:
        return
    status, d1, d2 = p1 & 0xFF, (p1 >> 8) & 0xFF, (p1 >> 16) & 0xFF
    kind = status & 0xF0
    with lock:
        if kind == 0x90 and d2 > 0:
            counts["on"] += 1
            notes[d1] = notes.get(d1, 0) + 1
        elif kind == 0x80 or (kind == 0x90 and d2 == 0):
            counts["off"] += 1
        elif kind == 0xB0:
            counts["cc"] += 1
            lo, hi, n = ccs.get((status & 0x0F, d1), (127, 0, 0))
            ccs[(status & 0x0F, d1)] = (min(lo, d2), max(hi, d2), n + 1)
        else:
            counts["other"] += 1


callback = PROC(on_midi)


def find(prefix):
    for i in range(winmm.midiInGetNumDevs()):
        caps = MIDIINCAPSW()
        if winmm.midiInGetDevCapsW(i, ctypes.byref(caps), ctypes.sizeof(caps)) == 0 and caps.szPname.startswith(prefix):
            return i, winmm.midiInGetNumDevs() - 1
    return None, winmm.midiInGetNumDevs()


def main():
    args = sys.argv[1:]
    prefix, secs = args[0], float(args[1])
    wait = float(args[args.index("--wait") + 1]) if "--wait" in args else 30.0
    t0 = time.perf_counter()
    index, others = find(prefix)
    while index is None and time.perf_counter() - t0 < wait:
        time.sleep(0.5)
        index, others = find(prefix)
    if index is None:
        print("no MIDI input named %s... in %.0f s, %d other inputs" % (prefix, wait, others))
        return
    print("MIDI input %d matched %.1f s in, %d other inputs" % (index, time.perf_counter() - t0, others))
    h = wt.HANDLE()
    r = winmm.midiInOpen(ctypes.byref(h), index, callback, 0, CALLBACK_FUNCTION)
    if r != 0:
        print("midiInOpen failed: %d" % r)
        return
    winmm.midiInStart(h)
    print("reading from %s for %.0f s" % (time.strftime("%H:%M:%S"), secs))
    time.sleep(secs)
    winmm.midiInStop(h)
    winmm.midiInClose(h)
    with lock:
        print("note on %d, note off %d, control change %d, other %d" % (counts["on"], counts["off"], counts["cc"], counts["other"]))
        if notes:
            print("notes: " + ", ".join("%d x%d" % (k, v) for k, v in sorted(notes.items())))
        for (ch, num), (lo, hi, n) in sorted(ccs.items()):
            print("channel %d controller %d: %d changes, values %d to %d" % (ch + 1, num, n, lo, hi))


if __name__ == "__main__":
    main()
