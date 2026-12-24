"""Writes the two controller database lists the box's build embeds.

Usage: python -I -B baseline.py PF_ROOT OUT_DIR

gamecontrollerdb_baseline.txt
    PadForge's list (PadForge.App/gamecontrollerdb_baseline.txt) says what the
    Windows build of the SDL fork carries of the community controller
    database. The box's SDL is the same commit built for Linux, which reads
    other rows, so the box has a list of its own, gamecontrollerdb_baseline.linux.txt
    beside this script (linuxrows.py says how it is made). This step copies it,
    and stops when it was made for another SDL commit or another copy of the
    community's file than PadForge's list names, or when its K lines and the
    rows of ../../box-install/gamecontrollerdb-box.txt, which SDL reads as it
    starts, are not the same.

gamecontrollerdb_padforge.txt
    PadForge's own rows (the file of that name in PadForge.App), as the box
    gives them to SDL. SDL_AddGamepadMapping reads no platform field
    (src/joystick/SDL_gamepad.c 3071-3082 at a322fcfced), so a row's bindings
    are read for whatever controller its ID names, whichever system they were
    written for. OWN below says what becomes of each row, and a row it does
    not name stops the build.

BoxModel.csproj embeds both under PadForge's resource names. Run it after
lines.py, which makes OUT_DIR.
"""
import hashlib
import os
import sys

pf_root, out_dir = sys.argv[1:3]
here = os.path.dirname(os.path.abspath(__file__))

# PadForge's own rows on the box, by ID: the row for Linux, or None for a row
# the box leaves out, and why.
OWN = {
    # A DualShock 3 through DsHidMini, a driver for Windows. The row names
    # that driver's device by the checksum of its Windows name (d823), and
    # its bindings are that driver's report. On Linux the kernel's hid-sony
    # reads the controller, and SDL's Linux section maps that reading
    # (SDL_gamepad_db.h, the rows of 054c:0268 between 515 and 807).
    "0300d8234c0500006802000000000000": None,
    # The PS VR Aim, which PadForge's file gives the DualShock 4's DirectInput
    # layout. No driver of the kernel names 054c:0bb2 (drivers/hid/hid-ids.h,
    # hid-sony.c 2214-2263 and hid-playstation.c 2908-2926 in the Raspberry Pi
    # kernel), so its generic HID driver reads it: button n of a game pad is
    # key BTN_GAMEPAD + n - 1, and X, Y, Z, Rx, Ry, Rz are axes 0 to 5
    # (hid-input.c 768-808 and 891-906). SDL numbers both in that order
    # (linux/SDL_sysjoystick.c 1229-1330), which is DirectInput's order. SDL's
    # own Linux rows for a DualShock 4 under the generic driver, versions 0100
    # and 0111 of 054c:05c4 and 054c:09cc, bind it with the same fields as
    # PadForge's row binds the Aim. So the row holds on Linux as written, and
    # takes the platform's name. gamecontrollerdb-box.txt holds it too, since
    # SDL has to have it before it lists the controller.
    "030000004c050000b20b000000000000": "Linux",
}


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return f.read().replace("\r\n", "\n").split("\n")


def head(lines, path):
    """The header lines that say which SDL and which copy a list is for."""
    found = {l.split(" ")[0]: l for l in lines if l.split(" ")[0] in ("format", "fork", "pin", "sha256")}
    if len(found) != 4:
        sys.exit("baseline.py: " + path + " lacks a header line")
    return found


def rows(lines):
    return [l.strip() for l in lines if l.strip() and l.strip()[0] != "#"]


theirs = os.path.join(pf_root, "PadForge.App", "gamecontrollerdb_baseline.txt")
ours = os.path.join(here, "gamecontrollerdb_baseline.linux.txt")
listing = read(ours)
if head(read(theirs), theirs) != head(listing, ours):
    sys.exit("baseline.py: " + ours + " is for another SDL or another copy of the community's file than "
             + theirs + ". Run linuxrows.py.")

carried = {l.split(" ")[1]: l.split(" ")[2] for l in listing if l.startswith("K ")}
given = os.path.join(here, "..", "..", "box-install", "gamecontrollerdb-box.txt")
held = {}
for row in rows(read(given)):
    guid = row.split(",")[0]
    if guid in held:
        sys.exit("baseline.py: " + given + " holds two rows for " + guid)
    held[guid] = hashlib.sha256(row.encode("utf-8")).hexdigest()[:16]
if not carried or carried.keys() != held.keys():
    sys.exit("baseline.py: the K lines of " + ours + " are not the rows of " + given + ". Run linuxrows.py.")
for guid, digest in carried.items():
    if digest not in ("-", held[guid]):
        sys.exit("baseline.py: the row for " + guid + " in " + given + " is not the one " + ours + " names. Run linuxrows.py.")

own = os.path.join(pf_root, "PadForge.App", "gamecontrollerdb_padforge.txt")
boxed = ["# PadForge's own rows on the box, written by tools/box/model/baseline.py,",
         "# which says what becomes of each and why."]
left_out = 0
for row in rows(read(own)):
    guid = row.split(",")[0].lower()
    if guid not in OWN or not row.endswith(",platform:Windows,"):
        sys.exit("baseline.py: " + own + " holds a row this step does not know: " + row[:80])
    if OWN[guid] is None:
        left_out += 1
        continue
    row = row[:-len("Windows,")] + OWN[guid] + ","
    if held.get(guid) != hashlib.sha256(row.encode("utf-8")).hexdigest()[:16]:
        sys.exit("baseline.py: " + given + " lacks this row: " + row)
    boxed.append(row)

os.makedirs(out_dir, exist_ok=True)
for name, text in (("gamecontrollerdb_baseline.txt", listing), ("gamecontrollerdb_padforge.txt", boxed + [""])):
    with open(os.path.join(out_dir, name), "w", encoding="utf-8", newline="") as f:
        f.write("\n".join(text))
print("gamecontrollerdb_baseline.txt:", len(carried), "rows of the box's file. gamecontrollerdb_padforge.txt:",
      len(boxed) - 2, "of PadForge's own rows,", left_out, "left out")
