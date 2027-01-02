#!/bin/sh
# Turns a Debian 13 (trixie) system into the box: a controller adapter that
# reads controllers through SDL and plays PadForge's devices on the board's
# USB device port. Run as root from the unpacked payload (payload.sh makes
# it), on the board itself or in an image's root through chroot. It can be
# run again to update the box: the box's settings and access code stay.
#
#   install.sh [--no-start] [--keep-bootloader]
#
# What it does, in order:
#  1. Installs the packages the box needs at run time (the file packages)
#     and those that build its native parts: gcc and libc6-dev for the
#     Windows call shim and the gadget bridge, and DKMS with each installed
#     kernel's headers for Raw Gadget, which Raspberry Pi's kernels do not
#     carry (CONFIG_USB_RAW_GADGET is not set). It also installs the headers'
#     metapackage beside each kernel metapackage (linux-image-rpi-v8 gets
#     linux-headers-rpi-v8), so each kernel update brings its headers and
#     DKMS builds the module for the new kernel as it arrives.
#  2. Makes the system user _padforge, whose home /var/lib/padforge-embedded
#     holds the box's program, because PadForge keeps its settings and other
#     files beside its program (App.xaml.cs 531, SettingsService.cs 251 at bb59658c8).
#  3. Makes the new version ready beside the old one, for these places: the
#     program for that home, SDL, the shim, the bridge and its script for
#     /usr/lib/padforge-embedded, the page and the controller art in
#     /usr/share/padforge-embedded and the notices of what it ships in
#     /usr/share/doc/padforge-embedded, all owned by root, with the script
#     that hands a Sony pad from hid-playstation, and a Wii Remote from
#     hid-wiimote, to hid-generic (hid-generic-rebind), and the one that hands
#     a copy of the Xbox 360 wireless receiver to xpad (xpad-receiver).
#  4. Builds Raw Gadget with DKMS for each installed kernel.
#  5. Stops the box and puts what steps 3 and 4 made ready in place. Up to
#     here the box that was there runs on, and a full card, a failed build or
#     a cut leaves it as it was. Raw Gadget loads at boot, and its node is open
#     to the box's group alone, so the bridge runs as the box's user and nothing
#     runs under sudo.
#  6. On a Raspberry Pi, turns the USB-C port into a USB device port
#     (dtoverlay=dwc2,dr_mode=peripheral in config.txt) and lets a Raspberry
#     Pi 4 or 400 show 4K at 60 Hz (hdmi_enable_4kp60=1). Both take effect
#     after a reboot. Installs padforge-embedded-bootloader.service, which
#     turns off network install in the bootloader once (bootloader-settings).
#     --keep-bootloader leaves the bootloader alone.
#  7. Where network-manager is installed, installs the setup helper
#     (setup_helper.py), which opens a Wi-Fi access point while the box has
#     no network and joins the network a user picks on the page's setup
#     view, the redirect on port 80 (setup-redirect), which sends the access
#     point's visitors to that view and others to the page at port 8088, and
#     the file that has NetworkManager's dnsmasq answer every name with the
#     access point's address. Unless the access point has a password of its
#     own, a packet filter of the helper's lets its guests reach these parts
#     of the box alone. A setting of NetworkManager's keeps them out of the
#     box's other networks (padforge-embedded-networkmanager.conf).
#  8. Installs the update helper (update_helper.py), which installs an
#     update the box downloaded, and padforge-embedded.service, and enables
#     both. It writes the address where the box looks for updates, when the
#     payload brings one and the system has none. On a running system it also
#     starts the two and the setup helper, unless --no-start or step 6 needs a
#     reboot first.
#
# Kernels are taken from /lib/modules, not from the running kernel, so the
# same script builds an image's root, where the running kernel is the build
# machine's.
set -eu
# What this script builds and writes is read by the box's user, whatever the
# umask of whoever runs it.
umask 022
export LC_ALL=C
here=$(cd "$(dirname "$0")" && pwd)
start=yes
bootloader=yes
for a in "$@"; do
    case "$a" in
        --no-start) start=no ;;
        --keep-bootloader) bootloader=no ;;
        *)
            echo "unknown option $a"
            exit 2
            ;;
    esac
