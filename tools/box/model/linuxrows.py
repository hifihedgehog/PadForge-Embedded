"""Writes what the box's SDL carries of the community controller database.

Usage, on Linux: python3 -B linuxrows.py PF_ROOT SDL_SOURCE SDL_BUILD [--check]

PF_ROOT     PadForge's source, for its Windows list and the script that
            writes it (tools/gen_controller_database_baseline.py)
SDL_SOURCE  the SDL fork at the commit PadForge's list names
SDL_BUILD   a build of its static library for Linux, with libudev and libusb:
            cmake -S SDL_SOURCE -B SDL_BUILD -DSDL_SHARED=OFF -DSDL_STATIC=ON
            -DSDL_UNIX_CONSOLE_BUILD=ON -DSDL_HIDAPI_LIBUSB=ON

Run it at each SDL take, after PadForge's list is written, and commit both
files. --check writes nothing and fails when either differs.

On Windows the fork compiles the community rows it keeps into SDL
(src/joystick/SDL_gamepad_db.h 357, in the SDL_JOYSTICK_DINPUT section alone),
and PadForge's list says for each Windows row how that SDL reads it. A Linux
build carries SDL's own Linux section and no community row. So the box carries
the community's rows itself, in ../../box-install/gamecontrollerdb-box.txt,
which SDL reads as it starts, and gamecontrollerdb_baseline.linux.txt here is
PadForge's list for that SDL and those rows. Both come from the copy of the
community's file the fork pinned.

A row's verdict follows PadForge's script, with SDL's Linux section in the
place of its Windows one:

  S  SDL's Linux section maps the controller. SDL compares a row's bus, vendor
     and product, and sets its version aside when no row has the device's
     (SDL_gamepad.c 1724-1807), so a controller is those three. PadForge's
     script compares the vendor and product alone, since each Windows row is
     on the USB bus.
  K  the box carries the row: the fork's own rule keeps it, asked of the Linux
     build (linuxrows.c).
  O  the rule leaves the row out, and SDL maps the vendor and product in
     another section or on another bus. PadForge takes such a row from a
     download as a new one (ControllerDatabaseSection.Classify).
  N  the rule leaves the row out, or its ID is not in the form the box reads
     (ControllerDatabaseRow.Platform.cs).

The rows of gamecontrollerdb-box.txt above its marker are written by hand, for
controllers the community has no Linux row for. Each is a K line with no hash.
"""
import collections
import hashlib
import importlib
import os
import re
import subprocess
import sys
import tempfile

args = [a for a in sys.argv[1:] if a != "--check"]
check = "--check" in sys.argv[1:]
if len(args) != 3:
    sys.exit(__doc__)
pf_root, sdl, build = (os.path.abspath(a) for a in args)
here = os.path.dirname(os.path.abspath(__file__))
OUTPUT = os.path.join(here, "gamecontrollerdb_baseline.linux.txt")
ROWS = os.path.join(here, "..", "..", "box-install", "gamecontrollerdb-box.txt")
MARKER = "# The community's rows for Linux, written by linuxrows.py. Do not edit below."

sys.path.insert(0, os.path.join(pf_root, "tools"))
gen = importlib.import_module("gen_controller_database_baseline")

FIELD = "platform:Linux"
SECTION = "#if defined(SDL_JOYSTICK_LINUX) || defined(SDL_PLATFORM_OPENBSD)"
# The ID of a Linux row the box reads: any bus of SDL's standard form, no name
# checksum, a vendor, a product, any version and no driver mark
# (SDL_joystick.c 4051-4112, linux/SDL_sysjoystick.c 345).
FORM = re.compile(r"^[01][0-9a-f]000000([0-9a-f]{4})0000([0-9a-f]{4})0000[0-9a-f]{4}0000$")

# A row this repository cannot hold: its spelling check stops at a word of the
# pad's own name, 0f30:0111's, and a row is carried as written or not at all.
# It is an O line, so a download brings it.
NOT_HELD = {"03000000300f00001101000010010000"}

# PadForge's list names the fork commit and the pinned copy.
head = {}
with open(os.path.join(pf_root, "PadForge.App", "gamecontrollerdb_baseline.txt"), encoding="utf-8") as f:
    for line in f.read().splitlines():
        if line and line[0] not in "#KSON":
            head[line.split(" ")[0]] = line.split(" ", 1)[1]
commit = subprocess.run(["git", "--no-optional-locks", "-C", sdl, "rev-parse", "HEAD"], capture_output=True,
                        text=True, check=True).stdout.strip()
if commit != head["fork"]:
    sys.exit("%s is at %s and PadForge's list is for %s" % (sdl, commit, head["fork"]))
with open(os.path.join(sdl, gen.PINNED), "rb") as f:
    pinned = f.read()
if hashlib.sha256(pinned).hexdigest() != head["sha256"]:
    sys.exit("%s is not the copy PadForge's list names" % gen.PINNED)

rows = [r for r in pinned.decode("utf-8").split("\n") if r and r[0] != "#" and FIELD in r.split(",")]

# SDL's own rows: its Linux section by bus, vendor and product, and every
# section by vendor and product.
with open(os.path.join(sdl, gen.SDL_ROWS), encoding="utf-8") as f:
    header = f.read()
lines = header.split("\n")
starts = [n for n, l in enumerate(lines, 1) if l.strip() == SECTION]
if len(starts) != 1:
    sys.exit("%s has %d lines that read %s" % (gen.SDL_ROWS, len(starts), SECTION))
