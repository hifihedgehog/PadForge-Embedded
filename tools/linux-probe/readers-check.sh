#!/bin/bash
# Builds one of the harnesses for the box's controller readers with a
# sanitizer and runs it with many seeds, as many at once as there are cores.
#
#   readers-check.sh FOLDER HARNESS KIND SEEDS [ARGUMENTS]
#
# FOLDER holds src and lib as box-install/payload.sh lays them out. HARNESS is
# ble-peer, ble-search, usb-readers or port-readers, and ARGUMENTS are the ones
# its first comment gives after the seed. KIND is asan for memory and undefined behavior,
# tsan for threads, or cov for gcov's counts. The build and what each run
# printed stay in a new folder HARNESS-KIND here, and the last lines count how
# the runs ended.
set -e
folder=$(cd "$1" && pwd) harness=$2 kind=$3 seeds=$4
shift 4
here=$(cd "$(dirname "$0")" && pwd)
src=$folder/src
case $kind in
asan) flags=(-fsanitize=address,undefined -fno-sanitize-recover=undefined) ;;
tsan) flags=(-fsanitize=thread) ;;
cov) flags=(--coverage) ;;
*)
    echo "no such kind: $kind"
    exit 2 ;;
esac
# The calls a harness answers in place of the kernel, the C library or SDL
case $harness in
ble-peer)
    files=("$src/sdlble/gatt.c")
    flags+=(-I"$src/sdlble" -I"$src/sdlble/winrt" -I"$src/sdlble/include")
    calls=(socket bind setsockopt connect poll SDL_WaitConditionTimeout) ;;
ble-search)
    files=("$src/sdlble/bus.c")
    flags+=(-I"$src/sdlble" -I"$src/sdlble/winrt" -I"$src/sdlble/include")
    calls=(poll) ;;
usb-readers)
    files=("$src"/sdlbox/*.c)
    flags+=(-I"$src/sdlbox")
    calls=(open close ioctl opendir readdir closedir inotify_init1 inotify_add_watch clock_gettime nanosleep
           SDL_SetJoystickVirtualAxis SDL_SetJoystickVirtualButton SDL_SetJoystickVirtualHat) ;;
port-readers)
    files=("$src"/sdlbox/*.c "$src"/sdlble/haptic/hidapi/*.c)
    flags+=(-I"$src/sdlbox" -I"$src/sdlble" -I"$src/sdlble/include"
            '-DDEV_FOLDER=({ const char *dev_folder(void); dev_folder(); })')
    calls=(dlopen clock_gettime poll write ioctl) ;;
*)
    echo "no such harness: $harness"
    exit 2 ;;
esac
rm -rf "$harness-$kind"
mkdir "$harness-$kind"
cd "$harness-$kind"
for file in "$here/$harness.c" "${files[@]}"; do
    gcc -g -O1 -Wall "${flags[@]}" -c "$file" &
done
wait
gcc "${flags[@]}" -rdynamic -o run ./*.o -L"$folder/lib" -l:libSDL3.so.0 -Wl,-rpath,"$folder/lib" -ldl -lpthread -lm \
    "${calls[@]/#/-Wl,--wrap=}"
export ASAN_OPTIONS=detect_stack_use_after_return=1
run=(./run)
if [ "$kind" = tsan ]; then
    run=(setarch -R ./run) # it cannot place its own memory with addresses drawn at random
fi
one()
{
    "${run[@]}" "$@" > "$1.txt" 2>&1 && echo clean > "$1.end" || echo "exit $?" > "$1.end"
}
for seed in $(seq "$seeds"); do
    while [ "$(jobs -rp | wc -l)" -ge "$(nproc)" ]; do wait -n; done
    one "$seed" "$@" &
done
wait
sort ./*.end | uniq -c
grep -h "runtime error\|FAILED\|SUMMARY" ./*.txt | sed 's/0x[0-9a-f]*/X/g; s/(BuildId.*//' | sort | uniq -c | sort -rn | head -20 || true
