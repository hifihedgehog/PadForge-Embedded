"""Resets a box as a power cut does and checks what survives.

usage: python -I -B tools/box-image/power-pull.py BOARD [--cycles CQSQS] [--out FILE]
       python -I -B tools/box-image/power-pull.py BOARD --clear

Each Q or S cycle ends in the kernel's sysrq reset (echo b >
/proc/sysrq-trigger), which restarts the board at once with no sync and no
unmount, so data not yet on the card is lost as in a power cut. What an SD
card does when its own power drops mid-write is not covered.
Before each restart the board
writes a control file with no sync. A second file, synced at the cycle's
start, must survive every cycle.

Three kinds of cycle:
  C  clean: the control, then an ordinary reboot, which writes everything
     out first. The control must survive, which shows that the control is
     written and that a control lost in the other cycles was lost to the
     reset.
  Q  quiet: the control, then the reset, with every earlier write synced.
     The control must be lost, and PadForge.xml must come back as it was.
  S  save: the box's service restarts, the box saves PadForge.xml as it
     starts, and the reset follows the save within about a third of a
     second, well inside the 30 seconds the root's file system may hold
     the swap of the new file before committing it (commit=30). PadForge
     writes the new file beside the old, flushes it and swaps it in
     (SettingsService.cs WriteWhole), so the old file or the new one must
     come back whole. The control must be lost.

For the test the box's service gets a drop-in that records a hash of
PadForge.xml each time the box starts, before the box reads the file, so
each cycle can tell which file came back. The step runs as root (the +
prefix), since the box's own user cannot open the test's folder, and it
syncs its record: on a Raspberry Pi a reset kept the length of an
unsynced line added to that record and lost its bytes, which came back
as NULs. The drop-in, the control files
and copies of the checked files stay on the board until a run passes, or
until a run with --clear removes them. A run refuses to start while
copies from an earlier run are still there.

After each restart the board must come back on its saved network, start
the box once with no failed unit beyond those failed before the test,
keep its saved network files, box.json and the netplan folder as they
were, and load PadForge.xml. The initramfs checks the root before
mounting it, so a replayed journal shows in /run/initramfs/fsck.log, and
the FAT boot partition, mounted read-write, shows a reset as its dirty
bit, which fsck.fat clears at boot. PadForge copies a file it
cannot read to PadForge.xml.unreadable-<time> and starts with defaults
(SettingsService.cs LoadFromFile), so a damaged file shows as a new copy
of that kind and as a settings file far from the one saved before the
test. Its lines may differ only where the box writes a device's
DateUpdated as it starts.

The output gives states, counts, hash prefixes and element names only: no
network name, no settings value and no key.
"""
import os
import subprocess
import sys
import time

FILE = "/var/lib/padforge-embedded/PadForge.xml"
STATE = "/var/lib/padforge-embedded/box.json"
DROP = "/etc/systemd/system/padforge-embedded.service.d"
SSH = ["ssh", "-o", "ConnectTimeout=5", "-o", "ServerAliveInterval=2", "-o", "ServerAliveCountMax=3"]


def board_script(text):
    return text.replace("STATE", STATE).replace("FILE", FILE).replace("DROP", DROP)


# The keys of the board's saved networks are hashed one by one and the
# hashes hashed again, so no name and no secret leaves the board.
KEYS = board_script(r'''
echo "keys $(find /etc/NetworkManager/system-connections -type f | wc -l)"
echo "keysum $(find /etc/NetworkManager/system-connections -type f -print0 | sort -z | xargs -0 -r sha256sum | cut -c1-64 | sha256sum | cut -c1-16)"
echo "keytime $(find /etc/NetworkManager/system-connections -type f -printf '%T@\n' | sort -n | tail -1)"
echo "netplan $(find /etc/netplan -type f | wc -l)"
echo "json $(sha256sum < STATE | cut -c1-16)"
echo "unreadable $(ls FILE.unreadable-* 2>/dev/null | wc -l)"
echo "failed $(systemctl list-units --state=failed --no-legend --plain | wc -l)"
''')

