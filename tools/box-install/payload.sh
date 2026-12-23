#!/usr/bin/env bash
# Makes the payload that install.sh installs, as a folder and a .tar.gz of it
# in OUT_DIR: the box's program published for linux-arm64 with .NET's runtime
# included, SDL, the page, the controller art, the sources the board builds
# (the Windows call shim, the gadget bridge and Raw Gadget), the
# installer's own files, and the notices of what it ships (notices/, which
# NOTICES describes). It refuses while anything under tools/ differs from HEAD.
#
# The page comes from the git checkout PAGES at PAGECOMMIT (default its HEAD),
# with PadForge's layout script and styles put beside it. SDL and the art come
# from the folder INPUTS. SDL is sdl-build.sh's box build of the fork. The art
# is PadForge's 2D pictures and its 3D models at PadForge bb59658c8, the
# models packed into 40 bundles for every colorway and appearances.json.
# The speech recognizer for voice macros
# and its packed English model are in INPUTS/vosk, made by tools/libvosk's two
# scripts, and the decoder of AAC, M4A and WMA sound files is in
# INPUTS/ffmpeg, made by tools/libboxsound's. Each file must match the sha256
# list beside it, sdl/libSDL3.so.0.sha256, assets.sha256, the two in vosk/ and
# the one in ffmpeg/. Raw Gadget's source comes from a clone of
# raw-gadget at RAWGADGET (default 8c6de54), read with git show
# so its line ends are the repository's. The protocol sources that the box's
# readers in tools/box/sdlbox are built around come the same way from
# a clone of the SDL fork, SDL-hifihedgehog, at SDLSOURCE
# (default a322fcfced, the commit the box's SDL is built from), and so do the
# drivers of its Bluetooth LE reader (tools/box/sdlble), with git
# archive told to keep the same line ends.
# The program's HTTP listener is built from .NET's source in a clone
# of dotnet/dotnet named dotnet-dotnet-TAG, whose TAG its project names
# (DotnetTag in tools/box/httplistener/BoxHttpListener.csproj). It
# must be the release of the runtime the payload ships, at the commit that the
# runtime pack's own System.Net.HttpListener.dll names.
#
# The notices are PadForge's LICENSE from the PadForge source the program is
# built from, the file PadForge carries inside PadForge.exe (the
# EmbeddedResource named PadForge.ThirdPartyNotices.txt in
# PadForge.App.csproj), NOTICES, .NET's LICENSE.TXT and
# THIRD-PARTY-NOTICES.TXT from the runtime pack the build used, and
# Tmds.DBus.Protocol's COPYING from a clone of Tmds.DBus
# at the release tag of the version the build used, and SkiaSharp's and
# HarfBuzzSharp's LICENSE.txt and THIRD-PARTY-NOTICES.txt from the packages
# of their native libraries for Linux the build used. The four versions are
# read from the build's deps.json. Selawik's LICENSE.txt comes from a clone of
# Selawik, for the font the program's folder carries. Noto Emoji is under the
# same license, so its OFL.txt is the font's own copyright line with the
# license's text from there. FFmpeg's COPYING.LGPLv2.1 comes from a clone of
# FFmpeg at the commit build-libboxsound.sh builds.
#
# UPDATEFEED is the address where a box looks for updates, the base of a
# repository's releases in GitHub's API, such as
# https://api.github.com/repos/OWNER/NAME. The payload carries it as
# update.json, and install.sh gives it to a system that has none. Without it
# the payload carries none, and no box takes an address from it.
#
# Usage: CORE=... [PAGES=...] [PAGECOMMIT=...] [RAWGADGET=...]
#        [SDLSOURCE=...] [INPUTS=...] [UPDATEFEED=...] payload.sh OUT_DIR
set -euo pipefail
out="${1:?the output folder}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(git -C "$here" rev-parse --show-toplevel)"
# The folders the build reads and writes stand beside the repository, unless
# the caller or a file tools/local.sh names others.
[ ! -f "$repo/tools/local.sh" ] || . "$repo/tools/local.sh"
C="${CORE:-$repo/../work}"
src="${SOURCES:-$repo/../sources}"
py="$(command -v python || command -v python3)"
export CORE="$C" SOURCES="$src"
commit="$(git -C "$repo" rev-parse --short HEAD)"
# The box installs as root what this address offers, so it is https alone, as
# the box asks (update_helper.py, safe_address). It has no query, no sign-in and
# nothing that JSON would have to escape.
feed="${UPDATEFEED:-}"
if [ -n "$feed" ] && ! [[ $feed =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%-]+)*$ ]]; then
    echo "the update address $feed is not a plain https one, no payload made"
    exit 1
