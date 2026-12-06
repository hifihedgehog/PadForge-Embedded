#!/bin/sh
# Starts the feed in the background on the board, after stopping the
# one this script started before, if it still runs. The pid file names it, so
# no pattern match can catch the shell that runs this.
# Usage: feed-run.sh LOGFILE PROFILE SOCKET [feed options]
#        feed-run.sh stop
P=/tmp/padforge-feed.pid
stop() {
    if [ -f "$P" ] && kill -0 "$(cat "$P")" 2>/dev/null; then
        kill -TERM "$(cat "$P")"
        for i in $(seq 1 50); do
            kill -0 "$(cat "$P")" 2>/dev/null || break
            sleep 0.1
        done
    fi
    rm -f "$P"
}
stop
[ "$1" = stop ] && exit 0
L=${1:?log file}
shift
mkdir -p "$(dirname "$L")"
rm -f "$L"
nohup setsid "$HOME/.dotnet/dotnet" "$HOME/bridge/BoxBridge.dll" feed "$@" > "$L" 2>&1 < /dev/null &
echo $! > "$P"
