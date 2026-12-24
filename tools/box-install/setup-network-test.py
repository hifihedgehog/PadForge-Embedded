#!/usr/bin/env python3
# Checks with real packets what a guest of the setup network reaches on the
# box. It runs the setup helper of this folder in network namespaces that end
# with it, so it touches no network of the machine. Run it as root on a Linux
# system with nft, ip and dnsmasq (Debian's nftables, iproute2, dnsmasq-base):
#
#   setup-network-test.py [--dnsmasq PATH]
#
# A virtual cable to a guest stands in for the access point, and its end on
# the box is named wlan0. A second one, eth0, stands in for another network.
# Two halves of 10.42.0.0/24 are their addresses. The helper is the real one
# and so is its nft. Its NetworkManager commands are answered here, and
# dnsmasq runs with NetworkManager's arguments for a shared connection
# (create_dm_cmd_line, nm-dnsmasq-manager.c at 1.52.1).
#
# A listener stands on each port that PadForge or the box's system opens, and
# on others. Before the access point opens each one has to answer on both
# cables, so that a silence later on is the filter's doing. After it closes
# they have to answer again, with nothing left in nft.
#
# IPv6 is on here. On the box NetworkManager turns it off for the access
# point (keyfile_text in setup_helper.py). No radio takes part.

import argparse
import fcntl
import multiprocessing
import os
import random
import selectors
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import setup_helper as sh  # noqa: E402

GUEST, HOME = "guest0", "home0"
BOX4, OTHER4, HOME4 = "10.42.0.1", "10.42.0.129", "10.42.0.130"
FIRST4, LAST4 = "10.42.0.10", "10.42.0.11"  # what dnsmasq has to give out
BOX6, GUEST6 = "fd42:1::1", "fd42:1::2"
OTHER6, HOME6 = "fd42:2::1", "fd42:2::2"

# What the setup needs. dnsmasq answers on 53 and 67.
OPEN_TCP = [80, 8088]
# SSH, HTTPS, the Web Controller's two ports and Remote Link, then the
# neighbors of the open ones.
SHUT_TCP = [22, 443, 8080, 8081, 27500, 67, 79, 81, 8087, 8089]
# Head Tracking, Avahi, Game Mods, Game Telemetry, the Motion Server and
# Remote Link's two, then the neighbors of the open ones, and those by the
# wrong protocol.
SHUT_UDP = [4242, 5353, 6969, 20777, 26760, 27500, 27501, 54, 66, 68, 80, 8088]
# Any of them can be moved in Extras, so any port is a port of theirs.
picks = random.sample(range(9000, 27000), 24)
SHUT_TCP += picks[:12]
SHUT_UDP += [p for p in picks[12:] if p not in SHUT_UDP]

failed = 0


def check(ok, text):
    global failed
    failed += not ok
    print("%s  %s" % ("PASS" if ok else "FAIL", text), flush=True)


def ip(*args):
    subprocess.run(["ip"] + list(args), check=True)


def family(address):
    return socket.AF_INET6 if ":" in address else socket.AF_INET


def kernel(path, value):
    """One of the kernel's network settings, which each namespace has for
    itself."""
    with open("/proc/sys/net/" + path, "w") as f:
        f.write(value)