fi
if [ -n "$(git -C "$repo" status --porcelain -- tools)" ]; then
    echo "tools/ differs from HEAD $commit, no payload made"
    git -C "$repo" status --short -- tools | head -10
    exit 1
fi
pages="${PAGES:-$repo}"
pagecommit="$(git -C "$pages" rev-parse --short "${PAGECOMMIT:-HEAD}")"
# A page without the setup view would leave the setup network's redirect
# pointing at a missing file (setup-redirect, model/PageServer.cs), and one
# without the first-visit view would leave a box set up through Raspberry Pi
# Imager with no way to its code (FirstVisit in model/PageServer.cs).
for view in setup.html first-visit.html; do
    if ! git -C "$pages" cat-file -e "$pagecommit:tools/box/web/$view" 2> /dev/null; then
        echo "the page at $pagecommit has no tools/box/web/$view, no payload made"
        exit 1
    fi
done
rg="$src/raw-gadget"
rgc="$(git -C "$rg" rev-parse --short=7 "${RAWGADGET:-8c6de54}")"
sdl="$src/SDL-hifihedgehog"
sdlc="$(git -C "$sdl" rev-parse --short=10 "${SDLSOURCE:-a322fcfced}")"
# PadForge's source is the tree that padforge.source names, whichever commits
# the checkout has, and VERSIONS names the public commit that makes it, with
# the one picked on top of it if there is one.
. "$repo/tools/box/padforge.source"
if [ "$(git -C "$C/pf" write-tree)" != "$PFTREE" ] || [ -n "$(git -C "$C/pf" diff --name-only)" ]; then
    echo "$C/pf is not the PadForge source that tools/box/padforge.source names, run tools/box/build.sh first, no payload made"; exit 1
fi
version="$(sed -n 's/^\[assembly: AssemblyVersion("\([0-9]*\.[0-9]*\.[0-9]*\)\.0")\].*/\1/p' "$repo/tools/box/model/SharedVersion.cs")"
[ -n "$version" ] || { echo "tools/box/model/SharedVersion.cs names no version, no payload made"; exit 1; }
# The build's identity, which About shows and the update compares
# (StampBoxBuildIdentity in BoxModel.csproj): a start (BuildStart in
# BoxUpdate.cs) and the count of the commits the box and its page are built from
# together, so a new commit on either branch counts up, and the box commit's
# hashes. BUILDBASE is another start, for a tree whose history the update address
# does not hold. It has to be lower, so that every release is newer.
buildstart="$(sed -n 's/^ *internal const int BuildStart = \([1-9][0-9]*\);.*/\1/p' "$repo/tools/box/model/BoxUpdate.cs")"
[ -n "$buildstart" ] || { echo "tools/box/model/BoxUpdate.cs names no BuildStart, no payload made"; exit 1; }
boxbuild="$(( ${BUILDBASE:-$buildstart} + $(git -C "$repo" rev-list --count HEAD "$pagecommit") ))"
[ "${BUILDBASE:-$buildstart}" = "$buildstart" ] || [ "$boxbuild" -le "$buildstart" ] || { echo "BUILDBASE gives this build the number $boxbuild, which a release has, no payload made"; exit 1; }
boxsha="$(git -C "$repo" rev-parse HEAD)"

inputs="${INPUTS:-$repo/../inputs}"
voicepack=PadForge.VoiceModels.vosk-model-small-en-us-0.15.zipbr
(cd "$inputs/vosk" && sha256sum -c --quiet libvosk.so.sha256 "$voicepack.sha256") ||
    { echo "the speech recognizer or its model in $inputs/vosk does not match its sha256"; exit 1; }
