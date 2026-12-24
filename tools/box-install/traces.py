#!/usr/bin/env python3
"""Usage: traces.py PLACE [WORDS]

Looks through what goes to strangers for traces of the machine and the work it was made with, and exits 1 when it finds
one. PLACE is a payload's folder, a payload's .tar.gz, or the folder where the root or the boot partition of an image
is mounted. Every file is read, binaries included, in ASCII and in UTF-16, and so is what a gzip, xz or zstd file and
the symbols inside a .NET assembly hold. A symbol file keeps the parts of its sources' paths apart, so those are put
together first. In an image's root the files that are as their Debian package brought them are passed over, and it
takes root to read them all.

Each finding is one line, the file, the kind and a count. The text itself is never printed, since it may be a secret.

WORDS, or the file TRACE_WORDS names, adds what is private to one machine and one project, a line for each kind: the
kind, a tab and a regular expression, matched as written. Keep that file out of the repository. TRACE_REPOS names
repositories, parted by commas, whose commits nothing may name.
"""
import collections
import glob
import hashlib
import json
import lzma
import multiprocessing
import os
import re
import socket
import struct
import subprocess
import sys
import tarfile
import zlib

# Names that a text gives as an example, and the user GitHub's own build machines run as.
EXAMPLE = rb"(?:Public|Default|name|you|bob|runner)(?![\w-])"
KINDS = {
    "a user's folder": rb"(?<![\w.])(?:[A-Za-z]:[\\/]+Users[\\/]+|/(?:c/|mnt/c/)?Users/|/home/)(?!" + EXAMPLE + rb")[\w][\w.-]*[\\/]",
    "a build folder": rb"(?<![\w.])(?:[A-Za-z]:[\\/]+(?:tmp|temp)[\\/]+\w|/(?:mnt/[a-z]|c)/(?:tmp|temp|src|GitHub)\w*/)",
    "a private key": rb"-----BEGIN [A-Z ]*PRIVATE KEY-----\s+[A-Za-z0-9+/=\s]{64}",
    "an SSH key": rb"(?:ssh-(?:rsa|ed25519|dss)|ecdsa-sha2-\w+) AAAA[A-Za-z0-9+/]{40}",
    # What bodies() gives of a symbol file, or of the symbols in an assembly, starts so.
    "symbols, which name every source": rb"\ABSJB",
}
# What others built into their own files: the kind, and the files it is theirs in.
THEIRS = [
    ("a user's folder", r"(^|/)NAudio\.(Core|Wasapi)\.dll$"),
    # The self-tests of Debian's python3-pycryptodome, which Python compiles when it is installed.
    ("a private key", r"^usr/lib/python3/dist-packages/Cryptodome/SelfTest/"),
    ("an SSH key", r"^usr/lib/python3/dist-packages/Cryptodome/SelfTest/"),
    ("symbols, which name every source", r"(^|/)(CommunityToolkit\.Mvvm|protobuf-net|protobuf-net\.Core)\.dll$"),
]
# What a Debian package makes on the image from files that are looked at themselves.
MADE = {"usr/lib/udev/hwdb.bin"}
HEX = re.compile(rb"(?<![0-9a-fA-F])[0-9a-f]{40}(?![0-9a-fA-F])")
SHORT = re.compile(rb"(?<![\w-])[0-9a-f]{7,12}(?![\w-])")
WIDE = re.compile(rb"(?:[\x20-\x7e]\x00){5,}")


def length(b, i):
    """A compressed number of the metadata format and the place after it (ECMA-335 II.23.2)."""
    if b[i] < 0x80:
        return b[i], i + 1
    if b[i] < 0xC0:
        return (b[i] & 0x3F) << 8 | b[i + 1], i + 2
    return (b[i] & 0x1F) << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3], i + 4


