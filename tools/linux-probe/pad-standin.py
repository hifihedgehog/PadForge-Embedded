#!/usr/bin/env python3
"""A stand-in for a Wii Remote or a 2026 Steam Controller on Bluetooth.

uhid makes the pad on the Bluetooth bus with the real one's report descriptor,
so the kernel, SDL and PadForge read it as they read a paired one. No Bluetooth
link takes part. Every output and feature report that reaches it goes into LOG,
one JSON line each with the seconds since the start, so a run can compare the
bytes with the references. It presses nothing.

  pad-standin.py wii|steam SECONDS LOG

wii    A Wii Remote (057E:0306) with no extension and no Motion Plus. It
       answers status requests, memory reads and register writes as Dolphin's
       emulated remote does (Core/HW/WiimoteEmu/EmuSubroutines.cpp at
       0d93fc0355), and streams the data mode it is given.
steam  A 2026 Steam Controller on Bluetooth (28DE:1303). Its battery says it
       discharges for five seconds and charges for five, over and over, so a
       run sees the plug edges Quick Charge acts on. The power-off command
       turns it off, and the pad leaves half a second later.

Run as root. The end, or a signal, takes the pad away.
"""
import json
import os
import select
import signal
import struct
import sys
import time

# The remote's HID descriptor: dolphin Core/IOS/USB/Bluetooth/WiimoteHIDAttr.cpp
# 28-49 at 0d93fc0355. Output reports 0x11 to 0x1A and input reports 0x20 to
# 0x3F, each with its data length in bytes.
WII_OUTPUTS = {0x11: 1, 0x12: 2, 0x13: 1, 0x14: 1, 0x15: 1, 0x16: 21, 0x17: 6, 0x18: 21, 0x19: 1, 0x1A: 1}
WII_INPUTS = {0x20: 6, 0x21: 21, 0x22: 4, 0x30: 2, 0x31: 5, 0x32: 10, 0x33: 17, 0x34: 21, 0x35: 21, 0x36: 21,
              0x37: 21, 0x3D: 21, 0x3E: 21, 0x3F: 21}
WII_DESCRIPTOR = (
    bytes.fromhex("05010905a10185101500 26ff00 7508 9501 0600ff 0901 9100")
    + b"".join(bytes([0x85, i, 0x95, n, 0x09, 0x01, 0x91, 0x00]) for i, n in WII_OUTPUTS.items())
    + b"".join(bytes([0x85, i, 0x95, n, 0x09, 0x01, 0x81, 0x00]) for i, n in WII_INPUTS.items())
    + b"\xC0")

# HIDMaestro profiles/valve/steam-controller-2.json: a mouse, a keyboard and
# the pad's own collection, whose feature report 1 is 64 bytes with its ID.
STEAM_DESCRIPTOR = bytes.fromhex(
    "05010902a10185400901a100050919012902150025017501950281027506950181010501093009311581257f750895028106950109388106"
    "050c0a380295018106c0c005010906a1018541050719e029e71500250175019508810281011900296515002565750895068100c0"
    "0600ff0901a1018542150026ff0075089535094281028544150026ff0075089505094481028579150026ff00750895010979810285431500"
    "26ff007508950e09438102857b150026ff007508950c097b81028545150026ff007508952d094581028580150026ff007508950909809102"
    "8581150026ff0075089507098191028582150026ff0075089503098291028583150026ff0075089509098391028584150026ff0075089508"
    "098491028585150026ff0075089503098591028586150026ff0075089503098691028587150026ff007508953f098791028589150026ff00"
    "7508953f098991028588150026ff007508953f098891028501953f0901b1028502953f0901b102c0")

UHID_DESTROY, UHID_OPEN, UHID_CLOSE, UHID_OUTPUT = 1, 4, 5, 6
UHID_GET_REPORT, UHID_GET_REPORT_REPLY, UHID_CREATE2, UHID_INPUT2 = 9, 10, 11, 12
UHID_SET_REPORT, UHID_SET_REPORT_REPLY = 13, 14
BUS_BLUETOOTH = 5
EVENT = 4 + 4376
EIO = 5


