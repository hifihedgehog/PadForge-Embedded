#!/bin/sh
# Tests the first boot's root grow on a test board that runs an earlier box
# image, through the firmware's one-shot tryboot. Run as root on the board:
#
#   resize-tryboot.sh prepare DIR
#   systemctl reboot --reboot-argument='0 tryboot'
#   resize-tryboot.sh check         after the board is back
#   resize-tryboot.sh clean         at the end
#
# systemd 257 takes the firmware's argument as --reboot-argument
# (systemctl(1)) and refuses it as a second word.
#
# DIR holds the image layer's three files, renamed
# padforge-embedded-resize.hook (the initramfs hook),
# padforge-embedded-resize.premount (the premount script) and
# padforge-embedded-resize.service (the unit). prepare builds a test
# initramfs with them and leaves the board's own initramfs as it is. It writes
# tryboot.txt, a copy of config.txt that loads that initramfs and reads
# cmdline-test.txt, which is cmdline.txt with the word resize and panic=10
# added. With panic=10, a kernel or initramfs that cannot mount the root
# restarts after 10 seconds (the panic function in initramfs-tools'
# scripts/functions) instead of waiting for a key. It
# adds the word to cmdline.txt too, as the image ships it, so the unit's
# edit of that file is tested, and it installs and enables the unit. The
# firmware reads tryboot.txt for one boot only (Raspberry Pi's bootflow
# documentation, "Fail-safe OS updates"), so a power cycle after a hang
# boots the board's own config. Without the test initramfs the word does
# nothing, and the unit takes it off.
set -eu
fw=/boot/firmware
kver=$(uname -r)
yn() { if "$@"; then echo yes; else echo no; fi; }
quiet() { "$@" >/dev/null 2>&1; }
has_word() { grep -qE "(^| )resize( |$)" "$1"; }

case ${1:-} in
prepare)
    d=$(realpath -e "$2")
    for f in hooks/padforge-embedded-resize scripts/local-premount/padforge-embedded-resize; do
        [ ! -e "/etc/initramfs-tools/$f" ] || { echo "/etc/initramfs-tools/$f is already there"; exit 1; }
    done
    install -m 0755 "$d/padforge-embedded-resize.hook" /etc/initramfs-tools/hooks/padforge-embedded-resize
    install -m 0755 "$d/padforge-embedded-resize.premount" /etc/initramfs-tools/scripts/local-premount/padforge-embedded-resize
    rc=0
    mkinitramfs -o "$fw/initramfs-test" "$kver" || rc=$?
    rm -f /etc/initramfs-tools/hooks/padforge-embedded-resize /etc/initramfs-tools/scripts/local-premount/padforge-embedded-resize
    [ "$rc" -eq 0 ] || { echo "mkinitramfs: exit $rc"; exit 1; }
    t=$(mktemp -d)
    unmkinitramfs "$fw/initramfs-test" "$t"
    m=$t
    if [ -d "$t/main" ]; then m=$t/main; fi
    echo "test initramfs runs the script: $(yn grep -qxF '/scripts/local-premount/padforge-embedded-resize "$@"' "$m/scripts/local-premount/ORDER")"
    echo "test initramfs runs lsblk: $(yn quiet chroot "$m" /bin/lsblk --version)"
    echo "test initramfs runs parted: $(yn quiet chroot "$m" /bin/parted --version)"
    rm -rf "$t"
    install -m 0644 "$d/padforge-embedded-resize.service" /usr/lib/systemd/system/padforge-embedded-resize.service
    systemctl daemon-reload
    systemctl enable padforge-embedded-resize.service
    sed -e 's/^auto_initramfs=1$/auto_initramfs=0/' -e '/^initramfs /d' "$fw/config.txt" > "$fw/tryboot.txt"
    printf '[all]\ninitramfs initramfs-test followkernel\ncmdline=cmdline-test.txt\n' >> "$fw/tryboot.txt"
    has_word "$fw/cmdline.txt" || sed -i 's/$/ resize/' "$fw/cmdline.txt"
    sed 's/$/ panic=10/' "$fw/cmdline.txt" > "$fw/cmdline-test.txt"
    sync --file-system "$fw/cmdline.txt"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "prepared"
    ;;
check)
    dev=$(lsblk -no pkname /dev/disk/by-slot/system)
    part=$(lsblk -no kname /dev/disk/by-slot/system)
    start=$(cat "/sys/block/$dev/$part/start")
    size=$(cat "/sys/block/$dev/$part/size")
    last=$(( $(cat "/sys/block/$dev/size") - 1 ))
    echo "this boot's command line has resize: $(yn grep -qE "(^| )resize( |$)" /proc/cmdline)"
    echo "root partition ends at $((start + size - 1)), the card's last sector is $last"
    echo "root file system: $(df -B1 --output=size / | tail -1 | tr -d ' ') bytes"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "unit enabled: $(systemctl is-enabled padforge-embedded-resize.service 2>/dev/null || true)"
    for u in systemd-growfs-root.service padforge-embedded-resize.service fstrim.service; do
        echo "$u: $(systemctl show -p Result --value "$u"), active $(systemctl show -p ActiveState --value "$u")"
    done
    systemd-analyze time | head -1
    ;;
clean)
    rm -f "$fw/tryboot.txt" "$fw/cmdline-test.txt" "$fw/initramfs-test"
    if has_word "$fw/cmdline.txt"; then sed -i 's/ resize//g' "$fw/cmdline.txt"; fi
    systemctl disable padforge-embedded-resize.service 2>/dev/null || true
    rm -f /usr/lib/systemd/system/padforge-embedded-resize.service
    systemctl daemon-reload
    sync --file-system "$fw/cmdline.txt"
    echo "cmdline.txt has resize: $(yn has_word "$fw/cmdline.txt")"
    echo "cleaned"
    ;;
*)
    echo "usage: resize-tryboot.sh prepare DIR | check | clean"
    exit 2
    ;;
esac