PRE = board_script(r'''
set -e
if [ -e /var/tmp/pp-backup ]; then echo "busy"; exit 3; fi
rm -rf /var/tmp/pp
mkdir -m 700 /var/tmp/pp /var/tmp/pp-backup
cp -a FILE STATE /var/tmp/pp-backup/
cp -a /etc/NetworkManager/system-connections /var/tmp/pp-backup/nm
echo 'echo "$(cat /proc/sys/kernel/random/boot_id) $(sha256sum < FILE | cut -c1-16)" >> /var/tmp/pp/starts; sync /var/tmp/pp/starts' > /var/tmp/pp/at-start.sh
mkdir -p DROP
printf '[Service]\nExecStartPre=-+/bin/sh /var/tmp/pp/at-start.sh\n' > DROP/pp-test.conf
systemctl daemon-reload
sync
echo "boot $(cat /proc/sys/kernel/random/boot_id)"
echo "root $(findmnt -no FSTYPE /) $(findmnt -no TARGET -T /var/tmp)"
''') + KEYS

DONE = board_script(r'''
rm -f DROP/pp-test.conf
rmdir DROP 2>/dev/null
systemctl daemon-reload
rm -rf /var/tmp/pp /var/tmp/pp-backup
sync
if [ ! -e DROP/pp-test.conf ] && [ ! -e /var/tmp/pp-backup ]; then echo "removed"; fi
''')

# One cycle. The synced control and a sync come first, so a quiet cycle
# restarts with nothing else unwritten. The restart is the last line.
CYCLE = board_script(r'''
set -u
F=FILE
head -c 4096 /dev/urandom > /var/tmp/pp/syn-NUM
sync
echo "syn $(sha256sum < /var/tmp/pp/syn-NUM | cut -c1-16)"
echo "boot $(cat /proc/sys/kernel/random/boot_id)"
if [ MODE = S ]; then
  systemctl restart padforge-embedded.service
  i0=$(stat -c %i $F)
  t=0
  while [ "$(stat -c %i $F)" = "$i0" ] && [ $t -lt 2400 ]; do sleep 0.05; t=$((t+1)); done
  if [ "$(stat -c %i $F)" = "$i0" ]; then echo "saved no"; else echo "saved yes $t"; echo "new $(sha256sum < $F | cut -c1-16)"; fi
  echo "first $(grep -a . /var/tmp/pp/starts | tail -1 | cut -d' ' -f2)"
fi
head -c 4096 /dev/urandom > /var/tmp/pp/ctl-NUM
echo "ctl $(sha256sum < /var/tmp/pp/ctl-NUM | cut -c1-16)"
echo "last $(sha256sum < $F | cut -c1-16)"
echo "reset"
sleep 0.2
if [ MODE = C ]; then systemctl reboot; else echo b > /proc/sysrq-trigger; fi
''')

POST = board_script(r'''
F=FILE
B=$(cat /proc/sys/kernel/random/boot_id)
echo "boot $B"
for k in syn ctl; do
  f=/var/tmp/pp/$k-NUM
  if [ -e $f ]; then echo "$k $(stat -c %s $f) $(sha256sum < $f | cut -c1-16)"; else echo "$k missing"; fi
done
echo "back $(grep -a "^$B " /var/tmp/pp/starts | head -1 | cut -d' ' -f2)"
echo "starts $(grep -ac "^$B " /var/tmp/pp/starts)"
if [ -e $F.tmp ]; then echo "tmp yes"; else echo "tmp no"; fi
echo "fserrors $(journalctl -k -b --no-pager | grep -ci 'EXT4-fs error')"
echo "rootlog $(test -e /run/initramfs/fsck.log && echo yes || echo no)"
echo "replayed $(grep -c 'recovering journal' /run/initramfs/fsck.log 2>/dev/null)"
echo "bootdirty $(journalctl -b --no-pager -o cat -u 'systemd-fsck@*' | grep -c 'Dirty bit is set')"
echo "service $(systemctl is-active padforge-embedded.service)"
''') + KEYS

