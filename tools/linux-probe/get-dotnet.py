"""Install a .NET SDK for linux-arm64 into ~/.dotnet from Microsoft's release metadata.
Usage: python3 get-dotnet.py SDK_VERSION
The tarball's SHA-512 is checked against the hash in the same metadata before it is unpacked.
"""
import hashlib, json, os, sys, tarfile, urllib.parse, urllib.request

INDEX = "https://builds.dotnet.microsoft.com/dotnet/release-metadata/releases-index.json"
want = sys.argv[1]
channel = ".".join(want.split(".")[:2])


def fetch_json(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.load(r)


def trusted(url):
    host = urllib.parse.urlparse(url).hostname or ""
    return url.startswith("https://") and (host == "dot.net" or host.endswith(".microsoft.com"))


index = fetch_json(INDEX)
entry = next(c for c in index["releases-index"] if c["channel-version"] == channel)
releases_url = entry["releases.json"]
assert trusted(releases_url), releases_url
meta = fetch_json(releases_url)

found = None
for rel in meta["releases"]:
    for sdk in rel.get("sdks") or [rel.get("sdk")]:
        if sdk and sdk.get("version") == want:
            found = (rel["release-version"], sdk)
            break
    if found:
        break
if not found:
    sys.exit("SDK %s is not in %s" % (want, releases_url))

release, sdk = found
f = next(x for x in sdk["files"] if x.get("rid") == "linux-arm64" and x["name"].endswith(".tar.gz"))
url, expected = f["url"], f["hash"].lower()
assert trusted(url), url
print("release %s, SDK %s, runtime %s" % (release, sdk["version"], sdk.get("runtime-version")))
print("file %s from %s" % (f["name"], urllib.parse.urlparse(url).hostname))

dest_dir = os.path.expanduser("~/dl")
os.makedirs(dest_dir, exist_ok=True)
path = os.path.join(dest_dir, f["name"])
h = hashlib.sha512()
size = 0
with urllib.request.urlopen(url, timeout=120) as r, open(path, "wb") as out:
    while True:
        chunk = r.read(1 << 20)
        if not chunk:
            break
        out.write(chunk)
        h.update(chunk)
        size += len(chunk)
print("downloaded %d bytes" % size)
if h.hexdigest() != expected:
    os.remove(path)
    sys.exit("SHA-512 mismatch, file removed")
print("SHA-512 matches the release metadata")

target = os.path.expanduser("~/.dotnet")
os.makedirs(target, exist_ok=True)
with tarfile.open(path, "r:gz") as t:
    t.extractall(target, filter="tar")
print("unpacked into %s" % target)
