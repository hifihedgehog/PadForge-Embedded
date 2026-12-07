"""Copies blocks of PadForge source by line range, out of files that cannot
compile whole.

Usage: python -I -B lines.py PF_ROOT PF_COMMIT LINES_JSON OUT_DIR

Each entry of LINES_JSON names the output file, the PadForge source file, the
block's first and last lines, and lines that must hold given text, so a block
that moved in another PadForge commit stops the build instead of compiling
something else. The output is the entry's prefix (the namespace and class
lines the block sits in), a line naming the source, the block copied byte for
byte, and the entry's suffix (the closing braces).

Run it after extract.py, which deletes every .cs file in OUT_DIR first.
"""
import json
import os
import sys

pf_root, commit, listing, out_dir = sys.argv[1:5]
os.makedirs(out_dir, exist_ok=True)
with open(listing, encoding="utf-8") as f:
    entries = json.load(f)

for e in entries:
    path = os.path.join(pf_root, e["source"])
    with open(path, encoding="utf-8-sig", newline="") as f:
        lines = f.read().split("\n")
    first, last = e["first"], e["last"]
    if not 1 <= first <= last <= len(lines):
        sys.exit(f"{e['name']}: lines {first}-{last} are not in {e['source']}")
    for line_no, must in e.get("check", {}).items():
        if must not in lines[int(line_no) - 1]:
            sys.exit(f"{e['source']} line {line_no} does not hold {must!r}")
    note = f"// Lines {first}-{last} of {e['source']} at {commit}, copied unchanged."
    body = e["prefix"].split("\n") + [note] + lines[first - 1:last] + e["suffix"].split("\n")
    with open(os.path.join(out_dir, e["name"]), "w", encoding="utf-8", newline="") as f:
        f.write("\n".join(body))
    print(f"{e['name']}: {e['source']} lines {first}-{last}")
