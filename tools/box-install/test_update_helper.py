"""Checks the update helper's vouch, prepare, install and discard
(update_helper.py) in a scratch folder, with a feed served on 127.0.0.1 and a
stub in place of systemd-run, so nothing is installed and no root is needed.
It needs Linux, for the helper's O_NOFOLLOW and dir_fd opens. It also runs the
step of install.sh that updates the parts for Wi-Fi, Bluetooth and SSH, and
looks for the limits of the box's user in the files that set them. Those are
read from this file's own folder.

Usage: python3 -I test_update_helper.py HELPER_DIR WORK_DIR

HELPER_DIR holds update_helper.py. WORK_DIR is made, used and removed.
"""
import hashlib
import http.server
import importlib.util
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tarfile
import threading
import time

helper_dir, work = sys.argv[1:3]
spec = importlib.util.spec_from_file_location("update_helper", os.path.join(helper_dir, "update_helper.py"))
uh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(uh)

shutil.rmtree(work, ignore_errors=True)
downloads = os.path.join(work, "downloads")
state = os.path.join(work, "state")
feed_dir = os.path.join(work, "feed")
for d in (downloads, state, os.path.join(feed_dir, "f", "releases", "tags")):
    os.makedirs(d)

COMMIT = "abcdef1"
ASSET = "padforge-embedded-%s-arm64.tar.gz" % COMMIT
FOLDER = "padforge-embedded-%s-arm64" % COMMIT


def payload(folder=FOLDER, extra_top=None, arch="arm64", versions=None):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        def add(name, data, mode=0o644):
            ti = tarfile.TarInfo(name)
            ti.size = len(data)
            ti.mode = mode
            t.addfile(ti, io.BytesIO(data))
        d = tarfile.TarInfo(folder)
        d.type = tarfile.DIRTYPE
        d.mode = 0o755
        t.addfile(d)
        add(folder + "/install.sh", b"#!/bin/sh\necho installed\n", 0o755)
        add(folder + "/arch", (arch + "\n").encode())
        if versions:
            add(folder + "/VERSIONS", versions.encode())
        if extra_top:
            add(extra_top + "/x", b"x")
    return buf.getvalue()


def stage(data, name):
    path = os.path.join(downloads, name)
    with open(path, "wb") as f:
        f.write(data)
    return hashlib.sha256(data).hexdigest()


def release(digest, title="PadForge r1700@" + COMMIT):
    rel = {"name": title, "tag_name": "latest-v7-dev", "draft": False,
           "assets": [{"name": ASSET, "digest": "sha256:" + digest, "size": 1,
                       "browser_download_url": "http://127.0.0.1/f/download/" + ASSET}]}
    with open(os.path.join(feed_dir, "f", "releases", "tags", "latest-v7-dev"), "w") as f:
        json.dump(rel, f)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=feed_dir, **k)

    def do_GET(self):
        if self.path.startswith("/away/"):
            self.send_response(302)
            self.send_header("Location", "http://feed.example/f" + self.path[5:])
            self.end_headers()
            return
        if self.path.startswith("/cut/"):
            # The line drops in the middle of an answer sent in pieces.
            self.protocol_version = "HTTP/1.1"
            self.send_response(200)
            self.send_header("Transfer-Encoding", "chunked")
            self.end_headers()
            self.wfile.write(b"100\r\n{")
            self.close_connection = True
            return
        if self.path.startswith("/busy/"):
            # GitHub's answer to a network that has asked too often.
            self.send_response(403)
            self.send_header("x-ratelimit-remaining", "0")
            self.end_headers()
            self.wfile.write(b"{}")
            return
        super().do_GET()

    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=srv.serve_forever, daemon=True).start()
address = os.path.join(work, "update.json")
with open(address, "w") as f:
    json.dump({"feed": "http://127.0.0.1:%d/f" % srv.server_address[1]}, f)

started, running = [], set()
mark = os.path.join(work, "installing")
installed = os.path.join(work, "VERSIONS")
h = uh.Helper(state_dir=state, downloads=downloads, address_file=address, arch=lambda: "arm64",
              starter=lambda uid: started.append(uid), installing=mark, active=lambda uid: uid in running,
              installed=installed)