done
[ "$(id -u)" = 0 ] || { echo "install.sh must run as root"; exit 1; }
. /etc/os-release
[ "${VERSION_CODENAME:-}" = trixie ] || { echo "this script is for Debian 13 (trixie), not ${PRETTY_NAME:-this system}"; exit 1; }
arch=$(dpkg --print-architecture)
[ "$arch" = "$(cat "$here/arch")" ] || { echo "this payload is for $(cat "$here/arch"), the system is $arch"; exit 1; }
# A running system boots with systemd, whose folder exists only then. In an
# image's root it does not, and nothing is reloaded or started.
if [ -d /run/systemd/system ]; then live=yes; else live=no; fi
L=/usr/lib/padforge-embedded
S=/usr/share/padforge-embedded
H=/var/lib/padforge-embedded
# A terminal that went away takes no more lines, which ends nothing.
say() { echo "install.sh: $*" || true; }
# Two at once, one from the page and one by hand, would take each other's files.
exec 9> /run/padforge-embedded-install.lock
flock -n 9 || { say "waiting for another installation to end"; flock 9; }
# Puts a file in place whole. It is written under another name first, so a cut
# or a full card leaves the file that was there. The name begins with a dot,
# since NetworkManager's dnsmasq reads every other name in its folder.
put() {
    install -m "$1" "$2" "${3%/*}/.${3##*/}.new"
    mv -f "${3%/*}/.${3##*/}.new" "$3"
}
# Whether systemd runs the box or is about to: a box that ended waits as
# activating until its next start.
box_up() {
    [ "$live" = yes ] || return 1
    case "$(systemctl is-active padforge-embedded.service || true)" in
        inactive | failed | unknown) return 1 ;;
    esac
}

# 1. Packages. A kernel is a folder under /lib/modules that an installed
# package owns (trixie's packages record /usr/lib/modules), so the leftovers
# of a removed kernel are passed over. Each kernel that does not carry Raw
# Gadget needs its headers for DKMS. A root with no kernel, such as a test
# root, gets no module.
# A cut while packages were set up leaves dpkg in the middle, and apt then
# refuses everything until dpkg has finished. Nobody answers a question here,
# so a settings file its owner changed stays as it is, and another program
# that installs packages is waited for. An archive that does not answer ends
# nothing by itself, since the lists that are here may do.
export DEBIAN_FRONTEND=noninteractive
dpkg --force-confdef --force-confold --configure -a || say "dpkg could not finish what it had begun"
apt() { apt-get -q -o DPkg::Lock::Timeout=300 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@"; }
say "reading the package lists"
# apt does not wait for the lock on the package lists, which the system itself
# holds for a while after its first start.
for i in $(seq 60); do
    lists=$(apt update 2>&1) && break
    case "$lists" in
        *"/lists/lock"*) sleep 5 ;;
        *)
            say "not every package list could be read"
            break
            ;;
    esac
done
echo "$lists"
kernels=""
for k in $(ls /lib/modules 2> /dev/null || true); do
    if dpkg -S "/usr/lib/modules/$k/kernel" > /dev/null 2>&1 || dpkg -S "/lib/modules/$k/kernel" > /dev/null 2>&1; then
        kernels="$kernels $k"
    else
        say "passing over /lib/modules/$k, which no installed package owns"
    fi
done
[ -n "$kernels" ] || say "no kernel under /lib/modules, so Raw Gadget is not built"
carries() { [ -n "$(find "/lib/modules/$1/kernel" -name 'raw_gadget.ko*' 2> /dev/null)" ]; }
headers=""
dkms=""
for k in $kernels; do
    if carries "$k"; then
        say "kernel $k carries raw_gadget"
        continue
    fi
    dkms=dkms
    if apt-cache show "linux-headers-$k" > /dev/null 2>&1; then headers="$headers linux-headers-$k"; fi
done
for m in $(dpkg-query -W -f '${Package} ${Status}\n' 'linux-image-*' 2> /dev/null | awk '$NF == "installed" { print $1 }' | grep -v '^linux-image-[0-9]'); do
    h="linux-headers-${m#linux-image-}"
    if apt-cache show "$h" > /dev/null 2>&1; then headers="$headers $h"; fi
done
runtime=$(grep -v '^#' "$here/packages" | grep . | tr '\n' ' ')
build="gcc libc6-dev make $dkms$headers"
# A cut while a package was unpacked leaves it in part, and apt then calls it
# the newest version and passes over it.
half=$(dpkg-query -W -f '${db:Status-Eflag} ${Package}:${Architecture}\n' | awk '$1 == "reinstreq" { print $2 }')
if [ -n "$half" ]; then
    say "installing again what was cut short: $(echo $half)"
    # shellcheck disable=SC2086
    apt install -y --no-install-recommends --no-remove --reinstall $half || say "not everything that was cut short could be installed again"
