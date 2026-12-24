#!/usr/bin/env python3
"""A stand-in for a DJI screen remote on the network, which the box's reader
(tools/box/sdlbox/djinet.c) connects to on TCP port 40007.

The frames are those the public readers of the port take, dji-rc-linux
(dji_rc_joystick.c 139-236) and dji-rc-joystick (mod/rc/duml.go, info.go
11-22, profile.go 92-117). Each DUML frame comes in an envelope, 55 CC 30 75
and its length. 06/AE holds the controls, 06/1E the battery percent in its
byte 4, and 00/81 the model, rm330 for the DJI RC and rc331 for the DJI RC 2.
The RC 2 also ends each link after 2.5 seconds and resets one it is sent
anything on (profile.go 101-107).

Lines on standard input change it:

  set NAME VALUE   rx, ry, ly, lx, dial or dial2 from -660 to 660, buttons
                   and mode in hex, battery in percent
  mute 1           sends nothing, until mute 0
  close, reset     ends every link, with a FIN or with an RST
  listen 0         refuses every connection, until listen 1
  count            prints the links there are, the links taken, and the
                   frames received since the last count

Usage: dji-remote.py [--port N] [--model NAME] [--cycle MS] [--never]
  --cycle moves one control after another, MS milliseconds each, and keeps
          running when its input ends
  --never leaves every connect without an answer
"""
import argparse
import os
import selectors
import socket
import struct
import sys
import time

AXES = ("rx", "ry", "ly", "lx", "dial", "dial2")


def crc8(data):
    crc = 0x77
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = crc >> 1 ^ 0x8C if crc & 1 else crc >> 1
    return crc


def crc16(data):
    crc = 0x3692
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = crc >> 1 ^ 0x8408 if crc & 1 else crc >> 1
    return crc


def frame(kind, command_set, command, payload, sequence):
    head = struct.pack("<BH", 0x55, 13 + len(payload) | 1 << 10)
    body = head + bytes([crc8(head)]) + struct.pack("<BBHBBB", 0x06, 0x02, sequence, kind, command_set, command) + payload
    body += struct.pack("<H", crc16(body))
    return b"\x55\xCC\x30\x75" + struct.pack("<I", len(body)) + body


