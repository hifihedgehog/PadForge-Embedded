#!/usr/bin/python3 -I
"""The box's update helper.

The box's program runs as _padforge, which cannot install, so this helper
installs an update the program downloaded, as root. It stands where
PadForge's own update helper stands (UpdateService.cs, StartHelper): the
program hands it a verified download, the helper reports ready, and the
program's commit starts the install. It runs no program the box names
itself: it installs only a payload whose digest the update address
publishes, which it reads from the address on its own. It does so right after
the download, while the box is on its network, since an update that installs
at the next start does so before the box has a network (vouch).

Requests are one line of JSON each, and so are the answers:
  {"op": "vouch", "asset": NAME, "sha256": HEX, "pre": BOOL, "major": N,
   "commit": TEXT, "build": N, "version": TEXT}
      asks the address whether it publishes that digest for the asset, in a
      release that is the build the request names, and keeps the answer in
      vouched.json. Answers {"ok": true}, or {"mismatch": true},
      {"wrong_build": true} or {"error": TEXT} as prepare does. A new
      vouch takes the place of the one before it.
  {"op": "prepare", "file": NAME, "sha256": HEX, "asset": NAME, "pre": BOOL,
   "major": N, "commit": TEXT, "build": N, "display": TEXT, "version": TEXT}
      copies NAME out of the box's download folder, hashes the copy, checks
      the hash against the request's and against the digest the address
      publishes for the asset, unpacks it and checks the payload's folder,
      processor, installer and age. It asks the address only when vouched.json
      does not say the same already. Answers {"ok": true, "id": ID}, or
      {"mismatch": true} when a hash differs, {"wrong_build": true} when the
      release or the payload is another build than the request names, or
      {"error": TEXT}. A new prepare drops the one before it.
  {"op": "install", "id": ID}
      records the attempt in attempt.json, which the box reads when it
      starts again, and runs the payload's install.sh in a unit of its own,
      which stops the box, installs and starts it again. When install.sh
      fails, the unit starts the box again.
  {"op": "discard", "id": ID}
      drops a prepared payload.

Run with --install ID, it is that unit's program. When the power goes while
install.sh puts the new files in place, the helper runs that install again at
its next start (clean).
"""

import argparse
import errno
import fcntl
import hashlib
import http.client
import json
import os
import re
import secrets
import shutil
import socket
import stat
import struct
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request

SOCKET_PATH = "/run/padforge-embedded-update/helper.sock"
STATE_DIR = "/var/lib/padforge-embedded-update"
ADDRESS_FILE = "/etc/padforge-embedded/update.json"
DOWNLOADS = "/var/lib/padforge-embedded/updates"
PAGE_USER = "_padforge"
BOX_UNIT = "padforge-embedded.service"
# install.sh puts this one in unless it was told to leave the bootloader alone.
BOOTLOADER_UNIT = "/etc/systemd/system/padforge-embedded-bootloader.service"
INSTALL_UNIT = "padforge-embedded-install-"
SELF = "/usr/lib/padforge-embedded/update-helper"
# The mark install.sh leaves while its new files take the old ones' places.
INSTALLING = "/usr/lib/padforge-embedded/.installing"
# What install.sh makes ready beside the old version, and the lock it holds.
HALF_MADE = ("/var/lib/padforge-embedded/.program-new", "/usr/lib/padforge-embedded/.new",
             "/usr/share/padforge-embedded/web.new", "/usr/share/padforge-embedded/assets.new",
             "/usr/share/doc/padforge-embedded.new")
INSTALL_LOCK = "/run/padforge-embedded-install.lock"
# What the installed box is built from, a copy of the payload's VERSIONS.
INSTALLED = "/usr/share/doc/padforge-embedded/VERSIONS"
# The file in the state folder with the last download the address listed.
VOUCHED_NAME = "vouched.json"
MAX_TRIES = 3
MAX_REQUEST = 8192
MAX_PAYLOAD = 1 << 30
MAX_FEED = 4 << 20
FEED_TIMEOUT_S = 15

