#!/usr/bin/env python3
# A stand-in for a Wii Remote in its SYNC pairing, made from a Raspberry
# Pi's own Bluetooth controller through the kernel's management socket,
# for the Pair dialog of a box beside it (page-check/clicks/pair-families.js,
# the run wiiremote). It runs on a second Raspberry Pi, with bluetoothd
# stopped there, since the stand-in takes the PIN request bluetoothd would
# take.
#
# It names the controller "Nintendo RVL-CNT-01" with a Wii Remote's class
# of device, 0x002504 (major 0x05, minor 0x04, PadForge
# WiiPairingService.cs 58-59), turns Secure Simple Pairing and Low Energy
# off, as the remote has neither, and makes the controller bondable,
# connectable and discoverable (BlueZ doc/mgmt-api.txt at 5.82). A host
# that pairs it by SYNC sends its own address as the PIN, low byte first
# (BlueZ plugins/autopair.c 61-103 at 5.82, WiiPairingService.cs 253 and
# 323-328). The PIN request carries the host's address in that order, so
# the stand-in answers it with those six bytes. It answers service
# searches on PSM 1 with no records, so the host's search ends at once.
#
# The class reads 0x002504 only with no service bits and the limited
# discoverable bit (kernel hci_sync.c hci_update_class_sync), so the
# stand-in clears the controller's service list while it is off
# (mgmt.c remove_uuid) and turns limited discoverable on, which needs a
# timeout (mgmt.c set_discoverable). bluetoothd clears the list and adds
# its own services back when it starts (src/adapter.c at 5.82, 10222 and
# 1300-1325).
#
# A host that has seen this controller before holds its old name, and
# BlueZ then tells the kernel the name is known, so the kernel never asks
# for the new one (src/adapter.c at 5.82, 7388-7391 and 7448-7449,
# src/device.c 4625). The stand-in therefore also writes its name into
# the controller's extended inquiry response, whose complete name BlueZ
# takes and keeps (src/adapter.c 7346-7347). The kernel writes that
# response only with SSP on (hci_sync.c hci_update_eir_sync), so the
# stand-in writes it with a raw HCI command. A real remote sends no such
# response, and a host new to it reads its name by a name request.
#
# The state file holds counts and same/differ verdicts only, never an
# address, a PIN or a key. At the end the stand-in removes the key it got,
# and bluetoothd puts its own settings back when it starts again.
#
# Usage: sudo python3 wii-standin.py SECONDS STATEFILE
# It lives SECONDS or until STATEFILE.stop exists.
import ctypes
import json
import os
import select
import socket
import struct
import sys
import time

AF_BLUETOOTH, BTPROTO_HCI, HCI_CHANNEL_CONTROL, HCI_DEV_NONE = 31, 1, 3, 0xFFFF
HCI_CHANNEL_RAW, SOL_HCI, HCI_FILTER = 0, 0, 2
HCI_WRITE_EIR, HCI_READ_EIR = 0x0C52, 0x0C51
INDEX = 0
OP_REMOVE_UUID = 0x0011

OP_READ_INFO, OP_SET_POWERED, OP_SET_DISCOVERABLE, OP_SET_CONNECTABLE = 0x0004, 0x0005, 0x0006, 0x0007
OP_SET_BONDABLE, OP_SET_SSP, OP_SET_LE, OP_SET_DEV_CLASS = 0x0009, 0x000B, 0x000D, 0x000E
OP_SET_LOCAL_NAME, OP_PIN_CODE_REPLY, OP_UNPAIR_DEVICE, OP_USER_CONFIRM_NEG_REPLY = 0x000F, 0x0016, 0x001B, 0x001D
EV_CMD_COMPLETE, EV_CMD_STATUS, EV_NEW_LINK_KEY = 0x0001, 0x0002, 0x0009
EV_CONNECTED, EV_DISCONNECTED, EV_PIN_CODE_REQUEST = 0x000B, 0x000C, 0x000E
EV_USER_CONFIRM_REQUEST, EV_AUTH_FAILED = 0x000F, 0x0011

NAME = b'Nintendo RVL-CNT-01'
SETTING_BITS = {'powered': 0, 'connectable': 1, 'discoverable': 3, 'bondable': 4, 'ssp': 6, 'bredr': 7, 'le': 9}

seconds, state = float(sys.argv[1]), sys.argv[2]
STOP = state + '.stop'
st = {'set_up': False, 'settings': None, 'class_ok': None, 'class_hex': None, 'name_ok': None,
      'eir_written': None, 'eir_reads_back': None, 'settings_at_end': None, 'connects': 0, 'disconnects': 0,
      'pin_requests': 0, 'pin_replies_ok': 0, 'confirm_requests': 0, 'auth_failed': [], 'link_keys': 0,
      'key_for_pin_host': None, 'key_pin_length_6': None, 'sdp_connects': 0, 'sdp_from_pin_host': None,
      'sdp_requests': {}, 'unpaired': None, 'errors': [], 'done': False}


