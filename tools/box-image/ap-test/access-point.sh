# Access point side of the setup access point test. Run as root through
# systemd-run from a copy that starts with common.sh, with the start time in
# seconds since 1970 and one or more modes: psk-default, psk-pmf-off, open,
# psk-utf8. psk-utf8 is psk-pmf-off with the name in $D/utf8-name and the
# password in $D/psk-utf8, both UTF-8.
# Each mode holds its own network for one phase, 90 seconds unless the
# environment sets PHASE.
L=$D/access-point.log
START=$1; shift
PHASE=${PHASE:-90}
PSK=$(cat $D/psk)
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
page() { python3 -I -c 'import sys, urllib.request, urllib.error
try:
    urllib.request.urlopen("http://10.42.0.1:8080/", timeout=4); print(200)
except urllib.error.HTTPError as e: print(e.code)
except Exception as e: print(type(e).__name__)' 2>&1 | tail -1; }
add_profile() {
  case $1 in
    psk-default) nmcli connection add save no type wifi ifname wlan0 con-name ap-test autoconnect no ssid nm-ap-psk \
      802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
      wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PSK" wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp \
      ipv4.method shared ipv6.method disabled ;;
    psk-pmf-off) nmcli connection add save no type wifi ifname wlan0 con-name ap-test autoconnect no ssid nm-ap-pmf \
      802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
      wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PSK" wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp \
      wifi-sec.pmf disable ipv4.method shared ipv6.method disabled ;;
    psk-utf8) LC_ALL=C.UTF-8 nmcli connection add save no type wifi ifname wlan0 con-name ap-test autoconnect no \
      ssid "$(cat $D/utf8-name)" 802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
      wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$(cat $D/psk-utf8)" wifi-sec.proto rsn wifi-sec.pairwise ccmp \
      wifi-sec.group ccmp wifi-sec.pmf disable ipv4.method shared ipv6.method disabled ;;
    open) nmcli connection add save no type wifi ifname wlan0 con-name ap-test autoconnect no ssid nm-ap-open \
      802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
      ipv4.method shared ipv6.method disabled ;;
    *) return 1
  esac
}
cleanup() {
  nmcli connection down ap-test >/dev/null 2>&1
  nmcli connection delete ap-test >/dev/null 2>&1
  nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1
  say "cleaned up, test profiles left $(nmcli -g NAME connection show | grep -c '^ap-test$'), home $(home_ok && echo up || echo down)"
  touch $D/done; sync
}
trap cleanup EXIT
[ -n "$U" ] || { say "no active home profile"; exit 1; }
say "power save $(iw dev wlan0 get power_save | sed 's/.*: //'), modes $*"
i=0
for mode in "$@"; do
  at=$((START + i * PHASE)); i=$((i + 1))
  while [ "$(date +%s)" -lt $at ]; do sleep 1; done
  add_profile $mode >/dev/null 2>&1 && say "$mode: profile added" || { say "$mode: profile add failed"; continue; }
  T0=$(date +%s)
  if nmcli --wait 40 connection up ap-test >/dev/null 2>&1; then say "$mode: ap up on wlan0"; else
    say "$mode: ap up failed, wlan0 $(nmcli -g GENERAL.STATE device show wlan0 2>&1 | head -1)"
    nmcli connection delete ap-test >/dev/null 2>&1; continue
  fi
  say "$mode: key management $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'key_mgmt' value '[^']*'" | tail -1 | cut -d"'" -f4), ieee80211w $(journalctl -u NetworkManager --since @$T0 --no-pager -o cat | grep -o "'ieee80211w' value '[^']*'" | tail -1 | cut -d"'" -f4)"
  say "$mode: address in 10.42.0.0/24 $(ip -4 -o addr show wlan0 | grep -q ' 10\.42\.0\.1/24 ' && echo yes || echo no), type $(iw dev wlan0 info | sed -n 's/.*type //p'), dnsmasq $(pgrep -c dnsmasq), page on its own address $(page)"
  most=0; end=$((at + PHASE - 5))
  while [ "$(date +%s)" -lt $end ]; do
    sleep 3
    n=$(iw dev wlan0 station dump 2>/dev/null | grep -c Station)
    [ "$n" -gt "$most" ] && { most=$n; say "$mode: stations $n at $(( $(date +%s) - at )) s"; }
  done
  say "$mode: most stations $most, leases given $(journalctl --since @$T0 --no-pager -o cat | grep -c 'DHCPACK(wlan0)')"
  nmcli connection down ap-test >/dev/null 2>&1; nmcli connection delete ap-test >/dev/null 2>&1
done
