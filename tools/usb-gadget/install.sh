#!/bin/sh
# Installs the test gamepad service and turns on the USB-C port's device mode.
# Run with sudo from the folder that holds these files. Takes effect after a reboot.
# The boot configuration is copied to config.txt.before-test-pad before its one change.
set -e
D=/usr/local/lib/test-pad
mkdir -p "$D"
install -m 0644 gadget-setup.py "$D/"
install -m 0755 run.sh "$D/"
gcc -std=c11 -O2 -Wall -Wextra -o "$D/test-pad" test-pad.c
install -m 0644 test-pad.service /etc/systemd/system/
[ -f /etc/default/test-pad ] || install -m 0644 test-pad.default /etc/default/test-pad
C=/boot/firmware/config.txt
if ! grep -q '^dtoverlay=dwc2,dr_mode=peripheral' "$C"; then
    cp "$C" "$C.before-test-pad"
    printf '\n[all]\n# USB-C port as a USB device, for the test gamepad\ndtoverlay=dwc2,dr_mode=peripheral\n' >> "$C"
fi
systemctl daemon-reload
systemctl enable test-pad.service
echo "installed, reboot to turn on the device port"