def save():
    tmp = state + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(st, f)
    os.replace(tmp, state)


class SockaddrHci(ctypes.Structure):
    _fields_ = [('family', ctypes.c_ushort), ('dev', ctypes.c_ushort), ('channel', ctypes.c_ushort)]


libc = ctypes.CDLL(None, use_errno=True)
mgmt = socket.socket(AF_BLUETOOTH, socket.SOCK_RAW | socket.SOCK_CLOEXEC, BTPROTO_HCI)
addr = SockaddrHci(AF_BLUETOOTH, HCI_DEV_NONE, HCI_CHANNEL_CONTROL)
if libc.bind(mgmt.fileno(), ctypes.byref(addr), ctypes.sizeof(addr)) != 0:
    st['errors'].append('bind errno %d' % ctypes.get_errno())
    st['done'] = True
    save()
    sys.exit(1)

pending = []
pin_host = None


def send(op, params=b''):
    mgmt.send(struct.pack('<HHH', op, INDEX, len(params)) + params)


def read_event(timeout):
    r, _, _ = select.select([mgmt], [], [], timeout)
    if not r:
        return None
    data = mgmt.recv(4096)
    code, index, length = struct.unpack_from('<HHH', data)
    return code, index, data[6:6 + length]


def command(op, params=b''):
    """Sends a command and returns its status and reply, keeping other
    events for the loop."""
    send(op, params)
    end = time.monotonic() + 5
    while time.monotonic() < end:
        ev = read_event(0.5)
        if ev is None:
            continue
        code, index, body = ev
        if code in (EV_CMD_COMPLETE, EV_CMD_STATUS) and struct.unpack_from('<H', body)[0] == op:
            return body[2], body[3:]
        pending.append(ev)
    return None, b''


def settings_of(info):
    current = struct.unpack_from('<I', info, 6 + 1 + 2 + 4)[0]
    return {k: bool(current >> b & 1) for k, b in SETTING_BITS.items()}


def must(name, op, params=b''):
    status, reply = command(op, params)
    if status != 0:
        st['errors'].append('%s status %s' % (name, status))
    return reply


def address_text(b):
    return ':'.join('%02X' % x for x in reversed(b))


def raw_command(opcode, params=b''):
    """Sends one HCI command on the raw channel and returns its status and
    return parameters (Bluetooth Core, Vol 4 Part E, 7.7.14 and 7.7.15)."""
    raw = socket.socket(AF_BLUETOOTH, socket.SOCK_RAW | socket.SOCK_CLOEXEC, BTPROTO_HCI)
    try:
        where = SockaddrHci(AF_BLUETOOTH, INDEX, HCI_CHANNEL_RAW)
        if libc.bind(raw.fileno(), ctypes.byref(where), ctypes.sizeof(where)) != 0:
            return None, b''
        raw.setsockopt(SOL_HCI, HCI_FILTER, struct.pack('<IIIHxx', 1 << 4, (1 << 0x0E) | (1 << 0x0F), 0, 0))
        raw.send(b'\x01' + struct.pack('<HB', opcode, len(params)) + params)
        end = time.monotonic() + 3
        while time.monotonic() < end:
            r, _, _ = select.select([raw], [], [], 0.5)
            if not r:
                continue
            d = raw.recv(300)
            if len(d) >= 7 and d[0] == 0x04 and d[1] == 0x0E and struct.unpack_from('<H', d, 4)[0] == opcode:
                return d[6], d[7:]
            if len(d) >= 7 and d[0] == 0x04 and d[1] == 0x0F and struct.unpack_from('<H', d, 5)[0] == opcode:
                return d[3], b''
        return None, b''
    finally:
        raw.close()


def handle(ev):
    global pin_host
    code, index, body = ev
    if index != INDEX:
        return
    if code == EV_CONNECTED:
        st['connects'] += 1
    elif code == EV_DISCONNECTED:
        st['disconnects'] += 1
    elif code == EV_PIN_CODE_REQUEST:
        st['pin_requests'] += 1
        host, kind = body[0:6], body[6]
        if pin_host is None:
            pin_host = host
        pin = host + bytes(10)
        status, _ = command(OP_PIN_CODE_REPLY, host + bytes([kind, 6]) + pin)
        if status == 0:
            st['pin_replies_ok'] += 1
    elif code == EV_USER_CONFIRM_REQUEST:
        st['confirm_requests'] += 1
        command(OP_USER_CONFIRM_NEG_REPLY, body[0:7])
    elif code == EV_AUTH_FAILED:
        st['auth_failed'].append(body[7])
    elif code == EV_NEW_LINK_KEY:
        st['link_keys'] += 1
        key_addr = body[1:7]
        st['key_for_pin_host'] = 'same' if pin_host is not None and key_addr == pin_host else 'differ'
        st['key_pin_length_6'] = body[1 + 6 + 1 + 1 + 16] == 6


