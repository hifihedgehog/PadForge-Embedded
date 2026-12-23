# Shared by the access-point test scripts. Runs as root on a board.
D=/var/tmp/aptest
say() { echo "$(date +%T) $*" >> "$L"; sync "$L"; }
# Home is up while wlan0 is connected with the home profile, whose UUID every
# test writes down before it takes the network away. The board's own access
# point puts wlan0 in state 100 too, so the state alone does not tell them
# apart.
home_ok() {
  nmcli -g GENERAL.STATE device show wlan0 2>/dev/null | grep -q '^100' &&
    nmcli -g UUID,TYPE,DEVICE connection show --active 2>/dev/null |
      grep -qxF "$(cat $D/home-uuid 2>/dev/null):802-11-wireless:wlan0"
}
# The saved networks a test makes. The setup helper keeps a network that a
# user joined as setup-UUID.nmconnection, so the home network can be one
# too, and a clean-up by that name alone would delete it. A script writes
# down the ones that are there at its start (profiles_before), and only the
# ones made since are the test's, to be counted and deleted. With no whole
# note, or for the home network (U), nothing is.
K=/etc/NetworkManager/system-connections
profiles_before() { { ls $K/setup-*.nmconnection 2>/dev/null; echo end; } > $D/profiles-before; sync; }
test_profiles() {
  [ "$(tail -n 1 $D/profiles-before 2>/dev/null)" = end ] || return 0
  for f in $K/setup-*.nmconnection; do
    [ -e "$f" ] && [ "$f" != "$K/setup-$U.nmconnection" ] || continue
    grep -qxF "$f" $D/profiles-before || echo "$f"
  done
}
delete_test_profiles() {
  test_profiles | while IFS= read -r f; do
    u=${f##*/setup-}; u=${u%.nmconnection}
    nmcli connection delete uuid "$u" >/dev/null 2>&1
    rm -f "$f"
  done
}
helper_files() { test_profiles | wc -l; }
