# Client side of the setup service test. Run as root through systemd-run
# from a copy that starts with common.sh, with the start time in seconds
# since 1970 and the setup network's name. It joins the open setup network
# 25 seconds after the start, checks the name answers, the redirect on
# port 80, the page's setup routes, the routes that keep the access code
# and that other ports refuse, then leaves and rejoins home.
L=$D/setup-client.log
START=$1; NAME=$2
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
cleanup() {
  nmcli connection down cl-test >/dev/null 2>&1
  nmcli connection delete cl-test >/dev/null 2>&1
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, test profiles left $(nmcli -g NAME connection show | grep -c '^cl-test$'), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
while [ "$(date +%s)" -lt $((START + 25)) ]; do sleep 1; done
nmcli device wifi rescan ifname wlan0 >/dev/null 2>&1; sleep 6
sec=$(nmcli -t -f SSID,SECURITY device wifi list ifname wlan0 2>/dev/null | grep "^$NAME:" | cut -d: -f2 | sort -u | tr -d '\n')
say "setup network seen $(nmcli -t -f SSID device wifi list ifname wlan0 2>/dev/null | grep -c "^$NAME\$"), its security ${sec:-none}"
nmcli connection add save no type wifi ifname wlan0 con-name cl-test autoconnect no ssid "$NAME" \
  ipv4.never-default yes ipv6.method disabled >/dev/null 2>&1 && say "profile added"
T0=$(date +%s)
if nmcli --wait 45 connection up cl-test >/dev/null 2>&1; then say "joined in $(( $(date +%s) - T0 )) s"; else
  say "join failed after $(( $(date +%s) - T0 )) s, wlan0 $(nmcli -g GENERAL.STATE device show wlan0 2>&1 | head -1)"; exit 1
fi
say "address in 10.42.0.0/24 $(ip -4 -o addr show wlan0 | grep -q ' 10\.42\.0\.[0-9]*/24 ' && echo yes || echo no)"
python3 -I - <<'PY' >> $L 2>&1
import http.client, json, socket, time
def say(m): print(time.strftime("%H:%M:%S"), m, flush=True)
name = "connectivity-check.example"
try:
    addrs = sorted({a[4][0] for a in socket.getaddrinfo(name, 80, socket.AF_INET, socket.SOCK_STREAM)})
except OSError as e:
    addrs = []
    say("name lookup failed: " + type(e).__name__)
say("made-up name answers with the access point: %s" % ("yes" if addrs == ["10.42.0.1"] else "no, %d answers" % len(addrs)))
def get(host, port, path, host_header):
    c = http.client.HTTPConnection(host, port, timeout=6)
    c.request("GET", path, headers={"Host": host_header})
    r = c.getresponse()
    loc = r.getheader("Location")
    r.read()
    c.close()
    return r.status, loc
try:
    st, loc = get(addrs[0] if addrs else "10.42.0.1", 80, "/generate_204", name)
    say("port 80 answers %d, location is the setup view: %s" % (st, "yes" if loc == "http://10.42.0.1:8088/setup" else "no"))
except Exception as e:
    say("port 80 failed: " + type(e).__name__)
def page(path):
    c = http.client.HTTPConnection("10.42.0.1", 8088, timeout=6)
    c.request("GET", path, headers={"Host": "10.42.0.1:8088"})
    r = c.getresponse()
    body = r.read()
    c.close()
    return r.status, body
for path in ("/", "/index.html", "/ws", "/transfer/", "/setup", "/setup/state", "/setup/networks"):
    try:
        st, body = page(path)
        note = ""
        if st == 200 and path == "/setup":
            note = ", the setup view: %s" % ("yes" if b"<h1>Set Up Wi-Fi</h1>" in body else "no")
        elif st == 200 and path == "/setup/state":
            note = ", state %s" % json.loads(body).get("state")
        elif st == 200 and path == "/setup/networks":
            note = ", %d networks" % len(json.loads(body).get("networks", []))
        say("page %s answers %d%s" % (path, st, note))
    except Exception as e:
        say("page %s failed: %s" % (path, type(e).__name__))
# A board runs an SSH server on every address, so a refusal on port 22 is the
# packet filter's (filter_text in setup_helper.py). The others refuse as well
# while Extras has them off, so they say something only when it has them on.
for port, what in ((22, "SSH"), (8080, "the Web Controller"), (8081, "its plain address"), (27500, "Remote Link")):
    with socket.socket() as s:
        s.settimeout(3)
        try:
            s.connect(("10.42.0.1", port))
            said = "ANSWERS"
        except ConnectionRefusedError:
            said = "refuses"
        except OSError as e:
            said = "says nothing: " + type(e).__name__
    say("port %d, %s, %s" % (port, what, said))
PY
sync $L
sleep 3