# The controller as a Wii Remote. SSP and LE change only while it is off
# (mgmt.c set_ssp), the class and the name are programmed at power on.
info = must('read info', OP_READ_INFO)
must('power off', OP_SET_POWERED, b'\x00')
must('ssp off', OP_SET_SSP, b'\x00')
must('le off', OP_SET_LE, b'\x00')
must('services clear', OP_REMOVE_UUID, bytes(16))
must('name', OP_SET_LOCAL_NAME, NAME.ljust(249, b'\0') + b'Nintendo'.ljust(11, b'\0'))
must('class', OP_SET_DEV_CLASS, b'\x05\x04')
must('bondable', OP_SET_BONDABLE, b'\x01')
must('connectable', OP_SET_CONNECTABLE, b'\x01')
must('power on', OP_SET_POWERED, b'\x01')
must('limited discoverable', OP_SET_DISCOVERABLE, b'\x02' + struct.pack('<H', min(int(seconds) + 60, 65535)))
eir = (bytes([len(NAME) + 1, 0x09]) + NAME).ljust(240, b'\0')
status, _ = raw_command(HCI_WRITE_EIR, b'\x01' + eir)
st['eir_written'] = status == 0
status, back = raw_command(HCI_READ_EIR)
st['eir_reads_back'] = status == 0 and len(back) >= 241 and back[1:241] == eir
if not st['eir_written']:
    st['errors'].append('eir write status %s' % status)
info = must('read info again', OP_READ_INFO)
if len(info) >= 280:
    st['settings'] = settings_of(info)
    cod = info[6 + 1 + 2 + 4 + 4:6 + 1 + 2 + 4 + 4 + 3]
    st['class_hex'] = '0x%02X%02X%02X' % (cod[2], cod[1], cod[0])
    st['class_ok'] = cod == b'\x04\x25\x00'
    name = info[6 + 1 + 2 + 4 + 4 + 3:6 + 1 + 2 + 4 + 4 + 3 + 249].split(b'\0')[0]
    st['name_ok'] = name == NAME
st['set_up'] = not st['errors']
save()

# Service searches on PSM 1 get no records (Bluetooth Core, Vol 3 Part B,
# 4.5 and 4.7: a response with an empty list and no continuation).
sdp = socket.socket(AF_BLUETOOTH, socket.SOCK_SEQPACKET, socket.BTPROTO_L2CAP)
sdp.bind((socket.BDADDR_ANY, 1))
sdp.listen(2)
clients = []


def sdp_reply(c, pdu):
    if len(pdu) < 5:
        return
    pid, tid = pdu[0], pdu[1:3]
    st['sdp_requests'][str(pid)] = st['sdp_requests'].get(str(pid), 0) + 1
    if pid == 0x02:
        body = b'\x00\x00\x00\x00\x00'
        c.send(bytes([0x03]) + tid + struct.pack('>H', len(body)) + body)
    elif pid == 0x06:
        body = struct.pack('>H', 2) + b'\x35\x00' + b'\x00'
        c.send(bytes([0x07]) + tid + struct.pack('>H', len(body)) + body)
    else:
        body = struct.pack('>H', 0x0002 if pid == 0x04 else 0x0003)
        c.send(bytes([0x01]) + tid + struct.pack('>H', len(body)) + body)


end = time.monotonic() + seconds
while time.monotonic() < end and not os.path.exists(STOP):
    while pending:
        handle(pending.pop(0))
    r, _, _ = select.select([mgmt, sdp] + clients, [], [], 0.5)
    for s in r:
        if s is mgmt:
            ev = read_event(0)
            if ev is not None:
                handle(ev)
        elif s is sdp:
            c, (peer, _) = sdp.accept()
            st['sdp_connects'] += 1
            if pin_host is not None:
                st['sdp_from_pin_host'] = 'same' if peer.upper() == address_text(pin_host) else 'differ'
            clients.append(c)
        else:
            try:
                pdu = s.recv(1024)
            except OSError:
                pdu = b''
            if not pdu:
                clients.remove(s)
                s.close()
            else:
                sdp_reply(s, pdu)
    save()

for c in clients:
    c.close()
sdp.close()
if pin_host is not None:
    status, _ = command(OP_UNPAIR_DEVICE, pin_host + b'\x00\x01')
    st['unpaired'] = status == 0
info = must('read info at end', OP_READ_INFO)
if len(info) >= 280:
    st['settings_at_end'] = settings_of(info)
    if st['settings_at_end']['discoverable'] and st['settings_at_end']['connectable']:
        must('discoverable off', OP_SET_DISCOVERABLE, b'\x00\x00\x00')
mgmt.close()
st['done'] = True
save()
print('stand-in done')
