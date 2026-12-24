"""Tests for setup_helper.py that run on any machine, with NetworkManager
stood in for. Run: python -I -B tools/box-install/test_setup_helper.py

The escaping tests read values back with Python ports of the readers that
read the box's keyfiles: GLib's g_key_file_parse_value_as_string and the
whitespace skip before a value (glib/gkeyfile.c 1782-1788 and 4724-4790 at
0850e3eec), and NetworkManager's get_bytes (src/libnm-core-impl/nm-keyfile.c
1453-1583 at eaa5d5d)."""

import errno
import json
import os
import random
import sys
import tempfile
import unittest
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import setup_helper as sh  # noqa: E402


def glib_read_value(raw_after_equals):
    """GLib's reading of a string value: skip the whitespace after '=', then
    undo \\s, \\n, \\t, \\r and \\\\. Any other escape is an error."""
    v = raw_after_equals
    i = 0
    while i < len(v) and v[i] in " \t\n\r\f\v":
        i += 1
    v = v[i:]
    out, i = [], 0
    while i < len(v):
        c = v[i]
        if c == "\\":
            i += 1
            if i >= len(v):
                raise ValueError("escape at end of line")
            e = v[i]
            m = {"s": " ", "n": "\n", "t": "\t", "r": "\r", "\\": "\\"}
            if e not in m:
                raise ValueError("invalid escape")
            out.append(m[e])
        else:
            out.append(c)
        i += 1
    return "".join(out)


def nm_get_bytes(value):
    """NetworkManager's get_bytes for a value that holds only digits,
    whitespace and semicolons: an integer list, each number followed by
    ';'. Returns None where NetworkManager would fall back to a string."""
    if not value or any(not (c.isspace() or c.isdigit() or c == ";") for c in value):
        return None
    out, i = [], 0
    while True:
        while i < len(value) and value[i].isspace():
            i += 1
        if i >= len(value):
            break
        if not value[i].isdigit():
            return None
        n, k = 0, 0
        while k < 3 and i < len(value) and value[i].isdigit():
            n = 10 * n + int(value[i])
            i += 1
            k += 1
        if n > 255:
            return None
        out.append(n)
        while i < len(value) and value[i].isspace():
            i += 1
        if i >= len(value) or value[i] != ";":
            return None
        i += 1
    return bytes(out) if out else None


def keyfile_sections(text):
    sections, cur = {}, None
    for line in text.split("\n"):
        if line.startswith("[") and line.endswith("]"):
            cur = line[1:-1]
            sections[cur] = {}
        elif "=" in line and cur is not None:
            k, v = line.split("=", 1)
            sections[cur][k] = v
    return sections


class Escaping(unittest.TestCase):
    def test_split_terse(self):
        self.assertEqual(sh.split_terse("a\\:b:c"), ["a:b", "c"])
        self.assertEqual(sh.split_terse("x\\\\:y"), ["x\\", "y"])
        self.assertEqual(sh.split_terse(""), [""])

    def test_gkeyfile_escape_cases(self):
        self.assertEqual(sh.gkeyfile_escape("  a b \\c"), "\\s\\sa b \\\\c")
        self.assertEqual(sh.gkeyfile_escape("\ta"), "\\ta")
        self.assertEqual(sh.gkeyfile_escape("a\nb\r"), "a\\nb\\r")
        self.assertEqual(sh.gkeyfile_escape("ab  "), "ab  ")

    def test_password_round_trip(self):
        rng = random.Random(7)
        alphabet = [chr(c) for c in range(32, 127)]
        samples = [" leading", "trailing ", "  both  ", "a\\b", "\\\\", "semi;colon", "co:lon", "#hash"]
        samples += ["".join(rng.choice(alphabet) for _ in range(rng.randint(8, 63))) for _ in range(500)]
        for s in samples:
            self.assertEqual(glib_read_value(sh.gkeyfile_escape(s)), s, repr(s))

    def test_ssid_bytes_round_trip(self):
        rng = random.Random(11)
        samples = [b"A", b"16;17;", b" x ", bytes([0, 255, 59, 92]), ("caf" + chr(0xE9)).encode("utf-8")]
        samples += [bytes(rng.randrange(256) for _ in range(rng.randint(1, 32))) for _ in range(300)]
        for raw in samples:
            self.assertEqual(nm_get_bytes(sh.ssid_bytes_value(raw)), raw, raw)


