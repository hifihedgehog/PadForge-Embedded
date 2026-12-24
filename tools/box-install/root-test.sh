#!/bin/sh
# Runs the box inside a test root on the board, the image's first check.
# The root shares the board's devices, its
# udev database and its network, and nothing else: /proc is mounted fresh,
# /sys and /dev are bound, /run/udev is bound read-only so SDL's libudev
# reads the board's device database, and the rest of /run stays the root's
# own, so nothing run in the root reaches the board's systemd. The box runs
# as IDS (chroot --userspec, numeric) with the extra groups GROUPS (numeric,
# comma-separated) and the environment ENV, for SECONDS. Every 5 s the
# script prints whether the page answers, how many hidraw and event nodes
# the box holds open, and whether the bridge runs. Then the box gets SIGTERM
# and up to 40 s to stop, as padforge-embedded.service gives it. Its output
# goes to LOG on the board. Stop padforge-embedded first: the box in the root
# takes the same port, pad and USB controller.
# Run with sudo. Usage:
#   root-test.sh ROOT SECONDS IDS GROUPS LOG 'ENV' 'COMMAND'
# COMMAND runs in the root through sh -c, under env -i ENV.
set -u
R=$(realpath "$1"); T=$2; IDS=$3; G=$4; L=$5; E=$6; C=$7
[ -d "$R/usr" ] || { echo "no root at $R"; exit 2; }
# By process name, since this script's own arguments name the box's files:
# the test setup's box runs under dotnet, an installed box as CoreCheck.
if pgrep -x dotnet > /dev/null || pgrep -x CoreCheck > /dev/null; then echo "a box already runs, nothing started"; exit 2; fi
# A process that has just left the root can hold /dev for a moment.
unmount() {
    for m in run/udev dev sys proc; do
        mountpoint -q "$R/$m" || continue
        umount -R "$R/$m" 2> /dev/null || { sleep 2; umount -R "$R/$m"; }
    done
    echo "mounts left under the root: $(grep -c " $R/" /proc/self/mountinfo)"
}
trap unmount EXIT
mount -t proc proc "$R/proc"
mount --rbind /sys "$R/sys" && mount --make-rslave "$R/sys"
mount --rbind /dev "$R/dev" && mount --make-rslave "$R/dev"
mkdir -p "$R/run/udev"
mount --bind /run/udev "$R/run/udev" && mount -o remount,bind,ro "$R/run/udev"
start=$(date +%s)
# chroot, env and sh -c ... exec each replace themselves, so $! is the box.
# shellcheck disable=SC2086
chroot --userspec="$IDS" --groups="$G" "$R" env -i $E sh -c "$C" > "$L" 2>&1 &
box=$!
echo "box started, pid $box"
held() { ls -l "/proc/$box/fd" 2>/dev/null | grep -c "$1"; }
# kill -0 succeeds on a child that exited and is not yet waited for.
alive() { s=$(awk '/^State:/ { print $2 }' "/proc/$box/status" 2> /dev/null); [ -n "$s" ] && [ "$s" != Z ]; }
while [ $(( $(date +%s) - start )) -lt "$T" ]; do
    sleep 5
    alive || { echo "t=$(( $(date +%s) - start )) the box exited"; break; }
    page=$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://localhost:8088/ || true)
    bridge=$(pgrep -x usbip-gadget > /dev/null && echo runs || echo none)
    echo "t=$(( $(date +%s) - start )) page $page, hidraw $(held hidraw), event $(held /dev/input/event), bridge $bridge"
done
if alive; then
    kill -TERM "$box"
    n=0
    while alive && [ $n -lt 40 ]; do sleep 1; n=$((n + 1)); done
    if alive; then echo "the box did not stop in 40 s, killing it"; kill -KILL "$box"; fi
    echo "stopped after $n s"
fi
wait "$box" 2> /dev/null
echo "exit status $?"
if pgrep -x usbip-gadget > /dev/null; then echo "the bridge outlived the box, stopping it"; pkill -TERM -x usbip-gadget; fi
