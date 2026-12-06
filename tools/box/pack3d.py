"""Packs six of PadForge's 3D controller models into the files the page draws
them from.

Usage: python -I -B pack3d.py MODELS_DIR OUT_DIR

MODELS_DIR is PadForge.App/3DModels from a git archive of PadForge. Six
models are read, those under CGTrader's Royalty Free license: DualShock 3, DualShock 4, DualSense, DualSense
Edge, Xbox Series and Switch 2 Pro, each in one plain colorway. Each model
is written to OUT_DIR/KEY-HASH.bin, HASH being the start of the file's
SHA-256, and OUT_DIR/index.json maps each key to its file, so a browser
never keeps a bundle from an earlier pack. The box serves both behind its
access code. The license lets a program carry the meshes and does not let
anyone hand them on as model files, so a bundle is never an OBJ: it is the parsed
geometry in one binary file, deflated and then scrambled. OUT_DIR stays
outside the repository.

A bundle is "BXS1", a 32-bit seed, and then the scrambled bytes: each
4-byte block XORed with the next value of a 32-bit xorshift generator
(13, 17, 5) started at the seed, a short tail with the low bytes of the
next value. Unscrambled, it is a zlib stream. Inflated, it is "BXM1", the
header's length as a 32-bit integer, the header as UTF-8 JSON padded to 4
bytes, and the body. All integers are little-endian. The header names the
textures (their bytes in the body as stored in PadForge), the materials,
and the parts: each part's float32 positions, normals and texture
coordinates and its uint32 triangle indices in the body, with its
material, its draw layer and what moves it.

Which file is which control is written here from the files themselves.
The pivots come from each part's own bounds: a stick turns about a point
behind its cap, and a trigger about a hinge at the top of its
bumper-side edge.
"""
import hashlib
import json
import os
import struct
import sys
import zlib
from array import array

if sys.byteorder != "little" or array("I").itemsize != 4:
    sys.exit("pack3d.py writes its arrays as this machine stores them, which must be little-endian with 4-byte ints")

# key: (model folder, colorway folder or "" for one at the root,
#       trigger travel in degrees)
MODELS = {
    "ds3": ("DS3", "", 16),
    "ds4": ("DS4", "JetBlack", 16),
    "dualsense": ("DualSense", "White", 16),
    "dualsenseedge": ("DualSenseEdge", "Edge", 16),
    "xboxseries": ("XboxSeries", "Carbon", 12),
    # ZL and ZR are short digital paddles.
    "switch2pro": ("Switch2Pro", "", 8),
}
STICK_DEGREES = 14
PRESS_MM = 1.2

# The control each part file is, by the name PadForge's layouts and the
# page's poses give it. The Switch 2 Pro files are named by the label on
# the button, so B1 is A there too.
BUTTONS = {
    "B1": "ButtonA", "B2": "ButtonB", "B3": "ButtonX", "B4": "ButtonY",
    "L1": "LeftShoulder", "R1": "RightShoulder",
    "Back": "ButtonBack", "Start": "ButtonStart", "Special": "ButtonGuide",
    "DPadUp": "DPadUp", "DPadDown": "DPadDown", "DPadLeft": "DPadLeft", "DPadRight": "DPadRight",
    "Share": "ButtonShare", "Capture": "ButtonShare", "CButton": "ButtonC",
    "GL": "LeftPaddle", "GR": "RightPaddle",
    "LeftBackButton": "LeftPaddle", "RightBackButton": "RightPaddle",
    "LeftFnButton": "LeftFunction", "RightFnButton": "RightFunction",
    "Touchpad": "TouchpadClick", "Screen": "TouchpadClick", "MuteButton": "ButtonMute",
}
# Shoulder buttons go down into the shell and back paddles forward. Every
# other button goes in from the face, along +Y.
PRESS = {
    "L1": (0, 0, -1), "R1": (0, 0, -1),
    "GL": (0, -1, 0), "GR": (0, -1, 0),
    "LeftBackButton": (0, -1, 0), "RightBackButton": (0, -1, 0),
}
STICKS = {
    "Joystick-Left-Ring": ("L", None), "LeftStickClick": ("L", "LeftThumbButton"),
    "Joystick-Right-Ring": ("R", None), "RightStickClick": ("R", "RightThumbButton"),
}
TRIGGERS = {"Shoulder-Left-Trigger": "L", "Shoulder-Right-Trigger": "R"}
# Overlay parts that ride a part whose name is not in their own.
RIDER_OF = {
    "Decal-Fn-Left": "LeftFnButton", "Decal-Fn-Right": "RightFnButton",
    "DPadUpArrow": "DPadUp", "DPadDownArrow": "DPadDown",
    "DPadLeftArrow": "DPadLeft", "DPadRightArrow": "DPadRight",
}
# Parts inside the shell, never seen.
SKIP = {"MotorLeft", "MotorRight"}
# Parts with a flat color of their own: the Switch 2 Pro's player lights,
# the first lit, and the dark fill behind its seams.
FLAT = {
    "LED1": ("lit", (1.0, 0.42, 0.17)),
    "LED2": ("led", (0.17, 0.19, 0.22)), "LED3": ("led", (0.17, 0.19, 0.22)),
    "LED4": ("led", (0.17, 0.19, 0.22)),
    "WellFill": ("seam", (0.05, 0.06, 0.07)), "InnerLiner": ("seam", (0.05, 0.06, 0.07)),
}


