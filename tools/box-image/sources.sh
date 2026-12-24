#!/usr/bin/env bash
# Finds the source of every Debian and Raspberry Pi package in an image, for
# the release that gives the image away.
#
# The image's own package database names the source package and version each
# installed package was built from, and those built into one (Built-Using).
# The archives the image itself names give their files, checked with the
# image's own keys. OUT/image-sources.txt gets the files of each with their
# SHA-256 and address. For Debian that is snapshot.debian.org at the time of
# the image, since Debian's archive drops a version when the next one comes.
# With fetch, apt also downloads and checks the files, and OUT gets
# image-sources-debian.tar and image-sources-raspberrypi.tar.
#
# Run it when the image is made: each archive's index names only its current
# versions, and one that is gone from there ends the script.
#
#   usage: sources.sh ROOT OUT [fetch]     on Debian or Ubuntu, ROOT being a
#                                          folder with the image's etc/apt,
#                                          usr/share/keyrings and var/lib/dpkg,
#                                          as release.sh takes them out
set -euo pipefail
root="${1:?the folder with the files of the image}"
out="${2:?the output folder}"
fetch="${3:-}"
# Built from a clone by rpi-preseed-deb.sh, so no archive has it.
own=rpi-preseed
root="$(cd "$root" && pwd)"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
rm -rf "${out:?}/debian" "$out/raspberrypi"
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT
mkdir -p "$t/etc/apt.conf.d" "$t/etc/preferences.d" "$t/etc/sources.list.d" "$t/state/lists/partial" "$t/cache/archives/partial"
for f in "$root"/etc/apt/sources.list.d/*.sources; do
    sed -e 's/^Types:.*/Types: deb-src/' -e "s|^Signed-By: */|Signed-By: $root/|" "$f" > "$t/etc/sources.list.d/${f##*/}"
done
: > "$t/state/status"
cat > "$t/apt.conf" <<X
Dir::Etc "$t/etc";
Dir::State "$t/state";
Dir::State::status "$t/state/status";
Dir::Cache "$t/cache";
Acquire::Languages "none";
APT::Sandbox::User "root";
X
export APT_CONFIG="$t/apt.conf"
apt-get -qq update

query() { dpkg-query --admindir="$root/var/lib/dpkg" -W -f "$1"; }
{
    query '${source:Package} ${source:Version}\n'
    query '${Built-Using}\n' | tr ',' '\n' | sed -n 's/^ *\([^ ]*\) (= \([^)]*\)).*/\1 \2/p'
} | sort -u > "$t/want"
at="$(date -u -d "@$(stat -c %Y "$root/var/lib/dpkg/status")" +%Y%m%dT%H%M%SZ)"
: > "$t/gone"
while read -r s v; do
    [ "$s" != "$own" ] || continue
    apt-get source --print-uris --only-source "$s=$v" 2> /dev/null | sed -n "s/^'\([^']*\)' [^ ]* \([0-9]*\) SHA256:\([0-9a-f]*\).*/\3 \2 \1/p" > "$t/files" || true
    [ -s "$t/files" ] || { echo "$s $v" >> "$t/gone"; continue; }
    printf '\n%s %s\n' "$s" "$v"
    sed -e 's/^\([^ ]*\) \([^ ]*\) /\1  /' -e "s|http://deb.debian.org/\([a-z-]*\)/|https://snapshot.debian.org/archive/\1/$at/|" "$t/files"
    if [ "$fetch" = fetch ]; then
        d=debian
        ! grep -q '//archive\.raspberrypi\.com/' "$t/files" || d=raspberrypi
        mkdir -p "$out/$d"
        (cd "$out/$d" && apt-get -qq source --download-only --only-source "$s=$v" >&2)
    fi
done < "$t/want" > "$t/list"
if [ -s "$t/gone" ]; then
    echo "no archive names the source of these any more:"; cat "$t/gone"
    exit 1
fi
{
    echo "The source of the Debian and Raspberry Pi packages in the image, $(grep -c '^$' "$t/list") source packages."
    echo "Each file has its SHA-256 and its address. $own is built from its own source, which NOTICES names."
    cat "$t/list"
} > "$out/image-sources.txt"
if [ "$fetch" = fetch ]; then
    # Every file the list names is there, as the list says it is.
    awk 'NF == 2 && length($1) == 64 {n = $2; sub(".*/", "", n); print $1 "  " n}' "$t/list" | sort -u | while read -r h n; do
        n="$(printf '%b' "${n//%/\\x}")"
        f="$(ls "$out"/*/"$n" 2> /dev/null | head -1)"
        [ -n "$f" ] && [ "$(sha256sum < "$f" | cut -d' ' -f1)" = "$h" ] || { echo "$n is not there as the list has it"; exit 1; }
    done
    for d in debian raspberrypi; do
        [ -d "$out/$d" ] || continue
        tar -C "$out" --sort=name --owner=0 --group=0 --numeric-owner -cf "$out/image-sources-$d.tar" "$d"
        rm -r "${out:?}/$d"
    done
fi
ls -l "$out" | awk 'NR > 1 {print $5, $NF}'