fi
# Whether each of these packages is installed whole.
has() {
    for q in "$@"; do
        dpkg-query -W -f '${db:Status-Status} ${db:Status-Eflag}\n' "$q" 2> /dev/null | grep -qx 'installed ok' || return 1
    done
}
say "installing packages"
# apt fails without a network when the lists that are here name a newer package.
# An update can begin before the box is on its network, and one that finds all
# it needs goes on with it.
# shellcheck disable=SC2086
apt install -y --no-install-recommends $runtime $build || {
    apt install -y --no-install-recommends --no-remove --fix-broken &&
        apt install -y --no-install-recommends $runtime $build
} || {
    has $runtime $build || { say "not every package that PadForge Embedded needs could be installed"; exit 1; }
    say "the packages could not be brought up to date, but every one that PadForge Embedded needs is here"
}
# Nothing on a card written from the image brings its system up to date. The
# Wi-Fi and Bluetooth parts hear anybody within radio range, and the SSH server
# anybody on the network, so an update of the box brings those that are here
# along. One that cannot come now comes with the next update. A new kernel is
# left to its owner, since the box has not run on it.
near=""
for q in wpasupplicant network-manager firmware-brcm80211 bluez-firmware openssh-server; do
    if has "$q"; then near="$near $q"; fi
done
# shellcheck disable=SC2086
[ -z "$near" ] || apt install -y --no-install-recommends --no-remove --only-upgrade $near ||
    say "the parts for Wi-Fi, Bluetooth and SSH could not be brought up to date"

# 2. The box's user. Debian's adduser lets a system account's name begin
# with _ and not a person's (SYS_NAME_REGEX and NAME_REGEX in
# /etc/adduser.conf), and the image's _apt begins with it too, so the name
# padforge stays free for the user's own account, which Raspberry Pi
# Imager can make. useradd takes the name (is_valid_name in shadow's
# lib/chkname.c at 4.17.4).
U=_padforge
getent group input > /dev/null || groupadd --system input
if ! getent passwd "$U" > /dev/null; then
    if getent group "$U" > /dev/null; then opt="--gid $U"; else opt=--user-group; fi
    # shellcheck disable=SC2086
    useradd --system $opt --home-dir "$H" --no-create-home --shell /usr/sbin/nologin \
        --comment "PadForge Embedded" "$U"
elif [ "$(getent passwd "$U" | cut -d: -f6)" != "$H" ]; then
    say "the account $U exists and its home is not $H, so it is not PadForge Embedded's"
    exit 1
fi
install -d -o "$U" -g "$U" -m 0750 "$H"

