#!/usr/bin/env bash
# Builds the core check and BoxModel from a model folder, against CORE's
# PadForge checkout and DLL copies. With RID set, it publishes them for that
# runtime with .NET's runtime included (dotnet publish --self-contained) and
# compiled ahead of time (PublishReadyToRun), as tools/box-install/payload.sh
# does for an installed box. .NET compiles a method the first time it runs, and
# on a Raspberry Pi 400 that made the first Keyboard + Mouse controller take 8
# to 15 seconds.
# BOXBUILD, BOXCOMMIT and BOXSHA, when set, are the build's identity, which
# BoxModel.csproj stamps (StampBoxBuildIdentity) and payload.sh passes.
# VOICEMODEL, when set, is the packed speech model the program carries
# (BoxModel.csproj, VoiceModelPack), which payload.sh passes too.
# Usage: CORE=... [RID=linux-arm64] [BOXBUILD=N BOXCOMMIT=SHORT BOXSHA=FULL]
#        [VOICEMODEL=PACK] corebuild.sh MODEL_DIR WORK_DIR LOG
set -uo pipefail
model="$1"; work="$2"; log="$3"
verb=(build); [ -z "${RID:-}" ] || verb=(publish -r "$RID" --self-contained true -p:PublishReadyToRun=true)
stamp=()
if [ -n "${BOXBUILD:-}" ]; then
    stamp=(-p:BoxBuildNumber="$BOXBUILD" -p:BoxCommit="${BOXCOMMIT:?}" -p:BoxCommitSha="${BOXSHA:?}")
fi
voice=(); [ -z "${VOICEMODEL:-}" ] || voice=(-p:VoiceModelPack="$VOICEMODEL")
# What ships names no folder and no repository of the machine that built it, so
# it comes without symbol files, which hold both, and with plain version strings.
plain=()
[ -z "${RID:-}" ] || plain=(-p:DebugType=none -p:DebugSymbols=false -p:EnableSourceLink=false -p:IncludeSourceRevisionInInformationalVersion=false)
top="$(cd "$(dirname "$0")/../../../.." && pwd)"
[ ! -f "$top/tools/local.sh" ] || . "$top/tools/local.sh"
C="${CORE:-$top/../work}"
src="${SOURCES:-$top/../sources}"
py="$(command -v python || command -v python3)"
pf="$C/pf"
. "$top/tools/box/padforge.source"
# CORE/pf must hold PadForge's palette lock fix 04fa34486. A tree without it
# builds with no error, and the box it makes can deadlock when the palette
# changes while Color Cycle runs.
if ! grep -q _lightbarPaletteCopy "$pf/PadForge.App/ViewModels/DeviceSlotConfig.cs"; then
    echo "$pf lacks PadForge's palette lock fix 04fa34486"; exit 1
fi
mkdir -p "$work"
# A published build starts from empty folders. MSBuild compiles nothing again
# for other symbol settings and copies the symbol file an earlier build left
# beside a library, and payload.sh takes the whole out folder.
if [ -n "${RID:-}" ]; then
    rm -rf "$work/out"
    for p in "$model" "$model/../corecheck" "$model/../httplistener"; do
        rm -rf "$p/bin" "$p/obj"
    done
fi
rm -rf "$work/model-extracts"
"$py" -I -B "$model/extract.py" "$pf" "$model/extracts.txt" "$work/model-extracts" > "$work/extract.log" || { echo "extract failed"; cat "$work/extract.log"; exit 1; }
"$py" -I -B "$model/lines.py" "$pf" "${PFCOMMIT:0:9}" "$model/lines.json" "$work/model-extracts" > "$work/lines.log" || { echo "lines failed"; tail "$work/lines.log"; exit 1; }
"$py" -I -B "$model/baseline.py" "$pf" "$work/model-extracts" > "$work/baseline.log" || { echo "baseline failed"; cat "$work/baseline.log"; exit 1; }
{
    echo '<Project>'
    echo '  <ItemGroup>'
    grep -v '^#' "$model/closure.txt" | grep . | while read -r p; do
        echo "    <Compile Include=\"\$(PadForgeRoot)/$p\" Link=\"PadForge/$p\" />"
    done
    echo '  </ItemGroup>'
    echo '</Project>'
} > "$work/model-closure.props"
dotnet "${verb[@]}" "$model/../corecheck/CoreCheck.csproj" -c Release -nologo -v q --configfile "$model/nuget.config" \
    -p:HMCoreDll="$C/dll/HIDMaestro.Core.dll" -p:PfEngineDll="$C/dll/PadForge.Engine.dll" \
    -p:ModelClosureProps="$work/model-closure.props" -p:ModelExtractDir="$work/model-extracts" \
    -p:PadForgeRoot="$pf" -p:SourcesDir="$src" "${plain[@]}" "${stamp[@]}" "${voice[@]}" -o "$work/out" > "$log" 2>&1
rc=$?
echo "exit $rc, errors $(grep -c ' error ' "$log"), unique $(grep ' error ' "$log" | sort -u | wc -l)"
exit $rc
