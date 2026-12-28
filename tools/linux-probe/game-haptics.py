#!/usr/bin/env python3
"""A game that plays haptics on PadForge's virtual DualSense, and what of it
reached the grips of a stand-in for a 2026 Steam Controller.

play runs on the computer that the virtual controller is plugged into, a
Linux one with aplay, as a user who may open sound cards and hidraw nodes. It
waits a minute at most for the DualSense's sound card and plays it a track of
four channels, as a game with haptics does: 1000 Hz for the speaker on the
first two, and for the grips 100 Hz on the third and 160 Hz on the fourth for
three seconds, then nothing for half a second and 100 Hz on the third alone
for one second. With "effects" it then drives both rumble motors for a second,
gives the right trigger a vibration of 100 Hz for four and turns it off, and
at last sets it again and ends, as a game does that is closed or crashes, all
by the output report a game sends (dualsense_output_report_common,
hid-playstation.c).

read takes the stand-in's log (persona.c with a file of tone-personas.py). The
third channel has to come in the left grip and the fourth in the right one,
each at its own frequency, for as long as the game played it and without a
break, and the speaker's 1000 Hz in neither. One torn place in a stretch is
right: a second into an effect with no silent moment, PadForge blends away
what waits beyond need (HapticPlayoutRing.cs, Blend), and a computer with much
to do is late once. With "effects" the heavy motor has to come as 52 Hz on the
left and the light one as 74 Hz on the right with no rumble report beside them
(TritonGripRumble.cs), and the trigger's vibration in the right grip alone,
for a stand-in that pulls that trigger over and over. It has to end with the
game's off, and fifteen seconds after the last word of a game that is gone
(ExternalClaimLapseMs, UserEffectsDispatcher.cs). A line with FAIL for each
that is otherwise.

Usage: game-haptics.py play [effects]
       game-haptics.py read LOG [effects]"""
import array
import glob
import importlib.util
import math
import os
import subprocess
import sys
import tempfile
import time
import wave

RATE = 48000