def documents(b):
    """The sources a portable symbol file names, one path to a line (the Document table of the Portable PDB format)."""
    at = 16 + struct.unpack_from("<I", b, 12)[0] + 2
    streams, count = {}, struct.unpack_from("<H", b, at)[0]
    at += 2
    for _ in range(count):
        offset = struct.unpack_from("<I", b, at)[0]
        end = b.index(b"\0", at + 8)
        streams[b[at + 8:end]] = offset
        at += 8 + (end - at - 8) // 4 * 4 + 4
    tables, blobs = streams[b"#~"], streams[b"#Blob"]
    valid = struct.unpack_from("<Q", b, tables + 8)[0]
    if valid & ((1 << 0x30) - 1) or not valid >> 0x30 & 1:
        return b""
    wide_blob, wide_guid = (4 if b[tables + 6] & bit else 2 for bit in (4, 2))
    at = tables + 24 + 4 * bin(valid).count("1")

    def blob(i):
        n, start = length(b, blobs + i)
        return b[start:start + n]
    out = []
    for _ in range(struct.unpack_from("<I", b, tables + 24)[0]):
        name = blob(int.from_bytes(b[at:at + wide_blob], "little"))
        at += 2 * (wide_blob + wide_guid)
        i, parts = 1, []
        while i < len(name):
            part, i = length(name, i)
            parts.append(blob(part) if part else b"")
        out.append(name[:1].strip(b"\0").join(parts))
    return b"\n".join(out)


def bodies(b):
    """A file's bytes, and what is packed in them."""
    yield b
    try:
        if b[:2] == b"\x1f\x8b":
            yield zlib.decompressobj(31).decompress(b)
        elif b[:6] == b"\xfd7zXZ\0":
            yield lzma.decompress(b)
        elif b[:4] == b"\x28\xb5\x2f\xfd":
            yield subprocess.run(["zstd", "-dcq"], input=b, capture_output=True, check=True).stdout
    except (zlib.error, lzma.LZMAError, subprocess.SubprocessError, OSError):
        yield None
    symbols = [b] if b[:4] == b"BSJB" else []
    for m in re.finditer(rb"MPDB(.{4})", b, re.S):
        try:
            x = zlib.decompressobj(-15).decompress(b[m.end():], struct.unpack("<I", m.group(1))[0])
        except zlib.error:
            continue
        if x[:4] == b"BSJB":
            symbols.append(x)
            yield x
    for x in symbols:
        try:
            yield documents(x)
        except (KeyError, ValueError, IndexError, struct.error):
            yield b""


def look(job):
    name, b, kinds, commits = job
    if isinstance(b, str):
        with open(b, "rb") as f:
            b = f.read()
    found = collections.Counter()
    for x in bodies(b):
        if x is None:
            found["a packed file that did not open"] += 1
            continue
        for y in (x, b"\n".join(m.group(0)[::2] for m in WIDE.finditer(x))):
            for kind, rx in kinds:
                n = sum(1 for _ in re.finditer(rx, y))
                if n and not any(k == kind and re.search(f, name) for k, f in THEIRS):
                    found[kind] += n
            if commits:
                found["a private commit"] += sum(m.group(0)[:7] in commits for m in HEX.finditer(y))
                if b"\0" not in b[:4096]:
                    found["a private commit"] += sum(m.group(0)[:7] in commits for m in SHORT.finditer(y))
    return name, +found


def settings(root):
    """What an image has set, beside the words of its files."""
    def read(p):
        try:
            with open(os.path.join(root, p), encoding="utf-8", errors="replace") as f:
                return f.read()
        except OSError:
            return ""

    def some(*places):
        return [os.path.relpath(p, root).replace(os.sep, "/") for q in places for p in glob.glob(os.path.join(root, q), recursive=True)
                if os.path.isfile(p) and os.path.getsize(p)]
    for p in some("etc/NetworkManager/system-connections/*", "etc/wpa_supplicant/*.conf", "etc/netplan/*", "var/lib/bluetooth/**/*",
                  "var/lib/iwd/*", "rpi-preseed.toml", "wpa_supplicant.conf", "network-config", "user-data", "firstrun.sh", "custom.toml"):
        yield p, "a saved network or first-boot setting"
    for p in some("home/*/.ssh/*", "root/.ssh/*", "etc/ssh/ssh_host_*", "var/lib/dkms/mok.*", "etc/ssl/private/*"):
        yield p, "a key of this machine"
    for p in some("home/*/.*history", "root/.*history", "var/log/**/*.log", "var/log/journal/**/*", "etc/machine-id", "var/lib/systemd/random-seed"):
        yield p, "what a machine leaves when it runs"
    if "nameserver" in read("etc/resolv.conf"):
        yield "etc/resolv.conf", "the name servers of the machine that built it"
    zone = os.path.join(root, "etc/localtime")
    if os.path.islink(zone) and os.path.islink("/etc/localtime"):
        zone, here = (os.path.realpath(z).split("zoneinfo/")[-1] for z in (zone, "/etc/localtime"))
        if zone == here and zone not in ("Etc/UTC", "UTC"):
            yield "etc/localtime", "the time zone of the machine that built it"
    for line in read("etc/shadow").splitlines():
        if line.split(":")[1:2] and line.split(":")[1].startswith("$"):
            yield "etc/shadow", "a password"
    for p in ("etc/padforge-embedded/update.json", "update.json"):  # an image's root, a payload's folder
        feed = read(p)
        if feed and not re.match(r"https://[a-z][a-z0-9.-]*\.[a-z]{2,}/", json.loads(feed).get("feed", "")):
            yield p, "an update address that is not a public https one"


