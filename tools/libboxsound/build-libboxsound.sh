#!/bin/bash
# Builds libboxsound.so for linux-arm64, the box's decoder of AAC, M4A and WMA
# sound files (boxsound.c beside this script).
#
#   usage: build-libboxsound.sh FFMPEG BUILD OUT
#
# FFMPEG is a clone of https://github.com/FFmpeg/FFmpeg that holds the commit
# below, BUILD is a new or empty folder on a Linux file system, and OUT takes
# libboxsound.so and its SHA-256. It runs on a Debian 13 x64 host with
# gcc-aarch64-linux-gnu, git and make, in under a minute on 32 cores. The
# compiler and the C library are Debian 13's, as the box's are.
#
# The commit is FFmpeg's release n7.1.6, the release Debian 13 ships. Only
# the readers of ADTS, MP4 and ASF files and the decoders of the sounds in
# them are built, with no program, protocol or outside library, and without
# --enable-gpl, so FFmpeg's part stays under the LGPL, version 2.1 or later.
# Debian's own packages of the same release weigh 118 MB installed for the
# libraries and 399 MB for the ffmpeg program.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
SRC=$(cd "${1:?the clone of FFmpeg}" && pwd)
mkdir -p "${2:?the build folder}" "${3:?the output folder}"
B=$(cd "$2" && pwd)
OUT=$(cd "$3" && pwd)
JOBS=${JOBS:-$(nproc)}
T=aarch64-linux-gnu
if [ -n "$(ls -A "$B")" ]; then
    echo "$B is not empty. Give this script a new or empty build folder." >&2
    exit 1
fi

# From here on, so git does not read a checkout this script was started in.
cd "$B"
# The clone may belong to another user, as it does on a mounted Windows disk.
export GIT_CONFIG_GLOBAL="$B/gitconfig"
git config --global --add safe.directory '*'
git config --global advice.detachedHead false
git config --global init.defaultBranch main
git config --global core.autocrlf false
git clone -q --no-checkout --no-hardlinks "$SRC" "$B/ffmpeg"
git -C "$B/ffmpeg" checkout -q bfc1195a2bc9b3d88cd4d1fddfb23193a6ef08ee
echo "FFmpeg $(cat "$B/ffmpeg/RELEASE") at $(git -C "$B/ffmpeg" rev-parse HEAD)"

cd "$B/ffmpeg"
# The unused functions of a static library go at the link with sections. The
# file and build paths stay out of the library, so it holds no name of the
# machine that built it. The last two are the compiler's guards for buffers
# (box-install/install.sh), since a sound can come with somebody else's profile.
flags="-ffunction-sections -fdata-sections -ffile-prefix-map=$B=. -fstack-protector-strong -D_FORTIFY_SOURCE=3"
{
    ./configure --prefix="$B/install" --enable-cross-compile --cross-prefix=$T- --arch=aarch64 --target-os=linux \
        --disable-everything --disable-programs --disable-doc --disable-network --disable-autodetect --disable-iconv \
        --disable-avdevice --disable-avfilter --disable-swscale --disable-swresample --disable-postproc \
        --disable-debug --enable-pic --extra-cflags="$flags" \
        --enable-demuxer=aac,mov,asf --enable-parser=aac \
        --enable-decoder=aac,alac,wmav1,wmav2,wmapro,wmalossless,wmavoice
    make -j "$JOBS"
    make install
} > "$B/ffmpeg.log" 2>&1 || { echo "FFmpeg failed"; tail -30 "$B/ffmpeg.log"; exit 1; }
grep '^License:' "$B/ffmpeg.log" | sort -u

# Only boxsound.c's three calls are visible, so nothing else in the program
# can meet FFmpeg's names here.
$T-gcc -O2 -Wall -Wextra -Werror $flags -fPIC -shared -fvisibility=hidden -I"$B/install/include" \
    -o "$OUT/libboxsound.so" "$here/boxsound.c" -L"$B/install/lib" -lavformat -lavcodec -lavutil -lm -pthread \
    -Wl,--exclude-libs,ALL -Wl,-Bsymbolic -Wl,--gc-sections -Wl,--no-undefined -Wl,-soname,libboxsound.so -s
( cd "$OUT" && sha256sum libboxsound.so > libboxsound.so.sha256 && cat libboxsound.so.sha256 && ls -l libboxsound.so )
$T-readelf -d "$OUT/libboxsound.so" | grep NEEDED
$T-nm -D --defined-only "$OUT/libboxsound.so"
