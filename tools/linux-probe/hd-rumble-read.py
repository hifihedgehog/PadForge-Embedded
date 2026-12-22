"""Reads a switch-standin log and says what the pad was asked to play.

Usage: python3 hd-rumble-read.py LOG [SINCE [UNTIL]]
       python3 hd-rumble-read.py --check rumble_data_table.md

A Switch pad's rumble is 4 bytes for its left side and 4 for its right one,
in output reports 0x10 and 0x01 after the packet number. Each 4 bytes hold a
high band and a low band, each a frequency and an amplitude. The decoding is
dekuNukem's Nintendo_Switch_Reverse_Engineering at ac8093c,
bluetooth_hid_notes.md 43-57 and rumble_data_table.md 1-50, turned round:

- frequency code f = 32 * log2(hz / 10), so hz = 10 * 2 ** (f / 32)
- high band: (f - 0x60) * 4 in 9 bits, byte 0 and bit 0 of byte 1
- low band: f - 0x40 in bits 0 to 6 of byte 2
- amplitude code a: 32 * log2(8.7 * amp) from a = 32 up, 16 * log2(17 * amp)
  from 16 to 31, and the table's own rows under 16
- high band: a * 2 in byte 1, bit 0 aside, at most C8 for a safe 1.0
- low band: 0x40 + a / 2 in byte 3 and the half in bit 7 of byte 2

--check reads every row of that repository's two tables through the decoder.

Reports of the same kind and frequencies in a row are one line: the time of
day, how long they lasted, how many there were and the gaps between them, the
first one's bytes, then each side's frequencies and the lowest and highest
strength. A low band amplitude under 0x40 is not in the table. joycon-singer
writes that form (rumble.h 87-113 at af0292c), and so do PadForge's tones, so
it tells a tone from SDL's own rumble here, and the strength is read from the
high band. SINCE and UNTIL are times of day, HH:MM:SS, that bound the lines
read.
"""
import re
import sys

LOW_ROWS = (0.0, 0.007843, 0.011823, 0.014061, 0.016720, 0.019885, 0.023648, 0.028123,
            0.033442, 0.039771, 0.047296, 0.056246, 0.066886, 0.079542, 0.094592, 0.112491)


def hertz(code):
    return 10 * 2 ** (code / 32)


def strength(code):
    if code < 16:
        return LOW_ROWS[code]
    return 2 ** (code / 16) / 17 if code < 32 else 2 ** (code / 32) / 8.7


def half(b):
    """(high hz, high amplitude, low hz, low amplitude or None) of 4 bytes."""
    low = (b[3] - 0x40) * 2 + (b[2] >> 7)
    return (hertz((b[0] | (b[1] & 1) << 8) / 4 + 0x60), strength((b[1] & 0xFE) // 2),
            hertz((b[2] & 0x7F) + 0x40), strength(low) if low >= 0 else None)


def check(path):
    rows = bad = 0
    for line in open(path, encoding="utf-8"):
        cells = [c.strip().strip("`") for c in line.strip().strip("|").split("|")]
        if len(cells) != 4 or not re.fullmatch(r"[\d.]+", cells[2]):
            continue
        a, b = (bytes.fromhex(c.zfill(2)) if c else b"" for c in cells[:2])
        want = float(cells[2])
        got = []
        if len(b) == 2:  # the amplitude tables: HA byte 1, LA bytes 2-3
            got = [strength(a[0] // 2), half(bytes((0, 0, b[0], b[1])))[3]]
        else:  # the frequency table: HF bytes 0-1, LF byte 2, either empty
            got += [half(bytes((a[0], a[1], 0, 0x40)))[0]] if a else []
            got += [half(bytes((0, 0, b[0], 0x40)))[2]] if b else []
        for g in got:
            rows += 1
            if abs(g - want) > max(0.002 * want, 0.0006):
                bad += 1
                print("row", cells, "decodes to", round(g, 4))
    print(f"{rows} values of the tables checked, {bad} apart")
    return bad


def side(halves):
    """One side of a run, from its reports' 4 bytes for that side."""
    read = [half(b) for b in halves]
    high = [r[1] for r in read]
    text = f"{read[0][0]:.1f} Hz at {min(high):.3f}" + (f" to {max(high):.3f}" if max(high) > min(high) else "")
    text += " past C8" if max(b[1] & 0xFE for b in halves) > 0xC8 else ""
    low = [r[3] for r in read if r[3] is not None]
    return text + f", low band {read[0][2]:.1f} Hz" + (f" at {min(low):.3f} to {max(low):.3f}" if low else "")


NEUTRAL = bytes((0, 1, 0x40, 0x40))


def kind(b):
    """What the 8 rumble bytes are, and what makes two of them one run."""
    if b in (NEUTRAL * 2, bytes(8)):  # hid-nintendo's own requests carry zeros
        return "neutral", b
    name = "tone" if min(b[3], b[7]) < 0x40 else "rumble"
    return name, tuple((h[0], h[1] & 1, h[2] & 0x7F) for h in (b[:4], b[4:]))


def main():
    since, until = (sys.argv + ["", ""])[2:4]
    runs, out = {}, []
    for line in open(sys.argv[1]):
        f = line.split()
        if (since and f[0] < since) or (until and f[0] > until):
            continue
        at = float(f[1])
        r = bytes.fromhex("".join(f[4:])) if f[2] in ("OUT", "SET") else b""
        name, key = kind(r[2:10]) if len(r) >= 10 and r[0] in (1, 0x10) else ("", None)
        if not r or r[0] != 0x10 or not key:
            what = " ".join(f[2:]) if not r else f"subcommand {r[10:12].hex(' ')}" if r[0] == 1 else f"{f[2]} {r[:2].hex(' ')}"
            out.append((at, f[0], what + (f", {f[3]} bytes" if r else "") + (", with a " + name if name in ("tone", "rumble") else "")))
            continue
        # A tone and SDL's rumble may take turns, so each keeps a run of its own.
        lane = name == "tone"
        run = runs.get(lane)
        if not run or run["key"] != (name, key) or at - run["at"][-1] > 200:
            run = runs[lane] = {"key": (name, key), "at": [], "bytes": [], "number": [], "size": f[3]}
            out.append((at, f[0], run))
        run["at"].append(at)
        run["bytes"].append(r[2:10])
        run["number"].append(r[1])
    for _, day, what in sorted(out, key=lambda o: o[0]):
        if isinstance(what, str):
            print(day, what)
            continue
        t, b, n = what["at"], what["bytes"], what["number"]
        gaps = [y - x for x, y in zip(t, t[1:])]
        text = f"{day} {what['key'][0]}, {len(t)} report{'s' * (len(t) > 1)} of {what['size']} bytes"
        if gaps:
            text += f" in {t[-1] - t[0]:.0f} ms, gaps {min(gaps):.1f} to {max(gaps):.1f} ms, mean {sum(gaps) / len(gaps):.2f}"
            skips = sum((y - x) % 16 != 1 for x, y in zip(n, n[1:]))
            text += f", {skips} skips in the packet number" if skips else ""
        print(text + f", {b[0][:4].hex(' ')} | {b[0][4:].hex(' ')}")
        if what["key"][0] != "neutral":
            print("    left ", side([x[:4] for x in b]) if any(x[:4] != NEUTRAL for x in b) else "neutral")
            print("    right", side([x[4:] for x in b]) if any(x[4:] != NEUTRAL for x in b) else "neutral")


if __name__ == "__main__":
    sys.exit(check(sys.argv[2]) != 0 if sys.argv[1] == "--check" else main())
