#!/bin/bash
# Builds the box's SDL library on an x64 Debian, WSL's included, from the SDL
# fork's own sources. The fork's checkout is read with git archive and never
# written to. Two builds come out in OUT_DIR:
#
#   plain/libSDL3.so.0   the fork as it is. It comes out byte for byte the
#                        library that a build on a Raspberry Pi with the same
#                        options makes.
#   box/libSDL3.so.0     the same with sdl-box.h put in front of two files, so
#                        that the Wii driver does on the box what it does on
#                        Windows. The header says which parts. It has the
#                        compiler's guards for buffers too (install.sh says
#                        why).
#
# It needs git, make, cmake and gcc-aarch64-linux-gnu. The arm64
# headers and libraries SDL looks for (udev, libusb, OpenGL and EGL) are
# fetched with apt-get download into WORK and unpacked there, so the packages of
# the system stay as they are. SDL loads those libraries when it runs, so the
# build needs only their headers. Without the OpenGL ones it comes out 2 KB
# smaller.
#
# To ship a build, copy it to INPUTS/sdl/libSDL3.so.0 with its .sha256 beside
# it (payload.sh).
#
# usage: sdl-build.sh SDL_CHECKOUT OUT_DIR [COMMIT]
set -eu
[ $# -ge 2 ] || { sed -n '2,/^set/p' "$0" | sed '$d'; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
sdl=$(cd "$1" && pwd)
mkdir -p "$2"
out=$(cd "$2" && pwd)
commit=${3:-a322fcfced}
work=${WORK:-$HOME/box-sdl}
root=$work/root
rm -rf "$work/src" "$work/plain" "$work/box"
mkdir -p "$work"/lists/partial "$work"/cache/archives/partial "$work/debs" "$work/src" "$root"
cd "$work"

arm64() {
    apt-get -q -o Dir::State::lists="$work/lists" -o Dir::Cache="$work/cache" \
        -o Dir::State::status="$work/status" -o APT::Architecture=arm64 -o APT::Architectures::=arm64 "$@"
}
if [ ! -e "$root/usr/include/GL/gl.h" ]; then
    : > status
    arm64 update > apt.log 2>&1
    (cd debs && arm64 download libudev-dev libudev1 libusb-1.0-0-dev libusb-1.0-0 libgl-dev libegl-dev libgles-dev >> ../apt.log 2>&1)
    for d in debs/*.deb; do dpkg-deb -x "$d" "$root"; done
fi

git -c safe.directory='*' -C "$sdl" archive "$commit" | tar -x -C src
cat > cross.cmake <<END
set(CMAKE_SYSTEM_NAME Linux)
set(CMAKE_SYSTEM_PROCESSOR aarch64)
set(CMAKE_C_COMPILER aarch64-linux-gnu-gcc)
set(CMAKE_CXX_COMPILER aarch64-linux-gnu-g++)
set(CMAKE_FIND_ROOT_PATH $root /usr/aarch64-linux-gnu)
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
set(CMAKE_LIBRARY_ARCHITECTURE aarch64-linux-gnu)
set(CMAKE_C_FLAGS_INIT "-I$root/usr/include")
END
cat > box.cmake <<END
add_compile_options(-fstack-protector-strong -D_FORTIFY_SOURCE=3)
set_source_files_properties($work/src/src/joystick/hidapi/SDL_hidapi_wii.c PROPERTIES COMPILE_OPTIONS "-include;$here/sdl-box.h;-DBOX_WII_DRIVER")
set_source_files_properties($work/src/src/joystick/SDL_gamepad.c PROPERTIES COMPILE_OPTIONS "-include;$here/sdl-box.h;-DBOX_GAMEPAD")
END
export PKG_CONFIG_SYSROOT_DIR="$root" PKG_CONFIG_LIBDIR="$root/usr/lib/aarch64-linux-gnu/pkgconfig:$root/usr/share/pkgconfig"

one() {
    local name=$1
    shift
    cmake -S src -B "$name" -DCMAKE_TOOLCHAIN_FILE="$work/cross.cmake" -DCMAKE_BUILD_TYPE=Release -DSDL_TESTS=OFF \
        -DSDL_X11=OFF -DSDL_WAYLAND=OFF -DSDL_UNIX_CONSOLE_BUILD=ON "$@" > "$name.cmake.log" 2>&1
    make -C "$name" -j"$(nproc)" SDL3-shared > "$name.make.log" 2>&1
    mkdir -p "$out/$name"
    cp -L "$name/libSDL3.so.0" "$out/$name/libSDL3.so.0"
    (cd "$out/$name" && sha256sum libSDL3.so.0 > libSDL3.so.0.sha256 && echo "$name $(stat -c %s libSDL3.so.0) bytes $(cut -c1-16 libSDL3.so.0.sha256)")
}
one plain
one box -DCMAKE_PROJECT_SDL3_INCLUDE="$work/box.cmake"
