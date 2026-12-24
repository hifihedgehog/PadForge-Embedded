#!/bin/sh
# What the board's own USB host sees on dummy_hcd's port: the device's IDs,
# speed and class, each interface's class and the driver bound to it, the
# input devices on that port with their event and force feedback bits, and
# the sound cards and MIDI nodes it made. IDs, classes, driver and device
# names only: no serial. Run with sudo.
for dev in /sys/devices/platform/dummy_hcd.0/usb*/[0-9]*-1; do
    [ -e "$dev/idVendor" ] || continue
    echo "device $(cat "$dev/idVendor"):$(cat "$dev/idProduct") speed $(cat "$dev/speed") class $(cat "$dev/bDeviceClass") configs $(cat "$dev/bNumConfigurations") product \"$(cat "$dev/product" 2>/dev/null)\""
    for i in "$dev"/*:*; do
        [ -e "$i/bInterfaceClass" ] || continue
        drv=$(readlink "$i/driver" 2>/dev/null)
        echo "  interface $(cat "$i/bInterfaceNumber") alt $(cat "$i/bAlternateSetting") class $(cat "$i/bInterfaceClass")/$(cat "$i/bInterfaceSubClass")/$(cat "$i/bInterfaceProtocol") endpoints $(cat "$i/bNumEndpoints") driver ${drv##*/}"
    done
done
awk 'BEGIN { RS = "" } /Sysfs=\/devices\/platform\/dummy_hcd/ {
    n = ""; ev = ""; ff = ""; h = ""
    split($0, l, "\n")
    for (k in l) {
        if (l[k] ~ /^N: /) n = substr(l[k], 4)
        if (l[k] ~ /^H: /) h = substr(l[k], 4)
        if (l[k] ~ /^B: EV=/) ev = substr(l[k], 4)
        if (l[k] ~ /^B: FF=/) ff = substr(l[k], 4)
    }
    print "  input " n " handlers " h " " ev (ff != "" ? " " ff : "")
}' /proc/bus/input/devices
grep -A1 "dummy_hcd" /proc/asound/cards 2>/dev/null | sed 's/^/  sound /'
ls /dev/snd 2>/dev/null | grep -c midi | sed 's/^/  midi nodes /'
