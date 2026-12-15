"""Writes the box's copy of PadForge's controller database baseline.

Usage: python -I -B baseline.py PF_ROOT OUT_DIR

PadForge's baseline (PadForge.App/gamecontrollerdb_baseline.txt) says what
the Windows build of the SDL fork carries of the community controller
database. A K line says the fork carries the community's row for a
controller ID. The fork includes those rows in its DirectInput section alone
(the SDL fork's src/joystick/SDL_gamepad_db.h at a322fcfced, whose #include
of SDL_gamepad_db_community.h at line 358 stands inside the
#ifdef SDL_JOYSTICK_DINPUT block of lines 38-359), so the box's build, made
from the same commit for Linux, carries none of them. The box's copy reads each K line
as N, left out for another reason, and copies every other line unchanged,
so the card's From line never names the community's file for a mapping the
box's SDL did not take from it (ControllerDatabaseSource.cs, Of).

The copy goes to OUT_DIR/gamecontrollerdb_baseline.txt, which
BoxModel.csproj embeds under PadForge's resource name. Run it after
extract.py and lines.py.
"""
import os
import sys

pf_root, out_dir = sys.argv[1:3]
source = os.path.join(pf_root, "PadForge.App", "gamecontrollerdb_baseline.txt")
with open(source, encoding="utf-8", newline="") as f:
    lines = f.read().split("\n")

head = ("format 1", "fork ", "pin ", "sha256 ", "windows-rows ", "sdl-windows-rows ")
seen = {h: False for h in head}
kept = 0
out = [
    "# The box's copy (tools/box/model/baseline.py): the SDL fork",
    "# includes the community's rows in its DirectInput section alone, which a",
    "# Linux build leaves out, so each K line of PadForge's file reads N here.",
]
for line in lines:
    bare = line.rstrip("\r")
    for h in head:
        if bare.startswith(h):
            seen[h] = True
    if bare.startswith("K "):
        line = "N " + line[2:]
        kept += 1
    out.append(line)
missing = [h.strip() for h, s in seen.items() if not s]
if missing:
    sys.exit("baseline.py: " + source + " lacks " + ", ".join(missing))
if kept == 0:
    sys.exit("baseline.py: " + source + " holds no K line")
os.makedirs(out_dir, exist_ok=True)
with open(os.path.join(out_dir, "gamecontrollerdb_baseline.txt"), "w", encoding="utf-8", newline="") as f:
    f.write("\n".join(out))
print("gamecontrollerdb_baseline.txt:", kept, "K lines read as N")
