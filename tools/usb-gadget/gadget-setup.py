"""Creates a test gamepad on the Pi's USB device port through the kernel's configfs
gadget interface and binds it to the device controller, or removes it. Run as root.
Usage: gadget-setup.py [--report-length N] [--interval N]
       gadget-setup.py --remove
The steps and their order follow Documentation/usb/gadget_configfs.rst in the kernel
tree (raspberrypi/linux, rpi-6.18.y). Any gadget left from an earlier run is removed first.
"""
import argparse
import os
import socket
import subprocess
import sys
import time

GADGET = "/sys/kernel/config/usb_gadget/testpad"
FUNCTION = "functions/hid.usb0"
CONFIG = "configs/c.1"

# tinyusb's TUD_HID_REPORT_DESC_GAMEPAD (src/class/hid/hid_device.h): six 8-bit axes,
# an 8-bit hat and 32 buttons. Two vendor-defined bytes follow and carry a report
# counter, which read-pad.py checks on the PC for lost reports. GP2040-CE's NeoGeo
# descriptor places vendor inputs inside a Game Pad collection the same way.
REPORT_DESC = bytes([
    0x05, 0x01, 0x09, 0x05, 0xA1, 0x01,                    # Generic Desktop, Game Pad, Collection (Application)
    0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x32,        # X, Y, Z
    0x09, 0x35, 0x09, 0x33, 0x09, 0x34,                    # Rz, Rx, Ry
    0x15, 0x81, 0x25, 0x7F, 0x95, 0x06, 0x75, 0x08,        # -127 to 127, 6 fields of 8 bits
    0x81, 0x02,                                            # Input (Data, Var, Abs)
    0x05, 0x01, 0x09, 0x39, 0x15, 0x01, 0x25, 0x08,        # Hat switch, 1 to 8
    0x35, 0x00, 0x46, 0x3B, 0x01, 0x95, 0x01, 0x75, 0x08,  # 0 to 315 degrees, 1 field of 8 bits
    0x81, 0x02,                                            # Input (Data, Var, Abs)
    0x05, 0x09, 0x19, 0x01, 0x29, 0x20, 0x15, 0x00,        # Buttons 1 to 32, 0 to 1
    0x25, 0x01, 0x95, 0x20, 0x75, 0x01, 0x81, 0x02,        # 32 fields of 1 bit, Input
    0x06, 0x00, 0xFF, 0x09, 0x20, 0x09, 0x21,              # Vendor page 0xFF00, usages 0x20 and 0x21
    0x15, 0x00, 0x26, 0xFF, 0x00, 0x95, 0x02, 0x75, 0x08,  # 0 to 255, 2 fields of 8 bits
    0x81, 0x02,                                            # Input (Data, Var, Abs)
    0xC0,                                                  # End Collection
])
REPORT_BYTES = 6 + 1 + 4 + 2


def put(rel, value):
    data = value if isinstance(value, bytes) else (str(value) + "\n").encode()
    with open(os.path.join(GADGET, rel), "wb") as f:
        f.write(data)


def remove():
    if not os.path.isdir(GADGET):
        return
    with open(os.path.join(GADGET, "UDC")) as f:
        if f.read().strip():
            put("UDC", "")
    link = os.path.join(GADGET, CONFIG, "hid.usb0")
    if os.path.islink(link):
        os.remove(link)
    for rel in (CONFIG + "/strings/0x409", CONFIG, FUNCTION, "strings/0x409", ""):
        path = os.path.join(GADGET, rel)
        if os.path.isdir(path):
            os.rmdir(path)


def wait_for_udc(seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        names = sorted(os.listdir("/sys/class/udc")) if os.path.isdir("/sys/class/udc") else []
        if names:
            return names[0]
        time.sleep(0.2)
    sys.exit("no USB device controller in /sys/class/udc after %d s" % seconds)


def create(report_length, interval):
    subprocess.run(["modprobe", "libcomposite"], check=True)
    os.mkdir(GADGET)
    put("idVendor", "0x1d6b")
    put("idProduct", "0x0104")
    put("bcdDevice", "0x0100")
    put("bcdUSB", "0x0200")
    os.mkdir(os.path.join(GADGET, "strings/0x409"))
    put("strings/0x409/manufacturer", "PadForge")
    put("strings/0x409/product", "Test pad")
    put("strings/0x409/serialnumber", socket.gethostname())
    os.mkdir(os.path.join(GADGET, FUNCTION))
    put(FUNCTION + "/protocol", 0)
    put(FUNCTION + "/subclass", 0)
    put(FUNCTION + "/report_length", report_length)
    put(FUNCTION + "/no_out_endpoint", 1)
    if interval is not None:
        put(FUNCTION + "/interval", interval)
    put(FUNCTION + "/report_desc", REPORT_DESC)
    os.mkdir(os.path.join(GADGET, CONFIG))
    os.mkdir(os.path.join(GADGET, CONFIG, "strings/0x409"))
    put(CONFIG + "/strings/0x409/configuration", "Test pad")
    put(CONFIG + "/MaxPower", 500)
    os.symlink(os.path.join(GADGET, FUNCTION), os.path.join(GADGET, CONFIG, "hid.usb0"))
    udc = wait_for_udc()
    put("UDC", udc)
    return udc


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--report-length", type=int, default=16,
                   help="the endpoint's packet size. Above 13, each 13-byte report goes as a short packet")
    p.add_argument("--interval", type=int, help="bInterval. Left unset, the kernel uses 10 at full speed and 4 at high speed")
    p.add_argument("--remove", action="store_true")
    a = p.parse_args()
    remove()
    if a.remove:
        print("removed")
        return
    if a.report_length < REPORT_BYTES:
        sys.exit("report length must be at least %d" % REPORT_BYTES)
    udc = create(a.report_length, a.interval)
    print("bound to %s: report_length %d, interval %s, descriptor %d bytes"
          % (udc, a.report_length, "kernel default" if a.interval is None else a.interval, len(REPORT_DESC)))


main()
