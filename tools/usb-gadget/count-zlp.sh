#!/bin/sh
# Counts, over one window, the zero-length packets dwc2 adds after an IN transfer
# (calls to dwc2_hsotg_program_zlp, drivers/usb/dwc2/gadget.c) and the requests the
# gadget completes (the gadget:usb_gadget_giveback_request event). Both go into one
# trace buffer, so the two counts come from the same window, and the completions
# show the trace was recording. Run with sudo. Usage: count-zlp.sh [SECONDS]
T=/sys/kernel/debug/tracing
S=${1:-2}
E=$T/events/gadget/usb_gadget_giveback_request/enable
reset() {
    echo 0 > $T/tracing_on
    echo nop > $T/current_tracer
    echo > $T/set_ftrace_filter
    echo 0 > $E
    echo > $T/trace
    echo 1 > $T/tracing_on
}
trap reset EXIT
echo 0 > $T/tracing_on
echo nop > $T/current_tracer
echo dwc2_hsotg_program_zlp > $T/set_ftrace_filter || exit 1
echo 1 > $E
echo function > $T/current_tracer
echo > $T/trace
echo 1 > $T/tracing_on
sleep "$S"
echo 0 > $T/tracing_on
echo "window ${S} s"
echo "zero-length packets programmed: $(grep -c 'dwc2_hsotg_program_zlp' $T/trace), by calling function:"
grep 'dwc2_hsotg_program_zlp' $T/trace | sed -E 's/.*dwc2_hsotg_program_zlp <-([^ ]+).*/\1/' | sort | uniq -c
echo "completed requests, by endpoint, actual/requested length, zero flag (Z set, z clear) and status:"
grep 'usb_gadget_giveback_request:' $T/trace |
    sed -E 's/.*giveback_request: ([^:]+): req [^ ]+ length ([0-9]+\/[0-9]+) sgs [^ ]+ stream [^ ]+ ([Zz])[Ss][Ii] status (-?[0-9]+).*/\1 \2 \3 status \4/' |
    sort | uniq -c
echo "lost trace events: $(grep -o 'LOST [0-9]* EVENTS' $T/trace | wc -l)"