results = []


def check(name, got, want):
    ok = all(got.get(k) == v for k, v in want.items()) and (set(want) <= set(got))
    results.append(ok)
    print("%s %s: %s" % ("PASS" if ok else "FAIL", name, json.dumps(got)))


def req(file, sha, **kw):
    r = {"op": "prepare", "file": file, "sha256": sha, "asset": ASSET, "pre": True, "major": 7,
         "commit": COMMIT, "build": 1700, "display": "r1700 (abcdef1)", "version": ""}
    r.update(kw)
    return h.answer(r)


good = payload()
name = "r1700-0123456789ab_" + ASSET
sha = stage(good, name)
release(sha)

a = req(name, sha)
check("good prepare", a, {"ok": True})
uid = a.get("id")
check("one folder kept", {"n": len([d for d in os.listdir(state) if uh.ID.match(d)])}, {"n": 1})
check("install", h.answer({"op": "install", "id": uid}), {"ok": True})
check("starter called once", {"n": len(started)}, {"n": 1})
with open(os.path.join(state, "attempt.json")) as f:
    att = json.load(f)
check("attempt names the build", att, {"id": uid, "build": 1700, "commit": COMMIT, "pre": True})
check("attempt is world-readable", {"mode": oct(os.stat(os.path.join(state, "attempt.json")).st_mode & 0o777)}, {"mode": "0o644"})
check("install again refused", h.answer({"op": "install", "id": uid}), {"error": "no such update"})
shutil.rmtree(os.path.join(state, uid))

check("request hash differs", req(name, "0" * 64), {"mismatch": True})
release("1" * 64)
check("feed digest differs", req(name, sha), {"mismatch": True})
release(sha, title="PadForge r1699@" + COMMIT)
check("feed names another build", req(name, sha), {"wrong_build": True})
release(sha)
check("request names another commit", req(name, sha, commit="1234567"), {"wrong_build": True})
bad = payload(extra_top="evil")
bad_sha = stage(bad, name)
release(bad_sha)
check("second top folder", req(name, bad_sha), {"wrong_build": True})
arm = payload(arch="amd64")
arm_sha = stage(arm, name)
release(arm_sha)
check("other processor", req(name, arm_sha), {"error": "the update is for amd64, and this device is arm64"})
release(sha)
stage(good, name)
check("file name without stage key", req(ASSET, sha), {"error": "bad request"})
check("path in file name", req("../" + name, sha), {"error": "bad request"})
os.unlink(os.path.join(downloads, name))
os.symlink("/etc/hostname", os.path.join(downloads, name))
r = req(name, sha)
check("link refused", {"refused": "error" in r and "ok" not in r}, {"refused": True})
os.unlink(os.path.join(downloads, name))
stage(good, name)
a = req(name, sha)
check("prepare again", a, {"ok": True})
b = req(name, sha)
check("a second prepare drops the first", {"first_gone": not os.path.exists(os.path.join(state, a["id"])), "ok": b.get("ok")}, {"first_gone": True, "ok": True})
check("discard", h.answer({"op": "discard", "id": b["id"]}), {"ok": True})
check("discarded folder gone", {"gone": not os.path.exists(os.path.join(state, b["id"]))}, {"gone": True})
check("no leftovers", {"n": len([d for d in os.listdir(state) if uh.ID.match(d)])}, {"n": 0})


# The power goes while an install runs.
def left():
    return {"folders": len([d for d in os.listdir(state) if uh.ID.match(d)]), "started": len(started)}


def cut(**extra):
    """A box as a cut leaves it, with `extra` in the attempt's record."""
    started.clear()
    uid = req(name, sha)["id"]
    h.answer({"op": "install", "id": uid})
    path = os.path.join(state, "attempt.json")
    with open(path) as f:
        att = json.load(f)
    att.update(extra)
    with open(path, "w") as f:
        json.dump(att, f)
    started.clear()
    return uid


