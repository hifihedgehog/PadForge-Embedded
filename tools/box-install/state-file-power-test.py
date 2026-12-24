"""Resets a board as a power cut does just after the page server saves its
state file, and checks what comes back.

usage: python -I -B tools/box-install/state-file-power-test.py BOARD PAYLOAD_DIR
           --expect kept|lost [--cycles FU] [--out FILE]
       python -I -B tools/box-install/state-file-power-test.py BOARD --clear

PAYLOAD_DIR is an unpacked payload (payload.sh) on the board. The program
runs from a copy of its app folder in /var/tmp/sf-test, as
first-visit-test.sh runs it: as the board's login user, in a user and
network namespace of its own that holds only the loopback device, with the
board's installed SDL and a state file of its own in that folder, on the
root's file system. The installed box, its state file and its ports are
left alone.

Two kinds of cycle, each ended by the kernel's sysrq reset (echo b >
/proc/sysrq-trigger), which restarts the board at once with no sync and no
unmount, as power-pull.py's cycles do:
  F  first start: the program starts with no state file and saves a new
     code as it starts (LoadSaved). The reset follows the file's
     appearance by about 0.7 seconds.
  U  code used: a state file from an earlier start holds a code not yet
     used, synced to the card. The program starts again, and the code
     opens the page, which saves CodeUsed before it answers (Admitted and
     MarkCodeUsed in PageServer.cs). The reset follows the answer by about
     0.2 seconds.
The root's file system holds a change for up to 30 seconds (commit=30), so
the reset comes well inside that time. Three files check the cycle: one
synced before the program starts must survive, one written with no sync
just before the save (ctl0) and one written with no sync after it (ctl1).
A ctl1 that survives means the file system wrote its changes out after
the save, so the cycle shows nothing. A ctl0 that is missing means nothing
wrote the changes out between ctl0 and the reset. With --expect lost, a
cycle counts only when ctl0 is missing.

After the board is back: whether the state file is there and parses with
an access code, its CodeUsed, whether the code is the one from before
the reset (U), and whether a temporary file was left.

The output gives states, sizes, hash prefixes of the random control files
and yes or no. It never prints the code.
"""
import os
import subprocess
import sys
import time

T = "/var/tmp/sf-test"
SSH = ["ssh", "-o", "ConnectTimeout=5", "-o", "ServerAliveInterval=2", "-o", "ServerAliveCountMax=3"]

# Runs inside unshare -rn as the board's login user: the program, then the
# cycle's save, then ctl1 and the ready mark. It keeps the namespace open
# until the reset.
INNER = r'''#!/usr/bin/env bash
set -u
T=TDIR
P=PAYLOAD
mode=$1
port=8088
state=$T/state/box.json
ip link set lo up || exit 2
: > $T/serve.log
"$T/app/CoreCheck" /usr/lib/padforge-embedded/libSDL3.so.0 0 --serve --no-sudo --port $port \
    --web "$P/web" --assets "$P/assets" --state "$state" --setup-socket "$T/none.sock" \
    >> $T/serve.log 2>&1 < /dev/null &
pid=$!
if [ "$mode" = F ]; then
    head -c 4096 /dev/urandom > $T/ctl0
    echo "ctl0 $(sha256sum < $T/ctl0 | cut -c1-16)"
    for _ in $(seq 1 6000); do
        [ -e "$state" ] && break
        kill -0 $pid 2> /dev/null || break
        sleep 0.02
    done
    if [ ! -e "$state" ]; then echo "saved no"; exit 1; fi
    echo "saved yes"
    sleep 0.5
else
    for _ in $(seq 1 240); do
        grep -q "serving http" $T/serve.log && break
        kill -0 $pid 2> /dev/null || break
        sleep 0.5
    done
    if ! grep -q "serving http" $T/serve.log; then echo "started no"; exit 1; fi
    echo "started yes"
    if [ "$mode" = make ]; then
        kill -TERM $pid
        wait $pid
        echo "made $([ -s "$state" ] && echo yes || echo no)"
        exit 0
    fi
    sync
    head -c 4096 /dev/urandom > $T/ctl0
    echo "ctl0 $(sha256sum < $T/ctl0 | cut -c1-16)"
    python3 -I - "$state" $port <<'EOF'
import http.client, json, sys
state, port = sys.argv[1], int(sys.argv[2])
code = json.load(open(state))["Code"]
c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
c.request("GET", "/?code=" + code)
r = c.getresponse()
r.read()
print("answer %d %s" % (r.status, "cookie" if r.getheader("Set-Cookie") else "nocookie"))
EOF
fi
head -c 4096 /dev/urandom > $T/ctl1
echo "ctl1 $(sha256sum < $T/ctl1 | cut -c1-16)"
: > $T/ready
sleep 600
'''

