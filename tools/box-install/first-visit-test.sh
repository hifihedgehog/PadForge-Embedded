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
# while its access point is up. Both answers carry had_network as the file
# $t/had gives it in JSON, and leave it out while that file is empty, as a
# helper from before the member does, and saved the same way as $t/saved
# gives it. The answer to state has joined too, the
# mark of a join, which is the text of the file $t/joined, null while that
# file is empty, and left out while it is missing. It logs each request's op
# and whether a join asks for a mark, and nothing else.
printf true > "$t/had"
printf false > "$t/saved"
: > "$t/joined"
cat > "$t/helper.py" <<'EOF'
import json, os, socket, sys
path, log, had, joined, saved = sys.argv[1:6]
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.bind(path)
s.listen(8)
def line(answer):
    for name, held in ("had_network", had), ("saved", saved):
        text = open(held).read()
        if text:
            answer[name] = json.loads(text)
    return json.dumps(answer).encode() + b"\n"
def state():
    a = {"state": "hotspot", "address": "10.42.0.1", "networks": [], "error": "could not join", "reason": "address", "tried": "Attic"}
    if os.path.exists(joined):
        a["joined"] = open(joined).read() or None
    return a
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
            asked = json.loads(data)
            op = asked.get("op")
            c.sendall(line({"accepted": True} if op == "join" else state()))
            op = "join for a mark" if asked.get("mark") is True else op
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
helper() {
    rm -f "$t/helper.sock"
    python3 -I "$t/helper.py" "$t/helper.sock" "$t/helper.log" "$t/had" "$t/joined" "$t/saved" &
    hpid=$!
    for _ in $(seq 1 50); do [ -S "$t/helper.sock" ] && break; sleep 0.1; done
}
helper

# get HOST PATH [METHOD] [save|send JAR | join BODY]: a request to $addr.
# It prints the status (000 when no answer came within 10 seconds) and
# leaves the body in $t/body and the headers in $t/head. save keeps the
# answer's cookie in JAR, send sends it, and join sends BODY with the
# setup view's header. ASKS, when set, goes out as Accept-Language, NAMED as
# the name of a browser that asks at the box, FROM as the Origin, and the
# cookie in the file IN, when set, with every request.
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
    for name, header in ("ASKS", "Accept-Language"), ("NAMED", "X-PadForge-AtBox"), ("FROM", "Origin"):
        if os.environ.get(name):
            c.putheader(header, os.environ[name])
    if method == "POST":
        c.putheader("Content-Length", str(len(sent_body)))
    if jar_op == "join":
        c.putheader("X-PadForge-Setup", "1")
        c.putheader("Content-Type", "application/json")
    if jar_op == "send" or os.environ.get("IN"):
        c.putheader("Cookie", open(jar if jar_op == "send" else os.environ["IN"]).read().strip())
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
    # Nothing finds the box by its name in here.
    [ "$fa" != "$here" ] || fa=$addr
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
# The state file's code, the key of the page's cookie and CodeUsed, read
# here and never printed.
code() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Code"])' "$state"; }
key() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("Key") or "none")' "$state"; }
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
# cookie: what the last answer's cookie holds, by kind, and its attributes.
cookie() {
    python3 -I - "$(header Set-Cookie)" "$(code)" "$(key)" <<'EOF'
import sys
sent, code, key = sys.argv[1:]
if not sent:
    print("no cookie")
    sys.exit()
value = sent.split(";")[0].partition("=")[2]
rest = sorted(p.strip() for p in sent.split(";")[1:])
print("a cookie with %s, %s" % ("the key" if value == key and len(key) == 64 else "the code" if value == code else "another value", ", ".join(rest)))
EOF
}
# joins WHAT: the state and a join's answer on the setup view, while the
# helper answers WHAT to whether the box has ever had a network.
joins() {
    printf '%s' "$1" > "$t/had"
    local s1 g s2 bare="\"address\":\"http://$me.local:$port/\""
    addr=10.42.0.1
    s1=$(get "10.42.0.1:$port" /setup/state)
    g="$(grep -oE '"(givesCode|codeAfter)":[a-z]*' "$t/body" | paste -sd' '), the code in it $(has "$c" "$t/body"), the bare address $(has "$bare" "$t/body")"
    s2=$(get "10.42.0.1:$port" /setup/join POST join '{"id":"test","password":"test"}')
    echo "$s1, $g, a join $s2, accepted $(has '"accepted":true' "$t/body"), code in it $(has "$c" "$t/body"), $(grep -oE '"codeAfter":[a-z]*' "$t/body"), the bare address $(has "$bare" "$t/body")"
}
# worked: the helper's mark of a join that worked on a box that had never had
# a network, another one for each.
worked() { python3 -I -c 'import uuid; print(uuid.uuid4(), end="")' > "$t/joined"; }
# taken: whether the state file holds the helper's mark.
taken() { python3 -I -c 'import json,sys; print("yes" if json.load(open(sys.argv[1])).get("Joined") == open(sys.argv[2]).read() else "no")' "$state" "$t/joined"; }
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
# The box's name as the redirect writes it (host_of in setup-redirect).
here=$(printf %s "${me%%.*}" | tr A-Z a-z).local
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
echo "  /setup/state: $s, state hotspot $(has '"state":"hotspot"' "$t/body"), the last join's failure in it $(has '"error":"could not join","reason":"address","tried":"Attic"' "$t/body")"
for h in true false ""; do echo "  code unused, had_network ${h:-left out}: $(joins "$h")"; done
addr=10.42.0.1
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
s=$(get "evil.example:$port" /setup/state)
echo "  /setup/state with Host evil.example: $s, code in it $(has "$c" "$t/body")"
addr=127.0.0.1
s=$(get "$local_host" /setup)
echo "on 127.0.0.1, /setup: $s, the setup view $(has '<title>Set Up Wi-Fi</title>' "$t/body"), /setup/state: $(get "$local_host" /setup/state), code in it $(has "$c" "$t/body")"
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
echo "the code's digits: $(printf %s "$c" | tr -cd 0-9 | wc -c)"
wrong=$(python3 -c 'import sys; c=sys.argv[1]; print(str((int(c) + 1) % 10 ** len(c)).zfill(len(c)))' "$c")
s=$(get "$local_host" "/?code=$wrong")
echo "/ with a wrong code: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used)"

