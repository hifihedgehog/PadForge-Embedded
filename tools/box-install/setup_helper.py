#!/usr/bin/python3 -I
"""The box's setup helper.

When the box has no network, it opens a Wi-Fi access point through
NetworkManager, and it joins the network a user picks on the page's setup
view. The access point stays for as long as the box has no network. With
nobody on it, it closes every RETRY_S for a look at the saved networks and
opens again. Without a password of its own, it does so every GUEST_S with
somebody on it too, and its guests reach what the setup needs and nothing
else on the box (filter_text). The helper runs as root, answers a fixed set of
requests from the page server on a Unix socket, serves no HTTP and never
reads box.json.

Requests are one line of JSON each, and so are the answers:
  {"op": "state"}     the helper's state, the access point's name and
                      address while it is up, the last join's failure,
                      had_network: whether the box has ever had a network,
                      joined: the mark of the last join that left one, a
                      UUID, or null, saved: whether it knew a network to go
                      back to when its access point opened, or has joined
                      one since, and
                      needs_restart: whether the Wi-Fi chip has stopped
                      answering and only a restart of the box helps. For
                      the box's own display also reason: why the last join
                      failed (password, gone, address or null), network:
                      the name of the Wi-Fi network the box is on, or
                      null, and scanning: whether a scan is to come or
                      under way. The setup view reads reason too, and
                      tried: the name of the network a join from that view
                      could not get the box on, or null. A name typed on
                      the box's own display is not in it, since anybody
                      near can read the answer.
  {"op": "networks"}  the networks of the last scan
  {"op": "scan"}      scan again. The access point closes for that, so
                      with somebody on it the last scan stays.
  {"op": "join", "id": HEX, "password": TEXT}
                      join the scanned network whose name's bytes are HEX.
                      The answer comes before the access point closes,
                      as wifi-connect answers its connect request
                      (src/server.rs 182-203, src/network.rs 220-293).
                      An accepted join's answer has had_network and saved
                      too. "mark": true asks for the mark of a join that
                      works (joined). The page server asks for it when the
                      browser is signed in.
                      A hidden network comes as "name": TEXT in place of
                      its id. The box joins from its access point alone,
                      unless "leave": true says that it may leave the
                      network it is on or looks for. The box's own display
                      says so, whose user stands at the box and can choose
                      again when the join fails.
  {"op": "restart"}   restart the box for its Wi-Fi chip, which the helper
                      does only while needs_restart holds. The page server
                      asks for it once nobody has used the box for a while
                      (BoxWifi.cs).

The helper logs no network name and no password.
"""

import argparse
import json
import os
import re
import secrets
import signal
import socket
import struct
import subprocess
import sys
import threading
import time
import uuid as uuidlib

SOCKET_PATH = "/run/padforge-embedded-setup/helper.sock"
STATE_DIR = "/var/lib/padforge-embedded-setup"
SETTINGS_FILE = "/etc/padforge-embedded/setup.json"
ETC_KEYFILES = "/etc/NetworkManager/system-connections"
# NetworkManager keeps a keyfile in this folder in memory only
# (nm-keyfile-internal.h 112, nms-keyfile-plugin.c 169-171 at eaa5d5d).
RUN_KEYFILES = "/run/NetworkManager/system-connections"
HOTSPOT_ID = "padforge-embedded-setup"
HOTSPOT_FILE = RUN_KEYFILES + "/" + HOTSPOT_ID + ".nmconnection"
# The file in the state folder that says the box has had a network. It is
# written at the first connection that is not the access point, and a join
# leaves its mark (Helper._note_join) only while it is missing. It stays on the
# card, since a box on a cable knows no Wi-Fi network: after a power cut nothing
# else tells it from a new box while its router starts.
HAD_NETWORK_NAME = "had-network"
# The file in the state folder that keeps the mark of a join.
JOINED_NAME = "joined"
IFNAME = "wlan0"
ADDRESS = "10.42.0.1"
REDIRECT_PORT = 80  # padforge-embedded-setup-redirect.socket
PAGE_PORT = 8088    # setup-redirect
FILTER = "inet padforge_embedded_setup"
PAGE_USER = "_padforge"

RETRY_S = 180        # comitup's hotspot timeout (comitup/states.py 29)
GUEST_S = 900        # how long a guest may keep the box from its saved networks
LOST_S = 120         # a lost connection gets this long to come back
JOIN_DELAY_S = 2.0   # lets the page server's answer reach the phone first
STARTUP_WAIT_S = 120
LOOK_S = 15          # how often a box on its network asks NetworkManager about it
MAX_REQUEST = 8192   # wifi-connect's MAX_CONNECT_BODY_LENGTH (src/server.rs)
HUNG_S = 60          # how long the Wi-Fi chip answers nothing before it counts as hung
# A box restarts for its Wi-Fi chip only this long after its start. Each such
# restart in a row doubles the time, up to 32 hours, so a chip that hangs after
# every start does not keep the box restarting. A chip that still answers after
# a day ends the row.
RESTART_AFTER_S = 1800
RESTARTS_NAME = "wifi-restarts"
RESTARTS_OVER_S = 86400
# The order for that restart was given because nobody used the box. After this
# long somebody may, so an older order counts no more.
ORDER_S = 30
# The kernel's word that the Wi-Fi chip of a Raspberry Pi left a question
# unanswered: a line of the brcmfmac driver that ends on ETIMEDOUT
# (brcmf_proto_bcdc_query_dcmd, bcdc.c 172, and brcmf_cfg80211_dump_station,
# cfg80211.c 3366, in drivers/net/wireless/broadcom/brcm80211/brcmfmac).
UNANSWERED = re.compile(rb"brcmf\w*: .*-110\b")


def log(msg):
    print(msg, flush=True)


# Commands

