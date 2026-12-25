#!/usr/bin/env bash
# Clones the projects the build reads into SOURCES (../sources beside this
# repository unless given), each at the one commit it is built from and
# without its history.
#
#   usage: [SOURCES=...] sources.sh [program] [inputs] [image]
#
# program is what box/build.sh and box-install/payload.sh read, inputs what
# inputs.sh reads and image what box-image/release.sh reads. Without a word
# it takes all three. A folder that is there already and holds its commit
# stays as it is, a full clone too. A clone is named FOLDER.part until it is
# whole, so one that the network cut off is made again by the next run.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
top="$(cd "$here/.." && pwd)"
[ ! -f "$top/tools/local.sh" ] || . "$top/tools/local.sh"
S="${SOURCES:-$top/../sources}"
for w; do
    case "$w" in program | inputs | image) ;; *) sed -n '2,/^set/p' "$0" | sed '$d'; exit 2 ;; esac
done
words=" ${*:-program inputs image} "
. "$here/box/padforge.source"
net="$(sed -n 's|.*<DotnetTag>\(.*\)</DotnetTag>.*|\1|p' "$here/box/httplistener/BoxHttpListener.csproj")"
mkdir -p "$S"
S="$(cd "$S" && pwd)"

# folder, what reads it, its address on GitHub, and a commit or a tag. A
# folder with a plus sign before it is read as it is checked out, the others
# at the commit alone.
list() {
    cat << END
PadForge program,inputs hifihedgehog/PadForge $PFCOMMIT
HIDMaestro program hifihedgehog/HIDMaestro 927e13db0d3428ce84150090019405ac383d00fd
SDL-hifihedgehog program,inputs hifihedgehog/SDL a322fcfced9debe9bdfdd0f5fbe94d0305c2f0a1
raw-gadget program xairy/raw-gadget 8c6de5448ef2b8e4fc37021208c86c3f4dd579dc
Tmds.DBus program tmds/Tmds.DBus rel/0.95.2
+Selawik program microsoft/Selawik 89362e84731d1f5777fa078fd4d5ebbd339e4378
+dotnet-dotnet-$net program dotnet/dotnet $net
FFmpeg program,inputs,image FFmpeg/FFmpeg bfc1195a2bc9b3d88cd4d1fddfb23193a6ef08ee
vosk-api inputs alphacep/vosk-api f73088da5840f9a382eb949f65cbfeaef901e983
kaldi-vosk inputs alphacep/kaldi 8b7fecf92b329b7253d9d1cd97898c8b13f9aef3
openfst-vosk inputs alphacep/openfst 18e94e63870ebcf79ebb42b7035cd3cb626ec090
clapack-vosk inputs alphacep/clapack f4e1647de96343fb20eea08a9d4f0e0d04c31c51
OpenBLAS inputs OpenMathLib/OpenBLAS 0b678b19dc03f2a999d6e038814c4c50b9640a4e
SteamKit image SteamRE/SteamKit 49387aec55c24104946af7a7b160148358e538b4
SteamTracking-Protobufs image SteamTracking/Protobufs 89b77382edac5f747bfc196c2edf8996a7fe92bc
+rpi-image-gen image raspberrypi/rpi-image-gen bb0ac52a73c5b00fe808dd5bb45ae836c846aac1
rpi-preseed image raspberrypi/rpi-preseed 01a35dedbd7ec65a3c9fe90ab4c1a714e55edc33
END
}

g() { git -c advice.detachedHead=false -c safe.directory='*' -C "$d" "$@"; }
# take FOLDER ADDRESS COMMIT-OR-TAG AS-IT-STANDS
take() {
    local whole="$S/$1" d="$S/$1" ref="$3" at
    [[ $3 =~ ^[0-9a-f]{40}$ ]] || ref="refs/tags/$3"
    if [ ! -e "$whole" ]; then
        d="$whole.part"
        rm -rf "${d:?}"
        git -c init.defaultBranch=main init -q "$d"
        g remote add origin "https://github.com/$2"
        case "$1" in dotnet-*)
            # The whole repository is large, and two of its folders are read.
            g sparse-checkout set src/runtime/src/libraries/System.Net.HttpListener/src src/runtime/src/libraries/Common/src/System/Net
            g fetch -q --depth 1 --filter=blob:none origin "$ref:$ref" ;;
        *)
            if [ "$ref" = "$3" ]; then g fetch -q --depth 1 origin "$ref"; else g fetch -q --depth 1 origin "$ref:$ref"; fi ;;
        esac
        g checkout -q --detach "$ref"
        mv "$d" "$whole"
        d="$whole"
    fi
    # A second commit that build.sh picks on top, with the one before it. A full
    # clone gets it without a depth, which would cut off the clone's history.
    if [ "$1" = PadForge ] && [ -n "$PFPICK" ] && ! g cat-file -e "$PFPICK^{commit}" 2> /dev/null; then
        if [ "$(g rev-parse --is-shallow-repository)" = true ]; then g fetch -q --depth 2 origin "$PFPICK"; else g fetch -q origin "$PFPICK"; fi
    fi
    at="$(g rev-parse -q --verify "$ref^{commit}")" || { echo "$d is there and has no $3" >&2; return 1; }
    [ -z "$4" ] || [ "$(g rev-parse HEAD)" = "$at" ] || { echo "$d is checked out at another commit than $3" >&2; return 1; }
    echo "$1 ${at:0:10}"
}

fail=0
pids=()
while read -r folder for address commit; do
    asis=
    [ "$folder" = "${folder#+}" ] || { folder="${folder#+}"; asis=yes; }
    for w in ${for//,/ }; do
        [[ $words == *" $w "* ]] || continue
        take "$folder" "$address" "$commit" "$asis" &
        pids+=($!)
        break
    done
done < <(list)
for p in "${pids[@]}"; do wait "$p" || fail=1; done
[ $fail = 0 ] || { echo "not every source is there"; exit 1; }
echo "${#pids[@]} sources in $S"
