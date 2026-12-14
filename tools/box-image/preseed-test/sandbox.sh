#!/bin/sh
# Applies the rpi-preseed.toml that Raspberry Pi Imager writes to a copy of
# a box image's root, and prints what the first boot would leave behind.
#
#   sandbox.sh IMAGE.img.zst
#
# Run as root on an x86 Debian machine that runs arm64 programs through
# qemu-user's binfmt entries, as the image build does (WSL on a PC).
# The image is read through a read-only loop device. The root is an overlay
# whose changes go to a temporary folder, and the boot partition is copied
# to a tmpfs, since rpi-preseed redacts the file it applied there.
#
# The settings are what Imager's wizard holds after a user name and password,
# SSH with a key, a Wi-Fi network and a locale (imager_toml.py). The values
# are made at run time or published test values: a throwaway key and
# password, and the network of the IEEE 802.11i PSK test vector (SSID
# "IEEE", passphrase "password").
#
# rpi-preseed runs in a PID namespace of its own with its own /proc. Its
# guard and usermod's refuse an account while UID 1000 has a live process
# (_uid1000_busy in src/apply/user.sh, and the unit's ExecStartPre), and on
# the build machine UID 1000 is the build user.
set -eu
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ $# -eq 1 ] || { echo "usage: sandbox.sh IMAGE.img.zst"; exit 2; }
img=$(realpath -e "$1")
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d /var/tmp/preseed-test.XXXXXX)
r=$t/root
dev=
cleanup() {
    for m in "$r/dev" "$r/boot/firmware" "$r" "$t/boot" "$t/lower"; do
        if mountpoint -q "$m"; then umount "$m"; fi
    done
    [ -z "$dev" ] || losetup -d "$dev"
    rm -rf "$t"
}
trap cleanup EXIT
zstd -dq -o "$t/image.img" -- "$img"
dev=$(losetup -P -r -f --show "$t/image.img")
mkdir -p "$t/lower" "$t/boot" "$t/upper" "$t/work" "$r"
mount -o ro "${dev}p2" "$t/lower"
mount -o ro "${dev}p1" "$t/boot"
mount -t overlay overlay -o "lowerdir=$t/lower,upperdir=$t/upper,workdir=$t/work" "$r"
mount -t tmpfs tmpfs "$r/boot/firmware"
cp -r "$t/boot/." "$r/boot/firmware/"
mount --bind /dev "$r/dev"

old=$(awk -F: '$3==1000 {print $1}' "$r/etc/passwd")
echo "rpi-preseed: $(chroot "$r" dpkg-query -W rpi-preseed | cut -f2)"
echo "first user before: $old, applied stamp before: $(test -e "$r/var/lib/rpi-preseed/applied" && echo yes || echo no)"

ssh-keygen -q -t ed25519 -N '' -C preseed-test -f "$t/key"
key=$(cat "$t/key.pub")
pass=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')
hash=$(printf '%s\n' "$pass" | chroot "$r" mkpasswd -m yescrypt -s)
python3 - "$t/settings.json" "$hash" "$key" <<'EOF'
import json, sys
path, password_hash, key = sys.argv[1:]
json.dump({
    "hostname": "box-test",
    "sshUserName": "tester",
    "sshUserPassword": password_hash,
    "sshEnabled": True,
    "sshPasswordAuth": False,
    "sshAuthorizedKeys": key,
    "wifiSSID": "IEEE",
    "wifiSsidOctetsBase64": "SUVFRQ==",
    "wifiPassword": "password",
    "wifiMode": "secure",
    "wifiHidden": False,
    "recommendedWifiCountry": "US",
    "timezone": "America/New_York",
    "keyboard": "us",
}, open(path, "w"))
EOF
python3 "$here/imager_toml.py" "$t/settings.json" > "$r/boot/firmware/rpi-preseed.toml"
echo "rpi-preseed.toml sections: $(grep '^\[' "$r/boot/firmware/rpi-preseed.toml" | tr '\n' ' ')"

