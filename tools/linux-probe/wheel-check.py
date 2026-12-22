"""Checks every output report a wheel stand-in took (persona.c's log) against
the packet layouts of the two Linux drivers: hid-tmff2 8187920
(src/tmt300rs/hid-tmt300rs.c) and hid-fanatecff c16e4ef (hid-ftecff.c). Each
report is taken apart by those layouts and built again from its own fields,
and the whole report must be the same, so a wrong length, a stray byte or a
field out of place shows. Usage: wheel-check.py LOG thrustmaster|ps4|fanatec"""
import struct, sys
from collections import Counter

log, kind = sys.argv[1], sys.argv[2]
size = {'thrustmaster': 64, 'ps4': 32, 'fanatec': 8}[kind]
rows, bad = [], []
for line in open(log, encoding='ascii', errors='replace'):
    p = line.split()
    if len(p) > 3 and p[1] == 'out' and p[2] == '0x01':
        try:
            rows.append((float(p[0]), bytes(int(x, 16) for x in p[3:])))
        except ValueError:
            bad.append('unreadable line ' + line[:60])


def s16(b, at):
    return struct.unpack_from('<h', b, at)[0]


def u16(b, at):
    return struct.unpack_from('<H', b, at)[0]


# hid-tmt300rs.c: the packed structs of each packet, after report ID 0x60.
TIMING = bytes([0x4f, 0xff, 0xff, 0, 0, 0, 0, 0, 0xff, 0xff])          # 64-71, fill_timing: infinite, no delay
HARD = bytes([0xfe, 0xff] * 4)                                           # condition_values 131-134


def thrustmaster(b):
    p = b[1:] + bytes(64 - len(b))
    if b[0] in (0x42, 0x0a):
        return 'setup ' + b[:5].hex(' '), b[:5]
    if b[0] != 0x60:
        return None, None
    if p[0] == 0x01:
        return 'open 01 %02x' % p[1], bytes([0x60, 0x01, p[1]])          # 1265-1290
    if p[0] == 0x02:
        return 'gain %d of 255' % p[1], bytes([0x60, 0x02, p[1]])        # 1202-1222
    if p[0] == 0x08 and p[1] == 0x11:                                      # 1225-1262
        return 'range %g degrees' % (u16(p, 2) / 0x3c), bytes([0x60, 8, 0x11]) + struct.pack('<H', int(u16(p, 2) / 0x3c) * 0x3c)
    if p[0] == 0x08 and p[1] == 0x04:                                      # 1164-1200
        return 'auto-center on', bytes([0x60, 8, 4]) + struct.pack('<H', 1)
    if p[0] == 0x08 and p[1] == 0x03:
        return 'auto-center %d of 65535' % u16(p, 2), bytes([0x60, 8, 3]) + struct.pack('<H', u16(p, 2))
    if p[0] == 0x00 and p[1] == 0x41 and p[2] == 0x02:
        return 'LEDs %04x' % u16(p, 3), bytes([0x60, 0, 0x41, 2]) + struct.pack('<H', u16(p, 3))
    if p[0] == 0x00 and p[2] == 0x89:                                      # 491-535
        if p[3] == 0x41:
            return 'effect %d play' % (p[1] - 1), bytes([0x60, 0, p[1], 0x89, 0x41, 0, 0])
        return 'effect %d stop' % (p[1] - 1), bytes([0x60, 0, p[1], 0x89, 0])
    head = bytes([0x60, 0, p[1], p[2]])
    if p[0] == 0x00 and p[2] == 0x6a:                                      # upload 818-853, update 568-616
        level = struct.pack('<h', s16(p, 3))
        if p[14] == 0x4f:
            return 'effect %d upload constant %d' % (p[1] - 1, s16(p, 3)), head + level + bytes(8) + b'\0' + TIMING
        return 'effect %d update constant %d' % (p[1] - 1, s16(p, 3)), head + level + bytes(8) + b'\0\x45\xff\xff\0\0'
    if p[0] == 0x00 and p[2] == 0x6b:                                      # 967-1016
        body = struct.pack('<hhHHH', s16(p, 3), s16(p, 5), u16(p, 7), u16(p, 9), 0x8000) + bytes(8) + bytes([p[21]]) + TIMING
        return 'effect %d upload wave %d size %d phase %d period %d' % (p[1] - 1, p[21], s16(p, 3), u16(p, 7), u16(p, 9)), head + body
    if p[0] == 0x00 and p[2] == 0x64:                                      # 902-965
        rc, lc, rb, lb = (s16(p, 3 + 2 * i) for i in range(4))
        rs, ls = u16(p, 11), u16(p, 13)
        spring = p[27] == 6
        top = 0x6aa6 if spring else 0x7ffc                                 # 362-378
        body = struct.pack('<hhhhHH', rc, lc, rb, lb, rs, ls) + HARD + struct.pack('<HH', top, top) + bytes([6 if spring else 7]) + TIMING
        return 'effect %d upload %s k %d/%d band %d/%d limit %d/%d' % (p[1] - 1, 'spring' if spring else 'damper or friction',
                                                                      rc, lc, rb, lb, rs, ls), head + body
    return None, None


