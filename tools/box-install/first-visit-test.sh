#!/usr/bin/env bash
# Checks the page server's first visit (FirstVisit in
# tools/box/model/PageServer.cs) on a board. The program comes
# from an unpacked payload (payload.sh) and runs from a copy in a folder of
# its own, since PadForge keeps its settings and the box its transfers
# beside the program, with a fresh state file, on 127.0.0.1 at its own port
# and with the board's installed SDL. The installed box, its state file and
# its port are left alone. The test prints statuses and yes or no, never
# the code, and removes its folder at the end.
#
# Usage: first-visit-test.sh PAYLOAD_DIR [PORT]
set -uo pipefail
p=$(realpath -e "$1")
port=${2:-8099}
sdl=/usr/lib/padforge-embedded/libSDL3.so.0
[ -e "$sdl" ] || { echo "no installed SDL at $sdl"; exit 2; }
if ss -Hltn "sport = :$port" | grep -q .; then
    echo "port $port is taken"
    exit 2
fi
t=$(mktemp -d /var/tmp/first-visit-test.XXXXXX)
cp -r "$p/app" "$t/app"
state=$t/state/box.json
pid=
start() {
    : > "$t/serve.log"
    "$t/app/CoreCheck" "$sdl" 0 --serve --no-sudo --bind 127.0.0.1 --port "$port" \
        --web "$p/web" --assets "$p/assets" --state "$state" >> "$t/serve.log" 2>&1 &
    pid=$!
    for _ in $(seq 1 240); do
        grep -q "serving http" "$t/serve.log" && return 0
        kill -0 "$pid" 2> /dev/null || break
        sleep 0.5
    done
    echo "the program did not start"
    tail -5 "$t/serve.log"
    return 1
}
stop() {
    [ -n "$pid" ] || return 0
    kill -TERM "$pid" 2> /dev/null
    wait "$pid" 2> /dev/null
    pid=
}
cleanup() {
    stop
    rm -rf --one-file-system "$t"
}
trap cleanup EXIT

# get HOST PATH [CURL OPTIONS...]: the status, the body in $t/body and the
# headers in $t/head.
get() {
    local host=$1 path=$2
    shift 2
    curl -s -o "$t/body" -D "$t/head" -w '%{http_code}' -H "Host: $host" "$@" "http://127.0.0.1:$port$path"
}
# The state file's code and CodeUsed, read here and never printed.
code() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Code"])' "$state"; }
used() { python3 -c 'import json,sys; print("yes" if json.load(open(sys.argv[1])).get("CodeUsed") else "no")' "$state"; }
has() { grep -qF -- "$1" "$2" && echo yes || echo no; }
header() { grep -i "^$1:" "$t/head" | tr -d '\r' | cut -d' ' -f2-; }

start || exit 1
me=$(hostname)
local_host="127.0.0.1:$port"
echo "state file made: $([ -s "$state" ] && echo yes || echo no), mode $(stat -c %a "$state"), code used: $(used)"
c=$(code)

s=$(get "$local_host" /)
echo "/ on 127.0.0.1: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body"), cache $(header Cache-Control)"
s=$(get "$local_host" /first-visit)
echo "/first-visit on 127.0.0.1: $s, type $(header Content-Type), cache $(header Cache-Control), nosniff $(header X-Content-Type-Options)"
python3 - "$t/body" "$c" "$me" "$port" <<'EOF'
import json, sys
body, code, me, port = sys.argv[1:]
a = json.load(open(body))
print("  code is the state file's: %s, address is http://%s.local:%s/?code= and the code: %s" % (
    "yes" if a.get("code") == code else "no", me, port,
    "yes" if a.get("address") == "http://%s.local:%s/?code=%s" % (me, port, code) else "no"))
EOF
for h in "$me.local:$port" "$me" "$me.local." "[::1]:$port" "127.0.0.1"; do
    s1=$(get "$h" /)
    s2=$(get "$h" /first-visit)
    echo "Host $h: / $s1, /first-visit $s2"
done
for h in "evil.example:$port" "$me.evil.example" "127.0.0.1.evil.example" "$me.local.evil.example" "1.2.3:$port"; do
    s1=$(get "$h" /)
    b1=$(has "$c" "$t/body")
    s2=$(get "$h" /first-visit)
    b2=$(has "$c" "$t/body")
    echo "Host $h: / $s1 (code in it $b1), /first-visit $s2 (code in it $b2)"
done
n429=0
for _ in $(seq 1 15); do
    for path in / /first-visit; do
        [ "$(get "$local_host" "$path")" = 429 ] && n429=$((n429 + 1))
    done
done
echo "30 loads in the window: 429 answers $n429"
s=$(get "$local_host" /first-visit -X POST)
echo "POST /first-visit: $s"
s=$(get "$local_host" /first-visit -X HEAD)
echo "HEAD /first-visit: $s"
wrong=$(python3 -c 'import sys; c=sys.argv[1]; print("%06d" % ((int(c) + 1) % 1000000))' "$c")
s=$(get "$local_host" "/?code=$wrong")
echo "/ with a wrong code: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"
echo "code used before its first use: $(used)"

s=$(get "$local_host" "/?code=$c" -c "$t/jar")
echo "/ with the code: $s, the view $(has '<title>Access Code</title>' "$t/body"), cookie set $(grep -qi '^set-cookie: bx=' "$t/head" && echo yes || echo no), code used: $(used)"
s=$(get "$local_host" /)
echo "/ after, no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"
s=$(get "$local_host" /first-visit)
echo "/first-visit after, no cookie: $s, code in it $(has "$c" "$t/body")"
s=$(get "evil.example:$port" /)
echo "/ after, Host evil.example: $s"
s=$(get "$local_host" / -b "$t/jar")
echo "/ after, with the cookie: $s, the view $(has '<title>Access Code</title>' "$t/body")"

stop
start || exit 1
s=$(get "$local_host" /)
echo "after a restart, / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"
echo "log lines naming the code: $(grep -cF -- "$c" "$t/serve.log")"
