#!/usr/bin/env bash
# Checks the page server's first visit (FirstVisit in
# tools/box/model/PageServer.cs) on a board. The program comes
# from an unpacked payload (payload.sh) and runs from a copy in a folder of
# its own, since PadForge keeps its settings and the box its transfers
# beside the program, with a fresh state file, at its own port and with the
# board's installed SDL. It listens on every address, as the installed box
# does, so the listener passes every Host to the page server. It runs in a
# network namespace of its own that holds only the loopback device, so no
# other machine reaches it while its code is unused. The setup helper's
# address goes on that device and a stand-in helper reports the access
# point up, so the setup routes answer as on a box in setup
# (OnSetupNetwork in PageServer.cs). The installed box, its state file and
# its port are left alone. The test prints statuses and yes or no, never
# the code, and removes its folder at the end. Requests go through
# Python's http.client, since the box image carries no curl.
#
# Usage: first-visit-test.sh PAYLOAD_DIR [PORT]
set -uo pipefail
if [ -z "${FIRST_VISIT_NS:-}" ]; then
    FIRST_VISIT_NS=1 exec unshare -rn bash "$0" "$@"
fi
if [ "$(ip -o link show | wc -l)" != 1 ]; then
    echo "not in a network namespace of the test's own"
    exit 2
fi
ip link set lo up || exit 2
ip addr add 10.42.0.1/24 dev lo || exit 2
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
# The payload carries the program at mode 644 and install.sh sets 755.
chmod 0755 "$t/app/CoreCheck"
state=$t/state/box.json
pid=
hpid=
# The stand-in helper answers a join as setup_helper.py's serve answers
# one it accepts, and any other request as it answers a state request
# while its access point is up. It logs each request's op and nothing
# else.
cat > "$t/helper.py" <<'EOF'
import json, socket, sys
path, log = sys.argv[1:3]
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.bind(path)
s.listen(8)
state = json.dumps({"state": "hotspot", "address": "10.42.0.1", "networks": []}).encode() + b"\n"
joined = json.dumps({"accepted": True}).encode() + b"\n"
while True:
    c, _ = s.accept()
    with c:
        c.settimeout(5)
        data = b""
        try:
            while not data.endswith(b"\n"):
                d = c.recv(4096)
                if not d:
                    break
                data += d
            op = json.loads(data).get("op")
            c.sendall(joined if op == "join" else state)
        except (OSError, ValueError):
            op = "unreadable"
    with open(log, "a") as f:
        f.write("%s\n" % op)
EOF
start() {
    : > "$t/serve.log"
    "$t/app/CoreCheck" "$sdl" 0 --serve --no-sudo --port "$port" \
        --web "$p/web" --assets "$p/assets" --state "$state" --setup-socket "$t/helper.sock" \
        >> "$t/serve.log" 2>&1 &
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
    [ -z "$hpid" ] || kill "$hpid" 2> /dev/null
    rm -rf --one-file-system "$t"
}
trap cleanup EXIT
: > "$t/helper.log"
python3 -I "$t/helper.py" "$t/helper.sock" "$t/helper.log" &
hpid=$!
for _ in $(seq 1 50); do [ -S "$t/helper.sock" ] && break; sleep 0.1; done

# get HOST PATH [METHOD] [save|send JAR | join BODY]: a request to $addr.
# It prints the status (000 when no answer came within 10 seconds) and
# leaves the body in $t/body and the headers in $t/head. save keeps the
# answer's cookie in JAR, send sends it, and join sends BODY with the
# setup view's header.
cat > "$t/http.py" <<'EOF'
import http.client, sys
addr, port, host, path, out, method = sys.argv[1:7]
jar_op, jar = (sys.argv[7:9] + [None, None])[:2]
sent_body = jar.encode() if jar_op == "join" else b""
open(out + "/body", "wb").close()
open(out + "/head", "w").close()
try:
    c = http.client.HTTPConnection(addr, int(port), timeout=10)
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    c.putheader("Host", host)
    if method == "POST":
        c.putheader("Content-Length", str(len(sent_body)))
    if jar_op == "join":
        c.putheader("X-PadForge-Setup", "1")
        c.putheader("Content-Type", "application/json")
    if jar_op == "send":
        c.putheader("Cookie", open(jar).read().strip())
    c.endheaders(sent_body or None)
    r = c.getresponse()
    body = r.read()
except (OSError, http.client.HTTPException):
    print("000")
    sys.exit(0)
open(out + "/body", "wb").write(body)
with open(out + "/head", "w") as f:
    for k, v in r.getheaders():
        f.write("%s: %s\n" % (k, v))
if jar_op == "save":
    sent = [v.split(";")[0] for k, v in r.getheaders() if k.lower() == "set-cookie"]
    open(jar, "w").write("; ".join(sent))
print(r.status)
EOF
get() {
    python3 -I "$t/http.py" "$addr" "$port" "$1" "$2" "$t" "${3:-GET}" "${@:4}"
}
# The state file's code and CodeUsed, read here and never printed.
code() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Code"])' "$state"; }
used() { python3 -c 'import json,sys; print("yes" if json.load(open(sys.argv[1])).get("CodeUsed") else "no")' "$state"; }
has() { grep -qF -- "$1" "$2" && echo yes || echo no; }
header() { grep -i "^$1:" "$t/head" | tr -d '\r' | cut -d' ' -f2-; }

