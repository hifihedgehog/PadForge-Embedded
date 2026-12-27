#!/usr/bin/env python3
"""Plays a game's PID force feedback calls against a presented device, in the
order DirectInput's pid.dll sends them, for a host whose kernel PID driver
does not take the device. Linux's hid-pidff needs the Pool and Block Load
reports in the descriptor (hid-pidff.c 27-36 and 1164-1172), and
HIDMaestro's AddPidFfbBlock leaves them out and answers their reads anyway
(HidDescriptorBuilder.cs 855-866, UsbipEmulatedDevice.Pid.cs 221-293).

The order follows HMaestroFfbDecoder.cs 174-179 at 068605b91: the type-specific report on
block 0, Create New Effect as a feature write, the Block Load read, Set
Effect on the new block, then Effect Operation. The report layouts are the
presented descriptor's, as HMaestroFfbDecoder reads them: Set Effect
[block, type, duration:2, repeat:2, sample period:2, start delay:2, gain,
trigger, enables, direction:2, direction:2, offsets:4] (471-515), Set
Constant Force [block, magnitude:2] (601-613), Effect Operation [block,
operation, loops] (694-710), Device Control [operation] (752-775) and
Device Gain [gain] (816-820).

Usage: pid-host.py VID:PID MODE [SECONDS] [MAGNITUDE] [COUNT]
MODE control sends every report as a class request on the control pipe,
as the PC's USB HID driver sends HidD_GetFeature, HidD_SetFeature and
HidD_SetOutputReport (UsbipEmulatedDevice.Pid.cs 7-11). It takes the
interface from usbhid through usbfs and gives it back at the end. MODE
interrupt sends output reports with write() on the hidraw node, which
uses the interrupt OUT endpoint when the device has one (hidraw.c
146-162), and features with HIDIOCSFEATURE and HIDIOCGFEATURE, which
hidraw sends for any report ID. HIDIOCSOUTPUT takes the same route as
write() (hidraw.c 473-474). Each of COUNT effects (default 1) plays for
SECONDS (default 2) at MAGNITUDE (default 6000 of 10000) and is freed.
Run as root."""
import ctypes
import fcntl
import glob
import os
import struct
import sys
import time


def ioc(direction, kind, nr, size):
    # asm-generic/ioctl.h: _IOC_WRITE 1, _IOC_READ 2
    return (direction << 30) | (size << 16) | (ord(kind) << 8) | nr


class Hidraw:
    """Output reports by write(), features by hidraw's feature ioctls."""

    def __init__(self, vid, pid):
        want = "HID_ID=0003:%08X:%08X" % (vid, pid)
        self.path = None
        for node in sorted(glob.glob("/sys/class/hidraw/hidraw*")):
            with open(node + "/device/uevent") as f:
                if want in f.read().split("\n"):
                    self.path = "/dev/" + os.path.basename(node)
                    break
        if not self.path:
            raise OSError("no hidraw node for %04x:%04x" % (vid, pid))
        self.fd = os.open(self.path, os.O_RDWR)

    def output(self, buf):
        return os.write(self.fd, buf)

    def set_feature(self, buf):
        return fcntl.ioctl(self.fd, ioc(3, "H", 0x06, len(buf)), bytearray(buf))

    def get_feature(self, rid, length):
        buf = bytearray([rid] + [0] * (length - 1))
        n = fcntl.ioctl(self.fd, ioc(3, "H", 0x07, length), buf, True)
        return bytes(buf[:n])

    def close(self):
        os.close(self.fd)


