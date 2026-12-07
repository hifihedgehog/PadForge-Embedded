"""Copies blocks of PadForge source out of files that cannot compile whole.

Usage: python -I -B extract.py PF_ROOT EXTRACTS_TXT OUT_DIR

Each line of EXTRACTS_TXT, fields split by '|':
    output name | source file | start marker | start offset | end marker
    [| end offset [| class line]]

The block runs from the start marker's line plus the start offset through
the end marker's line plus the end offset. Each marker must occur exactly
once (the end marker at or after the block's first line), so a block that
moved or changed in another PadForge commit stops the build instead of
compiling something else. The lines are copied byte for byte.

Without a class line, the output is the source file's head (its using lines
through the line that opens the namespace block) followed by the block. An
end marker of EOF takes the rest of the file, which closes the namespace
itself. Otherwise a closing brace is added.

With a class line, the block is a member of that class, and the file's head
names types the build cannot resolve. The output then declares only the
source file's namespace and the class line given, around the block, and the
block must compile with the project's implicit usings.
"""
import os
import sys

pf_root, listing, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
for name in os.listdir(out_dir):
    if name.endswith(".cs"):
        os.remove(os.path.join(out_dir, name))

with open(listing, encoding="utf-8") as f:
    entries = [l.rstrip("\n") for l in f if l.strip() and not l.lstrip().startswith("#")]

for entry in entries:
    parts = [part.strip() for part in entry.split("|")]
    if len(parts) not in (5, 6, 7):
        sys.exit(f"extracts.txt: 5 to 7 fields expected: {entry}")
    name, source, start, offset, end = parts[:5]
    end_offset = int(parts[5]) if len(parts) > 5 and parts[5] else 0
    class_line = parts[6] if len(parts) > 6 else ""
    path = os.path.join(pf_root, source)
    with open(path, encoding="utf-8-sig", newline="") as f:
        lines = f.read().split("\n")
    head_end = next(i for i, l in enumerate(lines) if l.rstrip("\r") == "{")
    hits = [i for i, l in enumerate(lines) if start in l]
    if len(hits) != 1:
        sys.exit(f"{source}: start marker found {len(hits)} times: {start}")
    first = hits[0] + int(offset)
    if end == "EOF":
        if class_line:
            sys.exit(f"{name}: a class line needs an end marker, not EOF")
        last = len(lines) - 1
    else:
        ends = [i for i, l in enumerate(lines) if end in l and i >= first]
        if len(ends) != 1:
            sys.exit(f"{source}: end marker found {len(ends)} times after the start: {end}")
        last = ends[0] + end_offset
    if last < first:
        sys.exit(f"{name}: the block ends before it starts")
    note = f"// Lines {first + 1}-{last + 1} of {source}, copied unchanged."
    block = lines[first : last + 1]
    if class_line:
        namespace = next(l.rstrip("\r") for l in lines[: head_end + 1] if l.startswith("namespace "))
        body = [note, namespace, "{", "    " + class_line, "    {"] + block + ["    }", "}"]
    elif end == "EOF":
        body = lines[: head_end + 1] + [note] + block
    else:
        body = lines[: head_end + 1] + [note] + block + ["}"]
    with open(os.path.join(out_dir, name), "w", encoding="utf-8", newline="") as f:
        f.write("\n".join(body))
    print(f"{name}: {source} lines {first + 1}-{last + 1}")
