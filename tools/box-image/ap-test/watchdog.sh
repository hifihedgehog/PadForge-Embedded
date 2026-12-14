# Restores the home network if a test leaves it down: reconnects at 360 s
# and reboots the board at 480 s. Run as root through systemd-run from a
# copy that starts with common.sh.
L=$D/watchdog.log
t=0
while [ $t -lt 600 ]; do
  sleep 5; t=$((t+5))
  if [ -e $D/done ] && home_ok; then say "home up after the test, watchdog ends at $t s"; exit 0; fi
  if [ $t -eq 360 ] && ! home_ok; then say "home down at 360 s, reconnecting"; U=$(cat $D/home-uuid 2>/dev/null); nmcli --wait 60 connection up uuid "$U" >/dev/null 2>&1 || nmcli device connect wlan0 >/dev/null 2>&1; fi
  if [ $t -ge 480 ] && ! home_ok; then say "home down at $t s, rebooting"; systemctl reboot; exit 0; fi
done
say "watchdog ended at $t s, home $(home_ok && echo up || echo down)"
