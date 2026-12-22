#!/usr/bin/env python3
"""Makes a folder that a box reads as its update feed.

    python -I -B tools/box-install/padforge-feed.py PAYLOAD FEED OUT

PAYLOAD is a .tar.gz that payload.sh made. FEED is the address the box's
/etc/padforge-embedded/update.json names. The box takes plain http from
itself alone (update_helper.py, safe_address), so a test copies OUT to the
box, serves it there from its root, and names http://127.0.0.1:8099/feed.

The folder is laid out as GitHub's API answers for a repository's releases,
which is how the box reads its feed (BoxUpdate.cs, StableEndpoint and
DevEndpoint):

- feed/releases/tags/latest-v{major}-dev offers the payload on the dev
  channel. Its name is "PadForge r{build}@{commit}" from the payload's
  VERSIONS file, as the box's dev titles are (BoxUpdate.cs, DevTitle), and
  its one asset carries the payload's size, its sha256 digest and its address
  under the feed, which the box's IsTrustedDownloadUrl and the root helper's
  checks require (update_helper.py, published_digest and same_build).
- feed/releases/latest names PadForge's version at the payload's PadForge
  commit (SharedVersion.cs), so the release channel reads as up to date.
- feed/download/ holds the payload under its own name.

CORE names the folder whose pf checkout payload.sh builds from, as
payload.sh takes it (default ../core). The address is given on the
command line and written only into OUT.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import urllib.parse

NAME = re.compile(r"^padforge-embedded-([0-9a-f]{7,40})-([a-z0-9]+)\.tar\.gz$")


def fail(msg):
    sys.stderr.write("padforge-feed: " + msg + "\n")
    sys.exit(1)


def main(argv):
    if len(argv) != 4:
        fail("usage: padforge-feed.py PAYLOAD FEED OUT")
    payload, feed, out = argv[1], argv[2].rstrip("/"), argv[3]
    asset = os.path.basename(payload)
    m = NAME.match(asset)
    if not m:
        fail("the payload's name is not payload.sh's: " + asset)
    u = urllib.parse.urlsplit(feed)
    plain = u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost")
    if not (u.scheme == "https" or plain) or not u.netloc or u.query or u.fragment or "@" in u.netloc:
        fail("the feed is neither an https address nor http on the box itself")

    # The payload's own stamp (payload.sh, VERSIONS).
    folder = asset[:-len(".tar.gz")]
    with tarfile.open(payload, "r:gz") as t:
        member = t.getmember(folder + "/VERSIONS")
        stamp = t.extractfile(member).read().decode("ascii")
    fields = dict(line.split(" ", 1) for line in stamp.splitlines() if " " in line)
    commit, build, pf = fields.get("box", ""), fields.get("build", ""), fields.get("PadForge", "")
    if not re.fullmatch(r"[0-9a-f]{7,40}", commit) or not commit.startswith(m.group(1)[:7]):
        fail("VERSIONS names no box commit that matches the payload's name")
    if not re.fullmatch(r"r[1-9][0-9]*", build):
        fail("VERSIONS names no build")
    if not re.fullmatch(r"[0-9a-f]{7,40}", pf):
        fail("VERSIONS names no PadForge commit")

    # PadForge's version at that commit (SharedVersion.cs, AssemblyVersion).
    core = os.environ.get("CORE", "../core")
    shared = subprocess.run(["git", "-C", os.path.join(core, "pf"), "show", pf + ":SharedVersion.cs"],
                            capture_output=True, check=True).stdout.decode("utf-8-sig")
    v = re.search(r'AssemblyVersion\("(\d+)\.(\d+)\.(\d+)(?:\.\d+)?"\)', shared)
    if not v:
        fail("SharedVersion.cs names no AssemblyVersion")
    major, version = int(v.group(1)), "%s.%s.%s" % v.groups()

    h = hashlib.sha256()
    with open(payload, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    size = os.path.getsize(payload)

    root = os.path.join(out, "feed")
    if os.path.exists(root):
        shutil.rmtree(root)
    os.makedirs(os.path.join(root, "releases", "tags"))
    os.makedirs(os.path.join(root, "download"))
    shutil.copyfile(payload, os.path.join(root, "download", asset))
    dev = {
        "tag_name": "latest-v%d-dev" % major,
        "name": "PadForge %s@%s" % (build, commit),
        "draft": False,
        "html_url": "",
        "assets": [{
            "name": asset,
            "size": size,
            "digest": "sha256:" + h.hexdigest(),
            "browser_download_url": feed + "/download/" + asset,
        }],
    }
    latest = {"tag_name": "v" + version, "name": "PadForge " + version, "draft": False,
              "html_url": "", "assets": []}
    with open(os.path.join(root, "releases", "tags", "latest-v%d-dev" % major), "w") as f:
        json.dump(dev, f, indent=1)
    with open(os.path.join(root, "releases", "latest"), "w") as f:
        json.dump(latest, f, indent=1)
    print("feed for %s@%s, PadForge %s, %d bytes, sha256 %s" % (build, commit, version, size, h.hexdigest()))


if __name__ == "__main__":
    main(sys.argv)