# The redirect on port 80, while the code is unused.
s=$(get80 "$me.local" /)
echo "port 80 at the box's name, /: $s, to the same name $(to "http://$here:$port/"), cache $(header Cache-Control)"
s=$(follow)
echo "  followed: $s, the first-visit view $(has '<title>Access Code</title>' "$t/body")"
s=$(get80 "$me.local" "/?code=$c")
echo "  /?code= and the code: $s, the code kept in the Location $(to "http://$here:$port/?code=$c"), not followed"
addr=10.42.0.2
s=$(get80 10.42.0.2 "/?a=1&b=%2F")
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
named="http://$here:$port/"
s=$(get80 evil.example /)
echo "port 80 with Host evil.example: $s, to 127.0.0.1 $(to "$root")"
s=$(get80 "$me.local" //evil.example/x)
echo "  //evil.example/x: $s, to that path at the box's name $(to "http://$here:$port//evil.example/x"), host of the Location $(python3 -I -c 'import sys, urllib.parse as up; print(up.urlsplit(sys.argv[1]).hostname)' "$(header Location)")"
s=$(get80 "$me.local" http://evil.example/)
echo "  an absolute target: $s, to the root $(to "$named")"
s=$(get80 "$me.local" '/"<x>')
echo "  a target with a quote and angle brackets: $s, to the root $(to "$named")"
s=$(get80 "$me.local" "/$(printf 'a%.0s' $(seq 1 2100))")
echo "  a target of 2,101 characters: $s, to the root $(to "$named")"
s=$(get80 "$me.local" / HEAD)
echo "  HEAD /: $s, to the root $(to "$named")"
s=$(get80 "$me.local" / POST)
echo "  POST /: $s, to the root $(to "$named")"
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

echo "the cookie's key in the state file: $(key | grep -cE '^[0-9a-f]{64}$')"
s=$(get "$local_host" "/?code=$c" GET save "$t/jar")
echo "/ with the code: $s, the view $(has '<title>Access Code</title>' "$t/body"), $(cookie), code used: $(used)"
s=$(get "$local_host" /)
echo "/ after, no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"
s=$(get "$local_host" /first-visit)
echo "/first-visit after, no cookie: $s, code in it $(has "$c" "$t/body")"
s=$(get "evil.example:$port" /)
echo "/ after, Host evil.example: $s, a field for the code $(has '<form' "$t/body")"
s=$(get "evil.example:$port" "/?code=$c")
echo "  with the code: $s, the page $(has '<title>PadForge</title>' "$t/body"), $(cookie), who may load it $(header Cross-Origin-Resource-Policy), nosniff $(header X-Content-Type-Options)"
s=$(get "$local_host" / GET send "$t/jar")
echo "/ after, with the cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), $(cookie)"
s=$(get "$local_host" /shell/shell.js GET send "$t/jar")
echo "  a file of the page with it: $s, $(cookie)"

# Settings' Access Code row reads the code and the address here.
s=$(get "$local_host" /api/access-code)
echo "/api/access-code, no cookie: $s, code in it $(has "$c" "$t/body")"
for a in 127.0.0.1 10.42.0.2 10.42.0.1; do
    addr=$a
    s=$(get "$a:$port" /api/access-code GET send "$t/jar")
    echo "  with the cookie on $a: $s, cache $(header Cache-Control), nosniff $(header X-Content-Type-Options), $(address "$([ "$a" = 10.42.0.1 ] && echo "$me.local" || echo "$a")")"
done
addr=127.0.0.1
s=$(get "$local_host" /api/access-code POST send "$t/jar")
echo "  POST: $s, code in it $(has "$c" "$t/body")"

# The page that asks for the code has a field for it, which a plain form
# sends to / as the full address carries it.
s=$(get "$local_host" /)
echo "the refusal: $s, a form to / $(has '<form action="/" method="get">' "$t/body"), its field named code $(has 'name="code"' "$t/body"), its words $(has '<label for="code">Access Code</label>' "$t/body") and $(has '<button type="submit">Open Page</button>' "$t/body"), its scripts: $(grep -o '<script[^>]*>' "$t/body" | paste -sd' ')"
echo "  asked for German: $(asks de "$local_host" /), its words $(has '<label for="code">Zugangscode</label>' "$t/body")"
s=$(get "$local_host" "/?code=+$c+")
echo "  the code typed with a space on each side: $s, the page $(has '<title>PadForge</title>' "$t/body"), $(cookie)"
s=$(get "$local_host" "/?code=")
echo "  an empty field: $s, a form $(has '<form action="/" method="get">' "$t/body")"

# The button of that page is for somebody who stands at the box and presses the
# keys that the page shows on a controller that is plugged in there
# (model/AtBox.cs). The namespace has no controller, so nobody gets the code
# here. CoreCheck --at-box checks the keys.
# ask NAME METHOD [HOST]: a request of the browser NAME, its status and the
# state that the answer names.
ask() {
    local s
    s=$(NAMED="$1" get "${3:-$local_host}" /at-box "$2")
    s="$s $(grep -oE '"state":"[a-z]*"' "$t/body" | cut -d'"' -f4)"
    echo "${s% }"
}
# keys: the row of the last answer, when it is one: View, four directions, Menu.
keys() { grep -oE '"keys":\["view"(,"(up|right|down|left)"){4},"menu"\]' "$t/body"; }
# crowd: 100 browsers ask in a row, and what they are told.
crowd() {
    python3 -I - "$addr" "$port" "$local_host" <<'EOF'
import collections, http.client, json, sys
addr, port, host = sys.argv[1:]
n = collections.Counter()
c = http.client.HTTPConnection(addr, int(port), timeout=10)
for i in range(100):
    c.request("POST", "/at-box", headers={"Host": host, "X-PadForge-AtBox": "%032x" % i})
    r = c.getresponse()
    n["%d %s" % (r.status, json.loads(r.read()).get("state"))] += 1
print(", ".join("%s: %d" % (s, n[s]) for s in sorted(n)))
EOF
}
one=$(printf '1%.0s' $(seq 1 32))
two=$(printf '2%.0s' $(seq 1 32))
three=$(printf '3%.0s' $(seq 1 32))
s=$(get "$local_host" /)
echo "the button for somebody at the box: hidden without a script $(has '<div id="at-box" hidden>' "$t/body"), its words $(has '<button type="button">Show the Access Code</button>' "$t/body"), hidden lines under it: $(grep -o '<p data-state="[a-z ]*" hidden>' "$t/body" | wc -l), a hidden row for the keys $(has '<ol data-state="press" dir="ltr" hidden></ol>' "$t/body")"
s=$(get "$local_host" /at-box.js)
echo "  its script with no cookie: $s, $(header Content-Type)"
before=$(stat -c %s "$t/serve.log")
echo "  a page that has not asked: $(ask "$one" GET)"
s=$(ask "$one" POST)
row=$(keys)
echo "  it asks: $s, a row of keys $([ -n "$row" ] && echo yes || echo no), the code in it $(has "$c" "$t/body"), cache $(header Cache-Control), $(cookie)"
s=$(ask "$one" GET)
echo "  it goes on asking: $s, the same keys $([ "$(keys)" = "$row" ] && echo yes || echo no)"
s=$(ASKS=de ask "$one" GET)
echo "  asked for German: $s, the word of the first key: $(grep -o '"words":\["[^"]*"' "$t/body" | cut -d'"' -f4)"
s=$(ask "$two" POST)
echo "  a second browser: $s, keys of its own $([ -n "$(keys)" ] && [ "$(keys)" != "$row" ] && echo yes || echo no), and the first then: $(ask "$one" GET)"
echo "  a third one at the same address: $(ask "$three" POST), the code in it $(has "$c" "$t/body")"
for _ in $(seq 1 11); do
    sleep 1
    ask "$one" GET > /dev/null
done
echo "  eleven seconds after the second one's last word: $(ask "$one" GET), the second $(ask "$two" GET), the third $(ask "$three" POST)"
echo "  no name: $(ask "" POST), a name that is none: $(ask "me" POST), Host evil.example: $(ask "$one" POST "evil.example:$port"), DELETE: $(ask "$one" DELETE), $(header Allow)"
echo "  a page of another site: $(FROM=http://evil.example ask "$one" POST), its browser's question: $(FROM=http://evil.example get "$local_host" /at-box OPTIONS), who may ask from elsewhere: $(header Access-Control-Allow-Origin | grep . || echo nobody)"
echo "  a page of another port: $(FROM="http://127.0.0.1:81" ask "$one" POST), the page itself: $(FROM="http://$local_host" ask "$one" POST)"
echo "  100 more browsers at that address: $(crowd), and since the first ask the log grew by $(($(stat -c %s "$t/serve.log") - before)) bytes"
addr=10.42.0.1
s=$(get "10.42.0.1:$port" /setup)
echo "  the setup view has the button too: $(has '<div id="at-box" hidden>' "$t/body"), its words in it $(has '"Box_AtBox_Press":' "$t/body") and $(has '"Box_Screen_ShowCode":' "$t/body"), its script there: $(get "10.42.0.1:$port" /at-box.js), an ask there: $(ask "$one" GET "10.42.0.1:$port")"
addr=127.0.0.1

# A box whose code has opened the page hands it over on the setup network no
# more. On a box that knows no network and has never had one, the helper marks
# a join that worked when a browser that is in made it, and the plain address
# then shows the code on the network the box joined, until a browser that is in
# opens the page. Any other box gets no mark, whatever its joins do.
# visits: what the plain address gives a browser with no cookie, on the
# second address, which stands in for that network's, and on the setup
# network's.
visits() {
    local s1 v s2 b s3
    addr=10.42.0.2
    s1=$(get "10.42.0.2:$port" /)
    v=$(has '<title>Access Code</title>' "$t/body")
    s2=$(get "10.42.0.2:$port" /first-visit)
    b=$(has "$c" "$t/body")
    addr=10.42.0.1
    s3="$(get "10.42.0.1:$port" /) and $(get "10.42.0.1:$port" /first-visit)"
    echo "  the plain address: $s1, the first-visit view $v, /first-visit $s2, code in it $b, on the setup network $s3, code in it $(has "$c" "$t/body")"
}
restart() { stop; start || exit 1; }
killed() {
    kill -KILL "$pid" 2> /dev/null
    wait "$pid" 2> /dev/null
    start || exit 1
}
for h in true "" '"false"'; do
    echo "code used, had_network ${h:-left out}, a join: $(joins "$h"), code used: $(used)"
    visits
done
for k in true ""; do
    printf '%s' "$k" > "$t/saved"
    echo "code used, saved ${k:-left out}, had_network false, a join: $(joins false), code used: $(used)"
    visits
done
printf false > "$t/saved"
rm -f "$t/joined"
echo "code used, a helper with no word of marks: $(joins "")"
visits
: > "$t/joined"
echo "code used, had_network false, a join that failed: $(joins false)"
visits
for way in "the code" "the cookie's key"; do
    n=$(grep -c '^join for a mark$' "$t/helper.log")
    echo "code used, had_network false, a join: $(joins false)"
    echo "  it asked for a mark: $(($(grep -c '^join for a mark$' "$t/helper.log") - n)) times"
    echo "  a join by a browser that is in: $(IN="$t/jar" joins false)"
    echo "  it asked for a mark: $(($(grep -c '^join for a mark$' "$t/helper.log") - n)) times"
    worked
    printf true > "$t/had"
    echo "  the join worked: the mark taken $(taken), code used: $(used)"
    visits
    addr=10.42.0.2
    s=$(get "evil.example:$port" /)
    echo "  with Host evil.example: $s, code in it $(has "$c" "$t/body")"
    s=$(get "10.42.0.2:$port" "/?code=$wrong")
    echo "  a visit with a wrong code: $s, the mark taken $(taken)"
    s=$(get "10.42.0.2:$port" /shell/shell.js GET send "$t/jar")
    echo "  a file of the page, with the cookie: $s, the mark taken $(taken)"
    if [ "$way" = "the code" ]; then
        s=$(get "10.42.0.2:$port" "/?code=$c")
    else
        s=$(get "10.42.0.2:$port" / GET send "$t/jar")
    fi
    echo "  a visit with $way: $s, the page $(has '<title>PadForge</title>' "$t/body"), the mark taken $(taken), code used: $(used), mode $(stat -c %a "$state")"
    visits
    echo "  the network lost while the box runs, and a join: $(joins true)"
    visits
done
# The mark outlasts a start of the program and a power cut before the visit,
# and the visit outlasts them after it.
worked
restart
echo "a join that worked, then a start of the program: the mark taken $(taken)"
visits
killed
echo "  then the program killed and started: the mark taken $(taken)"
visits
addr=10.42.0.2
echo "  a visit with the code: $(get "10.42.0.2:$port" "/?code=$c"), the mark taken $(taken)"
killed
echo "  the program killed after the visit and started:"
visits
# A helper that does not run opens nothing and keeps nobody out.
worked
kill "$hpid" 2> /dev/null
wait "$hpid" 2> /dev/null
echo "a join that worked, and the helper stopped:"
visits
addr=10.42.0.2
echo "  a visit with the code: $(get "10.42.0.2:$port" "/?code=$c"), the mark taken $(taken)"
helper
echo "  the helper started again:"
visits
addr=10.42.0.2
echo "  a visit with the code: $(get "10.42.0.2:$port" "/?code=$c"), the mark taken $(taken)"
visits
: > "$t/joined"
addr=127.0.0.1

# The code is good in the address alone, never in the cookie.
echo "bx=$c" > "$t/codejar"
s=$(get "$local_host" / GET send "$t/codejar")
echo "a cookie that holds the code: $s, the page $(has '<title>PadForge</title>' "$t/body"), $(cookie)"
echo "/ after, no cookie, asked for Urdu: $(asks ur "$local_host" /)"
echo "the display language after page loads that asked for none: $(language), the page's words $(words)"
s=$(ASKS='ja,en;q=0.5' get "$local_host" / GET send "$t/jar")
echo "  after one that asked for Japanese: $s, $(language), the page's words $(words)"
s=$(ASKS=de get "$local_host" / GET send "$t/jar")
echo "  after a second browser that asked for German: $s, $(language), the page's words $(words)"
s=$(get80 "$me.local" "/?code=$c")
echo "port 80 after, /?code= and the code: $s, the code kept $(to "http://$here:$port/?code=$c")"
s=$(follow)
echo "  followed: $s, the page $(has '<title>PadForge</title>' "$t/body"), the view $(has '<title>Access Code</title>' "$t/body")"
s=$(get80 "$me.local" /)
echo "port 80 after, /: $s, to the root $(to "$named")"
s=$(follow)
echo "  followed, no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code in it $(has "$c" "$t/body")"

# The limit on wrong tries is 20 in a minute, and it holds for given codes
# alone. None has counted above: the wrong code in the address before the
# code's first use got the view and did not count.
printf 'bx=%064d' 0 > "$t/nokey"
n401=0
for _ in $(seq 1 30); do
    for path in / /shell/shell.js; do
        [ "$(get "$local_host" "$path")" = 401 ] && n401=$((n401 + 1))
    done
    [ "$(get "$local_host" / GET send "$t/nokey")" = 401 ] && n401=$((n401 + 1))
done
echo "90 requests with no code or a wrong key: 401 answers $n401, then / with the cookie $(get "$local_host" / GET send "$t/jar")"
# tries HOST: 25 wrong codes with that Host. They go out in one process, so
# that all fall within the minute.
tries() {
    python3 -I - "$addr" "$port" "$1" "$wrong" <<'EOF'
import collections, http.client, sys
addr, port, host, wrong = sys.argv[1:]
n = collections.Counter()
for _ in range(25):
    c = http.client.HTTPConnection(addr, int(port), timeout=10)
    c.request("GET", "/?code=" + wrong, headers={"Host": host})
    r = c.getresponse()
    r.read()
    c.close()
    n[r.status] += 1
print(", ".join("%d answers %d" % (s, n[s]) for s in sorted(n)))
EOF
}
echo "25 wrong codes with Host evil.example: $(tries "evil.example:$port"), then the right one at the box's address: $(get "$local_host" "/?code=$c")"
echo "25 wrong codes: $(tries "$local_host")"
echo "  then the right code: $(get "$local_host" "/?code=$c"), a cookie that holds the code: $(get "$local_host" / GET send "$t/codejar"), no code: $(get "$local_host" /), the cookie with the key: $(get "$local_host" / GET send "$t/jar")"
echo "  and an ask at the box: $(ask "$one" POST)"
# A visitor who is not signed in, asks for a path of 60 KB and leaves before
# the answer is out writes nothing into the log, which a box has on its card.
# The last byte of the request and the end of the connection come together,
# so the program finds nobody to answer.
leave() {
    python3 -I - "$addr" "$port" "$local_host" <<'EOF'
import socket, struct, sys, time
addr, port, host = sys.argv[1:]
for _ in range(100):
    s = socket.create_connection((addr, int(port)), timeout=10)
    s.sendall(b"GET /" + b"x" * 60000 + b" HTTP/1.1\r\nHost: " + host.encode() + b"\r\n\r")
    time.sleep(0.02)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    s.sendall(b"\n")
    s.close()
time.sleep(1)
EOF
}
before=$(stat -c %s "$t/serve.log")
leave
echo "100 visitors who left after a path of 60 KB: the log grew by $(($(stat -c %s "$t/serve.log") - before)) bytes"
# A header full of cookies costs the program little more than one with none.
python3 -I -c 'print("; ".join("a%d=1" % i for i in range(7000)), end="")' > "$t/many"
echo "a request with 7,000 cookies: $(python3 -I - "$addr" "$port" "$local_host" "$t/many" <<'EOF'
import http.client, sys, time
addr, port, host, many = sys.argv[1:]
def run(cookies):
    c = http.client.HTTPConnection(addr, int(port), timeout=10)
    t0 = time.monotonic()
    c.request("GET", "/", headers={"Host": host, **({"Cookie": cookies} if cookies else {})})
    r = c.getresponse()
    r.read()
    c.close()
    return r.status, (time.monotonic() - t0) * 1000
plain = min(run(None)[1] for _ in range(5))
status = run(open(many).read())[0]
full = min(run(open(many).read())[1] for _ in range(5))
print("%d, less than 100 ms more than one with none: %s" % (status, "yes" if full - plain < 100 else "no, %d ms" % (full - plain)))
EOF
)"

stop
start || exit 1
s=$(get "$local_host" /)
echo "after a restart, / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), code used: $(used), an ask from before: $(ask "$one" GET)"
s=$(get "$local_host" / GET send "$t/jar")
echo "  with the cookie: $s, $(cookie)"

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

# A state file from before the cookie had a key of its own gets one.
stop
k=$(key)
python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); d.pop("Key", None); json.dump(d, open(sys.argv[1], "w"))' "$state"
start || exit 1
echo "a state file without the key: a new one $([ "$(key)" != "$k" ] && key | grep -cE '^[0-9a-f]{64}$'), mode $(stat -c %a "$state"), the same code $([ "$(code)" = "$c" ] && echo yes || echo no), code used: $(used)"
echo "  the old key's cookie: $(get "$local_host" / GET send "$t/jar")"

# A box that somebody works from its own display alone. A PC is paired and
# nobody has opened the page, so the box is in use and keeps its code.
stop
python3 -I - "$state" "$t/app/PadForge.xml" <<'EOF'
import base64, json, re, sys
state, settings = sys.argv[1:]
d = json.load(open(state))
d["CodeUsed"] = False
json.dump(d, open(state, "w"))
text = open(settings, encoding="utf-8-sig").read()
peer = '<Peer PublicKeyBase64="%s" Name="PC" />' % base64.b64encode(bytes(range(32))).decode()
text, n = re.subn("<RemoteLinkPeers ?/>", "<RemoteLinkPeers>%s</RemoteLinkPeers>" % peer, text)
open(settings, "w", encoding="utf-8").write(text)
print("a PC paired in the settings file: %s" % ("yes" if n == 1 else "no"))
EOF
echo "  code used: $(used)"
start || exit 1
s=$(get "$local_host" /)
echo "  / with no cookie: $s, the view $(has '<title>Access Code</title>' "$t/body"), /first-visit $(get "$local_host" /first-visit), code in it $(has "$c" "$t/body"), code used: $(used)"
echo "  on the setup network: $(joins true)"
addr=127.0.0.1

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
stop
python3 -I -c 'import json, sys; d = json.load(open(sys.argv[1])); d["CodeUsed"] = True; d.pop("Key", None); json.dump(d, open(sys.argv[1], "w"))' "$state"
mkdir "$state.tmp"
start || exit 1
s=$(get "$local_host" "/?code=$c" GET save "$t/jar2")
echo "  the same without the key: / with the code $s, then with its cookie $(get "$local_host" / GET send "$t/jar2"), the key in the file: $(key), the log says it could not save it: $(grep -c "could not save the key of the page's cookie" "$t/serve.log")"
# A join that worked while the file cannot be written: the visit closes the
# window until the program stops, and the program logs that it could not
# record it.
worked
restart
echo "  a join that worked, then a start of the program: $(joins false)"
visits
addr=10.42.0.2
echo "  a visit with the code: $(get "10.42.0.2:$port" "/?code=$c"), the mark taken $(taken), the log says it could not record it: $(grep -c 'could not record the visit after a join' "$t/serve.log")"
visits
restart
echo "  the next start opens it again:"
visits
addr=127.0.0.1
rmdir "$state.tmp"
echo "log lines naming the code: $(grep -cF -- "$c" "$t/serve.log"), the redirect's error output: $(wc -l < "$t/redirect.err") lines"
