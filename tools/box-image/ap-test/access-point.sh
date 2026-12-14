# Access point side of the setup access point test. Run as root through
# systemd-run from a copy that starts with common.sh.
L=$D/access-point.log
PSK=$(cat $D/psk)
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
page() { python3 -I -c 'import sys, urllib.request, urllib.error
try:
    urllib.request.urlopen("http://10.42.0.1:8080/", timeout=4); print(200)
except urllib.error.HTTPError as e: print(e.code)
except Exception as e: print(type(e).__name__)' 2>&1 | tail -1; }
cleanup() {
  nmcli connection down ap-test >/dev/null 2>&1
  nmcli connection delete ap-test >/dev/null 2>&1
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, test profiles left $(nmcli -g NAME connection show | grep -c '^ap-test$'), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "power save $(iw dev wlan0 get power_save | sed 's/.*: //')"
say "scan before the access point saw $(nmcli -t -f SSID device wifi list --rescan yes ifname wlan0 2>/dev/null | grep -c .) networks"
nmcli connection add save no type wifi ifname wlan0 con-name ap-test autoconnect no ssid nm-ap-test \
  802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
  wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PSK" wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp \
  wifi-sec.pmf disable ipv4.method shared ipv6.method disabled >/dev/null 2>&1 && say "profile added, pmf $(nmcli -g 802-11-wireless-security.pmf connection show ap-test)" || { say "profile add failed"; exit 1; }
T0=$(date +%s)
if nmcli --wait 40 connection up ap-test >/dev/null 2>&1; then say "ap up on wlan0"; else say "ap up failed, wlan0 $(nmcli -g GENERAL.STATE device show wlan0 2>&1 | head -1)"; exit 1; fi
say "key management $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'key_mgmt' value '[^']*'" | tail -1 | cut -d"'" -f4), ieee80211w $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'ieee80211w' value '[^']*'" | tail -1 | cut -d"'" -f4)"
say "address in 10.42.0.0/24 $(ip -4 -o addr show wlan0 | grep -q ' 10\.42\.0\.1/24 ' && echo yes || echo no), type $(iw dev wlan0 info | sed -n 's/.*type //p'), dnsmasq $(pgrep -c dnsmasq)"
say "page on its own access point address $(page)"
t=0; most=0
while [ $t -lt 120 ] && [ ! -e $D/stop ]; do
  sleep 3; t=$((t+3))
  n=$(iw dev wlan0 station dump 2>/dev/null | grep -c Station)
  [ "$n" -gt "$most" ] && { most=$n; say "stations $n at $t s"; }
done
say "held $t s, most stations $most, leases given $(journalctl --since @$T0 --no-pager -o cat | grep -c 'DHCPACK(wlan0)')"