class Control:
    """Every report as a HID class request on the control pipe, through
    usbfs (usbdevice_fs.h 40-48, 138-142, 187, 204-213)."""

    CONTROL = ioc(3, "U", 0, 24)
    CLAIM = ioc(2, "U", 15, 4)
    RELEASE = ioc(2, "U", 16, 4)
    IOCTL = ioc(3, "U", 18, 16)
    DISCONNECT = ioc(0, "U", 22, 0)
    CONNECT = ioc(0, "U", 23, 0)

    def __init__(self, vid, pid, interface=0):
        self.path = None
        for dev in sorted(glob.glob("/sys/bus/usb/devices/*")):
            try:
                with open(dev + "/idVendor") as f:
                    v = int(f.read(), 16)
                with open(dev + "/idProduct") as f:
                    p = int(f.read(), 16)
            except OSError:
                continue
            if (v, p) == (vid, pid):
                with open(dev + "/busnum") as f:
                    bus = int(f.read())
                with open(dev + "/devnum") as f:
                    num = int(f.read())
                self.path = "/dev/bus/usb/%03d/%03d" % (bus, num)
                break
        if not self.path:
            raise OSError("no USB device %04x:%04x" % (vid, pid))
        self.interface = interface
        self.fd = os.open(self.path, os.O_RDWR)
        self._driver(self.DISCONNECT)
        try:
            fcntl.ioctl(self.fd, self.CLAIM, struct.pack("<I", interface))
        except OSError:
            self._driver(self.CONNECT)
            os.close(self.fd)
            raise

    def _driver(self, code):
        try:
            fcntl.ioctl(self.fd, self.IOCTL, struct.pack("<iiQ", self.interface, code, 0))
        except OSError:
            pass  # no driver to take the interface from, or none to give it to

    def _transfer(self, request_type, request, value, data, length):
        buf = ctypes.create_string_buffer(bytes(data), length) if data else ctypes.create_string_buffer(length)
        req = struct.pack("<BBHHHI4xQ", request_type, request, value, self.interface, length, 1000,
                          ctypes.addressof(buf))
        n = fcntl.ioctl(self.fd, self.CONTROL, bytearray(req))
        return n, buf.raw[:max(n, 0)]

    def output(self, buf):
        return self._transfer(0x21, 0x09, 0x0200 | buf[0], buf, len(buf))[0]

    def set_feature(self, buf):
        return self._transfer(0x21, 0x09, 0x0300 | buf[0], buf, len(buf))[0]

    def get_feature(self, rid, length):
        return self._transfer(0xA1, 0x01, 0x0300 | rid, None, length)[1]

    def close(self):
        try:
            fcntl.ioctl(self.fd, self.RELEASE, struct.pack("<I", self.interface))
        finally:
            self._driver(self.CONNECT)
            os.close(self.fd)


def main():
    if len(sys.argv) < 3 or sys.argv[2] not in ("control", "interrupt"):
        print(__doc__.split("\n\n")[-1])
        return 2
    vid, pid = (int(x, 16) for x in sys.argv[1].split(":"))
    mode = sys.argv[2]
    seconds = float(sys.argv[3]) if len(sys.argv) > 3 else 2.0
    magnitude = int(sys.argv[4]) if len(sys.argv) > 4 else 6000
    count = int(sys.argv[5]) if len(sys.argv) > 5 else 1
    dev = Control(vid, pid) if mode == "control" else Hidraw(vid, pid)
    print("%s %04x:%04x, %s" % (dev.path, vid, pid, mode))

    def step(name, call, data):
        try:
            print("%-28s %s -> %s" % (name, bytes(data).hex(" "), call(bytes(data))))
        except OSError as e:
            print("%-28s %s -> error %s" % (name, bytes(data).hex(" "), e.strerror))

    def read(name, rid, length):
        try:
            got = dev.get_feature(rid, length)
            print("%-28s %02x -> %s" % (name, rid, got.hex(" ") or "no bytes"))
            return got
        except OSError as e:
            print("%-28s %02x -> error %s" % (name, rid, e.strerror))
            return b""

    status = 0
    try:
        mag = struct.pack("<h", magnitude)
        read("Pool", 0x13, 5)
        step("Device Control reset", dev.output, [0x1C, 4])
        step("Device Control actuators on", dev.output, [0x1C, 1])
        step("Device Gain", dev.output, [0x1D, 255])
        for _ in range(count):
            step("Set Constant Force, block 0", dev.output, [0x15, 0, mag[0], mag[1]])
            step("Create New Effect", dev.set_feature, [0x11, 1, 0, 0])
            load = read("Block Load", 0x12, 5)
            if len(load) < 3 or load[2] != 1:
                print("no effect block")
                status = 1
                break
            block = load[1]
            # Direction 8192 of 32767 is 90 degrees, a force from the east,
            # which the decoder splits toward one side
            # (HMaestroFfbDecoder.cs 358-369 at 7c6027999).
            step("Set Effect", dev.output, [0x11, block, 1, 0xFF, 0xFF, 0, 0, 0, 0, 0, 0, 255, 0xFF,
                                            0x05, 0x00, 0x20, 0, 0, 0, 0, 0, 0])
            step("Set Constant Force", dev.output, [0x15, block, mag[0], mag[1]])
            step("Effect Operation start", dev.output, [0x1A, block, 1, 1])
            time.sleep(seconds)
            step("Effect Operation stop", dev.output, [0x1A, block, 3, 0])
            step("Block Free", dev.output, [0x1B, block])
    finally:
        dev.close()
    return status


if __name__ == "__main__":
    sys.exit(main())