PREP = r'''
set -u
T=TDIR
P=PAYLOAD
if [ -e $T ]; then echo "busy"; exit 1; fi
[ -x "$P/app/CoreCheck" ] || [ -e "$P/app/CoreCheck" ] || { echo "nopayload"; exit 1; }
mkdir -p $T/state
cp -r "$P/app" $T/app
chmod 0755 $T/app/CoreCheck
cat > $T/inner.sh <<'INNEREND'
INNERTEXT
INNEREND
echo "root $(findmnt -n -o FSTYPE,TARGET --target $T)"
echo "prepared"
'''

CYCLE = r'''
set -u
T=TDIR
rm -rf $T/state $T/ready $T/ctl0 $T/ctl1 $T/syn $T/state.before $T/serve.log
mkdir -p $T/state
if [ MODE = U ]; then
    unshare -rn bash $T/inner.sh make < /dev/null
    cp $T/state/box.json $T/state.before
fi
head -c 4096 /dev/urandom > $T/syn
echo "syn $(sha256sum < $T/syn | cut -c1-16)"
sync
echo "boot $(cat /proc/sys/kernel/random/boot_id)"
unshare -rn bash $T/inner.sh MODE > $T/inner.out 2>&1 < /dev/null &
for _ in $(seq 1 3000); do
    [ -e $T/ready ] && break
    sleep 0.05
done
cat $T/inner.out
if [ ! -e $T/ready ]; then
    echo "notready"
    echo "kinds $(grep -oE '[A-Za-z0-9_.]+Exception' $T/serve.log | sort -u | tr '\n' ' ')"
    exit 1
fi
echo "tmp $([ -e $T/state/box.json.tmp ] && echo yes || echo no)"
echo "reset"
sleep 0.2
sudo sh -c 'echo b > /proc/sysrq-trigger'
'''

POST = r'''
T=TDIR
echo "boot $(cat /proc/sys/kernel/random/boot_id)"
for k in syn ctl0 ctl1; do
    f=$T/$k
    if [ -e $f ]; then echo "$k $(stat -c %s $f) $(sha256sum < $f | cut -c1-16)"; else echo "$k missing"; fi
done
python3 -I - $T/state/box.json $T/state.before <<'EOF'
import json, os, sys
p, before = sys.argv[1], sys.argv[2]
if not os.path.exists(p):
    print("state missing")
    sys.exit()
print("size %d" % os.path.getsize(p))
try:
    d = json.load(open(p))
except Exception:
    print("state unreadable")
    sys.exit()
if not isinstance(d, dict):
    print("state unreadable")
    sys.exit()
code = d.get("Code")
ok = isinstance(code, str) and len(code) in (6, 8) and code.isdigit()
print("state %s" % ("code" if ok else "nocode"))
print("used %s" % {True: "yes", False: "no"}.get(d.get("CodeUsed"), "absent"))
if os.path.exists(before):
    print("same %s" % ("yes" if json.load(open(before)).get("Code") == code else "no"))
EOF
echo "tmp $([ -e $T/state/box.json.tmp ] && echo yes || echo no)"
echo "fserrors $(sudo journalctl -k -b --no-pager | grep -ci 'EXT4-fs error')"
'''

DONE = r'''
pkill -TERM -f TDIR/app/CoreCheck
pkill -f TDIR/inner.sh
sleep 1
rm -rf --one-file-system TDIR
sync
if [ ! -e TDIR ]; then echo "removed"; fi
'''


def board_script(text, payload="", mode=""):
    return text.replace("INNERTEXT", INNER.rstrip("\n")).replace("TDIR", T) \
        .replace("PAYLOAD", payload).replace("MODE", mode)


def run(board, command, stdin, limit):
    """Runs command on the board with stdin, and returns its lines and its
    exit code, or None for the code when it did not end within limit
    seconds. stdin goes as bytes so the board's shell gets LF line ends."""
    try:
        p = subprocess.run(SSH + [board, command], input=stdin.encode("utf-8"), capture_output=True, timeout=limit)
        return p.stdout.decode("utf-8", "replace").splitlines(), p.returncode
    except subprocess.TimeoutExpired as e:
        return (e.stdout or b"").decode("utf-8", "replace").splitlines(), None


def fields(lines):
    got = {}
    for line in lines:
        key, _, rest = line.partition(" ")
        got.setdefault(key, []).append(rest)
    return got


def one(got, key):
    v = got.get(key)
    return v[-1] if v else None


def page_code(board):
    p = subprocess.run(["curl", "-s", "-o", os.devnull, "-w", "%{http_code}", "--max-time", "4",
                        "http://%s.local:8088/" % board], capture_output=True, text=True)
    return p.stdout.strip()


def wait_back(board, old_boot, limit):
    """Waits for the board to answer with a new boot id, its box active and
    its page asking for the code. Returns the seconds it took, or None."""
    t0 = time.time()
    while time.time() - t0 < limit:
        lines, code = run(board, "cat /proc/sys/kernel/random/boot_id; systemctl is-active padforge-embedded.service", "", 15)
        if code == 0 and len(lines) >= 2 and lines[0].strip() != old_boot and lines[1].strip() == "active":
            if page_code(board) == "401":
                return time.time() - t0
        time.sleep(3)
    return None