uid = cut()
h.clean()
check("a cut before the files moved installs nothing", left(), {"folders": 0, "started": 0})
open(mark, "w").close()
uid = cut()
running.add(uid)
h.clean()
check("an install that runs is left alone", left(), {"folders": 1, "started": 0})
running.clear()
h.clean()
check("a cut while the files moved installs again", left(), {"folders": 1, "started": 1})
h.clean()
check("a second cut does so again", left(), {"folders": 1, "started": 2})
h.clean()
check("a third gives up", left(), {"folders": 0, "started": 2})
cut(result="failed")
h.clean()
check("an install that ended is not run again", left(), {"folders": 0, "started": 0})
os.unlink(mark)


def failed(tries):
    """An install whose install.sh fails, as the helper's own unit runs it."""
    uid = cut(tries=tries)
    root = os.path.join(state, uid, "payload")
    with open(os.path.join(root, os.listdir(root)[0], "install.sh"), "w") as f:
        f.write("exit 3\n")
    uh.BOX_UNIT = "no-such-unit-of-this-check.service"
    uh.run_install(uid, state, mark)
    with open(os.path.join(state, "attempt.json")) as f:
        att = json.load(f)
    h.clean()
    return {"result": att.get("result"), "exit": att.get("exit"), **left()}


check("one that failed before the files moved", failed(1), {"result": "failed", "exit": 3, "folders": 0, "started": 0})
open(mark, "w").close()
check("one that failed while they moved is tried again", failed(1), {"result": None, "exit": None, "folders": 1, "started": 1})
check("and no more after the third", failed(3), {"result": "failed", "exit": 3, "folders": 0, "started": 0})
os.unlink(mark)

# The program has the helper ask the address right after a download, while
# the box is on its network. A start before the network then prepares the
# same download without asking.
def vouch(**kw):
    r = {"op": "vouch", "asset": ASSET, "sha256": sha, "pre": True, "major": 7, "build": 1700, "commit": COMMIT, "version": ""}
    r.update(kw)
    return h.answer(r)


SEEN = os.path.join(state, "vouched.json")
DEV = os.path.join(feed_dir, "f", "releases", "tags", "latest-v7-dev")
AWAY = {"error": "HTTP Error 404: File not found"}
os.unlink(DEV)
check("vouched for with no answer from the address", {**vouch(), "kept": os.path.exists(SEEN)}, {**AWAY, "kept": False})
check("no network and nothing vouched for", req(name, sha), AWAY)
release("1" * 64)
check("vouched for with another digest", {**vouch(), "kept": os.path.exists(SEEN)}, {"mismatch": True, "kept": False})
release(sha, title="PadForge r1699@" + COMMIT)
check("vouched for as another build", {**vouch(), "kept": os.path.exists(SEEN)}, {"wrong_build": True, "kept": False})
release(sha)
for what, kw in (("a digest that is none", {"sha256": "x"}), ("a file that is no payload", {"asset": "x.tar.gz"}),
                 ("a commit that is none", {"commit": "../x"}), ("a build that is text", {"build": "1700"}), ("no version", {"version": 7})):
    check("vouched for with " + what, {**vouch(**kw), "kept": os.path.exists(SEEN)}, {"error": "bad request", "kept": False})
check("vouched for", {**vouch(), "kept": os.path.exists(SEEN)}, {"ok": True, "kept": True})
check("the record is root's alone to read", {"mode": oct(os.stat(SEEN).st_mode & 0o777)}, {"mode": "0o600"})
os.unlink(DEV)
a = req(name, sha)
check("then it is prepared with no network", a, {"ok": True})
h.answer({"op": "discard", "id": a.get("id")})
# Each of them differs from what the address was asked about, so it is asked again.
check("not another build", req(name, sha, build=1701), AWAY)
check("not another commit", req(name, sha, commit=""), AWAY)
check("not another version", req(name, sha, version="7.0.1"), AWAY)
check("not of another major version", req(name, sha, major=8), AWAY)
check("not the release of the other channel", req(name, sha, pre=False), AWAY)
other = payload(arch="arm64", extra_top="evil")
other_sha = stage(other, name)
check("not another file of that name", req(name, other_sha), AWAY)
check("and not one that changed under its digest", req(name, sha), {"mismatch": True})
stage(good, name)
with open(address) as f:
    here = f.read()
