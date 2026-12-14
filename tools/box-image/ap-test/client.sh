# Client side of the setup access point test. Run as root through
# systemd-run from a copy that starts with common.sh.
L=$D/client.log
PSK=$(cat $D/psk)
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
page() { python3 -I -c 'import sys, urllib.request, urllib.error
try:
    urllib.request.urlopen("http://10.42.0.1:8080/", timeout=6); print(200)
except urllib.error.HTTPError as e: print(e.code)
except Exception as e: print(type(e).__name__)' 2>&1 | tail -1; }
cleanup() {
  nmcli connection down cl-test >/dev/null 2>&1
  nmcli connection delete cl-test >/dev/null 2>&1
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, test profiles left $(nmcli -g NAME connection show | grep -c '^cl-test$'), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "power save $(iw dev wlan0 get power_save | sed 's/.*: //')"
sleep 25
nmcli device wifi rescan ifname wlan0 >/dev/null 2>&1; sleep 6
say "test network seen $(nmcli -t -f SSID device wifi list ifname wlan0 2>/dev/null | grep -c '^nm-ap-test$'), its security $(nmcli -t -f SSID,SECURITY device wifi list ifname wlan0 2>/dev/null | grep '^nm-ap-test:' | cut -d: -f2 | sort -u | tr '\n' ' ')"
nmcli connection add save no type wifi ifname wlan0 con-name cl-test autoconnect no ssid nm-ap-test \
  wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PSK" ipv4.never-default yes ipv6.method disabled >/dev/null 2>&1 && say "profile added"
T0=$(date +%s)
if nmcli --wait 45 connection up cl-test >/dev/null 2>&1; then say "joined in $(( $(date +%s) - T0 )) s"; else say "join failed after $(( $(date +%s) - T0 )) s, wlan0 $(nmcli -g GENERAL.STATE device show wlan0 2>&1 | head -1)"; exit 1; fi
say "address in 10.42.0.0/24 $(ip -4 -o addr show wlan0 | grep -q ' 10\.42\.0\.[0-9]*/24 ' && echo yes || echo no), page through the access point $(page), name lookup of any host $(getent hosts example.invalid >/dev/null 2>&1 && echo answered || echo none)"
sleep 5
