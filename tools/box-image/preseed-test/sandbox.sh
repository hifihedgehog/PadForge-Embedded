#!/bin/sh
# Applies the rpi-preseed.toml that Raspberry Pi Imager writes to a copy of
# a box image's root, and prints what the first boot would leave behind.
#
#   sandbox.sh IMAGE [CASE]
#
# IMAGE is the .img.zst the build makes, or the .img it decompresses to.
# Run as root on an x86 Debian machine that runs arm64 programs through
# qemu-user's binfmt entries, as the image build does (WSL on a PC).
# The image is read through a read-only loop device. The root is an overlay
# whose changes go to a temporary folder, and the boot partition is copied
# to a tmpfs, since rpi-preseed redacts the file it applied there.
#
# Every case has a host name, a Wi-Fi network and a locale. CASE picks the
# rest. All but board are what Imager's wizard holds (imager_toml.py):
#
#   rename    a user tester with a password, and SSH with a key (the default)
#   same      the image's first user's own name, a password and SSH with a key
#   nossh     a user tester with a password, and SSH off
#   wifionly  no user and SSH off
#   taken     the user name of the box's own system user, read from its
#             unit's User= line, with a password and SSH with a key
#   padforge  the user name padforge, which the box's system user held
#             until it became _padforge, with a password and SSH with a key
#   group     the user name users, a group the image holds with no user
#             of that name, with a password and SSH with a key. The file
#             is applied twice, as at two boots.
#
# board is the file the test boards' cards carry, as the script that
# prepares the cards writes it: the first user's own name
# with passwordless sudo and no password, SSH with a key and password logins
# off, and the network by ssid_hex with its 64-digit key and key_mgmt.
#
# The values are made at run time or published test values: a throwaway key
# and password, and the network of the IEEE 802.11i PSK test vector (SSID
# "IEEE", passphrase "password").
#
# rpi-preseed runs in a PID namespace of its own with its own /proc. Its
# guard and usermod's refuse an account while UID 1000 has a live process
# (_uid1000_busy in src/apply/user.sh, and the unit's ExecStartPre), and on
# the build machine UID 1000 is the build user.
set -eu
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ $# -eq 1 ] || [ $# -eq 2 ] || { echo "usage: sandbox.sh IMAGE [CASE]"; exit 2; }
img=$(realpath -e "$1")
case=${2:-rename}
case $case in
    rename|same|nossh|wifionly|taken|padforge|group|board) ;;
    *)
        echo "sandbox.sh: no case $case"
        exit 2
        ;;
esac
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d /var/tmp/preseed-test.XXXXXX)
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

old=$(awk -F: '$3==1000 {print $1}' "$r/etc/passwd")
case $case in
    same|board) user=$old ;;
    taken) user=$(sed -n 's/^User=//p' "$r/etc/systemd/system/padforge-embedded.service") ;;
    padforge) user=padforge ;;
    group) user=users ;;
    *)
        user=tester
        ;;
esac
wants=$r/etc/systemd/system/multi-user.target.wants
echo "case $case"
echo "rpi-preseed: $(chroot "$r" dpkg-query -W rpi-preseed | cut -f2)"
echo "first user before: $old, applied stamp before: $(test -e "$r/var/lib/rpi-preseed/applied" && echo yes || echo no)"
echo "$user before: in passwd $(awk -F: -v u="$user" '$1==u' "$r/etc/passwd" | wc -l), in group $(awk -F: -v u="$user" '$1==u' "$r/etc/group" | wc -l)"
echo "before: ssh.service enabled $(test -L "$wants/ssh.service" && echo yes || echo no), sshswitch enabled $(test -L "$wants/padforge-embedded-sshswitch.service" && echo yes || echo no)"

ssh-keygen -q -t ed25519 -N '' -C preseed-test -f "$t/key"
key=$(cat "$t/key.pub")
pass=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')
hash=$(printf '%s\n' "$pass" | chroot "$r" mkpasswd -m yescrypt -s)
python3 - "$t/settings.json" "$hash" "$key" "$case" "$user" <<'EOF'
import json, sys
path, password_hash, key, case, user = sys.argv[1:]
settings = {
    "hostname": "box-test",
    "wifiSSID": "IEEE",
    "wifiSsidOctetsBase64": "SUVFRQ==",
    "wifiPassword": "password",
    "wifiMode": "secure",
    "wifiHidden": False,
    "recommendedWifiCountry": "US",
    "timezone": "America/New_York",
    "keyboard": "us",
}
if case != "wifionly":
    settings.update({"sshUserName": user, "sshUserPassword": password_hash})
