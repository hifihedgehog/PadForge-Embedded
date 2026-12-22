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
C="${CORE:?CORE must name the core folder, which holds pf and dll}"
pf="$C/pf"
# CORE/pf carries PadForge's palette lock fix 04fa34486, cherry-picked onto
# ac1b8cc8a. A tree without it builds with no error, and
# the box it makes can deadlock when the palette changes while Color Cycle runs.
if ! git -C "$pf" merge-base --is-ancestor 04fa34486 HEAD 2> /dev/null &&
   ! git -C "$pf" diff --quiet 04fa34486 -- PadForge.App/ViewModels/DeviceSlotConfig.cs 2> /dev/null; then
    echo "$pf lacks PadForge's palette lock fix 04fa34486"; exit 1
fi
mkdir -p "$work"
rm -rf "$work/model-extracts"
# A program that ships names no folder of the machine that built it: the
# compiler writes each of these as /_ in the assemblies and their symbol
# files, which the lines of an exception in the log then name, and the symbol
# files name no address for the sources. The compiler matches a folder as the
# system writes it. BoxHttpListener.csproj adds the folder of .NET's source.
# The commit stays out of the version strings: VERSIONS and About name it.
# The build starts from nothing, since MSBuild compiles no project again for
# a changed map and payload.sh takes the whole out folder.
ship=()
if [ -n "${RID:-}" ]; then
    native() { if command -v cygpath > /dev/null; then cygpath -aw "$1"; else (cd "$1" && pwd); fi; }
    {
        echo '<Project>'
        echo '  <PropertyGroup>'
        echo "    <PathMap>$(native "$work")=/_/build,$(native "$pf")=/_/PadForge,$(native "$model/../../..")=/_</PathMap>"
        echo '    <ContinuousIntegrationBuild>true</ContinuousIntegrationBuild>'
        echo '    <EnableSourceLink>false</EnableSourceLink>'
        echo '    <IncludeSourceRevisionInInformationalVersion>false</IncludeSourceRevisionInInformationalVersion>'
        echo '  </PropertyGroup>'
        echo '</Project>'
    } > "$work/paths.props"
    ship=(-p:DirectoryBuildPropsPath="$work/paths.props")
    rm -rf "$work/out" "$model/obj" "$model/../corecheck/obj" "$model/../httplistener/obj"
fi
python -I -B "$model/extract.py" "$pf" "$model/extracts.txt" "$work/model-extracts" > "$work/extract.log" || { echo "extract failed"; cat "$work/extract.log"; exit 1; }
python -I -B "$model/lines.py" "$pf" ac1b8cc8a "$model/lines.json" "$work/model-extracts" > "$work/lines.log" || { echo "lines failed"; tail "$work/lines.log"; exit 1; }
python -I -B "$model/baseline.py" "$pf" "$work/model-extracts" > "$work/baseline.log" || { echo "baseline failed"; cat "$work/baseline.log"; exit 1; }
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
    -p:PadForgeRoot="$pf" "${stamp[@]}" "${voice[@]}" "${ship[@]}" -o "$work/out" > "$log" 2>&1
rc=$?
echo "exit $rc, errors $(grep -c ' error ' "$log"), unique $(grep ' error ' "$log" | sort -u | wc -l)"
exit $rc
