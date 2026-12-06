#!/bin/sh
# Runs usbip-gadget on the board's USB controller until it exits. Raw Gadget
# takes the controller only while no other gadget holds it, so the test pad's
# service stops first and stays stopped: the bridge program brings the gadget
# up again for each identity. The board's kernel has no Raw Gadget
# (CONFIG_USB_RAW_GADGET is not set), so the module built from the Raw Gadget
# repository in ~/build/raw-gadget is loaded here when /dev/raw-gadget is
# missing. Run with sudo.
# Usage: gadget-run.sh LOGFILE SOCKET [usbip-gadget options]
# SOCKET is the identity's USB/IP socket (BoxBridge identity). A LOGFILE
# of - sends the output to standard output, where the box reads it.
# Stop it with: sudo pkill -TERM -x usbip-gadget
L=${1:?log file, or -}
S=${2:?socket}
shift 2
G=${GADGET_BUILD:-build}/usbip-gadget
M=${GADGET_BUILD:-build}/raw-gadget/raw_gadget.ko
run() {
    echo "gadget-run: $S, uptime $(cut -d' ' -f1 /proc/uptime)"
    systemctl stop test-pad.service
    if [ -e /dev/raw-gadget ] || insmod "$M"; then
        U=$(ls /sys/class/udc)
        echo "gadget-run: controller $U"
        "$G" "$U" "$S" "$@"
        echo "gadget-run: usbip-gadget exited with status $?"
    else
        echo "gadget-run: loading $M failed"
    fi
}
if [ "$L" = "-" ]; then
    run "$@" 2>&1
else
    mkdir -p "$(dirname "$L")"
    run "$@" >> "$L" 2>&1
fi