with open(address, "w") as f:
    json.dump({"feed": "http://127.0.0.1:%d/g" % srv.server_address[1]}, f)
check("not by another address", req(name, sha), AWAY)
with open(address, "w") as f:
    f.write("{}")
check("and not on a box whose checks are off", req(name, sha), {"error": "there is no update address"})
with open(address, "w") as f:
    f.write(here)
with open(DEV, "w") as f:
    json.dump({"name": "PadForge r1702@bbbbbb1", "tag_name": "latest-v7-dev", "assets": []}, f)
a = req(name, sha)
check("a newer build is out by the next start", a, {"ok": True})
h.answer({"op": "discard", "id": a.get("id")})
os.unlink(DEV)
h.clean()
check("the helper's next start keeps the record", {"kept": os.path.exists(SEEN)}, {"kept": True})


def ended(code):
    """An install of the download with no network, whose install.sh ends
    with that code, and what is left of it."""
    uid = req(name, sha)["id"]
    h.answer({"op": "install", "id": uid})
    root = os.path.join(state, uid, "payload")
    with open(os.path.join(root, os.listdir(root)[0], "install.sh"), "w") as f:
        f.write("exit %d\n" % code)
    uh.run_install(uid, state, mark)
    return {"kept": os.path.exists(SEEN), "folders": len([d for d in os.listdir(state) if uh.ID.match(d)])}


def options(unit):
    """What install.sh is started with on a box with that bootloader unit."""
    uid = req(name, sha)["id"]
    h.answer({"op": "install", "id": uid})
    root = os.path.join(state, uid, "payload")
    with open(os.path.join(root, os.listdir(root)[0], "install.sh"), "w") as f:
        f.write('echo "$# $*" > "%s"\nexit 3\n' % os.path.join(work, "options"))
    uh.BOOTLOADER_UNIT = unit
    uh.run_install(uid, state, mark)
    with open(os.path.join(work, "options")) as f:
        return {"options": f.read().strip()}


check("a box that was installed with the bootloader left alone", options(os.path.join(work, "no-unit")), {"options": "1 --keep-bootloader"})
check("a box whose installer set the bootloader", options(address), {"options": "0"})
check("an install that failed keeps the record", ended(3), {"kept": True, "folders": 0})
check("one that worked takes it away", ended(0), {"kept": False, "folders": 0})
check("and the address is asked again", req(name, sha), AWAY)
with open(DEV, "w") as f:
    json.dump({"name": "PadForge r1702@bbbbbb1", "tag_name": "latest-v7-dev", "assets": []}, f)
check("the address lists a newer build by then", req(name, sha), {"wrong_build": True})
release(sha)


def full(write):
    """What the helper answers when its storage takes no more."""
    was = uh.write_all
    uh.write_all = write
    try:
        return req(name, sha)
    finally:
        uh.write_all = was


def no_room(fd, data):
    raise OSError(uh.errno.ENOSPC, "No space left on device")


check("a storage that is full", {**full(no_room), "folders": len([d for d in os.listdir(state) if uh.ID.match(d)])}, {"full": True, "folders": 0})


# The address can list a build that is older than the installed one.
def versions(version, number):
    return "box %s\npage %s\nversion %s\nbuild %s\nPadForge 012345678\n" % (COMMIT, COMMIT, version, number)


def aged(text):
    """The answer for a payload with that VERSIONS, and what is left of it."""
    data = payload(versions=text)
    digest = stage(data, name)
    release(digest)
    a = req(name, digest)
    h.answer({"op": "discard", "id": a.get("id")})
    return {"answer": a.get("error") or a.get("ok"), "folders": len([d for d in os.listdir(state) if uh.ID.match(d)])}


OLDER = {"answer": "the download is older than what is installed", "folders": 0}
TAKEN = {"answer": True, "folders": 0}
with open(installed, "w") as f:
    f.write(versions("7.0.1", "r1700"))