def mac_of(name):
    """An interface's hardware address (SIOCGIFHWADDR, netdevice(7))."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        return fcntl.ioctl(s, 0x8927, struct.pack("256s", name.encode()))[18:24].hex(":")


# What the guests do, each in its own namespace

class Computer:
    """A computer in a network namespace of its own. It does what the test
    asks of it through a pipe, and ends with the test."""

    def __init__(self):
        fork = multiprocessing.get_context("fork")
        self.pipe, far = fork.Pipe()
        self.process = fork.Process(target=self.serve, args=(self.pipe, far), daemon=True)
        self.process.start()
        far.close()
        self.pipe.recv()

    @staticmethod
    def serve(near, pipe):
        near.close()
        os.unshare(os.CLONE_NEWNET)
        ip("link", "set", "lo", "up")
        pipe.send(None)
        try:
            while True:
                do, args = pipe.recv()
                pipe.send(do(*args))
        except EOFError:
            pass

    def ask(self, do, *args):
        self.pipe.send((do, args))
        if not self.pipe.poll(60):
            raise TimeoutError(do.__name__)
        return self.pipe.recv()


def tcp(address, port):
    with socket.socket(family(address), socket.SOCK_STREAM) as s:
        s.settimeout(1)
        try:
            s.connect((address, port))
            return "answers" if s.recv(16) == b"here" else "closes"
        except ConnectionRefusedError:
            return "refuses"
        except OSError:
            return "is silent"


def udp(address, port):
    six = family(address) == socket.AF_INET6
    with socket.socket(family(address), socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        # IP_RECVERR and IPV6_RECVERR: a refusal shows without a connect
        # (ip(7), ipv6(7)), and an answer may come from any address.
        s.setsockopt(socket.IPPROTO_IPV6 if six else socket.IPPROTO_IP, 25 if six else 11, 1)
        s.settimeout(0.3)
        try:
            s.sendto(b"there?", (address, port))
            return "answers" if s.recv(16) == b"here" else "closes"
        except ConnectionRefusedError:
            return "refuses"
        except OSError:
            return "is silent"


def ask_all(address, tcp_ports, udp_ports):
    """What each port says, and how long the slowest refusal of a TCP port
    took."""
    said, slowest = {}, 0
    for p in tcp_ports:
        t0 = time.monotonic()
        said["tcp", p] = tcp(address, p)
        slowest = max(slowest, time.monotonic() - t0)
    for p in udp_ports:
        said["udp", p] = udp(address, p)
    return said, slowest


def name_for(address, over_tcp):
    """Asks for a name's address and returns it, or what went wrong."""
    query = struct.pack(">6H", 7, 0x0100, 1, 0, 0, 0) + b"\x05phone\x04test\x00" + struct.pack(">2H", 1, 1)
    with socket.socket(family(address), socket.SOCK_STREAM if over_tcp else socket.SOCK_DGRAM) as s:
        s.settimeout(2)
        try:
            s.connect((address, 53))
            s.sendall(struct.pack(">H", len(query)) * over_tcp + query)
            reply = s.recv(512)[2 * over_tcp:]
            return socket.inet_ntoa(reply[-4:]) if reply[6:8] == b"\x00\x01" else "no address"
        except OSError as e:
            return type(e).__name__


def dhcp(kind, mac, extra=b"", wait=8):
    """Sends a DHCP message as a phone without an address does, and returns
    the reply's type, the address in it and the server's."""
    xid = os.urandom(4)
    head = struct.pack(">4B4s2H", 1, 1, 6, 0, xid, 0, 0x8000) + bytes(16) + mac + bytes(10 + 64 + 128)
    message = head + bytes([99, 130, 83, 99, 53, 1, kind]) + extra + b"\xff"
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, GUEST.encode())
        s.bind(("", 68))
        s.sendto(message, ("<broadcast>", 67))
        until = time.monotonic() + wait
        while (left := until - time.monotonic()) > 0:
            s.settimeout(left)
            try:
                reply = s.recv(1500)
            except OSError:
                break
            if reply[4:8] != xid:
                continue
            options, i = {}, 240
            while i < len(reply) and reply[i] != 255:
                if reply[i]:
                    options[reply[i]] = reply[i + 2:i + 2 + reply[i + 1]]
                    i += 1 + reply[i + 1]
                i += 1
            return options[53][0], socket.inet_ntoa(reply[16:20]), options[54]
    return None, None, None


def lease(mac):
    """An address for a phone, by all four messages."""
    kind, offered, server = dhcp(1, mac)
    if kind != 2:
        return "no offer"
    kind, granted, _ = dhcp(3, mac, b"\x32\x04" + socket.inet_aton(offered) + b"\x36\x04" + server)
    return granted if kind == 5 else "no grant"


def offer(mac):
    return dhcp(1, mac)[1]


def listen(tcp_ports, udp_ports, beside_dnsmasq=False):
    """Listeners on every address, as PadForge's are, that all say the same.
    Beside dnsmasq the ones it has a place on leave that place to it."""
    poll = selectors.DefaultSelector()
    for f in (socket.AF_INET, socket.AF_INET6):
        for kind, ports in ((socket.SOCK_STREAM, tcp_ports), (socket.SOCK_DGRAM, udp_ports)):
            for p in ports:
                its_own = beside_dnsmasq and f == socket.AF_INET
                if its_own and (kind, p) == (socket.SOCK_DGRAM, 67):
                    continue
                s = socket.socket(f, kind)
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                if f == socket.AF_INET6:
                    s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
                s.bind((OTHER4 if its_own and p == 53 else "", p))
                if kind == socket.SOCK_STREAM:
                    s.listen()
                poll.register(s, selectors.EVENT_READ, kind)

    def loop():
        while True:
            for key, _ in poll.select():
                try:
                    if key.data == socket.SOCK_STREAM:
                        with key.fileobj.accept()[0] as conn:
                            conn.sendall(b"here")
                    else:
                        key.fileobj.sendto(b"here", key.fileobj.recvfrom(64)[1])
                except OSError:
                    pass

    threading.Thread(target=loop, daemon=True).start()


# The box