(cd "$inputs/ffmpeg" && sha256sum -c --quiet libboxsound.so.sha256) ||
    { echo "the sound decoder in $inputs/ffmpeg does not match its sha256"; exit 1; }
ffmpeg="$src/FFmpeg"
ffc="$(sed -n 's/.* checkout -q \([0-9a-f]\{40\}\)$/\1/p' "$repo/tools/libboxsound/build-libboxsound.sh")"
git -C "$ffmpeg" cat-file -e "$ffc:COPYING.LGPLv2.1" || { echo "$ffmpeg has no COPYING.LGPLv2.1 at $ffc, no payload made"; exit 1; }

mkdir -p "$C/logs"
BOXBUILD="$boxbuild" BOXCOMMIT="$commit" BOXSHA="$boxsha" VOICEMODEL="$inputs/vosk/$voicepack" \
RID=linux-arm64 bash "$repo/tools/box/corecheck/build/corebuild.sh" "$repo/tools/box/model" \
    "$C/work-payload" "$C/logs/payload-$commit.log" > "$C/logs/payload-$commit.out" 2>&1 || true
if ! tail -1 "$C/logs/payload-$commit.out" | grep -q "errors 0"; then
    echo "the build of $commit failed, no payload made"; tail -3 "$C/logs/payload-$commit.out"; exit 1
fi

name="padforge-embedded-$commit-arm64"
p="$out/$name"
rm -rf "$p" "$out/$name.tar.gz"
mkdir -p "$p/app" "$p/lib" "$p/src/raw-gadget" "$p/src/sdlbox" "$p/web/css" "$p/web/js"
cp -r "$C/work-payload/out/." "$p/app/"
# The speech recognizer beside the program, where .NET looks for the libvosk
# that Vosk.dll calls.
cp "$inputs/vosk/libvosk.so" "$p/app/libvosk.so"
# The decoder of AAC, M4A and WMA sound files, there for the same reason
# (model/shims/BoundaryAudioFiles.cs).
cp "$inputs/ffmpeg/libboxsound.so" "$p/app/libboxsound.so"
for f in install.sh packages gadget-run hid-generic-rebind padforge-embedded-modprobe.conf padforge-embedded.service 70-padforge-embedded.rules padforge-embedded-pads.rules dkms.conf \
    padforge-embedded-power-switch.rules padforge-embedded-polkit.rules padforge-embedded-sysctl.conf padforge-embedded-system.conf padforge-embedded-logind.conf \
    bootloader-settings padforge-embedded-bootloader.service setup_helper.py setup-redirect \
    padforge-embedded-setup.service padforge-embedded-setup-redirect.socket \
    padforge-embedded-setup-redirect@.service dnsmasq-setup.conf padforge-embedded-networkmanager.conf \
    update_helper.py padforge-embedded-update.service gamecontrollerdb-box.txt; do
    cp "$here/$f" "$p/"
done
cp "$here/padforge-embedded-bluez.conf" "$here/padforge-embedded-bluetooth.conf" "$p/"
echo arm64 > "$p/arch"
[ -z "$feed" ] || printf '{"feed": "%s"}\n' "$feed" > "$p/update.json"
git -C "$repo" show "HEAD:tools/box/winshim/winshim.c" > "$p/src/winshim.c"
# The box's layer over SDL with its readers, and the fork's protocol sources
# they are built around. Three of the headers are included from the folder
# above their reader's or beside it, as in the fork.
for f in sdlbox.c sdlbox.h icade.c usio.c gip.c guncon.c konami.c vendorusb.c vendorusb.h ergodex.c chmfp.c tacx.c trackir.c p5glove.c djinet.c djirc.c serial.c ble.c \
    riftdk1.c; do
    git -C "$repo" show "HEAD:tools/box/sdlbox/$f" > "$p/src/sdlbox/$f"
