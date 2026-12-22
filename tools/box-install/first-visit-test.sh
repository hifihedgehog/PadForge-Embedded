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
# (OnSetupNetwork in PageServer.cs). A second address on the device stands
# in for a home network's. The payload's redirect on port 80
# (setup-redirect) runs there under systemd-socket-activate, one copy for
# each connection with the connection on standard input, as its socket unit
# starts it, and the test follows its answers to the page. The page
# answers at port 8088, the redirect's target, which the namespace leaves
# free. The installed box, its state file and its ports are left alone.
# The test prints statuses and yes or no, never the code, and removes its
# folder at the end. Requests go through Python's http.client, since the
# box image carries no curl.
#
# Usage: first-visit-test.sh PAYLOAD_DIR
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
ip addr add 10.42.0.2/24 dev lo || exit 2
p=$(realpath -e "$1")
port=8088
sdl=/usr/lib/padforge-embedded/libSDL3.so.0
[ -e "$sdl" ] || { echo "no installed SDL at $sdl"; exit 2; }
command -v systemd-socket-activate > /dev/null || { echo "no systemd-socket-activate"; exit 2; }
for q in "$port" 80; do
    if ss -Hltn "sport = :$q" | grep -q .; then
        echo "port $q is taken"
        exit 2
    fi
done
t=$(mktemp -d /var/tmp/first-visit-test.XXXXXX)
cp -r "$p/app" "$t/app"
# The payload carries the program at mode 644 and install.sh sets 755.
chmod 0755 "$t/app/CoreCheck"
state=$t/state/box.json
pid=
hpid=
rpid=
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
    [ -z "$rpid" ] || kill "$rpid" 2> /dev/null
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
# setup view's header. ASKS, when set, goes out as Accept-Language.
cat > "$t/http.py" <<'EOF'
import http.client, os, sys
addr, port, host, path, out, method = sys.argv[1:7]
jar_op, jar = (sys.argv[7:9] + [None, None])[:2]
sent_body = jar.encode() if jar_op == "join" else b""
open(out + "/body", "wb").close()
open(out + "/head", "w").close()
try:
    c = http.client.HTTPConnection(addr, int(port), timeout=10)
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    c.putheader("Host", host)
    if os.environ.get("ASKS"):
        c.putheader("Accept-Language", os.environ["ASKS"])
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
# get80 HOST PATH [METHOD]: the same request to port 80.
get80() {
    python3 -I "$t/http.py" "$addr" 80 "$1" "$2" "$t" "${3:-GET}"
}
# follow: a GET of the last answer's Location, as a browser sends it.
follow() {
    local fa fp fh fpath
    read -r fa fp fh fpath < <(python3 -I -c 'import sys, urllib.parse as up; p = up.urlsplit(sys.argv[1]); print(p.hostname, p.port, p.netloc, p.path + ("?" + p.query if p.query else ""))' "$(header Location)")
    python3 -I "$t/http.py" "$fa" "$fp" "$fh" "$fpath" "$t" GET
}
# raw HEX: sends the bytes HEX to port 80 of $addr, closes its side and
# prints the status, with the headers and body as get leaves them.
cat > "$t/raw.py" <<'EOF'
import socket, sys
addr, data, out = sys.argv[1:4]
open(out + "/body", "wb").close()
open(out + "/head", "w").close()
try:
    s = socket.create_connection((addr, 80), timeout=10)
    s.sendall(bytes.fromhex(data))
    s.shutdown(socket.SHUT_WR)
    got = b""
    while True:
        d = s.recv(4096)
        if not d:
            break
        got += d
except OSError:
    print("000")
    sys.exit(0)
head, _, body = got.partition(b"\r\n\r\n")
lines = head.decode("latin-1").split("\r\n")
open(out + "/head", "w").write("".join(l + "\n" for l in lines[1:]))
open(out + "/body", "wb").write(body)
print(lines[0].split(" ")[1] if len(lines[0].split(" ")) > 1 else "000")
EOF
raw() {
    python3 -I "$t/raw.py" "$addr" "$1" "$t"
}
hexof() { printf '%s' "$1" | od -An -tx1 | tr -d ' \n'; }
# The state file's code and CodeUsed, read here and never printed.
code() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Code"])' "$state"; }
used() { python3 -c 'import json,sys; print("yes" if json.load(open(sys.argv[1])).get("CodeUsed") else "no")' "$state"; }
# The display language it records (TakeFirstLanguage in PageServer.cs).
language() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("Language") or "none")' "$state"; }
has() { grep -qF -- "$1" "$2" && echo yes || echo no; }
# asks LANGUAGES HOST PATH [get's rest]: what a browser that asks for
# LANGUAGES gets: the status and the answer's html element.
asks() {
    local s
    s=$(ASKS="$1" get "${@:2}")
    echo "$s, $(grep -o -m1 '<html[^>]*>' "$t/body")"
}
# words: the language of the page's words (/words.js), with the cookie.
words() {
    get "$local_host" /words.js GET send "$t/jar" > /dev/null
    grep -o -m1 '"tag":"[^"]*"' "$t/body" | cut -d'"' -f4
}
header() { grep -i "^$1:" "$t/head" | tr -d '\r' | cut -d' ' -f2-; }
# to URL: whether the last answer's Location is URL.
to() { [ "$(header Location)" = "$1" ] && echo yes || echo no; }

