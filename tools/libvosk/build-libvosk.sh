#!/bin/bash
# Builds libvosk.so for linux-arm64, the speech library PadForge's voice macros
# load by the name libvosk (Vosk.dll, the managed package PadForge references).
# The Vosk package carries it for x64 Linux, Windows and macOS only.
#
#   usage: build-libvosk.sh SRC BUILD OUT
#
# SRC holds the five clones named below, BUILD is a new or empty folder on a
# Linux file system, and OUT takes libvosk.so and its SHA-256. It runs on a
# Debian 13 x64 host with g++- and gfortran-aarch64-linux-gnu, cmake,
# automake, autoconf, libtool, git and make, and takes about five minutes on
# 32 cores. The compiler and the C library are Debian 13's, as the box's are.
#
# The commits are the ones PadForge pins for its own library for Windows on
# Arm (tools/build-libvosk-arm64.sh). vosk-api f73088da is v0.3.38, the version
# of the managed package, and OpenBLAS 0b678b19 is v0.3.20, upstream's pin. The
# steps and flags are upstream's for a Linux board
# (vosk-api/travis/Dockerfile.dockcross, build-dockcross.sh and
# build-wheels-dockcross.sh). Each difference is marked DIFF with its reason.
set -euo pipefail

SRC=$(cd "${1:?the folder of clones}" && pwd)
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
# The clones may belong to another user, as they do on a mounted Windows disk.
export GIT_CONFIG_GLOBAL="$B/gitconfig"
git config --global --add safe.directory '*'
git config --global advice.detachedHead false
git config --global core.autocrlf false

# DIFF: the folder's name stays out of the messages the library carries, so
# it comes out the same wherever it is built.
map="-ffile-prefix-map=$B=."

K="$B/kaldi"
take() { # NAME COMMIT FOLDER
    git clone -q --no-checkout --no-hardlinks "$SRC/$1" "$3"
    git -C "$3" checkout -q "$2"
    echo "$1 at $(git -C "$3" rev-parse HEAD)"
}
take kaldi-vosk 8b7fecf92b329b7253d9d1cd97898c8b13f9aef3 "$K"
take OpenBLAS 0b678b19dc03f2a999d6e038814c4c50b9640a4e "$K/tools/OpenBLAS"
take clapack-vosk f4e1647de96343fb20eea08a9d4f0e0d04c31c51 "$K/tools/clapack"
take openfst-vosk 18e94e63870ebcf79ebb42b7035cd3cb626ec090 "$K/tools/openfst"
take vosk-api f73088da5840f9a382eb949f65cbfeaef901e983 "$B/vosk-api"

# OpenBLAS and CLAPACK, then OpenFST, side by side: none needs another.
blas() {
    # DIFF: CC names the cross compiler, which upstream's container sets, and
    # TARGET=ARMV8 is the code every 64-bit Raspberry Pi runs. gcc 14 refuses
    # the undeclared functions in the link test of OpenBLAS's shared library,
    # so CC lets them pass. Only the static library is linked below, but
    # Kaldi's configure wants to see the shared one.
    local flags=(TARGET=ARMV8 HOSTCC=gcc "CC=$T-gcc -Wno-implicit-function-declaration" FC=$T-gfortran AR=$T-ar
        RANLIB=$T-ranlib USE_LOCKING=1 USE_THREAD=0)
    make -C "$K/tools/OpenBLAS" "${flags[@]}" ONLY_CBLAS=1 -j "$JOBS" all
    # Without ONLY_CBLAS, as upstream installs it: the install then takes the
    # LAPACK headers Kaldi compiles against (OpenBLAS's Makefile.install).
    make -C "$K/tools/OpenBLAS" "${flags[@]}" PREFIX="$K/tools/OpenBLAS/install" install
}
clapack() {
    mkdir -p "$K/tools/clapack/BUILD"
    cd "$K/tools/clapack/BUILD"
    # DIFF: gcc 14 refuses the undeclared functions of this old C, which
    # gnu89 allows, and CMake 3.31 wants a policy floor, since the fork still
    # says cmake_minimum_required(VERSION 2.6).
    cmake -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release -DCMAKE_SYSTEM_NAME=Linux \
        -DCMAKE_SYSTEM_PROCESSOR=aarch64 -DCMAKE_CROSSCOMPILING=True -DCMAKE_C_COMPILER=$T-gcc \
        -DCMAKE_C_FLAGS="-std=gnu89 -fPIC" -DCMAKE_POSITION_INDEPENDENT_CODE=ON ..
    make -j "$JOBS" -C F2CLIBS
    make -j "$JOBS" -C BLAS
    make -j "$JOBS" -C SRC
}
fst() {
    cd "$K/tools/openfst"
    autoreconf -i
    CFLAGS="-g -O3 $map" CXXFLAGS="-O3 $map" ./configure --prefix="$K/tools/openfst" --enable-static --enable-shared --enable-far \
        --enable-ngram-fsts --enable-lookahead-fsts --with-pic --disable-bin --host=$T --build=x86_64-linux-gnu
    make -j "$JOBS"
    make install
}
blas > "$B/blas.log" 2>&1 & p1=$!
clapack > "$B/clapack.log" 2>&1 & p2=$!
fst > "$B/fst.log" 2>&1 & p3=$!
fail=0
wait $p1 || { echo "OpenBLAS failed"; tail -20 "$B/blas.log"; fail=1; }
wait $p2 || { echo "CLAPACK failed"; tail -20 "$B/clapack.log"; fail=1; }
wait $p3 || { echo "OpenFST failed"; tail -20 "$B/fst.log"; fail=1; }
[ $fail = 0 ] || exit 1
find "$K/tools/clapack/BUILD" -name '*.a' -exec cp -t "$K/tools/OpenBLAS/install/lib" {} +
echo "the math and transducer libraries are built, $(date +%T)"

# Kaldi, with upstream's flags. DIFF: --host with CXX names the cross
# compiler, where upstream edits configure for its container's.
cd "$K/src"
{
    CXX=$T-g++ CXXFLAGS="-O3 $map" ./configure --mathlib=OPENBLAS_CLAPACK --shared --use-cuda=no --host=$T
    make -j "$JOBS" depend
    make -j "$JOBS" online2 rnnlm
} > "$B/kaldi.log" 2>&1 || { echo "Kaldi failed"; tail -30 "$B/kaldi.log"; exit 1; }
echo "Kaldi is built, $(date +%T)"

# libvosk.so. DIFF: a symbol left undefined stops the link here and not a
# box's start.
cd "$B/vosk-api/src"
CXX=$T-g++ KALDI_ROOT="$K" EXTRA_CFLAGS="$map" EXTRA_LDFLAGS="-Wl,--no-undefined -lpthread -ldl -lm" make -j "$JOBS" > "$B/vosk.log" 2>&1 ||
    { echo "libvosk failed"; tail -30 "$B/vosk.log"; exit 1; }
cp libvosk.so "$OUT/libvosk.so"
( cd "$OUT" && sha256sum libvosk.so > libvosk.so.sha256 && cat libvosk.so.sha256 && ls -l libvosk.so )
$T-readelf -d "$OUT/libvosk.so" | grep NEEDED
