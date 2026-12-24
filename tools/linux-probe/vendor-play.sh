#!/bin/sh
# Plugs vendor-board's devices in one after another for about 22 s each, and
# holds one control of each and lets it go, 0.8 s apart, for the Devices page's
# check (clicks/devices-vendorusb.js). It waits for a
# page to connect to the box, and 7 s more for the page to draw.
#
# Usage: vendor-play.sh [DEVICE...]     run beside vendor-board, on a board
# with raw_gadget loaded and dummy_hcd loaded with num=2.
cd "$(dirname "$0")" || exit 1
play() {
    d=$1; on=$2; off=$3
    # Who holds the device, 3 s after it is plugged in.
    ( sleep 3; s=/sys/bus/usb/devices/4-1
      n=$(printf '/dev/bus/usb/%03d/%03d' "$(cat $s/busnum)" "$(cat $s/devnum)")
      echo "$(date +%H:%M:%S) $d $(cat $s/idVendor):$(cat $s/idProduct) node $(stat -c '%G %a' "$n") held by $(basename "$(readlink $s:1.0/driver)")$([ -e $s:1.1 ] && echo " and $(basename "$(readlink $s:1.1/driver)")")" ) &
    { printf '%b' "$4"
      for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do printf '%b\n' "$on"; sleep 0.8; printf '%b\n' "$off"; sleep 0.8; done
      echo state; sleep 0.2
    } | sudo -n ./vendor-board "$d" > "play-$d.out" 2>&1
    echo "$(date +%H:%M:%S) $d unplugged, its last word: $(tail -1 "play-$d.out")"
    sleep 1
}
until ss -tnH state established 'sport = :8088' | grep -q .; do sleep 0.2; done
sleep 7
t='set 20 e8 3\nset 2c 5a\nset 26 9c ff\n'
for d in ${*:-ergodex chmfp tacx1932 tacx1904 trackir2 trackir3 prodikeys}; do
    case $d in
    ergodex) play $d 'send 3 1 1 5' 'send 3 1 1 0';;
    chmfp) play $d 'send 10 0 0 0 0 0 0 0' 'send 0 0 0 0 0 0 0 0';;
    tacx*) play $d 'set 12 0 4\nset c 78 4' 'set 12 0 c\nset c 78 0' "$t";;
    trackir*) play $d 'dot 40 40 2' 'dot';;
    prodikeys) play $d 'send 3 54 40 0 0 0 0' 'send 3 94 0 0 0 0 0';;
    esac
done
