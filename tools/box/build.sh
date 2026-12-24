#!/usr/bin/env bash
# Makes what the program is built from, in the folder CORE:
#
#   CORE/pf    PadForge's source, the commit that padforge.source names and
#              the one picked on top of it, if it names one
#   CORE/dll   PadForge.Engine.dll and HIDMaestro.Core.dll, compiled for
#              plain .NET from that source and from HIDMaestro's
#
# payload.sh builds what a board installs from that folder. With the word
# check, build.sh also compiles the program for this machine
# (corecheck/build/corebuild.sh), which finds an error sooner than a payload
# does. A folder that is there already is kept while the commits and the
# project files are the same.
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
# usage: [CORE=...] [SOURCES=...] [PADFORGE=...] [HIDMAESTRO=...] build.sh [check]
set -euo pipefail
hmcommit=9866baf60
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/padforge.source"
top="$(cd "$here/../.." && pwd)"
[ ! -f "$top/tools/local.sh" ] || . "$top/tools/local.sh"
C="${CORE:-$top/../work}"
src="${SOURCES:-$top/../sources}"
padforge="${PADFORGE:-$src/PadForge}"
hidmaestro="${HIDMAESTRO:-$src/HIDMaestro}"
mkdir -p "$C/dll" "$C/logs"
C="$(cd "$C" && pwd)"
export CORE="$C" SOURCES="$src"

sums() { cat "$@" 2> /dev/null | sha256sum | cut -c1-16; }
# A Windows program takes a Windows path.
win() { if command -v cygpath > /dev/null; then cygpath -w "$1"; else printf '%s\n' "$1"; fi; }
# compile PROJECT FOLDER: the library names no folder of this machine, so it
# comes without a symbol file and writes FOLDER as /src.
compile() {
    MSYS2_ARG_CONV_EXCL='*' dotnet build "$(win "$1")" -c Release -nologo -v q --configfile "$(win "$here/model/nuget.config")" \
        "-p:PathMap=$(win "$2")=/src" -p:DebugType=none -p:DebugSymbols=false > "$C/logs/$(basename "$1" .csproj).log" 2>&1 ||
        { echo "$1 did not build"; grep ' error ' "$C/logs/$(basename "$1" .csproj).log" | sort -u | head -5; exit 1; }
}

# hook FILE SED NEW: a change to one of PadForge's files, after which NEW has to
# stand in it once. Another count means a PadForge whose file has to be read
# again.
hook() {
    sed -i "$2" "$1"
    [ "$(grep -cF -- "$3" "$1")" = 1 ] || { echo "$1 is not the file this was written for, since it does not hold this once: $3"; exit 1; }
}

want="PadForge $PFTREE"
if [ "$(cat "$C/pf.made" 2> /dev/null)" != "$want" ]; then
    if [ -e "$C/pf" ] && [ ! -e "$C/pf.made" ]; then
        echo "$C/pf is there and this script did not make it, so it stays as it is and nothing is built"; exit 1
    fi
    rm -rf "$C/pf" "$C/pf.made"
    git clone -q --shared --no-checkout "$padforge" "$C/pf"
    git -C "$C/pf" -c advice.detachedHead=false checkout -q --detach "$PFCOMMIT"
    [ -z "$PFPICK" ] || git -C "$C/pf" cherry-pick -n "$PFPICK"
    tree="$(git -C "$C/pf" write-tree)"
    [ "$tree" = "$PFTREE" ] || { echo "$C/pf is tree $tree and not $PFTREE, which padforge.source names"; exit 1; }
    echo "$want" > "$C/pf.made"
fi
echo "PadForge ${PFCOMMIT:0:9}${PFPICK:+ with ${PFPICK:0:9}}, tree ${PFTREE:0:9}"