class Box:
    """The setup helper on the stood-in network, and dnsmasq."""

    def __init__(self, folder, dnsmasq):
        self.folder, self.dnsmasq, self.server = folder, dnsmasq, None
        self.connections = []
        self.helper = self.start()

    def start(self):
        at = lambda name: os.path.join(self.folder, name)
        return sh.Helper(sh.Nm(self.command), "PadForge-Setup-0001", None, sleep=lambda s: None,
                         etc_dir=self.folder, hotspot_file=at("hotspot.nmconnection"),
                         had_network_file=at("had-network"), joined_file=at("joined"))

    def command(self, args, timeout=90, errors=False):
        """nft for real. nmcli and iw always succeed, and list the active
        connections given here and nothing else."""
        if args[0] == "nft":
            return sh.run(args, timeout, errors)
        return 0, "\n".join(self.connections) if "--active" in args else ""

    def serve(self):
        """dnsmasq from an empty list of leases."""
        self.stop()
        conf, leases = os.path.join(self.folder, "conf"), os.path.join(self.folder, "leases")
        os.makedirs(conf, exist_ok=True)
        shutil.copy(os.path.join(HERE, "dnsmasq-setup.conf"), conf)
        if os.path.exists(leases):
            os.unlink(leases)
        self.server = subprocess.Popen([
            self.dnsmasq, "--conf-file=/dev/null", "--no-hosts", "--keep-in-foreground", "--bind-interfaces",
            "--except-interface=lo", "--clear-on-reload", "--strict-order", "--listen-address=" + BOX4,
            "--dhcp-range=%s,%s,60m" % (FIRST4, LAST4), "--dhcp-lease-max=50", "--dhcp-leasefile=" + leases,
            "--pid-file=" + os.path.join(self.folder, "pid"), "--conf-dir=" + conf, "--user=root"],
            stderr=subprocess.DEVNULL)

    def stop(self):
        if self.server is not None:
            self.server.terminate()
            self.server.wait()
            self.server = None


def rules():
    return subprocess.run(["nft", "list", "ruleset"], check=True, capture_output=True, text=True).stdout


def report(who, address, said, want):
    """One line for the ports of one address that are to answer and one for
    those that are not."""
    for answers in (True, False):
        ports = [k for k in said if (k in want) == answers]
        wrong = ["%s %d %s" % (*k, said[k]) for k in ports
                 if (said[k] != "answers" if answers else
                     said[k] == "answers" or k[0] == "tcp" and said[k] != "refuses")]
        if ports:
            check(not wrong, "%s, %s: %d ports %s%s" % (who, address, len(ports),
                                                        "answer" if answers else "refuse",
                                                        ", but not " * bool(wrong) + ", ".join(wrong)))


