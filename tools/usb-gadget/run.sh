#!/bin/sh
# Started by test-pad.service. Logs the device port's state and speed and the
# board's power flags once a second, and runs the report writer. Both logs go to
# logs/gadget, one pair per start, and are flushed to the card once a
# second, so a run with no network or one cut short by a power loss can be read
# later.
L=${GADGET_LOGS:-logs/gadget}
mkdir -p "$L"
stamp=$(date +%Y%m%dT%H%M%S)
echo "setup arguments: ${TESTPAD_ARGS:-none}" >> "$L/writer-$stamp.log"
(
    while :; do
        udc=$(ls /sys/class/udc 2>/dev/null | head -1)
        echo "$(cut -d' ' -f1 /proc/uptime) $(date +%T) udc=$udc state=$(cat "/sys/class/udc/$udc/state" 2>/dev/null)" \
             "speed=$(cat "/sys/class/udc/$udc/current_speed" 2>/dev/null) $(vcgencmd get_throttled)" \
             "undervoltage_now=$(cat /sys/class/hwmon/hwmon*/in0_lcrit_alarm 2>/dev/null | head -1)"
        sync "$L/monitor-$stamp.log" "$L/writer-$stamp.log"
        sleep 1
    done
) >> "$L/monitor-$stamp.log" 2>&1 &
exec /usr/local/lib/test-pad/test-pad /dev/hidg0 >> "$L/writer-$stamp.log" 2>&1
