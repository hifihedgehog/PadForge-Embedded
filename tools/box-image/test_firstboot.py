#!/usr/bin/env python3
"""Runs the scripts of the image's first start, hostname, sshswitch and
usbport, over a folder that stands in for the card. usbport runs the
installer's bootloader-settings, which is checked with it.

    python3 test_firstboot.py

It runs on Linux as any user. The scripts' own paths are pointed into the
folder, and hostname, systemctl, sync, rm and Raspberry Pi's bootloader tools
are stand-ins that write down their calls. rm still removes.
"""
import os
import pathlib
import re
import subprocess
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parent / "layer/padforge-embedded-firstboot.d/customize.overlay/usr/lib/padforge-embedded-firstboot"
SETTINGS = pathlib.Path(__file__).resolve().parents[1] / "box-install/bootloader-settings"
PATHS = ("/etc/", "/usr/lib/padforge-embedded-firstboot/", "/usr/lib/padforge-embedded/", "/var/lib/", "/proc/device-tree/",
         "/boot/firmware", "/run/")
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

    def script(self, path, source):
        """Puts a script into the folder with its own paths pointed there."""
        text = source.read_text(encoding="utf-8")
        self.put(path, re.sub("|".join(map(re.escape, PATHS)), lambda m: str(self.root) + m.group(), text))
        (self.root / path).chmod(0o755)

    def start(self, script, *words):
        """Runs the script and gives its calls as the words before the path."""
        self.script("script", script if isinstance(script, pathlib.Path) else SCRIPTS / script)
        (self.root / "calls").write_text("")
        self.code = subprocess.run(["sh", str(self.root / "script"), *words], env={"PATH": "%s/bin:%s" % (self.root, os.environ["PATH"])}).returncode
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


