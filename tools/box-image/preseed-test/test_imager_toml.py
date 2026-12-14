#!/usr/bin/env python3
"""Checks imager_toml.py against Imager's own tests of the generator it ports.

Each case repeats the settings and the assertions of a TEST_CASE named in
src/test/customization_generator_test.cpp at rpi-imager 3f3cf66. The
[connect] and [interfaces] cases are left out with the sections the port
leaves out.

    python3 test_imager_toml.py
"""
import base64
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import imager_toml  # noqa: E402


def gen(settings, ssh=False):
    s = dict(settings)
    if ssh:
        s["sshEnabled"] = True
    return imager_toml.generate(s).decode("utf-8")


class ImagerToml(unittest.TestCase):
    def test_empty_settings_produce_no_file(self):
        self.assertEqual(gen({}), "")

    def test_config_version_and_system(self):
        s = gen({"hostname": "cm5-jig"})
        self.assertIn('config_version = "1.0"', s)
        self.assertIn("[system]", s)
        self.assertIn('hostname = "cm5-jig"', s)
        self.assertFalse(s.endswith("\n\n"))

    def test_user_marks_prehashed_password_encrypted(self):
        s = gen({"sshUserName": "jig", "sshUserPassword": "$5$abc$def", "passwordlessSudo": True})
        for part in ("[user]", 'name = "jig"', 'password = "$5$abc$def"', "password_encrypted = true",
                     'groups = ["sudo"]', "passwordless_sudo = true"):
            self.assertIn(part, s)

    def test_user_without_password_omits_password_keys(self):
        s = gen({"sshUserName": "jig"})
        self.assertIn('name = "jig"', s)
        self.assertNotIn("password =", s)
        self.assertNotIn("passwordless_sudo", s)
        self.assertIn('groups = ["sudo"]', s)

    def test_escapes_a_double_quote(self):
        s = gen({"hostname": 'the"pi', "sshUserName": "jig", "sshUserPassword": 'pa"ss'})
        self.assertIn('hostname = "the\\"pi"', s)
        self.assertIn('password = "pa\\"ss"', s)

    def test_escapes_a_backslash(self):
        s = gen({"hostname": "the\\pi", "sshUserName": "jig", "sshUserPassword": "pa\\ss"})
        self.assertIn('hostname = "the\\\\pi"', s)
        self.assertIn('password = "pa\\\\ss"', s)

    def test_escapes_a_wifi_passphrase_carrying_both(self):
        s = gen({"wifiSSID": 'home"net', "wifiPassword": 'a"b\\c', "wifiCountry": "GB"})
        self.assertIn('ssid = "home\\"net"', s)
        self.assertIn('a\\"b\\\\c', s)

    def test_ssh_is_gated_on_ssh_enabled(self):
        settings = {"sshAuthorizedKeys": "ssh-ed25519 AAAAKEY user@host"}
        self.assertEqual(gen(settings), "")
        on = gen(settings, ssh=True)
        for part in ("[ssh]", "enabled = true", "password_authentication = false",
                     "authorized_keys = [", '  "ssh-ed25519 AAAAKEY user@host",', "]"):
            self.assertIn(part, on)

    def test_ssh_multiple_keys_and_password_auth(self):
        s = gen({"sshPasswordAuth": True, "sshAuthorizedKeys": "ssh-rsa KEY1 a@b\nssh-ed25519 KEY2 c@d"}, ssh=True)
        self.assertIn("password_authentication = true", s)
        self.assertIn('"ssh-rsa KEY1 a@b",', s)
        self.assertIn('"ssh-ed25519 KEY2 c@d",', s)

    def test_wlan_carries_the_passphrase(self):
        s = gen({"wifiSSID": "MyNet", "wifiPassword": "correct horse", "recommendedWifiCountry": "GB"})
        for part in ("[wlan]", 'ssid = "MyNet"', 'password = "correct horse"', 'country = "GB"', "hidden = false"):
            self.assertIn(part, s)
        self.assertNotIn("password_encrypted", s)
        self.assertNotIn("key_mgmt", s)

    def test_open_network_emits_no_password(self):
        s = gen({"wifiSSID": "OpenNet", "wifiMode": "open", "wifiPassword": "stalevalue"})
        self.assertIn('ssid = "OpenNet"', s)
        self.assertNotIn("password =", s)
        self.assertNotIn("password_encrypted", s)

    def test_non_utf8_ssid_is_hex(self):
        s = gen({"wifiSsidOctetsBase64": base64.b64encode(bytes.fromhex("fffe4142")).decode("ascii")})
        self.assertIn('ssid_hex = "fffe4142"', s)
        self.assertNotIn("ssid =", s)

    def test_utf8_ssid_uses_ssid(self):
        s = gen({"wifiSSID": "PlainNet"})
        self.assertIn('ssid = "PlainNet"', s)
        self.assertNotIn("ssid_hex", s)

    def test_hidden_network_flag(self):
        self.assertIn("hidden = true", gen({"wifiSSID": "HiddenNet", "wifiHidden": True}))

    def test_locale(self):
        s = gen({"timezone": "Europe/London", "keyboard": "gb"})
        for part in ("[locale]", 'keymap = "gb"', 'timezone = "Europe/London"'):
            self.assertIn(part, s)

    def test_disabled_serial_is_omitted(self):
        self.assertEqual(gen({"enableSerial": "Disabled"}), "")

    def test_escapes_basic_strings(self):
        self.assertIn('ssid = "My\\"Weird\\\\Net"', gen({"wifiSSID": 'My"Weird\\Net'}))

    def test_combined_config_orders_sections(self):
        s = gen({"hostname": "cm5-jig", "sshUserName": "jig", "sshUserPassword": "$y$hash",
                 "sshPasswordAuth": False, "wifiSSID": "Net", "wifiPassword": "netpassphrase",
                 "timezone": "Europe/London"}, ssh=True)
        self.assertTrue(s.startswith('config_version = "1.0"'))
        order = [s.index(h) for h in ("[system]", "[user]", "[ssh]", "[wlan]", "[locale]")]
        self.assertEqual(order, sorted(order))


if __name__ == "__main__":
    unittest.main()
