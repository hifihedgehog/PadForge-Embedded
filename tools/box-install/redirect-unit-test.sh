#!/usr/bin/env bash
# Checks the redirect on port 80 under systemd on a board, beside the
# installed box and away from its port 80. Copies of the payload's
# padforge-embedded-setup-redirect.socket and its service, named
# padforge-embedded-redirect-test, listen on a spare PORT from
# /run/systemd/system, and run the payload's setup-redirect from
# /run/padforge-embedded-redirect-test. The redirect's target stays port
# 8088, where the installed box answers. Run as root.
#
#   redirect-unit-test.sh up PAYLOAD_DIR PORT  install and start the copies
#   redirect-unit-test.sh check PORT           ask on each of the board's
#                                              addresses, then send a burst
#   redirect-unit-test.sh down                 stop and remove the copies
#
# Another machine can ask between up and down. The test prints statuses,
# counts and yes or no, never an address.
set -euo pipefail
n=padforge-embedded-redirect-test
R=/run/systemd/system
D=/run/$n
[ "$(id -u)" = 0 ] || { echo "run it as root"; exit 2; }
case "${1:-}" in
up)
    p=$(realpath -e "$2")
    port=$3
    if ss -Hltn "sport = :$port" | grep -q .; then
        echo "port $port is taken"
        exit 2
    fi
    install -d -m 0755 "$D"
    install -m 0755 "$p/setup-redirect" "$D/setup-redirect"
    sed -e "s|^ListenStream=0.0.0.0:80$|ListenStream=0.0.0.0:$port|" \
        "$p/padforge-embedded-setup-redirect.socket" > "$R/$n.socket"
    sed -e "s|/usr/lib/padforge-embedded/setup-redirect|$D/setup-redirect|" \
        "$p/padforge-embedded-setup-redirect@.service" > "$R/$n@.service"
    grep -q "^ListenStream=0.0.0.0:$port$" "$R/$n.socket" || { echo "the copy's ListenStream did not change"; exit 1; }
    grep -q "$D/setup-redirect" "$R/$n@.service" || { echo "the copy's ExecStart did not change"; exit 1; }
    systemctl daemon-reload
    echo "systemd-analyze verify: $(systemd-analyze verify "$R/$n.socket" "$R/$n@.service" 2>&1 | wc -l) lines"
    systemctl start "$n.socket"
    echo "socket: $(systemctl is-active "$n.socket"), listening on $(ss -Hltn "sport = :$port" | awk '{print $4}' | paste -sd' ' -)"
    systemctl show -p PollLimitIntervalUSec -p PollLimitBurst -p TriggerLimitIntervalUSec -p TriggerLimitBurst \
        -p MaxConnections -p MaxConnectionsPerSource "$n.socket" | paste -sd' ' -
    ;;
check)
    port=$2
    python3 -I - "$port" <<'EOF'
import http.client, socket, subprocess, sys, threading
port = int(sys.argv[1])
out = subprocess.run(["ip", "-4", "-o", "addr", "show", "scope", "global"], capture_output=True, text=True).stdout
addrs = [l.split()[3].split("/")[0] for l in out.splitlines()] + ["127.0.0.1"]
for i, a in enumerate(addrs, 1):
    c = http.client.HTTPConnection(a, port, timeout=10)
    c.request("GET", "/?a=1", headers={"Host": "box.local"})
    r = c.getresponse()
    r.read()
    loc = r.getheader("Location")
    print("address %d of %d: %d, to that address at port 8088 with the query %s" % (
        i, len(addrs), r.status, "yes" if loc == "http://%s:8088/?a=1" % a else "no"))
def location(host):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    c.request("GET", "/a?b=1", headers={"Host": host})
    r = c.getresponse()
    r.read()
    return r.getheader("Location")
own = socket.gethostname().split(".")[0].lower()
at_name = all(location(h) == "http://%s:8088/a?b=1" % t for h, t in (
    (own, own), (own + ".local", own + ".local"), (own.upper() + ".Local:80", own + ".local")))
elsewhere = all(location(h) == "http://127.0.0.1:8088/a?b=1" for h in (
    "example.com", own + ".local.example.com", own + ".example.com", own + ".local:8080", "", own + ".local/x"))
print("a request to the box's name goes on to the name: %s, any other to the address: %s" % (
    "yes" if at_name else "no", "yes" if elsewhere else "no"))
def one(results):
    try:
        s = socket.create_connection(("127.0.0.1", port), timeout=20)
        s.sendall(b"GET / HTTP/1.0\r\n\r\n")
        got = b""
        while True:
            d = s.recv(4096)
            if not d:
                break
            got += d
        results.append("302" if got.startswith(b"HTTP/1.1 302 ") else "closed without an answer")
    except OSError:
        results.append("error")
results = []
threads = [threading.Thread(target=one, args=(results,)) for _ in range(300)]
for t in threads:
    t.start()
for t in threads:
    t.join()
print("a burst of 300 connections: " + ", ".join("%s %d" % (k, results.count(k)) for k in sorted(set(results))))
EOF
    echo "after the burst: socket $(systemctl is-active "$n.socket"), $(systemctl show -p NAccepted -p NConnections -p NRefused "$n.socket" | paste -sd' ' -)"
    j=$(journalctl -q -u "$n.socket" --since "5 min ago")
    echo "the socket's journal: trigger limit hit $(grep -c 'Trigger limit hit' <<< "$j" || true), connections dropped over a limit $(grep -c 'Too many incoming connections' <<< "$j" || true)"
    ;;
down)
    systemctl stop "$n.socket" 2> /dev/null || true
    rm -f "$R/$n.socket" "$R/$n@.service"
    rm -rf --one-file-system "$D"
    systemctl daemon-reload
    systemctl reset-failed "$n.socket" "$n@*" 2> /dev/null || true
    left=no
    [ -e "$R/$n.socket" ] || [ -e "$D" ] && left=yes
    echo "copies left: $left, test units still loaded: $(systemctl list-units --all --plain --no-legend "$n*" | wc -l)"
    ;;
*)
    echo "usage: redirect-unit-test.sh up PAYLOAD_DIR PORT | check PORT | down"
    exit 2
    ;;
esac