done
for f in windows/SDL_icade_proto.{c,h} hidapi/SDL_hidapi_{usio,guncon,konami_p3io,konami_p4io,ergodex,chmfp,tacx,trackir,p5glove}_proto.{c,h} \
    hidapi/SDL_hidapi_riftdk1_{proto,fusion}.{c,h} \
    dji/SDL_dji_{duml,remote_proto,tcp_proto}.{c,h} SDL_{iforce,train}_proto.{c,h} usb_ids.h \
    $(git -C "$sdl" ls-tree --name-only "$sdlc:src/joystick/serial" | sed 's|^|serial/|'); do
    git -C "$sdl" show "$sdlc:src/joystick/$f" > "$p/src/sdlbox/${f##*/}"
done
mkdir -p "$p/src/serial"
cp "$p/src/sdlbox/SDL_serial_proto.h" "$p/src/serial/"
cp "$p/src/sdlbox/SDL_iforce_proto.h" "$p/src/sdlbox/SDL_train_proto.h" "$p/src/"
# The Bluetooth LE reader: its own files, and the fork's two drivers, their
# protocol files and the headers they stand on, unchanged, laid out as the
# drivers include them.
mkdir -p "$p/src/sdlble/include" "$p/src/sdlble/joystick"
aslf=(-c core.autocrlf=false -c core.eol=lf)
git -C "$repo" "${aslf[@]}" archive "HEAD:tools/box/sdlble" | tar -xf - -C "$p/src/sdlble"
git -C "$sdl" "${aslf[@]}" archive "$sdlc:include" SDL3 | tar -xf - -C "$p/src/sdlble/include"
rm -f "$p"/src/sdlble/include/SDL3/SDL_{opengl,egl,test}*.h
# The fork's I-Force haptic driver, for the serial wheels and joysticks.
git -C "$sdl" "${aslf[@]}" archive "$sdlc:src" haptic/SDL_syshaptic.h haptic/hidapi/SDL_hidapihaptic_c.h \
    haptic/hidapi/SDL_hidapihaptic_iforce.c joystick/SDL_iforce_proto.c joystick/SDL_iforce_proto.h | tar -xf - -C "$p/src/sdlble"
git -C "$sdl" "${aslf[@]}" archive "$sdlc:src/joystick" SDL_sysjoystick.h SDL_joystick_c.h usb_ids.h ble \
    windows/SDL_blegattjoystick.c windows/SDL_ble_switch2joystick.c windows/SDL_ble_gatt.h windows/SDL_forkdetect.c \
    windows/SDL_forkdetect.h | tar -xf - -C "$p/src/sdlble/joystick"
mkdir -p "$p/src/boxscreen"
for f in boxscreen.h decoder.c display.c; do
    git -C "$repo" show "HEAD:tools/libboxscreen/$f" > "$p/src/boxscreen/$f"
done
git -C "$repo" show "HEAD:tools/usb-gadget/usbip-gadget.c" > "$p/src/usbip-gadget.c"
for f in raw_gadget.c raw_gadget.h Makefile; do
    git -C "$rg" show "$rgc:raw_gadget/$f" > "$p/src/raw-gadget/$f"
done
echo "$rgc" > "$p/src/raw-gadget/VERSION"
# The page's own files alone: its README and its folder of tools are for
# working on it, and the box serves neither.
git -C "$pages" archive "$pagecommit" tools/box/web | tar -x -C "$p" --strip-components=2
rm -rf "$p/web/README.md" "$p/web/tools"
cp "$C/pf/PadForge.App/WebAssets/css/padforge.css" "$C/pf/PadForge.App/WebAssets/css/layout_view.css" "$p/web/css/"
cp "$C/pf/PadForge.App/WebAssets/js/layout_view.js" "$p/web/js/"
# The Aurebesh font PadForge draws Galactic Basic in (TextFaces.cs,
# UiLanguage.cs), unmodified as its license asks, with the license and the
# note on where it came from.
mkdir -p "$p/web/fonts"
cp "$C/pf/PadForge.App/Resources/Fonts/Aurebesh.ttf" "$C/pf/PadForge.App/Resources/Fonts/LICENSE.md" \
    "$C/pf/PadForge.App/Resources/Fonts/ATTRIBUTION.txt" "$p/web/fonts/"
