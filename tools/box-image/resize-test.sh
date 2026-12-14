#!/bin/sh
# Tests the first boot's root grow on a PC, without a card. Run as
# root in WSL, with qemu-user's arm64 binfmt registered:
#
#   resize-test.sh IMAGE.img.zst SECTORS OUT_DIR
#
# The image is unpacked as a sparse file of SECTORS 512-byte sectors, the
# size of the card it stands for (1999749120 for a 1 TB card),
# and attached as a loop device. The image's own initramfs is unpacked, and
# its premount script, padforge-embedded-resize, runs in it under chroot
# with its own sh, lsblk and parted, on a terminal as at boot: once to grow
# the root partition, then again as a boot cut short would run it.
# systemd-growfs then grows the file system twice, and e2fsck checks it
# before and after. The results, partition tables and output go to OUT_DIR.
#
# Under qemu-user the first run grows the partition but cannot tell the
# kernel: parted reports "Error informing the kernel about modifications
# to partition" with "Invalid argument" and asks Ignore/Cancel, so that run
# ends at the timeout with 124. Run natively on a board, the same script in
# the same initramfs needs no answer.
# The rerun and the file system steps are not affected.
set -eu
[ $# -eq 3 ] || { echo "usage: resize-test.sh IMAGE.img.zst SECTORS OUT_DIR"; exit 2; }
img=$(realpath -e "$1")
sectors=$2
out=$3
mkdir -p "$out"
w=$(mktemp -d /var/tmp/resize-test.XXXXXX)
dev=
cleanup() {
    for m in "$w/fs" "$w/rd/proc/cmdline" "$w/rd/proc" "$w/rd/sys" "$w/rd/dev" \
             "$w/merged/dev" "$w/merged" "$w/root" "$w/boot"; do
        if mountpoint -q "$m"; then umount "$m"; fi
    done
    if [ -n "$dev" ]; then losetup -d "$dev"; fi
    rm -f /dev/disk/by-slot/system
    rm -rf "$w"
}
trap cleanup EXIT
now() { date +%s.%N; }
since() { awk -v a="$1" -v b="$(now)" 'BEGIN { printf "%.1f", b - a }'; }
log() { echo "$*" | tee -a "$out/result.txt"; }
: > "$out/result.txt"

zstd -q -d --sparse "$img" -o "$w/card.img"
truncate -s $((sectors * 512)) "$w/card.img"
dev=$(losetup -f -P --show "$w/card.img")
name=${dev#/dev/}
sfdisk -d "$dev" > "$out/table-before.txt"

# unmkinitramfs is an arm64 program of the image, so it runs in the image's
# root, mounted read-only under a writable overlay.
mkdir "$w/boot" "$w/root" "$w/upper" "$w/work" "$w/merged" "$w/rd"
mount -o ro "${dev}p1" "$w/boot"
mount -o ro,noload "${dev}p2" "$w/root"
mount -t overlay overlay -o "lowerdir=$w/root,upperdir=$w/upper,workdir=$w/work" "$w/merged"
mount --bind /dev "$w/merged/dev"
cp "$w/boot/initramfs8" "$w/merged/var/tmp/rd.img"
chroot "$w/merged" /usr/bin/unmkinitramfs /var/tmp/rd.img /var/tmp/rd
src=$w/merged/var/tmp/rd
if [ -d "$src/main" ]; then src=$src/main; fi
cp -a "$src/." "$w/rd/"
umount "$w/merged/dev" "$w/merged" "$w/root" "$w/boot"

mkdir -p "$w/rd/dev" "$w/rd/proc" "$w/rd/sys" /dev/disk/by-slot
mount --bind /dev "$w/rd/dev"
mount -t proc proc "$w/rd/proc"
mount --bind /sys "$w/rd/sys"
echo "console=tty1 root=/dev/disk/by-slot/system rootwait resize" > "$w/cmdline"
mount --bind "$w/cmdline" "$w/rd/proc/cmdline"
ln -sf "${dev}p2" /dev/disk/by-slot/system

# The variables init exports before it runs the boot scripts (init, lines
# 32 and 48-78 in initramfs-tools 0.148), with init's values.
initenv="PATH=/sbin:/usr/sbin:/bin:/usr/bin quiet=n MODPROBE_OPTIONS=-qb ROOT=/dev/disk/by-slot/system ROOTDELAY= ROOTFLAGS= ROOTFSTYPE= IP= DEVICE= BOOT=local BOOTIF= UBIMTD= break= init=/sbin/init readonly=y rootmnt=/root debug= panic= blacklist= resume= resume_offset= noresume= drop_caps= fastboot=n forcefsck=n fsckfix="

end_of_p2() {
    echo $(( $(cat "/sys/block/$name/${name}p2/start") + $(cat "/sys/block/$name/${name}p2/size") - 1 ))
}
run_premount() {
    # script gives the chroot a terminal, so a question from parted would
    # wait for an answer, and the timeout would end it with 124.
    t0=$(now)
    rc=0
    timeout 300 script -qec "env -i $initenv chroot $w/rd /scripts/local-premount/padforge-embedded-resize" /dev/null > "$out/premount-$1.txt" 2>&1 || rc=$?
    log "premount $1: exit $rc in $(since "$t0") s, partition 2 ends at $(end_of_p2)"
}

log "card of $sectors sectors, last sector $((sectors - 1)), partition 2 ends at $(end_of_p2)"
if e2fsck -fn "${dev}p2" > "$out/fsck-before.txt" 2>&1; then log "fsck before: clean"; else log "fsck before: exit $?"; fi
run_premount 1
run_premount 2
sfdisk -d "$dev" > "$out/table-after.txt"
if [ "$(sed -n 's/^label-id: //p' "$out/table-before.txt")" = "$(sed -n 's/^label-id: //p' "$out/table-after.txt")" ]; then
    log "disk ID: unchanged"
else
    log "disk ID: changed"
fi

mkdir "$w/fs"
mount "${dev}p2" "$w/fs"
log "file system before: $(df -B1 --output=size "$w/fs" | tail -1 | tr -d ' ') bytes"
for i in 1 2; do
    t0=$(now)
    rc=0
    /usr/lib/systemd/systemd-growfs "$w/fs" > "$out/growfs-$i.txt" 2>&1 || rc=$?
    log "growfs $i: exit $rc in $(since "$t0") s, file system $(df -B1 --output=size "$w/fs" | tail -1 | tr -d ' ') bytes"
done
umount "$w/fs"
if e2fsck -fn "${dev}p2" > "$out/fsck-after.txt" 2>&1; then log "fsck after: clean"; else log "fsck after: exit $?"; fi
