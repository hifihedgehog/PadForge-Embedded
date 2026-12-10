"""Prints, one a line, the PadForge paths the model's build takes from a
PadForge archive: the engine, the version file its project links, the
files BoxModel.csproj embeds, the files closure.txt names, and the
source files extracts.txt and lines.json copy blocks from.

Usage: python -I -B sources.py MODEL_DIR PADFORGE_CLONE COMMIT

The clone and the commit settle the embedded files BoxModel.csproj names
by a wildcard, such as the themes (Resources/Themes/*.pftheme). A wildcard
takes the files of its own folder whose names match, as MSBuild's does,
and one that matches no file at COMMIT stops the listing, since the build
would embed nothing for it. Nothing is printed unless every path is
settled.
"""
import fnmatch
import json
import os
import subprocess
import sys
import xml.etree.ElementTree as ET

# Plain LF lines on every system, since build.sh reads them with mapfile.
sys.stdout.reconfigure(encoding="utf-8", newline="\n")
model, clone, commit = sys.argv[1], sys.argv[2], sys.argv[3]
ROOT = "$(PadForgeRoot)/"


def embedded():
    """The files BoxModel.csproj embeds from the PadForge archive, in the
    project's order."""
    found = []
    project = ET.parse(os.path.join(model, "BoxModel.csproj")).getroot()
    for item in project.iter("EmbeddedResource"):
        for part in item.get("Include", "").split(";"):
            part = part.strip()
            if not part.startswith(ROOT):
                continue
            folder, name = part[len(ROOT):].rsplit("/", 1)
            if "*" in folder or "?" in folder:
                sys.exit("sources.py: %s has a wildcard in its folder, which this list does not follow" % part)
            if "*" not in name and "?" not in name:
                found.append(folder + "/" + name)
                continue
            listed = subprocess.run(
                ["git", "-C", clone, "ls-tree", "-z", "--name-only", commit, "--", folder + "/"],
                capture_output=True, check=True).stdout.decode("utf-8").split("\0")
            matches = sorted(p for p in listed if p and fnmatch.fnmatchcase(p.rsplit("/", 1)[1], name))
            if not matches:
                sys.exit("sources.py: %s matches no file at %s" % (part, commit))
            found += matches
    return found


paths = ["PadForge.Engine", "SharedVersion.cs"] + embedded()
with open(os.path.join(model, "closure.txt"), encoding="utf-8") as f:
    paths += [l.strip() for l in f if l.strip() and not l.lstrip().startswith("#")]
with open(os.path.join(model, "extracts.txt"), encoding="utf-8") as f:
    paths += [l.split("|")[1].strip() for l in f if l.strip() and not l.lstrip().startswith("#")]
with open(os.path.join(model, "lines.json"), encoding="utf-8") as f:
    paths += [e["source"] for e in json.load(f)]
seen = set()
for p in paths:
    if p not in seen:
        seen.add(p)
        print(p)
