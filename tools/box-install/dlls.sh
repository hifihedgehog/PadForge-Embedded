#!/usr/bin/env bash
# Builds the two assemblies that the program's build takes as they are
# (../box/corecheck/build/corebuild.sh, HMCoreDll and PfEngineDll),
# for plain net10.0: HIDMaestro.Core.dll from a clone of HIDMaestro at
# HM_COMMIT, with ../box/hidmaestro-linux's project, and
# PadForge.Engine.dll from a clone of PadForge at PF_COMMIT, with
# ../box/model/engine-linux's project and its DataProtection.cs.
# git archive takes the sources into WORK, so nothing is written to a clone.
# The two go to OUT, the folder dll of corebuild.sh's CORE, and so does
# VERSIONS, which names their commits.
#
#   usage: dlls.sh HIDMAESTRO HM_COMMIT PADFORGE PF_COMMIT WORK OUT
set -euo pipefail
[ $# -eq 6 ] || { sed -n '2,/^set/p' "$0" | sed '$d'; exit 2; }
here="$(cd "$(dirname "$0")/../box" && pwd)"
hm="$1"; hmc="$(git -C "$hm" rev-parse "$2^{commit}")"
pf="$3"; pfc="$(git -C "$pf" rev-parse "$4^{commit}")"
mkdir -p "$5" "$6"
work="$(cd "$5" && pwd)"; out="$(cd "$6" && pwd)"
rm -rf "$work/hidmaestro" "$work/padforge"
mkdir -p "$work/hidmaestro" "$work/padforge"
git -C "$hm" archive "$hmc" sdk/HIDMaestro.Core sdk/HIDMaestro.KernelGen profiles \
    test/probes/program_equivalence_check/Corpus global.json Directory.Build.props | tar -x -C "$work/hidmaestro"
git -C "$pf" archive "$pfc" PadForge.Engine SharedVersion.cs | tar -x -C "$work/padforge"
cp "$here/hidmaestro-linux/HIDMaestro.Core.Linux.csproj" "$work/hidmaestro/sdk/HIDMaestro.Core/"
cp "$here/model/engine-linux/PadForge.Engine.Linux.csproj" "$work/padforge/PadForge.Engine/"
cp "$here/model/engine-linux/DataProtection.cs" "$work/padforge/PadForge.Engine/BoxDataProtection.cs"
# From WORK, so that no global.json picks an older SDK than the newest here.
cd "$work"
for p in hidmaestro/sdk/HIDMaestro.Core/HIDMaestro.Core padforge/PadForge.Engine/PadForge.Engine; do
    dotnet build "$work/$p.Linux.csproj" -c Release -nologo -v q --configfile "$here/model/nuget.config" > "$work/${p##*/}.log" 2>&1 ||
        { echo "${p##*/} failed"; grep ' error ' "$work/${p##*/}.log" | sort -u | head; exit 1; }
    cp "$work/${p%/*}/bin/Release/net10.0/${p##*/}.dll" "$out/"
done
{
    echo "HIDMaestro $hmc"
    echo "PadForge $pfc"
} > "$out/VERSIONS"
(cd "$out" && sha256sum HIDMaestro.Core.dll PadForge.Engine.dll)