addr=127.0.0.1
start || exit 1
: > "$t/redirect.err"
systemd-socket-activate -l 0.0.0.0:80 -a --inetd /bin/sh -c 'exec python3 -I "$0" 2>> "$1"' \
    "$p/setup-redirect" "$t/redirect.err" > "$t/activate.log" 2>&1 &
rpid=$!
for _ in $(seq 1 50); do ss -Hltn 'sport = :80' | grep -q . && break; sleep 0.1; done
ss -Hltn 'sport = :80' | grep -q . || { echo "the redirect did not listen"; cat "$t/activate.log"; exit 1; }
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
echo "/ asked for German first: $(asks 'en;q=0.5,de-DE' "$local_host" /), PadForge's German in it $(has '"Dashboard_WebAccessCode":"Zugangscode"' "$t/body"), its own title kept $(has '<title>Access Code</title>' "$t/body")"
echo "/ asked for Taiwan's Chinese: $(asks 'zh-TW,zh;q=0.9' "$local_host" /)"
echo "/ asked for Hebrew alone: $(asks 'he-IL,he;q=0.9' "$local_host" /)"
echo "/ asked for a broken list: $(asks 'x<y>;q=9,;;,\"><script>,*,nb-NO;q=0.1' "$local_host" /)"
echo "/ with Host evil.example, asked for Persian: $(asks fa "evil.example:$port" /)"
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
echo "  /setup asked for Arabic: $(asks 'ar-EG,ar;q=0.9,en;q=0.8' "10.42.0.1:$port" /setup), PadForge's words in it $(has '"RemoteLink_Connect":"\u0627' "$t/body")"
echo "  /setup asked for Japanese: $(asks ja "10.42.0.1:$port" /setup), cache $(header Cache-Control)"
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

# The redirect on port 80, while the code is unused.
s=$(get80 "$me.local" /)
echo "port 80 on 127.0.0.1, /: $s, to http://127.0.0.1:$port/ $(to "http://127.0.0.1:$port/"), cache $(header Cache-Control)"
s=$(follow)
echo "  followed: $s, the first-visit view $(has '<title>Access Code</title>' "$t/body")"
s=$(get80 "$me.local" "/?code=$c")
echo "  /?code= and the code: $s, the code kept in the Location $(to "http://127.0.0.1:$port/?code=$c"), not followed"
addr=10.42.0.2
s=$(get80 "$me.local" "/?a=1&b=%2F")
echo "port 80 on the second address, /?a=1&b=%2F: $s, to the same path and query there $(to "http://10.42.0.2:$port/?a=1&b=%2F")"
s=$(follow)
echo "  followed: $s, the first-visit view $(has '<title>Access Code</title>' "$t/body")"
addr=10.42.0.1
printf '%s' '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Setup</title></head><body><a href="http://10.42.0.1:8088/setup">http://10.42.0.1:8088/setup</a></body></html>' > "$t/setup-body"
n=0
for path in / /generate_204 /hotspot-detect.html "/?code=$c" /setup; do
    s=$(get80 connectivitycheck.gstatic.com "$path")
    if [ "$s" = 302 ] && [ "$(to http://10.42.0.1:8088/setup)" = yes ] && cmp -s "$t/body" "$t/setup-body"; then
        n=$((n + 1))
    fi