# The names the box's program takes (BoxUpdate.cs, PayloadName and Prepare):
# the payload payload.sh makes, and its file in the download folder, which
# begins with the offer's StageKey (UpdateService.cs 132-135).
PAYLOAD = re.compile(r"^padforge-embedded-([0-9a-f]{7,40})-([a-z0-9]+)\.tar\.gz$")
STAGED = re.compile(r"^[rv][0-9A-Za-z.]+-[0-9a-f]{1,12}_(padforge-embedded-[0-9a-f]{7,40}-[a-z0-9]+\.tar\.gz)$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
ID = re.compile(r"^[0-9a-f]{16}$")
# The dev feed's title, which the box's program reads the same way
# (BoxUpdate.cs, DevTitle).
DEV_TITLE = re.compile(r"^PadForge r(\d+)@([0-9a-f]{7,40})$", re.IGNORECASE)


def log(msg):
    print(msg, flush=True)


def write_all(fd, data):
    """os.write can stop short, on a full card among others."""
    view = memoryview(data)
    while view:
        view = view[os.write(fd, view):]


def not_prepared(e):
    """The answer for a file that could not be written or read."""
    if e.errno == errno.ENOSPC:
        return {"full": True}
    return {"error": "the update could not be prepared: %s" % (e.strerror or type(e).__name__)}


def no_answer(e):
    """The answer when the update address gave none. GitHub says with 403 or
    429 that this network has asked too often (docs.github.com, "Rate limits
    for the REST API"), by the rule of UpdateService.cs 529-543. An address
    that stops in the middle is PadForge's download that stopped responding.
    Any other reason goes on in the network's own words, as PadForge shows
    it."""
    if isinstance(e, urllib.error.HTTPError):
        try:
            body = e.read(MAX_FEED).decode("utf-8", "replace").lower()
        except (OSError, ValueError, http.client.HTTPException):
            body = ""
        if e.code == 429 or e.code == 403 and (
                e.headers.get("Retry-After") or e.headers.get("x-ratelimit-remaining") == "0" or "secondary rate limit" in body):
            return {"limited": True}
    cause = getattr(e, "reason", None)
    if isinstance(cause, OSError):
        e = cause
    if isinstance(e, (TimeoutError, http.client.HTTPException)):
        return {"stalled": True}
    return {"error": getattr(e, "strerror", None) or str(e) or type(e).__name__}


def write_atomic(path, text, mode):
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_CLOEXEC, mode)
    try:
        os.fchmod(fd, mode)
        write_all(fd, text.encode("utf-8"))
        os.fsync(fd)
    finally:
        os.close(fd)
    os.replace(tmp, path)


