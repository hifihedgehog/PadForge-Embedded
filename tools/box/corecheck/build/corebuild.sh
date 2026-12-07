#!/usr/bin/env bash
# Builds the core check and BoxModel from a model folder, against CORE's
# PadForge checkout and DLL copies. Usage: CORE=... corebuild.sh MODEL_DIR WORK_DIR LOG
set -uo pipefail
model="$1"; work="$2"; log="$3"
C="${CORE:?CORE must name the core folder, which holds pf and dll}"
pf="$C/pf"
mkdir -p "$work"
rm -rf "$work/model-extracts"
python -I -B "$model/extract.py" "$pf" "$model/extracts.txt" "$work/model-extracts" > "$work/extract.log" || { echo "extract failed"; cat "$work/extract.log"; exit 1; }
python -I -B "$model/lines.py" "$pf" bb59658c8 "$model/lines.json" "$work/model-extracts" > "$work/lines.log" || { echo "lines failed"; tail "$work/lines.log"; exit 1; }
{
    echo '<Project>'
    echo '  <ItemGroup>'
    grep -v '^#' "$model/closure.txt" | grep . | while read -r p; do
        echo "    <Compile Include=\"\$(PadForgeRoot)/$p\" Link=\"PadForge/$p\" />"
    done
    echo '  </ItemGroup>'
    echo '</Project>'
} > "$work/model-closure.props"
dotnet build "$model/../corecheck/CoreCheck.csproj" -c Release -nologo -v q --configfile "$model/nuget.config" \
    -p:HMCoreDll="$C/dll/HIDMaestro.Core.dll" -p:PfEngineDll="$C/dll/PadForge.Engine.dll" \
    -p:ModelClosureProps="$work/model-closure.props" -p:ModelExtractDir="$work/model-extracts" \
    -p:PadForgeRoot="$pf" -o "$work/out" > "$log" 2>&1
rc=$?
echo "exit $rc, errors $(grep -c ' error ' "$log"), unique $(grep ' error ' "$log" | sort -u | wc -l)"
exit $rc
