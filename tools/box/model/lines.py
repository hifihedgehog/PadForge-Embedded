"""Copies blocks of PadForge source by line range, out of files that cannot
compile whole.

Usage: python -I -B lines.py PF_ROOT PF_COMMIT LINES_JSON OUT_DIR

Each entry of LINES_JSON names the output file, the PadForge source file, the
block's first and last lines, and lines that must hold given text, so a block
that moved in another PadForge commit stops the build instead of compiling
something else. The output is the entry's prefix (the namespace and class
lines the block sits in), a line naming the source, the block copied byte for
byte, and the entry's suffix (the closing braces).

An entry may give "parts" in place of "first" and "last": a list whose items
are either a range of the source ({"first": A, "last": B}), copied byte for
byte, or text of the box's own ({"text": "..."}) that stands in for the lines
between two ranges. The ranges go in source order and do not overlap. The
note line names the ranges copied and the lines left out.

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
    parts = e.get("parts") or [{"first": e["first"], "last": e["last"]}]
    ranges = [(p["first"], p["last"]) for p in parts if "first" in p]
    if not ranges:
        sys.exit(f"{e['name']}: no range to copy")
    end = 0
    for first, last in ranges:
        if not 1 <= first <= last <= len(lines) or first <= end:
            sys.exit(f"{e['name']}: lines {first}-{last} are not in {e['source']} in order")
        end = last
    for line_no, must in e.get("check", {}).items():
        if must not in lines[int(line_no) - 1]:
            sys.exit(f"{e['source']} line {line_no} does not hold {must!r}")
    spans = " and ".join(f"{a}-{b}" for a, b in ranges)
    gaps = [f"{b + 1}-{c - 1}" for (_, b), (c, _) in zip(ranges, ranges[1:]) if c > b + 1]
    note = f"// Lines {spans} of {e['source']} at {commit}, copied unchanged."
    if gaps:
        note += f" Lines {' and '.join(gaps)} are left out."
    body = e["prefix"].split("\n") + [note]
    for p in parts:
        if "first" in p:
            body += lines[p["first"] - 1:p["last"]]
        else:
            body += p["text"].split("\n")
    body += e["suffix"].split("\n")
    with open(os.path.join(out_dir, e["name"]), "w", encoding="utf-8", newline="") as f:
        f.write("\n".join(body))
    print(f"{e['name']}: {e['source']} lines {spans}")