check("an older build of the installed version", aged(versions("7.0.1", "r1699")), OLDER)
check("an older build of an older version", aged(versions("7.0.0", "r999")), OLDER)
check("the installed build again", aged(versions("7.0.1", "r1700")), TAKEN)
check("a newer build of the installed version", aged(versions("7.0.1", "r1701")), TAKEN)
check("a higher version with a lower number", aged(versions("7.1.0", "r1500")), TAKEN)
check("a version that is higher as a number and not as text", aged(versions("7.0.10", "r1500")), TAKEN)
check("a payload that names no build", aged(versions("7.0.0", "unknown")), TAKEN)
check("a payload that says nothing of itself", aged(None), TAKEN)
os.unlink(installed)
check("a box that says nothing of itself", aged(versions("7.0.0", "r1")), TAKEN)
stage(good, name)
release(sha)

# What a cut left half made goes, unless an install holds the lock.
half = [os.path.join(work, n) for n in ("half1", "half2")]
lock = os.path.join(work, "install.lock")
for d in half:
    os.makedirs(os.path.join(d, "x"))
with open(lock, "w") as f:
    uh.fcntl.flock(f, uh.fcntl.LOCK_EX)
    h.clean_half_made(half, lock)
    check("what an install makes ready stays while it runs", {"n": sum(map(os.path.exists, half))}, {"n": 2})
h.clean_half_made(half, lock)
check("what a cut left half made goes", {"n": sum(map(os.path.exists, half))}, {"n": 0})
own = "http://127.0.0.1:%d" % srv.server_address[1]
for feed, taken in (("https://api.github.com/repos/o/r", True), (own + "/f", True), ("http://localhost:8099/feed", True),
                    ("http://feed.example/f", False), ("http://127.0.0.1.feed.example/f", False),
                    ("http://127.0.0.1@feed.example/f", False), ("HTTP://feed.example/f", False),
                    ("ftp://feed.example/f", False), ("file:///etc/hostname", False), ("//feed.example/f", False)):
    with open(address, "w") as f:
        json.dump({"feed": feed}, f)
    check("address %s" % feed.replace(own, "http://127.0.0.1:PORT"), {"taken": uh.read_feed(address) != ""}, {"taken": taken})
with open(address, "w") as f:
    json.dump({"feed": "http://feed.example/f"}, f)
check("a plain address elsewhere installs nothing", req(name, sha), {"error": "there is no update address"})
with open(address, "w") as f:
    json.dump({"feed": own + "/away"}, f)
check("a redirect to a plain address elsewhere", req(name, sha), {"error": "a redirect to plain http"})
with open(address, "w") as f:
    json.dump({"feed": own + "/busy"}, f)
check("an address that has been asked too often", req(name, sha), {"limited": True})
with open(address, "w") as f:
    json.dump({"feed": "http://127.0.0.1:9/f"}, f)
check("an address where nothing answers", req(name, sha), {"error": "Connection refused"})
with open(address, "w") as f:
    json.dump({"feed": own + "/cut"}, f)
check("an answer that breaks off", req(name, sha), {"stalled": True})
os.unlink(address)
check("no address", req(name, sha), {"error": "there is no update address"})


def ask(sock, line):
    """A request over the helper's socket, and its answer, or nothing when
    the helper has ended."""
    try:
        with socket.socket(socket.AF_UNIX) as c:
            c.settimeout(10)
            c.connect(sock)
            c.sendall(line + b"\n")
            return json.loads(c.recv(4096) or b"{}")
    except OSError:
        return {}


if os.geteuid() == 0:
    sock = os.path.join(work, "helper.sock")
    threading.Thread(target=uh.serve, args=(h, sock, 0, 0), daemon=True).start()
    while not os.path.exists(sock):
        time.sleep(0.05)
    with open(address, "w") as f:
        json.dump({"feed": own + "/f"}, f)
    record = os.path.join(feed_dir, "f", "releases", "tags", "latest-v7-dev")
    line = json.dumps({"op": "prepare", "file": name, "sha256": sha, "asset": ASSET, "pre": True, "major": 7,
                       "commit": COMMIT, "build": 1700}).encode()
    for what, text in (("a list of downloads that is a number", '{"assets": 5}'), ("a record of nothing but brackets", "[" * 100000)):
        with open(record, "w") as f:
            f.write(text)
        check(what, {"answered": "error" in ask(sock, line)}, {"answered": True})
    check("a request of nothing but brackets", {"answered": "error" in ask(sock, b"[" * 8000)}, {"answered": True})
    check("the helper answers after them", ask(sock, b'{"op": "discard"}'), {"ok": True})
    check("they leave nothing behind", {"n": len([d for d in os.listdir(state) if uh.ID.match(d)])}, {"n": 0})
