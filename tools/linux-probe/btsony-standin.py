#!/usr/bin/env python3
# A stand-in for a DualSense (ds5) or a DualShock 4 (ds4) on Bluetooth, on uhid
# with bus 5, so the box reads it as a Bluetooth pad and its speaker's reports
# can be counted (page-check/clicks/sony-speaker.js). Descriptors and feature
# answers are hid-tools' (sony_gamepad.py at f4a3253). It presses nothing: the
# hat rests and every button byte is 0.
#
# Usage: sudo python3 btsony-standin.py ds5|ds4 SECONDS STATEFILE [RAWFILE]
# It lives SECONDS or until STATEFILE.stop exists. STATEFILE counts what the box
# opened, asked and sent, as JSON. RAWFILE takes each output report whole, with
# its time (a double) and its length (two bytes) before it.
import json, os, select, struct, sys, time, zlib
KIND, SECONDS, STATE = sys.argv[1], float(sys.argv[2]), sys.argv[3]
RAW = open(sys.argv[4], 'wb') if len(sys.argv) > 4 else None
DESC = {'ds5': bytes.fromhex('05010905a10185010930093109320935150026ff007508950481020939150025073500463b016514750495018142650005091901290e150025017501950e8102750695018101050109330934150026ff007508950281020600ff150026ff007508954d853109319102093b810285320932958d91028533093395cd910285340934960d01910285350935964d01910285360936968d0191028537093796cd01910285380938960d0291028539093996220291020680ff850509339528b10285080934952fb102850909249513b10285200926953fb10285220940953fb10285800928953fb10285810929953fb1028582092a9509b1028583092b953fb10285f10931953fb10285f20932950fb10285f00930953fb102c0'),
        'ds4': bytes.fromhex('05010905a10185010930093109320935150026ff0075089504810209391500250775049501814205091901290e150025017501950e8102750695018101050109330934150026ff007508950281020604ff850209249524b10285a309259530b102850509269528b102850609279534b102850709289530b10285080929952fb1028509092a9513b1020603ff850309219526b10285040922952eb10285f00947953fb10285f10948953fb10285f20949950fb1020600ff85110920150026ff007508954d81020921910285120922958d8102092391028513092495cd81020925910285140926960d0181020927910285150928964d018102092991028516092a968d018102092b91028517092c96cd018102092d91028518092e960d028102092f9102851909309622028102093191020680ff85820922953fb10285830923b10285840924b10285900930b10285910931b10285920932b10285930933b10285a00940b10285a40944b102c0')}
FEATURES = {'ds5': {k: bytes.fromhex(v) for k, v in {5: '05fffff2ff04009d225edd922252ddba2251dd1c021c02fb1f05e0831f99df0720fcdf050000000000', 9: '0900000000000000000000000000000000000000', 32: '20417567203138203230323030363a32303a323903000400130300001e000001410a00000000000000000000040200002a000100060001000600000098d8b3b7'}.items()},
            'ds4': {k: bytes.fromhex(v) for k, v in {5: '051e000500e2fff222be228d224fdd4ddd39dd1c021c02e31f8bdf8c1eb4de302071e01000cafc644d', 163: 'a34170722020382032303134000000000030393a34363a3036000000000000000000010043030000005100050000800300'}.items()}}
UNIQ = {'ds5': '02:00:00:00:00:05', 'ds4': '02:00:00:00:00:04'}[KIND]
PID = {'ds5': 0x0CE6, 'ds4': 0x05C4}[KIND]
NAME = {'ds5': b'DualSense Wireless Controller', 'ds4': b'Wireless Controller'}[KIND]
CREATE2, DESTROY, INPUT2, GET_REPLY, SET_REPLY = 11, 1, 12, 10, 14
START, STOP, OPEN, CLOSE, OUTPUT, GET_REPORT, SET_REPORT = 2, 3, 4, 5, 6, 9, 13
SIZE = 4 + 4372
fd = os.open('/dev/uhid', os.O_RDWR | os.O_NONBLOCK)
def put(kind, data):
    os.write(fd, (struct.pack('<I', kind) + data).ljust(SIZE, b'\0'))
def crc(seed, data):
    return zlib.crc32(data, zlib.crc32(bytes([seed]))) & 0xFFFFFFFF
def sign(seed, data):
    return data + struct.pack('<I', crc(seed, data))
