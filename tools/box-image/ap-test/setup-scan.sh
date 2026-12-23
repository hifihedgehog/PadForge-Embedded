# Scan side of the lost-network setup test. Run as root through systemd-run
# from a copy that starts with common.sh, with the start time in seconds
# since 1970, the setup network's name and how many seconds to watch. It
# stays on its own network and joins nothing. Every 10 seconds it rescans
# and logs the count of the setup network among the networks it sees
# whenever that count changes.
L=$D/setup-scan.log
START=$1; NAME=$2; FOR=$3
U=$(nmcli -g UUID,TYPE,DEVICE connection show --active | grep ':802-11-wireless:wlan0$' | cut -d: -f1)
echo "$U" > $D/home-uuid; sync
last=""
while [ "$(date +%s)" -lt "$START" ]; do sleep 1; done
while [ "$(date +%s)" -lt $((START + FOR)) ]; do
  nmcli device wifi rescan ifname wlan0 >/dev/null 2>&1
  sleep 6
  n=$(nmcli -t -f SSID device wifi list ifname wlan0 2>/dev/null | grep -c -x -F "$NAME")
  if [ "$n" != "$last" ]; then say "t=$(( $(date +%s) - START )) s, setup network seen $n"; last=$n; fi
  sleep 4
done
say "watch ended, home $(home_ok && echo up || echo down)"
touch $D/done; sync