# 3. The program and its parts. Everything is made ready beside what is there
# while the box still runs, so a full card or a failed build ends the script
# with the old box whole.
#
# A program file the old version listed and the new one lacks is removed. The
# user's files, such as PadForge.xml and box.json, are in no list and stay.
# The box's user owns its home and can change anything in it, the old list
# included, so everything done in the home runs as that user, as Debian's
# man-db builds its cache as its own user (man-db.postinst). A list rewritten
# to name ../../etc/passwd, or a folder in the home swapped for a link, then
# reaches only what that user could already delete.
as_box() { setpriv --reuid="$U" --regid="$U" --init-groups -- "$@"; }
N=/usr/share/doc/padforge-embedded
install -d -m 0755 "$L" "$S"
drop_new() {
    rm -rf "$L/.new" "$S/web.new" "$S/assets.new" "$N.new"
    as_box rm -rf "$H/.program-new"
}
drop_new
trap drop_new EXIT
trap 'exit 1' HUP INT TERM PIPE
say "making the new version ready"
as_box mkdir "$H/.program-new"
( cd "$here/app" && tar -cf - . ) | as_box tar -xf - -C "$H/.program-new"
as_box chmod 0755 "$H/.program-new/CoreCheck"
( cd "$here/app" && find . -type f | sed 's|^\./||' | sort ) | as_box sh -c 'cat > "$1/.program-new/.program-files"' sh "$H"
M=$L/.new
mkdir "$M"
install -m 0644 "$here/lib/libSDL3.so.0" "$M/libSDL3.so.0"
# The rows the box gives SDL before SDL lists the controllers, which the
# unit names in SDL_GAMECONTROLLERCONFIG_FILE (gamecontrollerdb-box.txt
# says why).
install -m 0644 "$here/gamecontrollerdb-box.txt" "$M/gamecontrollerdb-box.txt"
# These read what controllers, radios and other computers send. With these
# guards, a write past the end of a buffer on the stack ends the program and
# goes no further. Debian builds its own packages with both, the second at
# level 2. Level 3 also checks buffers whose size only the running program
# knows.
guard="-fstack-protector-strong -D_FORTIFY_SOURCE=3"
gcc -O2 $guard -Wall -fvisibility=hidden -shared -fPIC -o "$M/libwinshim.so" "$here/src/winshim.c" -lpthread
# The box's layer over SDL and its readers (sdlbox.c), which need the SDL
# beside them.
gcc -O2 $guard -Wall -fvisibility=hidden -shared -fPIC -o "$M/libsdlbox.so" "$here"/src/sdlbox/*.c -L"$M" -l:libSDL3.so.0 -Wl,-rpath,'$ORIGIN' -ldl -lpthread -lm
# The Bluetooth LE reader, which the layer opens beside itself (sdlble), a
# file on each processor. -l:libsystemd.so.0 is the library every Debian
# system runs on.
mkdir "$M/objects"
find "$here/src/sdlble" -name '*.c' | xargs -P "$(nproc)" -I{} sh -c 'gcc -O2 '"$guard"' -Wall -fvisibility=hidden -fPIC -I"$1" \
    -I"$1/winrt" -I"$1/include" -c -o "$2/$(basename "$3" .c).o" "$3"' sh "$here/src/sdlble" "$M/objects" {}
gcc -shared -o "$M/libsdlble.so" "$M/objects"/*.o -L"$M" -l:libSDL3.so.0 -l:libsystemd.so.0 -Wl,-rpath,'$ORIGIN' -ldl -lpthread -lm
rm -r "$M/objects"
# The board's display and its decoders, for the pictures of a PC's screen
# (boxscreen.h). It calls the kernel alone, whose headers come with libc6-dev.
gcc -O2 $guard -Wall -fvisibility=hidden -shared -fPIC -o "$M/libboxscreen.so" "$here"/src/boxscreen/*.c -lm
gcc -O2 $guard -Wall -Wextra -pthread -o "$M/usbip-gadget" "$here/src/usbip-gadget.c"
install -m 0755 "$here/gadget-run" "$M/gadget-run"
install -m 0755 "$here/hid-generic-rebind" "$M/hid-generic-rebind"
install -m 0755 "$here/xpad-receiver" "$M/xpad-receiver"
for d in web assets; do
    cp -r "$here/$d" "$S/$d.new"
    chown -R root:root "$S/$d.new"
    chmod -R u=rwX,go=rX "$S/$d.new"
done
# The notices (NOTICES), where Debian keeps a package's copyright files.
cp -r "$here/notices" "$N.new"
chown -R root:root "$N.new"
chmod -R u=rwX,go=rX "$N.new"

# 4. Raw Gadget, built for each kernel whose headers are installed (its
# build link exists) and that does not carry the module. The one that is
# installed stays until step 5.
v=$(cat "$here/src/raw-gadget/VERSION")
need=""
for k in $kernels; do
    if carries "$k"; then continue; fi
    if [ -e "/lib/modules/$k/build" ]; then
        need="$need $k"
    else
        say "kernel $k has no headers installed, so Raw Gadget is not built for it"
        say "update the system (apt full-upgrade), reboot into the new kernel and run this script again"
    fi
done
if [ -n "$need" ]; then
    # A cut can leave the folder, or DKMS's own, with nothing in it, so the
    # source goes in at every run.
    install -d "/usr/src/raw-gadget-$v"
    for f in raw_gadget.c raw_gadget.h Makefile; do put 0644 "$here/src/raw-gadget/$f" "/usr/src/raw-gadget-$v/$f"; done
    sed "s/@VERSION@/$v/" "$here/dkms.conf" > "$M/dkms.conf"
    put 0644 "$M/dkms.conf" "/usr/src/raw-gadget-$v/dkms.conf"
    rm "$M/dkms.conf"
    [ -e "/var/lib/dkms/raw-gadget/$v/source/dkms.conf" ] || rm -rf "/var/lib/dkms/raw-gadget/$v"
    dkms status "raw-gadget/$v" | grep -q . || dkms add "raw-gadget/$v"
    # A cut can also leave a module that DKMS counts as built or installed and
    # that is empty or not there. modinfo reads neither.
    for k in $need; do
        state=$(dkms status "raw-gadget/$v" -k "$k")
        case "$state" in
            *": built"* | *": installed"*) ;;
            *) continue ;;
        esac
        ok=yes
        modinfo "/var/lib/dkms/raw-gadget/$v/$k"/*/module/raw_gadget.ko* > /dev/null 2>&1 || ok=no
        for m in "/lib/modules/$k/updates/dkms"/raw_gadget.ko*; do
            if [ ! -e "$m" ] && [ "${state#*: installed}" = "$state" ]; then continue; fi
            modinfo "$m" > /dev/null 2>&1 || ok=no
        done
        if [ "$ok" = no ]; then
            say "Raw Gadget for kernel $k cannot be read, so it is built again"
            dkms remove "raw-gadget/$v" -k "$k" || rm -rf "/var/lib/dkms/raw-gadget/$v"
            dkms status "raw-gadget/$v" | grep -q . || dkms add "raw-gadget/$v"
        fi
    done
    for k in $need; do
        if dkms status "raw-gadget/$v" -k "$k" | grep -q ': installed'; then
            say "Raw Gadget $v is already built for kernel $k"
        else
            say "building Raw Gadget for kernel $k"
            dkms build "raw-gadget/$v" -k "$k"
        fi
    done
