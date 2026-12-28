#!/usr/bin/env python3
"""Reads the haptic tones out of a stand-in's log, the "out" and "setup"
lines persona.c prints (tools/usb-gadget) and the "out" and "set" lines
uhid-persona.c prints under "log whole".

It reads each report as the pads' own side and other projects' code read it:

- 8f, the 2015 Steam Controller's and the Steam Deck's haptic pulse, a feature
  report: the pad, how long a pulse is on and off in microseconds and how many
  follow, then the gain in decibels where the length covers it
  (MsgFireHapticPulse, the SDL fork's hidapi/steam/controller_structs.h 72-80
  at 7bd9f13988). The frequency is one over a pulse's on and off time. No
  pulses is a stop.
- 83, the 2026 Steam Controller's tone, an output report: the side, the gain
  in decibels, the frequency, how long, and the modulation (MsgHapticLfoTone,
  the same file). SteamHapticsSinger stops a side with the gain at 80
  (main.cpp 252-258).
- 86 and 88, the same pad's sample stream: 86 is one operation, a stop at 1
  and a start at 2, a target and a format (steam-controller-stuff,
  dissector.lua 158-196), and 88 is a length and then 31 bytes a side
  (TritonLib, TritonController.cpp 100-125). The format's lowest two bits
  halve the 8000 samples a second once each, and from 8 on a sample is one
  byte of mu-law.
- 03 01, an SInput pad's haptics: the type, then for type 1 two pairs a side
  of a frequency and an amplitude out of 65535, left first (SINPUT-LIB-HID,
  sinput_lib_protocol.c 217-257 and 490-526).

Usage: tone-read.py LOG [FROM [TO]]   prints each tone of each pad or side
       tone-read.py --wait N LOG      ends when the Nth tone begins
       tone-read.py --self-test"""
import math
import re
import sys
import time

LINE = re.compile(r"^(\d+\.\d+) (out(?: 0x[0-9a-f]{2})?|set 0[23]|setup 21 09 [^>]*-> data \d+:)((?: [0-9a-f]{2})+)$")


def le16(b, at):
    return b[at] | b[at + 1] << 8


def signed(v, bits):
    return v - (1 << bits) if v >> (bits - 1) else v


def mu_law(b):
    b = ~b & 255
    t = (((b & 15) << 3) + 0x84) << ((b & 0x70) >> 4)
    return (0x84 - t if b & 0x80 else t - 0x84) / 32768.0


def parse(line):
    """The time, how it was sent and the report with no leading 00."""
    m = LINE.match(line.rstrip("\n"))
    if not m:
        return None
    data = bytes.fromhex(m.group(3))
    if data and data[0] == 0:
        data = data[1:]
    how = m.group(2)
    # The report type is wValue's high byte, the fourth of a setup packet.
    kind = "02" if how.startswith("out") else how[4:6] if how.startswith("set ") else how[15:17]
    way = "output" if how.startswith("out") else "feature" if kind == "03" else "output by SET_REPORT"
    return float(m.group(1)), way, data


def voices(data):
    """The voice, frequency and strength each report sets, 0 Hz for a stop."""
    if not data:
        return
    if data[0] == 0x8F and len(data) >= 9:
        size, period, count = data[1], le16(data, 3) + le16(data, 5), le16(data, 7)
        gain = signed(le16(data, 9), 16) if size >= 9 else None
        on = count > 0 and period > 0
        yield "pad %d" % data[2], 1e6 / period if on else 0.0, gain if on else None, "dB"
    elif data[0] == 0x83 and len(data) >= 10:
        gain = signed(data[2], 8)
        on = gain != -128 and le16(data, 5) != 0
        yield "side %d" % data[1], float(le16(data, 3)) if on else 0.0, gain if on else None, "dB"
    elif data[0] == 0x03 and len(data) >= 19 and data[1] == 1 and data[2] == 1:
        for name, at in (("left", 3), ("right", 11)):
            for pair in (0, 1):
                hz, amp = le16(data, at + 4 * pair), le16(data, at + 4 * pair + 2)
                yield "%s %d" % (name, pair + 1), float(hz) if amp else 0.0, amp / 65535.0 if amp else None, "of full"


def sides(data, mode):
    """The left and right samples of a report 88 in a stream's format."""
    n = data[1]
    if mode is not None and mode >= 8:
        return [[mu_law(b) for b in side[:n]] for side in (data[2:33], data[33:64])]
    return [[signed(le16(side, i), 16) / 32768.0 for i in range(0, n - 1, 2)] for side in (data[2:33], data[33:64])]