def control(post, got, key):
    """missing, kept (same size and hash as written) or other."""
    after = one(post, key)
    if after is None or after == "missing":
        return "missing"
    return "kept" if after == "4096 " + (one(got, key) or "") else "other (%s)" % after.split(" ")[0]


def main():
    args = sys.argv[1:]
    if len(args) < 2 or args[0].startswith("-"):
        sys.exit(__doc__)
    board = args[0]
    if args[1] == "--clear":
        lines, code = run(board, "bash -s", board_script(DONE), 60)
        print("%s: test files %s" % (board, "removed" if "removed" in lines else "not removed"))
        return
    payload, cycles, out, expect = args[1], "FU", None, None
    i = 2
    while i < len(args):
        if args[i] == "--cycles":
            cycles, i = args[i + 1].upper(), i + 2
        elif args[i] == "--out":
            out, i = args[i + 1], i + 2
        elif args[i] == "--expect":
            expect, i = args[i + 1], i + 2
        else:
            sys.exit("unknown argument " + args[i])
    if not cycles or set(cycles) - {"F", "U"}:
        sys.exit("--cycles takes F and U")
    if expect not in ("kept", "lost"):
        sys.exit("--expect takes kept or lost")
    log = open(out, "a", encoding="utf-8") if out else None

    def say(text):
        line = time.strftime("%H:%M:%S ") + text
        print(line, flush=True)
        if log:
            log.write(line + "\n")
            log.flush()

    def stop(text):
        say("FAILED %s. The test folder %s stays on the board until a run with --clear." % (text, T))
        sys.exit(1)

    lines, code = run(board, "bash -s", board_script(PREP, payload), 120)
    base = fields(lines)
    if "busy" in lines:
        sys.exit("%s is on %s from an earlier run. Check it, then run with --clear." % (T, board))
    if "nopayload" in lines:
        sys.exit("no program in %s/app on %s" % (payload, board))
    if "prepared" not in lines:
        stop("the board did not take the program's copy: exit %s" % code)
    if not (one(base, "root") or "").startswith("ext4 /"):
        stop("%s is not on the root's ext4 file system (%s)" % (T, one(base, "root")))
    say("%s: payload %s, cycles %s, expecting the save %s" % (board, os.path.basename(payload.rstrip("/")), cycles, expect))
    agree, counted, weak = 0, 0, []
    for n, mode in enumerate(cycles, 1):
        if page_code(board) != "401" and wait_back(board, "", 180) is None:
            stop("cycle %d: the box's page did not answer before the restart" % n)
        lines, code = run(board, "bash -s", board_script(CYCLE, payload, mode), 240)
        got = fields(lines)
        if "reset" not in got:
            stop("cycle %d: the board stopped before its restart: exit %s, %s" % (n, code, " | ".join(lines[-4:])))
        took = wait_back(board, one(got, "boot"), 300)
        if took is None:
            stop("cycle %d: the board did not come back within 300 s" % n)
        post = fields(run(board, "bash -s", board_script(POST), 60)[0])
        fails = []
        syn = control(post, got, "syn")
        c0, c1 = control(post, got, "ctl0"), control(post, got, "ctl1")
        if syn != "kept":
            fails.append("the synced file came back %s" % syn)
        if one(post, "fserrors") != "0":
            fails.append("the kernel logged %s file system errors" % one(post, "fserrors"))
        state = one(post, "state")
        if mode == "F":
            kept = state == "code"
            what = "the first start's file %s" % {"code": "came back with a code", "missing": "is missing"}.get(state, "came back " + str(state))
        else:
            kept = state == "code" and one(post, "used") == "yes" and one(post, "same") == "yes"
            what = "CodeUsed came back %s, same code %s" % (one(post, "used"), one(post, "same"))
            if one(got, "answer") != "200 cookie":
                fails.append("the code's request answered %s" % one(got, "answer"))
        say("cycle %d %s: back in %.0f s, %s, size %s, tmp before %s, tmp after %s, synced file %s, ctl0 %s, ctl1 %s"
            % (n, mode, took, what, one(post, "size"), one(got, "tmp"), one(post, "tmp"), syn, c0, c1))
        if fails:
            stop("cycle %d: %s" % (n, "; ".join(fails)))
        if c1 == "kept":
            weak.append("%d kept ctl1" % n)
            continue
        if expect == "lost" and c0 != "missing":
            weak.append("%d kept ctl0" % n)
            continue
        counted += 1
        if kept == (expect == "kept"):
            agree += 1
    lines, code = run(board, "bash -s", board_script(DONE), 60)
    say("%d of %d counted cycles came back as expected (the save %s). Test files %s."
        % (agree, counted, expect, "removed" if "removed" in lines else "not removed"))
    if weak:
        say("NOT COUNTED: cycle %s." % "; cycle ".join(weak))
    if agree != counted or counted == 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