class Wii:
    """The remote. output() takes one output report and gives the input reports
    that answer it."""
    name, vendor, product, descriptor = b"Nintendo RVL-CNT-01", 0x057E, 0x0306, WII_DESCRIPTOR
    period = 0.01
    gone = False

    def __init__(self):
        self.leds = self.camera = self.speaker = self.muted = 0
        self.mode, self.continuous = 0x30, False
        # The camera's calibration at 0x0000 and the accelerometer's at 0x0016
        # (Dolphin WiimoteEmu.h UsableEEPROMData): zero at 0x80 and one g at
        # 0x9A for each axis, and a sum with 0x55 at the end.
        accel = bytes([0x80, 0x80, 0x80, 0x00, 0x9A, 0x9A, 0x9A, 0x00, 0x00])
        self.memory = bytearray(0x1700)
        self.memory[0x16:0x20] = accel + bytes([(sum(accel) + 0x55) & 0xFF])
        self.registers = {}

    def answer(self, report, body):
        return bytes([report, 0, 0]) + body.ljust(WII_INPUTS[report] - 2, b"\0")

    def ack(self, report, error=0):
        return self.answer(0x22, bytes([report, error]))

    def output(self, data):
        # A report arrives at its own length or at the longest one (Windows'
        # HID class sends the caps' 22 bytes). What follows its own is ignored.
        report, body = data[0], data[1:].ljust(21, b"\0")
        wants_ack = body[0] & 2
        if report == 0x15:
            flags = self.leds << 4 | self.camera << 3 | self.speaker << 2
            return [self.answer(0x20, bytes([flags, 0, 0, 0xC0]))]
        if report == 0x16:
            address, size = int.from_bytes(body[1:4], "big"), body[4]
            if size == 0 or size > 16:
                return []
            # Bit 2 of the space byte is the register bus, and it is the
            # EEPROM without it (WiimoteConstants.h AddressSpace). The
            # extension and the Motion Plus answer nothing here, error 7.
            if body[0] & 0x0C == 0:
                self.memory[address & 0xFFFF:(address & 0xFFFF) + size] = body[5:5 + size]
                return [self.ack(0x16)]
            if address >> 16 in (0xA4, 0xA6):
                return [self.ack(0x16, 7)]
            for i in range(size):
                self.registers[address + i] = body[5 + i]
            return [self.ack(0x16)]
        if report == 0x17:
            address, size = int.from_bytes(body[1:4], "big"), int.from_bytes(body[4:6], "big")
            replies = []
            while size > 0:
                part, at = min(size, 16), address & 0xFFFF
                error, held = 0, bytes(part)
                if body[0] & 0x0C == 0:
                    held = bytes(self.memory[at:at + part])
                    error = 0 if at + part <= len(self.memory) else 8
                elif address >> 16 in (0xA4, 0xA6):
                    error = 7
                else:
                    held = bytes(self.registers.get(address + i, 0) for i in range(part))
                replies.append(self.answer(0x21, bytes([(part - 1) << 4 | error, at >> 8, at & 0xFF]) + held))
                if error:
                    break
                address, size = address + part, size - part
            return replies
        if report == 0x18:
            return []
        if report == 0x11:
            self.leds = body[0] >> 4
        elif report == 0x12:
            self.mode, self.continuous = body[1], bool(body[0] & 4)
            wants_ack = body[0] & 2
        elif report == 0x13:
            self.camera = body[0] >> 2 & 1
        elif report == 0x14:
            self.speaker = body[0] >> 2 & 1
        elif report == 0x19:
            self.muted = body[0] >> 2 & 1
        return [self.ack(report)] if wants_ack else []

    def inputs(self, now):
        if not self.continuous or self.mode not in WII_INPUTS or self.mode < 0x30:
            return []
        lying = bytes([0x80, 0x80, 0x9A])
        dark = b"\xFF" * 21
        body = {0x31: lying, 0x33: lying + dark, 0x35: lying + dark, 0x36: dark, 0x37: lying + dark,
                0x32: dark, 0x34: dark}.get(self.mode, b"")
        return [bytes([self.mode, 0, 0]) + body[:WII_INPUTS[self.mode] - 2].ljust(WII_INPUTS[self.mode] - 2, b"\0")]

    def feature(self, data):
        return []