srv.shutdown()

# install.sh's step that updates the parts for Wi-Fi, Bluetooth and SSH, cut
# out by its text and run with stand-ins for what it calls.
tree = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(tree, "install.sh"), encoding="utf-8") as f:
    script = f.read()
start = script.index('near=""\n')
STEP = """set -eu
has() { case " $HERE " in *" $1 "*) ;; *) return 1 ;; esac; }
apt() { echo "apt $*"; return "$STATUS"; }
say() { echo "say $*"; }
%s
echo went on
""" % script[start:script.index("\n# 2. ", start)]
APT = "apt install -y --no-install-recommends --no-remove --only-upgrade "
SAID = "say the parts for Wi-Fi, Bluetooth and SSH could not be brought up to date"


def near(here, status=0):
    """What the step does on a box with those packages when apt ends so."""
    r = subprocess.run(["sh", "-c", STEP], capture_output=True, text=True,
                       env={"PATH": os.environ["PATH"], "HERE": here, "STATUS": str(status)})
    return {"did": r.stdout.splitlines(), "exit": r.returncode}


ALL = "wpasupplicant network-manager firmware-brcm80211 bluez-firmware openssh-server"
SOME = "network-manager openssh-server"
check("an update names every part that is installed", near(ALL),
      {"did": [APT + ALL, "went on"], "exit": 0})
check("and none that is not", near("bash " + SOME), {"did": [APT + SOME, "went on"], "exit": 0})
check("with none of them apt is not called", near("bash"), {"did": ["went on"], "exit": 0})
check("the update goes on when apt fails", near(SOME, 100),
      {"did": [APT + SOME, SAID, "went on"], "exit": 0})


# Its last lines name the page's address for a system that runs alone. An
# install into a root runs on the machine that builds the image, whose name
# the image does not have.
TAIL = "say() { echo \"$*\"; }\nhostname() { echo there; }\nH=/state\n" + script[script.index("# The page itself shows the code"):]


def told(live, setup):
    r = subprocess.run(["sh", "-euc", TAIL], capture_output=True, text=True, env={"PATH": os.environ["PATH"], "live": live, "setup": setup})
    return {"address": [w.rstrip(".") for w in r.stdout.split() if w.startswith("http")], "exit": r.returncode}


check("an install names the page's address", told("yes", "yes"), {"address": ["http://there.local"], "exit": 0})
check("with the port where nothing listens on 80", told("yes", "no"), {"address": ["http://there.local:8088"], "exit": 0})
check("an install into a root names none", told("no", "yes"), {"address": [], "exit": 0})


def rules(file):
    """What a file sets, without its comments, as one line."""
    with open(os.path.join(tree, file), encoding="utf-8") as f:
        lines = [line.strip() for line in f]
    return " ".join(line for line in lines if not line.startswith(("#", "//")))


# The limits of the box's user. Each stands once, so no later line undoes it.
for file, word, rule in (
        ("padforge-embedded.service", "NoNewPrivileges", "NoNewPrivileges=yes "),
        ("padforge-embedded.service", "RestrictNamespaces", "RestrictNamespaces=yes "),
        ("padforge-embedded-polkit.rules", "set-self-linger",
         'if (subject.user === "_padforge" && '
         'action.id === "org.freedesktop.login1.set-self-linger") return polkit.Result.NO;'),
        ("70-padforge-embedded.rules", "vcio", 'KERNEL=="vcio", GROUP="root", MODE="0600"')):
    has = rules(file)
    check("%s sets %s" % (file, word), {"set": rule in has, "times": has.count(word)},
          {"set": True, "times": 1})
print("RESULT %d of %d passed" % (sum(results), len(results)))
shutil.rmtree(work, ignore_errors=True)
sys.exit(0 if all(results) else 1)
