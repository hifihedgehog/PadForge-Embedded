#!/usr/bin/env bash
# Builds the box's program for the Pi, from the PC or the Pi.
#
# Usage: build.sh HIDMAESTRO_CLONE HM_COMMIT PADFORGE_CLONE PF_COMMIT WORKDIR
#
# Takes HIDMaestro's core, profiles and kernel generator at HM_COMMIT with
# git archive into WORKDIR/hm-COMMIT, so nothing is built or written inside
# the clone, builds HIDMaestro.Core there for plain net10.0 with
# hidmaestro-linux/HIDMaestro.Core.Linux.csproj, then builds BoxBridge
# against that DLL into WORKDIR/out. The output is framework-dependent and
# runs on the Pi's .NET 10 runtime.
#
# From PadForge at PF_COMMIT, the same way, it takes the 2D layout table
# (Models2D/ControllerOverlayLayout.cs) and the poll loop's schedule and rate
# meter (Common/Input/PollSchedule.cs and PollRateMeter.cs), which
# BoxBridge compiles in, the
# web pages' shared style sheets and drawing script, which go to
# WORKDIR/out/web beside the box's own page (web/), and the 2D controller
# art, which goes to WORKDIR/assets/img/2DModels for the Pi's ~/assets/img.
# All of PadForge's 2D art goes, since the page draws every view PadForge's
# pad page draws. The mouse drawing is MIT and its folder carries its
# notice. The VR controller drawings were supplied to PadForge (PadForge
# commit 50e76e3a4), and no license entry covers them.
#
# The pad page's view models (model/, which the box runs with --model) come
# from the same archive: PadForge.Engine, built for plain net10.0 with
# model/engine-linux, the PadForge.App files model/closure.txt names, which
# compile whole, the strings, tables, themes and markup
# model/BoxModel.csproj embeds, and the blocks model/extracts.txt and
# model/lines.json copy out of files that cannot (WORKDIR/model-extracts).
# model/sources.py lists every path they take.
#
# BOX_WEB, when set, names another folder to take the box's page from in
# place of web/, such as a copy of the page taken at a known state.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
webdir="${BOX_WEB:-$here/web}"
clone="$1"
commit="$(git -C "$clone" rev-parse --short=9 "$2")"
pfclone="$3"
pfcommit="$(git -C "$pfclone" rev-parse --short=9 "$4")"
work="$5"
src="$work/hm-$commit"
pf="$work/pf-$pfcommit"
out="$work/out"

if [ ! -d "$src" ]; then
    mkdir -p "$src"
    git -C "$clone" archive "$commit" sdk/HIDMaestro.Core sdk/HIDMaestro.KernelGen profiles \
        test/probes/program_equivalence_check/Corpus global.json Directory.Build.props | tar -x -C "$src"
fi
cp "$here/hidmaestro-linux/HIDMaestro.Core.Linux.csproj" "$src/sdk/HIDMaestro.Core/"
dotnet build "$src/sdk/HIDMaestro.Core/HIDMaestro.Core.Linux.csproj" -c Release -nologo -v q
dll="$src/sdk/HIDMaestro.Core/bin/Release/net10.0/HIDMaestro.Core.dll"

# Each file or folder is taken once per commit, so a file added to this
# list later is taken into a folder made before it.
pffiles=(PadForge.App/Models2D/ControllerOverlayLayout.cs
    PadForge.App/Common/Input/PollSchedule.cs PadForge.App/Common/Input/PollRateMeter.cs
    PadForge.App/WebAssets/css/padforge.css PadForge.App/WebAssets/css/layout_view.css
    PadForge.App/WebAssets/js/layout_view.js PadForge.App/2DModels)
