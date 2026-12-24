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
#
# The rest are for an image whose box account is still named padforge:
#
#   half    the account alone renamed _padforge, as an earlier update
#           that stopped between its two renames leaves it
#   stop    gcc made to fail for run 1, so the run stops in step 3, after
#           the rename and before the new unit, rule and helper are in
#           place. gcc comes back for run 2.
#   busy    a process running as the box's account during run 1, which
#           ends with run 1's namespace
#   rbusy   the same with a process whose real UID alone is the account's,
#           which usermod counts and pgrep -u does not
#   clash   an account _padforge with another home
#   gclash  a group _padforge that is not the box's
#
# and fresh is for an image whose box account is _padforge: the account and
# its home are removed and a group _padforge is left, so install.sh makes
# the account again into that group.
#
# Run as root on an x86 Debian machine that runs arm64 programs through
# qemu-user's binfmt entries, with a network for apt-get, as the image build
# does (WSL on a PC). The image is read through a read-only loop
# device, and the root is an overlay whose changes go to a temporary
# folder. No systemd runs in the root, so install.sh enables its units and
# starts nothing. Each program runs in a PID namespace of its own with its
# own /proc, as in sandbox.sh, since usermod and rpi-preseed refuse an
# account that has a live process.
set -eu
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ $# -eq 2 ] || [ $# -eq 3 ] || { echo "usage: update-test.sh IMAGE PAYLOAD [CASE]"; exit 2; }
img=$(realpath -e "$1")
pl=$(realpath -e "$2")
case=${3:-plain}
case $case in
    plain|buyer|half|stop|busy|rbusy|clash|gclash|fresh) ;;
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
inroot() { unshare --pid --fork --mount-proc="$r/proc" chroot "$r" "$@"; }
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
    # The Wi-Fi keyfiles are left out, since a keyfile's name is its network's.
    echo "  files under /etc that name padforge as a word: $(grep -rlE '(^|[^A-Za-z0-9_-])padforge($|[^A-Za-z0-9_-])' "$r/etc" 2> /dev/null | grep -v '/NetworkManager/system-connections/' | sed "s#^$r##" | tr '\n' ' ')"
    s=$r/etc/systemd/system/padforge-embedded.service
    echo "  service User= $(sed -n 's/^User=//p' "$s"), Group= $(sed -n 's/^Group=//p' "$s"), raw-gadget rule group $(sed -n 's/^KERNEL=="raw-gadget", GROUP="\([^"]*\)".*/\1/p' "$r/etc/udev/rules.d/70-padforge-embedded.rules"), helper's PAGE_USER $(sed -n 's/^PAGE_USER = "\(.*\)"$/\1/p' "$r/usr/lib/padforge-embedded/setup-helper")"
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

# The account that has the box's home, before the update.
box=$(awk -F: -v h="$H" '$6 == h { print $1; exit }' "$r/etc/passwd")
set +e
case $case in
    half)
        inroot usermod -l _padforge padforge > "$t/setup.log" 2>&1
        echo "usermod -l _padforge padforge, the account alone: exit $?"
        ;;
    stop)
        # The image's gcc is a link, kept beside the root and put back.
        mv "$r/usr/bin/gcc" "$t/gcc"
        printf '#!/bin/sh\necho "update-test: gcc fails here" >&2\nexit 1\n' > "$r/usr/bin/gcc"
        chmod 0755 "$r/usr/bin/gcc"
        echo "gcc fails for run 1"
        ;;
    clash)
        inroot useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin _padforge > "$t/setup.log" 2>&1
        echo "useradd of _padforge with the home /nonexistent: exit $?"
        ;;
    gclash)
        inroot groupadd --system _padforge > "$t/setup.log" 2>&1
        echo "groupadd of _padforge: exit $?"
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

show "before the update"
for run in 1 2; do
    before=$(sums)
    set +e
    if [ "$run" = 1 ] && { [ "$case" = busy ] || [ "$case" = rbusy ]; }; then
        if [ "$case" = busy ]; then ids="--reuid=$box --regid=$box"; else ids="--ruid=$box"; fi
        inroot sh -c 'setpriv $3 --init-groups -- sleep 600 & sleep 1; sh "$2" --no-start' sh "$box" "/var/tmp/$d/install.sh" "$ids" > "$t/install-$run.log" 2>&1
    else
        inroot sh "/var/tmp/$d/install.sh" --no-start > "$t/install-$run.log" 2>&1
    fi
    rc=$?
    set -e
    show "after install.sh run $run, exit $rc"
    echo "  account files changed by the run: $([ "$before" = "$(sums)" ] && echo no || echo yes)"
    grep -E '^install.sh: .*(renamed|account|group|stopping|now names|process)' "$t/install-$run.log" | sed 's/^/  | /' || true
    if [ "$rc" != 0 ]; then
        tail -n 3 "$t/install-$run.log" | sed 's/^/  ! /'
        case $case in
            stop)
                rm -f "$r/usr/bin/gcc"
                mv "$t/gcc" "$r/usr/bin/gcc"
                echo "  gcc is back for run 2"
                ;;
            busy|rbusy) ;;
            *)
                break
                ;;
        esac
    fi
done
echo "setpriv as _padforge: $(inroot setpriv --reuid=_padforge --regid=_padforge --init-groups -- id -un 2>&1 | tr '\n' ' ')"
echo "udevadm verify of the rules: $(inroot udevadm verify --resolve-names=early /etc/udev/rules.d/70-padforge-embedded.rules 2>&1 | tr '\n' ' ')"
echo UPDATE_END