set +e
unshare --pid --fork --mount-proc="$r/proc" chroot "$r" /usr/bin/rpi-preseed apply-base > "$t/apply.log" 2>&1
rc=$?
set -e
echo "apply-base exit $rc"
yn() { if "$@" > /dev/null 2>&1; then echo yes; else echo no; fi; }
named() { awk -F: -v u="$1" '$1==u {f=1} END {exit !f}' "$2"; }
member() { awk -F: -v u="$1" '{n=split($4, m, ","); for (i=1; i<=n; i++) if (m[i]==u) print $1}' "$2" | tr '\n' ' '; }
s=$r/var/lib/rpi-preseed
echo "applied stamp: $(yn test -e "$s/applied"), failed stamp: $(yn test -e "$s/apply-failed")"
# report_key separates the fields with the unit separator (src/lib/log.sh).
echo "report:"; tr '\037' ' ' < "$s/report.keys.tab" 2>/dev/null | sed 's/^/  | /' || echo "  (none)"
echo "uid 1000: $(awk -F: '$3==1000 {print $1, $4, $6, $7}' "$r/etc/passwd")"
echo "gid 1000: $(awk -F: '$3==1000 {print $1}' "$r/etc/group")"
for f in passwd shadow group gshadow; do
    echo "$f: tester $(yn named tester "$r/etc/$f"), $old $(yn named "$old" "$r/etc/$f")"
done
echo "groups listing tester: $(member tester "$r/etc/group")"
echo "groups listing $old: $(member "$old" "$r/etc/group")"
echo "shadow hash is the one given: $(yn test "$(awk -F: '$1=="tester" {print $2}' "$r/etc/shadow")" = "$hash")"
echo "homes: $(ls -ln "$r/home" | awk 'NR>1 {print $3":"$4, $NF}' | tr '\n' ' ')"
for ak in $(find "$r/home" -name authorized_keys); do
    echo "authorized_keys ${ak#$r}: lines $(wc -l < "$ak"), is the key $(yn test "$(cat "$ak")" = "$key"), owner $(stat -c '%u:%g %a' "$ak")"
done
echo "hostname: $(cat "$r/etc/hostname"), hosts: $(grep '^127\.0\.1\.1' "$r/etc/hosts" | tr '\t' ' ')"
echo "wlan keyfiles: $(grep -l '^ssid=IEEE$' "$r"/etc/NetworkManager/system-connections/* 2>/dev/null | wc -l) for IEEE, modes $(stat -c %a "$r"/etc/NetworkManager/system-connections/* 2>/dev/null | tr '\n' ' ')"
echo "localtime: $(readlink "$r/etc/localtime")"
echo "keyboard: $(grep '^XKBLAYOUT' "$r/etc/default/keyboard" 2>/dev/null)"
echo "ssh enabled: $(yn test -L "$r/etc/systemd/system/multi-user.target.wants/ssh.service"), sshd password logins: $(grep -rh '^PasswordAuthentication' "$r/etc/ssh/sshd_config" "$r/etc/ssh/sshd_config.d" 2>/dev/null | tr '\n' ' ')"
echo "sudoers.d: $(ls "$r/etc/sudoers.d" | tr '\n' ' '), visudo -c: $(chroot "$r" visudo -c > /dev/null 2>&1 && echo pass || echo FAIL)"
echo "nopasswd rules: $(cat "$r"/etc/sudoers.d/*nopasswd* 2>/dev/null | grep -v '^#' | awk '{print $1}' | tr '\n' ' ')"
c=$r/boot/firmware/rpi-preseed.toml
echo "config left on boot: $(yn test -f "$c"), hash in it $(yn grep -qF "$hash" "$c"), wifi password in it $(yn grep -q '^password = "password"' "$c")"
echo "apply log, last lines:"; tail -n 15 "$t/apply.log" | sed 's/^/  | /'
echo SANDBOX_END
