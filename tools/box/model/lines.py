"""Copies blocks of PadForge source by line range, out of files that cannot
compile whole.

Usage: python -I -B lines.py PF_ROOT PF_COMMIT LINES_JSON OUT_DIR
       python -I -B lines.py --stamp PF_ROOT LINES_JSON NAME...

Each entry of LINES_JSON names the output file, the PadForge source file and
the block's first and last lines. The output is the entry's prefix (the
namespace and class lines the block sits in), a line naming the source, the
block copied byte for byte, and the entry's suffix (the closing braces).

An entry may give "parts" in place of "first" and "last": a list whose items
are either a range of the source ({"first": A, "last": B}), copied byte for
byte, or text of the box's own ({"text": "..."}) that stands in for the lines
between two ranges. The ranges go in source order and do not overlap. The
note line names the ranges copied and the lines left out.

Three things stop the build when PadForge's file is not the one the entry was
written for. "sha" is the start of the SHA-256 of every line the entry copies,
so a block that moved or changed is found wherever the change is. "left" is
the same of the lines that text between two ranges stands in for, whose
change the text may have to follow. "check" gives lines that must hold given
text, which can lie outside the ranges.

When the box moves to another PadForge commit, move the line numbers first.
The two values hold for an entry whose lines only moved. For any other the
build stops: read what changed in those lines, correct the entry, and write
its values with --stamp, which takes the names of the entries read and has no
way to take them all.

The build compiles every .cs file in OUT_DIR, so start from an empty folder.
"""
import hashlib
import json
import os
import sys


def ranges_of(e):
    """The ranges of the source the entry copies."""
    return [(p["first"], p["last"]) for p in e.get("parts") or [e] if "first" in p]


def stood_in(e):
    """The ranges of lines that the entry's own text between two ranges
    stands in for."""
    out, end, text = [], None, False
    for p in e.get("parts") or [e]:
        if "first" not in p:
            text = True
            continue
        if text and end is not None and p["first"] > end + 1:
            out.append((end + 1, p["first"] - 1))
        end, text = p["last"], False
    return out


def digest(lines, ranges):
    """The first 16 digits of the SHA-256 of these lines, without the line
    ends, which a clone's settings decide."""
    text = "\n".join(line.rstrip("\r") for a, b in ranges for line in lines[a - 1:b])
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def spans(ranges):
    return " and ".join(f"{a}-{b}" for a, b in ranges)


def read(pf_root, e):
    """The source's lines, once the entry's ranges are known to fit them."""
    with open(os.path.join(pf_root, e["source"]), encoding="utf-8-sig", newline="") as f:
        lines = f.read().split("\n")
    if not ranges_of(e):
        sys.exit(f"{e['name']}: no range to copy")
    end = 0
    for first, last in ranges_of(e):
        if not 1 <= first <= last <= len(lines) or first <= end:
            sys.exit(f"{e['name']}: lines {first}-{last} are not in {e['source']} in order")
        end = last
    return lines


def values(e, lines):
    """What "sha" and "left" have to be, each with its ranges."""
    found = {"sha": ranges_of(e)}
    if stood_in(e):
        found["left"] = stood_in(e)
    return {key: (digest(lines, ranges), ranges) for key, ranges in found.items()}


def stamp(pf_root, listing, names):
    with open(listing, encoding="utf-8") as f:
        entries = json.load(f)
    unknown = set(names) - {e["name"] for e in entries}
    if unknown or not names:
        sys.exit("lines.py --stamp takes names of entries, and not " + (", ".join(sorted(unknown)) or "none"))
    for e in entries:
        if e["name"] not in names:
            continue
        found = values(e, read(pf_root, e))
        e.pop("left", None)
        e.update({key: value for key, (value, _) in found.items()})
    with open(listing, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps(entries, indent=2) + "\n")


def copy(pf_root, commit, listing, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    with open(listing, encoding="utf-8") as f:
        entries = json.load(f)
    for e in entries:
        lines = read(pf_root, e)
        for line_no, must in e.get("check", {}).items():
            if must not in lines[int(line_no) - 1]:
                sys.exit(f"{e['source']} line {line_no} does not hold {must!r}")
        for key, (value, ranges) in values(e, lines).items():
            if e.get(key) != value:
                what = "the lines it copies" if key == "sha" else "the lines its text stands in for"
                sys.exit(f"{e['name']}: {what}, {spans(ranges)} of {e['source']}, are not those it was "
                         f"written for ({key} is {value}, not {e.get(key)}). Read them, then use --stamp")
        ranges = ranges_of(e)
        gaps = [(b + 1, c - 1) for (_, b), (c, _) in zip(ranges, ranges[1:]) if c > b + 1]
        note = f"// Lines {spans(ranges)} of {e['source']} at {commit}, copied unchanged."
        if gaps:
            note += f" Lines {spans(gaps)} are left out."
        body = e["prefix"].split("\n") + [note]
        for p in e.get("parts") or [e]:
            if "first" in p:
                body += lines[p["first"] - 1:p["last"]]
            else:
                body += p["text"].split("\n")
        body += e["suffix"].split("\n")
        with open(os.path.join(out_dir, e["name"]), "w", encoding="utf-8", newline="") as f:
            f.write("\n".join(body))
        print(f"{e['name']}: {e['source']} lines {spans(ranges)}")


if __name__ == "__main__":
    if len(sys.argv) > 3 and sys.argv[1] == "--stamp":
        stamp(sys.argv[2], sys.argv[3], sys.argv[4:])
    elif len(sys.argv) == 5:
        copy(*sys.argv[1:])
    else:
        sys.exit(__doc__)