def run(args, timeout=90, errors=False):
    """Runs a command without a shell. Returns its exit code and stdout, and
    with errors also what it says of a failure.
    In the C locale nmcli writes each character outside ASCII as '?', in a
    network's name and in a password alike, and in C.UTF-8 it writes them
    as they are. Debian's
    libc-bin carries C.UTF-8."""
    env = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C.UTF-8"}
    try:
        p = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT if errors else subprocess.DEVNULL, env=env, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        return 1, ""
    return p.returncode, p.stdout.decode("utf-8", "replace")


def split_terse(line):
    """Splits one line of nmcli's terse output, whose fields escape ':' and
    '\\' with a backslash."""
    fields, cur, i = [], [], 0
    while i < len(line):
        c = line[i]
        if c == "\\" and i + 1 < len(line):
            cur.append(line[i + 1])
            i += 2
            continue
        if c == ":":
            fields.append("".join(cur))
            cur = []
        else:
            cur.append(c)
        i += 1
    fields.append("".join(cur))
    return fields


# Keyfiles

def gkeyfile_escape(s):
    """Escapes a string value as GLib's key file writer does
    (g_key_file_parse_string_as_value, glib/gkeyfile.c 4835-4924 at
    0850e3eec): a backslash, a newline and a carriage return always, and
    spaces and tabs while they lead the value."""
    out, leading = [], True
    for c in s:
        if c == " " and leading:
            out.append("\\s")
        elif c == "\t" and leading:
            out.append("\\t")
        elif c == "\n":
            out.append("\\n")
        elif c == "\r":
            out.append("\\r")
        elif c == "\\":
            out.append("\\\\")
            leading = False
        else:
            out.append(c)
            leading = False
    return "".join(out)


def ssid_bytes_value(raw):
    """A network name as NetworkManager's integer list, which its keyfile
    reader takes as raw bytes whatever they hold (get_bytes,
    src/libnm-core-impl/nm-keyfile.c 1453-1583 at eaa5d5d)."""
    return "".join("%d;" % b for b in raw)


def display_name(raw):
    """A network name for the page and for a profile's id, as nmcli shows it
    in C.UTF-8: the bytes read as UTF-8 when they are UTF-8 and as
    ISO-8859-1 when they are not (nm_utils_ssid_to_utf8 and the encodings
    it tries, src/libnm-core-impl/nm-utils.c 391-402, 435-460 and 574-620 at
    eaa5d5d), with any control character shown as '?'."""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("iso-8859-1")
    return shown(text)


def shown(text):
    """Text with any control character shown as '?'. A saved network's name
    from nmcli goes through this before it is compared with a scanned
    network's display_name."""
    return "".join("?" if ord(c) < 32 or ord(c) == 127 else c for c in text)


def keyfile_text(conn_id, conn_uuid, ssid_raw, key_mgmt, psk, hotspot=False, hidden=False):
    """A NetworkManager keyfile in the layout rpi-preseed writes
    (src/apply/wlan.sh, _apply_wlan_nm, at 01a35de), for a network the box
    joins or for the setup access point."""
    lines = ["[connection]", "id=" + gkeyfile_escape(conn_id), "uuid=" + conn_uuid, "type=wifi"]
    if hotspot:
        lines += ["autoconnect=false", "interface-name=" + IFNAME]
    lines += ["", "[wifi]"]
    if hotspot:
        # One fixed channel of the 2.4 GHz band.
        lines += ["band=bg", "channel=6", "mode=ap"]
    else:
        lines += ["mode=infrastructure"]
    lines += ["ssid=" + ssid_bytes_value(ssid_raw)] + ["hidden=true"] * hidden + [""]
    if key_mgmt != "none":
        lines += ["[wifi-security]", "key-mgmt=" + key_mgmt]
        if psk is not None:
            lines.append("psk=" + gkeyfile_escape(psk))
        if hotspot:
            # A Pi 400 cannot join the access point in WPA2 and WPA3
            # transition mode, which NetworkManager offers unless pmf is
            # disable, 1.
            lines += ["pmf=1", "proto=rsn;", "pairwise=ccmp;", "group=ccmp;"]
        lines.append("")
    if hotspot:
        lines += ["[ipv4]", "address1=%s/24" % ADDRESS, "method=shared", "",
                  "[ipv6]", "method=disabled", ""]
    else:
        lines += ["[ipv4]", "method=auto", "", "[ipv6]", "addr-gen-mode=default", "method=auto", ""]
    return "\n".join(lines)


def write_atomic(path, text, mode=0o600):
    """Writes a file through a synced temporary file and a rename, then syncs
    the folder, as rpi-preseed's atomic_write does with the sync after the
    rename of 4e9cd5a. A write that fails takes its temporary file away. A
    network's profile holds its password, and each has another name."""
    folder = os.path.dirname(path)
    tmp = os.path.join(folder, ".%s.%s.tmp" % (os.path.basename(path), secrets.token_hex(4)))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    try:
        try:
            left = text.encode("utf-8")
            while left:
                left = left[os.write(fd, left):]
            os.fsync(fd)
        finally:
            os.close(fd)
        os.replace(tmp, path)
    except OSError:
        os.unlink(tmp)
        raise
    if not hasattr(os, "O_DIRECTORY"):
        return  # Windows, where the tests run, cannot open a folder
    dfd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)


# The packet filter

