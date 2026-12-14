#!/bin/sh
# Tests where padforge-embedded-resize.service runs in the boot order, on a
# test board whose root is already grown. Run as root on the board:
#
#   resize-order-test.sh prepare UNIT
#   systemctl reboot
#   resize-order-test.sh check      after the board is back and fstrim is done
#   resize-order-test.sh clean      at the end
#
# prepare installs and enables UNIT, the image layer's unit, puts the word
# resize on cmdline.txt and gives systemd-growfs-root.service a drop-in that
# sleeps 20 seconds first, so anything that waits for the grow starts late.
# The board's own initramfs ignores the word. check prints the units' start
# and finish times on the monotonic clock, as systemd recorded them, and
# whether the word came off and the unit disabled itself. clean undoes
# prepare.
set -eu
fw=/boot/firmware
u=padforge-embedded-resize.service
d=/etc/systemd/system/systemd-growfs-root.service.d
yn() { if "$@"; then echo yes; else echo no; fi; }
has_word() { grep -qE "(^| )resize( |$)" "$1"; }
mono() { v=$(systemctl show -p "$2" --value "$1"); awk -v v="$v" 'BEGIN { printf "%.2f", v / 1000000 }'; }
case ${1:-} in
prepare)
    [ ! -e /usr/lib/systemd/system/$u ] || { echo "the unit is already installed"; exit 1; }
    install -m 0644 "$2" /usr/lib/systemd/system/$u
    mkdir -p "$d"
    printf '[Service]\nExecStartPre=/bin/sleep 20\n' > "$d/zz-order-test.conf"
    systemctl daemon-reload
    systemctl enable $u
    echo "verify:"
    systemd-analyze verify /usr/lib/systemd/system/$u 2>&1 || echo "verify exit $?"
    has_word "$fw/cmdline.txt" || sed -i 's/$/ resize/' "$fw/cmdline.txt"
    sync --file-system "$fw/cmdline.txt"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "unit after: $(systemctl show -p After --value $u)"
    echo "unit before: $(systemctl show -p Before --value $u)"
    echo "prepared"
    ;;
check)
    echo "this boot's command line has resize: $(yn grep -qE "(^| )resize( |$)" /proc/cmdline)"
    for s in systemd-growfs-root.service $u NetworkManager.service fstrim.service; do
        echo "$s: result $(systemctl show -p Result --value "$s"), started $(mono "$s" InactiveExitTimestampMonotonic) s, active $(mono "$s" ActiveEnterTimestampMonotonic) s"
    done
    echo "rpi-preseed.service: condition $(systemctl show -p ConditionResult --value rpi-preseed.service), checked at $(mono rpi-preseed.service ConditionTimestampMonotonic) s"
    echo "graphical.target reached at $(mono graphical.target ActiveEnterTimestampMonotonic) s"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "unit enabled: $(systemctl is-enabled $u 2>/dev/null || true)"
    echo "ordering cycles in this boot's journal: $(journalctl -b -q | grep -c -i 'ordering cycle' || true)"
    echo "failed units: $(systemctl --failed --no-legend | wc -l)"
    systemd-analyze time | head -1
    ;;
clean)
    rm -f "$d/zz-order-test.conf"
    rmdir "$d" 2>/dev/null || true
    systemctl disable $u 2>/dev/null || true
    rm -f /usr/lib/systemd/system/$u
    systemctl daemon-reload
    if has_word "$fw/cmdline.txt"; then sed -i 's/ resize//g' "$fw/cmdline.txt"; fi
    sync --file-system "$fw/cmdline.txt"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "unit present: $(yn test -e /usr/lib/systemd/system/$u)"
    echo "growfs drop-in present: $(yn test -e "$d/zz-order-test.conf")"
    echo "cleaned"
    ;;
*)
    echo "usage: resize-order-test.sh prepare UNIT | check | clean"
    exit 2
    ;;
esac
