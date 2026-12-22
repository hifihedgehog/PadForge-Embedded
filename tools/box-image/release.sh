#!/usr/bin/env bash
# Makes the files of a release from a payload that box-install/payload.sh made
# from this checkout:
#
#   padforge-embedded-pi4.img.zst               the image
#   padforge-embedded-pi4.rpi-imager-manifest   its entry for Raspberry Pi Imager
#   padforge-embedded-COMMIT-arm64.tar.gz       the payload itself
#   ffmpeg-VERSION-source.tar.gz                the source of the sound decoders,
#                                               which their license asks for
#   SHA256SUMS                                  the checksums of the four
#
#   usage: [REPO=OWNER/NAME] release.sh PAYLOAD FFMPEG WORK_DIR OUT
#
# It runs where build.sh does and builds the image with it, so RPI_IMAGE_GEN
# and RPI_PRESEED are the same. FFMPEG is a clone of
# https://github.com/FFmpeg/FFmpeg that holds the commit build-libboxsound.sh
# builds. Neither WORK_DIR nor OUT may exist, so no file of an earlier build
# can end up in a release.
#
# REPO is the GitHub repository that holds the release. An installed box asks
# it for updates, and Imager downloads the image from its release, whose tag
# is v and PadForge's version in the payload.
set -euo pipefail
REPO=${REPO:-hifihedgehog/PadForge-Embedded}
[ $# -eq 4 ] || { sed -n '2,/^set/p' "$0" | sed '$d'; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
top=$(cd "$here/../.." && pwd)
payload=$(realpath -e "$1")
ffmpeg=$(realpath -e "$2")
for d in "$3" "$4"; do
    [ ! -e "$d" ] || { echo "$d is there already, no release made"; exit 1; }
done
mkdir -p "$3" "$4"
work=$(realpath "$3")
out=$(realpath "$4")
image=padforge-embedded-pi4

# What the payload holds must be what this checkout holds.
name=$(basename "$payload" .tar.gz)
versions=$(tar -xzOf "$payload" "$name/VERSIONS")
value() { sed -n "s/^$1 //p" <<< "$versions"; }
box=$(value box)
version=$(value version)
head=$(git -C "$top" rev-parse HEAD)
if [ -z "$box" ] || [ "${head#"$box"}" = "$head" ] || [ "$(value page)" != "$box" ] || [ -n "$(git -C "$top" status --porcelain)" ]; then
    echo "$name is of commit $box, and the checkout at ${head:0:12} differs from it, no release made"; exit 1
fi
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$name names no version, no release made"; exit 1; }

sh "$here/build.sh" "$payload" "$work" "IGconf_box_update_feed=https://api.github.com/repos/$REPO"
found=$(find "$work" -mindepth 2 -maxdepth 2 -name "$image.img")
[ -f "$found" ] || { echo "the builder left no $image.img under $work, no release made"; exit 1; }
zstd -q -T0 -15 "$found" -o "$out/$image.img.zst"
python3 -I "$here/manifest.py" "$out/$image.img.zst" \
    "https://github.com/$REPO/releases/download/v$version/$image.img.zst" "$out/$image.rpi-imager-manifest"

cp "$payload" "$out/"
commit=$(sed -n 's/.* checkout -q \([0-9a-f]\{40\}\)$/\1/p' "$top/tools/libboxsound/build-libboxsound.sh")
# A clone on a Windows drive belongs to another user as WSL sees it.
ff() { git -c safe.directory="$ffmpeg" -C "$ffmpeg" "$@"; }
ffv=$(ff show "$commit:RELEASE")
ff archive --format=tar --prefix="ffmpeg-$ffv/" "$commit" | gzip -9n > "$out/ffmpeg-$ffv-source.tar.gz"

sums=$(cd "$out" && sha256sum -- *)
echo "$sums" > "$out/SHA256SUMS"
echo "release v$version of $REPO in $out, image from $found"
cat "$out/SHA256SUMS"