def filter_text(on):
    """nft's commands that put the setup network's packet filter in place, or
    take it away. PadForge's servers listen on every address of the box, an
    SSH server may do so too, and the access point has no password unless
    setup.json gives it one. With the filter three things answer a guest:
    dnsmasq, which gives out addresses (udp 67) and names (53), the redirect
    and the page. dnsmasq also pings an address before it gives it out, and
    the reply reaches it (--no-ping, dnsmasq(8)). Every other port answers as
    a closed one does, so a phone that tries one does not wait. IPv6 is
    refused as a whole, and nothing goes through the box to another network.

    The table is the helper's own, and its rules begin at the access point's
    interface, so they change nothing on another. They do not look at
    connections (ct), because the kernel would then keep track of those on
    every interface. nft carries the commands out together or not at all.
    They delete a table that is there, and make one first in case none is."""
    text = "add table %s\ndelete table %s\n" % (FILTER, FILTER)
    if not on:
        return text
    return text + """table %s {
    chain input {
        type filter hook input priority filter; policy accept;
        iifname "%s" goto guests
    }
    chain forward {
        type filter hook forward priority filter; policy accept;
        iifname "%s" drop
    }
    chain guests {
        ip daddr %s tcp dport { 53, %d, %d } accept
        ip daddr %s udp dport 53 accept
        meta nfproto ipv4 udp dport 67 accept
        icmp type echo-reply accept
        meta l4proto tcp reject with tcp reset
        reject
    }
}
""" % (FILTER, IFNAME, IFNAME, ADDRESS, REDIRECT_PORT, PAGE_PORT, ADDRESS)


# Scans

def classify(security):
    """The key management for a scanned network's security, in rpi-preseed's
    terms (none, owe, wpa-psk, sae), or None for one the setup view cannot
    join (802.1X or WEP)."""
    words = security.split()
    if not words:
        return "none"
    if "802.1X" in words or "WEP" in words:
        return None
    # OWE-TM is an open network that also has OWE for the devices that know it
    # (devices.c 1385-1389 in src/nmcli at 1.52.1). NetworkManager joins both
    # with the same key management.
    if "OWE" in words or "OWE-TM" in words:
        return "owe"
    if ("WPA1" in words or "WPA2" in words) and "WPA3" not in words:
        return "wpa-psk"
    if "WPA2" in words and "WPA3" in words:
        return "wpa-psk"
    if "WPA3" in words:
        return "sae"
    return None


def parse_scan(text, own_raw):
    """The networks in nmcli's terse SSID-HEX,SIGNAL,SECURITY,MODE listing,
    strongest first, one entry a name, without hidden networks and without
    the box's own access point."""
    best = {}
    for line in text.splitlines():
        f = split_terse(line)
        if len(f) < 4 or f[3] != "Infra" or not f[0]:
            continue
        try:
            raw = bytes.fromhex(f[0])
            signal_ = int(f[1] or 0)
        except ValueError:
            continue
        if not raw or raw == own_raw:
            continue
        key = raw.hex().upper()
        if key not in best or signal_ > best[key]["signal"]:
            best[key] = {"id": key, "ssid": display_name(raw), "signal": signal_,
                         "security": f[2], "key_mgmt": classify(f[2])}
    return sorted(best.values(), key=lambda n: (-n["signal"], n["ssid"]))


def hides_a_name(text):
    """Whether the same listing has a network without a name. NetworkManager
    gives none to a network that hides its own, whether it sends an empty name
    or one of zeros (nm-supplicant-interface.c 697 at 1.52.1)."""
    rows = [split_terse(line) for line in text.splitlines()]
    return any(len(f) >= 4 and f[3] == "Infra" and not f[0] for f in rows)


def hidden_network(name, password):
    """A network that no scan shows, from the name and the password somebody
    typed, or None for a name no network can have. With a password it is WPA2
    or WPA3, and NetworkManager offers both under WPA2's key management
    (nm_supplicant_config_add_setting_wireless_security,
    src/core/supplicant/nm-supplicant-config.c at 826e37b)."""
    raw = name.encode("utf-8", "replace")
    if not 1 <= len(raw) <= 32:
        return None
    return {"id": raw.hex().upper(), "ssid": display_name(raw), "signal": 0, "security": "",
            "key_mgmt": "wpa-psk" if password else "none", "hidden": True}


HEX_DIGITS = frozenset("0123456789abcdefABCDEF")


def valid_password(key_mgmt, password):
    """rpi-preseed's rule for a network's password (src/lib/validate.sh
    210-264 at 01a35de): none for an open network, and for a secured one a
    64-digit hex key, or else 8 to 63 bytes of UTF-8 for WPA2 and any
    non-empty password for WPA3. NetworkManager takes a WPA2 password by the
    same lengths (nm_utils_wpa_psk_valid, src/libnm-core-impl/nm-utils.c
    1238-1260 at eaa5d5d). The helper also refuses a control character."""
    if key_mgmt in ("none", "owe"):
        return password == ""
    if key_mgmt not in ("wpa-psk", "sae"):
        return False
    if any(ord(c) < 32 or ord(c) == 127 for c in password):
        return False
    if len(password) == 64 and all(c in HEX_DIGITS for c in password):
        return True
    n = len(password.encode("utf-8"))
    return 8 <= n <= 63 if key_mgmt == "wpa-psk" else n > 0


def valid_ap_password(password):
    """The setup network's own password from setup.json: 8 to 63 printable
    ASCII characters. A stranger's phone types it to join the setup
    network, so the helper takes no 64-digit key and nothing outside ASCII
    for it, which valid_password takes for a network the box joins. This
    is the helper's choice. comitup takes any password of 8 characters or
    more for its access point (comitup/nm.py 296-299 at ecc71ca)."""
    return 8 <= len(password) <= 63 and all(32 <= ord(c) <= 126 for c in password)


# Settings

def load_settings(path, state_dir):
    """The access point's name and optional password. The name defaults to
    PadForge-Setup- and a number the board keeps, as comitup keeps its
    comitup-NNN (conf/comitup.conf)."""
    name, password = None, None
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        name = data.get("name")
        password = data.get("password")
    except (OSError, ValueError, AttributeError):
        pass
    if not isinstance(name, str) or not 1 <= len(name.encode("utf-8")) <= 32:
        name = "PadForge-Setup-" + board_number(state_dir)
    if not isinstance(password, str) or not valid_ap_password(password):
        password = None
    return name, password


