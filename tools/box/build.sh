#!/usr/bin/env bash
# Makes what the program is built from, in the folder CORE:
#
#   CORE/pf    PadForge's source at a public commit, with padforge.patch
#              applied where the tree has one
#   CORE/dll   PadForge.Engine.dll and HIDMaestro.Core.dll, compiled for
#              plain .NET from that source and from HIDMaestro's
#
# Then it compiles the program once for this machine, as a check
# (corecheck/build/corebuild.sh). payload.sh builds what a board installs from
# the same folder. A folder that is there already is kept while the commits,
# the patch and the project files are the same.
#
# PadForge's Engine and HIDMaestro.Core have projects for Windows alone.
# model/engine-linux and hidmaestro-linux hold one for each that compiles the
# same source files for net10.0 and says what differs.
#
# The clones are SOURCES/PadForge and SOURCES/HIDMaestro, both from
# github.com/hifihedgehog, unless PADFORGE and HIDMAESTRO name others. CORE
# is ../work and SOURCES ../sources beside the repository unless given.
# Nothing is written into a clone.
#
# usage: [CORE=...] [SOURCES=...] [PADFORGE=...] [HIDMAESTRO=...] build.sh
set -euo pipefail
pfcommit=bb59658c8
hmcommit=9866baf60
here="$(cd "$(dirname "$0")" && pwd)"
top="$(cd "$here/../.." && pwd)"
[ ! -f "$top/tools/local.sh" ] || . "$top/tools/local.sh"
C="${CORE:-$top/../work}"
src="${SOURCES:-$top/../sources}"
padforge="${PADFORGE:-$src/PadForge}"
hidmaestro="${HIDMAESTRO:-$src/HIDMaestro}"
patch="$here/padforge.patch"
mkdir -p "$C/dll" "$C/logs"
C="$(cd "$C" && pwd)"
export CORE="$C" SOURCES="$src"

sums() { cat "$@" 2> /dev/null | sha256sum | cut -c1-16; }
# A Windows program takes a Windows path.
win() { if command -v cygpath > /dev/null; then cygpath -w "$1"; else printf '%s\n' "$1"; fi; }
# compile PROJECT FOLDER: the paths of the folder stay out of the library.
compile() {
    MSYS2_ARG_CONV_EXCL='*' dotnet build "$(win "$1")" -c Release -nologo -v q --configfile "$(win "$here/model/nuget.config")" \
        "-p:PathMap=$(win "$2")=/src" > "$C/logs/$(basename "$1" .csproj).log" 2>&1 ||
        { echo "$1 did not build"; grep ' error ' "$C/logs/$(basename "$1" .csproj).log" | sort -u | head -5; exit 1; }
}

want="PadForge $pfcommit $(sums "$patch")"
if [ "$(cat "$C/pf.made" 2> /dev/null)" != "$want" ]; then
    if [ -e "$C/pf" ] && [ ! -e "$C/pf.made" ]; then
        echo "$C/pf is there and this script did not make it, so it stays as it is and nothing is built"; exit 1
    fi
    rm -rf "$C/pf" "$C/pf.made"
    git clone -q --shared --no-checkout "$padforge" "$C/pf"
    git -C "$C/pf" -c advice.detachedHead=false checkout -q --detach "$pfcommit"
    if [ -f "$patch" ]; then (cd "$C/pf" && git apply --whitespace=nowarn "$patch"); fi
    echo "$want" > "$C/pf.made"
fi
echo "PadForge $(git -C "$C/pf" rev-parse --short=9 HEAD), $(git -C "$C/pf" status --porcelain | wc -l | tr -d ' ') files changed by the patch"

want="PadForge $pfcommit $(sums "$patch" "$here"/model/engine-linux/* "$here/model/nuget.config" "$0")"
if [ "$(cat "$C/dll/engine.made" 2> /dev/null)" != "$want" ]; then
    rm -rf "$C/engine" "$C/dll/engine.made"
    mkdir -p "$C/engine"
    cp -r "$C/pf/PadForge.Engine" "$C/pf/SharedVersion.cs" "$C/engine/"
    cp "$here/model/engine-linux/PadForge.Engine.Linux.csproj" "$C/engine/PadForge.Engine/"
    cp "$here/model/engine-linux/DataProtection.cs" "$C/engine/PadForge.Engine/BoxDataProtection.cs"
    compile "$C/engine/PadForge.Engine/PadForge.Engine.Linux.csproj" "$C/engine"
    cp "$C/engine/PadForge.Engine/bin/Release/net10.0/PadForge.Engine.dll" "$C/dll/"
    echo "$want" > "$C/dll/engine.made"
fi

want="HIDMaestro $hmcommit $(sums "$here"/hidmaestro-linux/* "$0")"
if [ "$(cat "$C/dll/hidmaestro.made" 2> /dev/null)" != "$want" ]; then
    rm -rf "$C/hidmaestro" "$C/dll/hidmaestro.made"
    mkdir -p "$C/hidmaestro"
    git -C "$hidmaestro" archive "$hmcommit" sdk/HIDMaestro.Core sdk/HIDMaestro.KernelGen profiles \
        test/probes/program_equivalence_check/Corpus global.json Directory.Build.props | tar -x -C "$C/hidmaestro"
    cp "$here/hidmaestro-linux/HIDMaestro.Core.Linux.csproj" "$C/hidmaestro/sdk/HIDMaestro.Core/"
    compile "$C/hidmaestro/sdk/HIDMaestro.Core/HIDMaestro.Core.Linux.csproj" "$C/hidmaestro"
    cp "$C/hidmaestro/sdk/HIDMaestro.Core/bin/Release/net10.0/HIDMaestro.Core.dll" "$C/dll/"
    echo "$want" > "$C/dll/hidmaestro.made"
fi
echo "HIDMaestro $hmcommit, $(sha256sum "$C/dll/HIDMaestro.Core.dll" | cut -c1-16)"
echo "PadForge.Engine $(sha256sum "$C/dll/PadForge.Engine.dll" | cut -c1-16)"

bash "$here/corecheck/build/corebuild.sh" "$here/model" "$C/work-check" "$C/logs/check.log"
