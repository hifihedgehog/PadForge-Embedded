# Restores the home network if a test leaves it down: reconnects at the
# first time given in seconds (360 by default) and reboots the board at the
# second (480). Run as root through systemd-run from a copy that starts
# with common.sh.
L=$D/watchdog.log
RECONNECT=${1:-360}; REBOOT=${2:-480}
t=0
while [ $t -lt 900 ]; do
  sleep 5; t=$((t+5))
  if [ -e $D/done ] && home_ok; then say "home up after the test, watchdog ends at $t s"; exit 0; fi
  if [ $t -eq $RECONNECT ] && ! home_ok; then say "home down at $t s, reconnecting"; U=$(cat $D/home-uuid 2>/dev/null); nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1 || nmcli device connect wlan0 >/dev/null 2>&1; fi
  if [ $t -ge $REBOOT ] && ! home_ok; then say "home down at $t s, rebooting"; systemctl reboot; exit 0; fi
done
say "watchdog ended at $t s, home $(home_ok && echo up || echo down)"
