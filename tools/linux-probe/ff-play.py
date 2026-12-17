"""Uploads a constant force effect to an evdev node, plays it for two
seconds, stops it and erases it, as a Linux game does through SDL's Linux
haptic backend (EVIOCSFF, an EV_FF write, EVIOCRMFF). Prints the effect id
and each step's outcome. With STEP, each effect's level is STEP above the
last one's. Usage: ff-play.py NODE LEVEL [COUNT] [STEP]"""
import fcntl, os, struct, sys, time

FF_CONSTANT, EV_FF = 0x52, 0x15
EVIOCSFF = (1 << 30) | (48 << 16) | (ord('E') << 8) | 0x80  # struct ff_effect is 48 bytes on LP64
EVIOCRMFF = (1 << 30) | (4 << 16) | (ord('E') << 8) | 0x81


def effect(level, length_ms):
    head = struct.pack('<HhHHHHH', FF_CONSTANT, -1, 0x4000, 0, 0, length_ms, 0) + b'\0\0'
    union = struct.pack('<hHHHH', level, 0, 0, 0, 0)
    return bytearray(head + union + b'\0' * (32 - len(union)))


def event(code, value):
    return struct.pack('<qqHHi', 0, 0, EV_FF, code, value)


node, level = sys.argv[1], int(sys.argv[2])
count = int(sys.argv[3]) if len(sys.argv) > 3 else 1
step = int(sys.argv[4]) if len(sys.argv) > 4 else 0
fd = os.open(node, os.O_RDWR)
for n in range(count):
    buf = effect(level + n * step, 3000)
    fcntl.ioctl(fd, EVIOCSFF, buf, True)
    eid = struct.unpack_from('<h', buf, 2)[0]
    print('effect', n + 1, 'uploaded as id', eid, flush=True)
    os.write(fd, event(eid, 1))
    time.sleep(2)
    os.write(fd, event(eid, 0))
    fcntl.ioctl(fd, EVIOCRMFF, eid)
    print('effect', n + 1, 'played, stopped and erased', flush=True)
os.close(fd)
