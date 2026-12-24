#!/usr/bin/env python3
"""A stand-in for the screen of a Flydigi Apex 6 Pro on its cable.

PadForge sends a picture in two steps (FlydigiScreenSender.cs SendSerial and
Upload, 205-300): HID command 31 to the pad, which then adds a USB serial
port, FFAA:5555, and the picture through that port. This program is both
halves. It runs uhid-persona with apex6-wired.persona for the pad, and when
the pad gets command 31 it makes a CDC ACM gadget with those IDs on a second
software controller, so the board itself sees a new ttyACM port. On the
gadget's end it answers as openflydigi's model of the chip does
(tests/test_apex6_screen.py, ScreenChip, at ae1a6f0): each packet's length
field and size are checked, a write must land on erased blocks, and the
answers echo the address. The reset's length and checksum are compared with
the picture that came in (screen_ota.checksum), the picture is kept in a
file, and its size, frames and CRC-32 are printed, for a test to compare with
the picture PadForge meant to send. The port then goes, as the pad's does
when its chip restarts.

Usage: flydigi-screen.py UHID-PERSONA PERSONA UDC SECONDS OUT [--first]
       flydigi-screen.py --pty LINK SECONDS OUT
The first needs root, libcomposite and a free software controller
(dummy_udc.1). With --first the port is there from the start, as after a send
that was cut off. The second is the screen's end alone, on a pseudo terminal
that LINK names, for CoreCheck --screen with a shim built over a folder of
its own (serial-test.c shows how).
"""
import fcntl
import os
import select
import struct
import subprocess
import sys
import time
import tty
import zlib

BASE = 0x120000
ROOT = "/sys/kernel/config/usb_gadget/flydigi-screen"


def put(path, text):
    with open(ROOT + "/" + path, "w") as f:
        f.write(text)


