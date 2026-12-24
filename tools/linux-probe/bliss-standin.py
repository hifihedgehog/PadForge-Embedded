#!/usr/bin/env python3
# A stand-in for a Bliss-Box GPA 4.86 port, made with uhid, for the Bliss-Box
# tools on the Devices page (page-check/clicks/devices-bliss.js).
#
# Usage, as root: bliss-standin.py DIR TYPE SECONDS
#   DIR      a folder for state.json, and for the files "type" (a type
#            code to switch to) and "stop" (ends the run), both read
#            each half second
#   TYPE     19 for an N64 controller with a Controller Pak, 16 for a
#            Dreamcast controller with a VMU, 65 for a PlayStation digital
#            pad on firmware 3.34, whose directions the file "arrows" in DIR
#            holds (up, down, left and right, read each half second)
#   SECONDS  the run's limit
#
# The port answers what PadForge's session asks (PadForge.Engine Common
# BlissBox, BlissBoxProtocol.cs, BlissBoxSession.cs, BlissBoxControllerPak.cs,
# bb59658c8): report 17 [type, flags, major 4, player + 3, minor 0x56],
# report 21 the player byte and twelve pressure bytes, report 22 the
# native reply [player + 3, use, size, data], report 24 the player byte
# and the stored VMU picture. Report 18 takes the motors, the player
# command, which resets the port as a new device under 0x0D03 + player,
# and the native channel, reassembled as GPA 4.86 reads it (0x2D47 to
# 0x2DAF, BlissBoxProtocol.cs 148-186). Report 20 stores a picture. The
# N64 controller answers Joybus status, read and write on its pak, with
# the address checksum and data CRC PadForge computes. The report
# descriptor is the GPA 4.86 image's (0x125, 957 bytes).
#
# Type 65 answers report 17 as firmware 3.34, the 3.x firmware the
# switch's tooltip names (Devices_NativeArrowsTooltip), and reads the native channel
# as the 3.0 firmware does (BlissBoxProtocol.cs 155-158): a 0xFF chunk
# lands at the previous positioned chunk's position plus five, so one
# that follows the header with no positioned chunk is a framing fault.
# The pad answers PadForge's poll, 0x01 0x42 and three bytes
# (BlissBoxPsx.cs), with 0xFF, its ID 0x41, 0x5A and two button bytes,
# active low, Up, Right, Down and Left at bits 4 to 7 of the first. The
# descriptor stays the GPA's, since the 3.0 image's did not parse whole.
#
# state.json holds counts, the player, the type, and the pak's and the
# picture's state as "initial", "restore" or "other" with a SHA-256
# prefix. It holds no names and no addresses.
import json, os, select, struct, sys, time, hashlib

UHID_DESTROY, UHID_START, UHID_STOP, UHID_OPEN, UHID_CLOSE, UHID_OUTPUT = 1, 2, 3, 4, 5, 6
UHID_GET_REPORT, UHID_GET_REPORT_REPLY, UHID_CREATE2, UHID_INPUT2 = 9, 10, 11, 12
UHID_SET_REPORT, UHID_SET_REPORT_REPLY = 13, 14
EVENT_SIZE = 4376
FEATURE = 0

DESC = bytes.fromhex("05010905a101850105091901291815002501750195188102a100050109300931093209330934093509360937150026ff00350046ff00750895088102c005012507463b0175049501651409398142650095018101750895018103050f0992a1028502099415002501750895018102750895018103c00921a1028501092215012528350145287508950191020925a1020926092709300931093209330934094009412507150135014507750895019100c009500954095175109503910255006600000952150026ff00350046102775089501910209537508950191020955a102050109300931750195029102c0050f095695019102950591030957a1020b01000a000b02000a00750895029102c0050f09a7751095019102c0050f095aa10285020922750895019102095b095d95029102095c095e75109102c0095fa102850309221501252835014528750895019102092315002501350045017504950191020958a1020b01000a000b02000a00750295029102c01580257f09607508950191020961096295029102150026ff0009630964750895029102096595019102c0096ea1028504092215012528350145287508950191020970150026ff003500461027750895019102096f1580257f36f0d846102795019102097166140055fe910209727510950191026600005500c00973a10285050922150125283501452875089501910209701601ff26ff0036f0d8461027751095019102c00974a1028506092215012528750895019102097509761580257f750895029102c0050f0977a102850a092215012528350145287508950191020978a1020979097a097b15012503750895019100c0097c150026ff00350046ff009102c00990a102850b0922750895019102c00996a102850c099709980999099a099b099c15012506750895019100c0097da102850d097e750895019102c009aba102850f0925a102092609270930093109320933093409400941250715013501450775089501b100c00501093b150026ff01350046ff01750a9501b1027506b101c0050f0989a10285020922252815013501452875089501b102098ba102098c098d098e250315013501450375089501b100c009ac75109501b100c0097fa1028503098075109501b102098375089501b10209a909aa75019502b10275069501b103c00901a101150026ff0075088510950d0900b20201851195050900b202018515950d0900b2020185169600010900b20201851795300900b20201851995810900b20201851295080900b202018513951c0900b20201851895c00900b20201851495c40900b20201c0c0")
DESC_SHA = "0b0fbbd17fcb1c86"
# Each feature report's length with its ID, from DESC.
LENGTHS = {2: 5, 3: 5, 15: 4, 16: 14, 17: 6, 18: 9, 19: 29, 20: 197, 21: 14, 22: 257, 23: 49, 24: 193, 25: 130}
VENDOR, PLAYER1 = 0x16D0, 0x0D04
VERSION = 0x0200
MAJOR, MINOR = 4, 0x56
FIRMWARE = {65: (3, 34)}
ARROW_BITS = {"up": 0x10, "right": 0x20, "down": 0x40, "left": 0x80}
POLL = bytes([0x01, 0x42, 0x00, 0x00, 0x00])
IDLE = bytes.fromhex("0100000080808080808080800800")
NAME = b"Test port"