want="PadForge $PFTREE $(sums "$here"/model/engine-linux/* "$here/model/nuget.config" "$0")"
if [ "$(cat "$C/dll/engine.made" 2> /dev/null)" != "$want" ]; then
    rm -rf "$C/engine" "$C/dll/engine.made"
    mkdir -p "$C/engine"
    cp -r "$C/pf/PadForge.Engine" "$C/pf/SharedVersion.cs" "$C/engine/"
    cp "$here/model/engine-linux/PadForge.Engine.Linux.csproj" "$C/engine/PadForge.Engine/"
    for f in "$here"/model/engine-linux/*.cs; do cp "$f" "$C/engine/PadForge.Engine/Box$(basename "$f")"; done
    # LinkDoors.cs says why.
    link="$C/engine/PadForge.Engine/RemoteLink"
    hook "$link/LinkServer.cs" 's/if (!_autoResponding\.TryAdd(key, 0))/if (IsFull(senderPrefix) || !_autoResponding.TryAdd(key, 0))/' 'if (IsFull(senderPrefix) ||'
    hook "$link/LinkServer.cs" '/Task ListenOnIdentityRelayAsync(/,/^        }/ s/if (!_relayInFlight\.TryAdd(/if (IsFull(call.chan) || !_relayInFlight.TryAdd(/' 'if (IsFull(call.chan) ||'
    hook "$link/LinkServer.cs" '/Task AcceptRelayCallAsync(/,/^        }/ s/_caps, _approve,/_caps, NotPaired,/' '_caps, NotPaired,'
    # SendNow.cs says why. A send that somebody waits for still waits, as the many of a punch do.
    hook "$link/LinkServer.cs" 's/try { sock\.SendTo(dg, ep); return true; }/try { if (SendNow.To(sock, dg, ep)) return true; }/' 'if (SendNow.To(sock, dg, ep)) return true;'
    hook "$link/LinkServer.cs" 's/await _sock\.SendToAsync(dg, SocketFlags\.None, dest, ct)/if (!ct.CanBeCanceled) SendNow.To(_sock, dg, dest); else &/' 'SendNow.To(_sock, dg, dest); else await _sock'
    hook "$link/LinkServer.cs" 's/await _sock\.SendToAsync(dg, SocketFlags\.None, ep, ct)/if (!ct.CanBeCanceled) SendNow.To(_sock, dg, ep); else &/' 'SendNow.To(_sock, dg, ep); else await _sock'
    hook "$link/LinkServer.RemotePlay.cs" 's/try { socket\.SendTo(datagram, SocketFlags\.None, way\.Address); return true; }/try { return SendNow.To(socket, datagram, way.EndPoint); }/' 'return SendNow.To(socket, datagram, way.EndPoint);'
    # It keeps a lock for every device that it has ever begun to call.
    hook "$link/LinkAdmissionCoordinator.cs" 's/_attempts\.Remove(attempt);/& if (attempt.Peer != null \&\& !_attempts.Any(a => string.Equals(a.Peer, attempt.Peer, StringComparison.OrdinalIgnoreCase))) _initiators.Remove(attempt.Peer);/' '_initiators.Remove(attempt.Peer);'
    # TimerHandle.cs says why. Another count means a PadForge whose file has to be read again.
    ry="$C/engine/PadForge.Engine/Common/AnalogKeyboard/Routes/RongYuanRoutes.cs"
    [ "$(grep -o '\bSafeWaitHandle\b' "$ry" | wc -l)" = 5 ] || { echo "$ry does not name SafeWaitHandle five times"; exit 1; }
    sed -i 's/\bSafeWaitHandle\b/BoxTimerHandle/' "$ry"
    # A formula comes in with a profile that somebody sent. PadForge reads and computes it by
    # recursion with no bound on the depth, and a stack that runs out ends the program. So a
    # formula of more than 1,000 words and signs is refused as one with a fault.
    mx="$C/engine/PadForge.Engine/Common/Mapping/MappingExpression.cs"
    [ "$(grep -c 'var tokens = Tokenize(expression);' "$mx")" = 1 ] || { echo "$mx does not read a formula's words in one place"; exit 1; }
    sed -i 's/var tokens = Tokenize(expression);/&\n                if (tokens.Count > 1000)\n                {\n                    result.Error = FormatError(ParseError.UnexpectedTokenAtEnd, tokens[1000].Position, tokens[1000].Text);\n                    return result;\n                }/' "$mx"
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

if [ "${1:-}" = check ]; then
    bash "$here/corecheck/build/corebuild.sh" "$here/model" "$C/work-check" "$C/logs/check.log"
fi