class Scans(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(sh.classify(""), "none")
        self.assertEqual(sh.classify("WPA2"), "wpa-psk")
        self.assertEqual(sh.classify("WPA1 WPA2"), "wpa-psk")
        self.assertEqual(sh.classify("WPA2 WPA3"), "wpa-psk")
        self.assertEqual(sh.classify("WPA3"), "sae")
        self.assertEqual(sh.classify("OWE"), "owe")
        self.assertEqual(sh.classify("OWE-TM"), "owe")
        self.assertIsNone(sh.classify("WPA2 802.1X"))
        self.assertIsNone(sh.classify("WEP"))

    def test_parse_scan(self):
        own = b"PadForge-Setup-0001"
        lines = [
            "%s:40:WPA2:Infra" % b"Home".hex().upper(),
            "%s:70:WPA2:Infra" % b"Home".hex().upper(),
            "%s:90::Infra" % own.hex().upper(),
            ":80:WPA2:Infra",
            "%s:60:WPA3:Infra" % b"Next".hex().upper(),
            "%s:99::Ad-Hoc" % b"Adhoc".hex().upper(),
            "ZZ:10::Infra",
        ]
        nets = sh.parse_scan("\n".join(lines), own)
        self.assertEqual([n["ssid"] for n in nets], ["Home", "Next"])
        self.assertEqual(nets[0]["signal"], 70)
        self.assertEqual(nets[1]["key_mgmt"], "sae")
        self.assertTrue(sh.hides_a_name("\n".join(lines)))
        self.assertFalse(sh.hides_a_name("\n".join(l for l in lines if l[0] != ":")))
        self.assertFalse(sh.hides_a_name(":80::Ad-Hoc\n\n"))
        self.assertFalse(sh.hides_a_name(""))

    def test_which_connections_are_a_network(self):
        """Docker, libvirt and VPN programs make interfaces of their own, and
        NetworkManager lists them as active connections."""
        def state(*rows):
            nm = sh.Nm(lambda args, **kw: (0, "".join("%d:%s\n" % r for r in enumerate(rows))))
            return nm.network_state("the access point")

        for kind in ("bridge", "tun", "wireguard", "dummy", "veth", "loopback", "vlan"):
            self.assertEqual(state(kind + ":activated"), "none", kind)
            self.assertEqual(state(kind + ":activating"), "none", kind)
            self.assertEqual(state(kind + ":activated", "802-11-wireless:activating"), "activating", kind)
            self.assertEqual(state(kind + ":activated", "802-3-ethernet:activated"), "connected", kind)
        for kind in ("802-3-ethernet", "802-11-wireless", "gsm", "cdma", "bluetooth", "pppoe", "bond"):
            self.assertEqual(state(kind + ":activated"), "connected", kind)
            self.assertEqual(state(kind + ":activating"), "activating", kind)
        self.assertEqual(state(), "none")

    def test_a_saved_network_that_hides_its_name(self):
        asked = []

        def nmcli(args, **kw):
            asked.append(args[-1])
            return {"attic": (0, "yes\n"), "home": (0, "no\n")}.get(args[-1], (10, ""))

        self.assertEqual([sh.Nm(nmcli).hides_name(u) for u in ("attic", "home", "gone")], [True, False, False])
        self.assertEqual(asked, ["attic", "home", "gone"])

    def test_valid_password(self):
        self.assertTrue(sh.valid_password("none", ""))
        self.assertFalse(sh.valid_password("none", "x"))
        self.assertTrue(sh.valid_password("owe", ""))
        self.assertTrue(sh.valid_password("wpa-psk", "12345678"))
        self.assertFalse(sh.valid_password("wpa-psk", "1234567"))
        self.assertTrue(sh.valid_password("wpa-psk", "x" * 63))
        self.assertFalse(sh.valid_password("wpa-psk", "x" * 64))
        self.assertTrue(sh.valid_password("wpa-psk", "0123456789abcdefABCDEF" * 2 + "01234567890123456789"))
        self.assertFalse(sh.valid_password("wpa-psk", "0123456789abcdefABCDEF" * 2 + "0123456789012345678g"))
        # Bytes, not characters: 7 characters and 8 bytes.
        self.assertTrue(sh.valid_password("wpa-psk", "123456" + chr(0xE9)))
        self.assertFalse(sh.valid_password("wpa-psk", chr(0xE9) * 32))
        self.assertTrue(sh.valid_password("sae", chr(0xE9) * 32))
        self.assertTrue(sh.valid_password("sae", "x"))
        self.assertTrue(sh.valid_password("sae", "x" * 200))
        self.assertFalse(sh.valid_password("sae", ""))
        self.assertFalse(sh.valid_password("wpa-psk", "1234" + chr(9) + "5678"))
        self.assertFalse(sh.valid_password("sae", "abc" + chr(127)))
        self.assertFalse(sh.valid_password(None, "12345678"))

    def test_display_name(self):
        self.assertEqual(sh.display_name(b"Home"), "Home")
        phone = "Bob" + chr(0x2019) + "s iPhone"
        self.assertEqual(sh.display_name(phone.encode("utf-8")), phone)
        # Not UTF-8, so read as ISO-8859-1, as nmcli does in C.UTF-8.
        self.assertEqual(sh.display_name(b"Caf\xe9"), "Caf" + chr(0xE9))
        self.assertEqual(sh.display_name(b"a\tb"), "a?b")
        self.assertEqual(sh.shown("a" + chr(9) + "b" + chr(127)), "a?b?")

    def test_run_gives_nmcli_c_utf8(self):
        seen = {}

        class Done:
            returncode = 0
            stdout = b"ok"

        def fake_run(args, **kw):
            seen.update(kw["env"])
            return Done()

        real = sh.subprocess.run
        sh.subprocess.run = fake_run
        try:
            self.assertEqual(sh.run(["nmcli"]), (0, "ok"))
        finally:
            sh.subprocess.run = real
        self.assertEqual(seen["LC_ALL"], "C.UTF-8")


class Reasons(unittest.TestCase):
    """nmcli's words for a connection that does not come up."""

    def why(self, code, text, device=""):
        def run(args, timeout=90, errors=False):
            if args[1] == "-g":
                return 0, device
            self.assertTrue(errors)
            return code, text
        nm = sh.Nm(run)
        self.assertEqual(nm.up("u", 45), code == 0)
        return nm.failed

    def test_the_words(self):
        failed = "Error: Connection activation failed: "
        self.assertEqual(self.why(4, failed + "Secrets were required, but not provided\nHint: use 'journalctl'\n"), "password")
        self.assertEqual(self.why(4, failed + "The Wi-Fi network could not be found\n"), "gone")
        self.assertEqual(self.why(4, failed + "IP configuration could not be reserved (no available address, timeout, etc.)\n"), "address")
        self.assertEqual(self.why(4, failed + "DHCP client failed\n"), "address")
        self.assertEqual(self.why(3, "Error: Timeout expired (45 seconds)\n", "70 (connecting (getting IP configuration))\n"), "address")
        self.assertIsNone(self.why(3, "Error: Timeout expired (45 seconds)\n", "50 (connecting (configuring))\n"))
        self.assertIsNone(self.why(4, failed + "The base network connection was interrupted\n"))
        self.assertIsNone(self.why(0, "Connection successfully activated\n"))


class Keyfiles(unittest.TestCase):
    def test_hotspot_open(self):
        s = keyfile_sections(sh.keyfile_text("padforge-embedded-setup", "u", b"box", "none", None, hotspot=True))
        self.assertEqual(s["wifi"]["mode"], "ap")
        self.assertEqual(s["wifi"]["channel"], "6")
        self.assertEqual(s["connection"]["autoconnect"], "false")
        self.assertNotIn("wifi-security", s)
        self.assertEqual(s["ipv4"]["method"], "shared")
        self.assertEqual(s["ipv4"]["address1"], "10.42.0.1/24")
        self.assertEqual(s["ipv6"]["method"], "disabled")

    def test_hotspot_password_turns_pmf_off(self):
        s = keyfile_sections(sh.keyfile_text("id", "u", b"box", "wpa-psk", " pass\\word", hotspot=True))
        self.assertEqual(s["wifi-security"]["pmf"], "1")
        self.assertEqual(s["wifi-security"]["key-mgmt"], "wpa-psk")
        self.assertEqual(glib_read_value(s["wifi-security"]["psk"]), " pass\\word")

    def test_joined_network(self):
        raw = ("Caf" + chr(0xE9) + " " + chr(0x2615) + ";").encode("utf-8")
        s = keyfile_sections(sh.keyfile_text(sh.display_name(raw), "u", raw, "sae", "secret pass"))
        self.assertEqual(s["wifi"]["mode"], "infrastructure")
        self.assertEqual(nm_get_bytes(s["wifi"]["ssid"]), raw)
        self.assertEqual(s["wifi-security"]["key-mgmt"], "sae")
        self.assertNotIn("pmf", s["wifi-security"])
        self.assertEqual(s["ipv4"]["method"], "auto")
        open_ = keyfile_sections(sh.keyfile_text("x", "u", b"x", "none", None))
        self.assertNotIn("wifi-security", open_)
        owe = keyfile_sections(sh.keyfile_text("x", "u", b"x", "owe", None))
        self.assertEqual(owe["wifi-security"], {"key-mgmt": "owe"})

    def test_write_atomic(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "a.nmconnection")
            sh.write_atomic(p, "x\n")
            sh.write_atomic(p, "y\n")
            with open(p) as f:
                self.assertEqual(f.read(), "y\n")
            self.assertEqual(os.listdir(d), ["a.nmconnection"])


class FullCard(unittest.TestCase):
    """A write that cannot be finished leaves the file that was there, and
    nothing beside it."""

    def setUp(self):
        self.write, self.sync = os.write, os.fsync
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "a.nmconnection")
        sh.write_atomic(self.path, "old\n")

    def tearDown(self):
        os.write, os.fsync = self.write, self.sync
        self.dir.cleanup()

    def held(self):
        with open(self.path, encoding="utf-8") as f:
            return os.listdir(self.dir.name), f.read()

    def fails(self, *a):
        raise OSError(errno.ENOSPC, "No space left on device")

    def test_the_card_is_full_at_once(self):
        os.write = self.fails
        self.assertRaises(OSError, sh.write_atomic, self.path, "psk=long enough\n")
        self.assertEqual(self.held(), (["a.nmconnection"], "old\n"))

    def test_the_card_fills_up_during_the_write(self):
        os.write = lambda fd, data: self.write(fd, data[:4]) if len(data) > 8 else self.fails()
        self.assertRaises(OSError, sh.write_atomic, self.path, "psk=long enough\n")
        self.assertEqual(self.held(), (["a.nmconnection"], "old\n"))

    def test_the_card_is_full_at_the_sync(self):
        os.fsync = self.fails
        self.assertRaises(OSError, sh.write_atomic, self.path, "psk=long enough\n")
        self.assertEqual(self.held(), (["a.nmconnection"], "old\n"))

    def test_a_write_in_parts_is_whole(self):
        os.write = lambda fd, data: self.write(fd, data[:4])
        sh.write_atomic(self.path, "psk=long enough\n")
        self.assertEqual(self.held(), (["a.nmconnection"], "psk=long enough\n"))


class FakeNm:
    """NetworkManager stood in for: connections by UUID, the key management
    and password of saved ones in `secrets`, a scan list and
    whether the scan has a network without a name beside it, the keyfiles the
    helper wrote, and switches for what fails. `hiding` has the UUIDs of the
    networks that were saved as ones that hide their names. `filtered` is
    whether the setup network's packet filter is in place, which has to hold
    whenever an access point without a password comes up and never when another
    network does."""

    def __init__(self):
        self.active_rows = []
        self.scan_list = []
        self.nameless = False
        self.loaded = {}
        self.saved = []
        self.hiding = set()
        self.station_count = 0
        self.up_ok = {}
        self.calls = []
        self.kernel = None
        self.restart_ok = True
        self.filtered = False
        self.filter_ok = True
        self.wifi = None
        self.failed = None
        self.why = {}
        self.secrets = {}

    def wait_startup(self, seconds):
        self.calls.append(("wait_startup",))

    def network_state(self, hotspot_uuid):
        st = "none"
        self.wifi = next((u for u, kind, state in self.active_rows if u != hotspot_uuid
                          and kind == "802-11-wireless" and state == "activated"), None)
        for u, kind, state in self.active_rows:
            if u == hotspot_uuid or kind == "loopback":
                continue
            if state == "activated":
                return "connected"
            if state == "activating":
                st = "activating"
        return st

    def scan(self, own_raw):
        self.calls.append(("scan",))
        return [dict(n) for n in self.scan_list], self.nameless

    def load(self, path):
        with open(path, encoding="utf-8") as f:
            s = keyfile_sections(f.read())
        self.loaded[s["connection"]["uuid"]] = s
        self.calls.append(("load", s["connection"]["uuid"]))
        return True

    def up(self, conn_uuid, wait):
        self.calls.append(("up", conn_uuid))
        if self.filter_ok:
            its = self.loaded.get(conn_uuid, {})
            ap = its.get("wifi", {}).get("mode") == "ap"
            assert self.filtered == (ap and "wifi-security" not in its), "%s came up, packet filter in place: %s" % (
                "the access point" if ap else "a network", self.filtered)
        ok = self.up_ok.get(conn_uuid, True)
        if ok:
            kind = "802-11-wireless"
            self.active_rows = [r for r in self.active_rows if r[1] != kind]
            self.active_rows.append((conn_uuid, kind, "activated"))
        self.failed = None if ok else self.why.get(conn_uuid)
        return ok

    def name_of(self, conn_uuid):
        self.calls.append(("name_of", conn_uuid))
        return dict(self.saved).get(conn_uuid, "") or self.loaded.get(conn_uuid, {}).get("connection", {}).get("id", "")

    def down(self, conn_uuid):
        self.calls.append(("down", conn_uuid))
        self.active_rows = [r for r in self.active_rows if r[0] != conn_uuid]

    def delete(self, conn_uuid):
        self.calls.append(("delete", conn_uuid))
        self.loaded.pop(conn_uuid, None)
        self.saved = [s for s in self.saved if s[0] != conn_uuid]
        self.active_rows = [r for r in self.active_rows if r[0] != conn_uuid]
        return True

    def psk(self, conn_uuid):
        if conn_uuid not in self.loaded:
            return self.secrets.get(conn_uuid, ("wpa-psk", None))[1]
        sec = self.loaded[conn_uuid].get("wifi-security", {})
        return glib_read_value(sec["psk"]) if "psk" in sec else ""

    def key_mgmt(self, conn_uuid):
        if conn_uuid not in self.loaded:
            return self.secrets.get(conn_uuid, ("wpa-psk", None))[0]
        return self.loaded[conn_uuid].get("wifi-security", {}).get("key-mgmt", "none")

    def saved_wifi(self, skip):
        made = [(u, sh.display_name(nm_get_bytes(s["wifi"]["ssid"]))) for u, s in self.loaded.items()
                if s["wifi"]["mode"] == "infrastructure"]
        return [s for s in self.saved + made if s[0] not in skip]

    def hides_name(self, conn_uuid):
        return conn_uuid in self.hiding

    def stations(self):
        self.calls.append(("stations",))
        if self.kernel is not None:
            self.kernel.asked()
        return self.station_count

    def on_cable(self):
        return any(kind == "802-3-ethernet" and state == "activated" for _, kind, state in self.active_rows)

    def restart_box(self):
        self.calls.append(("restart_box",))
        return self.restart_ok

    def set_filter(self, on):
        self.calls.append(("set_filter", on))
        if self.filter_ok:
            self.filtered = on
        return self.filter_ok


