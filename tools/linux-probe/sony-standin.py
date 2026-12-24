#!/usr/bin/env python3
# A stand-in for a DualShock 3 (ds3) or a PlayStation Move (move) on its USB
# cable, made through uhid, for the Pair dialog
# (page-check/clicks/pair-families.js). It answers the pad's feature reports as the pad does: a DualShock 3's address in 0xF2 and its
# host in 0xF5 (BlueZ plugins/sixaxis.c 90-109 and 142-161, hid-sony.c
# 466-467), a Move's address and host in 0x04 and its calibration blocks
# in 0x10 (psmoveapi src/psmove.c 982-1012), and stores what is written to
# 0xF5 or 0x05. It sends no input report, so no button reaches anything.
# The pad's address is made up, locally administered, and never printed:
# the state file keeps counts and same/differ verdicts only.
#
# Usage: sudo python3 sony-standin.py ds3|move SECONDS STATEFILE [DELAY]
#        [seed=N] [held|other] [keep]
# seed=N makes the same address on every run with N. held starts the pad
# with this radio's address in it, other with a made-up host's, and neither
# with zeros. keep leaves BlueZ's record at the end, which a later run with
# the same seed comes back to.
# The stand-in waits DELAY seconds, lives SECONDS more or until
# STATEFILE.stop exists, then goes, and removes BlueZ's record of its
# address if BlueZ kept one.
import json
import os
import random
import select
import struct
import subprocess
import sys
import time

UHID_DESTROY, UHID_START, UHID_STOP, UHID_OPEN, UHID_CLOSE, UHID_OUTPUT = 1, 2, 3, 4, 5, 6
UHID_GET_REPORT, UHID_GET_REPORT_REPLY, UHID_CREATE2 = 9, 10, 11
UHID_SET_REPORT, UHID_SET_REPORT_REPLY = 13, 14
EV = 4376
HID_UUID = '00001124-0000-1000-8000-00805f9b34fb'

# The DualShock 3's descriptor, 148 bytes (HIDMaestro profiles/sony/
# dualshock-3.json), and the Move's as hid-sony puts it in place of the
# pad's own (motion_rdesc, motion_fixup 601-606).
DS3 = bytes.fromhex(
    '05010904a101a102850175089501150026ff00810375019513150025013500450105091901291381027501950d0600ff8103'
    '150026ff0005010901a10075089504350046ff0009300931093209358102c0050175089527090181027508953009019102'
    '750895300901b102c0a1028502750895300901b102c0a10285ee750895300901b102c0a10285ef750895300901b102c0c0')
MOVE = bytes.fromhex(
    '05010904a101a10285017501951515002501350045010509190129158102950b0600ff8103150026ff000501a1007508'
    '9501350046ff0009308102c00600ff7508950781020501751046ffff27ffff0000950309330934093581020600ff9503'
    '810205010901950381020600ff95038102750c46ff0f26ff0f95048102750846ff0026ff00950681027508953009019102'
    '750895300901b102c0a1028502750895300901b102c0a10285ee750895300901b102c0a10285ef750895300901b102c0c0')

words = [a for a in sys.argv[4:] if a in ('held', 'other', 'keep') or a.startswith('seed=')]
rest = [a for a in sys.argv[4:] if a not in words]
kind, seconds, state = sys.argv[1], float(sys.argv[2]), sys.argv[3]
delay = float(rest[0]) if rest else 0.0
for w in words:
    if w.startswith('seed='):
        random.seed(int(w[5:]))
STOP = state + '.stop'
assert kind in ('ds3', 'move')


def busctl(*args):
    return subprocess.run(['busctl'] + list(args), capture_output=True, text=True, timeout=10)


def adapter_address():
    out = busctl('get-property', 'org.bluez', '/org/bluez/hci0', 'org.bluez.Adapter1', 'Address').stdout
    parts = out.strip().split('"')
    return bytes(int(x, 16) for x in parts[1].split(':')) if len(parts) > 1 else None


pad = bytes([(random.randrange(256) & 0xFC) | 0x02] + [random.randrange(256) for _ in range(5)])
host = adapter_address()
dev_path = '/org/bluez/hci0/dev_' + '_'.join('%02X' % b for b in pad)

st = {'kind': kind, 'adapter_read': host is not None, 'created': False, 'started': False, 'opens': 0,
      'get': {}, 'set': {}, 'outputs': 0, 'f5_written': None, 'move_host_written': None,
      'cal_reads': 0, 'record_seen': False, 'record_seen_at': None, 'record_gone_after_seen': False,
      'record_at_end': None, 'removed_record': None, 'done': False}
t0 = time.monotonic()


def save():
    tmp = state + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(st, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, state)


def present():
    """Whether BlueZ holds an object for the pad's address. Introspect
    succeeds on a path with no object, so the probe reads a property."""
    return busctl('get-property', 'org.bluez', dev_path, 'org.bluez.Device1', 'Address').returncode == 0