# PadForge's icon, which its title bar draws before its name
# (MainWindow.xaml 79-80).
mkdir -p "$p/web/resources"
cp "$C/pf/PadForge.App/Resources/PadForge-icon.png" "$p/web/resources/"
(cd "$inputs/sdl" && sha256sum -c --quiet libSDL3.so.0.sha256) || { echo "SDL in $inputs/sdl does not match its sha256"; exit 1; }
(cd "$inputs" && sha256sum -c --quiet assets.sha256) || { echo "the art in $inputs/assets does not match assets.sha256"; exit 1; }
listed="$(wc -l < "$inputs/assets.sha256")"
found="$(find "$inputs/assets" -type f | wc -l)"
[ "$listed" -eq "$found" ] || { echo "$inputs/assets holds $found files, assets.sha256 lists $listed"; exit 1; }
cp "$inputs/sdl/libSDL3.so.0" "$p/lib/libSDL3.so.0"
"$py" -I -B "$here/sdl-words.py" "$p/lib/libSDL3.so.0"
cp -r "$inputs/assets" "$p/assets"
deps="$C/work-payload/out/CoreCheck.deps.json"
rt="$(sed -n 's|.*"runtimepack\.Microsoft\.NETCore\.App\.Runtime\.linux-arm64/\([0-9.]*\)".*|\1|p' "$deps" | head -1)"
td="$(sed -n 's|.*"Tmds\.DBus\.Protocol/\([0-9.]*\)".*|\1|p' "$deps" | head -1)"
sk="$(sed -n 's|.*"SkiaSharp\.NativeAssets\.Linux\.NoDependencies/\([0-9.]*\)".*|\1|p' "$deps" | head -1)"
hb="$(sed -n 's|.*"HarfBuzzSharp\.NativeAssets\.Linux/\([0-9.]*\)".*|\1|p' "$deps" | head -1)"
if [ -z "$rt" ] || [ -z "$td" ] || [ -z "$sk" ] || [ -z "$hb" ]; then
    echo "$deps names no .NET runtime pack, no Tmds.DBus.Protocol, no SkiaSharp or no HarfBuzzSharp, no payload made"; exit 1
fi
skia="${NUGET_PACKAGES:-$HOME/.nuget/packages}/skiasharp.nativeassets.linux.nodependencies/$sk"
harfbuzz="${NUGET_PACKAGES:-$HOME/.nuget/packages}/harfbuzzsharp.nativeassets.linux/$hb"
for d in "$skia" "$harfbuzz"; do
    if [ ! -f "$d/LICENSE.txt" ] || [ ! -f "$d/THIRD-PARTY-NOTICES.txt" ]; then
        echo "$d holds no LICENSE.txt or THIRD-PARTY-NOTICES.txt, no payload made"; exit 1
    fi
done
pack="${NUGET_PACKAGES:-$HOME/.nuget/packages}/microsoft.netcore.app.runtime.linux-arm64/$rt"
nettag="$(sed -n 's|.*<DotnetTag>\(.*\)</DotnetTag>.*|\1|p' "$repo/tools/box/httplistener/BoxHttpListener.csproj")"
netsrc="$src/dotnet-dotnet-$nettag"
netc="$(git -C "$netsrc" rev-parse HEAD)"
if [ "$nettag" != "v$rt" ] || [ -n "$(git -C "$netsrc" status --porcelain)" ] ||
   ! grep -qa "$netc" "$pack/runtimes/linux-arm64/lib/net10.0/System.Net.HttpListener.dll"; then
    echo "$netsrc, which DotnetTag in BoxHttpListener.csproj names, is not the unchanged source of the .NET runtime $rt, no payload made"; exit 1
fi
tmds="$src/Tmds.DBus"
selawik="$src/Selawik"
if [ ! -f "$selawik/LICENSE.txt" ] || [ ! -f "$p/app/fonts/selawk.ttf" ] || [ ! -f "$p/app/fonts/selawkb.ttf" ]; then
    echo "$selawik has no LICENSE.txt or the build has no fonts/selawk.ttf and fonts/selawkb.ttf, no payload made"; exit 1
