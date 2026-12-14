# Access point side of the setup routes test. Run as root through
# systemd-run from a copy that starts with common.sh, on a board where
# install.sh has installed the setup helper and the box, with the start time
# in seconds since 1970. At the start it stops the installed helper and runs
# the installed copy with --open-now, so the access point opens with the
# network up. With the access point up it checks the page server's setup
# routes on 10.42.0.1 and on 127.0.0.1, waits for the other board's
# setup-client.sh to leave, sends a join for the board's own saved network
# with a random wrong password through the page server, and reads the
# failure back through /setup/state. Then it puts the installed helper and
# the home network back. It logs no network name, password or access code.
L=$D/setup-routes.log
START=$1
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  systemctl stop setup-routes-helper >/dev/null 2>&1
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  systemctl start padforge-embedded-setup.service
  sleep 5
  say "cleaned up, test helper $(systemctl is-active setup-routes-helper), installed helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files), box $(systemctl is-active padforge-embedded)"
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
systemctl stop padforge-embedded-setup.service && say "installed helper stopped"
systemd-run --unit=setup-routes-helper --collect --quiet -p RuntimeDirectory=padforge-embedded-setup \
  -p RuntimeDirectoryMode=0755 -p StateDirectory=padforge-embedded-setup \
  /usr/bin/python3 -I /usr/lib/padforge-embedded/setup-helper --open-now --retry 600 --idle-limit 900 \
  && say "test helper started from the installed copy"
U="$U" START="$START" python3 -I - <<'PY' >> $L 2>&1
import http.client, importlib.machinery, importlib.util, json, os, secrets, socket, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
loader = importlib.machinery.SourceFileLoader("setup_helper", "/usr/lib/padforge-embedded/setup-helper")
spec = importlib.util.spec_from_loader("setup_helper", loader)
sh = importlib.util.module_from_spec(spec)
loader.exec_module(sh)
U, START = os.environ["U"], int(os.environ["START"])
def ask(req):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(5)
    try:
        s.connect(sh.SOCKET_PATH)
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
def fetch(host, path, method="GET", body=None, headers=None, host_header="10.42.0.1:8080"):
    c = http.client.HTTPConnection(host, 8080, timeout=8)
    h = {"Host": host_header}
    h.update(headers or {})
    c.request(method, path, body=body, headers=h)
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, data
def http_ok(*a, **k):
    try:
        return fetch(*a, **k)
    except Exception as e:
        return None, type(e).__name__.encode()
t0 = time.monotonic()
while time.monotonic() - t0 < 90:
    st = ask({"op": "state"}) or {}
    if st.get("state") == "hotspot":
        break
    time.sleep(1)
say("helper state %s after %d s" % (st.get("state"), time.monotonic() - t0))
if st.get("state") != "hotspot":
    raise SystemExit(1)
st_, body = http_ok("10.42.0.1", "/setup")
say("10.42.0.1 /setup answers %s, the setup view: %s" % (st_, "yes" if body and b"<h1>Set Up Wi-Fi</h1>" in body else "no"))
st_, body = http_ok("127.0.0.1", "/setup")
say("127.0.0.1 /setup with Host 10.42.0.1:8080 answers %s" % st_)
st_, body = http_ok("127.0.0.1", "/setup/state")
say("127.0.0.1 /setup/state with Host 10.42.0.1:8080 answers %s" % st_)
for path in ("/", "/index.html", "/ws", "/transfer/"):
    st_, body = http_ok("10.42.0.1", path)
    say("10.42.0.1 %s answers %s" % (path, st_))
st_, body = http_ok("10.42.0.1", "/setup/state")
state = json.loads(body) if st_ == 200 else {}
say("10.42.0.1 /setup/state answers %s, state %s, error %s" % (st_, state.get("state"), state.get("error")))
st_, body = http_ok("10.42.0.1", "/setup/networks")
nets = json.loads(body).get("networks", []) if st_ == 200 else []
names = dict(sh.Nm().saved_wifi(skip=set()))
home = names.get(U)
mine = [n for n in nets if home is not None and n.get("ssid") == home]
say("10.42.0.1 /setup/networks answers %s, %d networks, the saved network among them: %s" % (st_, len(nets), "yes" if mine else "no"))
st_, body = http_ok("10.42.0.1", "/setup/join")
say("10.42.0.1 GET /setup/join answers %s" % st_)
st_, body = http_ok("10.42.0.1", "/setup/join", "POST", b"{}", {"Content-Type": "application/json"})
say("10.42.0.1 POST /setup/join without the setup header answers %s" % st_)
st_, body = http_ok("10.42.0.1", "/setup/join", "POST", b"{\"id\": 5}", {"Content-Type": "application/json", "X-PadForge-Setup": "1"})
say("10.42.0.1 POST /setup/join with a number for its id answers %s" % st_)
if not mine:
    raise SystemExit(1)
seen, t0 = 0, time.monotonic()
while time.monotonic() - t0 < 100:
    n = sh.Nm().stations()
    seen = max(seen, n)
    if seen and n == 0:
        break
    time.sleep(2)
say("most stations %d, stations now %d, after %d s" % (seen, n, time.monotonic() - t0))
with open("/var/lib/padforge-embedded/box.json", encoding="utf-8") as f:
    code = json.load(f).get("Code")
wrong = secrets.token_hex(10)
body = json.dumps({"id": mine[0]["id"], "password": wrong}).encode("utf-8")
st_, data = http_ok("10.42.0.1", "/setup/join", "POST", body, {"Content-Type": "application/json", "X-PadForge-Setup": "1"})
r = json.loads(data) if st_ == 200 else {}
page = "http://%s.local:8080/" % socket.gethostname().split(".")[0]
addr = r.get("address")
say("wrong password: the join answers %s, accepted %s, carries a code %s%s, address %s" % (
    st_, r.get("accepted"), "yes" if "code" in r else "no",
    (", equal to box.json's " + ("yes" if code and r.get("code") == code else "no")) if "code" in r else "",
    "with the code" if code and addr == page + "?code=" + code else ("without a code" if addr == page else "other")))
t0, last = time.monotonic(), None
while time.monotonic() - t0 < 150:
    time.sleep(2)
    st_, data = http_ok("10.42.0.1", "/setup/state")
    last = st_
    if st_ == 200:
        s = json.loads(data)
        if s.get("error") is not None:
            say("after %d s 10.42.0.1 /setup/state answers 200, state %s, error %s" % (time.monotonic() - t0, s.get("state"), s.get("error")))
            break
else:
    say("no error through /setup/state in 150 s, last answer %s" % last)
st_, body = http_ok("10.42.0.1", "/setup")
say("10.42.0.1 /setup answers %s after the failed join" % st_)
PY
say "helper profiles after the join $(helper_files), saved networks $(find $K -type f | wc -l)"
say "box lines since the start: took a join $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join'), refused a join $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper refused a join')"
sync $L