# Run on the board as root: whether PadForge.xml parses, and the element
# names of the lines that differ from the copy taken before the test. No
# value is printed.
DIFF = r'''
import difflib, re, sys
import xml.etree.ElementTree as ET
old, new = sys.argv[1], sys.argv[2]
try:
    ET.parse(new)
    print("parses yes")
except Exception:
    print("parses no")
a = open(old, encoding="utf-8", errors="replace").read().split("\n")
b = open(new, encoding="utf-8", errors="replace").read().split("\n")
changed = set()
for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op != "equal":
        changed.update(range(j1 + 1, max(j2, j1 + 1) + 1))
tag = re.compile(r"<(/?)([A-Za-z_][-A-Za-z0-9_.:]*)([^>]*?)(/?)>")
stack, names = [], {}
for n, line in enumerate(b, 1):
    if n in changed:
        m = tag.search(line)
        names[n] = "/".join(stack + [m.group(2) if m else "?"])
    for close, name, rest, selfclose in tag.findall(line):
        if name.startswith("?"):
            continue
        if close:
            if stack and stack[-1] == name:
                stack.pop()
        elif not selfclose:
            stack.append(name)
print("changed %d" % len(changed))
for p in sorted(set(names.values())):
    print("path %s" % p)
'''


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
                        "http://%s.local:8080/" % board], capture_output=True, text=True)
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


