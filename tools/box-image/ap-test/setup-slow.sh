# Access point side of the slow join test. Run as root through systemd-run
# from a copy that starts with common.sh, on a board where install.sh has
# installed the setup helper and the box, with the start time in seconds
# since 1970. At the start it stops the installed helper and runs the
# installed copy with --open-now, so the access point opens with the network
# up. With the access point up it sends the page server a join whose body
# stops short of its length, asks for the helper's state on another
# connection while that join waits, then sends a join for a network the
# helper does not know, with its body in two parts 3 seconds apart, and
# fetches the setup view after both. Neither join reaches a network. Then it
# puts the installed helper and the home network back. It logs no network
# name, password or access code.
L=$D/setup-slow.log
START=$1
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  systemctl stop setup-slow-helper >/dev/null 2>&1
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  systemctl start padforge-embedded-setup.service
  sleep 5
  say "cleaned up, test helper $(systemctl is-active setup-slow-helper), installed helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files), box $(systemctl is-active padforge-embedded)"
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
systemctl stop padforge-embedded-setup.service && say "installed helper stopped"
systemd-run --unit=setup-slow-helper --collect --quiet -p RuntimeDirectory=padforge-embedded-setup \
  -p RuntimeDirectoryMode=0755 -p StateDirectory=padforge-embedded-setup \
  /usr/bin/python3 -I /usr/lib/padforge-embedded/setup-helper --open-now --retry 600 --idle-limit 900 \
  && say "test helper started from the installed copy"
python3 -I - <<'PY' >> $L 2>&1
import http.client, json, socket, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
SOCKET = "/run/padforge-embedded-setup/helper.sock"
def ask(req):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(5)
    try:
        s.connect(SOCKET)
        s.sendall((json.dumps(req) + "\n").encode("utf-8"))
        b = b""
        while not b.endswith(b"\n"):
            c = s.recv(4096)
            if not c:
                break
            b += c
        return json.loads(b.decode("utf-8"))
    except (OSError, ValueError):
        return None
    finally:
        s.close()
def fetch(path, method="GET", body=None, headers=None):
    c = http.client.HTTPConnection("10.42.0.1", 8080, timeout=8)
    try:
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        return r.status, r.read()
    except Exception as e:
        return None, type(e).__name__.encode()
    finally:
        c.close()
def head(length, close=False):
    return ("POST /setup/join HTTP/1.1\r\nHost: 10.42.0.1:8080\r\nContent-Type: application/json\r\n"
            "X-PadForge-Setup: 1\r\n%sContent-Length: %d\r\n\r\n" % ("Connection: close\r\n" if close else "", length)).encode("ascii")
def until_closed(s, t0, limit):
    got, end = b"", "still open"
    s.settimeout(1)
    while time.monotonic() - t0 < limit:
        try:
            c = s.recv(4096)
        except socket.timeout:
            continue
        except OSError as e:
            end = type(e).__name__
            break
        if not c:
            end = "closed"
            break
        got += c
    return got, end, time.monotonic() - t0
t0 = time.monotonic()
while time.monotonic() - t0 < 90:
    st = ask({"op": "state"}) or {}
    if st.get("state") == "hotspot":
        break
    time.sleep(1)
say("helper state %s after %d s" % (st.get("state"), time.monotonic() - t0))
if st.get("state") != "hotspot":
    raise SystemExit(1)
st_, body = fetch("/setup")
say("/setup answers %s before the joins, the setup view: %s" % (st_, "yes" if body and b"<h1>Set Up Wi-Fi</h1>" in body else "no"))
# A join that sends 7 of the 100 bytes its length promises, then nothing.
s = socket.create_connection(("10.42.0.1", 8080), timeout=5)
s.sendall(head(100) + b'{"id": ')
t0 = time.monotonic()
time.sleep(2)
st_, body = fetch("/setup/state")
state = json.loads(body) if st_ == 200 else {}
say("while the short join waits: /setup/state answers %s, state %s, %.1f s after its headers" % (st_, state.get("state"), time.monotonic() - t0))
got, end, took = until_closed(s, t0, 40)
s.close()
line = got.split(b"\r\n", 1)[0].decode("ascii", "replace") if got else "nothing"
say("the short join: %s %.1f s after its headers, its answer %s, %d bytes" % (end, took, line, len(got)))
# A join for a network the helper does not know, its body in two parts.
body = json.dumps({"id": "00", "password": ""}).encode("utf-8")
s = socket.create_connection(("10.42.0.1", 8080), timeout=5)
s.sendall(head(len(body), close=True) + body[:8])
time.sleep(3)
s.sendall(body[8:])
t0 = time.monotonic()
got, end, took = until_closed(s, t0, 20)
s.close()
line = got.split(b"\r\n", 1)[0].decode("ascii", "replace") if got else "nothing"
rest = got.split(b"\r\n\r\n", 1)[1] if b"\r\n\r\n" in got else b""
answer = None
for part in rest.split(b"\r\n"):
    if part.startswith(b"{"):
        try:
            answer = json.loads(part)
        except ValueError:
            pass
say("the join in two parts: its answer %s, accepted %s, error %s, connection %s %.1f s after its last part" % (
    line, answer.get("accepted") if answer else None, answer.get("error") if answer else None, end, took))
st_, body = fetch("/setup")
say("/setup answers %s after the joins, the setup view: %s" % (st_, "yes" if body and b"<h1>Set Up Wi-Fi</h1>" in body else "no"))
st = ask({"op": "state"}) or {}
say("helper state %s, error %s" % (st.get("state"), st.get("error")))
PY
say "helper profiles after the joins $(helper_files), saved networks $(find $K -type f | wc -l)"
say "box lines since the start: a join's body did not come $(journalctl -u padforge-embedded --since @$START -o cat | grep -c "setup: a join's body did not come within its time"), refused a join $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper refused a join: unknown network'), took a join $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join')"
sync $L