def record():
    """BlueZ's object for the pad's address, as booleans, or None."""
    if not present():
        return None
    props = {}
    for name in ('Paired', 'Trusted', 'Bonded', 'Connected'):
        out = busctl('get-property', 'org.bluez', dev_path, 'org.bluez.Device1', name).stdout.strip()
        props[name] = out == 'b true'
    uuids = busctl('get-property', 'org.bluez', dev_path, 'org.bluez.Device1', 'UUIDs').stdout.lower()
    props['HidService'] = HID_UUID in uuids
    return props


def event(kind_, payload=b''):
    buf = struct.pack('<I', kind_) + payload
    return buf + bytes(EV - len(buf))


time.sleep(delay)
fd = os.open('/dev/uhid', os.O_RDWR | os.O_CLOEXEC)
if kind == 'ds3':
    name, product, desc = b'Sony PLAYSTATION(R)3 Controller', 0x0268, DS3
else:
    name, product, desc = b'Sony Computer Entertainment Motion Controller', 0x03D5, MOVE
create = (name.ljust(128, b'\0') + b'usb-standin/input0'.ljust(64, b'\0') + bytes(64)
          + struct.pack('<HHIIII', len(desc), 3, 0x054C, product, 0x0100, 0) + desc.ljust(4096, b'\0'))
os.write(fd, event(UHID_CREATE2, create))
st['created'] = True
st['created_at'] = round(time.monotonic() - t0, 1)
save()

stored = bytes(6)
if 'held' in words:
    stored = host if kind == 'ds3' else host[::-1]
elif 'other' in words:
    stored = bytes([0x02, 0x11, 0x22, 0x33, 0x44, 0x55])
st['words'] = words
st['record_at_start'] = record()
blocks = [0x00, 0x01, 0x82]
nblock = 0


def reply_get(rid, err, data):
    payload = struct.pack('<IHH', rid, err, len(data)) + data
    os.write(fd, event(UHID_GET_REPORT_REPLY, payload))


def reply_set(rid, err):
    os.write(fd, event(UHID_SET_REPORT_REPLY, struct.pack('<IH', rid, err)))


last_probe = 0.0
end = time.monotonic() + seconds
while time.monotonic() < end and not os.path.exists(STOP):
    r, _, _ = select.select([fd], [], [], 0.2)
    now = time.monotonic()
    if now - last_probe > 1.0:
        last_probe = now
        rec = present()
        if rec and not st['record_seen']:
            st['record_seen'] = True
            st['record_seen_at'] = round(now - t0, 1)
        if st['record_seen'] and not rec:
            st['record_gone_after_seen'] = True
        save()
    if not r:
        continue
    ev = os.read(fd, EV)
    (etype,) = struct.unpack_from('<I', ev, 0)
    if etype == UHID_START:
        st['started'] = True
    elif etype == UHID_OPEN:
        st['opens'] += 1
    elif etype == UHID_OUTPUT:
        st['outputs'] += 1
    elif etype == UHID_GET_REPORT:
        rid, rnum, rtype = struct.unpack_from('<IBB', ev, 4)
        key = '%02x' % rnum
        st['get'][key] = st['get'].get(key, 0) + 1
        if kind == 'ds3' and rnum == 0xF2:
            data = bytes([0xF2, 0xFF, 0xFF, 0x00]) + pad + bytes([0x00, 0x03, 0x50, 0x81, 0xD8, 0x01, 0x8A, 0x13])
        elif kind == 'ds3' and rnum == 0xF5:
            data = bytes([0xF5, 0x00]) + stored
        elif kind == 'move' and rnum == 0x04:
            data = bytes([0x04]) + pad[::-1] + bytes(3) + stored
        elif kind == 'move' and rnum == 0x10:
            data = bytes([0x10, blocks[nblock % 3]]) + bytes((i * 7 + nblock) & 0xFF for i in range(47))
            nblock += 1
            st['cal_reads'] += 1
        else:
            data = bytes([rnum]) + bytes(63)
        reply_get(rid, 0, data)
    elif etype == UHID_SET_REPORT:
        rid, rnum, rtype, size = struct.unpack_from('<IBBH', ev, 4)
        data = ev[12:12 + size]
        key = '%02x' % rnum
        st['set'][key] = st['set'].get(key, 0) + 1
        if kind == 'ds3' and rnum == 0xF5 and size >= 8:
            stored = bytes(data[2:8])
            st['f5_written'] = 'same' if stored == host else 'differ'
        elif kind == 'move' and rnum == 0x05 and size >= 7:
            stored = bytes(data[1:7])
            st['move_host_written'] = 'same' if stored[::-1] == host else 'differ'
        reply_set(rid, 0)
    save()

os.write(fd, event(UHID_DESTROY))
os.close(fd)
time.sleep(1.0)
st['record_at_end'] = record()
if st['record_at_end'] is not None and 'keep' not in words:
    rm = busctl('call', 'org.bluez', '/org/bluez/hci0', 'org.bluez.Adapter1', 'RemoveDevice', 'o', dev_path)
    st['removed_record'] = rm.returncode == 0
st['done'] = True
save()
print('stand-in done')