class Steam:
    """The controller. Its reports: SDL_hidapi_steam_triton.c and
    steam/controller_structs.h at the SDL fork's 7bd9f13988."""
    name, vendor, product, descriptor = b"Steam Controller", 0x28DE, 0x1303, STEAM_DESCRIPTOR
    period = 0.008
    gone = False

    def __init__(self):
        self.count, self.told, self.off = 0, None, None
        self.start = time.monotonic()

    def output(self, data):
        return []

    def feature(self, data):
        # ID_TURN_OFF_CONTROLLER 0x9F with the payload "off!"
        # (steam/controller_constants.h 74, and steam_controller_tools'
        # packages/protocol/src/controller.ts 204-205).
        if data[1:7] == b"\x9F\x04off!":
            self.off = time.monotonic() + 0.5
        return []

    def inputs(self, now):
        if self.off is not None and now >= self.off:
            self.gone = True
            return []
        self.count = (self.count + 1) & 0xFF
        reports = [bytes([0x45, self.count]).ljust(46, b"\0")]
        second = int(now - self.start)
        if second != self.told:
            self.told = second
            charging = second // 5 % 2 == 1
            # EChargeState 1 is discharging and 2 is charging.
            reports.append(bytes([0x43, 2 if charging else 1, 60]).ljust(15, b"\0"))
        return reports


def main():
    pad = {"wii": Wii, "steam": Steam}[sys.argv[1]]()
    until = time.monotonic() + float(sys.argv[2])
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    log = open(sys.argv[3], "w", buffering=1)
    start = time.monotonic()

    def note(kind, data=b""):
        log.write(json.dumps({"t": round(time.monotonic() - start, 4), "k": kind, "d": bytes(data).hex()}) + "\n")

    fd = os.open("/dev/uhid", os.O_RDWR | os.O_NONBLOCK)

    def put(kind, data):
        os.write(fd, (struct.pack("<I", kind) + data).ljust(EVENT, b"\0"))

    def send(reports):
        for r in reports:
            put(UHID_INPUT2, struct.pack("<H", len(r)) + r)

    d = pad.descriptor
    # A made-up address for the pad's own, a different one for each kind.
    own = ":".join(["02"] + ["00"] * 4 + ["%02d" % (pad.vendor % 100)]).encode()
    put(UHID_CREATE2, pad.name.ljust(128, b"\0") + own.ljust(64, b"\0") + own.ljust(64, b"\0")
        + struct.pack("<HHIIII", len(d), BUS_BLUETOOTH, pad.vendor, pad.product, 0, 0) + d)
    opened, due = 0, time.monotonic()
    try:
        while time.monotonic() < until and not pad.gone:
            if select.select([fd], [], [], max(0.0, min(due - time.monotonic(), 0.2)))[0]:
                event = os.read(fd, EVENT)
                kind, = struct.unpack_from("<I", event)
                if kind == UHID_OPEN:
                    opened += 1
                    note("open")
                elif kind == UHID_CLOSE:
                    opened -= 1
                    note("close")
                elif kind == UHID_OUTPUT:
                    size, = struct.unpack_from("<H", event, 4 + 4096)
                    data = event[4:4 + size]
                    note("output", data)
                    if data:
                        send(pad.output(data))
                elif kind == UHID_SET_REPORT:
                    number, report, form, size = struct.unpack_from("<IBBH", event, 4)
                    data = event[12:12 + size]
                    note("feature" if form == 0 else "output by control", data)
                    put(UHID_SET_REPORT_REPLY, struct.pack("<IH", number, 0))
                    if form == 0:
                        send(pad.feature(data))
                    elif data:
                        send(pad.output(data))
                elif kind == UHID_GET_REPORT:
                    number, report, form = struct.unpack_from("<IBB", event, 4)
                    note("get", bytes([form, report]))
                    put(UHID_GET_REPORT_REPLY, struct.pack("<IHH", number, EIO, 0))
            now = time.monotonic()
            if now >= due:
                if opened > 0:
                    send(pad.inputs(now))
                due = max(due + pad.period, now - 0.02)
    finally:
        put(UHID_DESTROY, b"")
        note("end")


if __name__ == "__main__":
    main()
