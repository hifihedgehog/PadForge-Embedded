#!/usr/bin/env python3
"""The computer's side of CoreCheck --host-sound (tools/box/corecheck/HostSoundCheck.cs).

Plays a sound that counts its frames to the presented controller's sound card
with aplay, records the card's microphone with arecord at the same time, and
says whether the microphone's count came whole. Run it on the machine the
controller is plugged into, the board itself on a loopback port.

Usage: host-sound.py SECONDS USB_PATH [--no-mic] [--no-play]
USB_PATH is a sysfs folder above the controller, such as
/sys/devices/platform/isohcd.0. The sound goes to the card's hw device, with
no converter in between.
"""
import array, glob, os, subprocess, sys, time

def card(usb):
    for c in glob.glob(usb + "/usb*/*-*/*:*/sound/card*"):
        return int(c.rsplit("card", 1)[1])
    return None

def counted(frames, channels):
    """Channel 0 holds the count's low 15 bits and channel 1 the next 15."""
    a = array.array("h", bytes(2 * channels * frames))
    a[0::channels] = array.array("h", (i & 0x7fff for i in range(1, frames + 1)))
    a[1::channels] = array.array("h", (i >> 15 & 0x7fff for i in range(1, frames + 1)))
    return a.tobytes()

def check(raw):
    a = array.array("h")
    a.frombytes(raw[:len(raw) // 4 * 4])
    low, high = a[0::2], a[1::2]
    last, breaks, silent, frames, jumped = None, 0, 0, 0, 0
    for l, h in zip(low, high):
        n = (l & 0x7fff) | (h & 0x7fff) << 15
        if last is None:
            if n:
                last = n
                frames = 1
            continue
        frames += 1
        if n == last + 1:
            last = n
        elif n == 0:
            silent += 1
        else:
            breaks += 1
            jumped += n - last - 1
            last = n
    return "frames %d, breaks %d, silent %d, frames the count jumped %d" % (frames, breaks, silent, jumped)

def main():
    seconds, usb = int(sys.argv[1]), sys.argv[2]
    end = time.time() + 30
    while card(usb) is None and time.time() < end:
        time.sleep(0.2)
    n = card(usb)
    if n is None:
        print("HOST no sound card under", usb)
        return 1
    time.sleep(1)
    dev = "hw:%d,0" % n
    raw = "/dev/shm/host-sound-%d.raw" % os.getpid()
    rec = "/dev/shm/host-sound-%d.rec" % os.getpid()
    jobs = []
    try:
        if "--no-play" not in sys.argv:
            with open(raw, "wb") as f:
                f.write(counted(seconds * 48000, 4))
            jobs.append(("aplay", subprocess.Popen(["aplay", "-q", "-D", dev, "-t", "raw", "-f", "S16_LE", "-r", "48000", "-c", "4", raw])))
        if "--no-mic" not in sys.argv:
            jobs.append(("arecord", subprocess.Popen(["arecord", "-q", "-D", dev, "-t", "raw", "-f", "S16_LE", "-r", "48000", "-c", "2",
                                                      "-d", str(seconds), rec])))
        for name, p in jobs:
            print("HOST", name, "ended with", p.wait(seconds + 30))
        if os.path.exists(rec):
            print("HOST microphone", check(open(rec, "rb").read()))
    finally:
        for path in (raw, rec):
            if os.path.exists(path):
                os.remove(path)
    return 0

if __name__ == "__main__":
    sys.exit(main())