def came_back(mode, got, back):
    """Names the settings file the box found as it started after the
    restart, from the hashes taken before it."""
    first, new, last = one(got, "first"), one(got, "new"), one(got, "last")
    if not back:
        return "no start record"
    if mode == "S" and back == first and back != last:
        return "old file"
    if back == last:
        return "new file" if mode == "S" else "same file"
    if mode == "S" and back == new:
        return "new file"
    return "other file"


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    board, cycles, out, clear = args[0], "CQSQSQSQS", None, False
    i = 1
    while i < len(args):
        if args[i] == "--cycles":
            cycles, i = args[i + 1].upper(), i + 2
        elif args[i] == "--out":
            out, i = args[i + 1], i + 2
        elif args[i] == "--clear":
            clear, i = True, i + 1
        else:
            sys.exit("unknown argument " + args[i])
    if not cycles or set(cycles) - {"C", "Q", "S"}:
        sys.exit("--cycles takes C, Q and S")
    log = open(out, "a", encoding="utf-8") if out else None

    def say(text):
        line = time.strftime("%H:%M:%S ") + text
        print(line, flush=True)
        if log:
            log.write(line + "\n")
            log.flush()

    def stop(text):
        say("FAILED %s. The copies, the drop-in and the control files stay on the board." % text)
        sys.exit(1)

    if clear:
        lines, code = run(board, "sudo sh -s", DONE, 60)
        say("%s: test files %s" % (board, "removed" if "removed" in lines else "not removed"))
        return

    lines, code = run(board, "sudo sh -s", PRE, 60)
    base = fields(lines)
    if "busy" in lines:
        sys.exit("copies from an earlier run are in /var/tmp/pp-backup on %s. Check them, then run with --clear." % board)
    if code != 0 or not one(base, "boot"):
        sys.exit("the board did not take the copies: exit %s" % code)
    if one(base, "root") != "ext4 /":
        stop("before the first cycle: the root is not ext4 or /var/tmp is not on it (%s)" % one(base, "root"))
    say("%s: %s saved networks, %s netplan files, copies in /var/tmp/pp-backup, cycles %s"
        % (board, one(base, "keys"), one(base, "netplan"), cycles))
    shown, weak = 0, []
    for n, mode in enumerate(cycles, 1):
        if page_code(board) != "401" and wait_back(board, "", 180) is None:
            stop("cycle %d: the box's page did not answer before the restart" % n)
        lines, code = run(board, "sudo sh -s", CYCLE.replace("NUM", str(n)).replace("MODE", mode), 200)
        got = fields(lines)
        if "reset" not in got:
            stop("cycle %d: the board stopped before its restart: exit %s, lines %d" % (n, code, len(lines)))
        what = {"C": "clean", "Q": "quiet", "S": "save " + (one(got, "saved") or "?")}[mode]
        took = wait_back(board, one(got, "boot"), 300)
        if took is None:
            stop("cycle %d (%s): the board did not come back within 300 s" % (n, what))
        time.sleep(8)
        post = fields(run(board, "sudo sh -s", POST.replace("NUM", str(n)), 60)[0])
        diff = fields(run(board, "sudo python3 -I -B - /var/tmp/pp-backup/PadForge.xml " + FILE, DIFF, 120)[0])
        fails = []
        syn_kept = one(post, "syn") == "4096 " + (one(got, "syn") or "")
        if not syn_kept:
            fails.append("the synced control did not survive")
        kept = one(post, "ctl") == "4096 " + (one(got, "ctl") or "")
        if mode == "C":
            if not kept:
                fails.append("a clean reboot lost the control, so the control does not measure the reset")
        elif kept:
            weak.append("%d kept its control" % n)
        else:
            shown += 1
        if mode == "S" and not (one(got, "saved") or "").startswith("yes"):
            weak.append("%d saw no save" % n)
        came = came_back(mode, got, one(post, "back"))
        if mode == "Q" and came != "same file":
            fails.append("PadForge.xml came back as %s after a quiet reset" % came)
        if one(post, "starts") != "1":
            fails.append("the box started %s times as the board came up" % one(post, "starts"))
        if one(post, "rootlog") != "yes":
            fails.append("the initramfs left no fsck log for the root")
        for key in ("keys", "keysum", "keytime", "netplan", "json", "unreadable", "failed"):
            if one(post, key) != one(base, key):
                fails.append("%s changed" % key)
        if one(post, "fserrors") != "0":
            fails.append("the kernel logged %s file system errors" % one(post, "fserrors"))
        if one(post, "service") != "active":
            fails.append("the box is %s" % one(post, "service"))
        if one(diff, "parses") != "yes":
            fails.append("PadForge.xml does not parse")
        paths = diff.get("path", [])
        odd = [p for p in paths if not p.endswith("/DateUpdated")]
        if odd:
            fails.append("PadForge.xml changed beyond DateUpdated: " + ", ".join(odd))
        say("cycle %d %s: back in %.0f s, control %s, synced control %s, box found the %s, PadForge.xml %s with %s lines changed (%s), %s, root journal replayed %s, boot partition dirty %s"
            % (n, what, took, "kept" if kept else "lost", "kept" if syn_kept else "lost", came,
               "parses" if one(diff, "parses") == "yes" else "broken", one(diff, "changed"),
               ", ".join(paths) or "none", "tmp left" if one(post, "tmp") == "yes" else "no tmp",
               one(post, "replayed"), one(post, "bootdirty")))
        if fails:
            stop("cycle %d: %s" % (n, "; ".join(fails)))
    lines, code = run(board, "sudo sh -s", DONE, 60)
    resets = sum(1 for m in cycles if m != "C")
    say("%d cycles passed: %d of %d resets lost their control. Test files %s."
        % (len(cycles), shown, resets, "removed" if "removed" in lines else "not removed"))
    if weak:
        say("NOT SHOWN: cycle %s. A reset that kept its control, or a save cycle that saw no save, shows nothing."
            % "; cycle ".join(weak))
        sys.exit(2)


if __name__ == "__main__":
    main()