class Tone:
    """One voice from a start to its stop."""

    def __init__(self, t):
        self.start, self.end, self.sent, self.held, self.last = t, None, [], {}, None

    def set(self, t, hz, strength):
        self.hold(t)
        self.sent.append(t)
        self.last = (round(hz, 1), None if strength is None else round(strength, 2), t)

    def hold(self, t):
        if self.last:
            key = self.last[:2]
            self.held[key] = self.held.get(key, 0.0) + t - self.last[2]

    def line(self, unit):
        (hz, strength), long = max(self.held.items(), key=lambda kv: kv[1])
        gaps = sorted(b - a for a, b in zip(self.sent, self.sent[1:]))
        every = ", every %.0f ms" % (1000 * gaps[len(gaps) // 2]) if gaps else ""
        power = "" if strength is None else (" %+d dB" % strength if unit == "dB" else " strength %.2f" % strength)
        stop = "stop at %.3f" % self.end if self.end else "NO STOP"
        return "%.3f for %.2f s: %.1f Hz%s held %.2f s, sent %d times%s, %s" % (
            self.start, (self.end or self.last[2]) - self.start, hz, power, long, len(self.sent), every, stop)


def loud(samples, times, rate=8000, floor=0.01, quiet=0.08):
    """The loud stretches of a sample stream: when, how long, Hz, peak, RMS."""
    step = rate // 50
    level = [max(abs(v) for v in samples[i:i + step]) > floor for i in range(0, max(0, len(samples) - step + 1), step)]
    i = 0
    while i < len(level):
        if not level[i]:
            i += 1
            continue
        j = last = i
        while j < len(level) and (j - last) * step < quiet * rate:
            if level[j]:
                last = j
            j += 1
        part = samples[i * step:(last + 1) * step]
        middle = part[len(part) // 4:len(part) - len(part) // 4] or part
        rises = [k for k in range(1, len(middle)) if middle[k - 1] < 0 <= middle[k]]
        hz = (len(rises) - 1) * rate / (rises[-1] - rises[0]) if len(rises) > 1 else 0.0
        yield times[i * step], len(part) / rate, hz, max(abs(v) for v in middle), math.sqrt(sum(v * v for v in middle) / len(middle))
        i = last + 1


def report(rows):
    tones, units, open_now, counts, other = {}, {}, {}, {}, {}
    mode, stream = None, None
    out = []

    def close_stream():
        nonlocal stream
        if stream:
            t0, t1, left, right, times, n, hertz = stream
            rate = (n - 1) / (t1 - t0) if t1 > t0 else 0
            out.append("samples from %.3f to %.3f: %d reports, %.1f a second, both sides alike %s" % (t0, t1, n, rate, left == right))
            for at, length, hz, peak, rms in loud(left, times, hertz):
                out.append("  loud at %.3f for %.2f s: %.1f Hz peak %.3f rms %.3f" % (at, length, hz, peak, rms))
        stream = None

    for t, way, data in rows:
        kind = "%02x" % data[0] if data else "empty"
        counts[(kind, way, len(data))] = counts.get((kind, way, len(data)), 0) + 1
        found = False
        for voice, hz, strength, unit in voices(data):
            found = True
            units[voice] = unit
            now = open_now.get(voice)
            if hz:
                if not now:
                    now = open_now[voice] = Tone(t)
                    tones.setdefault(voice, []).append(now)
                now.set(t, hz, strength)
            elif now:
                now.hold(t)
                now.end = t
                del open_now[voice]
        if data and data[0] == 0x86 and len(data) >= 4:
            found = True
            if data[1] == 1:
                close_stream()
            else:
                mode = data[3]
            out.append("%.3f stream %s, target %d%s" % (t, "stop" if data[1] == 1 else "start", data[2],
                                                       "" if data[1] == 1 else ", format %d" % data[3]))
        elif data and data[0] == 0x88 and len(data) >= 64:
            found = True
            left, right = sides(data, mode)
            if not stream:
                stream = [t, t, [], [], [], 0, 8000 >> ((mode or 0) & 3)]
            stream[1] = t
            stream[2] += left
            stream[3] += right
            stream[4] += [t] * len(left)
            stream[5] += 1
        if not found:
            other[data[:3].hex(" ")] = other.get(data[:3].hex(" "), 0) + 1
    close_stream()
    for (kind, way, size), n in sorted(counts.items()):
        print("reports %s by %s, %d bytes: %d" % (kind, way, size, n))
    if other:
        print("other reports, by their first bytes: " + ", ".join("%s x%d" % kv for kv in sorted(other.items())))
    for voice in sorted(tones):
        print("%s:" % voice)
        for tone in tones[voice]:
            if tone.end is None:
                tone.hold(rows[-1][0])
            print("  " + tone.line(units[voice]))
    for line in out:
        print(line)


def wait(n, path):
    begun, on, last_loud, mode = 0, set(), 0.0, None
    with open(path, encoding="ascii", errors="replace") as f:
        while True:
            line = f.readline()
            if not line:
                time.sleep(0.005)
                continue
            row = parse(line) if line.endswith("\n") else None
            if not row:
                continue
            t, _, data = row
            for voice, hz, _, _ in voices(data):
                if hz and voice not in on:
                    if not on:
                        begun += 1
                    on.add(voice)
                elif not hz:
                    on.discard(voice)
            if data and data[0] == 0x86 and len(data) >= 4 and data[1] != 1:
                mode = data[3]
            if data and data[0] == 0x88 and len(data) >= 64 and max(map(abs, sides(data, mode)[0]), default=0) > 0.02:
                if t - last_loud > 0.25:
                    begun += 1
                last_loud = t
            if begun >= n:
                print("tone %d began at %.3f" % (begun, t))
                return


def self_test():
    def near(got, want):
        assert abs(got - want) < 0.05, (got, want)
    # SteamControllerSinger's A4 (main.cpp 100-134): 495483 / 440 is 1126,
    # split by 255 into 106 and 4, so 1130 microseconds on and off.
    v = list(voices(parse("1.000000 setup 21 09 00 03 02 00 40 00 -> data 64: 8f 07 00 6a 04 6a 04 80 80" + " 00" * 55)[2]))
    assert v[0][0] == "pad 0" and v[0][2] is None
    near(v[0][1], 1e6 / 2260)
    # The same command with no pulses, its stop.
    assert next(voices(bytes.fromhex("8f0700" + "6a046a040000") + bytes(55)))[1] == 0
    # SteamHapticsSinger's A4 on side 3 (main.cpp 252-270): 449 as 194 and 1.
    v = next(voices(bytes.fromhex("8303 00 c201 ff7f 0000 00".replace(" ", "")) + bytes(54)))
    assert v[0] == "side 3" and v[1] == 450 and v[2] == 0
    assert next(voices(bytes.fromhex("83038000000080000000") + bytes(54)))[1] == 0
    # SInput type 1, the left side's first pair at 320 Hz and half strength.
    v = list(voices(bytes.fromhex("030101 4001 0080 0000 0000 a000 ffff 0000 0000".replace(" ", "")) + bytes(29)))
    assert v[0][1] == 320 and abs(v[0][2] - 0.5) < 0.001 and v[1][1] == 0 and v[2][1] == 160 and v[2][2] == 1
    assert parse("5.5 out 00 8f 01")[2] == bytes([0x8F, 1]) and parse("5.5 set 03 00 8f")[1] == "feature"
    assert parse("5.5 setup 21 09 00 03 02 00 40 00 -> data 2: 8f 01")[1] == "feature"
    assert parse("5.5 setup 21 09 80 02 00 00 40 00 -> data 2: 80 01")[1] == "output by SET_REPORT"
    assert parse("5.5 setup 21 09 03 02 03 00 40 00 -> data 2: 03 01")[1] == "output by SET_REPORT"
    # G.711's mu-law: 255 and 127 are 0, 128 is the highest and 0 the lowest.
    assert mu_law(255) == 0 and mu_law(127) == 0 and mu_law(128) == 32124 / 32768 and mu_law(0) == -32124 / 32768
    tone = [math.sin(2 * math.pi * 160 * i / 8000) * 0.5 for i in range(8000)]
    got = list(loud([0.0] * 800 + tone + [0.0] * 4000, [i / 8000 for i in range(12800)]))
    assert len(got) == 1 and abs(got[0][2] - 160) < 0.5 and abs(got[0][3] - 0.5) < 0.01 and abs(got[0][1] - 1) < 0.03, got
    print("self-test passed")


if sys.argv[1:] == ["--self-test"]:
    self_test()
elif len(sys.argv) == 4 and sys.argv[1] == "--wait":
    wait(int(sys.argv[2]), sys.argv[3])
elif 2 <= len(sys.argv) <= 4 and sys.argv[1][0] != "-":
    lo = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
    hi = float(sys.argv[3]) if len(sys.argv) > 3 else 1e18
    with open(sys.argv[1], encoding="ascii", errors="replace") as f:
        rows = [r for r in map(parse, f) if r and lo <= r[0] <= hi]
    report(rows) if rows else print("no report in the log")
else:
    sys.exit(__doc__)
