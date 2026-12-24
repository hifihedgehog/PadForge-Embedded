#!/bin/bash
# Runs usb-gadget/usbip-gadget.c in the harness of bridge-fuzz.c, on any Linux PC
# with gcc. No USB hardware, no module and no root.
#
#   usage: bridge-fuzz.sh asan|tsan SECONDS "SEEDS" [OPTION=N]...
#
# One run a seed, side by side, with the options of bridge-fuzz.c. asan finds
# memory errors and undefined behavior, and tsan two threads at one thing. A run
# that has not ended 15 s after its time is stuck and is killed.
set -u
kind=${1:?asan or tsan} seconds=${2:?seconds} seeds=${3:?seeds}
shift 3
here=$(cd "$(dirname "$0")" && pwd)
san=
[ "$kind" = asan ] && san="-fsanitize=address,undefined -fno-sanitize-recover=undefined"
[ "$kind" = tsan ] && san=-fsanitize=thread
[ -n "$san" ] || { echo "asan or tsan"; exit 2; }
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
fake="-Dmain=gadget_main -Dioctl=fake_ioctl -Dopen=fake_open -Dfopen=fake_fopen -Dclose=fake_close"
gcc -g -O1 -fno-omit-frame-pointer $san $fake -c "$here/../usb-gadget/usbip-gadget.c" -o "$out/gadget.o" &&
    gcc -g -O1 -fno-omit-frame-pointer $san "$here/bridge-fuzz.c" "$out/gadget.o" -o "$out/fuzz" -lpthread || exit 1
# The bridge's stop flag is a volatile int that its signal handler sets.
echo 'race:^stop$' > "$out/known"
export ASAN_OPTIONS=detect_leaks=0 UBSAN_OPTIONS=print_stacktrace=1
export TSAN_OPTIONS="second_deadlock_stack=1 suppressions=$out/known"
for s in $seeds; do
    (
        # tsan does not take every address layout a kernel gives.
        timeout -k 1 $((seconds + 15)) setarch -R "$out/fuzz" seed="$s" seconds="$seconds" "$@" > "$out/$s.log" 2> "$out/$s.err"
        r=$?
        [ $r -eq 137 ] && r="137, stuck"
        echo "seed $s exit $r" > "$out/$s.end"
    ) &
done
wait
cat "$out"/*.end
cat "$out"/*.err | grep '^HARNESS\|SUMMARY\|runtime error' | sort | uniq -c
! grep -qv 'exit 0$' "$out"/*.end
