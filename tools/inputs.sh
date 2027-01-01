#!/usr/bin/env bash
# Makes the files that box-install/payload.sh takes from INPUTS (../inputs
# beside this repository unless given), from the clones sources.sh makes:
#
#   sdl/      SDL for the box (box-install/sdl-build.sh)
#   ffmpeg/   the decoders of sound files (libboxsound/build-libboxsound.sh)
#   vosk/     the speech recognizer (libvosk/build-libvosk.sh) and PadForge's
#             English model, packed (libvosk/pack-model.py)
#   assets/   PadForge's 2D pictures as they are and its 3D models packed for
#             the browser with what controller shells are laid over
#             (box/pack3d.py), listed in assets.sha256
#
#   usage: [SOURCES=...] [INPUTS=...] inputs.sh
#
# A part is made again only when what it is made from has changed, which the
# file PART.made in INPUTS holds. It runs on Debian 13 on an x64 machine with
# the packages BUILDING.md names. The speech recognizer takes the longest,
# five minutes on 32 cores and half an hour on GitHub's machine.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
top="$(cd "$here/.." && pwd)"
[ ! -f "$top/tools/local.sh" ] || . "$top/tools/local.sh"
S="$(cd "${SOURCES:-$top/../sources}" && pwd)"
mkdir -p "${INPUTS:-$top/../inputs}"
I="$(cd "${INPUTS:-$top/../inputs}" && pwd)"
. "$here/box/padforge.source"
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT

pf() { git -c safe.directory='*' -C "$S/PadForge" "$@"; }
sums() { (cd "$here" && sha256sum "$@"); }
# made PART: true when PART was made from what the standard input says. The
# file is written when the part is done (is).
made() {
    cat > "$t/$1.want"
    cmp -s "$t/$1.want" "$I/$1.made" || { rm -f "$I/$1.made"; echo "making $1, $(date +%T)"; return 1; }
    echo "$1 is made already"
}
is() { cp "$t/$1.want" "$I/$1.made"; }

if ! sums box-install/sdl-build.sh box-install/sdl-box.h | made sdl; then
    WORK="$t/sdl" bash "$here/box-install/sdl-build.sh" "$S/SDL-hifihedgehog" "$t/sdl-out"
    mkdir -p "$I/sdl"
    cp "$t"/sdl-out/box/libSDL3.so.0 "$t"/sdl-out/box/libSDL3.so.0.sha256 "$I/sdl/"
    is sdl
fi
if ! sums libboxsound/build-libboxsound.sh libboxsound/boxsound.c | made ffmpeg; then
    bash "$here/libboxsound/build-libboxsound.sh" "$S/FFmpeg" "$t/sound" "$I/ffmpeg"
    is ffmpeg
fi
if ! sums libvosk/build-libvosk.sh | made vosk; then
    bash "$here/libvosk/build-libvosk.sh" "$S" "$t/vosk" "$I/vosk"
    is vosk
fi
model=PadForge.App/VoiceModels/vosk-model-small-en-us-0.15.zip
if ! { sums libvosk/pack-model.py; pf rev-parse "$PFCOMMIT:$model"; } | made model; then
    mkdir -p "$I/vosk"
    pf show "$PFCOMMIT:$model" > "$t/${model##*/}"
    python3 -I -B "$here/libvosk/pack-model.py" "$t/${model##*/}" "$I/vosk"
    is model
fi
art=(PadForge.App/2DModels PadForge.App/3DModels PadForge.App/Models3D)
if ! { sums box/pack3d.py; pf rev-parse "${art[@]/#/$PFCOMMIT:}"; } | made assets; then
    pf archive "$PFCOMMIT" "${art[@]}" | tar -x -C "$t"
    rm -rf "$I/assets" "$I/assets.sha256"
    mkdir -p "$I/assets/img"
    cp -r "$t/PadForge.App/2DModels" "$I/assets/img/"
    python3 -I -B "$here/box/pack3d.py" "$t/PadForge.App/3DModels" "$I/assets/models"
    (cd "$I" && find assets -type f | LC_ALL=C sort | xargs -d '\n' sha256sum > assets.sha256)
    is assets
fi
echo "the inputs are in $I, $(date +%T)"
