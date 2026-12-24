#!/bin/sh
# Runs a payload's install.sh twice in a copy of a box image's root, as an
# update of the box that image holds, and prints the box's account and the
# first user's before the update and after each run.
#
#   update-test.sh IMAGE PAYLOAD [CASE]
#
# IMAGE is the .img.zst the build makes or the .img it decompresses to, and
# PAYLOAD the .tar.gz that tools/box-install/payload.sh makes for arm64.
# CASE says what the root holds before the update:
#
#   plain   the root as the image holds it (the default)
#   buyer   the rpi-preseed.toml that Raspberry Pi Imager writes for a user
#           named padforge applied first (imager_toml.py), so the update
#           meets a person's account of that name
#   offline run 1 as in plain, then an update as a box without a network
#           begins one: its package lists name a newer kmod, which cannot be
#           fetched. Run 3 has the same with a package missing, and has to
#           fail.
#   clash   the box's account given another home, which install.sh refuses
#   fresh   the account and its home removed and the group _padforge left, so
#           install.sh makes the account again into that group
#
# Run as root on an x86 Debian machine that runs arm64 programs through
# qemu-user's binfmt entries, with a network for apt-get, as the image build
# does (WSL on a PC). The image is read through a read-only loop
# device, and the root is an overlay whose changes go to a temporary
# folder. No systemd runs in the root, so install.sh enables its units and
# starts nothing. Each program runs in a PID namespace of its own with its
# own /proc, as in sandbox.sh, since usermod and rpi-preseed refuse an
# account that has a live process. install.sh runs under a umask of 077, and
# its files have to be open to the box's user all the same.
set -eu
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ $# -eq 2 ] || [ $# -eq 3 ] || { echo "usage: update-test.sh IMAGE PAYLOAD [CASE]"; exit 2; }
img=$(realpath -e "$1")
pl=$(realpath -e "$2")
case=${3:-plain}
case $case in
    plain|offline|buyer|clash|fresh) ;;
    *)
        echo "update-test.sh: no case $case"
        exit 2
        ;;
esac
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d /var/tmp/update-test.XXXXXX)
r=$t/root
dev=
cleanup() {
    for m in "$r/dev" "$r/boot/firmware" "$r" "$t/boot" "$t/lower"; do
        if mountpoint -q "$m"; then umount "$m"; fi
    done
    [ -z "$dev" ] || losetup -d "$dev"
    rm -rf --one-file-system "$t"
}
trap cleanup EXIT
case $img in
    *.zst)
        zstd -dq -o "$t/image.img" -- "$img"
        raw=$t/image.img
        ;;
    *)
        raw=$img
        ;;
esac
dev=$(losetup -P -r -f --show "$raw")
mkdir -p "$t/lower" "$t/boot" "$t/upper" "$t/work" "$r"
mount -o ro "${dev}p2" "$t/lower"
mount -o ro "${dev}p1" "$t/boot"
mount -t overlay overlay -o "lowerdir=$t/lower,upperdir=$t/upper,workdir=$t/work" "$r"
mount -t tmpfs tmpfs "$r/boot/firmware"
cp -r "$t/boot/." "$r/boot/firmware/"
mount --bind /dev "$r/dev"
# The root's resolv.conf can be a link into its /run. The link is removed
# in the overlay first, so the copy cannot follow it out of the root.
rm -f "$r/etc/resolv.conf"
cp /etc/resolv.conf "$r/etc/resolv.conf"
d=$(basename "$pl" .tar.gz)
tar -xzf "$pl" -C "$r/var/tmp"
[ -f "$r/var/tmp/$d/install.sh" ] || { echo "no install.sh in $d"; exit 2; }
echo "case $case, image $(basename "$img"), payload $d"

H=/var/lib/padforge-embedded
apart=
# shellcheck disable=SC2086
inroot() { unshare $apart --pid --fork --mount-proc="$r/proc" chroot "$r" "$@"; }
yn() { if "$@" > /dev/null 2>&1; then echo yes; else echo no; fi; }
named() { awk -F: -v n="$1" '$1 == n { f = 1 } END { exit !f }' "$r/etc/$2"; }
gname() { awk -F: -v g="$1" '$3 == g { n = $1; exit } END { print (n == "" ? "none" : n) }' "$r/etc/group"; }
show() {
    echo "$1:"
    set -- $(awk -F: -v h="$H" '$6 == h { print $1, $3, $4; exit }' "$r/etc/passwd")
    echo "  the box's account: ${1:-none}, uid ${2:-none}, gid ${3:-none}, its group $(gname "${3:--1}"), in shadow $(yn named "${1:-}" shadow), its group in gshadow $(yn named "$(gname "${3:--1}")" gshadow)"
    set -- $(awk -F: '$3 == 1000 { print $1, $4, $6; exit }' "$r/etc/passwd")
    echo "  uid 1000: ${1:-none}, gid ${2:-none}, its group $(gname "${2:--1}"), home ${3:-none}"
    for n in padforge _padforge; do
        echo "  $n: account $(yn named $n passwd), shadow $(yn named $n shadow), group $(yn named $n group), gshadow $(yn named $n gshadow)"
    done
    echo "  owners: home $(stat -c '%u:%g' "$r$H" 2> /dev/null || echo none), CoreCheck $(stat -c '%u:%g' "$r$H/CoreCheck" 2> /dev/null || echo none), box.json $(stat -c '%u:%g' "$r$H/box.json" 2> /dev/null || echo none)"
}
sums() { (cd "$r/etc" && cat passwd group shadow gshadow | sha256sum | cut -c1-16); }