def parse_obj(path):
    """Positions, normals, texture coordinates and triangles of one OBJ
    file, with each distinct corner made one vertex. Faces of more than
    three corners are cut into fans. The texture's V runs down, as the
    image's rows do."""
    vs, vts, vns = [], [], []
    keys, pos, nrm, uv, tri = {}, [], [], [], []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith("v "):
                p = line.split()
                vs.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith("vt "):
                p = line.split()
                vts.append((float(p[1]), 1.0 - float(p[2]) if len(p) > 2 else 1.0))
            elif line.startswith("vn "):
                p = line.split()
                vns.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith("f "):
                corners = []
                for c in line.split()[1:]:
                    k = c.split("/")
                    vi = int(k[0])
                    ti = int(k[1]) if len(k) > 1 and k[1] else 0
                    ni = int(k[2]) if len(k) > 2 and k[2] else 0
                    # Negative indices count back from the end.
                    vi = vi - 1 if vi > 0 else len(vs) + vi
                    ti = ti - 1 if ti > 0 else (len(vts) + ti if ti < 0 else -1)
                    ni = ni - 1 if ni > 0 else (len(vns) + ni if ni < 0 else -1)
                    key = (vi, ti, ni)
                    if key not in keys:
                        keys[key] = len(pos)
                        pos.append(vs[vi])
                        uv.append(vts[ti] if ti >= 0 else (0.0, 0.0))
                        nrm.append(vns[ni] if ni >= 0 else None)
                    corners.append(keys[key])
                for i in range(1, len(corners) - 1):
                    tri.append((corners[0], corners[i], corners[i + 1]))
    if any(n is None for n in nrm):
        fill_normals(pos, nrm, tri)
    return pos, nrm, uv, tri


def fill_normals(pos, nrm, tri):
    """Area-weighted vertex normals for the vertices the file gave none."""
    acc = [[0.0, 0.0, 0.0] for _ in pos]
    for a, b, c in tri:
        ax, ay, az = pos[a]
        ux, uy, uz = pos[b][0] - ax, pos[b][1] - ay, pos[b][2] - az
        vx, vy, vz = pos[c][0] - ax, pos[c][1] - ay, pos[c][2] - az
        n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        for i in (a, b, c):
            acc[i][0] += n[0]
            acc[i][1] += n[1]
            acc[i][2] += n[2]
    for i, n in enumerate(nrm):
        if n is None:
            x, y, z = acc[i]
            d = (x * x + y * y + z * z) ** 0.5 or 1.0
            nrm[i] = (x / d, y / d, z / d)


def bounds(pos):
    lo = [min(p[i] for p in pos) for i in range(3)]
    hi = [max(p[i] for p in pos) for i in range(3)]
    return lo, hi


def textures_in(folder):
    """The folder's images by role: the decal sheet, the clear plastic's
    sheet, the Edge's stick module sheet, and the body's, which is the
    one image left."""
    found = {}
    for name in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(name)
        if ext.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        role = {"Decal": "decal", "Transparent": "clear", "StickModule": "stick"}.get(stem, "body")
        if role in found:
            sys.exit("%s: two images for the %s: %s and %s" % (folder, role, found[role], name))
        found[role] = name
    if "body" not in found:
        sys.exit("%s: no body image" % folder)
    return found