def feature(n):
    a = FEATURES[KIND].get(n)
    if a is None:
        return None
    a = bytearray(a)
    if KIND == 'ds5' and n == 0x09:
        a[1:7] = bytes(int(x, 16) for x in reversed(UNIQ.split(':')))
        return sign(0xA3, bytes(a[:16]))
    if KIND == 'ds5' and n == 0x05:
        return sign(0xA3, bytes(a[:37]))
    return bytes(a)
def report(t):
    r = bytearray(74)
    if KIND == 'ds5':
        r[0] = 0x31
        r[2:6] = b'\x80\x80\x80\x80'
        r[8] = t & 0xFF
        r[9] = 8
        clock = int(time.monotonic() * 3000000) & 0xFFFFFFFF
        r[29:33] = struct.pack('<I', clock)
        r[34] = r[38] = 0x80
        r[54] = 0x08
    else:
        r[0], r[1] = 0x11, 0xC0
        r[3:7] = b'\x80\x80\x80\x80'
        r[7] = 8
        r[9] = (t << 2) & 0xFC
        r[12:14] = struct.pack('<H', int(time.monotonic() * 187500) & 0xFFFF)
        r[32] = 0x08
        r[35] = 1
        r[37] = r[41] = 0x80
    return sign(0xA1, bytes(r))
d = DESC[KIND]
put(CREATE2, NAME.ljust(128, b'\0') + b'02:00:00:00:00:01'.ljust(64, b'\0') + UNIQ.encode().ljust(64, b'\0')
    + struct.pack('<HHIIII', len(d), 5, 0x054C, PID, 0x0100, 0) + d)
st = {'kind': KIND, 'opens': 0, 'closes': 0, 'inputs': 0, 'get': {}, 'refused': {}, 'set': {}, 'out': {}, 'started': False}
def count(id, data):
    k = '0x%02X' % id
    o = st['out'].setdefault(k, {'n': 0, 'sizes': {}, 'crc_ok': 0, 'first': 0, 'last': 0})
    o['n'] += 1
    o['sizes'][str(len(data))] = o['sizes'].get(str(len(data)), 0) + 1
    if len(data) > 5 and crc(0xA2, data[:-4]) == struct.unpack('<I', data[-4:])[0]:
        o['crc_ok'] += 1
    now = round(time.time(), 2)
    o['first'] = o['first'] or now
    o['last'] = now
    if RAW is not None:
        RAW.write(struct.pack('<dH', time.time(), len(data)) + data)
def save():
    t = STATE + '.new'
    with open(t, 'w') as f:
        json.dump(st, f)
    os.replace(t, STATE)
end, opened, t, nxt, saved = time.monotonic() + SECONDS, False, 0, time.monotonic(), 0
try:
    while time.monotonic() < end and not os.path.exists(STATE + '.stop'):
        wait = max(0.0, nxt - time.monotonic()) if opened else 0.2
        if select.select([fd], [], [], wait)[0]:
            ev = os.read(fd, SIZE)
            kind = struct.unpack_from('<I', ev)[0]
            if kind == START:
                st['started'] = True
            elif kind == OPEN:
                opened, nxt = True, time.monotonic()
                st['opens'] += 1
            elif kind == CLOSE:
                opened = False
                st['closes'] += 1
            elif kind == OUTPUT:
                size, = struct.unpack_from('<H', ev, 4 + 4096)
                data = ev[4:4 + size]
                count(data[0], data)
            elif kind == GET_REPORT:
                rid, rnum = struct.unpack_from('<IB', ev, 4)
                a = feature(rnum)
                k = '0x%02X' % rnum
                if a is None:
                    st['refused'][k] = st['refused'].get(k, 0) + 1
                    put(GET_REPLY, struct.pack('<IHH', rid, 5, 0))
                else:
                    st['get'][k] = st['get'].get(k, 0) + 1
                    put(GET_REPLY, struct.pack('<IHH', rid, 0, len(a)) + a)
            elif kind == SET_REPORT:
                rid, rnum = struct.unpack_from('<IB', ev, 4)
                k = '0x%02X' % rnum
                st['set'][k] = st['set'].get(k, 0) + 1
                put(SET_REPLY, struct.pack('<IH', rid, 0))
        if opened and time.monotonic() >= nxt:
            r = report(t)
            put(INPUT2, struct.pack('<H', len(r)) + r)
            t += 1
            st['inputs'] += 1
            nxt = max(nxt + 0.004, time.monotonic() - 0.02)
        if time.monotonic() - saved > 0.5:
            saved = time.monotonic()
            save()
finally:
    put(DESTROY, b'')
    st['done'] = True
    save()
    if RAW is not None:
        RAW.close()
