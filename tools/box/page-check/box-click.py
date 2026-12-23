"""Runs a page-check click script on a test box and records what it proved.

Usage: python -I -B box-click.py BOX SCRIPT [--route HASH] [--set JSON]
                                 [--set-file PATH] [--limit SECONDS]
                                 [--out DIR] [--record OLDPF NEWPF]
                                 [--home NAME]
                                 [--context-menu-on-press]
                                 [--ignore-certificate-errors]
                                 [--browser PATH]

BOX is the SSH host of a board on the box image (tools/box-image), whose
padforge-embedded.service serves the page on port 8088, or 8080 before
it moved off PadForge's Web Controller port, from
/usr/share/padforge-embedded/web and keeps its access code in
/var/lib/padforge-embedded/box.json, both as install.sh lays them out.
With --home NAME the box is one started from the board's home folder,
which serves ~/NAME/web and keeps its code in ~/NAME/box.json. SCRIPT is
a section's script in clicks/. The run:

1. refuses while tools/box/web has uncommitted changes, since a
   record names the commit the page was at;
2. unpacks the page files of HEAD, as committed, over the box's page
   folder, which the box reads on each request, and leaves the files
   PadForge's WebAssets put there. The installed box's folder belongs to
   root, so the files go in through sudo, owned by root with root's umask,
   and the next install.sh replaces the whole folder;
3. reads the access code and the box's addresses over SSH and keeps them
   in memory only;
4. checks each page file the box serves against the bytes it shipped;
5. opens the page at the route (#/pad/1 unless --route) in a headless Edge
   of its own (cdp.py), sets window.__boxClick to --set's JSON with limitMs
   added, runs clicks/kit.js and the script, and keeps the script's result
   in OUT (a folder in the system's temp folder unless --out);
6. with --record, writes each record of a run that passed to the file of runs,
   in place of an earlier record for the same unit. A script gives the lines
   of the PadForge commit it was written from, which its comments name, and
   the file of runs those of the commit the box builds on. OLDPF is a PadForge
   tree at the first and NEWPF one at the second, and gaps/move.py carries
   the lines over. A record whose line has no place there is named and not
   written, and the run ends with status 1.

--set-file reads the JSON from a file, for a value that must stay out of
every command line, such as a test password: its members join --set's.
The settings reach Edge through a script file in OUT that is deleted
after the run, never through cdp.py's command line.

--context-menu-on-press has Edge raise a right press's context menu with
the press, as Chromium does on macOS and Linux (cdp.py).
--ignore-certificate-errors has Edge take the Web Controller's
self-signed certificate, as a phone's user takes it past the browser's
warning (cdp.py).
--browser runs another Chromium in place of Edge, such as Chromium's
headless shell (cdp.py).

--limit (240 unless given) is the time the script may start steps in. The
run itself may take 120 s more, for the script's own clean-up. Nothing
printed or kept carries the access code or an address of the box: Edge's
console lines name the page's address. The Edge profile, which holds the
code's cookie and the address with the code, is deleted after the run.
The run ends with status 1 if the profile could not be deleted.
"""
import datetime
import hashlib
import http.cookiejar
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.parse
import urllib.request

# A run in another language names what it found in that language.
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
WEB = "tools/box/web"
RUNS = os.path.join(HERE, "box-runs.json")
KIT = os.path.join(HERE, "clicks", "kit.js")
CDP = os.path.join(HERE, "cdp.py")
# The kinds of file the box serves (model/PageServer.cs, ContentType).
SERVED = (".html", ".js", ".css", ".png", ".jpg", ".svg", ".bin", ".json", ".txt")


def git(*args, text=True):
    return subprocess.run(["git", "-C", REPO, *args], capture_output=True, text=text, check=True).stdout


def ssh(box, command, data=None):
    r = subprocess.run(["ssh", "-o", "ConnectTimeout=10", box, command], input=data, capture_output=True, timeout=120)
    if r.returncode != 0:
        sys.exit("ssh %s failed with status %d" % (box, r.returncode))
    return r.stdout


