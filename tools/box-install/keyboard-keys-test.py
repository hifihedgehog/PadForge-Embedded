#!/usr/bin/env python3
# Checks that a keyboard plugged into the box acts on nothing on the box
# (install.sh, the keys' settings). It makes a uinput keyboard named
# "pfe key test" and prints booleans and counts only. Run it on the board
# as root, with the box's service stopped so PadForge does not list and
# save the test keyboard, and start the service after:
#
#   sudo systemctl stop padforge-embedded
#   sudo python3 keyboard-keys-test.py probe
#   sudo python3 keyboard-keys-test.py cad 12
#   sudo systemctl start padforge-embedded
#
# probe: the positive control first, a console switch to tty2 and back,
# which shows the console reads the keyboard. Then whether SysRq's handler
# is on the keyboard and Alt+SysRq+H prints a line, whether logind holds
# its node open for Power and Sleep keys, and whether any console shows a
# login prompt. The gb keymap binds Caps Lock to CtrlL_Lock, so a light
# shows nothing here.
# cad N: presses Ctrl+Alt+Delete N times, 12 of them in under a second,
# past systemd's 7 in 2 s that force a reboot unless its burst action is
# none, and reports whether the board kept its boot time. On an image
# without the settings one press reboots the board.
import fcntl, os, select, struct, subprocess, sys, time

UI_SET_EVBIT, UI_SET_KEYBIT, UI_SET_LEDBIT = 0x40045564, 0x40045565, 0x40045569
UI_DEV_SETUP, UI_DEV_CREATE, UI_DEV_DESTROY = 0x405C5503, 0x5501, 0x5502
EV_SYN, EV_KEY, EV_LED = 0, 1, 0x11
KEY_LEFTCTRL, KEY_LEFTALT, KEY_DELETE, KEY_SYSRQ, KEY_H, KEY_CAPSLOCK = 29, 56, 111, 99, 35, 58
LED_CAPSL = 1
FMT = 'llHHi'
SIZE = struct.calcsize(FMT)
NAME = 'pfe key test'


def run(*cmd):
    return subprocess.run(cmd, capture_output=True, text=True).stdout


def make():
    fd = os.open('/dev/uinput', os.O_RDWR | os.O_NONBLOCK)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
    for c in range(1, 128):
        fcntl.ioctl(fd, UI_SET_KEYBIT, c)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_LED)
    for l in (0, 1, 2):
        fcntl.ioctl(fd, UI_SET_LEDBIT, l)
    fcntl.ioctl(fd, UI_DEV_SETUP, struct.pack('HHHH80sI', 0x06, 0, 0, 1, NAME.encode(), 0))
    fcntl.ioctl(fd, UI_DEV_CREATE)
    time.sleep(2.0)
    return fd


GAP = [0.05]


def key(fd, code, value):
    os.write(fd, struct.pack(FMT, 0, 0, EV_KEY, code, value))
    os.write(fd, struct.pack(FMT, 0, 0, EV_SYN, 0, 0))
    time.sleep(GAP[0])


def node():
    for block in open('/proc/bus/input/devices').read().split('\n\n'):
        if 'Name="%s"' % NAME in block:
            for line in block.split('\n'):
                if line.startswith('H: Handlers='):
                    hs = line.split('=', 1)[1].split()
                    ev = [h for h in hs if h.startswith('event')]
                    return (ev[0] if ev else None), sorted(h for h in hs if not h.startswith('event'))
    return None, []


def led_seen(fd, code, value, ms):
    end = time.time() + ms / 1000.0
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], max(0.0, end - time.time()))
        if not r:
            break
        try:
            data = os.read(fd, SIZE * 32)
        except BlockingIOError:
            continue
        for i in range(0, len(data) - SIZE + 1, SIZE):
            _, _, t, c, v = struct.unpack(FMT, data[i:i + SIZE])
            if t == EV_LED and c == code and v == value:
                return True
    return False


def sysrq_lines():
    return sum(1 for l in run('dmesg').split('\n') if 'sysrq' in l.lower())


