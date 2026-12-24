#!/usr/bin/env bash
# Makes the files of a release from a payload that box-install/payload.sh made
# from this checkout:
#
#   padforge-embedded-pi4.img.zst               the image
#   padforge-embedded-pi4.rpi-imager-manifest   its entry for Raspberry Pi Imager
#   padforge-embedded-COMMIT-arm64.tar.gz       the payload itself
#   SHA256SUMS                                  the checksums of all the others
#
# and the source that licenses ask for, by the names NOTICES gives:
#
#   ffmpeg-VERSION-source.tar.gz                the sound decoders
#   steamkit2-VERSION-source.tar.gz             the Steam client library
#   image-sources.txt, image-sources-*.tar      the image's packages, sources.sh
#
#   usage: [REPO=OWNER/NAME] [IMAGE_URL=URL] [IMAGE_SOURCES=list]
#          release.sh PAYLOAD SOURCES WORK_DIR OUT
#
# It runs where build.sh does and builds the image with it, so RPI_IMAGE_GEN
# and RPI_PRESEED are the same. SOURCES is the folder with the clones FFmpeg,
# SteamKit and SteamTracking-Protobufs. Neither WORK_DIR nor OUT may exist, so
# no file of an earlier build can end up in a release.
#
# REPO is the GitHub repository that holds the release. An installed box asks
# it for updates, and Imager downloads the image from its release, whose tag
# is v and PadForge's version in the payload. The payload has to carry the
# repository's address (payload.sh, UPDATEFEED), since a system it is installed
# on by hand gets the address from nowhere else. The image gets it the same way.
#
# A development build gives two more. IMAGE_URL is the address Imager downloads
# its image from, since it has no release of its own version. With
# IMAGE_SOURCES=list, image-sources.txt lists the packages' source and nothing
# of it is fetched. Most builds have the packages of the one before, so
# .github/workflows/build.yml gives a set of packages one release for all the
# builds that have it. sources.sh fetches it from WORK_DIR/packages.
set -euo pipefail
REPO=${REPO:-hifihedgehog/PadForge-Embedded}
case ${IMAGE_SOURCES:-fetch} in fetch | list) ;; *) echo "IMAGE_SOURCES is $IMAGE_SOURCES, neither fetch nor list"; exit 2 ;; esac
[ $# -eq 4 ] || { sed -n '2,/^set/p' "$0" | sed '$d'; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
top=$(cd "$here/../.." && pwd)
payload=$(realpath -e "$1")
sources=$(realpath -e "$2")
for d in "$3" "$4"; do
    [ ! -e "$d" ] || { echo "$d is there already, no release made"; exit 1; }
done
mkdir -p "$3" "$4"
work=$(realpath "$3")
out=$(realpath "$4")
image=padforge-embedded-pi4
PATH=$PATH:/usr/sbin:/sbin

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
feed=https://api.github.com/repos/$REPO
if [ "$(tar -xzOf "$payload" "$name/update.json" 2> /dev/null)" != "{\"feed\": \"$feed\"}" ]; then
    echo "$name does not carry the update address $feed, no release made. Make it with UPDATEFEED=$feed payload.sh"; exit 1
fi

# A clone on a Windows drive belongs to another user as WSL sees it.
from() { git -c safe.directory="$sources/$1" -C "$sources/$1" "${@:2}"; }
commit=$(sed -n 's/.* checkout -q \([0-9a-f]\{40\}\)$/\1/p' "$top/tools/libboxsound/build-libboxsound.sh")
ffv=$(from FFmpeg show "$commit:RELEASE")
from FFmpeg archive --format=tar --prefix="ffmpeg-$ffv/" "$commit" | gzip -9n > "$out/ffmpeg-$ffv-source.tar.gz"
# The commit that SteamKit2's package names, with the protocol definitions at
# the commit it pins.
skv=3.5.0
commit=49387aec55c24104946af7a7b160148358e538b4
grep -q "Include=\"SteamKit2\" Version=\"$skv\"" "$top"/tools/box/model/*.csproj || { echo "the program's SteamKit2 is not $skv, no release made"; exit 1; }
pin=$(from SteamKit rev-parse "$commit:Resources/Protobufs")
from SteamKit archive --format=tar --prefix="SteamKit-$skv/" "$commit" > "$work/steamkit.tar"
from SteamTracking-Protobufs archive --format=tar --prefix="SteamKit-$skv/Resources/Protobufs/" "$pin" > "$work/protobufs.tar"
tar -A -f "$work/steamkit.tar" "$work/protobufs.tar"
gzip -9n < "$work/steamkit.tar" > "$out/steamkit2-$skv-source.tar.gz"

sh "$here/build.sh" "$payload" "$work"
found=$(find "$work" -mindepth 2 -maxdepth 2 -name "$image.img")
[ -f "$found" ] || { echo "the builder left no $image.img under $work, no release made"; exit 1; }
zstd -q -T0 -15 "$found" -o "$out/$image.img.zst"
python3 -I "$here/manifest.py" "$out/$image.img.zst" \
    "${IMAGE_URL:-https://github.com/$REPO/releases/download/v$version/$image.img.zst}" "$out/$image.rpi-imager-manifest"

cp "$payload" "$out/"

# The image's package database, and the addresses and keys of its archives.
# debugfs reads them without a mount, which only root could make.
root=$work/packages
start=$(sfdisk -J "$found" | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["partitiontable"]["partitions"][1]["start"] * 512)')
for d in etc/apt usr/share/keyrings var/lib/dpkg; do
    mkdir -p "$root/${d%/*}"
    debugfs -R "rdump /$d $root/${d%/*}" "$found?offset=$start" 2> /dev/null
done
bash "$here/sources.sh" "$root" "$out" "${IMAGE_SOURCES:-fetch}"

sums=$(cd "$out" && sha256sum -- *)
echo "$sums" > "$out/SHA256SUMS"
echo "PadForge Embedded $version for $REPO in $out, image from $found"
cat "$out/SHA256SUMS"
