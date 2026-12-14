# Join side of the UTF-8 join test. Run as root through systemd-run from a
# copy that starts with common.sh, on a board where install.sh has installed
# the setup helper, with the start time in seconds since 1970, while the
# other board's access-point.sh holds its psk-utf8 network. Both boards hold
# the same $D/utf8-name and $D/psk-utf8. 20 seconds after the start it stops
# the installed helper, runs the installed copy with --open-now, asks it to
# join the test network with the password in $D/psk-utf8, and checks the
# profile the helper saved: its password and name as nmcli reads them back.
# Then it removes that profile and puts the installed helper and the home
# network back. It logs no network name or password.
L=$D/setup-utf8.log
START=$1
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  systemctl stop setup-utf8-helper >/dev/null 2>&1
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  systemctl start padforge-embedded-setup.service
  sleep 5
  say "cleaned up, test helper $(systemctl is-active setup-utf8-helper), installed helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files)"
while [ "$(date +%s)" -lt $((START + 20)) ]; do sleep 1; done
systemctl stop padforge-embedded-setup.service && say "installed helper stopped"
systemd-run --unit=setup-utf8-helper --collect --quiet -p RuntimeDirectory=padforge-embedded-setup \
  -p RuntimeDirectoryMode=0755 -p StateDirectory=padforge-embedded-setup \
  /usr/bin/python3 -I /usr/lib/padforge-embedded/setup-helper --open-now --retry 600 --idle-limit 900 \
  && say "test helper started from the installed copy"
python3 -I - <<'PY' >> $L 2>&1
import importlib.machinery, importlib.util, json, os, socket, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
loader = importlib.machinery.SourceFileLoader("setup_helper", "/usr/lib/padforge-embedded/setup-helper")
spec = importlib.util.spec_from_loader("setup_helper", loader)
sh = importlib.util.module_from_spec(spec)
loader.exec_module(sh)
NAME = open("/var/tmp/aptest/utf8-name", encoding="utf-8").read().strip("\n")
RIGHT = open("/var/tmp/aptest/psk-utf8", encoding="utf-8").read().strip("\n")
say("test name outside ASCII %s, password outside ASCII %s, password bytes %d" % (
    "yes" if any(ord(c) > 127 for c in NAME) else "no", "yes" if any(ord(c) > 127 for c in RIGHT) else "no",
    len(RIGHT.encode("utf-8"))))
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
def wait_for(done, limit):
    t0 = time.monotonic()
    while time.monotonic() - t0 < limit:
        st = ask({"op": "state"})
        if st is not None and done(st):
            return st, int(time.monotonic() - t0)
        time.sleep(1)
    return ask({"op": "state"}) or {}, None
st, t = wait_for(lambda s: s.get("state") == "hotspot", 90)
say("helper state %s after %s s" % (st.get("state"), t))
if t is None:
    raise SystemExit(1)
net = next((n for n in (ask({"op": "networks"}) or {}).get("networks", []) if n.get("ssid") == NAME), None)
say("test network in the helper's scan by its name: %s" % ("yes, security " + net["security"] if net else "no"))
if net is None:
    raise SystemExit(1)
r = ask({"op": "join", "id": net["id"], "password": RIGHT}) or {}
say("join %s" % ("accepted" if r.get("accepted") else "refused, %s" % r.get("error")))
st, t = wait_for(lambda s: s.get("state") == "connected" or (s.get("state") == "hotspot" and s.get("error")), 120)
files = sorted(f for f in os.listdir(sh.ETC_KEYFILES) if f.startswith("setup-") and f.endswith(".nmconnection"))
say("after the join: state %s after %s s, error %s, helper profiles %d" % (st.get("state"), t, st.get("error"), len(files)))
if len(files) != 1:
    raise SystemExit(1)
u = files[0][len("setup-"):-len(".nmconnection")]
nm = sh.Nm()
saved = dict(nm.saved_wifi(skip=set())).get(u)
active = [row for row in nm.active() if row[0] == u]
say("saved profile: password reads back %s, name reads back %s, active %s" % (
    "yes" if nm.psk(u) == RIGHT else "no", "yes" if saved is not None and sh.shown(saved) == NAME else "no",
    active[0][2] if active else "no"))
PY
sync $L
