# Access point side of the stop-during-a-join test. Run as root through
# systemd-run from a copy that starts with common.sh, on a board where
# install.sh has installed the setup helper and the box, with the start time
# in seconds since 1970. At the start it stops the installed helper and runs
# the installed copy with --open-now, so the access point opens with the
# network up. It sends a join for the board's own saved network with a
# random wrong password through the page server, waits until the helper is
# joining, and stops the test helper's unit 3 seconds later. It logs how long
# the stop took, the helper's log from the join on, and what was left. Then
# it puts the installed helper and the home network back. It logs no network
# name, password or access code.
L=$D/setup-stop.log
START=$1
K=/etc/NetworkManager/system-connections
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
helper_files() { find $K -maxdepth 1 -name 'setup-*.nmconnection' | wc -l; }
cleanup() {
  systemctl stop setup-stop-helper >/dev/null 2>&1
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] || continue
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  systemctl start padforge-embedded-setup.service
  sleep 5
  say "cleaned up, test helper $(systemctl is-active setup-stop-helper), installed helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files), box $(systemctl is-active padforge-embedded)"
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
systemctl stop padforge-embedded-setup.service && say "installed helper stopped"
systemd-run --unit=setup-stop-helper --collect --quiet -p RuntimeDirectory=padforge-embedded-setup \
  -p RuntimeDirectoryMode=0755 -p StateDirectory=padforge-embedded-setup \
  /usr/bin/python3 -I /usr/lib/padforge-embedded/setup-helper --open-now --retry 600 --idle-limit 900 \
  && say "test helper started from the installed copy"
U="$U" START="$START" python3 -I - <<'PY' >> $L 2>&1
import http.client, importlib.machinery, importlib.util, json, os, secrets, subprocess, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
loader = importlib.machinery.SourceFileLoader("setup_helper", "/usr/lib/padforge-embedded/setup-helper")
spec = importlib.util.spec_from_loader("setup_helper", loader)
sh = importlib.util.module_from_spec(spec)
loader.exec_module(sh)
U, START = os.environ["U"], int(os.environ["START"])
def fetch(path, method="GET", body=None, headers=None):
    c = http.client.HTTPConnection("10.42.0.1", 8088, timeout=8)
    try:
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        return r.status, r.read()
    except Exception as e:
        return None, type(e).__name__.encode()
    finally:
        c.close()
def journal():
    return subprocess.run(["journalctl", "-u", "setup-stop-helper", "--since", "@%d" % START, "-o", "cat"],
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout.decode("utf-8", "replace").splitlines()
t0 = time.monotonic()
st = {}
while time.monotonic() - t0 < 90:
    s_, b = fetch("/setup/state")
    st = json.loads(b) if s_ == 200 else {}
    if st.get("state") == "hotspot":
        break
    time.sleep(1)
say("helper state %s after %d s" % (st.get("state"), time.monotonic() - t0))
if st.get("state") != "hotspot":
    raise SystemExit(1)
s_, b = fetch("/setup/networks")
nets = json.loads(b).get("networks", []) if s_ == 200 else []
home = dict(sh.Nm().saved_wifi(skip=set())).get(U)
mine = [n for n in nets if home is not None and n.get("ssid") == sh.shown(home)]
say("/setup/networks answers %s, %d networks, the saved network among them: %s" % (s_, len(nets), "yes" if mine else "no"))
if not mine:
    raise SystemExit(1)
body = json.dumps({"id": mine[0]["id"], "password": secrets.token_hex(10)}).encode("utf-8")
s_, b = fetch("/setup/join", "POST", body, {"Content-Type": "application/json", "X-PadForge-Setup": "1"})
r = json.loads(b) if s_ == 200 else {}
say("the join answers %s, accepted %s" % (s_, r.get("accepted")))
t0 = time.monotonic()
while time.monotonic() - t0 < 20 and "joining the chosen network" not in journal():
    time.sleep(0.5)
say("helper joining after %.1f s" % (time.monotonic() - t0))
time.sleep(3)
saved_before = len([f for f in os.listdir(sh.ETC_KEYFILES) if f.startswith("setup-")])
say("helper profiles in /etc before the stop %d" % saved_before)
t0 = time.monotonic()
subprocess.run(["systemctl", "stop", "setup-stop-helper"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
say("the stop took %.1f s" % (time.monotonic() - t0))
lines = journal()
k = max(i for i, l in enumerate(lines) if "joining the chosen network" in l)
for l in lines[k:]:
    say("helper: " + l)
say("access point up after the join: %s" % ("yes" if any("access point up" in l for l in lines[k:]) else "no"))
say("access point profile left in /run: %s" % ("yes" if os.path.exists(sh.HOTSPOT_FILE) else "no"))
PY
say "helper profiles after the stop $(helper_files), saved networks $(find $K -type f | wc -l)"
say "box lines since the start: took a join $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join')"
sync $L