class Remote:
    def __init__(self, options):
        self.model = options.model
        self.port = options.port
        self.values = dict.fromkeys(AXES, 0)
        self.values.update(buttons=0, mode=1, battery=-1)
        self.muted = False
        self.links = {}
        self.taken = 0
        self.received = {}
        self.sequence = 0
        self.selector = selectors.DefaultSelector()
        self.listener = None
        self.listen()

    def listen(self):
        if self.listener:
            return
        self.listener = socket.socket()
        self.listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.listener.bind(("127.0.0.1", self.port))
        self.listener.listen(8)
        self.listener.setblocking(False)
        self.selector.register(self.listener, selectors.EVENT_READ, self.accept)

    def refuse(self):
        if self.listener:
            self.selector.unregister(self.listener)
            self.listener.close()
            self.listener = None

    def build(self, kind, command_set, command, payload):
        self.sequence = self.sequence + 1 & 0xFFFF
        return frame(kind, command_set, command, payload, self.sequence)

    def controls(self):
        v = self.values
        data = struct.pack("<HHB6H", v["buttons"], v["mode"], 0, *(1024 + v[name] for name in AXES))
        out = self.build(0x00, 0x06, 0xAE, data)
        if v["battery"] >= 0:
            out += self.build(0x00, 0x06, 0x1E, bytes([0, 0, 0, 0, v["battery"], 0, 0, 0, 0]))
        return out

    def accept(self, listener):
        link, _ = listener.accept()
        link.setblocking(False)
        self.links[link] = {"since": time.monotonic(), "reset": None}
        self.taken += 1
        self.selector.register(link, selectors.EVENT_READ, self.read)
        if self.muted:
            return
        # The DJI RC's request asks for an acknowledgment, which the reader
        # must send.
        if self.model:
            self.send(link, self.build(0x40 if self.model == "rm330" else 0, 0x00, 0x81, self.model.encode() + b"\0\0\0"))
        self.send(link, self.controls())

    def drop(self, link, reset=False):
        if link not in self.links:
            return
        if reset:
            link.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
        self.selector.unregister(link)
        del self.links[link]
        link.close()

    def send(self, link, data):
        try:
            link.send(data)
        except OSError:
            self.drop(link)

    def read(self, link):
        try:
            data = link.recv(4096)
        except OSError:
            data = b""
        if not data:
            self.drop(link)
            return
        while data:
            if data[:4] != b"\x55\xCC\x30\x75" or len(data) < 8:
                print("not an envelope:", data.hex(), flush=True)
                return
            length = struct.unpack("<I", data[4:8])[0]
            body, data = data[8:8 + length], data[8 + length:]
            good = len(body) == length and body[3] == crc8(body[:3]) and crc16(body[:-2]) == struct.unpack("<H", body[-2:])[0]
            name = "%02x/%02x type %02x from %02x to %02x" % (body[9], body[10], body[8], body[4], body[5]) if good else "bad"
            self.received[name] = self.received.get(name, 0) + 1
        if self.model == "rc331" and self.links[link]["reset"] is None:
            self.links[link]["reset"] = time.monotonic() + 0.1

    def send_all(self):
        if not self.muted:
            data = self.controls()
            for link in list(self.links):
                self.send(link, data)

    def recycle(self, now):
        for link, state in list(self.links.items()):
            if state["reset"] is not None and now >= state["reset"]:
                self.drop(link, reset=True)
            elif self.model == "rc331" and now >= state["since"] + 2.5:
                self.drop(link)

    def line(self, text):
        words = text.split()
        if not words:
            return
        if words[0] == "set" and len(words) == 3 and words[1] in self.values:
            self.values[words[1]] = int(words[2], 16 if words[1] in ("buttons", "mode") else 10)
            self.send_all()
        elif words[0] == "mute":
            self.muted = words[1] == "1"
        elif words[0] in ("close", "reset"):
            for link in list(self.links):
                self.drop(link, words[0] == "reset")
        elif words[0] == "listen":
            self.listen() if words[1] == "1" else self.refuse()
        elif words[0] == "count":
            print("port %d: %d links, %d taken, received %s" % (self.port, len(self.links), self.taken, self.received), flush=True)
            self.received = {}
        else:
            print("not a line the remote knows:", text, flush=True)


def steps():
    """The moves of --cycle, one control each, with rest between."""
    rest = dict.fromkeys(AXES, 0)
    rest.update(buttons=0, mode=1)
    while True:
        for name in AXES:
            for value in (660, -660):
                yield {**rest, name: value}
        for name, bits in (("buttons", (0x20, 0x100, 0xC0, 0x80)), ("mode", (0x5, 0x9, 0, 2))):
            for value in bits:
                yield {**rest, name: value}
        yield rest


def never(port):
    """A connect to a listener whose queue is full gets no answer."""
    listener = socket.socket()
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.bind(("127.0.0.1", port))
    listener.listen(0)
    filler = socket.create_connection(("127.0.0.1", port))
    sys.stdin.read()
    if not sys.stdin.isatty():
        while OPTIONS.cycle:
            time.sleep(60)
    filler.close()


parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=40007)
parser.add_argument("--model", default="")
parser.add_argument("--cycle", type=int, default=0)
parser.add_argument("--never", action="store_true")
OPTIONS = parser.parse_args()
if OPTIONS.never:
    never(OPTIONS.port)
    sys.exit()
remote = Remote(OPTIONS)
selector = remote.selector
moves = steps()
partial = ""
next_send = next_move = time.monotonic()
if OPTIONS.cycle:
    remote.values["battery"] = 80
else:
    selector.register(0, selectors.EVENT_READ, None)
while True:
    for key, _ in selector.select(0.01):
        if key.data:
            key.data(key.fileobj)
            continue
        text = os.read(0, 4096).decode()
        if not text:
            sys.exit()
        *lines, partial = (partial + text).split("\n")
        for line in lines:
            remote.line(line)
    now = time.monotonic()
    remote.recycle(now)
    if OPTIONS.cycle and now >= next_move:
        next_move = now + OPTIONS.cycle / 1000
        remote.values.update(next(moves))
        next_send = now
    if now >= next_send:
        next_send = now + 0.1
        remote.send_all()
