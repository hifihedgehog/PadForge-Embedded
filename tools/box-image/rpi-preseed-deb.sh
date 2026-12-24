#!/bin/sh
# Builds rpi-preseed's package from Raspberry Pi's source at a fixed commit,
# for the box's image in place of release 0.2.1, the only version Raspberry
# Pi's archive offered in December 2026.
#
#   rpi-preseed-deb.sh CLONE OUT_DIR
#
# CLONE is a git clone of github.com/raspberrypi/rpi-preseed that holds the
# commit below. The package is built by upstream's own debian/ folder, whose
# build runs upstream's test suite (debian/rules), and its version sorts
# after 0.2.1 and before 0.2.2, so a released 0.2.2 replaces it. It needs
# dpkg-dev and debhelper. The package's path is the last line printed.
#
# On an image without Raspberry Pi's userconf-pi, which the box's image
# leaves out, 0.2.1 renames the first user in /etc/passwd alone
# (_apply_user_fallback in src/apply/user.sh at 76bb6d2), and passes the SSH
# flag and keys to enable_ssh as one argument, which writes a bad
# authorized_keys line (fixed in afdccc8). Raspberry Pi Imager writes a user
# name whenever its user gets a password (generateRpiPreseedToml in
# src/customization_generator.cpp at 3f3cf66). At the commit below the
# rename runs through usermod (_rename_user_live), and the apply syncs its
# writes (2869d6c, 4e9cd5a).
set -eu
commit=01a35dedbd7ec65a3c9fe90ab4c1a714e55edc33
version=0.2.2~git20261206.01a35de
[ $# -eq 2 ] || { echo "usage: rpi-preseed-deb.sh CLONE OUT_DIR"; exit 2; }
clone=$(realpath -e "$1")
mkdir -p "$2"
out=$(realpath -e "$2")
# A clone on a Windows drive belongs to another user as WSL sees it, and git
# refuses it unless it is named safe.
g() { git -c safe.directory="$clone" -C "$clone" "$@"; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
g archive --format=tar --prefix=rpi-preseed/ "$commit" | tar -x -C "$work"
src=$work/rpi-preseed
# The entry's date is the commit's, so the package does not change with the
# day it is built (dpkg-buildpackage takes SOURCE_DATE_EPOCH from it).
date=$(LC_ALL=C g log -1 --date='format:%a, %d %b %Y %H:%M:%S %z' --format=%ad "$commit")
{
    printf 'rpi-preseed (%s) trixie; urgency=medium\n\n' "$version"
    printf '  * Upstream commit %s, built for the box image.\n\n' "$commit"
    printf ' -- PadForge Embedded <root@localhost>  %s\n\n' "$date"
    cat "$src/debian/changelog"
} > "$work/changelog"
mv "$work/changelog" "$src/debian/changelog"
(cd "$src" && dpkg-buildpackage -us -uc -b) >&2
deb=rpi-preseed_${version}_all.deb
cp "$work/$deb" "$out/$deb"
echo "$out/$deb"