def packaged(root):
    """The MD5 sums the image's Debian packages give for their files."""
    sums = collections.defaultdict(set)
    for p in glob.glob(os.path.join(root, "var/lib/dpkg/info/*.md5sums")):
        with open(p, encoding="utf-8", errors="replace") as f:
            for line in f:
                h, name = line.rstrip("\n").split("  ", 1)
                sums[name].add(h)
                sums["usr/" + name].add(h)
    return sums


def files(place):
    if os.path.isfile(place):
        with tarfile.open(place) as t:
            for m in t:
                if m.isfile():
                    yield m.name.split("/", 1)[-1], t.extractfile(m).read()
        return
    sums = packaged(place)
    for folder, _, names in os.walk(place):
        for n in names:
            p = os.path.join(folder, n)
            if os.path.islink(p) or not os.path.isfile(p):
                continue
            name = os.path.relpath(p, place).replace(os.sep, "/")
            if name in sums:
                with open(p, "rb") as f:
                    if hashlib.md5(f.read()).hexdigest() in sums[name]:
                        continue
            if sums and name in MADE:
                continue
            yield name, p


def main():
    if len(sys.argv) not in (2, 3) or not os.path.exists(sys.argv[1]):
        sys.exit(__doc__)
    place = sys.argv[1]
    words = sys.argv[2] if len(sys.argv) == 3 else os.environ.get("TRACE_WORDS")
    kinds = list(KINDS.items())
    host = socket.gethostname()
    if len(host) > 4 and host.lower() != "localhost":
        kinds.append(("this machine's name", b"(?i)(?<![A-Za-z0-9])" + re.escape(host.encode()) + b"(?![A-Za-z0-9])"))
    if words:
        with open(words, "rb") as f:
            kinds += [(k.decode(), rx) for k, rx in (line.split(b"\t", 1) for line in f.read().splitlines() if line and line[:1] != b"#")]
    commits = set()
    for r in filter(None, os.environ.get("TRACE_REPOS", "").split(",")):
        log = subprocess.run(["git", "-C", r, "log", "--all", "--format=%H"], capture_output=True, check=True).stdout
        commits |= {h[:7] for h in log.split() if re.search(rb"[a-f]", h[:7]) and re.search(rb"\d", h[:7])}
    total, seen = collections.Counter(), 0
    if os.path.isdir(place):
        for name, kind in settings(place):
            print("%s: %s" % (name, kind))
            total[kind] += 1
    with multiprocessing.Pool() as pool:
        for name, found in pool.imap_unordered(look, ((n, b, kinds, commits) for n, b in files(place)), chunksize=4):
            seen += 1
            for kind, n in sorted(found.items()):
                print("%s: %s (%d)" % (name, kind, n))
                total[kind] += 1
    print("%d files read, %d kinds looked for%s, traces in %d places%s" % (
        seen, len(kinds) + bool(commits), "" if words else ", no words of this machine's given",
        sum(total.values()), "".join("\n  %d of %s" % (n, k) for k, n in total.most_common())))
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
