"""Prints, one a line, the PadForge paths the model's build takes from a
PadForge archive: the engine, the version file its project links, the
English strings, the files closure.txt names, and the source files
extracts.txt and lines.json copy blocks from.

Usage: python -I -B sources.py MODEL_DIR
"""
import json
import os
import sys

# Plain LF lines on every system, since build.sh reads them with mapfile.
sys.stdout.reconfigure(encoding="utf-8", newline="\n")
model = sys.argv[1]
paths = ["PadForge.Engine", "SharedVersion.cs", "PadForge.App/Resources/Strings/Strings.resx"]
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
