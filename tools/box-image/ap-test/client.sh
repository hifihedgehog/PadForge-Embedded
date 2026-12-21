# Client side of the setup access point test. Run as root through
# systemd-run from a copy that starts with common.sh, with the same start
# time and modes as the access point side. Each phase starts 20 seconds
# after the access point's.
L=$D/client.log
START=$1; shift
PHASE=90
PSK=$(cat $D/psk)
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
page() { python3 -I -c 'import sys, urllib.request, urllib.error
try:
    urllib.request.urlopen("http://10.42.0.1:8088/", timeout=6); print(200)
except urllib.error.HTTPError as e: print(e.code)
except Exception as e: print(type(e).__name__)' 2>&1 | tail -1; }
ssid_of() { case $1 in psk-default) echo nm-ap-psk ;; psk-pmf-off) echo nm-ap-pmf ;; open) echo nm-ap-open ;; esac; }
add_profile() {
  case $1 in
    psk-default|psk-pmf-off) nmcli connection add save no type wifi ifname wlan0 con-name cl-test autoconnect no ssid "$(ssid_of $1)" \
      wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PSK" ipv4.never-default yes ipv6.method disabled ;;
    open) nmcli connection add save no type wifi ifname wlan0 con-name cl-test autoconnect no ssid nm-ap-open \
      ipv4.never-default yes ipv6.method disabled ;;
    *) return 1
  esac
}
cleanup() {
  nmcli connection down cl-test >/dev/null 2>&1
  nmcli connection delete cl-test >/dev/null 2>&1
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, test profiles left $(nmcli -g NAME connection show | grep -c '^cl-test$'), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "power save $(iw dev wlan0 get power_save | sed 's/.*: //'), modes $*"
i=0
for mode in "$@"; do
  at=$((START + i * PHASE + 20)); i=$((i + 1))
  while [ "$(date +%s)" -lt $at ]; do sleep 1; done
  S=$(ssid_of $mode)
  nmcli device wifi rescan ifname wlan0 >/dev/null 2>&1; sleep 6
  sec=$(nmcli -t -f SSID,SECURITY device wifi list ifname wlan0 2>/dev/null | grep "^$S:" | cut -d: -f2 | sort -u | tr '\n' ' ')
  say "$mode: test network seen $(nmcli -t -f SSID device wifi list ifname wlan0 2>/dev/null | grep -c "^$S\$"), its security ${sec:-none}"
  add_profile $mode >/dev/null 2>&1 && say "$mode: profile added" || { say "$mode: profile add failed"; continue; }
  T0=$(date +%s)
  if nmcli --wait 45 connection up cl-test >/dev/null 2>&1; then
    say "$mode: joined in $(( $(date +%s) - T0 )) s, key management offered $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'key_mgmt' value '[^']*'" | tail -1 | cut -d"'" -f4)"
    say "$mode: address in 10.42.0.0/24 $(ip -4 -o addr show wlan0 | grep -q ' 10\.42\.0\.[0-9]*/24 ' && echo yes || echo no), page through the access point $(page)"
  else
    say "$mode: join failed after $(( $(date +%s) - T0 )) s, wlan0 $(nmcli -g GENERAL.STATE device show wlan0 2>&1 | head -1), key management offered $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'key_mgmt' value '[^']*'" | tail -1 | cut -d"'" -f4), authentication timeouts $(journalctl -u wpa_supplicant --since @$T0 --no-pager -o cat | grep -c 'Authentication with .* timed out')"
  fi
  nmcli connection down cl-test >/dev/null 2>&1; nmcli connection delete cl-test >/dev/null 2>&1
done