if [ "$case" = buyer ]; then
    ssh-keygen -q -t ed25519 -N '' -C update-test -f "$t/key"
    pass=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')
    hash=$(printf '%s\n' "$pass" | chroot "$r" mkpasswd -m yescrypt -s)
    python3 - "$t/settings.json" "$hash" "$(cat "$t/key.pub")" <<'PYEND'
import json, sys
path, password_hash, key = sys.argv[1:]
json.dump({
    "hostname": "box-test", "wifiSSID": "IEEE", "wifiSsidOctetsBase64": "SUVFRQ==",
    "wifiPassword": "password", "wifiMode": "secure", "wifiHidden": False,
    "recommendedWifiCountry": "US", "timezone": "America/New_York", "keyboard": "us",
    "sshUserName": "padforge", "sshUserPassword": password_hash,
    "sshEnabled": True, "sshPasswordAuth": False, "sshAuthorizedKeys": key,
}, open(path, "w"))
PYEND
    python3 "$here/imager_toml.py" "$t/settings.json" > "$r/boot/firmware/rpi-preseed.toml"
    set +e
    inroot /usr/bin/rpi-preseed apply-base > "$t/apply.log" 2>&1
    rc=$?
    set -e
    echo "rpi-preseed apply-base for a user named padforge: exit $rc, applied stamp $(yn test -e "$r/var/lib/rpi-preseed/applied"), failed stamp $(yn test -e "$r/var/lib/rpi-preseed/apply-failed")"
fi

set +e
case $case in
    clash)
        inroot usermod --home /nonexistent _padforge > "$t/setup.log" 2>&1
        echo "usermod --home /nonexistent _padforge: exit $?"
        ;;
    fresh)
        inroot userdel _padforge > "$t/setup.log" 2>&1
        echo "userdel _padforge: exit $?, group _padforge left: $(yn named _padforge group)"
        rm -rf --one-file-system "$r$H"
        if ! named _padforge group; then
            inroot groupadd --system _padforge >> "$t/setup.log" 2>&1
            echo "groupadd of _padforge: exit $?"
        fi
        ;;
esac
set -e

runs="1 2"
[ "$case" != offline ] || runs="1 2 3"
# A package list of an address that never answers. apt keeps the lists it has
# when it cannot fetch new ones.
newer() {
    echo 'deb [trusted=yes] http://192.0.2.1/ ./' > "$r/etc/apt/sources.list.d/update-test.list"
    printf 'Package: kmod\nVersion: 999\nArchitecture: arm64\nMaintainer: x\nFilename: ./kmod.deb\nSize: 1\nSHA256: %064d\nDescription: x\n' 0 \
        > "$r/var/lib/apt/lists/192.0.2.1_._Packages"
}
show "before the update"
for run in $runs; do
    if [ "$case" = offline ] && [ "$run" = 2 ]; then
        newer
        apart=--net
        echo "kmod: $(inroot apt-cache policy kmod | sed -n 's/^ *//; /Installed\|Candidate/p' | tr '\n' ' ')"
    elif [ "$run" = 3 ]; then
        inroot dpkg --force-depends --remove iw > /dev/null 2>&1
        echo "iw is gone"
    fi
    before=$(sums)
    set +e
    inroot sh -c 'umask 077; exec sh "$1" --no-start' sh "/var/tmp/$d/install.sh" > "$t/install-$run.log" 2>&1
    rc=$?
    set -e
    show "after install.sh run $run, exit $rc"
    echo "  account files changed by the run: $([ "$before" = "$(sums)" ] && echo no || echo yes)"
    echo "  installed files the box's user cannot read: $(inroot setpriv --reuid=_padforge --regid=_padforge --init-groups -- \
        find /usr/lib/padforge-embedded /usr/share/padforge-embedded /usr/share/doc/padforge-embedded ! -readable 2>&1 | tr '\n' ' ')"
    grep -E '^install.sh: .*(account|group|package)' "$t/install-$run.log" | sed 's/^/  | /' || true
    if [ "$rc" != 0 ]; then
        tail -n 3 "$t/install-$run.log" | sed 's/^/  ! /'
        break
    fi
done
echo "setpriv as _padforge: $(inroot setpriv --reuid=_padforge --regid=_padforge --init-groups -- id -un 2>&1 | tr '\n' ' ')"
echo "udevadm verify of the rules: $(inroot udevadm verify --resolve-names=early /etc/udev/rules.d/70-padforge-embedded.rules 2>&1 | tr '\n' ' ')"
echo UPDATE_END