def read_count(path):
    """The number a file holds, or 0."""
    try:
        with open(path, encoding="ascii") as f:
            return max(0, int(f.read(20)))
    except (OSError, ValueError):
        return 0


def board_number(state_dir):
    path = os.path.join(state_dir, "number")
    try:
        with open(path, encoding="ascii") as f:
            n = f.read().strip()
        if len(n) == 4 and n.isdigit():
            return n
    except OSError:
        pass
    n = "%04d" % secrets.randbelow(10000)
    try:
        os.makedirs(state_dir, mode=0o755, exist_ok=True)
        write_atomic(path, n + "\n", 0o644)
    except OSError:
        pass
    return n


def read_joined(path):
    """The mark of a join (Helper._note_join), or None."""
    try:
        with open(path, encoding="ascii") as f:
            return str(uuidlib.UUID(f.read().strip()))
    except (OSError, ValueError):
        return None


class KernelLog:
    """The kernel's lines from here on. Each read of /dev/kmsg gives one
    record, and a read with none left ends at once
    (Documentation/ABI/testing/dev-kmsg)."""

    def __init__(self, path="/dev/kmsg"):
        self.fd = None
        try:
            self.fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
            os.lseek(self.fd, 0, os.SEEK_END)
        except OSError as e:
            log("could not read the kernel's log: %s" % e.strerror)

    def unanswered(self):
        """How many lines since the last look say that the Wi-Fi chip left a
        question unanswered."""
        count = 0
        while self.fd is not None:
            try:
                record = os.read(self.fd, 8192)
            except BrokenPipeError:
                continue  # lines were overwritten, and the next read goes on behind them
            except OSError:
                break
            if not record:
                break
            count += UNANSWERED.search(record) is not None
        return count


# NetworkManager

class Nm:
    """The NetworkManager calls the helper makes, through nmcli and iw."""

    # nmcli's exit code when its own wait ends (NMC_RESULT_ERROR_TIMEOUT_EXPIRED,
    # src/nmcli/nmcli.h at 826e37b).
    TIMED_OUT = 3

    # The types of connection that can be a box's way to a network
    # (connection.type, nm-settings(5)). NetworkManager also lists the
    # interfaces that other programs make, such as Docker's bridge and a VPN's
    # tunnel, and none of those is one.
    LINKS = ("802-3-ethernet", "802-11-wireless", "gsm", "cdma", "bluetooth", "pppoe", "bond")

    def __init__(self, runner=run):
        self.run = runner
        self.wifi = None      # the Wi-Fi connection the box is on, by its UUID
        self.failed = None    # why the last connection did not come up

    def wait_startup(self, seconds):
        self.run(["nm-online", "-s", "-q", "-t", str(seconds)], timeout=seconds + 10)

    def active(self):
        code, out = self.run(["nmcli", "-t", "-f", "UUID,TYPE,STATE", "connection", "show", "--active"])
        rows = []
        for line in out.splitlines():
            f = split_terse(line)
            if len(f) >= 3:
                rows.append((f[0], f[1], f[2]))
        return rows

    def network_state(self, hotspot_uuid):
        state, rows = "none", self.active()
        self.wifi = next((u for u, kind, st in rows if u != hotspot_uuid and kind == "802-11-wireless"
                          and st == "activated"), None)
        for u, kind, st in rows:
            if u == hotspot_uuid or kind not in self.LINKS:
                continue
            if st == "activated":
                return "connected"
            if st == "activating":
                state = "activating"
        return state

    def scan(self, own_raw):
        """The networks in reach, and whether there is one that hides its
        name."""
        code, out = self.run(["nmcli", "-t", "-f", "SSID-HEX,SIGNAL,SECURITY,MODE", "device", "wifi",
                              "list", "--rescan", "yes", "ifname", IFNAME], timeout=60)
        return parse_scan(out, own_raw), hides_a_name(out)

    def load(self, path):
        return self.run(["nmcli", "connection", "load", path])[0] == 0

    def up(self, conn_uuid, wait):
        code, out = self.run(["nmcli", "--wait", str(wait), "connection", "up", "uuid", conn_uuid],
                             timeout=wait + 15, errors=True)
        self.failed = self._why(code, out) if code != 0 else None
        return code == 0

    def _why(self, code, text):
        """Why a connection did not come up, as far as nmcli's words say it
        (nmc_device_reason_to_string, src/libnmc-base/nm-client-utils.c at
        826e37b). NetworkManager asks for the secrets anew when the network
        turns the password down. It waits as long for an address as the
        helper waits for nmcli, so nmcli's wait can end first, while the
        device still asks for one."""
        if "Secrets were required" in text:
            return "password"
        if "network could not be found" in text:
            return "gone"
        if "IP configuration" in text or "DHCP" in text:
            return "address"
        if code == self.TIMED_OUT:
            state = self.run(["nmcli", "-g", "GENERAL.STATE", "device", "show", IFNAME])[1]
            if state.startswith("70 "):   # NM_DEVICE_STATE_IP_CONFIG
                return "address"
        return None

    def name_of(self, conn_uuid):
        """The name of a saved connection's network, as nmcli shows it."""
        code, out = self.run(["nmcli", "-g", "802-11-wireless.ssid", "connection", "show", "uuid", conn_uuid])
        return split_terse(out.split("\n", 1)[0])[0] if code == 0 else ""

    def down(self, conn_uuid):
        self.run(["nmcli", "connection", "down", "uuid", conn_uuid], timeout=30)

    def delete(self, conn_uuid):
        return self.run(["nmcli", "connection", "delete", "uuid", conn_uuid], timeout=30)[0] == 0

    def psk(self, conn_uuid):
        code, out = self.run(["nmcli", "-s", "-g", "802-11-wireless-security.psk", "connection", "show",
                              "uuid", conn_uuid])
        if code != 0:
            return None
        line = out[:-1] if out.endswith("\n") else out
        return split_terse(line)[0] if line else ""

    def key_mgmt(self, conn_uuid):
        """How a saved network is secured, "none" for an open one, or None
        when nmcli does not say. NetworkManager has "none" for WEP and
        nothing for an open network."""
        code, out = self.run(["nmcli", "-g", "802-11-wireless-security.key-mgmt", "connection", "show",
                              "uuid", conn_uuid])
        if code != 0:
            return None
        kind = out.strip()
        return "none" if not kind else "wep" if kind == "none" else kind

    def saved_wifi(self, skip):
        """The saved networks' UUIDs and names, as nmcli shows the names."""
        code, out = self.run(["nmcli", "-t", "-f", "UUID,TYPE", "connection", "show"])
        found = []
        for line in out.splitlines():
            f = split_terse(line)
            if len(f) < 2 or f[1] != "802-11-wireless" or f[0] in skip:
                continue
            c2, o2 = self.run(["nmcli", "-t", "-f", "802-11-wireless.mode,802-11-wireless.ssid",
                               "connection", "show", "uuid", f[0]])
            mode, ssid = "", ""
            for l2 in o2.splitlines():
                g = split_terse(l2)
                if len(g) >= 2 and g[0] == "802-11-wireless.mode":
                    mode = g[1]
                elif len(g) >= 2 and g[0] == "802-11-wireless.ssid":
                    ssid = g[1]
            if mode in ("", "infrastructure"):
                found.append((f[0], ssid))
        return found

    def hides_name(self, conn_uuid):
        """Whether a network was saved as one that hides its name."""
        code, out = self.run(["nmcli", "-g", "802-11-wireless.hidden", "connection", "show", "uuid", conn_uuid])
        return out.strip() == "yes"

    def stations(self):
        code, out = self.run(["iw", "dev", IFNAME, "station", "dump"], timeout=15)
        return sum(1 for line in out.splitlines() if line.startswith("Station "))

    def on_cable(self):
        return any(kind == "802-3-ethernet" and st == "activated" for _, kind, st in self.active())

    def restart_box(self):
        return self.run(["systemctl", "reboot"], timeout=30)[0] == 0

    def set_filter(self, on):
        return self.run(["nft", filter_text(on)], timeout=30)[0] == 0