def gadget_up(udc):
    subprocess.run(["modprobe", "libcomposite"], check=True)
    os.mkdir(ROOT)
    for name, value in (("idVendor", "0xffaa"), ("idProduct", "0x5555"), ("bDeviceClass", "0xef"),
                        ("bDeviceSubClass", "0x02"), ("bDeviceProtocol", "0x01")):
        put(name, value)
    os.mkdir(ROOT + "/strings/0x409")
    put("strings/0x409/product", "Screen stand-in")
    os.mkdir(ROOT + "/configs/c.1")
    os.mkdir(ROOT + "/functions/acm.usb0")
    os.symlink(ROOT + "/functions/acm.usb0", ROOT + "/configs/c.1/acm.usb0")
    with open(ROOT + "/functions/acm.usb0/port_num") as f:
        node = "/dev/ttyGS" + f.read().strip()
    put("UDC", udc)
    for _ in range(100):
        if os.path.exists(node):
            break
        time.sleep(0.02)
    fd = os.open(node, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    tty.setraw(fd)
    print("PORT up", flush=True)
    return fd


def gadget_down(fd):
    if fd is not None:
        os.close(fd)
    if not os.path.isdir(ROOT):
        return
    put("UDC", "\n")
    os.unlink(ROOT + "/configs/c.1/acm.usb0")
    os.rmdir(ROOT + "/configs/c.1")
    os.rmdir(ROOT + "/functions/acm.usb0")
    os.rmdir(ROOT + "/strings/0x409")
    os.rmdir(ROOT)
    print("PORT gone", flush=True)


def checksum(data):
    """screen_ota.checksum: a C int, so the division truncates to zero."""
    table = []
    for i in range(256):
        v = i
        for _ in range(8):
            v = (v >> 1) ^ 0xEDB88320 if v & 1 else v >> 1
        table.append(v)
    crc = 0
    for b in data:
        q = abs(crc) // 256 * (1 if crc >= 0 else -1)
        crc = ((crc << 8) ^ table[(q ^ b) & 0xFF]) & 0xFFFFFFFF
        if crc & 0x80000000:
            crc -= 1 << 32
    return crc & 0xFFFFFFFF


class Chip:
    def __init__(self, out):
        self.out, self.waiting, self.count = out, b"", 0
        self.memory, self.erased, self.config = bytearray(), set(), None

    def take(self, data):
        """The replies to what came in, and whether the picture is in."""
        self.waiting += data
        replies, done = [], False
        while len(self.waiting) >= 3:
            op, length = struct.unpack("<BH", self.waiting[:3])
            size = {11: 7, 10: 3, 3: 7, 12: 11}.get(op)
            if op == 5:
                if len(self.waiting) < 9:
                    break
                size = 9 + struct.unpack("<H", self.waiting[7:9])[0]
            if size is None:
                raise ValueError("unexpected opcode %d" % op)
            if len(self.waiting) < size:
                break
            body, self.waiting = self.waiting[3:size], self.waiting[size:]
            self.count += 1
            if length != {11: 4, 10: 6, 3: 6, 12: 8}.get(op, size):
                raise ValueError("opcode %d carries the length %d" % (op, length))
            if op == 11:
                self.config, self.erased = tuple(body), set()
                self.memory = bytearray(body[1] * 25604)
                replies.append(b"\0\x0b\x04\0" + struct.pack("<I", BASE))
            elif op == 10:
                replies.append(b"\0\x0a\x04\0\x03\x02\x00\x01")
            elif op == 3:
                at = struct.unpack("<I", body)[0] - BASE
                if at < 0 or at % 4096 or at >= len(self.memory):
                    raise ValueError("an erase at %d" % at)
                self.erased.add(at)
                n = min(4096, len(self.memory) - at)
                self.memory[at:at + n] = b"\xff" * n
                replies.append(b"\0\x03\x04\0" + body)
            elif op == 5:
                at, n = struct.unpack("<IH", body[:6])
                at -= BASE
                if not 0 < n <= 55 or at < 0 or at + n > len(self.memory):
                    raise ValueError("a write of %d at %d" % (n, at))
                if any(a // 4096 * 4096 not in self.erased for a in (at, at + n - 1)):
                    raise ValueError("a write at %d, which was not erased" % at)
                self.memory[at:at + n] = body[6:]
                replies.append(b"\0\x05\x06\0" + body[:6])
            else:
                size, crc = struct.unpack("<II", body)
                data = bytes(self.memory)
                heads = all(data[i:i + 4] == b"\x04\x80\x02\x0a" for i in range(0, len(data), 25604))
                print("PICTURE type %d frames %d rate %d bytes %d packets %d crc32 %08x" % (
                    self.config[0], self.config[1], self.config[2], len(data), self.count, zlib.crc32(data)))
                print("RESET length %s checksum %s frame heads %s" % (
                    "right" if size == len(data) else "WRONG", "right" if crc == checksum(data) else "WRONG",
                    "right" if heads else "WRONG"), flush=True)
                with open(self.out, "wb") as f:
                    f.write(data)
                replies.append(b"\0\x0c")
                done, self.count = True, 0
        return replies, done


def alone():
    """The chip on a pseudo terminal, with no pad and no USB."""
    link, seconds, out = sys.argv[2:5]
    end = time.monotonic() + float(seconds)
    master, port = os.openpty()
    tty.setraw(port)
    if os.path.lexists(link):
        os.unlink(link)
    os.symlink(os.ttyname(port), link)
    chip = Chip(out)
    while time.monotonic() < end:
        if select.select([master], [], [], 0.2)[0]:
            replies, done = chip.take(os.read(master, 4096))
            for r in replies:
                os.write(master, r)
            if done:
                # the port held open here keeps the box's exclusive mark
                # past the box's own close (TIOCNXCL)
                fcntl.ioctl(port, 0x540D)


def main():
    if sys.argv[1] == "--pty":
        alone()
        return
    persona, pad_file, udc, seconds, out = sys.argv[1:6]
    end = time.monotonic() + float(seconds)
    pad = subprocess.Popen([persona, pad_file, seconds], stdout=subprocess.PIPE, stdin=subprocess.DEVNULL)
    os.set_blocking(pad.stdout.fileno(), False)
    chip, text, gone_at = Chip(out), b"", None
    port = gadget_up(udc) if "--first" in sys.argv else None
    try:
        while time.monotonic() < end and pad.poll() is None:
            ready, _, _ = select.select([pad.stdout] + ([port] if port is not None else []), [], [], 0.1)
            if gone_at and time.monotonic() > gone_at:
                gadget_down(port)
                port = gone_at = None
                continue
            if pad.stdout in ready:
                text += os.read(pad.stdout.fileno(), 65536)
                while b"\n" in text:
                    line, text = text.split(b"\n", 1)
                    if line.startswith(b"OUTPUT") and b" 3=1f" in line:
                        print("COMMAND 31", flush=True)
                        if port is None:
                            port = gadget_up(udc)
            if port is not None and port in ready:
                try:
                    data = os.read(port, 4096)
                except (BlockingIOError, OSError):
                    time.sleep(0.01)
                    continue
                if not data:
                    time.sleep(0.01)
                    continue
                replies, done = chip.take(data)
                for r in replies:
                    os.write(port, r)
                if done:
                    gone_at = time.monotonic() + 1.0
    finally:
        pad.terminate()
        pad.wait()
        gadget_down(port)


if __name__ == "__main__":
    main()
