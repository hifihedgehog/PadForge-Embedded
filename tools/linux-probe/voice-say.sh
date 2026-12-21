#!/bin/sh
# Says recorded phrases to a board again and again, as a person at a
# microphone does. The microphone is Linux's loopback sound card
# (snd-aloop): what plays on one of its two devices is heard on the other.
#
#   usage: voice-say.sh SECONDS GAP WAV...
#
# Loads the card with one pair of ends, plays the WAV files in turn on its
# second device with GAP seconds after each until SECONDS have passed, and
# leaves the card loaded. The box lists a card when its service starts, so
# load the card first (SECONDS 0) and restart the service. "sudo rmmod
# snd-aloop", once the service has stopped, takes the card away.
set -eu
seconds=${1:?seconds}
gap=${2:?the gap in seconds}
shift 2
if ! grep -q Loopback /proc/asound/cards; then
    sudo -n modprobe snd-aloop pcm_substreams=1
fi
end=$(($(date +%s) + seconds))
while [ "$(date +%s)" -lt "$end" ]; do
    for wav in "$@"; do
        aplay -q -D plughw:CARD=Loopback,DEV=1 "$wav"
        sleep "$gap"
    done
done