# The helper

class Helper:
    def __init__(self, nm, name, password, clock=time.monotonic, sleep=time.sleep,
                 etc_dir=ETC_KEYFILES, hotspot_file=HOTSPOT_FILE,
                 retry_s=RETRY_S, lost_s=LOST_S, join_delay_s=JOIN_DELAY_S,
                 had_network_file=os.path.join(STATE_DIR, HAD_NETWORK_NAME),
                 joined_file=os.path.join(STATE_DIR, JOINED_NAME),
                 kernel=None, restarts_file=os.path.join(STATE_DIR, RESTARTS_NAME)):
        self.nm = nm
        self.kernel = kernel
        self.name = name
        self.name_raw = name.encode("utf-8")
        self.password = password
        self.clock = clock
        self.sleep = sleep
        self.etc_dir = etc_dir
        self.hotspot_file = hotspot_file
        self.retry_s = retry_s
        self.lost_s = lost_s
        self.join_delay_s = join_delay_s
        self.had_network_file = had_network_file
        self.joined_file = joined_file
        self.lock = threading.Lock()
        self.state = "starting"
        self.error = None
        self.networks = []
        self.hotspot_uuid = str(uuidlib.uuid5(uuidlib.NAMESPACE_URL, "padforge-embedded-setup"))
        self.hotspot_since = None
        self.last_client = None
        self.looked = None
        self.lost_since = None
        self.join_request = None
        self.stopping = False
        self.had_network = os.path.exists(had_network_file)
        self.had_network_written = self.had_network
        self.had_network_failed = False
        self.joined = read_joined(joined_file)
        self.unanswered_since = None
        self.hung = False
        self.needs_restart = False
        self.restart_asked = None
        self.restarts_file = restarts_file
        self.restarts = read_count(restarts_file)
        self.filtered = False
        self.reason = None
        self.tried = None
        self.scan_wanted = False
        self.saved = False
        self.wifi = None
        self.network = None

    # Requests from the page server, on the socket's thread

    def answer(self, req):
        op = req.get("op") if isinstance(req, dict) else None
        with self.lock:
            if op == "state":
                up = self.state == "hotspot"
                return {"state": self.state if self.join_request is None else "joining",
                        "name": self.name if up else None,
                        "address": ADDRESS if up else None, "error": self.error,
                        "had_network": self.had_network, "joined": self.joined,
                        "needs_restart": self.needs_restart, "reason": self.reason, "tried": self.tried,
                        "network": self.network, "saved": self.saved, "scanning": self.scan_wanted}
            if op == "networks":
                return {"networks": [{"id": n["id"], "ssid": n["ssid"], "signal": n["signal"],
                                      "security": n["key_mgmt"] or "unsupported"} for n in self.networks]}
            if op == "scan":
                self.scan_wanted = True
                return {"accepted": True}
            if op == "join":
                return self._accept_join(req)
            if op == "restart":
                self.restart_asked = self.clock() if self.needs_restart else None
                return {"accepted": self.needs_restart}
        return {"error": "unknown request"}

    def _accept_join(self, req):
        if self.state != "hotspot" and req.get("leave") is not True or self.join_request is not None:
            return {"accepted": False, "error": "not ready"}
        nid, name, password = req.get("id"), req.get("name"), req.get("password", "")
        if not isinstance(password, str) or not isinstance(name if nid is None else nid, str):
            return {"accepted": False, "error": "bad request"}
        if nid is None:
            net = hidden_network(name, password)
        else:
            net = next((n for n in self.networks if n["id"] == nid), None)
        if net is None or bytes.fromhex(net["id"]) == self.name_raw:
            return {"accepted": False, "error": "unknown network"}
        if net["key_mgmt"] is None:
            return {"accepted": False, "error": "unsupported network"}
        if not valid_password(net["key_mgmt"], password):
            return {"accepted": False, "error": "bad password"}
        # The join itself gives the box a network, so whether it leaves its
        # mark is settled here, with the answer that says so.
        marks = req.get("mark") is True and not self.had_network and not self.saved
        self.join_request = (net, password, marks, req.get("leave") is not True)
        self.state = "joining"
        self.error = self.reason = self.tried = None
        return {"accepted": True, "had_network": self.had_network, "saved": self.saved}

    # The state machine, on the main thread

    def run(self, open_now=False):
        self._remove_hotspot()
        if not open_now:
            self.nm.wait_startup(STARTUP_WAIT_S)
        else:
            self._open_hotspot(scan=True)
        while not self.stopping:
            self.step()
            self.sleep(2)
        self._remove_hotspot()

    def step(self):
        self._watch_chip()
        with self.lock:
            req, state, scan = self.join_request, self.state, self.scan_wanted
        if req is not None:
            self._join(*req)
            return
        if self.filtered and state != "hotspot":
            self._filter(False)
        if scan:
            self._scan_again(state)
            return
        now = self.clock()
        # Each question to NetworkManager is a process of nmcli, and a box is on
        # its network for nearly all of its life. A lost one gets lost_s to come
        # back, beside which LOOK_S is short.
        if state == "connected" and self.looked is not None and now - self.looked < LOOK_S:
            self._note_network()
            return
        net = self._network()
        if state == "hotspot":
            if net == "connected":
                log("another connection came up, closing the access point")
                self._close_hotspot()
                self._set("connected")
                return
            if self.nm.stations() > 0:
                self.last_client = now
            quiet_since = max(self.hotspot_since, self.last_client or self.hotspot_since)
            # A phone that joins the open access point by itself, or a
            # neighbor's, would keep the box off its own network for as long
            # as it stays. Whoever knows the access point's password may be
            # using the box there (_open_hotspot), so that phone stays on it.
            guest_done = self.saved and not self.password and now - self.hotspot_since >= GUEST_S
            if now - quiet_since >= self.retry_s or guest_done:
                self._retry_saved(now)
            return
        if net == "connected":
            self.lost_since = None
            self._set("connected")
            return
        if net == "activating":
            self.lost_since = self.lost_since or now
            if now - self.lost_since < self.lost_s:
                self._set("connecting")
                return
        self.lost_since = self.lost_since or now
        # A box that knows no network and has had none has nothing to wait for
        # at its start. Any other gives its network lost_s from the start, as
        # after a loss, so that a box that boots before its router does not
        # open the access point at once. comitup also tries its saved networks
        # before its first access point (comitup/states.py 106-141).
        first = (state == "starting" and not self.had_network
                 and not self.nm.saved_wifi(skip={self.hotspot_uuid}))
        if first or now - self.lost_since >= self.lost_s:
            self._open_hotspot(scan=True)
        else:
            self._set("connecting")

    def _scan_again(self, state):
        """The scan somebody asked for on the box's own display. An access
        point that nobody is on closes for it, as in _retry_saved. With a
        phone on it, that phone's user is choosing a network too."""
        if state != "hotspot":
            self.networks_from(self.nm.scan(self.name_raw)[0])
        elif self.nm.stations() == 0:
            self._close_hotspot()
            self._open_hotspot(scan=True)
        with self.lock:
            self.scan_wanted = False

    def _watch_chip(self):
        """The Wi-Fi chip of a Raspberry Pi can stop answering for good. A
        reset of its driver and of the chip's power line does not bring it
        back, and a restart of the box does. NetworkManager may go on as if
        it were connected. The kernel says so at each question the chip
        leaves unanswered. After the first such line each step asks the chip
        for its stations, until it answers."""
        now = self.clock()
        if self.kernel is None or not self.kernel.unanswered() and self.unanswered_since is None:
            if self.restarts and now >= RESTARTS_OVER_S:
                self.restarts = 0
                self._keep_restarts(0)
            return
        self.nm.stations()
        now = self.clock()
        if self.kernel.unanswered():
            if self.unanswered_since is None:
                self.unanswered_since = now
            hung = now - self.unanswered_since >= HUNG_S
        else:
            self.unanswered_since, hung = None, False
        if hung != self.hung:
            log("the Wi-Fi chip has not answered for %d s" % HUNG_S if hung else "the Wi-Fi chip answers again")
            self.hung = hung
        needs = hung and now >= RESTART_AFTER_S << min(self.restarts, 6) and not self.nm.on_cable()
        with self.lock:
            self.needs_restart = needs
            if self.restart_asked is not None and (not needs or now - self.restart_asked > ORDER_S):
                self.restart_asked = None
            restart = self.restart_asked is not None
        if restart:
            log("restarting the box for its Wi-Fi chip")
            self._keep_restarts(self.restarts + 1)
            if not self.nm.restart_box():
                log("the restart was refused")

    def _keep_restarts(self, count):
        try:
            os.makedirs(os.path.dirname(self.restarts_file), mode=0o755, exist_ok=True)
            write_atomic(self.restarts_file, "%d\n" % count, 0o644)
        except OSError as e:
            log("could not record the restart: %s" % e.strerror)

    def _network(self):
        self.looked = self.clock()
        net = self.nm.network_state(self.hotspot_uuid)
        if self.nm.wifi != self.wifi:
            self.wifi = self.nm.wifi
            name = shown(self.nm.name_of(self.wifi)) if self.wifi is not None else ""
            with self.lock:
                self.network = name or None
        if net == "connected":
            self._note_network()
        return net

    def _note_network(self):
        """Records that the box has had a network. The answers say so from
        here on even when the file cannot be written, and the next step tries
        the write again."""
        with self.lock:
            self.had_network = True
        if self.had_network_written:
            return
        try:
            write_atomic(self.had_network_file, "")
            self.had_network_written = True
        except OSError as e:
            if not self.had_network_failed:
                log("could not record that the box has had a network: %s" % e.strerror)
            self.had_network_failed = True

    def _set(self, state):
        with self.lock:
            if self.state != state:
                log("state " + state)
                self.looked = None
            self.state = state
            if state == "connected":
                self.tried = None

    def _retry_saved(self, now):
        with self.lock:
            # A guest picked a network since the step began. The next one
            # joins it.
            if self.join_request is not None:
                return
            self.state = "connecting"
        log("trying the saved networks")
        self._close_hotspot()
        nets, nameless = self.nm.scan(self.name_raw)
        self.networks_from(nets)
        visible = {n["ssid"] for n in nets}
        saved = self.nm.saved_wifi(skip={self.hotspot_uuid})
        tries = [u for u, ssid in saved if shown(ssid) in visible]
        # A network that hides its name stands in the scan without one, unless
        # it answered NetworkManager, which asks for the names of saved networks
        # that hide theirs (_scan_request_ssids_build_hidden, nm-device-wifi.c
        # 1588-1677 at 1.52.1). Which network it is shows only when the box tries
        # to join, and for a wrong one that takes up to 30 s with no access
        # point. So these come last, and only while the scan has a network
        # without a name.
        if nameless:
            tries += [u for u, ssid in saved if shown(ssid) not in visible and self.nm.hides_name(u)]
        for conn_uuid in tries:
            if self.stopping:
                return
            if self.nm.up(conn_uuid, 30):
                self._note_network()
                log("a saved network joined")
                self._set("connected")
                return
        # However long nobody has been on it, the access point opens again. It
        # is the only way in to a box with no network, and somebody can come
        # to set the box up at any time. comitup keeps its hotspot as well
        # (hotspot_timeout, comitup/states.py 150-164 at ecc71ca), and
        # wifi-connect's activity timeout is none by default (src/config.rs
        # 12 at 8c0b37d).
        self._open_hotspot(scan=False)

    def networks_from(self, nets):
        with self.lock:
            self.networks = nets

    def _open_hotspot(self, scan):
        # A stop that comes during a join or a retry ends the run here, not
        # after another scan and access point. systemd signals the helper's
        # nmcli along with the helper, so a join under way fails at once
        # (KillMode=control-group, systemd.kill(5)), and it kills whatever
        # is left after 90 seconds (DefaultTimeoutStopSec=,
        # systemd-system.conf(5)).
        if self.stopping:
            return
        if scan:
            self.networks_from(self.nm.scan(self.name_raw)[0])
        key_mgmt = "wpa-psk" if self.password else "none"
        text = keyfile_text(HOTSPOT_ID, self.hotspot_uuid, self.name_raw, key_mgmt, self.password, hotspot=True)
        try:
            write_atomic(self.hotspot_file, text)
        except OSError as e:
            log("could not write the access point's profile: %s" % e.strerror)
            self._try_again_later()
            return
        # Who knows the setup network's password may use the box there as on any
        # other network, a phone as a controller for one.
        self._filter(not self.password)
        if not self.nm.load(self.hotspot_file) or not self.nm.up(self.hotspot_uuid, 40):
            log("the access point did not come up")
            self._try_again_later()
            return
        self.hotspot_since = self.clock()
        saved = bool(self.nm.saved_wifi(skip={self.hotspot_uuid}))
        with self.lock:
            self.saved = saved
        self._set("hotspot")
        log("access point up")

    def _try_again_later(self):
        """An access point that failed to start gets its next try after lost_s,
        as often as it takes (hotspot_fail, comitup/states.py 143-147)."""
        self._remove_hotspot()
        self._set("connecting")
        self.lost_since = self.clock()

    def _close_hotspot(self):
        self.nm.down(self.hotspot_uuid)
        self._filter(False)
        self.hotspot_since = None

    def _remove_hotspot(self):
        self.nm.down(self.hotspot_uuid)
        self.nm.delete(self.hotspot_uuid)
        self._filter(False)
        try:
            os.unlink(self.hotspot_file)
        except OSError:
            pass

    def _filter(self, on):
        """Puts the packet filter in place before the access point opens, and
        takes it away once it has closed. The networks the box joins use the
        same interface, so a filter that stayed would cut the box off from
        them, and each step tries again to take it away. The access point
        opens without one where nft fails, since it is the only way in to a
        box with no network."""
        done = self.nm.set_filter(on)
        if done:
            self.filtered = on
        else:
            log("could not %s the setup network's packet filter" % ("set" if on else "take away"))

    def _join(self, net, password, marks, guest):
        self.sleep(self.join_delay_s)
        log("joining the chosen network")
        self._set("joining")
        before = self.nm.network_state(self.hotspot_uuid), self.nm.wifi
        raw = bytes.fromhex(net["id"])
        # The profile replaces the ones saved for this name before, once it has
        # worked. When one of them says that the network hides its name, the new
        # one says so too, so that NetworkManager goes on asking for it.
        saved = self.nm.saved_wifi(skip={self.hotspot_uuid})
        olds = [u for u, ssid in saved if shown(ssid) == display_name(raw)]
        hidden = "hidden" in net or any(self.nm.hides_name(u) for u in olds)
        self._close_hotspot()
        conn_uuid = str(uuidlib.uuid4())
        path = os.path.join(self.etc_dir, "setup-%s.nmconnection" % conn_uuid)
        key_mgmt = net["key_mgmt"]
        psk = password if key_mgmt in ("wpa-psk", "sae") else None
        error = reason = None
        try:
            write_atomic(path, keyfile_text(display_name(raw), conn_uuid, raw, key_mgmt, psk, hidden=hidden))
        except OSError:
            error = "could not save"
        if error is None and not self.nm.load(path):
            error = "could not save"
        if error is None and psk is not None and self.nm.psk(conn_uuid) != psk:
            error = "could not save"
        if error is None and not (self.nm.up(conn_uuid, 45) and self._network() == "connected"):
            error, reason = "could not join", self.nm.failed
        # The box's own display can ask for a join before the access point has
        # opened, and self.saved is known from then on only.
        if error is None and marks and not saved:
            self._note_join(conn_uuid)
        with self.lock:
            self.join_request = None
            self.error, self.reason = error, reason
            self.tried = display_name(raw) if guest and error is not None else None
        if error is None:
            for old_uuid in olds:
                # Anybody near can use the setup network, and could have the
                # box join a network of their own that has the name of the
                # owner's. So a join made there leaves a saved network that
                # is secured in another way or by another password.
                # NetworkManager tries the one it was on last first, and the
                # next one when that turns the box down
                # (nm_settings_connection_cmp_autoconnect_priority in
                # src/core/settings/nm-settings-connection.c, and
                # device_state_changed in src/core/nm-policy.c, at 1.52.1).
                if not guest or self.nm.key_mgmt(old_uuid) == key_mgmt and self.nm.psk(old_uuid) == (psk or ""):
                    self.nm.delete(old_uuid)
            with self.lock:
                self.saved = True
            log("joined the chosen network")
            self._set("connected")
            return
        log("join failed: " + error)
        self.nm.delete(conn_uuid)
        try:
            os.unlink(path)
        except OSError:
            pass
        if before[0] != "connected":
            self._open_hotspot(scan=True)
            return
        # The box was on a network and gets it back. The next step says
        # whether it did.
        if before[1] is not None and not self.stopping:
            self.nm.up(before[1], 30)
        self.lost_since = None
        self._set("connecting")

    def _note_join(self, conn_uuid):
        """Leaves the mark of a join that worked on a box that knew no network
        and had never had one: the new network's UUID, in the answer to state
        and in the state folder. The page server shows the access code at the
        page's plain address after a mark it has not seen, until a browser
        opens the page (FirstVisit in model/PageServer.cs). Anybody near can
        use the setup network, and could have the box join a network of their
        own. So a join leaves a mark only when the browser that made it is
        signed in, since a box can be used on its setup network alone. A box
        that has had a network, by a cable too, opens the setup network after
        a power cut when the router starts more slowly than the box, so there
        a join leaves no mark at all. A stranger with a jammer can take a
        running box off its network from outside. In a file the mark outlasts
        a power cut before that visit. A join that fails leaves none, and
        neither does a saved network that comes back."""
        with self.lock:
            self.joined = conn_uuid
        try:
            os.makedirs(os.path.dirname(self.joined_file), mode=0o755, exist_ok=True)
            write_atomic(self.joined_file, conn_uuid + "\n", 0o644)
        except OSError as e:
            log("could not record the join: %s" % e.strerror)


