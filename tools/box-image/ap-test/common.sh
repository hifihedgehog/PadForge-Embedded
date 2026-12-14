# Shared by the access-point test scripts. Runs as root on a board.
D=/var/tmp/aptest
say() { echo "$(date +%T) $*" >> "$L"; sync "$L"; }
home_ok() { nmcli -g GENERAL.STATE device show wlan0 2>/dev/null | grep -q '^100'; }