mapfile -t modelfiles < <(python -I -B "$here/model/sources.py" "$here/model" "$pfclone" "$pfcommit")
if [ ${#modelfiles[@]} -eq 0 ]; then
    echo "model/sources.py listed no files" >&2
    exit 1
fi
pffiles+=("${modelfiles[@]}")
pfmissing=()
for f in "${pffiles[@]}"; do
    [ -e "$pf/$f" ] || pfmissing+=("$f")
done
if [ ${#pfmissing[@]} -gt 0 ]; then
    mkdir -p "$pf"
    # 200 paths a call: Git Bash on the PC refused the whole list in one
    # call (Argument list too long) at 924 paths, about 52,000 characters.
    for ((i = 0; i < ${#pfmissing[@]}; i += 200)); do
        git -C "$pfclone" archive "$pfcommit" "${pfmissing[@]:i:200}" | tar -x -C "$pf"
    done
fi
# The table is written for a project without nullable checks.
layout="$work/ControllerOverlayLayout.cs"
{ echo "#nullable disable"; cat "$pf/PadForge.App/Models2D/ControllerOverlayLayout.cs"; } > "$layout"

# The model's engine, its copied blocks and the props file that names the
# files it compiles whole.
cp "$here/model/engine-linux/PadForge.Engine.Linux.csproj" "$pf/PadForge.Engine/"
cp "$here/model/engine-linux/DataProtection.cs" "$pf/PadForge.Engine/BoxDataProtection.cs"
dotnet build "$pf/PadForge.Engine/PadForge.Engine.Linux.csproj" -c Release -nologo -v q \
    --configfile "$here/model/nuget.config"
engine="$pf/PadForge.Engine/bin/Release/net10.0/PadForge.Engine.dll"
python -I -B "$here/model/extract.py" "$pf" "$here/model/extracts.txt" "$work/model-extracts"
python -I -B "$here/model/lines.py" "$pf" "$pfcommit" "$here/model/lines.json" "$work/model-extracts"
python -I -B "$here/model/baseline.py" "$pf" "$work/model-extracts"
{
    echo '<Project>'
    echo '  <ItemGroup>'
    grep -v '^#' "$here/model/closure.txt" | grep . | while read -r p; do
        echo "    <Compile Include=\"\$(PadForgeRoot)/$p\" Link=\"PadForge/$p\" />"
    done
    echo '  </ItemGroup>'
    echo '</Project>'
} > "$work/model-closure.props"

dotnet build "$here/BoxBridge.csproj" -c Release -nologo -v q --configfile "$here/model/nuget.config" \
    -p:HMCoreDll="$dll" -p:PadForgeLayoutCs="$layout" -p:PadForgeInputDir="$pf/PadForge.App/Common/Input" \
    -p:PfEngineDll="$engine" -p:ModelClosureProps="$work/model-closure.props" \
    -p:ModelExtractDir="$work/model-extracts" -p:PadForgeRoot="$pf" -o "$out"

rm -rf "$out/web"
mkdir -p "$out/web/css" "$out/web/js"
cp -r "$webdir/." "$out/web/"
cp "$pf/PadForge.App/WebAssets/css/padforge.css" "$pf/PadForge.App/WebAssets/css/layout_view.css" "$out/web/css/"
cp "$pf/PadForge.App/WebAssets/js/layout_view.js" "$out/web/js/"

art="$work/assets/img/2DModels"
rm -rf "$art"
mkdir -p "$art"
cp -r "$pf/PadForge.App/2DModels/." "$art/"

# PadForge's 3D models, every colorway of each, packed into the bundles the
# page draws (pack3d.py). The DualShock 3 and 4, DualSense, DualSense Edge,
# Xbox Series and Switch 2 Pro models come under CGTrader's Royalty Free
# license. The Xbox 360, Steam Deck and both Steam Controller models carry
# CC BY-NC-SA 4.0. Only these folders leave the PadForge clone, with
# Models3D, the model classes pack3d.py reads each model's numbers from at
# pack time, so no such number is kept in this repository. A folder already
# taken is not taken again, and the folder they go to is named for taking
# every colorway, since the one before held only the first. The bundles are
# made again when the PadForge commit or the packer changes.
models="$work/pf3d-$pfcommit-colorways"
missing=()
for f in DS3 DS4 DualSense DualSenseEdge XboxSeries Switch2Pro \
    XBOX360 SteamDeck SteamController SteamController2; do
    [ -d "$models/PadForge.App/3DModels/$f" ] || missing+=("PadForge.App/3DModels/$f")
done
[ -d "$models/PadForge.App/Models3D" ] || missing+=("PadForge.App/Models3D")
if [ ${#missing[@]} -gt 0 ]; then
    mkdir -p "$models"
    git -C "$pfclone" archive "$pfcommit" "${missing[@]}" | tar -x -C "$models"
fi
stamp="packed-$pfcommit-$(sha1sum "$here/pack3d.py" | cut -c1-12)"
if [ ! -f "$work/assets/models/$stamp" ]; then
    rm -rf "$work/assets/models"
    mkdir -p "$work/assets/models"
    python -I -B "$here/pack3d.py" "$models/PadForge.App/3DModels" "$work/assets/models"
    touch "$work/assets/models/$stamp"
fi

echo "$commit" > "$out/hidmaestro-commit.txt"
echo "$pfcommit" > "$out/padforge-commit.txt"
echo "built $out with HIDMaestro $commit and PadForge $pfcommit, art in $work/assets"