class FakeKernel:
    """The kernel's log, with a Wi-Fi chip that leaves each question
    unanswered while it hangs."""

    def __init__(self):
        self.hangs = False
        self.lines = 0

    def asked(self):
        self.lines += self.hangs

    def unanswered(self):
        n, self.lines = self.lines, 0
        return n


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def net(name, key_mgmt="wpa-psk", signal_=50):
    raw = name.encode("utf-8")
    return {"id": raw.hex().upper(), "ssid": name, "signal": signal_, "security": "WPA2", "key_mgmt": key_mgmt}


class HelperCase(unittest.TestCase):
    """A helper on the stood-in NetworkManager, with its files in a folder of
    its own. A new box has no had-network file and no mark of a join."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.note = os.path.join(self.tmp.name, "had-network")
        self.mark = os.path.join(self.tmp.name, "state", "joined")
        self.nm = FakeNm()
        self.clock = Clock()
        self.h = self.start()

    def start(self):
        return sh.Helper(self.nm, "PadForge-Setup-0001", None, clock=self.clock, sleep=lambda s: None,
                         etc_dir=self.tmp.name, hotspot_file=os.path.join(self.tmp.name, "hotspot.nmconnection"),
                         retry_s=180, lost_s=120, join_delay_s=0,
                         had_network_file=self.note, joined_file=self.mark,
                         restarts_file=os.path.join(self.tmp.name, "state", "wifi-restarts"))

    def tearDown(self):
        self.tmp.cleanup()
        if self.nm.filter_ok:
            up = any(r[0] == self.h.hotspot_uuid for r in self.nm.active_rows)
            self.assertEqual(self.nm.filtered, up and self.h.password is None)


class States(HelperCase):
    def test_connected_at_start_stays_off_the_air(self):
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)

    def test_no_connection_at_start_opens_the_access_point(self):
        self.nm.scan_list = [net("Home")]
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertIn(("up", self.h.hotspot_uuid), self.nm.calls)
        self.assertEqual(self.nm.loaded[self.h.hotspot_uuid]["wifi"]["mode"], "ap")
        self.assertEqual(self.h.answer({"op": "state"})["address"], "10.42.0.1")
        self.assertEqual(self.h.answer({"op": "networks"})["networks"][0]["ssid"], "Home")

    def test_activating_waits_before_opening(self):
        self.h.state = "connected"
        self.nm.active_rows = [("home", "802-11-wireless", "activating")]
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.clock.t += 121
        self.nm.active_rows = []
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")

    def test_saved_network_at_start_waits_before_opening(self):
        self.nm.scan_list = [net("Away")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)
        self.clock.t += 119
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.clock.t += 2
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")

    def test_a_box_that_was_on_a_cable_waits_before_opening(self):
        self.nm.active_rows = [("wired", "802-3-ethernet", "activated")]
        self.h.step()
        self.nm.active_rows = []
        self.h = self.start()
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")

    def test_saved_network_that_comes_back_in_the_wait(self):
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 60
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)

    def test_retry_joins_a_saved_network(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.nm.active_rows = [(self.h.hotspot_uuid, "802-11-wireless", "activated")]
        self.clock.t += 179
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.clock.t += 2
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIn(("up", "home"), self.nm.calls)

    def test_a_guest_who_stays_does_not_hold_the_box(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.nm.station_count = 1
        for _ in range(29):
            self.clock.t += 30
            self.h.step()
            self.assertEqual(self.h.state, "hotspot")
        self.clock.t += 31
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIn(("up", "home"), self.nm.calls)

    def test_a_guest_stays_on_a_box_with_no_saved_network(self):
        self.nm.scan_list = [net("Home")]
        self.h.step()
        self.nm.station_count = 1
        for _ in range(100):
            self.clock.t += 30
            self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertEqual([c for c in self.nm.calls if c[0] == "up"], [("up", self.h.hotspot_uuid)])

    def test_a_guest_who_knows_the_password_stays(self):
        self.h.password = "12345678"
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.nm.station_count = 1
        for _ in range(100):
            self.clock.t += 30
            self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertNotIn(("up", "home"), self.nm.calls)

    def test_a_join_that_comes_as_the_look_starts(self):
        self.nm.scan_list = [net("Home"), net("Den")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.clock.t += 901

        def stations():
            self.assertTrue(self.h.answer({"op": "join", "id": net("Den")["id"], "password": "12345678"})["accepted"])
            return 1
        self.nm.stations = stations
        self.h.step()
        self.h.step()
        self.assertEqual(self.h.answer({"op": "state"})["network"], "Den")
        self.assertNotIn(("up", "home"), self.nm.calls)

    def test_retry_joins_a_saved_network_whose_name_is_not_utf8(self):
        raw = b"Caf\xe9"
        self.nm.scan_list = sh.parse_scan("%s:60:WPA2:Infra" % raw.hex().upper(), b"PadForge-Setup-0001")
        # nmcli in C.UTF-8 shows these bytes as ISO-8859-1.
        self.nm.saved = [("cafe", "Caf" + chr(0xE9))]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.clock.t += 181
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIn(("up", "cafe"), self.nm.calls)

    def look(self):
        """The next look at the saved networks: the UUIDs it tried, in
        order."""
        self.assertEqual(self.h.state, "hotspot")
        before = len(self.nm.calls)
        self.clock.t += 181
        self.h.step()
        return [c[1] for c in self.nm.calls[before:] if c[0] == "up" and c[1] != self.h.hotspot_uuid]

    def test_a_saved_network_that_hides_its_name(self):
        self.nm.scan_list = [net("Away")]
        self.nm.saved = [("attic", "Attic"), ("home", "Home")]
        self.nm.hiding = {"attic"}
        self.h.step()
        self.clock.t += 121
        self.h.step()
        # No network without a name is in reach, so the box has nothing to try.
        self.assertEqual(self.look(), [])
        # One is, and it is not the saved one.
        self.nm.nameless = True
        self.nm.up_ok["attic"] = False
        self.assertEqual(self.look(), ["attic"])
        self.assertEqual(self.h.state, "hotspot")
        self.assertEqual(self.look(), ["attic"])
        self.nm.up_ok["attic"] = True
        self.assertEqual(self.look(), ["attic"])
        self.assertEqual(self.h.state, "connected")

    def test_a_network_in_the_list_goes_before_one_that_hides(self):
        self.nm.scan_list = [net("Home"), net("Shed")]
        self.nm.nameless = True
        self.nm.saved = [("attic", "Attic"), ("home", "Home"), ("shed", "Shed"), ("gone", "Gone")]
        self.nm.hiding = {"attic", "shed"}
        self.nm.up_ok = {"home": False, "attic": False, "shed": False}
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.look(), ["home", "shed", "attic"])
        self.nm.up_ok = {}
        self.assertEqual(self.look(), ["home"])
        self.assertEqual(self.h.state, "connected")

    def test_a_network_without_a_name_is_not_offered(self):
        self.nm.scan_list = [net("Home")]
        self.nm.nameless = True
        self.h.step()
        self.assertEqual([n["ssid"] for n in self.h.answer({"op": "networks"})["networks"]], ["Home"])

    def test_a_client_holds_off_the_retry(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.clock.t += 170
        self.nm.station_count = 1
        self.h.step()
        self.clock.t += 100
        self.nm.station_count = 0
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertNotIn(("up", "home"), self.nm.calls)

    def on_the_air(self):
        return (self.h.state == "hotspot"
                and (self.h.hotspot_uuid, "802-11-wireless", "activated") in self.nm.active_rows)

    def a_day_with_nobody_on_it(self):
        """Steps through a day. The access point has to be up after each step,
        and closes for a look at the saved networks every 180 seconds."""
        before = self.nm.calls.count(("down", self.h.hotspot_uuid))
        for _ in range(24 * 60):
            self.clock.t += 60
            self.h.step()
            self.assertTrue(self.on_the_air(), "%s at %d s" % (self.h.state, self.clock.t))
        self.assertEqual(self.nm.calls.count(("down", self.h.hotspot_uuid)) - before, 24 * 60 * 60 // 180)

    def test_no_saved_network_keeps_the_access_point(self):
        self.nm.scan_list = [net("Away")]
        self.h.step()
        self.a_day_with_nobody_on_it()
        self.assertEqual(self.h.answer({"op": "state"})["name"], "PadForge-Setup-0001")
        self.nm.active_rows.append(("cable", "802-3-ethernet", "activated"))
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual([r[0] for r in self.nm.active_rows], ["cable"])

    def test_a_saved_network_out_of_reach_keeps_the_access_point(self):
        self.nm.scan_list = [net("Away")]
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.a_day_with_nobody_on_it()
        self.assertNotIn(("up", "home"), self.nm.calls)
        self.nm.scan_list = [net("Home"), net("Away")]
        self.clock.t += 181
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual([r[0] for r in self.nm.active_rows], ["home"])

    def test_a_saved_network_that_refuses_keeps_the_access_point(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.nm.up_ok["home"] = False
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.a_day_with_nobody_on_it()
        self.assertEqual(self.nm.calls.count(("up", "home")), 480)

    def test_a_network_lost_long_after_the_first_access_point(self):
        self.nm.scan_list = [net("Away")]
        self.h.step()
        self.assertTrue(self.on_the_air())
        self.nm.saved = [("home", "Home")]
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        for _ in range(120):
            self.clock.t += 60
            self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.nm.active_rows = []
        self.clock.t += sh.LOOK_S
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.a_day_with_nobody_on_it()

    def test_an_access_point_that_fails_is_tried_again(self):
        self.nm.up_ok[self.h.hotspot_uuid] = False
        self.h.step()
        for tries in range(1, 100):
            self.assertEqual(self.h.state, "connecting")
            self.assertEqual(self.nm.calls.count(("up", self.h.hotspot_uuid)), tries)
            self.clock.t += 119
            self.h.step()
            self.assertEqual(self.nm.calls.count(("up", self.h.hotspot_uuid)), tries)
            self.clock.t += 2
            self.h.step()
        self.nm.up_ok[self.h.hotspot_uuid] = True
        self.clock.t += 121
        self.h.step()
        self.assertTrue(self.on_the_air())

    def test_a_profile_that_cannot_be_written_is_tried_again(self):
        folder = os.path.join(self.tmp.name, "later")
        self.h.hotspot_file = os.path.join(folder, "hotspot.nmconnection")
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        os.mkdir(folder)
        self.clock.t += 119
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.clock.t += 2
        self.h.step()
        self.assertTrue(self.on_the_air())

    def test_join_saves_checks_and_replaces_the_old_profile(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("old", "Home"), ("other", "Elsewhere")]
        self.nm.secrets = {"old": ("wpa-psk", " pass:\\word ")}
        self.h.step()
        self.clock.t += 121
        self.h.step()
        nid = self.h.networks[0]["id"]
        self.assertEqual(self.h.answer({"op": "join", "id": nid, "password": " pass:\\word "}),
                         {"accepted": True, "had_network": False, "saved": True})
        self.assertEqual(self.h.state, "joining")
        self.assertEqual(self.h.answer({"op": "join", "id": nid, "password": "12345678"})["accepted"], False)
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        files = [f for f in os.listdir(self.tmp.name) if f.startswith("setup-")]
        self.assertEqual(len(files), 1)
        with open(os.path.join(self.tmp.name, files[0]), encoding="utf-8") as f:
            s = keyfile_sections(f.read())
        self.assertEqual(glib_read_value(s["wifi-security"]["psk"]), " pass:\\word ")
        self.assertEqual(nm_get_bytes(s["wifi"]["ssid"]), b"Home")
        self.assertIn(("delete", "old"), self.nm.calls)
        self.assertNotIn(("delete", "other"), self.nm.calls)
        self.assertIsNone(self.h.answer({"op": "state"})["error"])

    def test_a_join_over_the_setup_network_keeps_another_network_of_the_name(self):
        for old, key_mgmt, password, kept in (
                (("wpa-psk", "12345678"), "wpa-psk", "12345678", False),
                (("wpa-psk", "87654321"), "wpa-psk", "12345678", True),
                (("wpa-psk", "12345678"), "sae", "12345678", True),
                (("wpa-psk", None), "wpa-psk", "12345678", True),
                ((None, ""), "none", "", True),
                (("wpa-eap", ""), "none", "", True),
                (("wep", ""), "none", "", True),
                (("wpa-psk", "12345678"), "none", "", True),
                (("none", ""), "none", "", False)):
            for leave in (False, True):
                with self.subTest((old, key_mgmt, leave)):
                    self.tearDown()
                    self.setUp()
                    self.nm.scan_list = [net("Home", key_mgmt)]
                    self.nm.saved = [("old", "Home"), ("other", "Elsewhere")]
                    self.nm.secrets = {"old": old}
                    self.h.step()
                    self.clock.t += 121
                    self.h.step()
                    self.assertTrue(self.h.answer({"op": "join", "id": net("Home")["id"], "password": password,
                                                   "leave": leave})["accepted"])
                    self.h.step()
                    self.assertEqual(self.h.state, "connected")
                    self.assertEqual([s[0] for s in self.nm.saved], ["old"] * (kept and not leave) + ["other"])
                    self.assertEqual(len(self.nm.saved_wifi(())), len(self.nm.saved) + 1)

    def test_the_look_tries_both_networks_of_a_name(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("old", "Home")]
        self.nm.secrets = {"old": ("wpa-psk", "87654321")}
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.h.answer({"op": "join", "id": net("Home")["id"], "password": "12345678"})
        self.h.step()
        new = next(u for u, _ in self.nm.saved_wifi(()) if u != "old")
        for refuses, joins in ((new, "old"), ("old", new)):
            self.nm.active_rows, self.nm.up_ok = [], {refuses: False}
            self.h.step()
            self.clock.t += 121
            self.h.step()
            self.assertEqual(self.h.state, "hotspot")
            self.clock.t += 181
            self.h.step()
            self.assertEqual((self.h.state, self.nm.active_rows[0][0]), ("connected", joins))

    def test_join_replaces_an_old_profile_whose_name_has_a_tab(self):
        raw = b"a\tb"
        self.nm.scan_list = sh.parse_scan("%s:60:WPA2:Infra" % raw.hex().upper(), b"PadForge-Setup-0001")
        self.nm.saved = [("old", "a" + chr(9) + "b")]
        self.nm.secrets = {"old": ("wpa-psk", "12345678")}
        self.h.step()
        self.clock.t += 121
        self.h.step()
        nid = self.h.networks[0]["id"]
        self.assertEqual(self.h.networks[0]["ssid"], "a?b")
        self.assertTrue(self.h.answer({"op": "join", "id": nid, "password": "12345678"})["accepted"])
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIn(("delete", "old"), self.nm.calls)

    def test_a_join_keeps_that_the_network_hides_its_name(self):
        for hiding, kept in (({"old"}, "true"), ({"other"}, None)):
            with self.subTest(kept):
                self.tearDown()
                self.setUp()
                self.nm.scan_list = [net("Home")]
                self.nm.saved = [("old", "Home"), ("other", "Elsewhere")]
                self.nm.hiding = hiding
                self.nm.secrets = {"old": ("wpa-psk", "12345678")}
                self.h.step()
                self.clock.t += 121
                self.h.step()
                nid = self.h.networks[0]["id"]
                self.assertTrue(self.h.answer({"op": "join", "id": nid, "password": "12345678"})["accepted"])
                self.h.step()
                self.assertEqual(self.h.state, "connected")
                self.assertEqual([s[0] for s in self.nm.saved], ["other"])
                made = next(s for u, s in self.nm.loaded.items() if u != self.h.hotspot_uuid)
                self.assertEqual(made["wifi"].get("hidden"), kept)

    def test_join_failure_reopens_with_the_error(self):
        self.nm.scan_list = [net("Home")]
        self.h.step()
        nid = self.h.networks[0]["id"]
        self.assertTrue(self.h.answer({"op": "join", "id": nid, "password": "wrongpass"})["accepted"])
        new_uuid_holder = {}
        real_up = self.nm.up

        def failing_up(conn_uuid, wait):
            if conn_uuid != self.h.hotspot_uuid:
                new_uuid_holder["u"] = conn_uuid
                self.nm.calls.append(("up", conn_uuid))
                return False
            return real_up(conn_uuid, wait)

        self.nm.up = failing_up
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertEqual(self.h.answer({"op": "state"})["error"], "could not join")
        self.assertIn(("delete", new_uuid_holder["u"]), self.nm.calls)
        self.assertEqual([f for f in os.listdir(self.tmp.name) if f.startswith("setup-")], [])

    def test_stop_during_a_join_does_not_reopen(self):
        self.nm.scan_list = [net("Home")]
        self.h.step()
        nid = self.h.networks[0]["id"]
        self.assertTrue(self.h.answer({"op": "join", "id": nid, "password": "12345678"})["accepted"])
        real_up = self.nm.up

        def stopped_up(conn_uuid, wait):
            if conn_uuid != self.h.hotspot_uuid:
                self.h.stopping = True
                self.nm.calls.append(("up", conn_uuid))
                return False
            return real_up(conn_uuid, wait)

        self.nm.up = stopped_up
        before = len(self.nm.calls)
        self.h.step()
        after = self.nm.calls[before:]
        self.assertNotIn(("scan",), after)
        self.assertNotIn(("up", self.h.hotspot_uuid), after)
        self.assertEqual([f for f in os.listdir(self.tmp.name) if f.startswith("setup-")], [])

    def test_stop_during_a_retry_tries_no_more_networks(self):
        self.nm.scan_list = [net("Home"), net("Work")]
        self.nm.saved = [("home", "Home"), ("work", "Work")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        real_up = self.nm.up

        def stopped_up(conn_uuid, wait):
            if conn_uuid != self.h.hotspot_uuid:
                self.h.stopping = True
                self.nm.calls.append(("up", conn_uuid))
                return False
            return real_up(conn_uuid, wait)

        self.nm.up = stopped_up
        self.clock.t += 181
        before = len(self.nm.calls)
        self.h.step()
        after = self.nm.calls[before:]
        self.assertEqual([c for c in after if c[0] == "up"], [("up", "home")])

    def on_display(self, **what):
        """What the box's own display asks for, and the helper's next step."""
        answer = self.h.answer(dict(what, op="join", leave=True))
        self.h.step()
        return answer

    def refusing(self, why):
        """Only the networks that are saved already can be joined."""
        def up(conn_uuid, wait):
            self.nm.calls.append(("up", conn_uuid))
            ok = conn_uuid == self.h.hotspot_uuid or conn_uuid in dict(self.nm.saved)
            self.nm.failed = None if ok else why
            if ok:
                self.nm.active_rows = [r for r in self.nm.active_rows if r[1] != "802-11-wireless"]
                self.nm.active_rows.append((conn_uuid, "802-11-wireless", "activated"))
            return ok
        self.nm.up = up

    def test_a_join_from_the_network_the_box_is_on(self):
        self.nm.scan_list = [net("Home"), net("Attic")]
        self.nm.saved = [("home", "Home")]
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["network"], state["scanning"]), ("connected", "Home", False))
        self.assertEqual(self.h.answer({"op": "networks"})["networks"], [])
        self.h.answer({"op": "scan"})
        self.assertTrue(self.h.answer({"op": "state"})["scanning"])
        self.h.step()
        self.assertFalse(self.h.answer({"op": "state"})["scanning"])
        self.assertNotIn(("down", self.h.hotspot_uuid), self.nm.calls)
        self.assertEqual(len(self.h.answer({"op": "networks"})["networks"]), 2)
        attic = net("Attic")["id"]
        self.assertEqual(self.h.answer({"op": "join", "id": attic, "password": "12345678"})["error"], "not ready")
        self.assertTrue(self.h.answer({"op": "join", "id": attic, "password": "12345678", "leave": True})["accepted"])
        self.assertEqual(self.h.answer({"op": "state"})["state"], "joining")
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["network"], state["error"]), ("connected", "Attic", None))
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)

    def test_a_join_that_fails_there_brings_the_network_back(self):
        self.nm.scan_list = [net("Attic")]
        self.nm.saved = [("home", "Home")]
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.refusing("password")
        self.h.step()
        self.h.networks_from(self.nm.scan_list)
        self.assertTrue(self.on_display(id=net("Attic")["id"], password="12345678")["accepted"])
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["error"], state["reason"]), ("connecting", "could not join", "password"))
        self.assertEqual([c for c in self.nm.calls if c[0] == "up"][-1], ("up", "home"))
        self.assertNotIn(("up", self.h.hotspot_uuid), self.nm.calls)
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["network"], state["error"]), ("connected", "Home", "could not join"))
        self.assertFalse([f for f in os.listdir(self.tmp.name) if f.startswith("setup-")])
        self.h.answer({"op": "join", "id": net("Attic")["id"], "password": "123456789", "leave": True})
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["error"], state["reason"]), ("joining", None, None))

    def test_a_join_that_fails_without_a_network_opens_the_access_point(self):
        self.nm.scan_list = [net("Home")]
        self.refusing("address")
        self.h.step()
        self.assertFalse(self.h.answer({"op": "state"})["saved"])
        self.on_display(id=net("Home")["id"], password="12345678")
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["error"], state["reason"]), ("hotspot", "could not join", "address"))

    def test_the_setup_view_learns_which_network_failed(self):
        self.nm.scan_list = [net("Home"), net("Attic")]
        self.refusing("password")
        self.h.step()
        self.assertIsNone(self.h.answer({"op": "state"})["tried"])
        home, attic = net("Home")["id"], net("Attic")["id"]
        self.h.answer({"op": "join", "id": home, "password": "12345678"})
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["error"], state["reason"], state["tried"]),
                         ("hotspot", "could not join", "password", "Home"))
        # The next try takes it back, and a join from the box's own display
        # leaves no name, since anybody near can read the answer.
        self.on_display(id=attic, password="12345678")
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["error"], state["tried"]), ("hotspot", "could not join", None))
        # A network the box gets later ends it.
        self.h.answer({"op": "join", "id": attic, "password": "12345678"})
        self.h.step()
        self.assertEqual(self.h.answer({"op": "state"})["tried"], "Attic")
        self.nm.active_rows = [("cable", "802-3-ethernet", "activated")]
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["tried"]), ("connected", None))

    def test_a_join_during_a_retry_is_not_lost(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("away", "Away")]
        self.h.step()
        self.clock.t += 121
        self.h.step()
        self.assertTrue(self.h.answer({"op": "state"})["saved"])
        self.clock.t += 181
        scan = self.nm.scan

        def asked_meanwhile(own_raw):
            self.assertEqual(self.h.state, "connecting")
            self.h.answer({"op": "join", "id": net("Home")["id"], "password": "12345678", "leave": True})
            return scan(own_raw)
        self.nm.scan = asked_meanwhile
        self.h.step()
        self.nm.scan = scan
        self.assertEqual((self.h.state, self.h.answer({"op": "state"})["state"]), ("hotspot", "joining"))
        self.h.step()
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["network"]), ("connected", "Home"))

    def test_a_hidden_network(self):
        self.h.step()
        for name in ("", "x" * 33, "PadForge-Setup-0001"):
            self.assertEqual(self.h.answer({"op": "join", "name": name, "password": ""})["error"], "unknown network")
        self.assertEqual(self.h.answer({"op": "join", "name": "Den", "password": "1234567"})["error"], "bad password")
        for bad in ({"name": "Den", "password": 7}, {"name": 7}, {"id": 7, "name": "Den"}, {}):
            self.assertEqual(self.h.answer(dict(bad, op="join"))["error"], "bad request")
        self.assertTrue(self.on_display(name="Den", password="12345678")["accepted"])
        s = next(s for s in self.nm.loaded.values() if s["connection"]["id"] == "Den")
        self.assertEqual((s["wifi"]["hidden"], s["wifi-security"]["key-mgmt"]), ("true", "wpa-psk"))
        self.assertTrue(self.on_display(name="Yard", password="")["accepted"])
        s = next(s for s in self.nm.loaded.values() if s["connection"]["id"] == "Yard")
        self.assertEqual((s["wifi"]["hidden"], "wifi-security" in s), ("true", False))

    def test_a_scan_with_the_access_point_up(self):
        self.h.step()
        self.nm.station_count = 1
        self.nm.scan_list = [net("New")]
        downs = self.nm.calls.count(("down", self.h.hotspot_uuid))
        self.h.answer({"op": "scan"})
        self.h.step()
        self.assertEqual(self.nm.calls.count(("down", self.h.hotspot_uuid)), downs)
        self.assertEqual(self.h.answer({"op": "networks"})["networks"], [])
        self.nm.station_count = 0
        self.h.answer({"op": "scan"})
        self.h.step()
        self.assertEqual(self.nm.calls.count(("down", self.h.hotspot_uuid)), downs + 1)
        self.assertEqual(self.h.answer({"op": "networks"})["networks"][0]["ssid"], "New")
        state = self.h.answer({"op": "state"})
        self.assertEqual((state["state"], state["scanning"]), ("hotspot", False))

    def test_join_refusals(self):
        self.assertEqual(self.h.answer({"op": "join", "id": "41", "password": ""})["error"], "not ready")
        self.nm.scan_list = [net("Home"), net("Open", "none"), net("Work", None)]
        self.h.step()
        self.assertEqual(self.h.answer({"op": "join", "id": "FFFF", "password": "12345678"})["error"],
                         "unknown network")
        self.assertEqual(self.h.answer({"op": "join", "id": net("Home")["id"], "password": "short"})["error"],
                         "bad password")
        self.assertEqual(self.h.answer({"op": "join", "id": net("Open")["id"], "password": "x"})["error"],
                         "bad password")
        self.assertEqual(self.h.answer({"op": "join", "id": net("Work")["id"], "password": "12345678"})["error"],
                         "unsupported network")
        self.assertEqual(self.h.answer({"op": "join", "id": 5, "password": "12345678"})["error"], "bad request")
        self.assertEqual(self.h.answer({"op": "nope"}), {"error": "unknown request"})
        self.assertEqual(self.h.answer([1]), {"error": "unknown request"})

    def test_another_connection_closes_the_access_point(self):
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.nm.active_rows.append(("wired", "802-3-ethernet", "activated"))
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIn(("down", self.h.hotspot_uuid), self.nm.calls)


class Filter(HelperCase):
    """The setup network's packet filter. setup-network-test.py sends packets
    at the real one."""

    def lines_of(self, act):
        lines, real = [], sh.log
        sh.log = lines.append
        try:
            act()
        finally:
            sh.log = real
        return lines

    def test_the_ports_are_the_ones_in_use(self):
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, "setup-redirect"), encoding="utf-8") as f:
            redirect = f.read()
        with open(os.path.join(here, "padforge-embedded-setup-redirect.socket"), encoding="utf-8") as f:
            unit = f.read()
        self.assertIn("\nPAGE_PORT = %d\n" % sh.PAGE_PORT, redirect)
        self.assertIn('\nSETUP_ADDRESS = "%s"\n' % sh.ADDRESS, redirect)
        self.assertIn("\nListenStream=0.0.0.0:%d\n" % sh.REDIRECT_PORT, unit)

    def test_nft_gets_the_filter_and_takes_it_away(self):
        asked, code = [], 0

        def runner(args, timeout=90):
            asked.append(args)
            return code, ""

        nm = sh.Nm(runner)
        self.assertTrue(nm.set_filter(True))
        self.assertTrue(nm.set_filter(False))
        code = 1
        self.assertFalse(nm.set_filter(True))
        self.assertEqual([a[0] for a in asked], ["nft"] * 3)
        self.assertEqual([len(a) for a in asked], [2] * 3)
        clear = "add table %s\ndelete table %s\n" % (sh.FILTER, sh.FILTER)
        self.assertTrue(asked[0][1].startswith(clear))
        self.assertIn('iifname "wlan0"', asked[0][1])
        self.assertEqual(asked[1][1], clear)

    def test_a_network_with_a_password_goes_without(self):
        self.h.password = "12345678"
        self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertNotIn(("set_filter", True), self.nm.calls)

    def test_a_stop_takes_it_away(self):
        self.h.sleep = lambda s: setattr(self.h, "stopping", self.h.state == "hotspot")
        self.h.run()
        self.assertIn(("set_filter", True), self.nm.calls)
        self.assertFalse(self.nm.filtered)

    def test_the_next_start_takes_away_what_a_killed_helper_left(self):
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.nm.filtered = True
        self.h.sleep = lambda s: setattr(self.h, "stopping", True)
        self.h.run()
        self.assertEqual(self.h.state, "connected")
        self.assertFalse(self.nm.filtered)

    def test_the_access_point_opens_without_it(self):
        self.nm.filter_ok = False
        lines = self.lines_of(self.h.step)
        self.assertEqual(self.h.state, "hotspot")
        self.assertEqual(len([x for x in lines if "filter" in x]), 1, lines)

    def test_one_that_stays_is_taken_away_later(self):
        self.h.step()
        self.assertTrue(self.nm.filtered)
        self.nm.filter_ok = False
        self.nm.active_rows.append(("wired", "802-3-ethernet", "activated"))
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.h.step()
        self.assertTrue(self.nm.filtered)
        self.nm.filter_ok = True
        self.h.step()
        self.assertFalse(self.nm.filtered)
        before = len(self.nm.calls)
        self.h.step()
        self.assertNotIn(("set_filter", False), self.nm.calls[before:])


class HadNetwork(HelperCase):
    """The file that says the box has had a network, and the two answers that
    report it."""

    def noted(self):
        """Whether the state answer says so and whether the file is there."""
        return self.h.answer({"op": "state"})["had_network"], os.path.exists(self.note)

    def to_hotspot(self):
        """Steps until the access point is up, past the wait for a saved or
        lost network."""
        self.h.step()
        if self.h.state != "hotspot":
            self.clock.t += 121
            self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertIn(self.h.hotspot_uuid, [r[0] for r in self.nm.active_rows])

    def join(self, password="12345678"):
        a = self.h.answer({"op": "join", "id": self.h.networks[0]["id"], "password": password})
        self.assertTrue(a["accepted"])
        return a["had_network"]

    def test_a_connection_is_written_down_at_the_first_step(self):
        for kind in ("802-11-wireless", "802-3-ethernet"):
            with self.subTest(kind):
                self.tearDown()
                self.setUp()
                self.assertEqual(self.noted(), (False, False))
                self.nm.active_rows = [("home", kind, "activated")]
                self.h.step()
                self.assertEqual(self.noted(), (True, True))

    def test_a_connection_still_coming_up_is_not_one(self):
        self.nm.active_rows = [("lo", "loopback", "activated"), ("home", "802-11-wireless", "activating")]
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.assertEqual(self.noted(), (False, False))

    def test_the_access_point_is_not_one(self):
        self.nm.scan_list = [net("Home")]
        self.to_hotspot()
        for _ in range(3):
            self.clock.t += 2
            self.h.step()
        self.assertEqual(self.h.state, "hotspot")
        self.assertEqual(self.noted(), (False, False))
        self.assertIs(self.join(), False)

    def test_a_join_that_works_is_one(self):
        self.nm.scan_list = [net("Home")]
        self.to_hotspot()
        self.assertIs(self.join(), False)
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual(self.noted(), (True, True))

    def test_a_join_that_fails_is_not_one(self):
        self.nm.scan_list = [net("Home")]
        self.to_hotspot()
        real_up = self.nm.up
        self.nm.up = lambda u, wait: real_up(u, wait) if u == self.h.hotspot_uuid else False
        self.assertIs(self.join(), False)
        self.h.step()
        self.assertEqual(self.h.answer({"op": "state"})["error"], "could not join")
        self.assertEqual(self.noted(), (False, False))
        self.assertIs(self.join(), False)

    def test_a_retry_that_works_is_one(self):
        self.nm.scan_list = [net("Home")]
        self.nm.saved = [("home", "Home")]
        self.to_hotspot()
        self.assertEqual(self.noted(), (False, False))
        self.clock.t += 181
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual(self.noted(), (True, True))

    def test_a_lost_network_keeps_it(self):
        self.nm.scan_list = [net("Home")]
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        self.nm.active_rows = []
        self.to_hotspot()
        self.assertEqual(self.noted(), (True, True))
        self.assertIs(self.join(), True)

    def test_a_restart_of_the_box_or_the_helper_keeps_it(self):
        self.nm.scan_list = [net("Home")]
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        self.nm.active_rows = []
        self.h = self.start()
        self.assertEqual(self.noted(), (True, True))
        self.to_hotspot()
        self.assertEqual(self.noted(), (True, True))
        self.assertIs(self.join(), True)

    def test_a_write_that_fails_is_tried_again(self):
        folder = os.path.join(self.tmp.name, "later")
        self.note = os.path.join(folder, "had-network")
        self.h = self.start()
        lines = []
        real_log, sh.log = sh.log, lines.append
        try:
            self.nm.active_rows = [("home", "802-11-wireless", "activated")]
            self.h.step()
            self.h.step()
            self.assertEqual(self.noted(), (True, False))
            self.assertEqual(len([m for m in lines if m.startswith("could not record")]), 1)
            os.mkdir(folder)
            self.h.step()
            self.assertEqual(self.noted(), (True, True))
        finally:
            sh.log = real_log


class Joined(HelperCase):
    """The mark of a join that worked, in the state answer and in the file
    that outlasts a power cut. Only a box that knew no network and had never
    had one leaves one, and only when the join asks for it."""

    def setUp(self):
        super().setUp()
        self.nm.scan_list = [net("Home")]

    def marks(self):
        """The mark in the state answer and the one in the file."""
        kept = None
        if os.path.exists(self.mark):
            with open(self.mark, encoding="ascii") as f:
                kept = f.read()
        return self.h.answer({"op": "state"})["joined"], kept

    def to_hotspot(self):
        """Steps until the access point is up, past the wait for a saved or
        lost network."""
        self.nm.active_rows = [r for r in self.nm.active_rows if r[0] == self.h.hotspot_uuid]
        self.h.step()
        if self.h.state != "hotspot":
            self.clock.t += 121
            self.h.step()
        self.assertEqual(self.h.state, "hotspot")

    def switched_on(self):
        """The box after it was switched off and on, up to its access
        point."""
        self.nm.active_rows = []
        self.h = self.start()
        self.to_hotspot()

    def had_a_network(self):
        """The box had a network by itself and lost it."""
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.to_hotspot()

    def join(self, ends="connected", mark=True):
        """A join of the first network of the scan, up to its end:
        "connected", "refused" by the network, or "dropped" right after the
        connection came up. Returns its answer's had_network and the UUID of
        the profile it made."""
        real_up = self.nm.up
        tried = []

        def up(conn_uuid, wait):
            if conn_uuid == self.h.hotspot_uuid:
                return real_up(conn_uuid, wait)
            tried.append(conn_uuid)
            if ends == "refused":
                return False
            real_up(conn_uuid, wait)
            if ends == "dropped":
                self.nm.active_rows = []
            return True

        self.nm.up = up
        before = self.marks()
        try:
            a = self.h.answer({"op": "join", "id": self.h.networks[0]["id"], "password": "12345678", "mark": mark})
            self.assertTrue(a["accepted"])
            self.h.step()
        finally:
            self.nm.up = real_up
        self.assertEqual(self.h.state, "connected" if ends == "connected" else "hotspot")
        self.assertEqual(len(tried), 1)
        if ends != "connected":
            self.assertEqual(self.marks(), before)
        return a["had_network"], tried[0]

    def test_both_files_are_in_the_folder_that_stays(self):
        here = os.path.dirname(os.path.abspath(__file__))
        h = sh.Helper(self.nm, "PadForge-Setup-0001", None)
        self.assertEqual([os.path.dirname(h.had_network_file), os.path.dirname(h.joined_file)], [sh.STATE_DIR] * 2)
        self.assertEqual(os.path.dirname(sh.STATE_DIR), "/var/lib")
        with open(os.path.join(here, "padforge-embedded-setup.service"), encoding="utf-8") as f:
            self.assertIn("\nStateDirectory=%s\n" % os.path.basename(sh.STATE_DIR), f.read())

    def test_a_new_box_has_none(self):
        self.assertEqual(self.marks(), (None, None))
        self.to_hotspot()
        self.assertEqual(self.marks(), (None, None))

    def test_switched_on_with_no_network(self):
        self.to_hotspot()
        had, made = self.join()
        self.assertIs(had, False)
        self.assertEqual(self.marks(), (made, made + "\n"))
        self.assertEqual(str(uuid.UUID(made)), made)

    def test_a_join_that_does_not_ask_for_it(self):
        """The box is used on its setup network alone, and somebody near has
        it join a network of their own."""
        for mark in (None, False, 1, "true"):
            with self.subTest(mark):
                self.tearDown()
                self.setUp()
                self.to_hotspot()
                self.assertIs(self.join(mark=mark)[0], False)
                self.assertEqual(self.marks(), (None, None))

    def test_a_network_since_then(self):
        self.had_a_network()
        had, _ = self.join()
        self.assertIs(had, True)
        self.assertEqual(self.marks(), (None, None))

    def test_a_join_since_then(self):
        self.to_hotspot()
        _, made = self.join()
        self.to_hotspot()
        had, second = self.join()
        self.assertIs(had, True)
        self.assertNotEqual(made, second)
        self.assertEqual(self.marks(), (made, made + "\n"))

    def test_a_join_that_failed_before_the_one_that_worked(self):
        for ends in ("refused", "dropped"):
            with self.subTest(ends):
                self.tearDown()
                self.setUp()
                self.to_hotspot()
                self.assertIs(self.join(ends)[0], False)
                self.assertEqual(self.h.answer({"op": "state"})["error"], "could not join")
                had, made = self.join()
                self.assertIs(had, False)
                self.assertEqual(self.marks(), (made, made + "\n"))

    def test_the_helper_restarted_in_between(self):
        self.to_hotspot()
        self.h = self.start()
        self.to_hotspot()
        had, made = self.join()
        self.assertIs(had, False)
        self.h = self.start()
        self.assertEqual(self.marks(), (made, made + "\n"))
        self.to_hotspot()
        self.assertIs(self.join()[0], True)
        self.assertEqual(self.marks(), (made, made + "\n"))

    def test_the_helper_restarted_after_a_network(self):
        self.had_a_network()
        self.h = self.start()
        self.to_hotspot()
        self.assertIs(self.join()[0], True)
        self.assertEqual(self.marks(), (None, None))

    def test_switched_on_again_a_join_leaves_none(self):
        self.to_hotspot()
        _, first = self.join()
        self.switched_on()
        self.assertEqual(self.marks(), (first, first + "\n"))
        self.join("refused")
        self.assertEqual(self.marks(), (first, first + "\n"))
        self.assertTrue(self.h.answer({"op": "state"})["saved"])
        _, second = self.join()
        self.assertNotEqual(first, second)
        self.assertEqual(self.marks(), (first, first + "\n"))

    def test_a_saved_network_leaves_none(self):
        """A power cut, after which the router needs longer than the box."""
        self.nm.saved = [("home", "Home")]
        self.nm.scan_list = [net("Stranger")]
        self.switched_on()
        for ends in ("refused", "dropped", "connected"):
            self.join(ends)
            self.assertEqual(self.marks(), (None, None))

    def test_a_box_on_a_cable_leaves_none(self):
        """The same power cut on a box that has only been on a cable, so it
        knows no Wi-Fi network."""
        self.nm.active_rows = [("wired", "802-3-ethernet", "activated")]
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.nm.scan_list = [net("Stranger")]
        self.switched_on()
        self.assertIs(self.h.answer({"op": "state"})["saved"], False)
        for ends in ("refused", "dropped", "connected"):
            self.assertIs(self.join(ends)[0], True)
            self.assertEqual(self.marks(), (None, None))

    def test_a_saved_network_and_a_join_on_the_display_before_the_setup_network(self):
        self.nm.saved = [("home", "Home")]
        self.h.step()
        self.assertEqual(self.h.state, "connecting")
        self.h.answer({"op": "scan"})
        self.h.step()
        a = self.h.answer({"op": "join", "id": self.h.networks[0]["id"], "password": "12345678", "leave": True})
        self.assertTrue(a["accepted"])
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual(self.marks(), (None, None))

    def test_a_saved_network_that_comes_back_leaves_none(self):
        self.nm.saved = [("home", "Home")]
        self.to_hotspot()
        self.clock.t += 181
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertEqual(self.marks(), (None, None))

    def test_a_connection_during_the_join_changes_nothing(self):
        self.to_hotspot()
        a = self.h.answer({"op": "join", "id": self.h.networks[0]["id"], "password": "12345678", "mark": True})
        self.assertIs(a["had_network"], False)
        with self.h.lock:
            self.h.had_network = True
        self.h.step()
        self.assertEqual(self.h.state, "connected")
        self.assertIsNotNone(self.marks()[0])

    def test_a_file_with_anything_else_is_none(self):
        os.makedirs(os.path.dirname(self.mark))
        for held in (b"", b"joined\n", bytes(range(256))):
            with self.subTest(held[:8]):
                with open(self.mark, "wb") as f:
                    f.write(held)
                self.h = self.start()
                self.assertIsNone(self.h.answer({"op": "state"})["joined"])

    def test_a_mark_that_cannot_be_written_stands_in_the_answer(self):
        with open(os.path.dirname(self.mark), "w", encoding="ascii"):
            pass
        self.to_hotspot()
        lines = []
        real_log, sh.log = sh.log, lines.append
        try:
            _, made = self.join()
        finally:
            sh.log = real_log
        self.assertEqual(self.marks(), (made, None))
        self.assertEqual(len([m for m in lines if m.startswith("could not record")]), 1)


class Pace(HelperCase):
    """How often a box on its network asks NetworkManager. Each question is a
    process of nmcli."""

    def setUp(self):
        super().setUp()
        self.asked = []
        self.rows = "home:802-11-wireless:activated\n"

        def run(args, timeout=90, errors=False):
            self.asked.append(self.clock.t)
            if "--active" in args:
                return 0, self.rows
            return 0, "Home\n" if args[-1] == "home" else "Shed\n" if args[-1] == "shed" else ""

        self.h.nm = sh.Nm(run)

    def seconds(self, n):
        """The helper's loop for that long, with the questions it asked."""
        before = len(self.asked)
        for _ in range(n // 2):
            self.h.step()
            self.clock.t += 2
        return len(self.asked) - before

    def answer(self):
        a = self.h.answer({"op": "state"})
        return a["state"], a["network"]

    def test_on_a_network(self):
        self.seconds(10)
        self.assertEqual(self.answer(), ("connected", "Home"))
        self.assertLessEqual(self.seconds(60), 5)
        self.assertLessEqual(self.seconds(3600), 240)

    def test_a_network_lost(self):
        self.seconds(20)
        self.rows = ""
        lost = self.clock.t
        self.seconds(16)
        self.assertEqual(self.answer(), ("connecting", None))
        # From here on it looks at every step again.
        self.assertGreaterEqual(self.seconds(20), 10)
        while self.h.state != "hotspot":
            self.seconds(2)
        self.assertLessEqual(self.clock.t - lost, sh.LOST_S + 20)

    def test_another_network(self):
        self.seconds(20)
        self.rows = "shed:802-11-wireless:activated\n"
        self.seconds(16)
        self.assertEqual(self.answer(), ("connected", "Shed"))

    def test_the_name_of_a_network_that_came_back(self):
        self.h.step()
        self.h._set("connecting")
        self.rows = "shed:802-11-wireless:activated\n"
        self.h._set("connected")
        self.seconds(2)
        self.assertEqual(self.answer(), ("connected", "Shed"))

    def test_a_scan_and_a_join_do_not_wait(self):
        self.seconds(20)
        self.h.answer({"op": "scan"})
        self.assertTrue(self.h.answer({"op": "state"})["scanning"])
        self.h.step()
        self.assertFalse(self.h.answer({"op": "state"})["scanning"])
        self.h.networks_from([net("Shed")])
        self.assertTrue(self.h.answer({"op": "join", "id": self.h.networks[0]["id"], "password": "12345678", "leave": True})["accepted"])
        self.h.step()
        self.assertIsNone(self.h.join_request)


class HungChip(HelperCase):
    """The Wi-Fi chip that stops answering."""

    def setUp(self):
        super().setUp()
        self.kernel = self.nm.kernel = self.h.kernel = FakeKernel()
        self.nm.active_rows = [("home", "802-11-wireless", "activated")]
        self.clock.t = 7200.0
        self.h.step()

    def steps(self, seconds):
        for _ in range(seconds // 5):
            self.clock.t += 5
            self.h.step()

    def needs(self):
        return self.h.answer({"op": "state"})["needs_restart"]

    def hang(self):
        """The chip hangs, and somebody else's question to it fails first."""
        self.kernel.hangs = True
        self.kernel.asked()

    def test_a_chip_that_answers_is_asked_nothing(self):
        self.steps(3600)
        self.assertNotIn(("stations",), self.nm.calls)
        self.assertFalse(self.needs())
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": False})
        self.steps(10)
        self.assertNotIn(("restart_box",), self.nm.calls)

    def test_a_question_that_failed_once_is_asked_again(self):
        self.kernel.lines = 1
        self.steps(5)
        self.assertEqual(self.nm.calls.count(("stations",)), 1)
        self.assertIsNone(self.h.unanswered_since)
        self.steps(600)
        self.assertEqual(self.nm.calls.count(("stations",)), 1)
        self.assertFalse(self.needs())

    def test_a_chip_that_hangs_for_a_minute(self):
        self.hang()
        self.steps(60)
        self.assertFalse(self.needs())
        self.steps(5)
        self.assertTrue(self.needs())
        self.steps(3600)
        self.assertTrue(self.needs())
        self.assertNotIn(("restart_box",), self.nm.calls)
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": True})
        self.steps(5)
        self.assertEqual(self.nm.calls.count(("restart_box",)), 1)

    def test_a_chip_that_answers_again(self):
        self.hang()
        self.steps(120)
        self.assertTrue(self.needs())
        self.kernel.hangs = False
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": True})
        self.steps(5)
        self.assertFalse(self.needs())
        self.hang()
        self.steps(300)
        self.assertTrue(self.needs())
        self.assertNotIn(("restart_box",), self.nm.calls)

    def test_an_order_that_waited_too_long_counts_no_more(self):
        self.hang()
        self.steps(120)
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": True})
        self.clock.t += 116
        self.h.step()
        self.steps(60)
        self.assertNotIn(("restart_box",), self.nm.calls)
        self.assertTrue(self.needs())
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": True})
        self.steps(5)
        self.assertEqual(self.nm.calls.count(("restart_box",)), 1)

    def started_again(self, after):
        """The box as it is that long after another start."""
        self.clock.t = after
        self.kernel.hangs, self.kernel.lines = False, 0
        self.h = self.start()
        self.h.kernel = self.kernel
        self.h.step()

    def test_each_restart_in_a_row_doubles_the_wait(self):
        for count, wait in enumerate((1800, 3600, 7200)):
            self.started_again(60.0)
            self.assertEqual(self.h.restarts, count)
            self.hang()
            self.steps(wait - 65)
            self.assertFalse(self.needs(), wait)
            self.steps(5)
            self.assertTrue(self.needs(), wait)
            self.h.answer({"op": "restart"})
            self.steps(5)
        self.assertEqual(self.nm.calls.count(("restart_box",)), 3)
        self.started_again(60.0)
        self.steps(86400)
        self.assertEqual(self.h.restarts, 0)
        self.started_again(60.0)
        self.assertEqual(self.h.restarts, 0)

    def test_a_restart_that_is_refused_is_tried_again(self):
        self.nm.restart_ok = False
        self.hang()
        self.steps(120)
        self.h.answer({"op": "restart"})
        self.steps(15)
        self.assertEqual(self.nm.calls.count(("restart_box",)), 3)

    def test_a_box_on_a_cable_keeps_running(self):
        self.nm.active_rows.append(("cable", "802-3-ethernet", "activated"))
        self.hang()
        self.steps(600)
        self.assertFalse(self.needs())
        self.assertEqual(self.h.answer({"op": "restart"}), {"accepted": False})
        self.nm.active_rows.pop()
        self.steps(5)
        self.assertTrue(self.needs())

    def test_a_box_just_switched_on_waits(self):
        self.clock.t = 100.0
        self.hang()
        self.steps(1695)
        self.assertFalse(self.needs())
        self.steps(5)
        self.assertTrue(self.needs())

    def test_the_setup_access_point_hangs_too(self):
        self.nm.active_rows = []
        self.steps(125)
        self.assertEqual(self.h.state, "hotspot")
        self.hang()
        self.steps(65)
        self.assertTrue(self.needs())

    def test_the_kernels_lines(self):
        for line, says in (
                (b"3,2101,4951804412,-;ieee80211 phy0: brcmf_proto_bcdc_query_dcmd: brcmf_proto_bcdc_msg failed "
                 b"w/status -110\n SUBSYSTEM=ieee80211\n DEVICE=+ieee80211:phy0\n", True),
                (b"3,2102,4951804431,-;ieee80211 phy0: brcmf_cfg80211_dump_station: BRCMF_C_GET_ASSOCLIST failed, "
                 b"err=-110\n", True),
                (b"3,2100,4951290022,-;brcmfmac: mmc_submit_one: CMD53 sg block write failed -110\n", True),
                (b"3,2100,4951290022,-;brcmfmac: brcmf_sdio_bus_rxctl: resumed on timeout\n", False),
                (b"3,900,80992000000,-;ieee80211 phy0: brcmf_psm_watchdog_notify: PSM's watchdog has fired!\n", False),
                (b"3,901,80992000000,-;brcmfmac: brcmf_sdio_checkdied: failed -1100\n", False),
                (b"3,902,80992000000,-;mmc0: tried to HW reset card, got error -110\n", False)):
            with self.subTest(line):
                self.assertEqual(sh.UNANSWERED.search(line) is not None, says)

    @unittest.skipUnless(os.path.exists("/dev/kmsg") and hasattr(os, "geteuid") and os.geteuid() == 0,
                         "writes to the kernel's log")
    def test_the_kernels_own_log(self):
        log = sh.KernelLog()
        self.assertEqual(log.unanswered(), 0)
        # The kernel keeps a line without its end back, since more of it could
        # come. The driver's lines have theirs.
        with open("/dev/kmsg", "wb", buffering=0) as f:
            f.write(b"<7>test: brcmf_test: nothing failed\n")
            f.write(b"<7>test: brcmf_test: failed, err=-110\n")
            f.write(b"<7>test: brcmf_test: failed w/status -110\n")
        self.assertEqual(log.unanswered(), 2)
        self.assertEqual(log.unanswered(), 0)

    def test_no_log_to_read(self):
        if not hasattr(os, "O_NONBLOCK"):
            self.skipTest("Windows cannot open a file this way")
        self.assertEqual(sh.KernelLog("/nonexistent/kmsg").unanswered(), 0)


class Settings(unittest.TestCase):
    def test_defaults_and_number_kept(self):
        with tempfile.TemporaryDirectory() as d:
            n1, p1 = sh.load_settings(os.path.join(d, "missing.json"), d)
            n2, p2 = sh.load_settings(os.path.join(d, "missing.json"), d)
            self.assertRegex(n1, r"^PadForge-Setup-\d{4}$")
            self.assertEqual(n1, n2)
            self.assertIsNone(p1)

    def test_a_kept_number_and_its_own_name_left_out(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "number"), "w", encoding="ascii") as f:
                f.write("0427\n")
            name, _ = sh.load_settings(os.path.join(d, "missing.json"), d)
            self.assertEqual(name, "PadForge-Setup-0427")
            self.assertLessEqual(len(name.encode("utf-8")), 32)
            with open(os.path.join(d, "number"), encoding="ascii") as f:
                self.assertEqual(f.read(), "0427\n")
            rows = [name.encode("utf-8").hex().upper() + ":100::Infra", b"Home".hex().upper() + ":60:WPA2:Infra"]
            nm = sh.Nm(lambda args, **kw: (0, "\n".join(rows) + "\n"))
            h = sh.Helper(nm, name, None, had_network_file=os.path.join(d, "had-network"),
                          joined_file=os.path.join(d, "joined"))
            h.networks_from(nm.scan(h.name_raw)[0])
            self.assertEqual([n["ssid"] for n in h.answer({"op": "networks"})["networks"]], ["Home"])
            others = nm.scan(b"PadForge-Setup-9999")[0]
            self.assertEqual([n["ssid"] for n in others], [name, "Home"])

    def test_settings_file(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "setup.json")
            with open(p, "w", encoding="utf-8") as f:
                f.write('{"name": "Living room box", "password": "short"}')
            n, pw = sh.load_settings(p, d)
            self.assertEqual(n, "Living room box")
            self.assertIsNone(pw)
            with open(p, "w", encoding="utf-8") as f:
                f.write('{"password": "long enough"}')
            n, pw = sh.load_settings(p, d)
            self.assertRegex(n, r"^PadForge-Setup-\d{4}$")
            self.assertEqual(pw, "long enough")
            # A key or a password that a join would take, but that a phone
            # joining the setup network would have to type.
            for refused in ("0123456789abcdef" * 4, "caf" + chr(0xE9) + "-password", "x" * 64):
                with open(p, "w", encoding="utf-8") as f:
                    json.dump({"password": refused}, f)
                n, pw = sh.load_settings(p, d)
                self.assertIsNone(pw)
                self.assertTrue(sh.valid_password("sae", refused))


if __name__ == "__main__":
    unittest.main()