def text(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError:
        return ""


def card():
    """The number of the virtual DualSense's sound card, once its node is there."""
    for c in glob.glob("/sys/class/sound/card*"):
        up = os.path.realpath(c + "/device/..")
        if [text(up + "/idVendor").strip(), text(up + "/idProduct").strip()] == ["054c", "0ce6"]:
            number = c.rsplit("card", 1)[1]
            if os.path.exists("/dev/snd/pcmC%sD0p" % number):
                return number


def part(seconds, speaker, left, right):
    out = array.array("h")
    for i in range(int(seconds * RATE)):
        t = 2 * math.pi * i / RATE
        s = int(3000 * math.sin(1000 * t)) if speaker else 0
        out.extend((s, s, int(16000 * math.sin(left * t)), int(16000 * math.sin(right * t))))
    return out


def effects():
    node = next(("/dev/" + n.rsplit("/", 1)[1] for n in glob.glob("/sys/class/hidraw/hidraw*")
                 if "0000054C:00000CE6" in text(n + "/device/uevent")), None)
    if not node:
        sys.exit("FAIL: the virtual DualSense has no hidraw node")

    def send(flags, motors=(0, 0), trigger=b""):
        with open(node, "wb", buffering=0) as f:
            f.write(bytes((2, flags, 0) + motors).ljust(11, b"\0") + trigger.ljust(37, b"\0"))

    time.sleep(1)
    send(3, (255, 255))
    time.sleep(1)
    send(3)
    time.sleep(1.2)
    # Every tenth of the pull at full strength, then the frequency.
    vibration = bytes((0x26, 0xFF, 0x03, 0xFF, 0xFF, 0xFF, 0x3F, 0, 0, 100, 0))
    send(4, trigger=vibration)
    time.sleep(4)
    send(4, trigger=bytes((5,)))
    print("the game turned its trigger effect off at %.3f" % time.monotonic(), flush=True)
    time.sleep(1.2)
    send(4, trigger=vibration)
    print("the game ended with the effect on at %.3f" % time.monotonic(), flush=True)


def play(more):
    until = time.monotonic() + 60
    while not (number := card()):
        if time.monotonic() > until:
            sys.exit("FAIL: no virtual DualSense with a sound card reached the computer")
        time.sleep(0.2)
    time.sleep(1.5)
    silent, whole, left = (0, 0, 0), (1, 100, 160), (0, 100, 0)
    track = part(0.3, *silent) + part(3, *whole) + part(0.5, *silent) + part(1, *left) + part(0.5, *silent)
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        with wave.open(f.name, "wb") as w:
            w.setparams((4, 2, RATE, 0, "NONE", ""))
            w.writeframes(track.tobytes())
        print("the game plays from %.3f" % time.monotonic(), flush=True)
        r = subprocess.run(["aplay", "-q", "-D", "hw:%s,0" % number, f.name], capture_output=True, text=True)
    print("the game's sound ended at %.3f%s" % (time.monotonic(), "" if r.returncode == 0 else ", FAIL: aplay: " + r.stderr.strip()[:300]),
          flush=True)
    if more:
        effects()


def reader():
    spec = importlib.util.spec_from_file_location("tones", os.path.join(os.path.dirname(os.path.abspath(__file__)), "tone-read.py"))
    tones = importlib.util.module_from_spec(spec)
    keep, sys.argv = sys.argv, ["tone-read.py", "--self-test"]
    spec.loader.exec_module(tones)
    sys.argv = keep
    return tones


def strength(part, hz, rate):
    """How strong one frequency is in a piece of samples and how strong the rest, each as the peak of a sine."""
    w, n = 2 * math.pi * hz / rate, len(part)
    a = 2 / n * sum(v * math.sin(w * i) for i, v in enumerate(part))
    b = 2 / n * sum(v * math.cos(w * i) for i, v in enumerate(part))
    rest = sum((v - a * math.sin(w * i) - b * math.cos(w * i)) ** 2 for i, v in enumerate(part))
    return math.hypot(a, b), math.sqrt(2 * rest / n)


def fail(words):
    print("FAIL: " + words)


def heard(side, found, samples, when, rate, wanted):
    """The track's stretches in one grip against what the game played."""
    if len(found) < len(wanted):
        return fail("the %s grip has %d stretches to feel, not %d" % (side, len(found), len(wanted)))
    for (at, length, hz, peak, _), (long, tone) in zip(found, wanted):
        if abs(length - long) > 0.08 or abs(hz - tone) > 1:
            fail("the %s grip got %.2f s of %.1f Hz, not %.2f s of %d Hz" % (side, length, hz, long, tone))
        first, size = next(i for i, t in enumerate(when) if t >= at) + rate // 50, rate // 20
        torn, count = [], 0
        for i in range(first, first + int((length - 0.06) * rate) - size, size):
            s, rest = strength(samples[i:i + size], tone, rate)
            if s < 0.9 * peak or rest > 0.1 * s:
                torn.append(count)
            count += 1
        leak = strength(samples[first:first + rate // 2], 1000, rate)[0]
        print("  %s, %d Hz: whole in %d of %d twentieths of a second%s, the speaker's 1000 Hz at %.4f" % (
            side, tone, count - len(torn), count, torn and ", not at " + ", ".join("%.2f" % (0.02 + n / 20) for n in torn) or "", leak))
        if torn and torn[-1] - torn[0] > 1:
            fail("the %s grip's %d Hz are not whole" % (side, tone))
        if leak > 0.01:
            fail("the speaker's sound is in the %s grip" % side)


def read(log, more):
    tones = reader()
    with open(log, encoding="ascii", errors="replace") as f:
        rows = [r for r in map(tones.parse, f) if r]
    left, right, when, rate, mode = [], [], [], 8000, 0
    for t, _, d in rows:
        if d and d[0] == 0x86 and len(d) >= 4 and d[1] == 2:
            mode, rate = d[3], 8000 >> (d[3] & 3)
        elif d and d[0] == 0x88 and len(d) >= 64:
            for out, side in ((left, d[2:33]), (right, d[33:64])):
                if mode >= 8:
                    out += [tones.mu_law(b) for b in side[:d[1]]]
                else:
                    out += [tones.signed(tones.le16(side, i), 16) / 32768.0 for i in range(0, d[1] - 1, 2)]
            when += [t] * (len(right) - len(when))
    print("%.1f s of samples at %d a second, format %d" % (len(left) / rate, rate, mode))
    found = {}
    for name, samples in (("left", left), ("right", right)):
        found[name] = [f for f in tones.loud(samples, when, rate, floor=0.02, quiet=0.1) if f[1] > 0.05]
        for at, length, hz, peak, _ in found[name]:
            print("  the %s grip at %.3f for %.2f s: %.1f Hz peak %.3f" % (name, at, length, hz, peak))
    track = {"left": [(3, 100), (1, 100)], "right": [(3, 160)]}
    heard("left", found["left"], left, when, rate, track["left"])
    heard("right", found["right"], right, when, rate, track["right"])
    rest = {name: found[name][len(track[name]):] for name in found}
    if not more:
        for name in rest:
            if rest[name]:
                fail("the %s grip has %d more" % (name, len(rest[name])))
        return
    for name, hz, peak in (("left", 52, 0.56), ("right", 74, 0.40)):
        if not rest[name] or abs(rest[name][0][2] - hz) > 1.5 or not 0.9 < rest[name][0][1] < 1.5 or abs(rest[name][0][3] - peak) > 0.05:
            fail("the game's rumble did not come as %d Hz in the %s grip" % (hz, name))
        elif any(rest[name][0][0] - 0.2 < t < rest[name][0][0] + rest[name][0][1] for t, _, d in rows if d and d[0] == 0x80 and any(d[1:])):
            fail("a rumble report beside the tone")
    if len(rest["left"]) > 1:
        fail("the left grip plays the right trigger's effect")
    # Between two pulls the grip rests for a moment. An effect's end is a longer one.
    pulls = []
    for at, length, hz, _, _ in rest["right"][1:]:
        if abs(hz - 100) > 6:
            fail("the right grip plays %.1f Hz for the trigger's 100" % hz)
        if pulls and at - pulls[-1][1] < 0.5:
            pulls[-1][1] = at + length
        else:
            pulls.append([at, at + length])
    lengths = [end - at for at, end in pulls]
    print("  the trigger's effect was to feel for " + (" and ".join("%.2f s" % n for n in lengths) or "no time"))
    if len(lengths) != 2 or not 3.7 < lengths[0] < 4.5 or not 14.5 < lengths[1] < 16:
        fail("the trigger's effect was not there for 4 seconds until the game's off and then for 15 after the game was gone")


if __name__ == "__main__":
    if sys.argv[1:2] == ["play"] and sys.argv[2:] in ([], ["effects"]):
        play(sys.argv[2:])
    elif sys.argv[1:2] == ["read"] and len(sys.argv) in (3, 4) and sys.argv[3:] in ([], ["effects"]):
        read(sys.argv[2], sys.argv[3:])
    else:
        sys.exit(__doc__)
