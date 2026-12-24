#!/bin/sh
# Runs CoreCheck --capture on a board (tools/box/corecheck/CaptureCheck.cs),
# several captures of one microphone at once.
#
#   usage: capture-check.sh CORECHECK [share|busy|unplug]...
#
# The microphone is Linux's loopback sound card with one substream to a device.
# What plays on its first device is heard on its second. The script loads the
# card if it is not there, feeds it a sound whose left channel counts its frames
# and whose right is a 997 Hz tone, runs the steps named, and takes the card away
# again if it loaded it. busy holds the microphone with arecord first, then lets
# it go. unplug takes the card from its driver while two captures read it and
# gives it back.
set -u
check=${1:?the CoreCheck program}
shift
[ $# -gt 0 ] || set -- share busy unplug
mic=capture:plughw:CARD=Loopback,DEV=1
loaded=
if ! grep -q Loopback /proc/asound/cards; then
    sudo -n modprobe snd-aloop pcm_substreams=1 || exit 1
    loaded=1
fi

feed() {
    tries=0
    until play; do
        tries=$((tries + 1))
        [ $tries -lt 10 ] || { echo "nothing can play on the loopback card"; exit 1; }
    done
}

# Another program can hold the new card for a moment, and then aplay ends at once.
play() {
    python3 -c '
import array, math, sys
n = 0
try:
    while True:
        a = array.array("i", bytes(8 * 4800))
        for i in range(4800):
            a[2 * i] = ((n + i) & 0x7FFFFF) << 8
            a[2 * i + 1] = int(math.sin(2 * math.pi * 997 * (n + i) / 48000) * 0x40000000)
        n += 4800
        sys.stdout.buffer.write(a.tobytes())
except BrokenPipeError:
    pass
' | aplay -q -D hw:Loopback,0,0 -f S32_LE -r 48000 -c 2 -t raw --buffer-time=400000 - &
    player=$!
    sleep 1
    kill -0 "$player" 2> /dev/null
}

stop() {
    pkill -x aplay
    wait
}

for step in "$@"; do
    feed
    case "$step" in
    busy)
        arecord -q -D hw:Loopback,1,0 -f S32_LE -r 48000 -c 2 -t raw /dev/null &
        sleep 1
        "$check" --capture busy "$mic"
        pkill -x arecord
        sleep 0.5
        "$check" --capture busy "$mic"
        ;;
    unplug)
        "$check" --capture unplug "$mic" &
        pid=$!
        sleep 4
        sudo -n sh -c 'echo snd_aloop.0 > /sys/bus/platform/drivers/snd_aloop/unbind' &
        sleep 3
        grep -q Loopback /proc/asound/cards && echo "the card is still there" || echo "the card is gone"
        sudo -n sh -c 'echo snd_aloop.0 > /sys/bus/platform/drivers/snd_aloop/bind'
        sleep 1
        pkill -x aplay
        feed
        while kill -0 "$pid" 2> /dev/null; do sleep 0.5; done
        ;;
    share)
        "$check" --capture share "$mic"
        ;;
    esac
    stop
done
[ -z "$loaded" ] || sudo -n rmmod snd-aloop