if case in ("rename", "same", "taken", "padforge", "group"):
    settings.update({"sshEnabled": True, "sshPasswordAuth": False, "sshAuthorizedKeys": key})
json.dump(settings, open(path, "w"))
EOF
wifisecret=password
if [ "$case" = board ]; then
    # The key is the 802.11i PBKDF2 of the passphrase over the SSID.
    wifisecret=$(python3 -c 'import hashlib; print(hashlib.pbkdf2_hmac("sha1", b"password", b"IEEE", 4096, 32).hex())')
    python3 - "$r/boot/firmware/rpi-preseed.toml" "$key" "$user" "$wifisecret" <<'EOF'
import sys
path, key, user, secret = sys.argv[1:]
for v in (key, user, secret):
    assert '"' not in v and "\\" not in v
q = lambda v: '"' + v + '"'
open(path, "w", newline="\n").write(
    'config_version = "1.1"\n\n'
    "[system]\nhostname = " + q("box-test") + "\n\n"
    "[user]\nname = " + q(user) + "\npasswordless_sudo = true\n\n"
    "[ssh]\nenabled = true\npassword_authentication = false\n"
    "authorized_keys = [" + q(key) + "]\n\n"
    "[wlan]\nssid_hex = " + q(b"IEEE".hex()) + "\npassword = " + q(secret) + "\n"
    "key_mgmt = " + q("wpa-psk") + "\nhidden = false\ncountry = " + q("US") + "\n\n"
    "[locale]\ntimezone = " + q("America/New_York") + "\n")
EOF
else
    python3 "$here/imager_toml.py" "$t/settings.json" > "$r/boot/firmware/rpi-preseed.toml"
fi
echo "rpi-preseed.toml sections: $(grep '^\[' "$r/boot/firmware/rpi-preseed.toml" | tr '\n' ' ')"

yn() { if "$@" > /dev/null 2>&1; then echo yes; else echo no; fi; }
named() { awk -F: -v u="$1" '$1==u {f=1} END {exit !f}' "$2"; }
member() { awk -F: -v u="$1" '{n=split($4, m, ","); for (i=1; i<=n; i++) if (m[i]==u) print $1}' "$2" | tr '\n' ' '; }
s=$r/var/lib/rpi-preseed
apply_once() {
    set +e
    unshare --pid --fork --mount-proc="$r/proc" chroot "$r" /usr/bin/rpi-preseed apply-base > "$t/apply.log" 2>&1
    rc=$?
    set -e
    echo "apply-base exit $rc"
}
apply_once
# A name that is a group with no user of that name gets past usermod -l and
# fails at groupmod (_rename_user_live in src/apply/user.sh at 01a35de).
# rpi-preseed keeps the file for the next boot, so the case applies it again.
if [ "$case" = group ]; then
    echo "after the first apply: applied stamp $(yn test -e "$s/applied"), failed stamp $(yn test -e "$s/apply-failed"), uid 1000 $(awk -F: '$3==1000 {print $1, $6}' "$r/etc/passwd"), gid 1000 $(awk -F: '$3==1000 {print $1}' "$r/etc/group")"
    tr '\037' ' ' < "$s/report.keys.tab" 2>/dev/null | grep '^user' | sed 's/^/  | /'
    grep -E 'usermod|groupmod|user:' "$t/apply.log" | sed 's/^/  | /'
    apply_once
fi
echo "applied stamp: $(yn test -e "$s/applied"), failed stamp: $(yn test -e "$s/apply-failed")"
# report_key separates the fields with the unit separator (src/lib/log.sh).
echo "report:"; tr '\037' ' ' < "$s/report.keys.tab" 2>/dev/null | sed 's/^/  | /' || echo "  (none)"
echo "uid 1000: $(awk -F: '$3==1000 {print $1, $4, $6, $7}' "$r/etc/passwd")"
echo "gid 1000: $(awk -F: '$3==1000 {print $1}' "$r/etc/group")"
for f in passwd shadow group gshadow; do
    echo "$f: $user $(yn named "$user" "$r/etc/$f"), $old $(yn named "$old" "$r/etc/$f")"