def safe_address(url):
    """Whether what an address answers can be trusted. The digest of the
    payload that root installs comes from the update address, so anyone who
    can answer in its place chooses what runs here as root. Over https only
    the address itself can. Plain http is taken from this box's own loopback
    address alone, where a test serves its feed."""
    u = urllib.parse.urlsplit(url)
    return u.scheme == "https" or (u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost"))


class SafeRedirects(urllib.request.HTTPRedirectHandler):
    """Follows a redirect as urllib does, but never to an address that
    safe_address refuses. .NET's HttpClient, with which the box's program
    reads the same address, follows none from https to http either."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not safe_address(newurl):
            raise ValueError("a redirect to plain http")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read_feed(path=ADDRESS_FILE):
    """The update address, by the box program's rule (BoxUpdate.cs,
    ReadFeed), or "" when none is set."""
    try:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
        s = doc.get("feed") if isinstance(doc, dict) else None
        if not isinstance(s, str):
            return ""
        s = s.strip().rstrip("/")
        u = urllib.parse.urlsplit(s)
        if not safe_address(s) or not u.netloc or u.query or u.fragment or "@" in u.netloc:
            return ""
        return s
    except (OSError, ValueError):
        return ""


def fetch_release(feed, pre, major):
    """The release the box's program read: the dev feed of its major version,
    or the latest release (BoxUpdate.cs, StableEndpoint and DevEndpoint)."""
    url = feed + ("/releases/tags/latest-v%d-dev" % major if pre else "/releases/latest")
    req = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "PadForge",
    })
    with urllib.request.build_opener(SafeRedirects).open(req, timeout=FEED_TIMEOUT_S) as r:
        body = r.read(MAX_FEED + 1)
    if len(body) > MAX_FEED:
        raise ValueError("the release record is too long")
    rel = json.loads(body.decode("utf-8"))
    if not isinstance(rel, dict):
        raise ValueError("the release record is not an object")
    return rel


def published_digest(rel, asset):
    for a in rel.get("assets") or []:
        if isinstance(a, dict) and a.get("name") == asset:
            d = a.get("digest")
            if isinstance(d, str) and d.lower().startswith("sha256:") and SHA256.match(d[7:].lower()):
                return d[7:].lower()
            return None
    return None


def same_build(rel, pre, build, commit, version):
    """Whether the release is the build the request names."""
    if pre:
        m = DEV_TITLE.match(rel.get("name") or "")
        if not m or int(m.group(1)) != build:
            return False
        c = m.group(2).lower()
        return not commit or c.startswith(commit.lower()) or commit.lower().startswith(c)
    tag = (rel.get("tag_name") or "").strip()
    if tag[:1] in ("v", "V"):
        tag = tag[1:]
    return not version or tag == version or tag.startswith(version + ".")


def refusal(feed, asked):
    """What the update address has against the download that `asked` names
    (Helper._asked), as an answer, or None when it lists it."""
    try:
        rel = fetch_release(feed, asked["pre"], asked["major"])
    except (OSError, ValueError, http.client.HTTPException) as e:
        return no_answer(e)
    digest = published_digest(rel, asked["asset"])
    if digest is None:
        # A newer build has taken its place since.
        return {"wrong_build": True}
    if digest != asked["sha256"]:
        return {"mismatch": True}
    if not same_build(rel, asked["pre"], asked["build"], asked["commit"], asked["version"]):
        return {"wrong_build": True}
    return None


def stamp(path):
    """The version and the number of a build as its VERSIONS file names them
    (payload.sh), or None when it does not name both."""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read(1 << 16)
    except (OSError, ValueError):
        return None
    version = re.search(r"^version (\d+)\.(\d+)\.(\d+)$", text, re.MULTILINE)
    number = re.search(r"^build r(\d+)$", text, re.MULTILINE)
    return (tuple(map(int, version.groups())), int(number.group(1))) if version and number else None


def dpkg_arch():
    return subprocess.run(["dpkg", "--print-architecture"], capture_output=True, text=True,
                          timeout=30, check=True).stdout.strip()


class Helper:
    def __init__(self, state_dir=STATE_DIR, downloads=DOWNLOADS, address_file=ADDRESS_FILE,
                 arch=dpkg_arch, starter=None, installing=INSTALLING, active=None, installed=INSTALLED):
        self.state_dir = state_dir
        self.downloads = downloads
        self.address_file = address_file
        self.arch = arch
        self.starter = starter or self._start_install
        self.installing = installing
        self.active = active or self._active
        self.installed = installed
        self.vouched = os.path.join(state_dir, VOUCHED_NAME)
        self.prepared = {}

    # Requests

    def answer(self, req):
        if not isinstance(req, dict):
            return {"error": "bad request"}
        op = req.get("op")
        if op == "vouch":
            return self.vouch(req)
        if op == "prepare":
            return self.prepare(req)
        if op == "install":
            return self.install(req.get("id"))
        if op == "discard":
            self.discard(req.get("id"))
            return {"ok": True}
        return {"error": "unknown request"}

    def _asked(self, req):
        """What a request says of its download that only the address can
        vouch for, or None when a part of it is not what it has to be."""
        asked = {"asset": req.get("asset"), "sha256": req.get("sha256"), "pre": req.get("pre") is True,
                 "major": req.get("major"), "build": req.get("build"), "commit": req.get("commit") or "",
                 "version": req.get("version") or ""}
        if not (all(isinstance(asked[k], str) for k in ("asset", "sha256", "commit", "version"))
                and isinstance(asked["major"], int) and isinstance(asked["build"], int)):
            return None
        if not PAYLOAD.match(asked["asset"]) or not SHA256.match(asked["sha256"]):
            return None
        if asked["commit"] and not re.match(r"^[0-9a-f]{7,40}$", asked["commit"]):
            return None
        return asked

    def vouch(self, req):
        asked = self._asked(req)
        if asked is None:
            return {"error": "bad request"}
        feed = read_feed(self.address_file)
        if not feed:
            return {"error": "there is no update address"}
        no = refusal(feed, asked)
        if no:
            return no
        try:
            write_atomic(self.vouched, json.dumps({"feed": feed, **asked}), 0o600)
        except OSError as e:
            return not_prepared(e)
        log("the update address lists %s" % asked["asset"])
        return {"ok": True}

    def _vouched(self, feed, asked):
        """Whether this address has listed this very download before."""
        try:
            with open(self.vouched, encoding="utf-8") as f:
                return json.load(f) == {"feed": feed, **asked}
        except (OSError, ValueError):
            return False

    def prepare(self, req):
        for k in list(self.prepared):
            self.discard(k)
        name, display, asked = req.get("file"), req.get("display") or "", self._asked(req)
        if asked is None or not isinstance(name, str) or not isinstance(display, str):
            return {"error": "bad request"}
        staged = STAGED.match(name)
        payload = PAYLOAD.match(asked["asset"])
        commit = asked["commit"]
        if not staged or staged.group(1) != asked["asset"]:
            return {"error": "bad request"}
        feed = read_feed(self.address_file)
        if not feed:
            return {"error": "there is no update address"}
        uid = secrets.token_hex(8)
        work = os.path.join(self.state_dir, uid)
        os.mkdir(work, 0o700)
        ok = False
        try:
            got = self._copy(name, os.path.join(work, "payload.tar.gz"))
            if got != asked["sha256"]:
                return {"mismatch": True}
            if not self._vouched(feed, asked):
                no = refusal(feed, asked)
                if no:
                    return no
            folder = "padforge-embedded-%s-%s" % (payload.group(1), payload.group(2))
            failure = self._unpack(os.path.join(work, "payload.tar.gz"), os.path.join(work, "payload"), folder)
            if failure:
                return failure
            if commit and not (payload.group(1).startswith(commit) or commit.startswith(payload.group(1))):
                return {"wrong_build": True}
            if self._older(os.path.join(work, "payload", folder)):
                return {"error": "the download is older than what is installed"}
            os.unlink(os.path.join(work, "payload.tar.gz"))
            record = {"id": uid, "folder": folder, "pre": asked["pre"], "build": asked["build"], "commit": commit,
                      "display": display, "version": asked["version"]}
            write_atomic(os.path.join(work, "prepared.json"), json.dumps(record), 0o600)
            self.prepared[uid] = record
            ok = True
            log("prepared %s, %s" % (uid, folder))
            return {"ok": True, "id": uid}
        except OSError as e:
            return not_prepared(e)
        finally:
            if not ok:
                shutil.rmtree(work, ignore_errors=True)

    def _older(self, payload):
        """Whether a payload has a lower number than the installed build and
        no higher version. The box's program offers no such build
        (BoxUpdate.cs, Evaluate), and one could bring back a fault that a
        later one repaired. The address can still list one, the last release
        to a box with a newer development build for example. A payload or a box
        without a number cannot be compared and passes."""
        new, old = stamp(os.path.join(payload, "VERSIONS")), stamp(self.installed)
        return new is not None and old is not None and new[0] <= old[0] and new[1] < old[1]

    def _copy(self, name, target):
        """Copies the download through the folder's own handle, refusing a
        link at either step, and returns the copy's SHA-256."""
        dfd = os.open(self.downloads, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        try:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=dfd)
        finally:
            os.close(dfd)
        h = hashlib.sha256()
        try:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or st.st_size > MAX_PAYLOAD:
                raise OSError(0, "the download is not a payload")
            out = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
            try:
                total = 0
                while True:
                    chunk = os.read(fd, 1 << 20)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_PAYLOAD:
                        raise OSError(0, "the download is not a payload")
                    h.update(chunk)
                    write_all(out, chunk)
            finally:
                os.close(out)
        finally:
            os.close(fd)
        return h.hexdigest()

    def _unpack(self, archive, dest, folder):
        os.mkdir(dest, 0o700)
        try:
            with tarfile.open(archive, "r:gz") as t:
                for m in t.getmembers():
                    top = m.name.split("/", 1)[0]
                    if top != folder:
                        return {"wrong_build": True}
                t.extractall(dest, filter="data")
        except OSError as e:
            if e.errno == errno.ENOSPC:
                raise
            return {"error": "the download is not a payload"}
        except (tarfile.TarError, EOFError):
            return {"error": "the download is not a payload"}
        root = os.path.join(dest, folder)
        installer = os.path.join(root, "install.sh")
        try:
            if not stat.S_ISREG(os.lstat(installer).st_mode):
                return {"error": "the payload has no installer"}
            with open(os.path.join(root, "arch"), encoding="utf-8") as f:
                arch = f.read().strip()
        except OSError:
            return {"error": "the payload has no installer"}
        if arch != self.arch():
            return {"error": "the update is for %s, and this device is %s" % (arch, self.arch())}
        return None

    def install(self, uid):
        rec = self.prepared.get(uid) if isinstance(uid, str) else None
        if rec is None:
            return {"error": "no such update"}
        attempt = dict(rec)
        del attempt["folder"]
        attempt["started"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
        path = os.path.join(self.state_dir, "attempt.json")
        write_atomic(path, json.dumps(attempt), 0o644)
        try:
            self.starter(uid)
        except (OSError, subprocess.SubprocessError) as e:
            # No attempt ran, so the box's next start has none to report.
            try:
                os.unlink(path)
            except OSError:
                pass
            log("the install did not start: %s" % type(e).__name__)
            return {"no_start": True}
        del self.prepared[uid]
        log("installing %s" % uid)
        return {"ok": True}

    def _start_install(self, uid):
        subprocess.run(["systemd-run", "--unit", INSTALL_UNIT + uid, "--collect", "--no-block",
                        "--description", "PadForge Embedded update install",
                        "/usr/bin/python3", "-I", SELF, "--install", uid],
                       check=True, timeout=30, capture_output=True)

    def discard(self, uid):
        if isinstance(uid, str) and uid in self.prepared:
            del self.prepared[uid]
            shutil.rmtree(os.path.join(self.state_dir, uid), ignore_errors=True)

    def _active(self, uid):
        return subprocess.run(["systemctl", "is-active", "--quiet", INSTALL_UNIT + uid + ".service"]).returncode == 0

    def clean(self):
        """At the helper's start: every prepared payload whose install is not
        running goes, since nothing can commit it any more. One whose install
        the power cut short while the new files took the old ones' places
        (install.sh, step 5) is installed again, since the program is then
        part old and part new. A cut before that left the old one whole."""
        path = os.path.join(self.state_dir, "attempt.json")
        try:
            with open(path, encoding="utf-8") as f:
                attempt = json.load(f)
        except (OSError, ValueError):
            attempt = None
        for name in os.listdir(self.state_dir):
            work = os.path.join(self.state_dir, name)
            if not ID.match(name) or not os.path.isdir(work) or os.path.islink(work) or self.active(name):
                continue
            if isinstance(attempt, dict) and attempt.get("id") == name and self._again(attempt, work, path):
                continue
            shutil.rmtree(work, ignore_errors=True)

    def clean_half_made(self, folders=HALF_MADE, lock=INSTALL_LOCK):
        """At the helper's start: what an install that a cut ended had made
        ready goes, since it takes as much room as the program and the next
        download needs that room. It stays while an install runs. rmtree
        follows no link, so the box's user can lead it nowhere else."""
        try:
            with open(lock, "w", encoding="utf-8") as f:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                for folder in folders:
                    shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            pass

    def _again(self, attempt, work, path):
        tries = attempt.get("tries", 1)
        if "result" in attempt or not isinstance(tries, int) or tries >= MAX_TRIES \
                or not os.path.exists(self.installing) or not os.path.exists(os.path.join(work, "prepared.json")):
            return False
        attempt["tries"] = tries + 1
        try:
            write_atomic(path, json.dumps(attempt), 0o644)
            self.starter(attempt["id"])
        except (OSError, subprocess.SubprocessError) as e:
            log("the install that was cut short did not start again: %s" % type(e).__name__)
            return False
        log("installing %s again, since it was cut short" % attempt["id"])
        return True


def run_install(uid, state_dir=STATE_DIR, installing=INSTALLING):
    """The install unit's program: install.sh from the prepared payload, its
    output in last-install.log, its result in attempt.json, and the box
    started again when install.sh failed, since install.sh may have stopped
    it (step 5). One that failed while the new files took the old ones' places
    keeps its payload and has no result, so the helper's next start tries
    again (clean). A box that was installed with --keep-bootloader has no
    bootloader unit, and an update leaves its bootloader alone too."""
    if not ID.match(uid or ""):
        return 2
    work = os.path.join(state_dir, uid)
    try:
        with open(os.path.join(work, "prepared.json"), encoding="utf-8") as f:
            rec = json.load(f)
        root = os.path.join(work, "payload", rec["folder"])
    except (OSError, ValueError, KeyError, TypeError):
        log("no prepared update %s" % uid)
        return 1
    log_path = os.path.join(state_dir, "last-install.log")
    fd = os.open(log_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    with os.fdopen(fd, "w") as out:
        keep = [] if os.path.exists(BOOTLOADER_UNIT) else ["--keep-bootloader"]
        rc = subprocess.run(["sh", os.path.join(root, "install.sh"), *keep], stdout=out, stderr=subprocess.STDOUT,
                            cwd=root, stdin=subprocess.DEVNULL).returncode
    os.sync()
    again = False
    try:
        with open(os.path.join(state_dir, "attempt.json"), encoding="utf-8") as f:
            attempt = json.load(f)
        again = rc != 0 and os.path.exists(installing) and attempt.get("id") == uid and attempt.get("tries", 1) < MAX_TRIES
        if attempt.get("id") == uid and not again:
            attempt["result"] = "installed" if rc == 0 else "failed"
            attempt["exit"] = rc
            write_atomic(os.path.join(state_dir, "attempt.json"), json.dumps(attempt), 0o644)
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    if rc != 0:
        log("install.sh exited %d, starting the box again" % rc)
        subprocess.run(["systemctl", "restart", BOX_UNIT])
    else:
        log("installed %s" % uid)
        # What the address said of a download is spent once it is installed.
        try:
            os.unlink(os.path.join(state_dir, VOUCHED_NAME))
        except OSError:
            pass
    if not again:
        shutil.rmtree(work, ignore_errors=True)
    return 0 if rc == 0 else 1


# The socket, as the setup helper serves its own (setup_helper.py)

def peer_allowed(conn, page_uid):
    creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i"))
    pid, uid, gid = struct.unpack("3i", creds)
    return uid == 0 or uid == page_uid


def serve(helper, path, page_uid, page_gid):
    try:
        os.unlink(path)
    except OSError:
        pass
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(path)
    os.chown(path, 0, page_gid)
    os.chmod(path, 0o660)
    srv.listen(4)
    while True:
        conn, _ = srv.accept()
        try:
            conn.settimeout(10)
            if not peer_allowed(conn, page_uid):
                continue
            buf = b""
            while b"\n" not in buf and len(buf) <= MAX_REQUEST:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                buf += chunk
            if len(buf) > MAX_REQUEST:
                reply = {"error": "too long"}
            else:
                try:
                    reply = helper.answer(json.loads(buf.split(b"\n", 1)[0].decode("utf-8")))
                except (ValueError, UnicodeDecodeError):
                    reply = {"error": "bad request"}
                except Exception as e:
                    # No request and no release record ends the helper,
                    # whatever is in it.
                    log("a request failed: %s" % type(e).__name__)
                    reply = {"error": "the update could not be prepared: %s" % type(e).__name__}
            conn.sendall((json.dumps(reply) + "\n").encode("utf-8"))
        except OSError:
            pass
        finally:
            conn.close()


def main(argv):
    ap = argparse.ArgumentParser(description="The box's update helper.")
    ap.add_argument("--socket", default=SOCKET_PATH)
    ap.add_argument("--install", metavar="ID")
    a = ap.parse_args(argv)
    if os.geteuid() != 0:
        log("the update helper runs as root")
        return 1
    if a.install is not None:
        return run_install(a.install)
    import pwd
    try:
        pw = pwd.getpwnam(PAGE_USER)
    except KeyError:
        log("no user " + PAGE_USER)
        return 1
    os.makedirs(STATE_DIR, mode=0o755, exist_ok=True)
    helper = Helper()
    helper.clean()
    helper.clean_half_made()
    os.makedirs(os.path.dirname(a.socket), mode=0o755, exist_ok=True)
    log("update helper started")
    serve(helper, a.socket, pw.pw_uid, pw.pw_gid)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
