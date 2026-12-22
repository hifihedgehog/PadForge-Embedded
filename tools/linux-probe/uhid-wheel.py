"""uhid-wheel.py PERSONA LOG SECONDS: a wheel stand-in through uhid. It takes the report descriptor, the IDs, the product string and the
idle report from a persona.c file, sends the idle report every 8 ms while the device is open, and logs each output report as persona.c
does. Needs write access to /dev/uhid."""
import os, select, signal, struct, sys, time

persona, logname, seconds = sys.argv[1], sys.argv[2], float(sys.argv[3])
b = lambda text: bytes(int(x, 16) for x in text.split())
device = report = idle = None
name = b''
for line in open(persona, encoding='ascii'):
    key, _, rest = line.rstrip('\r\n').partition(' ')
    if key == 'device':
        device = b(rest)
    elif key == 'report':
        report = b(rest.partition(' ')[2])
    elif key == 'string' and rest.startswith('2 '):
        name = b(rest[2:]).decode('utf-16-le').encode('ascii')
    elif key == 'input':
        idle = b(rest.split(' ', 3)[3])
vendor, product = struct.unpack_from('<HH', device, 8)
log = open(logname, 'w', encoding='ascii', buffering=1)
start = time.monotonic()
say = lambda text: log.write('%.3f %s\n' % (time.monotonic() - start, text))
SIZE = 4 + 4372
fd = os.open('/dev/uhid', os.O_RDWR)
event = lambda kind, body: os.write(fd, (struct.pack('<I', kind) + body).ljust(SIZE, b'\0'))
event(11, struct.pack('<128s64s64sHHIIII4096s', name, b'', b'', len(report), 3, vendor, product, 0x111, 0, report))
stop = [False]
signal.signal(signal.SIGTERM, lambda *a: stop.__setitem__(0, True))
opened, last = False, 0.0
while not stop[0] and time.monotonic() - start < seconds:
    if select.select([fd], [], [], 0.004)[0]:
        got = os.read(fd, SIZE)
        kind = struct.unpack_from('<I', got)[0]
        if kind == 4:
            opened = True
        elif kind == 5:
            opened = False
        elif kind == 6:
            size, rtype = struct.unpack_from('<HB', got, 4 + 4096)
            say('out 0x01 ' + got[4:4 + size].hex(' '))
        elif kind == 9:
            event(10, struct.pack('<IHH', struct.unpack_from('<I', got, 4)[0], 5, 0))
        elif kind == 13:
            ident, rnum, rtype, size = struct.unpack_from('<IBBH', got, 4)
            say('set 0x%02x type %d %s' % (rnum, rtype, got[12:12 + size].hex(' ')))
            event(14, struct.pack('<IH', ident, 0))
    now = time.monotonic()
    if opened and now - last >= 0.008:
        event(12, struct.pack('<H', len(idle)) + idle)
        last = now
event(1, b'')
say('ended')