end = next(n for n, l in enumerate(lines, 1) if n > starts[0] and l.strip() == "#endif")
for n in range(starts[0] + 1, end):
    if lines[n - 1].strip().startswith("#"):
        sys.exit("%s:%d is a preprocessor line inside the Linux section" % (gen.SDL_ROWS, n))
mapped, linux_ids, linux, sdl_rows = set(), [], set(), 0
for n, row in gen.mapping_rows(header):
    guid = row[:32].lower()
    pair = gen.vendor_product(guid)
    inside = starts[0] < n < end
    if all(pair):
        mapped.add(pair)
        if inside:
            linux.add((guid[:4],) + pair)
    if inside:
        sdl_rows += 1
        if guid not in linux_ids:
            linux_ids.append(guid)

# The fork's rule, asked of the static library.
asked = []
for row in rows:
    guid = row[:32]
    pair = gen.vendor_product(guid) if FORM.match(guid) else (0, 0)
    if all(pair):
        asked.append((row, pair))
with tempfile.TemporaryDirectory() as tmp:
    program = os.path.join(tmp, "linuxrows")
    subprocess.run(["gcc", "-O1", "-o", program, os.path.join(here, "linuxrows.c"), "-I" + os.path.join(sdl, "include"),
                    "-I" + sdl, "-I" + os.path.join(build, "include-config-release", "build_config"),
                    os.path.join(build, "libSDL3.a"), "-lm", "-lpthread", "-ldl"], check=True)
    answers = subprocess.run([program], input="".join("%04x %04x %s\n" % (p + (r.split(",")[1],)) for r, p in asked),
                             capture_output=True, text=True, check=True).stdout.split()
if len(answers) != len(asked):
    sys.exit("linuxrows.c answered %d of %d rows" % (len(answers), len(asked)))
reasons = {row[:32]: answer for (row, _), answer in zip(asked, answers)}

entries, kept, counts = {}, [], collections.Counter()
controllers = {}
for row in rows:
    guid = row[:32].lower()
    if not gen.HEX32.match(guid) or row[32] != ",":
        counts["no ID"] += 1
        continue
    if guid in entries:
        sys.exit("the pinned copy has two Linux rows for %s" % guid)
    pair = gen.vendor_product(guid) if FORM.match(guid) else (0, 0)
    if not all(pair):
        verdict, why = "N", "not in the form"
    elif (guid[:4],) + pair in linux:
        verdict, why = "S", "mapped by SDL's Linux section"
    elif guid in NOT_HELD:
        verdict, why = "O", "kept by the rule, not held here"
    elif reasons[guid] == "kept":
        verdict, why = "K", "kept"
    else:
        verdict = "O" if pair in mapped else "N"
        why = reasons[guid] + (", mapped by SDL elsewhere" if verdict == "O" else "")
    counts[why] += 1
    entries[guid] = (verdict, gen.row_hash(row))
    if all(pair):
        # The version is no part of a controller, so its rows share a verdict.
        if controllers.setdefault((guid[:4],) + pair, verdict) != verdict:
            sys.exit("the rows for %s have two verdicts" % guid)
    if verdict == "K":
        if len(row.split(",")) < 3 or not row.endswith("," + FIELD + ","):
            sys.exit("the platform is not the last field: %s" % row)
        kept.append(row)
for guid in linux_ids:
    entries.setdefault(guid, ("S", None))

with open(ROWS, encoding="utf-8", newline="") as f:
    text = f.read()
own = text.split(MARKER)[0].rstrip("\n") + "\n"
own_ids = [l[:32] for l in own.split("\n") if l and l[0] != "#"]
for guid in own_ids:
    if guid in entries or (guid[:4],) + gen.vendor_product(guid) in controllers:
        sys.exit("the community or SDL has a row for %s, which the box's own rows hold" % guid)
    entries[guid] = ("K", None)

listing = [
    "# What the box's SDL carries of the community controller database, for",
    "# PadForge's Settings, Updates, Controller Database. Written by linuxrows.py,",
    "# which says what the verdicts mean. Do not edit. Its lines are those of",
    "# PadForge's own list, and its two counts are of Linux rows here:",
    "# windows-rows, the pinned copy's, and sdl-windows-rows, SDL's own.",
    "format 1",
    "fork " + head["fork"],
    "pin " + head["pin"],
    "sha256 " + head["sha256"],
    "windows-rows %d" % len(rows),
    "sdl-windows-rows %d" % sdl_rows,
] + ["%s %s %s" % (v, g, h or "-") for g, (v, h) in sorted(entries.items())]
outputs = {
    OUTPUT: "\n".join(listing) + "\n",
    ROWS: own + "\n" + MARKER + "\n"
          + "# %d of the %d Linux rows of SDL_GameControllerDB at %s,\n" % (len(kept), len(rows), head["pin"].split(" ")[0])
          + "# as written and in its order: those for a controller SDL reads no other way.\n"
          + "\n".join(kept) + "\n",
}
print("%d Linux rows, %d in the form" % (len(rows), len(asked)))
for why, n in sorted(counts.items(), key=lambda c: -c[1]):
    print("  %4d %s" % (n, why))
print("SDL's Linux section: %d rows, %d IDs" % (sdl_rows, len(linux_ids)))
print("the box's own rows: %d" % len(own_ids))
bad = 0
for path, new in outputs.items():
    if check:
        with open(path, encoding="utf-8", newline="") as f:
            same = f.read() == new
        print(os.path.basename(path), "matches" if same else "DIFFERS")
        bad += not same
    else:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(new)
        print("wrote", os.path.basename(path))
sys.exit(1 if bad else 0)