done
echo "port 80 on the access point's address: $n of 5 paths answer 302 with the setup view's Location and the body the redirect gave before"
s=$(get80 connectivitycheck.gstatic.com /generate_204 HEAD)
echo "  HEAD: $s, to the setup view $(to http://10.42.0.1:8088/setup)"
s=$(follow)
echo "  followed: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body")"
addr=127.0.0.1
root="http://127.0.0.1:$port/"
s=$(get80 evil.example /)
echo "port 80 with Host evil.example: $s, to 127.0.0.1 $(to "$root")"
s=$(get80 "$me.local" //evil.example/x)
echo "  //evil.example/x: $s, to that path on 127.0.0.1 $(to "http://127.0.0.1:$port//evil.example/x"), host of the Location $(python3 -I -c 'import sys, urllib.parse as up; print(up.urlsplit(sys.argv[1]).hostname)' "$(header Location)")"
s=$(get80 "$me.local" http://evil.example/)
echo "  an absolute target: $s, to the root $(to "$root")"
s=$(get80 "$me.local" '/"<x>')
echo "  a target with a quote and angle brackets: $s, to the root $(to "$root")"
s=$(get80 "$me.local" "/$(printf 'a%.0s' $(seq 1 2100))")
echo "  a target of 2,101 characters: $s, to the root $(to "$root")"
s=$(get80 "$me.local" / HEAD)
echo "  HEAD /: $s, to the root $(to "$root")"
s=$(get80 "$me.local" / POST)
echo "  POST /: $s, to the root $(to "$root")"
s=$(raw "$(hexof 'GET /')c3a9$(hexof ' HTTP/1.1')0d0a0d0a")
echo "  a target with a byte outside ASCII: $s, to the root $(to "$root")"
s=$(raw "$(hexof 'GET /a b HTTP/1.1')0d0a0d0a")
echo "  a request line of four parts: $s, to the root $(to "$root")"
s=$(raw "$(hexof 'GET /ok HTTP/1.1')")
echo "  a request line with no line end: $s, to /ok $(to "http://127.0.0.1:$port/ok")"
s=$(raw "")
echo "  no request at all: $s, to the root $(to "$root")"
echo "the redirect's error output: $(wc -l < "$t/redirect.err") lines"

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
echo "/ after, no cookie, asked for Urdu: $(asks ur "$local_host" /)"
echo "the display language after page loads that asked for none: $(language), the page's words $(words)"
s=$(ASKS='ja,en;q=0.5' get "$local_host" / GET send "$t/jar")
echo "  after one that asked for Japanese: $s, $(language), the page's words $(words)"
s=$(ASKS=de get "$local_host" / GET send "$t/jar")
echo "  after a second browser that asked for German: $s, $(language), the page's words $(words)"
s=$(get80 "$me.local" "/?code=$c")
echo "port 80 after, /?code= and the code: $s, the code kept $(to "http://127.0.0.1:$port/?code=$c")"
s=$(follow)
echo "  followed: $s, the page $(has '<title>PadForge</title>' "$t/body"), the view $(has '<title>Access Code</title>' "$t/body")"
s=$(get80 "$me.local" /)
echo "port 80 after, /: $s, to the root $(to "http://127.0.0.1:$port/")"
s=$(follow)
echo "  followed, no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"

stop
start || exit 1
s=$(get "$local_host" /)
echo "after a restart, / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"

echo "  the display language $(language), the page's words $(words)"

# A language picked in PadForge's settings comes before the recorded one and
# the browser's.
stop
sed -i -E 's#<Language ?/>|<Language></Language>#<Language>fr</Language>#' "$t/app/PadForge.xml"
echo "a pick of French in the settings file: $(has '<Language>fr</Language>' "$t/app/PadForge.xml")"
start || exit 1
echo "  the display language $(language), the page's words $(words), / with no cookie asked for German: $(asks de "$local_host" /)"
stop
sed -i 's#<Language>fr</Language>#<Language />#' "$t/app/PadForge.xml"

# A state file written before box.json recorded CodeUsed holds the
# profile and the code alone. The program counts that code as used.
stop
python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); d.pop("CodeUsed", None); json.dump(d, open(sys.argv[1], "w"))' "$state"
echo "the state file without CodeUsed: $(python3 -I -c 'import json, sys; print("yes" if "CodeUsed" not in json.load(open(sys.argv[1])) else "no")' "$state")"
start || exit 1
s=$(get "$local_host" /)
echo "  / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body"), code used: $(used), the same code $([ "$(code)" = "$c" ] && echo yes || echo no)"
s=$(get "$local_host" /first-visit)
echo "  /first-visit: $s, code in it $(has "$c" "$t/body")"

# The same file when it cannot be written: a folder in the way of the
# program's temporary copy (Save in PageServer.cs) makes the write fail even
# for the namespace's root. The code still counts as used, and the program
# logs that it could not record it.
stop
python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); d.pop("CodeUsed", None); json.dump(d, open(sys.argv[1], "w"))' "$state"
mkdir "$state.tmp"
start || exit 1
s=$(get "$local_host" /)
echo "  with the file unwritable, / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body"), CodeUsed in the file: $(python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); print("absent" if "CodeUsed" not in d else ("yes" if d["CodeUsed"] else "no"))' "$state"), the log says it could not record it: $(grep -c 'could not record that the access code was already in use' "$t/serve.log")"
s=$(get "$local_host" /first-visit)
echo "  /first-visit: $s, code in it $(has "$c" "$t/body")"
rmdir "$state.tmp"
echo "log lines naming the code: $(grep -cF -- "$c" "$t/serve.log"), the redirect's error output: $(wc -l < "$t/redirect.err") lines"
