# Box-in-use side of the setup test. Run as root through systemd-run from a
# copy that starts with common.sh, on a board where install.sh has installed
# the box and the setup helper, and whose access code has opened the page,
# with the start time in seconds since 1970. In none of its three cases may
# the setup network give the code away:
#   moved:  the home network is down, no file says that the box has had a
#           network, and the helper starts. A start in another place leaves
#           the same, and so does a power cut. The box knows a network, so the
#           view must say where the code is, and a join for the home network
#           with a random wrong password must change nothing.
#   lost:   home comes back, which writes the file, goes down again, and the
#           helper is restarted, which removes its runtime folder. The view
#           must say the same, and the same join must change nothing.
#   joined: home comes back, and the helper starts with the mark that a join
#           leaves when it worked, written here by hand, since a join that
#           works would take the place of the home network's profile. The
#           plain address must show the code until a visit with it.
# The plain address is asked for on 127.0.0.1, which the page server treats as
# any address that is not the access point's. The mark stays at the end, since
# the visit has used it up.
# It logs no network name, password or access code.
L=$D/setup-moved.log
START=$1
N=/run/padforge-embedded-had-network
R=/run/padforge-embedded-setup
M=/var/lib/padforge-embedded-setup/joined
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
profiles_before
cleanup() {
  delete_test_profiles
  systemctl is-active --quiet padforge-embedded-setup || systemctl start padforge-embedded-setup
  home_ok || nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, helper $(systemctl is-active padforge-embedded-setup), helper profiles left $(helper_files), saved networks $(find $K -type f | wc -l), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
there() { [ -e $N ] && echo there || echo missing; }
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "saved networks $(find $K -type f | wc -l), helper profiles $(helper_files), helper $(systemctl is-active padforge-embedded-setup), box $(systemctl is-active padforge-embedded), had-network file $(there)"
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
cat > $D/moved.py <<'PY'
import http.client, importlib.machinery, importlib.util, json, os, secrets, socket, sys, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
loader = importlib.machinery.SourceFileLoader("setup_helper", "/usr/lib/padforge-embedded/setup-helper")
spec = importlib.util.spec_from_loader("setup_helper", loader)
sh = importlib.util.module_from_spec(spec)
loader.exec_module(sh)
label, uuid = sys.argv[1:3]
def box():
    with open("/var/lib/padforge-embedded/box.json", encoding="utf-8") as f:
        return json.load(f)
def ask(req):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(5)
    try:
        s.connect(sh.SOCKET_PATH)
        s.sendall((json.dumps(req) + "\n").encode("utf-8"))
        b = b""
        while not b.endswith(b"\n"):
            c = s.recv(65536)
            if not c:
                break
            b += c
        return json.loads(b.decode("utf-8"))
    except (OSError, ValueError):
        return {}
    finally:
        s.close()
def fetch(path, method="GET", body=None, headers=None, at="10.42.0.1"):
    try:
        c = http.client.HTTPConnection(at, 8088, timeout=8)
        h = {"Host": at + ":8088"}
        h.update(headers or {})
        c.request(method, path, body=body, headers=h)
        r = c.getresponse()
        data = r.read()
        c.close()
        return r.status, data
    except Exception as e:
        return None, type(e).__name__.encode()
def yes(b): return "yes" if b else "no"
def obj(status, data): return json.loads(data) if status == 200 else {}
def mark():
    try:
        with open("/var/lib/padforge-embedded-setup/joined", encoding="ascii") as f:
            held = f.read().strip()
    except OSError:
        held = None
    return "a mark %s, the same in the helper's answer: %s, taken by the box: %s" % (
        "there" if held else "missing", yes(ask({"op": "state"}).get("joined") == held),
        yes(held and box().get("Joined") == held))
def plain():
    s1, d1 = fetch("/", at="127.0.0.1")
    s2, d2 = fetch("/first-visit", at="127.0.0.1")
    return "%s, the first-visit view %s, /first-visit %s, the code in it %s, code used %s" % (
        s1, yes(b'data-word="Box_FirstVisit_Keep"' in d1), s2, yes(code.encode() in d2), yes(box().get("CodeUsed")))
code = box().get("Code")
if label == "joined":
    say("joined: %s" % mark())
    say("joined: the plain address: %s" % plain())
    s_, d = fetch("/?code=" + code, at="127.0.0.1")
    say("joined: a visit with the code answers %s, %s" % (s_, mark()))
    say("joined: the plain address after that visit: %s" % plain())
    raise SystemExit(0)
t0, last, st = time.monotonic(), None, {}
while time.monotonic() - t0 < 220 and st.get("state") != "hotspot":
    st = ask({"op": "state"})
    if st.get("state") != last:
        last = st.get("state")
        say("%s: helper state %s" % (label, last))
    time.sleep(1)
if st.get("state") != "hotspot":
    say("%s: no access point within 220 s" % label)
    raise SystemExit(1)
say("%s: access point up after %d s, had-network file %s, the helper says %s" % (
    label, time.monotonic() - t0, "there" if os.path.exists(sh.HAD_NETWORK_FILE) else "missing", st.get("had_network")))
with open("/var/lib/padforge-embedded-setup/number", encoding="ascii") as f:
    own = "PadForge-Setup-" + f.read().strip()
say("%s: its name is PadForge-Setup- and the board's number: %s" % (label, yes(st.get("name") == own)))
s_, d = fetch("/setup/networks")
nets = obj(s_, d).get("networks", [])
home = dict(sh.Nm().saved_wifi(skip=set())).get(uuid)
mine = [n for n in nets if home is not None and n.get("ssid") == home]
say("%s: %d networks offered, the home network among them: %s, its own name among them: %s" % (
    label, len(nets), yes(mine), yes(any(n.get("ssid") == own for n in nets))))
if not mine:
    raise SystemExit(1)
say("%s: the plain address before the join: %s" % (label, plain()))
s_, d = fetch("/setup/state")
say("%s: /setup/state answers %s, givesCode %s, codeAfter %s, codeAfterStart %s, the code in it: %s, with no join made" % (
    label, s_, obj(s_, d).get("givesCode"), obj(s_, d).get("codeAfter"), obj(s_, d).get("codeAfterStart"), yes(code.encode() in d)))
s_, d = fetch("/setup")
say("%s: /setup answers %s, holds its sentences: %s, the code: %s" % (
    label, s_, yes(b'"Box_SetUp_NoCode":"The access code will not show here until' in d
                   and b'"Box_SetUp_CodeElsewhere":"You find the access code in Settings' in d
                   and b'"Box_SetUp_CodeAfter_Format":"After PadForge joins, open {0} on that network.' in d),
    yes(code.encode() in d)))
body = json.dumps({"id": mine[0]["id"], "password": secrets.token_hex(10)}).encode("utf-8")
s_, d = fetch("/setup/join", "POST", body, {"Content-Type": "application/json", "X-PadForge-Setup": "1"})
r = obj(s_, d)
page = "http://%s.local:8088/" % socket.gethostname().split(".")[0]
say("%s: the join answers %s, accepted %s, codeAfter %s, codeAfterStart %s, carries the code: %s, the address: %s" % (
    label, s_, r.get("accepted"), r.get("codeAfter"), r.get("codeAfterStart"), yes(code.encode() in d),
    "with the code" if r.get("address") == page + "?code=" + code else "without it" if r.get("address") == page else "other"))
t0 = time.monotonic()
while time.monotonic() - t0 < 100:
    time.sleep(2)
    s_, d = fetch("/setup/state")
    if s_ == 200 and obj(s_, d).get("error") is not None:
        say("%s: after %d s /setup/state answers state %s, error %s, codeAfter %s" % (
            label, time.monotonic() - t0, obj(s_, d).get("state"), obj(s_, d).get("error"), obj(s_, d).get("codeAfter")))
        break
say("%s: the plain address after the join: %s" % (label, plain()))
PY
run_case() { python3 -I $D/moved.py "$1" "$U" >> $L 2>&1; }
systemctl stop padforge-embedded-setup
nmcli connection down uuid "$U" >/dev/null 2>&1 && say "home network taken down"
rm -f $N
say "helper stopped, runtime folder $([ -e $R ] && echo there || echo gone), had-network file $(there)"
systemctl start padforge-embedded-setup
run_case moved
nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
sleep 5
say "home $(home_ok && echo up || echo down), had-network file $(there)"
nmcli connection down uuid "$U" >/dev/null 2>&1 && say "home network taken down again"
was=$(stat -c %i $R)
systemctl restart padforge-embedded-setup
say "helper restarted, runtime folder made anew: $([ "$(stat -c %i $R)" != "$was" ] && echo yes || echo no), had-network file $(there)"
run_case lost
nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
sleep 5
say "home $(home_ok && echo up || echo down)"
systemctl stop padforge-embedded-setup
python3 -I -c 'import uuid; print(uuid.uuid4())' > $M; sync
systemctl start padforge-embedded-setup
sleep 3
run_case joined
rm -f $D/moved.py
say "box lines since the start: joins with the code $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join, and its answer carried'), without it $(journalctl -u padforge-embedded --since @$START -o cat | grep -c 'setup: the helper took a join, and its answer left out')"
say "the helper's log since the start:"
journalctl -u padforge-embedded-setup --since @$START -o cat --no-pager >> $L 2>&1
sync $L
