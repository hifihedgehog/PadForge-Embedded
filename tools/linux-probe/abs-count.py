"""Counts the X axis events of each joystick input on dummy_hcd's port for a
few seconds: the input devices /proc/bus/input/devices lists under
dummy_hcd with a js handler. Prints each one's event node, name, the count
and the lowest and highest value seen. Run with sudo.
Usage: abs-count.py [SECONDS]"""
import os, select, struct, sys, time

seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 3.0
nodes = {}
for block in open('/proc/bus/input/devices').read().split('\n\n'):
    if 'Sysfs=/devices/platform/dummy_hcd' not in block:
        continue
    name = next((l[9:-1] for l in block.splitlines() if l.startswith('N: Name="')), '?')
    handlers = next((l for l in block.splitlines() if l.startswith('H: Handlers=')), '')
    if ' js' not in handlers and 'Handlers=js' not in handlers:
        continue
    event = next((h for h in handlers[12:].split() if h.startswith('event')), None)
    if event:
        nodes['/dev/input/' + event] = name
fds = {os.open(n, os.O_RDONLY | os.O_NONBLOCK): n for n in nodes}
counts = {n: [0, None, None] for n in nodes}
end = time.monotonic() + seconds
while time.monotonic() < end:
    ready, _, _ = select.select(list(fds), [], [], 0.2)
    for fd in ready:
        data = os.read(fd, 24 * 64)
        for i in range(0, len(data) - 23, 24):
            _, _, kind, code, value = struct.unpack_from('<qqHHi', data, i)
            if kind == 3 and code == 0:
                c = counts[fds[fd]]
                c[0] += 1
                c[1] = value if c[1] is None else min(c[1], value)
                c[2] = value if c[2] is None else max(c[2], value)
for n, (count, low, high) in counts.items():
    print(n, repr(nodes[n]), 'X events', count, 'range', low, high)
if not nodes:
    print('no joystick input on dummy_hcd')