addr=127.0.0.1
start || exit 1
me=$(hostname)
local_host="127.0.0.1:$port"
echo "state file made: $([ -s "$state" ] && echo yes || echo no), mode $(stat -c %a "$state"), code used: $(used)"
c=$(code)

s=$(get "$local_host" /)
echo "/ on 127.0.0.1: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body"), cache $(header Cache-Control)"
s=$(get "$local_host" /first-visit)
echo "/first-visit on 127.0.0.1: $s, type $(header Content-Type), cache $(header Cache-Control), nosniff $(header X-Content-Type-Options)"
# address ADDRESS: whether /first-visit's answer, in $t/body, holds the
# state file's code and the address http://ADDRESS:PORT/?code=CODE.
address() {
    python3 -I - "$t/body" "$c" "$1" "$port" <<'EOF'
import json, sys
body, code, host, port = sys.argv[1:]
a = json.load(open(body))
print("code is the state file's: %s, address is http://%s:%s/?code= and the code: %s" % (
    "yes" if a.get("code") == code else "no", host, port,
    "yes" if a.get("address") == "http://%s:%s/?code=%s" % (host, port, code) else "no"))
EOF
}
echo "  $(address 127.0.0.1)"
for h in "$me.local:$port" "$me" "$me.local." "127.0.0.1" "localhost:$port" "view.localhost"; do
    s1=$(get "$h" /)
    s2=$(get "$h" /first-visit)
    echo "Host $h: / $s1, /first-visit $s2"
done
s=$(get "[::1]:$port" /)
echo "Host [::1]:$port, which the listener refuses itself: / $s"
for h in "evil.example:$port" "$me.evil.example" "127.0.0.1.evil.example" "$me.local.evil.example" "localhost.evil.example" "1.2.3:$port"; do
    s1=$(get "$h" /)
    b1=$(has "$c" "$t/body")
    s2=$(get "$h" /first-visit)
    b2=$(has "$c" "$t/body")
    echo "Host $h: / $s1 (code in it $b1), /first-visit $s2 (code in it $b2)"
done
addr=10.42.0.1
s=$(get "10.42.0.1:$port" /setup)
echo "on the access point's address, /setup: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body")"
s=$(get "10.42.0.1:$port" /setup/state)
echo "  /setup/state: $s, state hotspot $(has '"state":"hotspot"' "$t/body")"
s=$(get "10.42.0.1:$port" /)
echo "  /: $s, the first-visit view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"
s=$(get "$me.local:$port" /first-visit)
echo "  /first-visit with Host $me.local: $s, code in it $(has "$c" "$t/body")"
s=$(get "10.42.0.1:$port" /setup/join POST join '{"id":"test","password":"test"}')
echo "  a join the helper accepts: $s, accepted $(has '"accepted":true' "$t/body"), $(address "$me.local"), code used: $(used)"
s=$(get "$me.local:$port" /setup)
echo "  /setup with Host $me.local: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body")"
s=$(get "evil.example:$port" /setup)
echo "  /setup with Host evil.example: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body")"
s=$(get "evil.example:$port" /setup/join POST join '{"id":"test","password":"test"}')
echo "  the same join with Host evil.example: $s, code in it $(has "$c" "$t/body")"
addr=127.0.0.1
s=$(get "$local_host" /setup)
echo "on 127.0.0.1, /setup: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body")"
echo "helper requests: $(sort "$t/helper.log" | uniq -c | tr -s ' ' | paste -sd, -)"
n429=0
for _ in $(seq 1 15); do
    for path in / /first-visit; do
        [ "$(get "$local_host" "$path")" = 429 ] && n429=$((n429 + 1))
    done
done
echo "30 loads in the window: 429 answers $n429"
s=$(get "$local_host" /first-visit POST)
echo "POST /first-visit: $s"
s=$(get "$local_host" /first-visit HEAD)
echo "HEAD /first-visit: $s"
wrong=$(python3 -c 'import sys; c=sys.argv[1]; print("%06d" % ((int(c) + 1) % 1000000))' "$c")
s=$(get "$local_host" "/?code=$wrong")
echo "/ with a wrong code: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"
echo "code used before its first use: $(used)"

s=$(get "$local_host" "/?code=$c" GET save "$t/jar")
echo "/ with the code: $s, the view $(has '<title>Access Code</title>' "$t/body"), cookie set $(grep -qi '^set-cookie: bx=' "$t/head" && echo yes || echo no), code used: $(used)"
s=$(get "$local_host" /)
echo "/ after, no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"
s=$(get "$local_host" /first-visit)
echo "/first-visit after, no cookie: $s, code in it $(has "$c" "$t/body")"
s=$(get "evil.example:$port" /)
echo "/ after, Host evil.example: $s"
s=$(get "$local_host" / GET send "$t/jar")
echo "/ after, with the cookie: $s, the view $(has '<title>Access Code</title>' "$t/body")"

stop
start || exit 1
s=$(get "$local_host" /)
echo "after a restart, / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"
echo "log lines naming the code: $(grep -cF -- "$c" "$t/serve.log")"