def main():
    ap = argparse.ArgumentParser(description="Checks what a guest of the setup network reaches.")
    ap.add_argument("--dnsmasq", default=shutil.which("dnsmasq", path="/usr/sbin:/usr/bin"))
    a = ap.parse_args()
    if os.geteuid() != 0 or not a.dnsmasq:
        print("this test needs root and dnsmasq")
        return 2
    guest, home = Computer(), Computer()
    os.unshare(os.CLONE_NEWNET)
    ip("link", "set", "lo", "up")
    for box, far, who, four, six in ((sh.IFNAME, GUEST, guest, BOX4, BOX6), ("eth0", HOME, home, OTHER4, OTHER6)):
        ip("link", "add", box, "type", "veth", "peer", "name", far, "netns", str(who.process.pid))
        ip("addr", "add", four + "/25", "dev", box)
        ip("addr", "add", six + "/64", "dev", box, "nodad")
        ip("link", "set", box, "up")
        who.ask(ip, "link", "set", far, "up")
    # Each refusal is sent, however many there are, and the box passes packets
    # on between its networks, as it does where somebody turned that on.
    for path, value in (("ipv4/icmp_ratelimit", "0"), ("ipv6/icmp/ratelimit", "0"),
                        ("ipv4/ip_forward", "1"), ("ipv6/conf/all/forwarding", "1")):
        kernel(path, value)
    # An offer reaches a guest that has no address and no route yet.
    for name in ("all", GUEST):
        guest.ask(kernel, "ipv4/conf/%s/rp_filter" % name, "0")

    def address(four):
        """The guest's address and its way to the box's other network."""
        guest.ask(ip, "addr", "flush", "dev", GUEST)
        if four:
            guest.ask(ip, "addr", "add", four + "/25", "dev", GUEST)
            guest.ask(ip, "route", "add", "default", "via", BOX4)
        guest.ask(ip, "addr", "add", GUEST6 + "/64", "dev", GUEST, "nodad")
        guest.ask(ip, "-6", "route", "replace", "default", "via", BOX6)

    home.ask(ip, "addr", "add", HOME4 + "/25", "dev", HOME)
    home.ask(ip, "route", "add", "default", "via", OTHER4)
    home.ask(ip, "addr", "add", HOME6 + "/64", "dev", HOME, "nodad")
    home.ask(ip, "-6", "route", "add", "default", "via", OTHER6)
    home.ask(listen, [80], [80])
    listen(OPEN_TCP + SHUT_TCP + [53], SHUT_UDP + [53, 67], beside_dnsmasq=True)
    mac = bytes([2, 0, 0, 0, 0, 7])
    folder = tempfile.mkdtemp(prefix="setup-network-test-")
    box = Box(folder, a.dnsmasq)


    def ask(who, at):
        """All the listeners at one address, dnsmasq's places left out."""
        dns, addresses = [53] * (at != BOX4), [67] * (":" in at)
        return who.ask(ask_all, at, OPEN_TCP + SHUT_TCP + dns, SHUT_UDP + dns + addresses)

    def everything(phase, who, name, places):
        """Every port answers at every address."""
        for at in places:
            said, _ = ask(who, at)
            report("%s, %s" % (phase, name), at, said, set(said))

    def names(phase):
        found = [guest.ask(name_for, BOX4, over_tcp) for over_tcp in (False, True)]
        check(found == [BOX4, BOX4], "%s, a guest asks for a name by udp and tcp: %s" % (phase, ", ".join(found)))

    def across(phase, four, six):
        got = [guest.ask(udp, HOME4, 80), guest.ask(tcp, HOME6, 80)]
        check(got == [four, six], "%s, a guest asks a computer on the other network: it %s by IPv4 and %s by IPv6"
              % (phase, *got))

    def broadcast(phase, heard):
        said, _ = guest.ask(ask_all, "<broadcast>", [], [27501])
        check(said["udp", 27501] == heard, "%s, a guest's broadcast to udp 27501: the box %s"
              % (phase, said["udp", 27501]))

    try:
        address(FIRST4)
        # The two know each other's hardware address for IPv6 beforehand,
        # since the filter refuses the messages IPv6 asks for it with.
        # Otherwise a silence over IPv6 would say nothing about the ports.
        known = ("nud", "permanent")
        guest.ask(ip, "-6", "neigh", "replace", BOX6, "lladdr", mac_of(sh.IFNAME), "dev", GUEST, *known)
        ip("-6", "neigh", "replace", GUEST6, "lladdr", guest.ask(mac_of, GUEST), "dev", sh.IFNAME, *known)
        box.serve()
        until = time.monotonic() + 5
        while guest.ask(name_for, BOX4, False) != BOX4 and time.monotonic() < until:
            time.sleep(0.1)

        everything("before", guest, "a guest", (BOX4, OTHER4, BOX6, OTHER6))
        everything("before", home, "the other network", (OTHER4, OTHER6))
        names("before")
        across("before", "answers", "answers")
        broadcast("before", "answers")
        check(rules() == "", "before, nft has no rule")

        box.helper.step()
        check(box.helper.state == "hotspot", "the helper opened the setup network")
        address(None)
        got = guest.ask(lease, mac)
        check(got in (FIRST4, LAST4), "open, a guest without an address gets one: %s" % got)
        address(got if got in (FIRST4, LAST4) else FIRST4)
        names("open")
        said, slowest = ask(guest, BOX4)
        report("open, a guest", BOX4, said, {("tcp", p) for p in OPEN_TCP})
        check(slowest < 0.5, "open, the slowest TCP port took %.0f ms to say so" % (slowest * 1000))
        for at in (OTHER4, BOX6, OTHER6):
            report("open, a guest", at, ask(guest, at)[0], set())
        across("open", "is silent", "is silent")
        broadcast("open", "is silent")
        everything("open", home, "the other network", (OTHER4, OTHER6))
        # Somebody has the address already, and the server has forgotten it.
        box.serve()
        time.sleep(0.5)
        other = guest.ask(offer, mac)
        check(other in (FIRST4, LAST4) and other != got, "open, an address that is taken is not given out again: %s"
              % other)

        box.connections = ["cable:802-3-ethernet:activated"]
        box.helper.step()
        check(box.helper.state == "connected", "another network came up and the setup network closed")
        check(rules() == "", "after, nft has no rule")
        everything("after", guest, "a guest", (BOX4, OTHER4, BOX6, OTHER6))
        everything("after", home, "the other network", (OTHER4, OTHER6))
        across("after", "answers", "answers")
        broadcast("after", "answers")

        # As a new box, which opens the setup network at its first step.
        box.connections = []
        os.unlink(os.path.join(folder, "had-network"))
        killed = box.start()
        killed.step()
        there = rules() != ""
        box.connections = ["cable:802-3-ethernet:activated"]
        after = box.start()
        after.sleep = lambda s: setattr(after, "stopping", True)
        after.run()
        check(there and rules() == "", "a helper that was killed left its rules, and the next one took them away")
    finally:
        box.stop()
        shutil.rmtree(folder)
    print("%d failed" % failed if failed else "all passed")
    return failed != 0


if __name__ == "__main__":
    sys.exit(main())