class UsbPort(Card):
    """The bootloader of a board is its build time. September 23, 2026 is
    the first whose USB-C port every computer takes."""
    FIRST, MAY_2025, LAST_OLD, FIXED = 1695896697, 1746713597, 1790165382, 1790165383
    OWN = "[all]\nBOOT_UART=1\nBOOT_ORDER=0xf461\n"
    OFF = "NET_INSTALL_ENABLED=0\n"
    WAIT = ["systemctl start padforge-embedded-bootloader.service"] + [
        "systemctl --quiet is-enabled %s.service" % u for u in ("rpi-preseed", "padforge-embedded-hostname", "padforge-embedded-resize")]
    DISABLE, RESTART = "systemctl disable padforge-embedded-usbport.service", ["sync ", "systemctl reboot"]

    def board(self, chip, built, settings=OWN):
        """A card's first start on a board."""
        self.put("proc/device-tree/compatible", "raspberrypi,some-board\0brcm,%s\0" % chip)
        self.put("proc/device-tree/chosen/bootloader/build-timestamp", "")
        (self.root / "proc/device-tree/chosen/bootloader/build-timestamp").write_bytes(built.to_bytes(4, "big"))
        self.put("settings", settings)
        self.newest(self.FIXED)
        self.script("usr/lib/padforge-embedded/bootloader-settings", SETTINGS)
        for left in "run/rpi-eeprom-update-pending", "var/lib/padforge-embedded-bootloader/done":
            (self.root / left).unlink(missing_ok=True)
        (self.root / "run").mkdir(exist_ok=True)
        (self.root / "var/lib/padforge-embedded-bootloader").mkdir(parents=True, exist_ok=True)
        self.tool("rpi-eeprom-update", "echo ROOT/newest.bin".replace("ROOT", str(self.root)))
        # The real one is in binutils, which not every computer has.
        self.tool("strings", 'cat "$1"')
        self.config()
        # The unit runs bootloader-settings once for each card.
        self.tool("systemctl", """case "$*" in
        "start padforge-embedded-bootloader.service")
            [ -e ROOT/var/lib/padforge-embedded-bootloader/done ] && exit 0
            ROOT/usr/lib/padforge-embedded/bootloader-settings > /dev/null || exit 1
            touch ROOT/var/lib/padforge-embedded-bootloader/done ;;
        *is-enabled*) grep -qxF "${3%.service}" ROOT/at-work; exit ;;
        esac""".replace("ROOT", str(self.root)))
        self.put("at-work", "")

    def newest(self, built):
        """The build time of the newest image in the package rpi-eeprom."""
        self.put("newest.bin", "BUILD_TIMESTAMP=%d\n" % built)

    def config(self, status=0):
        """rpi-eeprom-config, which lays an image out for the next start."""
        self.tool("rpi-eeprom-config", """[ $# -gt 0 ] || exec cat ROOT/settings
        [ STATUS = 0 ] || exit STATUS
        cp "$2" ROOT/settings
        echo "$RPI_EEPROM_IMMEDIATE_UPDATE" > ROOT/run/rpi-eeprom-update-pending""".replace("ROOT", str(self.root)).replace("STATUS", str(status)))

    def calls(self):
        return [c for c in self.start("usbport") if c.startswith(("systemctl", "sync"))]

    def test_an_old_bootloader_of_a_5_is_replaced_and_the_board_restarts_once(self):
        for built in self.FIRST, self.MAY_2025, self.LAST_OLD:
            for settings in self.OWN, self.OWN + self.OFF:
                with self.subTest(built=built, settings=settings):
                    self.board("bcm2712", built, settings)
                    self.assertEqual(self.WAIT + [self.DISABLE] + self.RESTART, self.calls())
                    self.assertEqual(0, self.code)
                    self.assertTrue(self.text("settings").startswith(self.OWN))
                    self.assertEqual(1, self.text("settings").count(self.OFF))
                    self.assertEqual("0\n", self.text("run/rpi-eeprom-update-pending"), "written by the running system")

    def test_a_newer_bootloader_and_every_other_board_start_on(self):
        for chip, built in ("bcm2712", self.FIXED), ("bcm2712", 0xFFFFFFFF), ("bcm2711", self.FIRST), ("bcm2711", self.FIXED):
            with self.subTest(chip=chip, built=built):
                self.board(chip, built)
                self.assertEqual([], self.start("usbport"))
                self.assertEqual(0, self.code)

    def test_a_board_that_does_not_tell_its_bootloader_starts_on(self):
        self.board("bcm2712", self.FIRST)
        (self.root / "proc/device-tree/chosen/bootloader/build-timestamp").unlink()
        self.assertEqual([], self.start("usbport"))

    def test_the_rest_of_the_first_start_is_waited_for(self):
        self.board("bcm2712", self.FIRST)
        self.put("at-work", "rpi-preseed\npadforge-embedded-resize\n")
        got = self.calls()
        for unit in "rpi-preseed", "padforge-embedded-resize":
            self.assertLess(got.index("systemctl start %s.service" % unit), got.index(self.DISABLE))
        self.assertNotIn("systemctl start padforge-embedded-hostname.service", got)

    def test_a_card_that_comes_from_another_board(self):
        self.board("bcm2712", self.MAY_2025)
        self.put("var/lib/padforge-embedded-bootloader/done", "")
        self.assertEqual(self.WAIT + [self.DISABLE] + self.RESTART, self.calls())
        self.assertIn(self.OFF, self.text("settings"))

    def test_nothing_to_restart_for_without_an_image(self):
        self.board("bcm2712", self.MAY_2025)
        self.config(status=1)
        self.assertEqual(self.WAIT + [self.DISABLE], self.calls())
        self.assertEqual(0, self.code)

    def test_an_image_that_does_not_help_the_port_is_not_laid_out(self):
        for newest in self.MAY_2025, self.LAST_OLD:
            for settings in self.OWN, self.OWN + self.OFF:
                with self.subTest(newest=newest, settings=settings):
                    self.board("bcm2712", self.FIRST, settings)
                    self.newest(newest)
                    got = self.start(SETTINGS)
                    self.assertNotEqual(0, self.code)
                    self.assertFalse(any(c.startswith("rpi-eeprom-config --apply") for c in got))
                    self.assertEqual(self.WAIT + [self.DISABLE], self.calls())
                    self.assertEqual((0, settings), (self.code, self.text("settings")))
                    self.assertFalse((self.root / "run/rpi-eeprom-update-pending").exists())
                    # The unit asks again at the next start, with a newer package.
                    self.newest(self.FIXED)
                    self.assertEqual(self.WAIT + [self.DISABLE] + self.RESTART, self.calls())

    def test_an_older_image_does_for_a_board_whose_port_works(self):
        for chip, built in ("bcm2711", self.FIRST), ("bcm2712", self.FIXED):
            with self.subTest(chip=chip):
                self.board(chip, built)
                self.newest(self.MAY_2025)
                self.start(SETTINGS)
                self.assertEqual(0, self.code)
                self.assertIn(self.OFF, self.text("settings"))

    def test_a_frozen_bootloader_stays_as_it_is(self):
        frozen = self.OWN + "FREEZE_VERSION=1\n"
        for chip, built in ("bcm2711", self.FIRST), ("bcm2712", self.MAY_2025):
            with self.subTest(chip=chip):
                self.board(chip, built, frozen)
                self.start(SETTINGS)
                self.assertEqual((0, frozen), (self.code, self.text("settings")))
        self.assertEqual(self.WAIT + [self.DISABLE], self.calls())
        self.assertEqual((0, frozen), (self.code, self.text("settings")))

    def test_the_settings_are_written_where_they_are_needed(self):
        for chip, built, settings, want in (
                ("bcm2711", self.FIRST, self.OWN, True), ("bcm2711", self.FIRST, self.OWN + self.OFF, False),
                ("bcm2712", self.FIXED, self.OWN, True), ("bcm2712", self.FIXED, self.OWN + self.OFF, False),
                ("bcm2712", self.LAST_OLD, self.OWN + self.OFF, True)):
            with self.subTest(chip=chip, built=built, settings=settings):
                self.board(chip, built, settings)
                got = self.start(SETTINGS)
                self.assertEqual(want, any(c.startswith("rpi-eeprom-config --apply") for c in got))
                self.assertIn(self.OFF, self.text("settings"))


if __name__ == "__main__":
    unittest.main()