def main():
    args = sys.argv[1:]
    if len(args) < 2 or args[0].startswith("--"):
        sys.exit(__doc__)
    box, script = args.pop(0), os.path.abspath(args.pop(0))
    route, settings, limit, out, record, home, edge_flags = "#/pad/1", {}, 240, None, None, None, []
    while args:
        a = args.pop(0)
        if a == "--route":
            route = args.pop(0)
        elif a == "--set":
            settings = dict(settings, **json.loads(args.pop(0)))
        elif a == "--set-file":
            with open(args.pop(0), encoding="utf-8") as f:
                settings = dict(settings, **json.load(f))
        elif a == "--limit":
            limit = int(args.pop(0))
        elif a == "--out":
            out = os.path.abspath(args.pop(0))
        elif a == "--record":
            if len(args) < 2 or not all(os.path.isdir(os.path.join(t, "PadForge.App")) for t in args[:2]):
                sys.exit("--record takes two PadForge trees: the script's and the one the box builds on")
            record = [os.path.abspath(args.pop(0)), os.path.abspath(args.pop(0))]
            spec = importlib.util.spec_from_file_location("move", os.path.join(os.path.dirname(os.path.abspath(__file__)), "gaps", "move.py"))
            move = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(move)
            move.check_new(record[1])
        elif a == "--home":
            home = args.pop(0)
        elif a in ("--context-menu-on-press", "--ignore-certificate-errors"):
            edge_flags.append(a)
        elif a == "--browser":
            edge_flags += [a, args.pop(0)]
        else:
            sys.exit("unknown argument: " + a)
    # The name goes into the box's shell commands, so it is a plain folder
    # name: a letter or digit first, which rules out . and ..
    if home is not None and not (home[:1].isascii() and home[:1].isalnum()
                                 and all(c.isascii() and (c.isalnum() or c in "._-") for c in home)):
        sys.exit("--home takes a folder name: a letter or digit, then letters, digits, '.', '_' or '-'")

    # 1. The page as committed.
    if git("status", "--porcelain", "--", WEB).strip():
        sys.exit("tools/box/web has uncommitted changes")
    commit = git("log", "-1", "--format=%h", "--", WEB).strip()
    archive = subprocess.run(["git", "-C", REPO, "-c", "core.autocrlf=false", "archive", "--format=tar", "HEAD:" + WEB],
                             capture_output=True, check=True).stdout
    files = {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as t:
        for m in t.getmembers():
            if m.isfile():
                files[m.name] = t.extractfile(m).read()

    # 2. Shipped over the box's page folder.
    if home is None:
        web, state, sudo = "/usr/share/padforge-embedded/web", "/var/lib/padforge-embedded/box.json", "sudo -n "
        ssh(box, "sudo -n tar -C %s --no-same-owner --no-same-permissions -xf -" % web, data=archive)
    else:
        web, state, sudo = "~/%s/web" % home, "~/%s/box.json" % home, ""
        ssh(box, "mkdir -p %s && tar -C %s -xf -" % (web, web), data=archive)

    # 3. The code, the page's port and the address, in one call.
    # box.json ends with no newline, so echo ends the code's line. A box
    # built before the page moved to 8088 serves it on 8080.
    lines = ssh(box, "%ssed -n 's/.*\"[Cc]ode\" *: *\"\\([0-9]*\\)\".*/\\1/p' %s; echo; "
                "if ss -ltnH 'sport = :8088' | grep -q .; then echo 8088; else echo 8080; fi; hostname -I"
                % (sudo, state)).decode().split()
    code = lines[0] if lines else ""
    if len(code) != 6 or not code.isdigit():
        sys.exit("no access code read from %s" % box)
    port = lines[1] if len(lines) > 1 else ""
    host = lines[2] if len(lines) > 2 else ""
    if port not in ("8088", "8080") or not host:
        sys.exit("no address read from %s" % box)
    base = "http://%s:%s" % (host, port)
    # Each address the box gave, the longest first, so that no address is
    # cut inside a longer one that holds it.
    addresses = sorted(set(lines[2:]), key=len, reverse=True)

    def scrub(s):
        s = s.replace(code, "XXXXXX")
        for a in addresses:
            s = s.replace(a, "box-address")
        return s

    # 4. What the box serves, against what was shipped.
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    with opener.open(base + "/?code=" + code, timeout=15) as r:
        r.read()
    wrong = []
    checked = 0
    for name in sorted(files):
        if not name.lower().endswith(SERVED):
            continue
        try:
            with opener.open(base + "/" + urllib.parse.quote(name), timeout=15) as r:
                got = r.read()
        except OSError as e:
            wrong.append("%s: %s" % (name, scrub(str(e))))
            continue
        checked += 1
        if hashlib.sha256(got).digest() != hashlib.sha256(files[name]).digest():
            wrong.append("%s: served %d bytes, shipped %d" % (name, len(got), len(files[name])))
    if wrong:
        print("served files that differ from the commit's:")
        for w in wrong:
            print(" ", w)
        sys.exit(1)
    print("page %s shipped to %s: %d files served as committed" % (commit, box, checked))

    # 5. The script, in a headless Edge.
    out = out or tempfile.mkdtemp(prefix="box-click-")
    os.makedirs(out, exist_ok=True)
    name = os.path.splitext(os.path.basename(script))[0]
    result_path = os.path.join(out, name + ".json")
    if os.path.exists(result_path):
        os.remove(result_path)
    settings = dict(settings, limitMs=limit * 1000)
    # The settings go in through a file, so no command line carries them.
    settings_path = os.path.join(out, name + ".settings.js")
    with open(settings_path, "w", encoding="utf-8") as f:
        f.write("window.__boxClick = " + json.dumps(settings) + "; true")
    steps = ["wait:4", "evalfile:" + settings_path,
             "evalfile:" + KIT, "evalfile:" + script, "save:" + result_path, "shot:end"]
    url = base + "/?code=" + code + route
    try:
        r = subprocess.run([sys.executable, "-I", "-B", CDP, "--eval-timeout", str(limit + 120), *edge_flags, url,
                            os.path.join(out, name), *steps], capture_output=True, text=True, encoding="utf-8",
                           errors="replace", timeout=limit + 300)
        print(scrub(r.stdout), end="")
        print(scrub(r.stderr), end="")
    finally:
        os.remove(settings_path)
        # Edge's helpers can hold the profile's files for a moment after it
        # exits.
        profile = os.path.join(out, "edge-profile")
        for _ in range(20):
            shutil.rmtree(profile, ignore_errors=True)
            if not os.path.exists(profile):
                break
            time.sleep(0.5)
    profile_left = os.path.exists(profile)
    if profile_left:
        print("NOT DELETED: the Edge profile, which holds the access code, at", profile)
    if not os.path.exists(result_path):
        sys.exit("the script returned no result")
    with open(result_path, encoding="utf-8") as f:
        raw = f.read()
    with open(result_path, "w", encoding="utf-8") as f:
        f.write(scrub(raw))
    res = json.loads(scrub(raw))
    if not isinstance(res, dict):
        sys.exit("the script returned no result")
    print("result in", result_path)
    for n in res.get("notes") or []:
        print("note:", n)
    for s in res.get("skipped") or []:
        print("skipped %s: %s" % (s.get("line"), s.get("why")))
    for rec in res.get("records") or []:
        print("proved %s: %s" % (rec.get("line"), rec.get("check")))
    if not res.get("ok"):
        print("FAILED:", res.get("error"))
        sys.exit(1)

    # 6. The records.
    unplaced = []
    if record:
        runs = json.load(open(RUNS, encoding="utf-8"))
        today = datetime.date.today().isoformat()
        new = [{"file": rec.get("file") or res["file"], "line": rec["line"], "box": box, "date": today, "web": commit, "check": rec["check"]}
               for rec in res.get("records") or []]
        new, unplaced = move.carry(record[0], record[1], new)
        for n in unplaced:
            print("NOT RECORDED: %s %d has no place in the new tree: %s" % (n["file"], n["line"], n["check"]))
        lines_new = {(n["file"], n["line"]) for n in new}
        runs = [r for r in runs if (r["file"], r["line"]) not in lines_new] + new
        runs.sort(key=lambda r: (r["file"], r["line"]))
        with open(RUNS, "w", encoding="utf-8", newline="\n") as f:
            json.dump(runs, f, indent=2, ensure_ascii=False)
            f.write("\n")
        print("%d records written to the file of runs" % len(new))
    if profile_left or unplaced:
        sys.exit(1)


if __name__ == "__main__":
    main()
