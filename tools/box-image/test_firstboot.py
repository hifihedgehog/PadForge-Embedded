#!/usr/bin/env python3
"""Runs the two scripts of the image's first start, hostname and sshswitch,
over a folder that stands in for the card.

    python3 test_firstboot.py

It runs on Linux as any user. The scripts' own paths are pointed into the
folder, and hostname, systemctl, sync and rm are stand-ins that write down
their calls. rm still removes.
"""
import os
import pathlib
import subprocess
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parent / "layer/padforge-embedded-firstboot.d/customize.overlay/usr/lib/padforge-embedded-firstboot"
IMAGE = "padforge-embedded"
HOSTS = "127.0.0.1\tlocalhost\n127.0.1.1\t%s\n"


class Card(unittest.TestCase):
    def setUp(self):
        held = tempfile.TemporaryDirectory(prefix="firstboot-")
        self.addCleanup(held.cleanup)
        self.root = pathlib.Path(held.name)
        for tool in "hostname", "systemctl", "sync", "rm":
            self.tool(tool)

    def tool(self, name, before="", after=""):
        """Puts a stand-in in name's place that runs before and after around
        the work. That is the real tool's for those that change files."""
        real = '/bin/%s "$@"' % name if name in ("rm", "mv", "sed") else ":"
        self.put("bin/" + name, '#!/bin/sh\necho "%s $*" >> %s/calls\n%s\n%s\n%s\n' % (name, self.root, before, real, after))
        (self.root / "bin" / name).chmod(0o755)

    def put(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text)

    def text(self, path):
        return (self.root / path).read_text()

    def start(self, script):
        """Runs the script and gives its calls as the words before the path."""
        text = (SCRIPTS / script).read_text(encoding="utf-8")
        for path in "/etc/", "/usr/lib/padforge-embedded-firstboot/", "/var/lib/", "/proc/device-tree/", "/boot/firmware":
            text = text.replace(path, str(self.root) + path)
        self.put("run", text)
        (self.root / "calls").write_text("")
        self.code = subprocess.run(["sh", str(self.root / "run")], env={"PATH": "%s/bin:%s" % (self.root, os.environ["PATH"])}).returncode
        return [c.replace(str(self.root), "") for c in self.text("calls").splitlines()]


class Hostname(Card):
    def card(self, name, hosts=None, report=None):
        self.put("usr/lib/padforge-embedded-firstboot/image-hostname", IMAGE + "\n")
        self.put("proc/device-tree/serial-number", "10000000ABCD1234\0")
        self.put("etc/hostname", name + "\n")
        self.put("etc/hosts", HOSTS % (hosts or name))
        if report is not None:
            # As report_key in rpi-preseed's src/lib/log.sh writes it.
            self.put("var/lib/rpi-preseed/report.keys.tab", "".join("\x1f".join(r) + "\n" for r in report))

    def names(self):
        self.start("hostname")
        self.assertEqual(0, self.code)
        return self.text("etc/hostname").strip(), self.text("etc/hosts")

    def test_a_card_without_a_name_gets_its_own(self):
        want = IMAGE + "-1234", HOSTS % (IMAGE + "-1234")
        for report in None, [], [("user.name", "applied", "fallback")], [("system.hostname", "skipped", "empty")]:
            self.card(IMAGE, report=report)
            self.assertEqual(want, self.names())
            self.assertEqual(want, self.names(), "a second start")

    def test_a_name_given_in_imager_stays(self):
        for name in "attic", IMAGE:
            self.card(name, report=[("system.hostname", "applied", "fallback"), ("wlan.ssid", "applied", "nm")])
            self.assertEqual((name, HOSTS % name), self.names())

    def test_a_cut_between_the_two_files_is_made_good_at_the_next_start(self):
        for tool in "mv", "sed":
            for when in "before", "after":
                with self.subTest(tool=tool, when=when):
                    self.card(IMAGE)
                    self.tool(tool, **{when: "kill -9 $PPID; exit"})
                    self.start("hostname")
                    self.assertNotEqual(0, self.code)
                    self.tool(tool)
                    self.assertEqual((IMAGE + "-1234", HOSTS % (IMAGE + "-1234")), self.names())


class SshSwitch(Card):
    ENABLE, SYNC = "systemctl enable --now --no-block ssh", "sync -f /etc/systemd/system"

    def test_the_file_goes_once_the_link_is_on_the_card(self):
        self.put("boot/firmware/ssh", "")
        self.put("boot/firmware/ssh.txt", "")
        self.assertEqual([self.ENABLE, self.SYNC, "rm -f /boot/firmware/ssh /boot/firmware/ssh.txt"], self.start("sshswitch"))
        self.assertEqual([], list((self.root / "boot/firmware").iterdir()))

    def test_without_a_file_ssh_stays_off(self):
        self.put("boot/firmware/config.txt", "")
        self.assertEqual([], self.start("sshswitch"))
        self.assertEqual(0, self.code)

    def test_what_fails_is_tried_again_at_the_next_start(self):
        self.put("boot/firmware/ssh.txt", "")
        for tool in "systemctl", "sync":
            self.tool(tool, "exit 1")
            self.start("sshswitch")
            self.assertTrue((self.root / "boot/firmware/ssh.txt").exists())
            self.tool(tool)
        self.assertEqual("rm -f /boot/firmware/ssh.txt", self.start("sshswitch")[-1])


if __name__ == "__main__":
    unittest.main()
