# Lost-network side of the setup test. Run as root through systemd-run from
# a copy that starts with common.sh, on a board where install.sh has
# installed the box and the setup helper, with the start time in seconds
# since 1970. At the start it takes the board's home network down and
# leaves the installed helper alone, which opens its access point once the
# network has been gone for its LOST_S. On the access point it sends two
# joins for the home network, each with a random wrong password, through the
# page server, with a request that the access code admits between them.
# Then it waits for the helper's own retry of the saved networks to bring
# home back. It logs no network name, password or access code.
L=$D/setup-lost.log
START=$1
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  home_ok || nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files), helper $(systemctl is-active padforge-embedded-setup), box $(systemctl is-active padforge-embedded)"
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
nmcli connection down uuid "$U" >/dev/null 2>&1 && say "home network taken down"
U="$U" python3 -I - <<'PY' >> $L 2>&1
import http.client, importlib.machinery, importlib.util, json, os, secrets, socket, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
loader = importlib.machinery.SourceFileLoader("setup_helper", "/usr/lib/padforge-embedded/setup-helper")
spec = importlib.util.spec_from_loader("setup_helper", loader)
sh = importlib.util.module_from_spec(spec)
loader.exec_module(sh)
U = os.environ["U"]
BOX = "/var/lib/padforge-embedded/box.json"
def box():
    with open(BOX, encoding="utf-8") as f:
        return json.load(f)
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
def fetch(path, method="GET", body=None, headers=None):
    c = http.client.HTTPConnection("10.42.0.1", 8088, timeout=8)
    h = {"Host": "10.42.0.1:8088"}
    h.update(headers or {})
    c.request(method, path, body=body, headers=h)
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, data, r.getheader("Set-Cookie") is not None
def fetch_ok(*a, **k):
    try:
        return fetch(*a, **k)
    except Exception as e:
        return None, type(e).__name__.encode(), False
def wait_state(done, limit):
    t0, last, st = time.monotonic(), None, {}
    while time.monotonic() - t0 < limit:
        st = ask({"op": "state"}) or {}
        if st.get("state") != last:
            last = st.get("state")
            say("helper state %s" % last)
        if done(st):
            return st, int(time.monotonic() - t0)
        time.sleep(1)
    return st, None
t_down = time.monotonic()
say("code used before the run: %s" % ("yes" if box().get("CodeUsed") else "no"))
st, t = wait_state(lambda s: s.get("state") == "hotspot", 220)
if t is None:
    say("no access point within 220 s")
    raise SystemExit(1)
say("access point up %d s after the home network went down" % (time.monotonic() - t_down))
with open("/var/lib/padforge-embedded-setup/number", encoding="ascii") as f:
    number = f.read().strip()
say("its name is PadForge-Setup- and the board's number: %s" % ("yes" if st.get("name") == "PadForge-Setup-" + number else "no"))
st_, data, _ = fetch_ok("/setup/networks")
nets = json.loads(data).get("networks", []) if st_ == 200 else []
home = dict(sh.Nm().saved_wifi(skip=set())).get(U)
mine = [n for n in nets if home is not None and n.get("ssid") == home]
say("/setup/networks answers %s, %d networks, the saved network among them: %s" % (st_, len(nets), "yes" if mine else "no"))
if not mine:
    raise SystemExit(1)
code = box().get("Code")
page = "http://%s.local:8088/" % socket.gethostname().split(".")[0]
def join(label):
    body = json.dumps({"id": mine[0]["id"], "password": secrets.token_hex(10)}).encode("utf-8")
    st_, data, _ = fetch_ok("/setup/join", "POST", body, {"Content-Type": "application/json", "X-PadForge-Setup": "1"})
    r = json.loads(data) if st_ == 200 else {}
    addr = r.get("address")
    say("%s: answers %s, accepted %s, carries a code %s%s, address %s" % (
        label, st_, r.get("accepted"), "yes" if "code" in r else "no",
        (", equal to box.json's " + ("yes" if code and r.get("code") == code else "no")) if "code" in r else "",
        "with the code" if code and addr == page + "?code=" + code else ("without a code" if addr == page else "other")))
    t0 = time.monotonic()
    while time.monotonic() - t0 < 150:
        time.sleep(2)
        s_, d_, _ = fetch_ok("/setup/state")
        if s_ == 200 and json.loads(d_).get("error") is not None:
            say("%s: after %d s /setup/state answers state %s, error %s" % (
                label, time.monotonic() - t0, json.loads(d_).get("state"), json.loads(d_).get("error")))
            return
    say("%s: no error through /setup/state within 150 s" % label)
join("first join")
s_, _, _ = fetch_ok("/")
s2, _, cookie = fetch_ok("/?code=" + code)
say("10.42.0.1 / answers %s without the code, %s with it, and sets the cookie: %s" % (s_, s2, "yes" if cookie else "no"))
say("code used after that request: %s" % ("yes" if box().get("CodeUsed") else "no"))
join("second join")
st, t = wait_state(lambda s: s.get("state") == "connected", 280)
say("helper connected %s" % ("%d s after the second join's failure" % t if t is not None else "not within 280 s"))
PY
say "home $(home_ok && echo up || echo down), helper profiles $(helper_files), saved networks $(find $K -type f | wc -l)"
say "box lines since the start: joins with the code $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join, and its answer carried'), without it $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join, and its answer left out')"
say "the helper's log since the start:"
journalctl -u padforge-embedded-setup --since @$START -o cat --no-pager >> $L 2>&1
sync $L
