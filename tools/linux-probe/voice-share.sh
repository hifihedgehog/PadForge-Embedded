#!/bin/sh
# Says a recorded phrase and plays a low burst after it, again and again, on
# Linux's loopback sound card, for two of the box's captures of one microphone
# (tools/box/page-check/clicks/devices-voice-shared.js). Each round is
# four seconds: the phrase, silence to 2.8 s, half a second of 45 Hz, silence.
#
#   usage: voice-share.sh SECONDS WAV
#
# Plays on the card's first device, whose sound its second device's microphone
# hears. Load the card before the box's service starts, with one substream to a
# device: modprobe snd-aloop pcm_substreams=1. While it plays it prints the state
# of both microphones each time one changes.
set -eu
seconds=${1:?seconds}
wav=${2:?a WAV file, 48000 Hz, 16 bits, one channel}
python3 -c '
import array, math, sys, wave
w = wave.open(sys.argv[2])
assert (w.getframerate(), w.getsampwidth(), w.getnchannels()) == (48000, 2, 1)
said = array.array("h", w.readframes(w.getnframes()))
assert len(said) < 48000 * 2.8
one = array.array("h", said.tobytes() + bytes(2 * (48000 * 4 - len(said))))
for i in range(24000):
    one[134400 + i] = int(12000 * math.sin(2 * math.pi * 45 * i / 48000) * min(1, i / 2400, (24000 - i) / 2400))
try:
    for _ in range(int(sys.argv[1]) // 4):
        sys.stdout.buffer.write(one.tobytes())
except BrokenPipeError:
    pass
' "$seconds" "$wav" | aplay -q -D plughw:CARD=Loopback,DEV=0 -f S16_LE -r 48000 -c 1 -t raw - &
was=
while kill -0 $! 2> /dev/null; do
    now="first $(head -n 1 /proc/asound/Loopback/pcm0c/sub0/status), second $(head -n 1 /proc/asound/Loopback/pcm1c/sub0/status)"
    [ "$now" = "$was" ] || echo "$(date -u +%H:%M:%S.%3N) $now"
    was=$now
    sleep 0.1
done