def pack(key, folder, trigger_degrees, out_dir):
    images = textures_in(folder)
    stems = sorted(os.path.splitext(n)[0] for n in os.listdir(folder) if n.lower().endswith(".obj"))
    texture_list, materials, by_material = [], [], {}

    def texture(role):
        name = images[role]
        for i, t in enumerate(texture_list):
            if t["file"] == name:
                return i
        texture_list.append({"file": name, "type": "image/png" if name.lower().endswith(".png") else "image/jpeg"})
        return len(texture_list) - 1

    def material(name, **m):
        if name not in by_material:
            by_material[name] = len(materials)
            materials.append(dict(name=name, **m))
        return by_material[name]

    body = material("body", texture=texture("body"), gloss=0.25, shine=24)
    decal = material("decal", texture=texture("decal"), blend=True) if "decal" in images else None
    if "clear" in images:
        clear = material("clear", texture=texture("clear"), blend=True, gloss=0.6, shine=40)
    else:
        # A colorway with no clear sheet draws its clear plastic from the
        # body's at 30 percent.
        clear = material("clear", texture=body_texture_index(materials, body), alpha=0.3, blend=True, gloss=0.6, shine=40)
    stick = material("stick", texture=texture("stick"), gloss=0.2, shine=16) if "stick" in images else body

    parts, blobs, offset = [], [], 0
    names = {}
    for stem in stems:
        if stem in SKIP:
            continue
        pos, nrm, uv, tri = parse_obj(os.path.join(folder, stem + ".obj"))
        if not tri:
            continue
        lo, hi = bounds(pos)
        part = {"name": stem, "bounds": [lo, hi], "layer": 0, "material": body}
        if stem in FLAT:
            kind, color = FLAT[stem]
            part["material"] = material(kind, color=list(color), gloss=0.3, shine=24)
        if stem in BUTTONS:
            part["target"] = BUTTONS[stem]
            part["press"] = list(PRESS.get(stem, (0, 1, 0)))
        if stem in STICKS:
            part["stick"], click = STICKS[stem]
            if click:
                part["target"] = click
            if stick != body:
                part["material"] = stick
        if stem in TRIGGERS:
            part["trigger"] = TRIGGERS[stem]
        if stem in ("LeftFnButton", "RightFnButton", "StickHousingL", "StickHousingR") and stick != body:
            part["material"] = stick
        # The glyphs and labels are decal art: their texture coordinates
        # address the decal sheet. Those that sit on a control ride it.
        if stem == "Decal" and decal is not None:
            part["material"], part["layer"] = decal, 1
        elif stem.startswith("Decal-") and decal is not None:
            part["material"], part["layer"] = decal, 1
            part["rides"] = RIDER_OF.get(stem, stem[len("Decal-"):])
        elif (stem.endswith("-Symbol") or stem in RIDER_OF) and decal is not None:
            part["material"], part["layer"] = decal, 1
            part["rides"] = RIDER_OF.get(stem, stem[:-len("-Symbol")])
        elif stem == "Transparent" or (stem == "MuteButton" and "clear" in images):
            part["material"], part["layer"] = clear, 2
        elif stem.startswith("Transparent-"):
            part["material"], part["layer"] = clear, 2
            part["rides"] = stem[len("Transparent-"):]
        n = len(pos)
        arrays = (
            array("f", [c for p in pos for c in p]).tobytes(),
            array("f", [c for p in nrm for c in p]).tobytes(),
            array("f", [c for p in uv for c in p]).tobytes(),
            array("I", [i for t in tri for i in t]).tobytes(),
        )
        part["vertices"] = n
        part["indices"] = 3 * len(tri)
        part["at"] = []
        for a in arrays:
            part["at"].append(offset)
            blobs.append(a)
            offset += len(a)
        names[stem] = part
        parts.append(part)

    for part in parts:
        rides = part.get("rides")
        if rides is not None and rides not in names:
            sys.exit("%s: %s rides %s, which is not a part" % (key, part["name"], rides))

    # A stick turns about a point behind its cap, on the cap's axis: the
    # cap's center moved into the shell by 0.9 of the cap's width. A
    # trigger hangs behind its bumper, its free end toward the back shell
    # (+Y), and turns about the X axis through a point a tenth of its
    # depth from the bumper side and nine tenths up its height. Of the
    # points on a grid of tenths, that one keeps all twelve triggers of the
    # six models inside their rest bounds at full pull, with the least
    # travel at the bumper-side edge. A pull turns the free end toward the
    # grips (-Z).
    pivots = {}
    for side, ring in (("L", "Joystick-Left-Ring"), ("R", "Joystick-Right-Ring")):
        if ring in names:
            lo, hi = names[ring]["bounds"]
            c = [(lo[i] + hi[i]) / 2 for i in range(3)]
            pivots["stick" + side] = [c[0], c[1] + 0.9 * (hi[0] - lo[0]), c[2]]
    for side, trig in (("L", "Shoulder-Left-Trigger"), ("R", "Shoulder-Right-Trigger")):
        if trig in names:
            lo, hi = names[trig]["bounds"]
            pivots["trigger" + side] = [(lo[0] + hi[0]) / 2, lo[1] + 0.1 * (hi[1] - lo[1]),
                                        lo[2] + 0.9 * (hi[2] - lo[2])]

    for t in texture_list:
        with open(os.path.join(folder, t["file"]), "rb") as f:
            data = f.read()
        t["at"], t["bytes"] = offset, len(data)
        del t["file"]
        blobs.append(data)
        offset += len(data)
        pad = (-offset) % 4
        blobs.append(b"\0" * pad)
        offset += pad

    lo = [min(p["bounds"][0][i] for p in parts) for i in range(3)]
    hi = [max(p["bounds"][1][i] for p in parts) for i in range(3)]
    header = {
        "key": key, "bounds": [lo, hi], "textures": texture_list, "materials": materials, "parts": parts,
        "pivots": pivots, "stickDegrees": STICK_DEGREES, "triggerDegrees": trigger_degrees, "pressMm": PRESS_MM,
    }
    head = json.dumps(header, separators=(",", ":")).encode("utf-8")
    head += b" " * ((-len(head)) % 4)
    plain = b"BXM1" + struct.pack("<I", len(head)) + head + b"".join(blobs)
    packed = zlib.compress(plain, 9)
    seed = struct.unpack("<I", os.urandom(4))[0] or 0x9E3779B9
    out = bytearray(b"BXS1" + struct.pack("<I", seed))
    out += scramble(packed, seed)
    file_name = "%s-%s.bin" % (key, hashlib.sha256(out).hexdigest()[:12])
    with open(os.path.join(out_dir, file_name), "wb") as f:
        f.write(out)

    faces = {}
    for stem in ("B1", "B2", "B3", "B4"):
        if stem in names:
            blo, bhi = names[stem]["bounds"]
            faces[BUTTONS[stem]] = "x %.1f z %.1f" % ((blo[0] + bhi[0]) / 2, (blo[2] + bhi[2]) / 2)
    print("%-14s %3d parts, %7d vertices, %7d triangles, %5.1f MB packed from %5.1f MB; faces %s; pivots %s"
          % (key, len(parts), sum(p["vertices"] for p in parts), sum(p["indices"] for p in parts) // 3,
             len(out) / 1e6, len(plain) / 1e6, faces,
             {k: [round(v, 1) for v in p] for k, p in pivots.items()}))
    return file_name


def body_texture_index(materials, body):
    return materials[body]["texture"]


def scramble(data, seed):
    """XOR with the xorshift32 stream from seed, 4 bytes a step."""
    n = len(data)
    words = n // 4
    x = seed
    stream = bytearray(4 * words + 4)
    for i in range(words + 1):
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        struct.pack_into("<I", stream, 4 * i, x)
    a = int.from_bytes(data, "little")
    b = int.from_bytes(bytes(stream[:n]), "little")
    return (a ^ b).to_bytes(n, "little")


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    models_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    files = {}
    for key, (model, colorway, trigger_degrees) in MODELS.items():
        folder = os.path.join(models_dir, model, colorway) if colorway else os.path.join(models_dir, model)
        files[key] = pack(key, folder, trigger_degrees, out_dir)
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(files, f, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