fi

# 5. The box stops, and the new files take the old ones' places by their names
# alone, which needs no room and takes a moment. The mark $L/.installing is
# there meanwhile. When a cut ends an update from the page, the update helper
# finds it at its next start and runs the installation again (update_helper.py,
# clean). An installation begun by hand is run again by hand.
#
# The file system may hold what was written for half a minute, and a new name
# must not reach the card before what it names. The payload goes with it, which
# the update helper needs whole for a second run. The helper goes first, since
# the one that was there may know nothing of the mark. From here on a terminal
# that goes away ends nothing, since the box would stay stopped, and a system
# that shuts down waits for a while.
put 0755 "$here/update_helper.py" "$L/update-helper"
sync
trap '' HUP INT TERM PIPE
: > "$L/.installing"
sync
if box_up; then
    say "stopping PadForge Embedded"
    systemctl stop padforge-embedded.service
fi
# A folder of the old program can be a file in the new one, or a file a folder.
# What the user has in the way of either stays, under a name with .old after it.
as_box sh -c '
    cd "$1" || exit 1
    aside() {
        mv -T --backup=numbered -- "$1" "$1.old" || return 1
        echo "install.sh: $1 was in the way of the new program and is $1.old now" || true
    }
    if [ -f .program-files ]; then
        sort .program-files | comm -23 - .program-new/.program-files | while IFS= read -r f; do
            rm -f -- "$f" || echo "install.sh: $f, from the old version, could not be removed"
        done
    fi
    while IFS= read -r f; do
        if [ -d "$f" ] && [ ! -L "$f" ]; then rmdir -- "$f" 2> /dev/null || aside "$f" || exit 1; fi
    done < .program-new/.program-files
    cd .program-new || exit 1
    find . -type d | sort | while IFS= read -r d; do
        [ -d "$1/$d" ] || { [ ! -e "$1/$d" ] && [ ! -L "$1/$d" ]; } || aside "$1/$d" || exit 1
        mkdir -p "$1/$d" && find "$d" -maxdepth 1 -type f ! -name .program-files -exec mv -f -t "$1/$d" -- {} + || exit 1
    done || exit 1
    mv -f .program-files "$1/.program-files"' sh "$H"