fi
ofl="$(sed -n '/^This Font Software is licensed under the SIL Open Font License, Version 1\.1\./,$p' "$selawik/LICENSE.txt")"
if [ -z "$ofl" ] || [ ! -f "$p/app/fonts/NotoEmoji-Regular.ttf" ]; then
    echo "$selawik/LICENSE.txt is not the SIL Open Font License 1.1 or the build has no fonts/NotoEmoji-Regular.ttf, no payload made"; exit 1
fi
if ! git -C "$tmds" cat-file -e "rel/$td:COPYING" 2> /dev/null; then
    echo "$tmds has no COPYING at rel/$td, no payload made"; exit 1
fi
mkdir -p "$p/notices/dotnet" "$p/notices/Tmds.DBus" "$p/notices/SkiaSharp" "$p/notices/HarfBuzzSharp" "$p/notices/Selawik" "$p/notices/NotoEmoji" "$p/notices/FFmpeg"
cp "$C/pf/LICENSE" "$p/notices/LICENSE"
cp "$here/NOTICES" "$p/notices/NOTICES"
cp "$pack/LICENSE.TXT" "$pack/THIRD-PARTY-NOTICES.TXT" "$p/notices/dotnet/"
git -C "$tmds" show "rel/$td:COPYING" > "$p/notices/Tmds.DBus/COPYING"
cp "$skia/LICENSE.txt" "$skia/THIRD-PARTY-NOTICES.txt" "$p/notices/SkiaSharp/"
cp "$harfbuzz/LICENSE.txt" "$harfbuzz/THIRD-PARTY-NOTICES.txt" "$p/notices/HarfBuzzSharp/"
cp "$selawik/LICENSE.txt" "$p/notices/Selawik/LICENSE.txt"
printf 'Copyright 2013-2026 Google LLC\n\n%s\n' "$ofl" > "$p/notices/NotoEmoji/OFL.txt"
git -C "$ffmpeg" show "$ffc:COPYING.LGPLv2.1" > "$p/notices/FFmpeg/COPYING.LGPLv2.1"
{
    echo "box $commit"
    echo "page $pagecommit"
    echo "version $version"
    echo "build r$boxbuild"
    echo "PadForge ${PFCOMMIT:0:9}"
    [ -z "$PFPICK" ] || echo "PadForge's fix ${PFPICK:0:9}, picked on top of it"
    echo "raw-gadget $rgc"
    echo "SDL $(sha256sum "$inputs/sdl/libSDL3.so.0" | cut -c1-16), sdl-build.sh's box build of the fork, altered, $(sha256sum "$p/lib/libSDL3.so.0" | cut -c1-16) after sdl-words.py"
    echo "SDL's protocol sources and Bluetooth LE drivers for the box's readers $sdlc"
    echo "art $(sha256sum < "$inputs/assets.sha256" | cut -c1-16), $listed files"
    echo "HIDMaestro.Core $(sha256sum "$C/dll/HIDMaestro.Core.dll" | cut -c1-16)"
    echo "PadForge.Engine $(sha256sum "$C/dll/PadForge.Engine.dll" | cut -c1-16)"
    echo ".NET runtime $rt"
    echo "HTTP listener dotnet/dotnet ${netc:0:10}"
    echo "Tmds.DBus.Protocol $td"
    echo "SkiaSharp $sk"
    echo "HarfBuzzSharp $hb"
    echo "libvosk $(sha256sum "$p/app/libvosk.so" | cut -c1-16)"
    echo "speech model $(sha256sum "$inputs/vosk/$voicepack" | cut -c1-16)"
    echo "libboxsound $(sha256sum "$p/app/libboxsound.so" | cut -c1-16), FFmpeg ${ffc:0:10}"
    echo "Selawik $(sha256sum "$p/app/fonts/selawk.ttf" | cut -c1-16) $(sha256sum "$p/app/fonts/selawkb.ttf" | cut -c1-16)"
} > "$p/VERSIONS"
# NOTICES says that the commits of the source are beside it.
cp "$p/VERSIONS" "$p/notices/VERSIONS"
tar -C "$out" --owner=0 --group=0 --numeric-owner -czf "$out/$name.tar.gz" "$name"
echo "made $out/$name.tar.gz, $(du -sh "$out/$name.tar.gz" | cut -f1), update address: ${feed:-none}"
cat "$p/VERSIONS"