def pattern_initial(i):
    return ((i * 37) ^ (i >> 5)) & 0xFF


def pattern_restore(i):
    return ((i * 53) ^ 0xA5 ^ (i >> 7)) & 0xFF


PAK_INITIAL = bytes(pattern_initial(i) for i in range(32768))
PAK_RESTORE = bytes(pattern_restore(i) for i in range(32768))
SCREEN_INITIAL = bytes((k * 11 + 7) & 0xFF for k in range(192))


def address_checksum(address):
    block = (address >> 5) & 0x7FF
    crc = 0
    for part in (block >> 8, block & 0xFF):
        crc ^= part
        for _ in range(8):
            crc = ((crc << 1) ^ (0x15 << 3)) & 0xFF if crc & 0x80 else (crc << 1) & 0xFF
    return crc >> 3


def data_crc(data):
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = ((crc << 1) ^ 0x85) & 0xFF if crc & 0x80 else (crc << 1) & 0xFF
    return crc


def sha(b):
    return hashlib.sha256(b).hexdigest()[:16]


class Port:
    def __init__(self, folder, kind, seconds):
        self.folder = folder
        self.type = kind
        self.player = 1
        self.end = time.monotonic() + seconds
        self.start = time.monotonic()
        self.fd = None
        self.pak = bytearray(PAK_INITIAL)
        self.screen = bytes(SCREEN_INITIAL)
        self.msg = None
        self.length = 0
        self.last = None
        self.ram_last = None
        self.arrows = []
        self.reply = None
        self.opened = False
        self.created = False
        self.recreate_at = None
        self.next_input = 0
        self.next_files = 0
        self.dirty = True
        self.next_state = 0
        self.s = {
            "descriptor": DESC_SHA, "player": 1, "type": kind, "creates": 0, "destroys": 0, "opens": 0, "closes": 0,
            "gets": {}, "sets": {}, "motors": {}, "native": {"status": 0, "read": 0, "write": 0, "psx": 0, "other": 0},
            "firmware": "%d.%d" % FIRMWARE.get(kind, (MAJOR, MINOR)), "arrows": [], "psx_last": None,
            "address_faults": 0, "frame_faults": 0, "length_faults": 0, "outputs": 0,
            "player_changes": [], "screen_writes": [], "events": [], "pak": "initial", "pak_sha": sha(self.pak),
            "screen": "initial", "screen_sha": sha(self.screen), "pak_reads": 0, "pak_writes": 0, "done": False,
        }

    def log(self, what):
        self.s["events"].append([round(time.monotonic() - self.start, 2), what])
        self.dirty = True

    def bump(self, table, key):
        t = self.s[table]
        t[key] = t.get(key, 0) + 1
        self.dirty = True

    def write(self, ev):
        os.write(self.fd, ev.ljust(EVENT_SIZE, b"\0"))

    # Each device gets a handle of its own: the reset closes the old one,
    # as a port that reset leaves USB, and the new device opens another.
    def create(self):
        self.fd = os.open("/dev/uhid", os.O_RDWR | os.O_CLOEXEC)
        product = 0x0D03 + self.player
        body = NAME.ljust(128, b"\0") + b"".ljust(64, b"\0") + b"".ljust(64, b"\0")
        body += struct.pack("<HHIIII", len(DESC), 3, VENDOR, product, VERSION, 0) + DESC.ljust(4096, b"\0")
        self.write(struct.pack("<I", UHID_CREATE2) + body)
        self.created = True
        self.opened = False
        self.s["creates"] += 1
        self.log("created as player %d" % self.player)

    def destroy(self):
        if self.created:
            self.write(struct.pack("<I", UHID_DESTROY))
            os.close(self.fd)
            self.fd = None
            self.created = False
            self.opened = False
            self.s["destroys"] += 1
            self.log("destroyed")

    def input(self):
        self.write(struct.pack("<IH", UHID_INPUT2, len(IDLE)) + IDLE)

    def pb(self):
        return self.player + 3

    def answer_get(self, rnum):
        pb = self.pb()
        if rnum == 17:
            major, minor = FIRMWARE.get(self.type, (MAJOR, MINOR))
            return bytes([self.type, 0, major, pb, minor, 0])
        if rnum == 21:
            return bytes([pb]) + bytes(12) + b"\0"
        if rnum == 22:
            if self.reply is None:
                data = bytes([pb, 0, 0])
            else:
                data = bytes([pb, 1, len(self.reply)]) + self.reply
            return data.ljust(LENGTHS[22], b"\0")
        if rnum == 24:
            return bytes([pb]) + self.screen
        return bytes(LENGTHS.get(rnum, 1))

    def psx(self, msg):
        if msg != POLL:
            self.s["native"]["other"] += 1
            return None
        self.s["native"]["psx"] += 1
        self.s["psx_last"] = round(time.monotonic() - self.start, 2)
        first = 0xFF
        for name in self.arrows:
            first &= ~ARROW_BITS[name] & 0xFF
        return bytes([0xFF, 0x41, 0x5A, first, 0xFF])

    def joybus(self, msg):
        if self.type == 65:
            return self.psx(msg)
        if self.type != 19:
            self.s["native"]["other"] += 1
            return None
        cmd = msg[0]
        if cmd == 0x00 and len(msg) == 1:
            self.s["native"]["status"] += 1
            return bytes([0x05, 0x00, 0x01])
        if cmd in (0x02, 0x03) and len(msg) >= 3:
            field = (msg[1] << 8) | msg[2]
            address = field & 0xFFE0
            if address_checksum(address) != field & 0x1F:
                self.s["address_faults"] += 1
            block = address >> 5
            if cmd == 0x02 and len(msg) == 3:
                self.s["native"]["read"] += 1
                self.s["pak_reads"] += 1
                if block == 1023:
                    self.log("read block 1023")
                data = bytes(self.pak[block * 32:block * 32 + 32])
                return data + bytes([data_crc(data)])
            if cmd == 0x03 and len(msg) == 35:
                self.s["native"]["write"] += 1
                self.s["pak_writes"] += 1
                data = bytes(msg[3:35])
                self.pak[block * 32:block * 32 + 32] = data
                if block == 1023:
                    self.log("wrote block 1023")
                    self.pak_state()
                return bytes([data_crc(data)])
        self.s["native"]["other"] += 1
        return None

    def pak_state(self):
        p = bytes(self.pak)
        self.s["pak"] = "initial" if p == PAK_INITIAL else "restore" if p == PAK_RESTORE else "other"
        self.s["pak_sha"] = sha(p)

    def native(self, data):
        pos = data[2]
        if pos == 0:
            if self.msg is not None:
                self.s["frame_faults"] += 1
            self.length = data[4]
            self.msg = bytearray(self.length)
            self.msg[0] = data[6]
            if self.length > 1:
                self.msg[1] = data[7]
            self.last = None
            self.use = data[5]
            if self.length <= 2:
                return self.complete()
            return
        if self.msg is None:
            self.s["frame_faults"] += 1
            return
        if pos != 0xFF:
            n = min(5, self.length - pos)
            if n <= 0:
                self.s["frame_faults"] += 1
            else:
                self.msg[pos:pos + n] = data[3:3 + n]
            self.last = pos
            self.ram_last = pos
            return
        if FIRMWARE.get(self.type, (MAJOR,))[0] == 3:
            # The 3.0 firmware's position comes from RAM it never resets
            # between messages, and it copies five bytes.
            if self.last is None:
                self.s["frame_faults"] += 1
            at = (self.ram_last if self.ram_last is not None else 0) + 5
            n = max(0, min(5, self.length - at))
            if n:
                self.msg[at:at + n] = data[3:3 + n]
            self.complete()
            return
        at = 2 if self.last is None else self.last + 5
        n = self.length - at
        if n < 0 or n > 5:
            self.s["frame_faults"] += 1
        elif n > 0:
            self.msg[at:at + n] = data[3:3 + n]
        self.complete()

    def complete(self):
        msg, self.msg = bytes(self.msg), None
        self.reply = self.joybus(msg) if self.use == 1 else None
        self.dirty = True

    def take_set(self, rnum, data):
        self.bump("sets", str(rnum))
        want = LENGTHS.get(rnum)
        if want is None or len(data) != want or data[0] != rnum:
            self.s["length_faults"] += 1
            return
        if rnum == 18:
            cmd = data[1]
            if cmd in (0x04, 0x05):
                self.bump("motors", "%d/%d" % (cmd, data[4]))
            elif cmd == 0x08:
                new = data[4] - 3
                if 1 <= new <= 4 and data[5] == 1:
                    self.s["player_changes"].append([self.player, new])
                    self.log("player %d to %d" % (self.player, new))
                    self.player = new
                    self.s["player"] = new
                    return "reset"
                self.s["frame_faults"] += 1
            elif cmd == 0x25:
                self.native(data)
            else:
                self.bump("sets", "18/%d" % cmd)
        elif rnum == 20:
            if data[1] == 0x24:
                self.screen = bytes(data[4:196])
                self.s["screen"] = "initial" if self.screen == SCREEN_INITIAL else "other"
                self.s["screen_sha"] = sha(self.screen)
                self.s["screen_writes"].append(sha(self.screen))
                self.log("screen write")
            else:
                self.s["frame_faults"] += 1

    def files(self):
        try:
            with open(os.path.join(self.folder, "arrows")) as f:
                held = sorted(set(w for w in f.read().split() if w in ARROW_BITS))
        except OSError:
            held = []
        if held != self.arrows:
            self.arrows = held
            self.s["arrows"] = held
            self.log("arrows " + (" ".join(held) or "none"))
        try:
            with open(os.path.join(self.folder, "type")) as f:
                t = int(f.read().strip())
            if t != self.type:
                self.log("type %d to %d" % (self.type, t))
                self.type = t
                self.s["type"] = t
                self.s["firmware"] = "%d.%d" % FIRMWARE.get(t, (MAJOR, MINOR))
                self.reply = None
        except (OSError, ValueError):
            pass
        return os.path.exists(os.path.join(self.folder, "stop"))

    def save(self, force=False):
        now = time.monotonic()
        if not force and (not self.dirty or now < self.next_state):
            return
        self.next_state = now + 0.25
        self.dirty = False
        path = os.path.join(self.folder, "state.json")
        with open(path + ".tmp", "w") as f:
            json.dump(self.s, f, indent=1)
        os.chmod(path + ".tmp", 0o644)
        os.replace(path + ".tmp", path)

    def run(self):
        self.create()
        try:
            while time.monotonic() < self.end:
                now = time.monotonic()
                if self.recreate_at is not None and now >= self.recreate_at:
                    self.recreate_at = None
                    self.create()
                if now >= self.next_files:
                    self.next_files = now + 0.5
                    if self.files():
                        self.log("stop file")
                        break
                if self.opened and now >= self.next_input:
                    self.next_input = now + 0.5
                    self.input()
                self.save()
                if self.fd is None:
                    time.sleep(0.05)
                    continue
                ready, _, _ = select.select([self.fd], [], [], 0.05)
                if not ready:
                    continue
                ev = os.read(self.fd, EVENT_SIZE)
                if len(ev) < 4:
                    continue
                kind = struct.unpack_from("<I", ev, 0)[0]
                if kind == UHID_OPEN:
                    self.opened = True
                    self.s["opens"] += 1
                    self.input()
                elif kind == UHID_CLOSE:
                    self.opened = False
                    self.s["closes"] += 1
                elif kind == UHID_OUTPUT:
                    self.s["outputs"] += 1
                elif kind == UHID_GET_REPORT:
                    rid, rnum, rtype = struct.unpack_from("<IBB", ev, 4)
                    self.bump("gets", str(rnum))
                    if rtype != FEATURE:
                        self.write(struct.pack("<IIHH", UHID_GET_REPORT_REPLY, rid, 5, 0))
                        continue
                    data = self.answer_get(rnum)
                    self.write(struct.pack("<IIHH", UHID_GET_REPORT_REPLY, rid, 0, len(data)) + data)
                elif kind == UHID_SET_REPORT:
                    rid, rnum, rtype, size = struct.unpack_from("<IBBH", ev, 4)
                    data = ev[12:12 + size]
                    what = self.take_set(rnum, data) if rtype == FEATURE else None
                    self.write(struct.pack("<IIH", UHID_SET_REPORT_REPLY, rid, 0))
                    if what == "reset":
                        self.destroy()
                        self.recreate_at = time.monotonic() + 0.8
        finally:
            self.destroy()
            self.pak_state()
            self.s["done"] = True
            self.save(True)


if __name__ == "__main__":
    folder, kind, seconds = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
    Port(folder, kind, seconds).run()