chmod 0750 "$H"
mv -f "$M"/* "$L/"
for d in web assets; do
    rm -rf "$S/$d"
    mv "$S/$d.new" "$S/$d"
done
rm -rf "$N"
mv "$N.new" "$N"
drop_new
trap - EXIT

if [ -n "$need" ]; then
    for old in $(dkms status raw-gadget 2> /dev/null | sed -n 's|^raw-gadget/\([^,:]*\).*|\1|p' | sort -u); do
        [ "$old" = "$v" ] && continue
        # DKMS refuses to remove a version whose source is gone.
        dkms remove "raw-gadget/$old" --all || rm -rf "/var/lib/dkms/raw-gadget/$old"
    done
    for k in $need; do
        dkms status "raw-gadget/$v" -k "$k" | grep -q ': installed' || dkms install "raw-gadget/$v" -k "$k"
    done
fi
# Raw Gadget and uinput load at boot, so udev gives their nodes to the box's
# group (70-padforge-embedded.rules).
printf 'raw_gadget\nuinput\n' > /etc/modules-load.d/padforge-embedded.conf
put 0644 "$here/padforge-embedded-modprobe.conf" /etc/modprobe.d/padforge-embedded.conf
put 0644 "$here/70-padforge-embedded.rules" /etc/udev/rules.d/70-padforge-embedded.rules
put 0644 "$here/padforge-embedded-pads.rules" /etc/udev/rules.d/49-padforge-embedded.rules
# A keyboard plugged into the box acts on nothing in the system. Its keys go to
# PadForge alone, also while a display at the HDMI port shows PadForge's pages,
# which a controller or a finger moves. SysRq goes off. Ctrl+Alt+Delete
# starts no reboot: ctrl-alt-del.target is masked, and so is the forced reboot
# that 7 presses in 2 s would start. No console shows a login prompt:
# getty@tty1 is masked, and logind starts none when the console changes. logind
# powers off or suspends the box only for a board's own buttons, never for a
# key of a USB, Bluetooth or virtual keyboard.
put 0644 "$here/padforge-embedded-sysctl.conf" /etc/sysctl.d/70-padforge-embedded.conf
install -d -m 0755 /etc/systemd/system.conf.d /etc/systemd/logind.conf.d
put 0644 "$here/padforge-embedded-system.conf" /etc/systemd/system.conf.d/padforge-embedded.conf
put 0644 "$here/padforge-embedded-logind.conf" /etc/systemd/logind.conf.d/padforge-embedded.conf
put 0644 "$here/padforge-embedded-power-switch.rules" /etc/udev/rules.d/70-power-switch.rules
# bluetoothd's settings for Bluetooth LE controllers (padforge-embedded-bluez.conf),
# and its unit's, which name that file. A change to either restarts bluetoothd.
bluez=same
if [ -x /usr/libexec/bluetooth/bluetoothd ] &&
    ! { cmp -s "$here/padforge-embedded-bluez.conf" /etc/bluetooth/padforge-embedded.conf &&
        cmp -s "$here/padforge-embedded-bluetooth.conf" /etc/systemd/system/bluetooth.service.d/padforge-embedded.conf; }; then
    bluez=new
    install -d -m 0755 /etc/systemd/system/bluetooth.service.d
    put 0644 "$here/padforge-embedded-bluetooth.conf" /etc/systemd/system/bluetooth.service.d/padforge-embedded.conf
    put 0644 "$here/padforge-embedded-bluez.conf" /etc/bluetooth/padforge-embedded.conf
fi
# The box's user may use an NFC reader (padforge-embedded-polkit.rules).
# polkit watches the folder and reads the file as it arrives.
install -D -m 0644 "$here/padforge-embedded-polkit.rules" /etc/polkit-1/rules.d/70-padforge-embedded.rules
systemctl mask ctrl-alt-del.target getty@tty1.service

# 6. Raspberry Pi: the USB-C port as a USB device port, and 4K at 60 Hz. An
# image builder that writes config.txt after this script has run, as
# rpi-image-gen does from its layers' fragments
# (boot-firmware.d/hooks/late/preimage10-configtxt), carries both lines in a
# fragment of its own (tools/box-image).
reboot=no
port=no
C=/boot/firmware/config.txt
if dpkg-query -W -f '${Status}\n' 'linux-image-rpi-*' 2> /dev/null | grep -q 'ok installed'; then
    if [ ! -f "$C" ]; then
        say "there is no $C, so the USB-C port's mode is left to whatever writes it"
    elif ! grep -q '^dtoverlay=dwc2,dr_mode=peripheral' "$C"; then
        cp "$C" "$C.before-padforge-embedded"
        printf '\n[all]\n# The USB-C port as a USB device port, for PadForge Embedded\ndtoverlay=dwc2,dr_mode=peripheral\n' >> "$C"
        say "set the USB-C port to device mode in $C, which takes effect after a reboot"
        reboot=yes
    else
        port=yes
    fi
    # Without it the firmware keeps the clock of the display hardware below what
    # 4K at 60 Hz needs, and the kernel leaves that mode out. A Raspberry Pi 5
    # shows it without. PadForge starts before the reboot all the same. An update
    # does this on a board that runs, so the file is changed in one step.
    if [ -f "$C" ] && ! grep -q '^hdmi_enable_4kp60=' "$C"; then
        cp "$C" "$C.new"
        printf '\n[pi4]\n# 4K at 60 Hz at the first HDMI socket, for PadForge Embedded\nhdmi_enable_4kp60=1\n\n[all]\n' >> "$C.new"
        sync "$C.new"
        mv "$C.new" "$C"
        sync -f "$C"
        say "let a Raspberry Pi 4 or 400 show 4K at 60 Hz in $C, which takes effect after a reboot"
    fi
    if [ "$bootloader" = yes ]; then
        put 0755 "$here/bootloader-settings" "$L/bootloader-settings"
        put 0644 "$here/padforge-embedded-bootloader.service" /etc/systemd/system/padforge-embedded-bootloader.service
        systemctl enable padforge-embedded-bootloader.service
        if [ "$live" = yes ]; then
            systemctl daemon-reload
            systemctl start padforge-embedded-bootloader.service ||
                if "$L/bootloader-settings" --usb-c; then
                    say "the package rpi-eeprom is too old for the USB-C port of a Raspberry Pi 5. Run sudo apt install rpi-eeprom and start the Pi again"
                else
                    say "the bootloader's settings were not changed, see sudo journalctl -u padforge-embedded-bootloader"
                fi
        fi
    else
        say "leaving the bootloader's settings as they are"
    fi
fi

# 7. Setup without a screen. The helper runs nmcli and nm-online, and the
# access point is NetworkManager's shared mode, so a system whose network
# another program runs gets none of it and keeps its network as it is. The
# folders for the dnsmasq file and the setting are network-manager's own.
# NetworkManager reads the setting at its start, and nothing restarts it
# here, since that would take the box off its network.
setup=no
if dpkg-query -W -f '${Status}\n' network-manager 2> /dev/null | grep -q 'ok installed'; then
    setup=yes
    put 0755 "$here/setup_helper.py" "$L/setup-helper"
    put 0755 "$here/setup-redirect" "$L/setup-redirect"
    for u in padforge-embedded-setup.service padforge-embedded-setup-redirect.socket \
        padforge-embedded-setup-redirect@.service; do
        put 0644 "$here/$u" "/etc/systemd/system/$u"
    done
    D=/etc/NetworkManager/dnsmasq-shared.d
    [ -d "$D" ] || install -d -m 0755 "$D"
    put 0644 "$here/dnsmasq-setup.conf" "$D/padforge-embedded-setup.conf"
    D=/etc/NetworkManager/conf.d
    [ -d "$D" ] || install -d -m 0755 "$D"
    put 0644 "$here/padforge-embedded-networkmanager.conf" "$D/padforge-embedded.conf"
    systemctl enable padforge-embedded-setup.service padforge-embedded-setup-redirect.socket
else
    say "network-manager is not installed, so PadForge Embedded opens no setup network"
fi

# 8. The update helper's unit and the service. The box checks for updates only
# while /etc/padforge-embedded/update.json names an address. A released
# payload brings one (payload.sh, UPDATEFEED). It goes in where the system has
# none, whether this script runs by hand or builds an image's root. An address
# that is there stays, and so does a file that names none, such as {}, which
# turns the checks off. An empty file is what a power cut leaves, and it counts
# as none.
A=/etc/padforge-embedded/update.json
if [ -f "$here/update.json" ] && [ ! -s "$A" ]; then
    [ -d "${A%/*}" ] || install -d -m 0755 "${A%/*}"
    put 0644 "$here/update.json" "$A"
    say "wrote the address for updates to $A"
elif [ ! -s "$A" ]; then
    say "this package names no address for updates, so PadForge Embedded does not look for any"
fi
put 0644 "$here/padforge-embedded-update.service" /etc/systemd/system/padforge-embedded-update.service
systemctl enable padforge-embedded-update.service
put 0644 "$here/padforge-embedded.service" /etc/systemd/system/padforge-embedded.service
systemctl enable padforge-embedded.service
# From here on a cut leaves a box that is whole, so the plug can be pulled as
# soon as this script has ended.
sync
rm -f "$L/.installing"
sync
if [ "$live" = yes ]; then
    systemctl daemon-reload
    [ "$bluez" = same ] || systemctl try-restart bluetooth.service || say "bluetoothd did not take PadForge Embedded's settings, see journalctl -u bluetooth"
    udevadm control --reload
    # modprobe leaves a module that is loaded as it is, and an update can bring
    # another version. The box is stopped, so nothing holds the old one.
    loaded=$(cat /sys/module/raw_gadget/srcversion 2> /dev/null || true)
    new=$(modinfo -F srcversion raw_gadget 2> /dev/null || true)
    if [ -n "$loaded" ] && [ -n "$new" ] && [ "$loaded" != "$new" ]; then
        modprobe -r raw_gadget 2> /dev/null || say "the old raw_gadget stays loaded until a reboot"
    fi
    modprobe raw_gadget 2> /dev/null || say "raw_gadget did not load for the running kernel $(uname -r)"
    modprobe uinput 2> /dev/null || say "uinput did not load for the running kernel $(uname -r)"
    udevadm trigger --subsystem-match=hidraw --subsystem-match=misc --action=change
    udevadm trigger --subsystem-match=usb --property-match=DEVTYPE=usb_device --action=change
    # The keys' settings for the running system: SysRq, the power switch marks
    # on the input nodes already there, logind's consoles and tty1's prompt.
    systemctl restart systemd-sysctl.service
    udevadm trigger --subsystem-match=input --action=change
    systemctl reload systemd-logind.service || say "logind did not reload, so its console settings take effect after a reboot"
    systemctl stop getty@tty1.service
    # A Sony pad hid-playstation bound before the rule was there, and a Wii
    # Remote hid-wiimote bound, go to hid-generic now (hid-generic-rebind).
    for d in /sys/bus/hid/drivers/playstation/*:* /sys/bus/hid/drivers/wiimote/*:*; do
        [ ! -e "$d" ] || "$L/hid-generic-rebind" "${d##*/}" || say "${d##*/} did not go to hid-generic"
    done
    # With no pad left on them, hid-playstation and hid-wiimote leave the
    # running kernel as well, and pn533_usb gives up an NFC reader it holds
    # (padforge-embedded-modprobe.conf).
    modprobe -r hid_playstation 2> /dev/null || true
    modprobe -r hid_wiimote 2> /dev/null || true
    modprobe -r pn533_usb 2> /dev/null || true
    # A Switch pad hid-nintendo holds goes to hid-generic as the module
    # leaves, since the HID core probes every device again then
    # (drivers/hid/hid-core.c 3127-3130 and 3155-3161).
    modprobe -r hid_nintendo 2> /dev/null || true
    if [ "$reboot" = yes ]; then
        say "installed. Reboot to start PadForge Embedded"
    elif [ "$start" = yes ]; then
        # A restart takes a new helper. The helper it stops closes its access
        # point and leaves the saved networks alone. Another program that
        # holds port 80 keeps the redirect from listening, and the page
        # still answers at port 8088.
        if [ "$setup" = yes ]; then
            systemctl restart padforge-embedded-setup.service
            systemctl restart padforge-embedded-setup-redirect.socket ||
                say "the redirect on port 80 did not start, so the page answers at port 8088 alone"
        fi
        # An install the update helper started runs in a unit of its own,
        # so the helper's restart leaves it running.
        systemctl restart padforge-embedded-update.service
        systemctl restart padforge-embedded.service
        say "installed and started"
        # A second run before the restart finds the line in config.txt already.
        if [ "$port" = yes ] && [ -z "$(ls /sys/class/udc 2> /dev/null)" ]; then
            say "the USB-C port is not in device mode yet. Reboot to use it"
        fi
    else
        say "installed, not started"
    fi
else
    say "installed into this root. PadForge Embedded starts at its first boot"
fi
# The page itself shows the code to whoever opens it, until it is used once
# (PageServer.cs). The file is for root. Without step 7 nothing listens on
# port 80. A root that does not run has a name of its own.
if [ "$live" = yes ]; then
    page="http://$(hostname).local"
    [ "$setup" = yes ] || page="$page:8088"
    say "PadForge's page is at $page. It shows its access code until the first use, and $H/box.json has it after that"
fi