# The socket

def peer_allowed(conn, page_uid):
    creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i"))
    pid, uid, gid = struct.unpack("3i", creds)
    return uid == 0 or uid == page_uid


def serve(helper, path, page_uid, page_gid):
    try:
        os.unlink(path)
    except OSError:
        pass
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(path)
    os.chown(path, 0, page_gid)
    os.chmod(path, 0o660)
    srv.listen(8)

    def loop():
        while True:
            conn, _ = srv.accept()
            try:
                conn.settimeout(5)
                if not peer_allowed(conn, page_uid):
                    continue
                buf = b""
                while b"\n" not in buf and len(buf) <= MAX_REQUEST:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    buf += chunk
                if len(buf) > MAX_REQUEST:
                    reply = {"error": "too long"}
                else:
                    try:
                        reply = helper.answer(json.loads(buf.split(b"\n", 1)[0].decode("utf-8")))
                    except (ValueError, UnicodeDecodeError):
                        reply = {"error": "bad request"}
                conn.sendall((json.dumps(reply) + "\n").encode("utf-8"))
            except OSError:
                pass
            finally:
                conn.close()

    t = threading.Thread(target=loop, daemon=True)
    t.start()
    return srv


def main(argv):
    ap = argparse.ArgumentParser(description="The box's setup helper.")
    ap.add_argument("--socket", default=SOCKET_PATH)
    ap.add_argument("--settings", default=SETTINGS_FILE)
    ap.add_argument("--state-dir", default=STATE_DIR)
    ap.add_argument("--open-now", action="store_true",
                    help="open the access point at once, even with a connection up (tests)")
    ap.add_argument("--retry", type=int, default=RETRY_S)
    ap.add_argument("--lost", type=int, default=LOST_S)
    a = ap.parse_args(argv)
    if os.geteuid() != 0:
        log("the setup helper runs as root")
        return 1
    import pwd
    try:
        pw = pwd.getpwnam(PAGE_USER)
    except KeyError:
        log("no user " + PAGE_USER)
        return 1
    name, password = load_settings(a.settings, a.state_dir)
    helper = Helper(Nm(), name, password, retry_s=a.retry, lost_s=a.lost,
                    had_network_file=os.path.join(a.state_dir, HAD_NETWORK_NAME),
                    joined_file=os.path.join(a.state_dir, JOINED_NAME), kernel=KernelLog(),
                    restarts_file=os.path.join(a.state_dir, RESTARTS_NAME))

    def stop(signum, frame):
        helper.stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    os.makedirs(os.path.dirname(a.socket), mode=0o755, exist_ok=True)
    serve(helper, a.socket, pw.pw_uid, pw.pw_gid)
    log("setup helper started, access point %s" % ("with a password" if password else "open"))
    helper.run(open_now=a.open_now)
    log("setup helper stopped")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
