# Join side of the setup service test. Run as root through systemd-run
# from a copy that starts with common.sh, on the board that runs the setup
# helper, with the start time in seconds since 1970 and the name of the
# test network that the other board's access-point.sh holds in its
# psk-pmf-off mode. 20 seconds after the start it runs the helper from
# /run/setup-test, asks it to join the test network first with a wrong
# password and then with the one in $D/psk, checks the profile it saved,
# and puts the home network back. It logs no password.
L=$D/setup-join.log
START=$1; NAME=$2
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  systemctl stop setup-helper-test >/dev/null 2>&1
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, helper $(systemctl is-active setup-helper-test), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files)"
while [ "$(date +%s)" -lt $((START + 20)) ]; do sleep 1; done
systemd-run --unit=setup-helper-test --collect --quiet -p RuntimeDirectory=padforge-embedded-setup \
  -p RuntimeDirectoryMode=0755 -p StateDirectory=padforge-embedded-setup \
  /usr/bin/python3 -I /run/setup-test/setup_helper.py --open-now --retry 600 --idle-limit 900 \
  --settings /run/setup-test/setup.json && say "helper started"
NAME="$NAME" python3 -I - <<'PY' >> $L 2>&1
import json, os, secrets, socket, subprocess, sys, time
sys.path.insert(0, "/run/setup-test")
import setup_helper as sh
NAME = os.environ["NAME"]
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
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
def settled(st):
    return st.get("state") == "connected" or (st.get("state") in ("hotspot", "off") and st.get("error") is not None)
def find():
    for n in (ask({"op": "networks"}) or {}).get("networks", []):
        if n.get("ssid") == NAME:
            return n
    return None
def helper_files():
    return sorted(f for f in os.listdir(sh.ETC_KEYFILES) if f.startswith("setup-") and f.endswith(".nmconnection"))
def outcome(st, t):
    return "state %s %s, error %s" % (st.get("state"), "after %d s" % t if t is not None else "at the time limit", st.get("error"))
right = open("/var/tmp/aptest/psk", encoding="ascii").read()
wrong = secrets.token_hex(10)
if wrong == right:
    sys.exit(1)
st, t = wait_for(lambda s: s.get("state") == "hotspot", 90)
say("helper " + outcome(st, t))
if t is None:
    sys.exit(1)
net = find()
say("test network in the helper's scan: %s" % ("yes, security " + net["security"] if net else "no"))
if net is None:
    sys.exit(1)
r = ask({"op": "join", "id": net["id"], "password": wrong}) or {}
say("wrong password: join %s" % ("accepted" if r.get("accepted") else "refused, %s" % r.get("error")))
st, t = wait_for(settled, 150)
say("wrong password: %s, helper profiles %d" % (outcome(st, t), len(helper_files())))
if st.get("state") != "hotspot":
    sys.exit(1)
net = find()
say("test network in the helper's new scan: %s" % ("yes" if net else "no"))
if net is None:
    sys.exit(1)
r = ask({"op": "join", "id": net["id"], "password": right}) or {}
say("right password: join %s" % ("accepted" if r.get("accepted") else "refused, %s" % r.get("error")))
st, t = wait_for(settled, 120)
files = helper_files()
say("right password: %s, helper profiles %d" % (outcome(st, t), len(files)))
if len(files) != 1:
    sys.exit(1)
path = os.path.join(sh.ETC_KEYFILES, files[0])
u = files[0][len("setup-"):-len(".nmconnection")]
info = os.stat(path)
nm = sh.Nm()
names = dict(nm.saved_wifi(skip=set()))
def get(field):
    code, out = sh.run(["nmcli", "-g", field, "connection", "show", "uuid", u])
    return out.strip() if code == 0 else ""
addr = sh.run(["ip", "-4", "-o", "addr", "show", "wlan0"])[1]
say("saved profile: mode %o, owner uid %d, password reads back %s, name matches %s, autoconnect %s, state %s, address in 10.42.0.0/24 %s" % (
    info.st_mode & 0o777, info.st_uid, "yes" if nm.psk(u) == right else "no",
    "yes" if names.get(u) == NAME else "no", get("connection.autoconnect"), get("GENERAL.STATE"),
    "yes" if " 10.42.0." in addr else "no"))
PY
sync $L