def probe(fd):
    ev, handlers = node()
    print('node found:', ev is not None, '| handlers:', ' '.join(handlers))
    props = run('udevadm', 'info', '-q', 'property', '-n', '/dev/input/' + ev) if ev else ''
    cur = [l for l in props.split('\n') if l.startswith('CURRENT_TAGS=')]
    print('power-switch in current tags:', bool(cur) and 'power-switch' in cur[0])
    pid = run('pidof', 'systemd-logind').split()[0]
    held = []
    for f in os.listdir('/proc/%s/fd' % pid):
        try:
            held.append(os.path.basename(os.readlink('/proc/%s/fd/%s' % (pid, f))))
        except OSError:
            pass
    print('logind holds the node open:', ev in held)
    # Positive control: the console's keyboard handler switches consoles
    # on Alt+F2 and back on Alt+F1. The gb keymap binds Caps Lock to
    # CtrlL_Lock, so its light shows nothing here.
    def active():
        return open('/sys/class/tty/tty0/active').read().strip()
    def prompts():
        return run('systemctl', 'list-units', '--no-legend', 'autovt@*', 'getty@tty*').count('.service')
    was, before_prompts = active(), prompts()
    key(fd, KEY_LEFTALT, 1); key(fd, 60, 1); key(fd, 60, 0); key(fd, KEY_LEFTALT, 0)
    time.sleep(1.5)
    moved, after_prompts = active(), prompts()
    for _ in range(3):
        key(fd, KEY_LEFTALT, 1); key(fd, 59, 1); key(fd, 59, 0); key(fd, KEY_LEFTALT, 0)
        time.sleep(1.5)
        if active() == was:
            break
    print('console switch reached tty2, then back:', moved == 'tty2', active() == was)
    print('login prompts before and after the switch:', before_prompts, after_prompts)
    before = sysrq_lines()
    key(fd, KEY_LEFTALT, 1)
    key(fd, KEY_SYSRQ, 1)
    key(fd, KEY_H, 1)
    key(fd, KEY_H, 0)
    key(fd, KEY_SYSRQ, 0)
    key(fd, KEY_LEFTALT, 0)
    time.sleep(0.5)
    print('new SysRq lines after Alt+SysRq+H:', sysrq_lines() - before)
    print('kernel.sysrq:', open('/proc/sys/kernel/sysrq').read().strip())
    print('getty@tty1:', run('systemctl', 'is-active', 'getty@tty1.service').strip(),
          run('systemctl', 'is-enabled', 'getty@tty1.service').strip())
    print('autovt units running:', sum(1 for l in run('systemctl', 'list-units', '--no-legend', 'autovt@*').split('\n') if l.strip()))
    print('ctrl-alt-del.target:', run('systemctl', 'is-enabled', 'ctrl-alt-del.target').strip(),
          '|', run('systemctl', 'show', '-p', 'CtrlAltDelBurstAction').strip())


def cad(fd, n):
    up = run('uptime', '-s').strip()
    t0 = time.time()
    GAP[0] = 0.01
    for _ in range(n):
        key(fd, KEY_LEFTCTRL, 1)
        key(fd, KEY_LEFTALT, 1)
        key(fd, KEY_DELETE, 1)
        key(fd, KEY_DELETE, 0)
        key(fd, KEY_LEFTALT, 0)
        key(fd, KEY_LEFTCTRL, 0)
    print('presses:', n, 'in seconds:', round(time.time() - t0, 2))
    GAP[0] = 0.05
    sys.stdout.flush()
    time.sleep(20)
    print('still up after 20 s with the same boot time:', run('uptime', '-s').strip() == up)
    was = open('/sys/class/tty/tty0/active').read().strip()
    key(fd, KEY_LEFTALT, 1); key(fd, 60, 1); key(fd, 60, 0); key(fd, KEY_LEFTALT, 0)
    time.sleep(1.5)
    moved = open('/sys/class/tty/tty0/active').read().strip()
    for _ in range(3):
        key(fd, KEY_LEFTALT, 1); key(fd, 59, 1); key(fd, 59, 0); key(fd, KEY_LEFTALT, 0)
        time.sleep(1.5)
        if open('/sys/class/tty/tty0/active').read().strip() == was:
            break
    print('same keyboard, same run: console switch reached tty2, then back:', moved == 'tty2',
          open('/sys/class/tty/tty0/active').read().strip() == was)
    print('systemd lines for the presses:', sum(1 for l in run('journalctl', '-b', '--no-pager', '-u', 'init.scope', '--since', '-60s').split('\n')
                                               if 'SIGINT' in l or 'ctrl-alt-del' in l.lower()))


if __name__ == "__main__":
    fd = make()
    try:
        if sys.argv[1] == 'probe':
            probe(fd)
        else:
            cad(fd, int(sys.argv[2]))
    finally:
        fcntl.ioctl(fd, UI_DEV_DESTROY)
        os.close(fd)