def fanatec(b):
    c = b[1:]
    if b[0] != 1:
        return None, None
    if c[:4] == bytes([0xf8, 9, 1, 6]) and c[4] == 0xff:
        return 'setup f8 09 01 06 ff %02x' % c[5], bytes([1, 0xf8, 9, 1, 6, 0xff, c[5], 0])
    if c[0] == 0xf5:
        return 'range, coarse limit', bytes([1, 0xf5])
    if c[:4] == bytes([0xf8, 9, 1, 6]):
        return 'range, setup', bytes([1, 0xf8, 9, 1, 6, 1])
    if c[:2] == bytes([0xf8, 0x81]):
        return 'range %d degrees' % u16(c, 2), bytes([1, 0xf8, 0x81]) + struct.pack('<H', u16(c, 2))
    if c[:2] == bytes([0xf8, 0x13]):
        return 'base LEDs %02x' % c[2], bytes([1, 0xf8, 0x13, c[2]])
    if c[:3] == bytes([0xf8, 9, 8]):
        return 'rim LEDs %02x%02x' % (c[3], c[4]), bytes([1, 0xf8, 9, 8, c[3], c[4]])
    slot, on = c[0] >> 4, (c[0] & 0xf) == 1
    name = {0: 'constant', 1: 'spring', 2: 'damper', 3: 'inertia', 4: 'friction'}.get(slot)
    if name is None or (c[0] & 0xf) not in (1, 3) or c[1] != (8, 0x0b, 0x0c, 0x0c, 0x0c)[slot]:
        return None, None
    if not on:                                                             # 695-711
        return name + ' off', bytes([1, c[0], c[1], 0, 0, 0, 0, 0xff if slot >= 2 else 0])
    if slot == 0:                                                          # 722-731, 16 bits
        return 'constant %d' % (u16(c, 2) - 0x8000), bytes([1, 1, 8]) + struct.pack('<H', u16(c, 2)) + bytes([0, 0, 1])
    if slot == 1:                                                          # 733-743
        return 'spring d %02x/%02x k %x/%x clip %d' % (c[2], c[3], c[4] >> 4, c[4] & 15, c[6]), bytes([1, 0x11, 0x0b, c[2], c[3], c[4], 0, c[6]])
    return '%s k %d/%d clip %d' % (name, c[2], c[4], c[6]), bytes([1, c[0], 0x0c, c[2] & 15, 0, c[4] & 15, 0, c[6]])


take = fanatec if kind == 'fanatec' else thrustmaster
last, first, count = None, rows[0][0] if rows else 0, Counter()
for t, b in rows:
    text, want = take(b)
    if text is None:
        bad.append('%.3f no such packet: %s' % (t - first, b[:12].hex(' ')))
        text = 'UNKNOWN'
    elif b != (want + bytes(size))[:size]:                                # a longer packet is cut, as hid-tmff2 cuts its own (1452-1457)
        bad.append('%.3f %s: %d bytes, %s, not %s' % (t - first, text, len(b), b.hex(' '), want.hex(' ')))
    count[text.split(' ')[0]] += 1
    if text == last:
        again += 1
        continue
    if last is not None and again:
        print('          the same %d more times' % again)
    print('%8.3f  %s   [%s]' % (t - first, text, b[:14].hex(' ')))
    last, again = text, 0
if last is not None and again:
    print('          the same %d more times' % again)
print('%d reports of %s bytes, %d of them wrong' % (len(rows), sorted({len(b) for _, b in rows}), len(bad)))
for b in bad[:20]:
    print('WRONG', b)