done
echo "groups listing $user: $(member "$user" "$r/etc/group")"
echo "groups listing $old: $(member "$old" "$r/etc/group")"
shadow_of() { awk -F: -v u="$1" -v h="$hash" '$1==u {print ($2==h ? "the hash given" : ($2 ~ /^[!*]/ ? "locked" : "another value"))}' "$r/etc/shadow"; }
echo "shadow field of $user: $(shadow_of "$user"), of $old: $(shadow_of "$old")"
# The Wi-Fi keyfiles are left out, since a keyfile's name is its network's.
echo "files under /etc naming $old: $(grep -rlw -- "$old" "$r/etc" 2>/dev/null | grep -v '/NetworkManager/system-connections/' | sed "s#^$r##" | tr '\n' ' ')"
echo "homes: $(ls -ln "$r/home" | awk 'NR>1 {print $3":"$4, $NF}' | tr '\n' ' ')"
for ak in $(find "$r/home" -name authorized_keys); do
    echo "authorized_keys ${ak#$r}: lines $(wc -l < "$ak"), is the key $(yn test "$(cat "$ak")" = "$key"), owner $(stat -c '%u:%g %a' "$ak")"
done
echo "hostname: $(cat "$r/etc/hostname"), hosts: $(grep '^127\.0\.1\.1' "$r/etc/hosts" | tr '\t' ' ')"
# An SSID given as ssid_hex is written as its bytes in decimal (hex_to_nm_bytes in src/lib/common.sh).
echo "wlan keyfiles: $(grep -lE '^ssid=(IEEE|73;69;69;69;)$' "$r"/etc/NetworkManager/system-connections/* 2>/dev/null | wc -l) for IEEE, modes $(stat -c %a "$r"/etc/NetworkManager/system-connections/* 2>/dev/null | tr '\n' ' ')"
echo "localtime: $(readlink "$r/etc/localtime")"
echo "keyboard: $(grep '^XKBLAYOUT' "$r/etc/default/keyboard" 2>/dev/null)"
f=$r/boot/firmware/ssh
echo "after the apply: ssh flag on the boot partition $(yn test -e "$f"), ssh.service enabled $(yn test -L "$wants/ssh.service"), sshd_config.d: $(ls "$r/etc/ssh/sshd_config.d" | tr '\n' ' ')"
if [ -x "$r/usr/lib/padforge-embedded-firstboot/sshswitch" ]; then
    set +e
    chroot "$r" /usr/lib/padforge-embedded-firstboot/sshswitch > "$t/sshswitch.log" 2>&1
    sw=$?
    set -e
    echo "after sshswitch (exit $sw): ssh flag $(yn test -e "$f"), ssh.service enabled $(yn test -L "$wants/ssh.service")"
    sed 's/^/  | /' "$t/sshswitch.log"
fi
# sshd -T prints the settings sshd would run with. It needs a host key,
# which the image makes at its first boot, so a throwaway one is given.
ssh-keygen -q -t ed25519 -N '' -C preseed-test-host -f "$r/var/tmp/sandbox-host-key"
mkdir -p "$r/run/sshd"
echo "sshd -T: $(chroot "$r" /usr/sbin/sshd -T -h /var/tmp/sandbox-host-key 2>&1 | grep -E '^(passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|permitrootlogin|authenticationmethods) ' | tr '\n' ',')"
echo "sudoers.d: $(ls "$r/etc/sudoers.d" | tr '\n' ' '), visudo -c: $(chroot "$r" visudo -c > /dev/null 2>&1 && echo pass || echo FAIL)"
echo "nopasswd rules: $(cat "$r"/etc/sudoers.d/*nopasswd* 2>/dev/null | grep -v '^#' | awk '{print $1}' | tr '\n' ' ')"
c=$r/boot/firmware/rpi-preseed.toml
echo "config left on boot: $(yn test -f "$c"), hash in it $(yn grep -qF -- "$hash" "$c"), wifi password in it $(yn grep -qF -- "password = \"$wifisecret\"" "$c")"
echo "apply log, last lines:"; tail -n 15 "$t/apply.log" | sed 's/^/  | /'
echo SANDBOX_END
