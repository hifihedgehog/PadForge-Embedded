#!/usr/bin/env bash
# Builds the box's program for the Pi, from the PC or the Pi.
#
# Usage: build.sh HIDMAESTRO_CLONE COMMIT WORKDIR
#
# Takes HIDMaestro's core, profiles and kernel generator at COMMIT with
# git archive into WORKDIR/hm-COMMIT, so nothing is built or written inside
# the clone, builds HIDMaestro.Core there for plain net10.0 with
# hidmaestro-linux/HIDMaestro.Core.Linux.csproj, then builds BoxBridge
# against that DLL into WORKDIR/out. The output is framework-dependent and
# runs on the Pi's .NET 10 runtime.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
clone="$1"
commit="$(git -C "$clone" rev-parse --short=9 "$2")"
work="$3"
src="$work/hm-$commit"
out="$work/out"

if [ ! -d "$src" ]; then
    mkdir -p "$src"
    git -C "$clone" archive "$commit" sdk/HIDMaestro.Core sdk/HIDMaestro.KernelGen profiles \
        test/probes/program_equivalence_check/Corpus global.json Directory.Build.props | tar -x -C "$src"
fi
cp "$here/hidmaestro-linux/HIDMaestro.Core.Linux.csproj" "$src/sdk/HIDMaestro.Core/"
dotnet build "$src/sdk/HIDMaestro.Core/HIDMaestro.Core.Linux.csproj" -c Release -nologo -v q
dll="$src/sdk/HIDMaestro.Core/bin/Release/net10.0/HIDMaestro.Core.dll"

dotnet build "$here/BoxBridge.csproj" -c Release -nologo -v q -p:HMCoreDll="$dll" -o "$out"
echo "$commit" > "$out/hidmaestro-commit.txt"
echo "built $out with HIDMaestro $commit"
