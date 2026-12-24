"""Packs PadForge's 3D controller models into the files the page draws them
from.

Usage: python -I -B pack3d.py MODELS_DIR OUT_DIR

MODELS_DIR is PadForge.App/3DModels from a git archive of PadForge, and
PadForge.App/Models3D must sit beside it: the model classes are read from
there. Ten models are packed, under two licenses.

The DualShock 3, DualShock 4, DualSense, DualSense Edge, Xbox Series and
Switch 2 Pro come under CGTrader's Royalty Free license. The DualShock 4,
DualSense and Xbox Series are packed again in each other colorway their
classes list (Appearances, ControllerModelBase.cs 739-746), 30 more bundles,
so the page can draw the colorway a controller's page picks.

The Xbox 360, the Steam Deck, the Steam Controller (2015) and the Steam
Controller (2026) are under CC BY-NC-SA 4.0. PadForge's LICENSE credits the
first two meshes to Handheld Companion (lines 60-69), and says that PadForge
meshed the other two from the CAD files Valve published (lines 1612-1619).

Each bundle is built the way PadForge builds the model. Its constructor
(Models3D/ControllerModel*.cs, and ControllerModelBase's for every model)
is followed statement by statement: the meshes it loads, the order it puts
them in the scene, the buttons, clicks and stick quadrants it registers,
each part's material and resting material, the accent highlights, the
rider decals and which of them cover their host, the stick and trigger
pivots and travel, the touch surfaces and the model's scale. Every file
name, color, number and target name comes from the class's own line,
read here at pack time, so this file carries none of them. A class file
whose code is not the one this pack was written for stops the pack (CLASSES),
and so does a line that does not hold what the pack expects, with its number.
OBJ files are read as HelixToolkit 2.27's ObjReader reads them, which is
how PadForge reads them (ControllerModelBase.cs 1137-1138).

Each model is written to OUT_DIR/KEY-HASH.bin, HASH being the start of the
SHA-256 of the bundle before it is deflated, and OUT_DIR/index.json maps
each key to its file, so a browser never keeps a bundle whose content has
changed. OUT_DIR/appearances.json lists, for each family whose class lists
its colorways, their ids and names in the class's order and the key each
is packed under. The same input packs to the same content and the same
names. The deflated bytes, and so each file's checksum, depend on the zlib
build of the Python that packs them. CGTrader's license lets a program carry
its models and does not let anyone hand them on as model files, so a bundle
is never an OBJ: it is the parsed geometry in one binary file, deflated and
then scrambled. OUT_DIR stays outside the repository.

A bundle is "BXS1", a 32-bit seed, and then the scrambled bytes: each
4-byte block XORed with the next value of a 32-bit xorshift generator
(13, 17, 5) started at the seed, a short tail with the low bytes of the
next value. Unscrambled, it is a zlib stream. Inflated, it is "BXM1", the
header's length as a 32-bit integer, the header as UTF-8 JSON padded to 4
bytes, and the body. All integers are little-endian. The header lists the
textures (their bytes in the body as PadForge stores them), the materials,
the meshes (float32 positions, normals and texture coordinates and uint32
triangle indices in the body), the groups with their parts, and the maps and
numbers the model class sets.
"""
import hashlib
import json
import math
import os
import re
import struct
import sys
import zlib
from array import array

if sys.byteorder != "little" or array("I").itemsize != 4:
    sys.exit("pack3d.py writes its arrays as this machine stores them, which must be little-endian with 4-byte ints")

BASE = "ControllerModelBase.cs"


def f32(x):
    """A double as the nearest float, the way a C# float literal is held."""
    return struct.unpack("<f", struct.pack("<f", x))[0]


# ---------------------------------------------------------------------------
# Reading PadForge's model classes
# ---------------------------------------------------------------------------

# The code of each class file this pack follows, as the first 16 digits of the
# SHA-256 of its lines without comments, blank lines and line ends (Source).
# Some methods are ported here as a whole, and the lines the pack checks do
# not show a change inside one. When a file changed, the pack stops: compare
# the port with the change, correct it, and write the new value here.
CLASSES = {
    "ControllerModelBase.cs": "ac52694282594245",
    "ControllerModelDS3.cs": "22638f28285429dd",
    "ControllerModelDS4.cs": "2d518bf4877ebad8",
    "ControllerModelDualSense.cs": "a1c57ea26d87652a",
    "ControllerModelDualSenseEdge.cs": "0cfa0fd10c076a92",
    "ControllerModelSteamController.cs": "9c48f211a3201ff5",
    "ControllerModelSteamController2.cs": "a083ed52a727cd85",
    "ControllerModelSteamDeck.cs": "34c220705100b580",
    "ControllerModelSwitch2Pro.cs": "47efbc558cb18ba7",
    "ControllerModelXbox360.cs": "a1a32327592dc9e3",
    "ControllerModelXboxSeries.cs": "52645efa6e403433",
}


class Source:
    """One C# file of PadForge.App/Models3D, read as text."""

    def __init__(self, folder, name):
        path = os.path.join(folder, name)
        if not os.path.isfile(path):
            sys.exit("Models3D/%s is missing" % name)
        with open(path, encoding="utf-8-sig", newline="") as f:
            self.lines = f.read().split("\n")
        self.name = name
        code = [self.code(n).strip() for n in range(1, len(self.lines) + 1)]
        now = hashlib.sha256("\n".join(c for c in code if c).encode("utf-8")).hexdigest()[:16]
        if now != CLASSES.get(name):
            sys.exit("Models3D/%s is not the file this pack was written for: its code is %s, not %s. Compare "
                     "the port with this file, then write the new value into CLASSES" % (name, now, CLASSES.get(name)))

    def fail(self, n, why):
        sys.exit("Models3D/%s line %d: %s" % (self.name, n, why))

    def at(self, n, must):
        """Line n, which must hold the text must."""
        text = self.lines[n - 1].rstrip("\r") if 0 < n <= len(self.lines) else ""
        if must not in text:
            self.fail(n, "does not hold %r" % must)
        return text

    def code(self, n):
        """Line n with its comment cut off."""
        return strip_comment(self.lines[n - 1].rstrip("\r") if 0 < n <= len(self.lines) else "")

    def statements(self, first, last):
        """The statements on lines first..last, each with the line it starts
        on. Comment lines are skipped. A range that does not end on a
        statement's end stops the pack."""
        out, text, start = [], "", None
        for n in range(first, last + 1):
            line = self.code(n).strip()
            if not line:
                continue
            if start is None:
                start = n
            text = (text + " " + line).strip()
            if text.endswith(";"):
                out.append((start, re.sub(r"\s+", " ", text)))
                text, start = "", None
        if text:
            self.fail(start, "a statement runs past line %d" % last)
        return out

    def strings(self, first, last=None, must=""):
        """Every string literal on lines first..last."""
        last = last or first
        self.at(first, must)
        found = []
        for n in range(first, last + 1):
            found += [s for s in STRING.findall(self.code(n))]
        return found

    def string(self, n, must, k=0):
        found = self.strings(n, n, must)
        if len(found) <= k:
            self.fail(n, "has no string %d" % k)
        return found[k]

    def fields(self, first, last):
        """The Model3DGroup fields that lines first..last declare, each a
        part the class keeps and that starts out null. Blank lines and
        comments between them are passed over."""
        out = []
        for n in range(first, last + 1):
            text = self.code(n).strip()
            if not text:
                continue
            m = re.fullmatch(r"private readonly Model3DGroup ([\w ,]+);", text)
            if not m:
                self.fail(n, "is not a Model3DGroup field")
            out += [p.strip() for p in m.group(1).split(",")]
        return out

    def names(self, first, last, must):
        """The identifiers inside the braces of a new[] { ... } list."""
        text = " ".join(self.code(n) for n in range(first, last + 1))
        self.at(first, must)
        m = re.search(r"new\s*\[\]\s*\{([^}]*)\}", text)
        if not m:
            self.fail(first, "has no new[] { ... } list")
        return [p.strip() for p in m.group(1).split(",") if p.strip()]

    def tuples(self, first, last):
        """The ("a", "b") or (x, y) pairs on lines first..last."""
        out = []
        for n in range(first, last + 1):
            for inner in re.findall(r"\(([^()]*)\)", self.code(n)):
                parts = split_args(inner)
                if len(parts) != 2:
                    self.fail(n, "has a tuple that is not a pair")
                out.append(tuple(literal(p, self, n) for p in parts))
        return out

    def after(self, n, must, mark):
        """The value of the expression after mark on line n, up to the ';'."""
        text = self.code(n)
        self.at(n, must)
        i = text.find(mark)
        if i < 0 or ";" not in text[i:]:
            self.fail(n, "has no %r ... ;" % mark)
        return number(text[i + len(mark):text.index(";", i)], self, n)


STRING = re.compile(r'"((?:[^"\\]|\\.)*)"')


def strip_comment(line):
    """A line of C# without its // comment, strings kept."""
    out, i, quote = [], 0, False
    while i < len(line):
        c = line[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < len(line):
                out.append(line[i + 1])
                i += 1
            elif c == '"':
                quote = False
        elif c == '"':
            quote = True
            out.append(c)
        elif line.startswith("//", i):
            break
        else:
            out.append(c)
        i += 1
    return "".join(out)


def split_args(text):
    """Splits a C# argument list on its top-level commas."""
    parts, depth, cur, quote, i = [], 0, [], False, 0
    while i < len(text):
        c = text[i]
        if quote:
            cur.append(c)
            if c == "\\" and i + 1 < len(text):
                cur.append(text[i + 1])
                i += 1
            elif c == '"':
                quote = False
        elif c == '"':
            quote = True
            cur.append(c)
        elif c in "([{":
            depth += 1
            cur.append(c)
        elif c in ")]}":
            depth -= 1
            cur.append(c)
        elif c == "," and depth == 0:
            parts.append("".join(cur).strip())
            cur = []
        else:
            cur.append(c)
        i += 1
    if "".join(cur).strip():
        parts.append("".join(cur).strip())
    return parts


def top_level(text, token):
    """Where token first appears outside parentheses and strings, or -1."""
    depth, quote, i = 0, False, 0
    while i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == '"':
                quote = False
        elif c == '"':
            quote = True
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
        elif depth == 0 and text.startswith(token, i):
            return i
        i += 1
    return -1


def call_parts(text):
    """(name, args) when text is one call name(args), else None."""
    m = re.match(r"^(?:\(\w+\)\s*)?((?:new\s+)?[A-Za-z_][\w.]*)\s*\(", text)
    if not m or not text.endswith(")"):
        return None
    start = m.end() - 1
    depth, quote, i = 0, False, start
    while i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == '"':
                quote = False
        elif c == '"':
            quote = True
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                break
        i += 1
    if i != len(text) - 1:
        return None
    return m.group(1), split_args(text[start + 1:-1])


NUM_TOKEN = re.compile(r"\s*(?:(0[xX][0-9A-Fa-f]+|\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\d+(?:[eE][-+]?\d+)?)([fFdDmM]?)|(\S))")


def number(text, src=None, n=0):
    """A C# numeric expression of literals, + - * / and parentheses. A
    float literal (f suffix) keeps the float's value."""
    tokens = []
    pos = 0
    text = text.strip()
    while pos < len(text):
        m = NUM_TOKEN.match(text, pos)
        if not m:
            break
        pos = m.end()
        if m.group(1):
            body = m.group(1)
            v = float(int(body, 16)) if body[:2].lower() == "0x" else float(body)
            tokens.append(("n", f32(v) if m.group(2) in ("f", "F") else v))
        else:
            tokens.append(("o", m.group(3)))
    k = [0]

    def bad():
        msg = "%r is not a number this pack reads" % text
        if src:
            src.fail(n, msg)
        sys.exit(msg)

    def peek():
        return tokens[k[0]] if k[0] < len(tokens) else ("e", None)

    def atom():
        t = peek()
        k[0] += 1
        if t[0] == "n":
            return t[1]
        if t == ("o", "-"):
            return -atom()
        if t == ("o", "+"):
            return atom()
        if t == ("o", "("):
            v = add()
            if peek() != ("o", ")"):
                bad()
            k[0] += 1
            return v
        bad()

    def mul():
        v = atom()
        while peek() in (("o", "*"), ("o", "/")):
            op = peek()[1]
            k[0] += 1
            w = atom()
            v = v * w if op == "*" else v / w
        return v

    def add():
        v = mul()
        while peek() in (("o", "+"), ("o", "-")):
            op = peek()[1]
            k[0] += 1
            w = mul()
            v = v + w if op == "+" else v - w
        return v

    if not tokens:
        bad()
    v = add()
    if k[0] != len(tokens):
        bad()
    return v


def literal(text, src=None, n=0):
    """A string, bool or number literal."""
    text = text.strip()
    m = re.fullmatch(r'"((?:[^"\\]|\\.)*)"', text)
    if m:
        return m.group(1)
    if text in ("true", "false"):
        return text == "true"
    return number(text, src, n)


def hex_color(code, src=None, n=0):
    """"#RRGGBB" or "#AARRGGBB" as (a, r, g, b), as ColorConverter reads it."""
    m = re.fullmatch(r"#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})", code)
    if not m:
        (src.fail(n, "%r is not a color" % code) if src else sys.exit("%r is not a color" % code))
    h = m.group(1)
    if len(h) == 6:
        h = "FF" + h
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4, 6))


# ---------------------------------------------------------------------------
# WPF's 3D objects, as far as the page needs them
# ---------------------------------------------------------------------------

class Brush:
    def __init__(self, kind, color=None, image=None, opacity=1.0, key=None):
        self.kind, self.color, self.image, self.opacity, self.key = kind, color, image, opacity, key


class Diffuse:
    """A DiffuseMaterial. Color and AmbientColor stay WPF's white in
    every class this pack follows, so a bundle does not name them."""

    def __init__(self, brush):
        self.brush = brush


class Specular:
    def __init__(self, brush, power):
        self.brush, self.power = brush, power


class MatGroup:
    def __init__(self, children):
        self.children = children


# The material ObjReader gives a part whose OBJ names none it can load. A
# scene part still holding it after the constructor stops the pack: PadForge
# would draw it in the reader's own color.
OBJ_MATERIAL = Diffuse(Brush("obj"))


class Mesh:
    def __init__(self, positions, normals, uvs, indices):
        self.positions, self.normals, self.uvs, self.indices = positions, normals, uvs, indices


class Geometry:
    """A GeometryModel3D."""

    def __init__(self, mesh, material, back):
        self.mesh, self.material, self.back = mesh, material, back


class Group:
    """A Model3DGroup, named for the file it was read from."""

    def __init__(self, name):
        self.name, self.children = name, []


# ---------------------------------------------------------------------------
# OBJ files, as HelixToolkit 2.27's ObjReader reads them
# ---------------------------------------------------------------------------

def wpf_normalize3(v):
    """Vector3D.Normalize: divide by the largest component, then scale by
    one over the length."""
    m = max(abs(v[0]), abs(v[1]), abs(v[2]))
    if m == 0:
        return (math.nan, math.nan, math.nan)
    x, y, z = v[0] / m, v[1] / m, v[2] / m
    inv = 1.0 / math.sqrt(x * x + y * y + z * z)
    return (x * inv, y * inv, z * inv)


def wpf_normalize2(v):
    """Vector.Normalize, the 2D one: both steps scale by a reciprocal."""
    m = max(abs(v[0]), abs(v[1]))
    if m == 0:
        return (math.nan, math.nan)
    inv = 1.0 / m
    x, y = v[0] * inv, v[1] * inv
    inv = 1.0 / math.sqrt(x * x + y * y)
    return (x * inv, y * inv)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def flatten(points):
    """Polygon3D.Flatten: the polygon in 2D, its first point at the origin.
    The normal is GetNormal's, the first cross product of edges from point
    0 whose squared length passes 1e-10."""
    v1 = sub(points[1], points[0])
    up = None
    for i in range(2, len(points)):
        n = cross(v1, sub(points[i], points[0]))
        if dot(n, n) > 1e-10:
            up = wpf_normalize3(n)
            break
    if up is None:
        up = wpf_normalize3(cross(v1, sub(points[2], points[0])))
    up = wpf_normalize3(up)
    right = cross(up, (0.0, 0.0, 1.0) if abs(up[0]) > abs(up[2]) else (1.0, 0.0, 0.0))
    back = cross(right, up)

    def tx(p):
        return (p[0] * back[0] + p[1] * back[1] + p[2] * back[2],
                p[0] * right[0] + p[1] * right[1] + p[2] * right[2])

    ox, oy = tx(points[0])
    out = []
    for p in points:
        x, y = tx(p)
        out.append((x + -ox, y + -oy))
    return out


def is_ccw(poly):
    area = 0.0
    n = len(poly)
    p = n - 1
    for q in range(n):
        area += poly[p][0] * poly[q][1] - poly[q][0] * poly[p][1]
        p = q
    return area > 0.0


def sweep_triangulate(polygon, where):
    """SweepLinePolygonTriangulator.Triangulate for a polygon with no hole.
    The pack ports its monotone path only: a polygon with a split or merge
    vertex, which would need diagonals, stops the pack."""
    points = list(polygon)
    if points[0] == points[-1]:
        points.pop()
    count = len(points)
    did_reverse = False
    if not is_ccw(polygon):
        points.reverse()
        did_reverse = True
    if count < 3:
        return None
    if count == 3:
        return [0, 1, 2] if not did_reverse else [0, 2, 1]
    if len(set(points)) != count:
        sys.exit("%s: a face repeats a corner" % where)
    # PolygonPoint.Index is the position in the (reversed) list, Last the
    # one before and Next the one after.
    last = [(i - 1) % count for i in range(count)]
    nxt = [(i + 1) % count for i in range(count)]

    def compare(a, b):
        pa, pb = points[a], points[b]
        if pa[1] > pb[1] or (pa[1] == pb[1] and pa[0] < pb[0]):
            return -1
        if pa[1] == pb[1] and pa[0] == pb[0]:
            return 0
        return 1

    def below(a, b):
        return compare(a, b) == 1

    def above(a, b):
        return compare(a, b) == -1

    def convex(i):
        f = wpf_normalize2((points[i][0] - points[last[i]][0], points[i][1] - points[last[i]][1]))
        left = (-f[1], f[0])
        t = wpf_normalize2((points[nxt[i]][0] - points[i][0], points[nxt[i]][1] - points[i][1]))
        return left[0] * t[0] + left[1] * t[1] >= 0

    for i in range(count):
        both_below = below(last[i], i) and below(nxt[i], i)
        both_above = above(last[i], i) and above(nxt[i], i)
        if (both_below or both_above) and not convex(i):
            sys.exit("%s: a face needs the triangulator's diagonals, which the pack does not port" % where)

    import functools
    events = sorted(range(count), key=functools.cmp_to_key(compare))

    def ccw3(a, b, c):
        return is_ccw([points[a], points[b], points[c]])

    result = []
    stack = [events[0], events[1]]
    left = events[1] if nxt[events[0]] == events[1] else events[0]
    right = events[1] if last[events[0]] == events[1] else events[0]
    for i in range(2, count):
        new = events[i]
        top = stack[-1]
        if not (last[top] == new or nxt[top] == new):
            if nxt[left] == new:
                left = new
            elif last[right] == new:
                right = new
            p2 = top
            while stack:
                top = stack.pop()
                p2 = top
                if stack:
                    top = stack.pop()
                    if left == new:
                        result += [new, p2, top]
                    else:
                        result += [new, top, p2]
                if stack:
                    stack.append(top)
            stack.append(events[i - 1])
            stack.append(new)
        else:
            top = stack.pop()
            p2 = top
            if nxt[left] == new and last[right] == new:
                if last[top] == new:
                    right = new
                elif nxt[top] == new:
                    left = new
                else:
                    sys.exit("%s: triangulation error" % where)
            elif nxt[left] == new:
                left = new
            elif last[right] == new:
                right = new
            while stack:
                if right == new and ccw3(new, p2, stack[-1]):
                    top = stack.pop()
                    result += [new, p2, top]
                    p2 = top
                elif left == new and not ccw3(new, p2, stack[-1]):
                    top = stack.pop()
                    result += [new, top, p2]
                    p2 = top
                else:
                    break
            stack.append(p2)
            stack.append(new)
    if did_reverse:
        result = [count - r - 1 for r in result]
    return result


class ObjBuilder:
    """One MeshBuilder(true, true) of an ObjReader group."""

    def __init__(self):
        self.positions, self.normals, self.uvs, self.indices = [], [], [], []


def read_obj(path, where):
    """An OBJ file as ObjReader.Read builds it: a list of groups, each a list
    of meshes, in file order. Every builder becomes a part, an empty one
    included (ObjReader.cs Group.CreateModels)."""
    with open(path, "rb") as f:
        text = f.read().decode("utf-8-sig")
    lines = re.split(r"\r\n|\r|\n", text)
    points, uvs, normals = [], [], []
    groups = []
    smoothing = 1
    maps = {}

    def current():
        if not groups:
            groups.append([ObjBuilder()])
            maps.clear()
        return groups[-1][-1]

    i = 0
    while i < len(lines):
        line = lines[i].strip()
        i += 1
        while line.endswith("\\"):
            nxt = lines[i] if i < len(lines) else ""
            i += 1
            while nxt == "" and i < len(lines):
                nxt = lines[i]
                i += 1
            line = line.rstrip("\\") + nxt
        if not line or line.startswith("#"):
            continue
        sp = line.find(" ")
        key, values = (line, None) if sp < 0 else (line[:sp], line[sp + 1:])
        key = key.lower()
        if key == "v":
            f = [float(t) for t in values.strip().split(" ") if t]
            points.append((f[0], f[1], f[2]))
        elif key == "vt":
            f = [float(t) for t in values.strip().split(" ") if t]
            uvs.append((f[0], 1 - f[1]))
        elif key == "vn":
            f = [float(t) for t in values.strip().split(" ") if t]
            normals.append((f[0], f[1], f[2]))
        elif key == "g":
            groups.append([ObjBuilder()])
            maps.clear()
        elif key == "s":
            if values == "off":
                smoothing = 0
            else:
                try:
                    smoothing = int(values)
                except (TypeError, ValueError):
                    sys.exit("%s: smoothing group %r" % (where, values))
        elif key in ("usemtl", "usemap"):
            b = current()
            if b.indices:
                groups[-1].append(ObjBuilder())
                maps.clear()
        elif key == "f":
            b = current()
            m = None
            if smoothing != 0:
                m = maps.setdefault(smoothing, {})
            face = []
            for field in values.split(" "):
                if not field:
                    continue
                ff = field.split("/")
                vi = int(ff[0])
                vti = int(ff[1]) if len(ff) > 1 and ff[1] else 2147483647
                vni = int(ff[2]) if len(ff) > 2 and ff[2] else 2147483647
                if vi < 0:
                    vi = len(points) + vi + 1
                if vti < 0:
                    vti = len(uvs) + vti + 1
                if vni < 0:
                    vni = len(normals) + vni + 1
                if vi - 1 >= len(points):
                    sys.exit("%s: vertex index %d" % (where, vi))
                if vti == 2147483647:
                    b.uvs = None
                if vni == 2147483647:
                    b.normals = None
                if b.uvs is not None and vti - 1 >= len(uvs):
                    sys.exit("%s: texture index %d" % (where, vti))
                if b.normals is not None and vni - 1 >= len(normals):
                    sys.exit("%s: normal index %d" % (where, vni))
                add = True
                if m is not None:
                    k = (vi, vti, vni)
                    if k in m:
                        vix = m[k]
                        add = False
                    else:
                        vix = len(b.positions)
                        m[k] = vix
                    face.append(vix)
                else:
                    face.append(len(b.positions))
                if add:
                    b.positions.append(points[vi - 1])
                    if b.uvs is not None:
                        b.uvs.append(uvs[vti - 1])
                    if b.normals is not None:
                        b.normals.append(normals[vni - 1])
            if len(face) <= 4:
                for j in range(len(face) - 2):
                    b.indices += [face[0], face[j + 1], face[j + 2]]
            else:
                tri = sweep_triangulate(flatten([b.positions[v] for v in face]), where)
                if tri is not None:
                    b.indices += [face[t] for t in tri]
    out = []
    for g in groups:
        meshes = []
        for b in g:
            if not b.indices:
                meshes.append(Mesh([], None, None, []))
            else:
                meshes.append(Mesh(b.positions, b.normals, b.uvs, b.indices))
        out.append(meshes)
    return out


def wpf_normals(positions, indices):
    """CMILMesh3D::CalculateNormals for an indexed mesh with no normals: each
    face's unit normal, cross(V0 - V1, V0 - V2), summed at its corners and
    normalized (WpfGfx/core/api/api_mesh3d.cpp 189-263)."""
    acc = [[0.0, 0.0, 0.0] for _ in positions]
    for t in range(0, len(indices) - 2, 3):
        a, b, c = indices[t], indices[t + 1], indices[t + 2]
        n = cross(sub(positions[a], positions[b]), sub(positions[a], positions[c]))
        length = math.sqrt(dot(n, n))
        if length == 0:
            continue
        n = (n[0] / length, n[1] / length, n[2] / length)
        for v in (a, b, c):
            acc[v][0] += n[0]
            acc[v][1] += n[1]
            acc[v][2] += n[2]
    out = []
    for n in acc:
        length = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2])
        out.append((n[0] / length, n[1] / length, n[2] / length) if length else (0.0, 0.0, 0.0))
    return out


# ---------------------------------------------------------------------------
# The model, as ControllerModelBase keeps it
# ---------------------------------------------------------------------------

class TouchSurface:
    def __init__(self, center, normal, u, v, extent_u, extent_v, radius):
        self.center, self.normal, self.u, self.v = center, normal, u, v
        self.extent_u, self.extent_v, self.radius = extent_u, extent_v, radius

    @property
    def empty(self):
        return self.extent_u <= 0 or self.extent_v <= 0


EMPTY_SURFACE = TouchSurface((0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), 0.0, 0.0, 0.0)


def convex_hull(pts):
    """ConvexHull, ControllerModelBase.cs 404-428: monotone chain,
    counterclockwise, points on an edge dropped."""
    p = sorted(pts)
    if len(p) < 3:
        return p

    def turn(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    hull = []
    for seq in (p, p[::-1]):
        start = len(hull)
        for q in seq:
            while len(hull) >= start + 2 and turn(hull[-2], hull[-1], q) <= 0:
                hull.pop()
            hull.append(q)
        hull.pop()
    return hull


def min_area_rect(pts):
    """MinAreaRect, ControllerModelBase.cs 361-401."""
    hull = convex_hull(pts)
    if len(hull) < 3:
        return None
    best = None
    for i in range(len(hull)):
        ex = hull[(i + 1) % len(hull)][0] - hull[i][0]
        ey = hull[(i + 1) % len(hull)][1] - hull[i][1]
        length = math.sqrt(ex * ex + ey * ey)
        if length < 1e-9:
            continue
        inv = 1.0 / length
        ax = (ex * inv, ey * inv)
        ay = (-ax[1], ax[0])
        u0 = v0 = math.inf
        u1 = v1 = -math.inf
        for q in hull:
            u = q[0] * ax[0] + q[1] * ax[1]
            v = q[0] * ay[0] + q[1] * ay[1]
            u0, u1, v0, v1 = min(u0, u), max(u1, u), min(v0, v), max(v1, v)
        area = (u1 - u0) * (v1 - v0)
        if best is not None and area >= best[0]:
            continue
        best = (area, ax, (u1 - u0) / 2, (v1 - v0) / 2, (u0 + u1) / 2, (v0 + v1) / 2)
    return best


def measure_touch_surface(parts):
    """MeasureTouchSurface, ControllerModelBase.cs 208-355."""
    parts = [g for g in parts if g is not None]
    if not parts:
        return EMPTY_SURFACE
    tris = []
    for g in parts:
        for geo in g.children:
            pos, idx = geo.mesh.positions, geo.mesh.indices
            for i in range(0, len(idx) - 2, 3):
                tris.append((pos[idx[i]], pos[idx[i + 1]], pos[idx[i + 2]]))
    if not tris:
        return EMPTY_SURFACE

    def face_normal(t):
        n = cross(sub(t[1], t[0]), sub(t[2], t[0]))
        length = math.sqrt(dot(n, n))
        area = length / 2.0
        if length < 1e-12:
            return (0.0, 0.0, 0.0), area
        inv = 1.0 / length
        return (n[0] * inv, n[1] * inv, n[2] * inv), area

    def centroid(t):
        return ((t[0][0] + t[1][0] + t[2][0]) * (1.0 / 3.0), (t[0][1] + t[1][1] + t[2][1]) * (1.0 / 3.0),
                (t[0][2] + t[1][2] + t[2][2]) * (1.0 / 3.0))

    rough = (0.0, 0.0, 0.0)
    for t in tris:
        n, area = face_normal(t)
        if n[1] < -0.5:
            rough = (rough[0] + n[0] * area, rough[1] + n[1] * area, rough[2] + n[2] * area)
    if math.sqrt(dot(rough, rough)) < 1e-9:
        return EMPTY_SURFACE
    rough = wpf_normalize3(rough)
    front = -math.inf
    for t in tris:
        n, _ = face_normal(t)
        if dot(n, rough) <= 0.5:
            continue
        front = max(front, dot(centroid(t), rough))
    if front == -math.inf:
        return EMPTY_SURFACE
    normal = (0.0, 0.0, 0.0)
    pts = []
    for t in tris:
        n, area = face_normal(t)
        if dot(n, rough) <= 0.5:
            continue
        if dot(centroid(t), rough) < front - 5.0:
            continue
        normal = (normal[0] + n[0] * area, normal[1] + n[1] * area, normal[2] + n[2] * area)
        pts += list(t)
    if not pts or math.sqrt(dot(normal, normal)) < 1e-9:
        return EMPTY_SURFACE
    normal = wpf_normalize3(normal)
    base_u = cross((0.0, 0.0, 1.0), normal)
    if math.sqrt(dot(base_u, base_u)) < 1e-9:
        return EMPTY_SURFACE
    base_u = wpf_normalize3(base_u)
    base_v = wpf_normalize3(cross(normal, base_u))
    flat = []
    n1 = -math.inf
    for p in pts:
        flat.append((dot(p, base_u), dot(p, base_v)))
        n1 = max(n1, dot(p, normal))
    rect = min_area_rect(flat)
    if rect is None:
        return EMPTY_SURFACE
    _, d, half_u, half_v, mid_u, mid_v = rect
    radius = 0.0
    hull = convex_hull(flat)
    if len(hull) >= 3:
        hull_area = 0.0
        for i in range(len(hull)):
            a, b2 = hull[i], hull[(i + 1) % len(hull)]
            hull_area += a[0] * b2[1] - b2[0] * a[1]
        hull_area = abs(hull_area) / 2
        rect_area = half_u * 2 * half_v * 2
        if rect_area > 0 and hull_area / rect_area < 0.85:
            total = 0.0
            for q in hull:
                du = q[0] * d[0] + q[1] * d[1] - mid_u
                dv = q[0] * -d[1] + q[1] * d[0] - mid_v
                total += math.sqrt(du * du + dv * dv)
            radius = total / len(hull)
    axis_u = wpf_normalize3(tuple(base_u[i] * d[0] + base_v[i] * d[1] for i in range(3)))
    axis_v = wpf_normalize3(tuple(base_u[i] * -d[1] + base_v[i] * d[0] for i in range(3)))
    if abs(axis_u[0]) < abs(axis_v[0]):
        axis_u, axis_v = axis_v, axis_u
        half_u, half_v = half_v, half_u
        mid_u, mid_v = mid_v, mid_u
    if axis_u[0] < 0:
        axis_u = (-axis_u[0], -axis_u[1], -axis_u[2])
        mid_u = -mid_u
    if axis_v[2] < 0:
        axis_v = (-axis_v[0], -axis_v[1], -axis_v[2])
        mid_v = -mid_v
    center = tuple(axis_u[i] * mid_u + axis_v[i] * mid_v + normal[i] * n1 for i in range(3))
    return TouchSurface(center, normal, axis_u, axis_v, half_u * 2, half_v * 2, radius)


GROUP_FIELDS = ("MainBody", "LeftThumb", "LeftThumbRing", "RightThumb", "RightThumbRing",
                "LeftShoulderTrigger", "RightShoulderTrigger", "LeftMotor", "RightMotor",
                "Touchpad", "TouchpadRight")
NUMBER_FIELDS = ("JoystickRotationPointCenterLeftMillimeter", "JoystickRotationPointCenterRightMillimeter",
                 "JoystickMaxAngleDeg", "ShoulderTriggerRotationPointCenterLeftMillimeter",
                 "ShoulderTriggerRotationPointCenterRightMillimeter", "TriggerMaxAngleDeg",
                 "UpwardVisibilityRotationAxisLeft", "UpwardVisibilityRotationAxisRight",
                 "UpwardVisibilityRotationPointLeft", "UpwardVisibilityRotationPointRight")


class Model:
    """ControllerModelBase's state for one model."""

    def __init__(self, pk, model_name, resource_name=None):
        self.pk = pk
        self.name = model_name
        self.resource = resource_name or model_name
        dot_at = model_name.find(".")
        self.family = model_name[:dot_at] if dot_at > 0 else model_name
        self.f = {k: None for k in GROUP_FIELDS}
        self.n = {k: None for k in NUMBER_FIELDS}
        self.scene = []
        self.button_map = {}
        self.click_map = {}
        self.quadrant_map = {}
        self.defaults = {}
        self.highlights = {}
        self.extra_roles = []
        self.extra_wired = []
        self.riders = set()
        self.covering = set()
        self.textures = {}
        self.touch_parts = None
        self.surfaces = {}
        self.accents = []
        b = pk.base
        self.model_scale = b.after(89, "ModelScale", "=>")
        self.insets = (b.after(436, "TouchpadXInsetFrac", "=>"), b.after(437, "TouchpadZTopInsetFrac", "=>"),
                       b.after(438, "TouchpadZBottomInsetFrac", "=>"))

    # -- loading (ControllerModelBase.cs 781-788, 820-957, 1078-1143) --

    def try_load(self, filename):
        group = self.pk.load_from(self.resource, filename)
        if group is None and self.resource.lower() in self.pk.shared:
            group = self.pk.load_from(self.pk.shared[self.resource.lower()], filename)
        return group

    def load(self, filename):
        group = self.try_load(filename)
        if group is None:
            sys.exit("Embedded 3D model not found: %s/%s" % (self.name, filename))
        return group

    def try_textured(self, filename, opacity=1.0, resource=None):
        name = self.pk.find_texture(resource or self.resource, filename)
        if name is None:
            return None
        k = (name, opacity)
        if k not in self.pk.texture_cache:
            self.pk.texture_cache[k] = Diffuse(Brush("image", image=name, opacity=opacity))
        return self.pk.texture_cache[k]

    def textured(self, filename, opacity=1.0, resource=None):
        return self.try_textured(filename, opacity, resource) or Diffuse(Brush("solid", color=self.pk.fallback_gray))

    def gloss(self, material, intensity, power):
        """AddGloss, ControllerModelBase.cs 797-809."""
        if material is None:
            return None
        return MatGroup([material, Specular(Brush("solid", color=self.pk.white, opacity=intensity), power)])

    # -- registration (566-607) --

    def register_button(self, name, group):
        self.button_map.setdefault(name, []).append(group)
        self.click_map[group] = name

    def register_direction(self, group, target):
        if group is None or not target:
            return
        self.click_map[group] = target

    def register_quadrants(self, group, up, down, left, right):
        if group is None:
            return
        self.quadrant_map[group] = [up, down, left, right]

    def register_extra(self, name, group, wired):
        if name not in self.extra_roles:
            self.extra_roles.append(name)
        if wired:
            self.register_button(name, group)
            self.extra_wired.append((name, group))

    # -- materials (1017-1043) --

    def add(self, group):
        self.scene.append(group)

    def apply(self, group, material):
        for geo in group.children:
            geo.material = material
            geo.back = material

    def paint(self, group, material):
        if group is None or material is None:
            return
        self.apply(group, material)
        self.defaults[group] = material

    def paint_target(self, name, material):
        for g in self.button_map.get(name, []):
            self.paint(g, material)

    def set_first(self, group, material):
        """The SetMaterial the Switch 2 Pro and Xbox 360 classes keep: the
        first part only."""
        if group.children:
            group.children[0].material = material
            group.children[0].back = material

    def accent(self):
        """CreateAccentHighlight, 664-683: the accent, a solid brush."""
        m = Diffuse(Brush("accent"))
        self.accents.append(m)
        return m

    def draw_accent(self):
        """DrawAccentHighlights, 689-698."""
        hl = self.accent()
        for child in self.scene:
            self.highlights[child] = hl

    def ensure_highlights(self):
        """EnsureHighlightMaterials, 714-735."""
        made = []

        def fill(group):
            if group is None or group in self.highlights:
                return
            if not made:
                made.append(self.accent())
            self.highlights[group] = made[0]

        for g in list(self.click_map):
            fill(g)
        for lst in self.button_map.values():
            for g in lst:
                fill(g)
        fill(self.f["LeftThumbRing"])
        fill(self.f["RightThumbRing"])
        for g in self.scene:
            fill(g)

    def attach_rider(self, host, filename, material, covering=False):
        """AttachRiderDecal, 987-1005."""
        rider = self.try_load(filename)
        if rider is None:
            return
        for geo in rider.children:
            geo.material = material
            geo.back = material
            host.children.append(geo)
            self.riders.add(geo)
            if covering:
                self.covering.add(geo)

    def surface(self, k):
        """TouchpadSurface0 or 1, measured once on first use (188-191)."""
        if k not in self.surfaces:
            self.surfaces[k] = measure_touch_surface(self.touch_parts(k))
        return self.surfaces[k]


# ---------------------------------------------------------------------------
# Following a constructor's statements
# ---------------------------------------------------------------------------

class Run:
    """Carries out a model class's statements on a Model. Locals live in
    env, the model's group fields in model.f. Each class's own helpers
    (Mat, SetMaterial, AddCosmetic, LoadStem, AddRiderTo) are passed in."""

    def __init__(self, model, src, env=None, helpers=None, wired=None):
        self.m, self.s = model, src
        self.env = dict(env or {})
        self.helpers = helpers or {}
        self.wired = wired or {}
        self.n = 0

    def fail(self, why):
        self.s.fail(self.n, why)

    def lines(self, first, last=None, **bind):
        self.env.update(bind)
        for n, text in self.s.statements(first, last or first):
            self.n = n
            self.statement(text)

    def resolve(self, name):
        if name in self.env:
            return self.env[name]
        if name in self.m.f:
            return self.m.f[name]
        if name == "null":
            return None
        if name == "ModelName":
            return self.m.name
        self.fail("does not know %r" % name)

    def expr(self, text):
        text = text.strip()
        q = top_level(text, "??")
        if q >= 0:
            left = self.expr(text[:q])
            return left if left is not None else self.expr(text[q + 2:])
        if re.fullmatch(r'"((?:[^"\\]|\\.)*)"', text):
            return text[1:-1]
        if text in ("true", "false"):
            return text == "true"
        if text == "null":
            return None
        m = re.fullmatch(r"(\w+)\[(\d+)\]", text)
        if m:
            return self.resolve(m.group(1))[int(m.group(2))]
        if re.fullmatch(r"[A-Za-z_]\w*", text):
            return self.resolve(text)
        call = call_parts(text)
        if call:
            return self.call(call[0], call[1])
        return number(text, self.s, self.n)

    def named(self, args):
        """Positional and name: value arguments apart."""
        pos, named = [], {}
        for a in args:
            m = re.match(r"^([A-Za-z_]\w*)\s*:\s*(.+)$", a)
            if m and not a.startswith('"'):
                named[m.group(1)] = m.group(2)
            else:
                pos.append(a)
        return pos, named

    def call(self, name, args):
        m = self.m
        pos, named = self.named(args)
        if name == "ColorConverter.ConvertFromString":
            return hex_color(self.expr(pos[0]), self.s, self.n)
        if name == "Color.FromRgb":
            return (255,) + tuple(int(self.expr(a)) for a in pos)
        if name == "Color.FromArgb":
            return tuple(int(self.expr(a)) for a in pos)
        if name == "new SolidColorBrush":
            color = self.expr(pos[0])
            if not isinstance(color, tuple):
                self.fail("a brush of %r" % (color,))
            return Brush("solid", color=color)
        if name == "new DiffuseMaterial":
            brush = self.expr(pos[0])
            if not isinstance(brush, Brush):
                self.fail("a material of %r" % (brush,))
            return Diffuse(brush)
        if name == "new Vector3D":
            return tuple(float(self.expr(a)) for a in pos)
        if name in ("LoadModel", "TryLoadModel"):
            f = self.expr(pos[0])
            return m.load(f) if name == "LoadModel" else m.try_load(f)
        if name in ("LoadTexturedMaterial", "TryLoadTexturedMaterial"):
            f = self.expr(pos[0])
            opacity = float(self.expr(pos[1])) if len(pos) > 1 else 1.0
            res = self.expr(named["resourceModelName"]) if "resourceModelName" in named else None
            return m.textured(f, opacity, res) if name == "LoadTexturedMaterial" else m.try_textured(f, opacity, res)
        if name == "AddGloss":
            return m.gloss(self.expr(pos[0]), float(self.expr(pos[1])), float(self.expr(pos[2])))
        if name in self.helpers:
            return self.helpers[name](*[self.expr(a) for a in pos])
        self.fail("calls %s, which the pack does not follow" % name)

    def statement(self, text):
        m = self.m
        body = text[:-1].strip()
        g = re.fullmatch(r"(?:var|Material|byte) (\w+) = (.+)", body)
        if g:
            self.env[g.group(1)] = self.expr(g.group(2))
            if body.startswith("byte "):
                self.env[g.group(1)] = int(self.env[g.group(1)])
            return
        g = re.fullmatch(r"(\w+)\.A = (\w+)", body)
        if g:
            c = self.env[g.group(1)]
            self.env[g.group(1)] = (int(self.resolve(g.group(2))),) + tuple(c[1:])
            return
        g = re.fullmatch(r"(ClickMap|DefaultMaterials|HighlightMaterials)\[(\w+)\] = (.+)", body)
        if g:
            target = {"ClickMap": m.click_map, "DefaultMaterials": m.defaults,
                      "HighlightMaterials": m.highlights}[g.group(1)]
            target[self.resolve(g.group(2))] = self.expr(g.group(3))
            return
        g = re.fullmatch(r"(\w+) = (.+)", body)
        if g:
            name, value = g.group(1), self.expr(g.group(2))
            if name in m.n:
                m.n[name] = value
            elif name in m.f:
                m.f[name] = value
            else:
                self.fail("assigns %s, which the pack does not keep" % name)
            return
        g = re.fullmatch(r"(\w+)\.Freeze\(\)", body)
        if g:
            return
        call = call_parts(body)
        if not call:
            self.fail("has a statement the pack does not follow: %s" % text)
        name, args = call
        pos, named = self.named(args)
        if name == "model3DGroup.Children.Add":
            m.add(self.expr(pos[0]))
        elif name == "RegisterButton":
            m.register_button(self.expr(pos[0]), self.expr(pos[1]))
        elif name == "RegisterExtraButton":
            flag = pos[2]
            if flag not in self.wired:
                self.fail("wires extras by %s, which the pack does not know" % flag)
            m.register_extra(self.expr(pos[0]), self.expr(pos[1]), self.wired[flag])
        elif name == "RegisterDirection":
            m.register_direction(self.expr(pos[0]), self.expr(pos[1]))
        elif name == "RegisterQuadrants":
            m.register_quadrants(*[self.expr(a) for a in pos])
        elif name == "ApplyMaterial":
            m.apply(self.expr(pos[0]), self.expr(pos[1]))
        elif name == "Paint":
            m.paint(self.expr(pos[0]), self.expr(pos[1]))
        elif name == "PaintTarget":
            m.paint_target(self.expr(pos[0]), self.expr(pos[1]))
        elif name == "DrawAccentHighlights":
            m.draw_accent()
        elif name == "AttachRiderDecal":
            covering = named.get("covering", "false") == "true"
            m.attach_rider(self.expr(pos[0]), self.expr(pos[1]), self.expr(pos[2]), covering)
        elif name in self.helpers:
            self.helpers[name](*[self.expr(a) for a in pos])
        else:
            self.fail("calls %s, which the pack does not follow" % name)

    def has_list(self, n):
        """if (ButtonMap.TryGetValue("X", out var list) && list.Count > 0):
        binds the list and says whether the body runs."""
        text = self.s.code(n)
        g = re.search(r'ButtonMap\.TryGetValue\("(\w+)", out var (\w+)\)', text)
        if not g:
            self.s.fail(n, "is not a ButtonMap.TryGetValue test")
        lst = self.m.button_map.get(g.group(1))
        self.env[g.group(2)] = lst
        if lst is None:
            return False
        if re.search(r"&& %s\.Count > 0" % g.group(2), text):
            return len(lst) > 0
        return True

    def is_child(self, n):
        """The groups an if (child == A || child == B ...) names."""
        text = " ".join(self.s.code(k) for k in range(n, n + 2))
        names = re.findall(r"child == (\w+)", text.split(")")[0] if ")" in text else text)
        if not names:
            self.s.fail(n, "names no child == X test")
        return [self.resolve(x) for x in names]


def each_button_group(model):
    """foreach (var (target, _) in ButtonMap) ... TryGetValue: every group
    of every target, in the map's order."""
    for target in list(model.button_map):
        for grp in list(model.button_map.get(target, [])):
            yield grp


def check(src, n, must):
    src.at(n, must)


# ---------------------------------------------------------------------------
# ControllerModelBase's constructor and the ten models
# ---------------------------------------------------------------------------

def base_constructor(m):
    """ControllerModelBase.cs 491-558."""
    b = m.pk.base
    r = Run(m, b)
    r.lines(505, 511)
    for test, body in ((515, 516), (517, 518)):
        g = re.search(r"if \((\w+) != null\)", b.code(test))
        if not g:
            b.fail(test, "is not a null test")
        if r.resolve(g.group(1)) is not None:
            r.lines(body)
    check(b, 521, "foreach (var (filename, padSetting) in ButtonFileMap)")
    for filename, pad in m.pk.button_files:
        r.lines(523, filename=filename)
        if r.env["group"] is None:
            continue
        r.lines(527, 528, padSetting=pad)
        for test, body in ((530, 531), (532, 533)):
            if pad == b.string(test, "if (padSetting =="):
                r.lines(body)
    r.lines(546, 549)
    r.lines(553)
    for name in b.names(554, 555, "foreach (var part in new[]"):
        check(b, 556, "if (part != null)")
        if r.resolve(name) is not None:
            r.lines(557, part=r.resolve(name))


def touch_parts_default(m):
    """TouchParts0 and 1, ControllerModelBase.cs 182-186."""
    def parts(k):
        if k == 0:
            return [m.f["Touchpad"]] if m.f["Touchpad"] is not None else []
        one = m.f["TouchpadRight"] or m.f["Touchpad"]
        return [one] if one is not None else []
    return parts


def appearance_for(pk, family, line):
    """The appearance Create gives a family when none is picked
    (ControllerModelBase.cs 759-763)."""
    return pk.base.string(line, '"%s" => new ' % family, 1)


def validate(src, first, last, appearance):
    ids = src.strings(first, last, "")
    return appearance if appearance in ids else ids[0]


def xbox_series(pk, wired, appearance=None):
    s = pk.source("ControllerModelXboxSeries.cs")
    if appearance is None:
        appearance = appearance_for(pk, "XboxSeries", 763)
    check(s, 25, "AppearanceIds =")
    valid = validate(s, 27, 32, appearance)
    custom = appearance in s.strings(53, 54, "appearance is")
    names = s.strings(61, 61, ": base($")
    m = Model(pk, names[0].replace("{Validate(appearance)}", valid), names[1] if custom else None)
    base_constructor(m)
    for k in s.fields(45, 47):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    r = Run(m, s, wired={"enableShare": wired})
    r.lines(63, 71)
    r.lines(76, 78)
    r.lines(87, 88)
    r.lines(91, 96)
    r.lines(99, 101)
    check(s, 104, "foreach (var (target, _) in ButtonMap)")
    for grp in each_button_group(m):
        r.lines(109, 110, grp=grp)
    check(s, 114, "foreach (Model3DGroup child in model3DGroup.Children)")
    check(s, 116, "if (DefaultMaterials.ContainsKey(child)) continue;")
    for child in list(m.scene):
        if child not in m.defaults:
            r.lines(117, 118, child=child)
    check(s, 121, "if (HasCustomShell(appearance))")
    if custom:
        r.lines(125, 127)
    r.lines(130)
    r.lines(135, 138)
    r.lines(143, 144)
    for test in (145, 147, 152):
        if r.has_list(test):
            r.lines(test + 1)
    r.lines(158, 161)
    r.lines(166)
    check(s, 167, "if (TransparentTrim != null)")
    if m.f["TransparentTrim"] is not None:
        r.lines(169, 171)
    m.model_scale = s.after(177, "ModelScale", "=>")
    return m


def dualsense(pk, family_line=None, edge=False, appearance=None):
    s = pk.source("ControllerModelDualSense.cs")
    if edge:
        e = pk.source("ControllerModelDualSenseEdge.cs")
        appearance, family = e.strings(26, 26, ": base(")
    else:
        if appearance is None:
            appearance = appearance_for(pk, "DualSense", 760)
        check(s, 29, "AppearanceIds =")
        appearance = validate(s, 31, 33, appearance)
        family = s.string(50, ": this(Validate(appearance),")
    template = s.string(56, ": base($")
    m = Model(pk, template.replace("{family}", family).replace("{appearance}", appearance))
    base_constructor(m)
    for k in s.fields(42, 44):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    r = Run(m, s)
    r.lines(58, 71)
    r.lines(76, 78)
    r.lines(86, 93)
    r.lines(96, 98)
    r.lines(103)
    r.lines(110, 111)
    check(s, 120, "foreach (var (file, target) in new[]")
    for file, target in s.tuples(122, 125):
        r.lines(128, file=file)
        check(s, 129, "if (extra == null) continue;")
        if r.env["extra"] is None:
            continue
        r.lines(130, 131, target=target)
    check(s, 135, "foreach (var (target, _) in ButtonMap)")
    for grp in each_button_group(m):
        r.lines(140, 141, grp=grp)
    r.lines(148)
    for name in s.names(149, 149, "foreach (var stickGroup in new[]"):
        check(s, 151, "if (stickGroup is not Model3DGroup sg) continue;")
        if r.resolve(name) is None:
            continue
        r.lines(152, 153, sg=r.resolve(name))
    for housing in s.strings(158, 158, "foreach (var housing in new[]"):
        r.lines(160, housing=housing)
        check(s, 161, "if (hg == null) continue;")
        if r.env["hg"] is None:
            continue
        r.lines(162, 164)
    for fn in s.strings(169, 169, "foreach (var fnTarget in new[]"):
        check(s, 171, "if (!ButtonMap.TryGetValue(fnTarget, out var fnList)) continue;")
        for grp in list(m.button_map.get(fn, [])):
            r.lines(174, 175, grp=grp)
    check(s, 182, "foreach (Model3DGroup child in model3DGroup.Children)")
    check(s, 184, "if (DefaultMaterials.ContainsKey(child)) continue;")
    g = re.search(r"Material mat = child == (\w+) \? (\w+) : (\w+);", s.code(185))
    if not g:
        s.fail(185, "is not the material choice the pack reads")
    for child in list(m.scene):
        if child in m.defaults:
            continue
        mat = r.resolve(g.group(2)) if child is r.resolve(g.group(1)) else r.resolve(g.group(3))
        r.lines(186, 187, child=child, mat=mat)
    r.lines(190)
    r.lines(196, 197)
    r.lines(202, 203)
    for test in (208, 210, 215, 217):
        if r.has_list(test):
            r.lines(test + 1)
    r.lines(223, 226)
    g = re.search(r"Material transparentHighlight = HighlightMaterials\.ContainsKey\((\w+)\)",
                  " ".join(s.code(k) for k in (235, 236)))
    if not g or "? HighlightMaterials[%s] : " % g.group(1) not in s.code(236):
        s.fail(235, "is not the clear plastic's highlight choice")
    key = r.resolve(g.group(1))
    other = re.search(r": (\w+);", s.code(236)).group(1)
    r.env["transparentHighlight"] = m.highlights[key] if key in m.highlights else r.resolve(other)
    for name in s.names(237, 237, "foreach (var clear in new[]"):
        r.lines(239, 242, clear=r.resolve(name))
    m.model_scale = s.after(249, "ModelScale", "=>")
    m.insets = (s.after(253, "TouchpadXInsetFrac", "=>"), s.after(254, "TouchpadZTopInsetFrac", "=>"),
                s.after(255, "TouchpadZBottomInsetFrac", "=>"))
    if edge:
        Run(m, e).lines(33, 34)
    return m


def ds3(pk):
    s = pk.source("ControllerModelDS3.cs")
    m = Model(pk, s.string(24, ": base("))
    base_constructor(m)
    m.touch_parts = touch_parts_default(m)
    r = Run(m, s)
    r.lines(26)
    r.lines(34, 36)
    r.lines(44, 51)
    check(s, 56, "foreach (var list in ButtonMap.Values)")
    for lst in list(m.button_map.values()):
        for group in list(lst):
            r.lines(58, group=group)
    check(s, 60, "if (child is Model3DGroup group && !DefaultMaterials.ContainsKey(group))")
    for child in list(m.scene):
        if child not in m.defaults:
            r.lines(61, group=child)
    r.lines(70, 72)
    g = re.search(r"geo\.BackMaterial = (\w+);", s.code(75))
    check(s, 73, "foreach (var child in MainBody.Children)")
    if not g:
        s.fail(75, "is not the back material")
    for geo in m.f["MainBody"].children:
        geo.back = r.resolve(g.group(1))
    r.lines(77)
    m.model_scale = s.after(83, "ModelScale", "=>")
    return m


def ds4(pk, appearance=None):
    s = pk.source("ControllerModelDS4.cs")
    appearance = validate(s, 23, 23, appearance_for(pk, "DS4", 759) if appearance is None else appearance)
    m = Model(pk, s.string(39, ": base($").replace("{Validate(appearance)}", appearance))
    base_constructor(m)
    for k in s.fields(30, 36):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    r = Run(m, s)
    r.lines(41, 42)
    r.lines(45, 47)
    r.lines(57, 64)
    r.lines(67, 74)
    r.lines(83, 88)
    check(s, 91, "foreach (var (target, _) in ButtonMap)")
    for grp in each_button_group(m):
        r.lines(96, 97, grp=grp)
    check(s, 100, "foreach (Model3DGroup child in model3DGroup.Children)")
    check(s, 102, "if (DefaultMaterials.ContainsKey(child)) continue;")
    for child in list(m.scene):
        if child not in m.defaults:
            r.lines(103, 104, child=child)
    r.lines(107)
    check(s, 109, "foreach (var (file, padSetting) in new[]")
    for file, pad in s.tuples(111, 114):
        check(s, 117, 'ButtonMap.TryGetValue(padSetting, out var symList) && symList.Count > 0')
        lst = m.button_map.get(pad)
        if lst:
            r.lines(118, file=file, symList=lst)
    r.lines(121, 124)
    for test in (127, 129):
        if r.has_list(test):
            r.lines(test + 1)
    r.lines(132)
    check(s, 133, "if (DecalOverlay != null)")
    if m.f["DecalOverlay"] is not None:
        r.lines(135, 137)
    m.model_scale = s.after(143, "ModelScale", "=>")
    return m


def switch2pro(pk, wired):
    s = pk.source("ControllerModelSwitch2Pro.cs")
    m = Model(pk, s.string(45, ": base("))
    base_constructor(m)
    for k in s.fields(32, 37):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    check(s, 206, "private static void SetMaterial(Model3DGroup group, Material material)")
    check(s, 208, "group.Children[0] is GeometryModel3D geo")
    r = Run(m, s, wired={"enableSwitch2Controls": wired}, helpers={"SetMaterial": m.set_first})
    r.lines(54, 63)
    # The lit LED takes the theme's AccentButtonBackground brush, or this
    # blue when the app has none (66-69).
    key = s.string(67, "Application.Current.Resources[")
    fallback = r.expr(re.search(r"new SolidColorBrush\((.+)\); \}", s.code(68)).group(1))
    r.env["accentBrush"] = Brush("theme", key=key, color=fallback)
    r.lines(69)
    r.lines(75, 77)
    r.lines(84, 85)
    r.lines(88, 93)
    r.lines(99, 101)
    r.lines(109, 117)
    r.lines(122, 123)
    r.lines(131, 141)
    check(s, 146, "foreach (var (target, _) in ButtonMap)")
    for grp in each_button_group(m):
        r.lines(151, 152, grp=grp)
    check(s, 157, "foreach (Model3DGroup child in model3DGroup.Children)")
    check(s, 159, "if (DefaultMaterials.ContainsKey(child)) continue;")
    for child in list(m.scene):
        if child in m.defaults:
            continue
        for test, first, last in ((161, 163, 164), (168, 170, 171), (176, 178, 179), (185, 187, 188)):
            if any(child is g for g in r.is_child(test)):
                r.lines(first, last, child=child)
                break
        else:
            r.lines(194, 195, child=child)
    r.lines(198)
    m.model_scale = s.after(204, "ModelScale", "=>")
    return m


def xbox360(pk):
    s = pk.source("ControllerModelXbox360.cs")
    m = Model(pk, s.string(31, ": base("))
    base_constructor(m)
    for k in s.fields(20, 29):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    check(s, 160, "private static void SetMaterial(Model3DGroup group, Material material)")
    check(s, 162, "group.Children[0] is GeometryModel3D geo")
    r = Run(m, s, helpers={"SetMaterial": m.set_first})
    r.lines(34, 66)
    r.lines(69, 80)
    r.lines(83, 102)
    r.lines(107, 110)
    r.lines(113, 123)
    for test in (126, 128, 130, 132, 134):
        g = re.search(r'ButtonMap\.TryGetValue\("(\w+)", out var (\w+)\)', s.code(test))
        body = s.code(test + 1)
        mat = re.search(r"DefaultMaterials\[m\] = (\w+); SetMaterial\(m, (\w+)\);", body)
        if not g or not mat or mat.group(1) != mat.group(2) or "foreach (var m in %s)" % g.group(2) not in body:
            s.fail(test, "is not the face-button color pass the pack reads")
        only_new = "if (!DefaultMaterials.ContainsKey(m))" in body
        material = r.resolve(mat.group(1))
        for grp in list(m.button_map.get(g.group(1), [])):
            if only_new and grp in m.defaults:
                continue
            m.defaults[grp] = material
            m.set_first(grp, material)
    check(s, 138, "foreach (Model3DGroup child in model3DGroup.Children)")
    check(s, 140, "if (DefaultMaterials.ContainsKey(child))")
    white = r.is_child(144)
    for child in list(m.scene):
        if child in m.defaults:
            continue
        if any(child is g for g in white):
            r.lines(147, 148, child=child)
        else:
            r.lines(153, 154, child=child)
    r.lines(157)
    return m


def solid_from(src, n):
    """A class's Mat(hex) helper: a new solid material each call."""
    check(src, n, "new DiffuseMaterial(new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex)))")

    def mat(code):
        return Diffuse(Brush("solid", color=hex_color(code)))
    return mat


def add_rider_to(m, src, first):
    """The Valve classes' AddRiderTo: load, paint, add to the scene, and
    append to the target's ButtonMap list (not ClickMap)."""
    check(src, first + 2, "var rider = TryLoadModel(filename);")
    check(src, first + 3, "if (rider == null) return;")
    check(src, first + 4, "Paint(rider, material);")
    check(src, first + 5, "model3DGroup.Children.Add(rider);")
    check(src, first + 6, "if (ButtonMap.TryGetValue(padSettingName, out var list))")
    check(src, first + 7, "list.Add(rider);")

    def run(target, filename, material):
        rider = m.try_load(filename)
        if rider is None:
            return
        m.paint(rider, material)
        m.add(rider)
        if target in m.button_map:
            m.button_map[target].append(rider)
    return run


def steam_deck(pk):
    s = pk.source("ControllerModelSteamDeck.cs")
    m = Model(pk, s.string(39, ": base("))
    base_constructor(m)
    for k in s.fields(35, 37):
        m.f[k] = None
    m.touch_parts = touch_parts_default(m)
    mat = solid_from(s, 231)
    check(s, 239, "private void AddCosmetic(string filename, Material material)")
    check(s, 241, "var group = TryLoadModel(filename);")
    check(s, 242, "if (group == null) return;")
    check(s, 246, "Paint(group, material);")
    check(s, 247, "model3DGroup.Children.Add(group);")

    def add_cosmetic(filename, material):
        group = m.try_load(filename)
        if group is None:
            return
        m.paint(group, material)
        m.add(group)

    check(s, 253, "private Model3DGroup LoadStem(string filename)")
    check(s, 255, "var stem = TryLoadModel(filename);")
    stem_color = re.search(r'Paint\(stem, Mat\("(#[0-9A-Fa-f]+)"\)\);', s.code(257))
    check(s, 258, "model3DGroup.Children.Add(stem);")
    if not stem_color:
        s.fail(257, "is not the stem's paint")

    def load_stem(filename):
        stem = m.try_load(filename)
        if stem is None:
            return None
        m.paint(stem, mat(stem_color.group(1)))
        m.add(stem)
        return stem

    check(s, 262, "private void AddRiderTo(string padSettingName, string filename, Material material)")
    helpers = {"Mat": mat, "AddCosmetic": add_cosmetic, "LoadStem": load_stem,
               "AddRiderTo": add_rider_to(m, s, 262)}
    r = Run(m, s, helpers=helpers)
    r.lines(41, 46)
    r.lines(61, 63)
    r.lines(70, 72)
    r.lines(79, 81)
    r.lines(83, 89)
    r.lines(93, 94)
    r.lines(97, 111)
    r.lines(114, 118)
    r.lines(128, 131)
    r.lines(152, 153)
    check(s, 155, "PaintEverything();")
    check(s, 192, "private void PaintEverything()")
    r.lines(194, 213)
    for first, last in ((214, 215), (216, 218), (219, 220)):
        for t in s.strings(first, last - 1, "foreach (var t in new[]"):
            r.lines(last, t=t)
    r.lines(164, 175)
    m.insets = (s.after(226, "TouchpadXInsetFrac", "=>"), s.after(227, "TouchpadZTopInsetFrac", "=>"),
                s.after(228, "TouchpadZBottomInsetFrac", "=>"))
    m.model_scale = s.after(237, "ModelScale", "=>")
    return m


def revolve(base, axis, profile, segments):
    """Revolve, ControllerModelSteamController.cs 212-250, into a
    MeshBuilder(false, false): AddQuad indexes (0, 1, 2) (2, 3, 0), and
    AddTriangle (0, 1, 2), each over corners of its own."""
    pos, idx = [], []
    if len(profile) < 2 or segments < 3:
        return pos, idx
    side = cross(axis, (0.0, 0.0, 1.0))
    if math.sqrt(dot(side, side)) < 1e-6:
        side = cross(axis, (1.0, 0.0, 0.0))
    side = wpf_normalize3(side)
    other = wpf_normalize3(cross(axis, side))

    def at(seg, step):
        a = 2 * math.pi * (seg % segments) / segments
        rad, h = profile[step]
        c, s_ = math.cos(a), math.sin(a)
        ring = tuple((side[i] * c + other[i] * s_) * rad for i in range(3))
        return tuple(base[i] + axis[i] * h + ring[i] for i in range(3))

    for step in range(len(profile) - 1):
        for seg in range(segments):
            p0, p1, p2, p3 = at(seg, step), at(seg + 1, step), at(seg + 1, step + 1), at(seg, step + 1)
            i0 = len(pos)
            if profile[step][0] < 1e-9:
                pos += [p0, p2, p3]
                idx += [i0, i0 + 1, i0 + 2]
            elif profile[step + 1][0] < 1e-9:
                pos += [p0, p1, p2]
                idx += [i0, i0 + 1, i0 + 2]
            else:
                pos += [p0, p1, p2, p3]
                idx += [i0, i0 + 1, i0 + 2, i0 + 2, i0 + 3, i0]
    return pos, idx


def group_bounds(group):
    """Model3DGroup.Bounds as (min, size), from its parts' positions."""
    pts = [p for geo in group.children for p in geo.mesh.positions]
    lo = tuple(min(p[i] for p in pts) for i in range(3))
    hi = tuple(max(p[i] for p in pts) for i in range(3))
    return lo, tuple(hi[i] - lo[i] for i in range(3))


def steam_controller(pk):
    s = pk.source("ControllerModelSteamController.cs")
    m = Model(pk, s.string(264, ": base("))
    base_constructor(m)
    for k in s.fields(40, 40) + s.fields(262, 262):
        m.f[k] = None
    quarters = []
    check(s, 41, "RightPadQuarters = new()")
    dpad = s.strings(54, 54, "=> Parts(Touchpad,")
    check(s, 61, "if (TouchpadRight != null) list.Add(TouchpadRight);")
    check(s, 62, "foreach (var q in RightPadQuarters)")

    def touch_parts(k):
        if k == 0:
            out = [m.f["Touchpad"]] if m.f["Touchpad"] is not None else []
            for name in dpad:
                out += [g for g in m.button_map.get(name, []) if g is not None]
            return out
        out = [m.f["TouchpadRight"]] if m.f["TouchpadRight"] is not None else []
        return out + [q for q in quarters if q is not None]
    m.touch_parts = touch_parts
    m.insets = (s.after(70, "TouchpadXInsetFrac", "=>"), s.after(71, "TouchpadZTopInsetFrac", "=>"),
                s.after(72, "TouchpadZBottomInsetFrac", "=>"))
    mat = solid_from(s, 437)
    check(s, 374, "private void AddRiderTo(string padSettingName, string filename, Material material)")
    r = Run(m, s, helpers={"Mat": mat, "AddRiderTo": add_rider_to(m, s, 374)})
    r.lines(270)
    r.lines(274, 275)
    r.lines(277, 284)
    r.lines(287, 293)
    r.lines(297, 298)
    check(s, 314, "foreach (var (file, target) in new[]")
    for file, target in s.tuples(316, 319):
        r.lines(322, file=file)
        check(s, 323, "if (quarter == null) continue;")
        if r.env["quarter"] is None:
            continue
        r.lines(324, target=target)
        check(s, 325, "RightPadQuarters.Add(quarter);")
        quarters.append(r.env["quarter"])
        r.lines(326)
    r.lines(329, 335)
    # PaintEverything, 399-434.
    check(s, 337, "PaintEverything();")
    check(s, 399, "private void PaintEverything()")
    r.lines(401, 416)
    for t in s.strings(419, 419, "foreach (var t in new[]"):
        r.lines(420, t=t)
    check(s, 421, "foreach (var q in RightPadQuarters)")
    for q in quarters:
        r.lines(422, q=q)
    r.lines(423)
    r.lines(428, 431)
    for t in s.strings(432, 432, "foreach (var t in new[]"):
        r.lines(433, t=t)
    check(s, 349, "BuildRightStickGhost();")
    ghost(m, s, r)
    r.lines(359, 365)
    r.lines(371)
    m.model_scale = s.after(443, "ModelScale", "=>")
    return m


def ghost(m, s, r):
    """BuildRightStickGhost, ControllerModelSteamController.cs 95-205: the
    2015 pad's right stick, which has no mesh, turned from a profile on
    the right pad's face."""
    check(s, 97, "var pad = TouchpadSurface1;")
    pad = m.surface(1)
    check(s, 98, "if (pad.IsEmpty) return;")
    if pad.empty:
        return
    check(s, 103, "double padR = pad.Radius > 0 ? pad.Radius : pad.ExtentU / 2;")
    pad_r = pad.radius if pad.radius > 0 else pad.extent_u / 2
    check(s, 109, "var disc = TouchpadRight.Bounds;")
    lo, size = group_bounds(m.f["TouchpadRight"])
    check(s, 110, "new Point3D(disc.X + disc.SizeX / 2,")
    disc_center = tuple(lo[i] + size[i] / 2 for i in range(3))
    check(s, 113, "var up = pad.Normal;")
    up = pad.normal
    check(s, 114, "double lift = Vector3D.DotProduct(pad.Center - discCenter, up);")
    lift = dot(sub(pad.center, disc_center), up)
    check(s, 115, "var face = discCenter + up * lift;")
    face = tuple(disc_center[i] + up[i] * lift for i in range(3))
    head_r = pad_r * s.after(130, "double headR = padR *", "padR *")
    check(s, 131, "var shape = new System.Collections.Generic.List<(double R, double H)>")
    shape = [(float(a), float(b)) for a, b in s.tuples(133, 142)]
    check(s, 144, "for (int i = 0; i < shape.Count; i++)")
    check(s, 145, "shape[i] = (shape[i].R * headR, shape[i].H * headR);")
    shape = [(a * head_r, b * head_r) for a, b in shape]
    split = int(s.after(154, "const int split =", "="))
    check(s, 155, "shape.GetRange(0, split + 1)")
    check(s, 156, "shape.GetRange(split, shape.Count - split)")
    base_shape, head_shape = shape[0:split + 1], shape[split:]
    color = r.expr(re.search(r"new SolidColorBrush\((.+)\);", s.code(161)).group(1))
    material = Diffuse(Brush("solid", color=color))
    check(s, 162, "var material = new DiffuseMaterial(brush);")
    segments = int(number(re.search(r"Revolve\(mb, face, up, profile, (\d+)\);", s.code(167)).group(1)))
    check(s, 166, "var mb = new MeshBuilder(false, false);")
    check(s, 169, "g.Children.Add(new GeometryModel3D(mb.ToMesh(), material) { BackMaterial = material });")
    check(s, 170, "Paint(g, material);")
    check(s, 171, "model3DGroup.Children.Add(g);")

    def piece(profile, name):
        pos, idx = revolve(face, up, profile, segments)
        g = Group(name)
        g.children.append(Geometry(Mesh(pos, None, None, idx), material, material))
        m.paint(g, material)
        m.add(g)
        return g

    check(s, 175, "RightThumb = Piece(baseShape);")
    m.f["RightThumb"] = piece(base_shape, "ghost base")
    check(s, 176, "RightThumbRing = Piece(headShape);")
    m.f["RightThumbRing"] = piece(head_shape, "ghost head")
    r.lines(182, 184)
    r.lines(199, 200)
    g = re.fullmatch(r"\s*var pivot = face \+ up \* \(headR - (.+)\);\s*", s.code(202))
    if not g:
        s.fail(202, "is not the ghost's pivot")
    below = number(g.group(1), s, 202)
    pivot = tuple(face[i] + up[i] * (head_r - below) for i in range(3))
    check(s, 203, "JoystickRotationPointCenterRightMillimeter =")
    check(s, 204, "new Vector3D(pivot.X, pivot.Y, pivot.Z);")
    m.n["JoystickRotationPointCenterRightMillimeter"] = pivot


def steam_controller2(pk):
    s = pk.source("ControllerModelSteamController2.cs")
    m = Model(pk, s.string(41, ": base("))
    base_constructor(m)
    for k in s.fields(36, 39):
        m.f[k] = None
    names0 = s.names(166, 166, "TouchParts0 =>")
    names1 = s.names(167, 167, "TouchParts1 =>")

    def touch_parts(k):
        return [m.f[x] for x in (names0 if k == 0 else names1)]
    m.touch_parts = touch_parts
    mat = solid_from(s, 170)
    r = Run(m, s, helpers={"Mat": mat})
    r.lines(47, 58)
    r.lines(61, 67)
    r.lines(75, 81)
    r.lines(85, 86)
    r.lines(89, 107)
    check(s, 109, "PaintEverything();")
    check(s, 125, "private void PaintEverything()")
    r.lines(127, 143)
    for first, last in ((144, 145), (146, 147), (148, 149), (150, 151)):
        for t in s.strings(first, first, "foreach (var t in new[]"):
            r.lines(last, t=t)
    m.insets = (s.after(157, "TouchpadXInsetFrac", "=>"), s.after(158, "TouchpadZTopInsetFrac", "=>"),
                s.after(159, "TouchpadZBottomInsetFrac", "=>"))
    m.model_scale = s.after(176, "ModelScale", "=>")
    return m


# ---------------------------------------------------------------------------
# The files, as PadForge embeds them
# ---------------------------------------------------------------------------

class Pack:
    """The model files and classes of one PadForge commit."""

    def __init__(self, models_dir):
        self.classes = os.path.join(os.path.dirname(os.path.normpath(models_dir)), "Models3D")
        self.sources = {}
        self.base = self.source(BASE)
        b = self.base
        # Resource names as the build embeds the files (ControllerModelBase.cs
        # 1106-1115): the folders joined by dots, meshes as .objbr and PNG
        # atlases as .pngbr.
        self.names, self.paths = [], {}
        for root, dirs, files in os.walk(models_dir):
            dirs.sort()
            for name in sorted(files):
                rel = os.path.relpath(os.path.join(root, name), models_dir).replace(os.sep, ".")
                stem, ext = os.path.splitext(rel)
                ext = {".obj": ".objbr", ".png": ".pngbr"}.get(ext.lower(), ext)
                res = "PadForge.App._3DModels." + stem + ext
                self.names.append(res)
                self.paths[res] = os.path.join(root, name)
        check(b, 466, "ButtonFileMap = new()")
        self.button_files = []
        for n in range(468, 483):
            pair = b.strings(n, n, '{ "')
            if len(pair) != 2:
                b.fail(n, "is not a ButtonFileMap entry")
            self.button_files.append(tuple(pair))
        check(b, 1061, "SharedGeometry =")
        self.shared = {}
        for n in range(1064, 1076):
            pair = b.strings(n, n, "] = ")
            self.shared[pair[0].lower()] = pair[1]
        self.texture_ext = [t.split("{stem}")[1] for t in b.strings(837, 837, "return new[] {")]
        self.obj_ext = "." + b.string(1114, "string suffix = $").rsplit(".", 1)[1]
        self.fallback_gray = hex_color(b.string(824, "ConvertFromString("))
        check(b, 800, "new SolidColorBrush(Colors.White) { Opacity = intensity }")
        self.white = (255, 255, 255, 255)
        self.texture_cache = {}
        self.parsed = {}

    def source(self, name):
        if name not in self.sources:
            self.sources[name] = Source(self.classes, name)
        return self.sources[name]

    def find(self, suffixes):
        """FindResource, 865-872: the suffixes in the order given."""
        for suffix in suffixes:
            hits = [n for n in self.names if n.lower().endswith(suffix.lower())]
            if len(hits) > 1:
                sys.exit("%s matches %s" % (suffix, ", ".join(hits)))
            if hits:
                return hits[0]
        return None

    def find_texture(self, model_name, filename):
        stem = os.path.splitext(filename)[0]
        return self.find(["." + model_name + "." + stem + ext for ext in self.texture_ext])

    def load_from(self, model_name, filename):
        """TryLoadModelFrom, 1103-1143, and Instance, 1182-1204: the file read
        once, each load a new group around the shared meshes."""
        name = self.find(["." + model_name + "." + os.path.splitext(filename)[0] + self.obj_ext])
        if name is None:
            return None
        if name not in self.parsed:
            self.parsed[name] = read_obj(self.paths[name], name)
        group = Group(filename)
        for meshes in self.parsed[name]:
            for mesh in meshes:
                group.children.append(Geometry(mesh, OBJ_MATERIAL, OBJ_MATERIAL))
        return group


# ---------------------------------------------------------------------------
# Writing a bundle
# ---------------------------------------------------------------------------

def surface_json(t):
    if t.empty:
        return None
    return {"center": list(t.center), "normal": list(t.normal), "axisU": list(t.u), "axisV": list(t.v),
            "extentU": t.extent_u, "extentV": t.extent_v, "radius": t.radius}


def uses_image(material):
    if isinstance(material, MatGroup):
        return any(uses_image(c) for c in material.children)
    return material is not None and getattr(material, "brush", None) is not None and material.brush.kind == "image"


def header_of(pk, m, key):
    """The bundle's header and body for a built model."""
    blobs, offset = [], [0]
    textures, tex_ix = [], {}
    materials, mat_ix = [], {}
    meshes, mesh_ix = [], {}
    groups, group_ix = [], {}

    def blob(data):
        at = offset[0]
        blobs.append(data)
        offset[0] += len(data)
        pad = (-len(data)) % 4
        if pad:
            blobs.append(b"\0" * pad)
            offset[0] += pad
        return at

    def texture(name):
        if name not in tex_ix:
            path = pk.paths[name]
            with open(path, "rb") as f:
                data = f.read()
            ext = os.path.splitext(path)[1].lower()
            mime = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}.get(ext)
            if mime is None:
                sys.exit("%s: %s is not an image the page decodes" % (key, path))
            tex_ix[name] = len(textures)
            textures.append({"file": os.path.basename(path), "type": mime, "at": blob(data), "size": len(data)})
        return tex_ix[name]

    def brush(b):
        out = {}
        if b.kind == "solid":
            out["solid"] = list(b.color)
        elif b.kind == "image":
            out["image"] = texture(b.image)
        elif b.kind == "accent":
            out["accent"] = True
        elif b.kind == "theme":
            out["theme"] = b.key
            out["fallback"] = list(b.color)
        else:
            sys.exit("%s: a part keeps the material its OBJ file names" % key)
        if b.opacity != 1.0:
            out["opacity"] = b.opacity
        return out

    def material(mt):
        if mt is None:
            return None
        if id(mt) in mat_ix:
            return mat_ix[id(mt)]
        i = len(materials)
        mat_ix[id(mt)] = i
        materials.append(None)
        if isinstance(mt, Diffuse):
            e = {"type": "diffuse", "brush": brush(mt.brush)}
        elif isinstance(mt, Specular):
            e = {"type": "specular", "brush": brush(mt.brush), "power": mt.power}
        else:
            e = {"type": "group", "children": [material(c) for c in mt.children]}
        materials[i] = e
        return i

    def mesh(ms):
        if id(ms) in mesh_ix:
            return mesh_ix[id(ms)]
        e = {"vertices": len(ms.positions), "indices": len(ms.indices)}
        if ms.indices:
            normals = ms.normals if ms.normals is not None else wpf_normals(ms.positions, ms.indices)
            e["position"] = blob(array("f", [c for p in ms.positions for c in p]).tobytes())
            e["normal"] = blob(array("f", [c for p in normals for c in p]).tobytes())
            if ms.uvs is not None:
                e["uv"] = blob(array("f", [c for p in ms.uvs for c in p]).tobytes())
            e["index"] = blob(array("I", ms.indices).tobytes())
            e["min"] = [min(p[i] for p in ms.positions) for i in range(3)]
            e["max"] = [max(p[i] for p in ms.positions) for i in range(3)]
        mesh_ix[id(ms)] = len(meshes)
        meshes.append(e)
        return mesh_ix[id(ms)]

    def group(g):
        if g is None:
            return None
        if id(g) in group_ix:
            return group_ix[id(g)]
        i = len(groups)
        group_ix[id(g)] = i
        groups.append(None)
        children = []
        for geo in g.children:
            if geo.material is OBJ_MATERIAL or geo.back is OBJ_MATERIAL:
                sys.exit("%s: %s keeps the material its OBJ file names" % (key, g.name))
            if geo.mesh.indices and geo.mesh.uvs is None and (uses_image(geo.material) or uses_image(geo.back)):
                sys.exit("%s: %s has an image and no texture coordinates" % (key, g.name))
            c = {"mesh": mesh(geo.mesh), "material": material(geo.material), "back": material(geo.back)}
            if geo in m.riders:
                c["rider"] = True
            if geo in m.covering:
                c["covering"] = True
            children.append(c)
        groups[i] = {"name": g.name, "children": children}
        return i

    scene = [group(g) for g in m.scene]
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    for g in m.scene:
        for geo in g.children:
            for p in geo.mesh.positions:
                for i in range(3):
                    lo[i] = min(lo[i], p[i])
                    hi[i] = max(hi[i], p[i])
    n = m.n
    header = {
        "v": 2, "key": key, "model": m.name, "family": m.family, "modelScale": m.model_scale,
        "bounds": [lo, hi],
        "scene": scene,
        "defaults": [[group(g), material(mt)] for g, mt in m.defaults.items()],
        "highlights": [[group(g), material(mt)] for g, mt in m.highlights.items()],
        "buttonMap": [[k, [group(g) for g in v]] for k, v in m.button_map.items()],
        "clickMap": [[group(g), v] for g, v in m.click_map.items()],
        "quadrantMap": [[group(g), v] for g, v in m.quadrant_map.items()],
        "extra": {"roles": list(m.extra_roles), "wired": [[k, group(g)] for k, g in m.extra_wired]},
        "parts": {k: group(m.f[k]) for k in GROUP_FIELDS},
        "rotation": {
            "stickLeft": n["JoystickRotationPointCenterLeftMillimeter"],
            "stickRight": n["JoystickRotationPointCenterRightMillimeter"],
            "stickMaxDeg": n["JoystickMaxAngleDeg"],
            "triggerLeft": n["ShoulderTriggerRotationPointCenterLeftMillimeter"],
            "triggerRight": n["ShoulderTriggerRotationPointCenterRightMillimeter"],
            "triggerMaxDeg": n["TriggerMaxAngleDeg"],
        },
        "touch": {"insets": list(m.insets), "surfaces": [surface_json(m.surface(0)), surface_json(m.surface(1))]},
    }
    for k in ("stickLeft", "stickRight", "triggerLeft", "triggerRight"):
        if header["rotation"][k] is not None:
            header["rotation"][k] = list(header["rotation"][k])
    header["textures"] = textures
    header["materials"] = materials
    header["meshes"] = meshes
    header["groups"] = groups
    return header, blobs


def without_extras(header):
    """The header as an unwired build would have it: the extras' buttons
    and clicks taken out (RegisterExtraButton, ControllerModelBase.cs
    603-607)."""
    h = json.loads(json.dumps(header))
    for name, g in h["extra"]["wired"]:
        for entry in h["buttonMap"]:
            if entry[0] == name and g in entry[1]:
                entry[1].remove(g)
        h["buttonMap"] = [e for e in h["buttonMap"] if e[1] or e[0] != name]
        h["clickMap"] = [e for e in h["clickMap"] if not (e[0] == g and e[1] == name)]
    h["extra"]["wired"] = []
    return h


def as_compared(header):
    """A header with its lookups in a fixed order: DefaultMaterials and
    HighlightMaterials are looked up, never walked, so their order does
    not count."""
    h = json.loads(json.dumps(header))
    h["defaults"].sort()
    h["highlights"].sort()
    return h


def write_bundle(key, header, blobs, out_dir):
    head = json.dumps(header, separators=(",", ":")).encode("utf-8")
    head += b" " * ((-len(head)) % 4)
    plain = b"BXM1" + struct.pack("<I", len(head)) + head + b"".join(blobs)
    packed = zlib.compress(plain, 9)
    seed = int.from_bytes(hashlib.sha256(plain).digest()[:4], "little") or 0x9E3779B9
    out = bytearray(b"BXS1" + struct.pack("<I", seed))
    out += scramble(packed, seed)
    file_name = "%s-%s.bin" % (key, hashlib.sha256(plain).hexdigest()[:12])
    with open(os.path.join(out_dir, file_name), "wb") as f:
        f.write(out)
    tris = sum(e["indices"] for e in header["meshes"]) // 3
    print("%-16s %3d groups %4d meshes %8d triangles %5.1f MB from %5.1f MB  md5 %s  %s"
          % (key, len(header["groups"]), len(header["meshes"]), tris, len(out) / 1e6, len(plain) / 1e6,
             hashlib.md5(out).hexdigest(), file_name))
    return file_name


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


# key: the builder. The keys are the folder names in lower case, as the box
# names a model. Each model is built as Create builds it
# (ControllerModelBase.cs 754-771), extras wired: the page drops them for a
# preset that lacks them (HasExtraControls, 615-624).
MODELS = {
    "ds3": lambda pk: ds3(pk),
    "ds4": lambda pk: ds4(pk),
    "dualsense": lambda pk: dualsense(pk),
    "dualsenseedge": lambda pk: dualsense(pk, edge=True),
    "xboxseries": lambda pk, wired=True: xbox_series(pk, wired),
    "switch2pro": lambda pk, wired=True: switch2pro(pk, wired),
    "xbox360": lambda pk: xbox360(pk),
    "steamdeck": lambda pk: steam_deck(pk),
    "steamcontroller": lambda pk: steam_controller(pk),
    "steamcontroller2": lambda pk: steam_controller2(pk),
}
WIRED = ("xboxseries", "switch2pro")

# The families whose model lists its finishes, as Appearances names them
# (ControllerModelBase.cs 739-746): Appearances' line, the class file, the
# lines of its AppearanceIds and AppearanceNames (the declaration's line,
# then the first and last line of the values), the key the family's bundle
# is packed under, Create's line for the family (754-771), and how a finish
# of it is built. Create builds the Edge one way, with no finish.
COLORWAYS = [
    ("XboxSeries", 741, "ControllerModelXboxSeries.cs", (25, 27, 32), (34, 36, 42), "xboxseries", 763,
     lambda pk, a: xbox_series(pk, True, a)),
    ("DualSense", 742, "ControllerModelDualSense.cs", (29, 31, 33), (35, 37, 39), "dualsense", 760,
     lambda pk, a: dualsense(pk, appearance=a)),
    ("DS4", 743, "ControllerModelDS4.cs", (23, 23, 23), (24, 24, 24), "ds4", 759,
     lambda pk, a: ds4(pk, a)),
    ("DualSenseEdge", 744, "ControllerModelDualSenseEdge.cs", (23, 23, 23), (24, 24, 24), "dualsenseedge", None,
     None),
]


def appearances(pk):
    """Appearances (ControllerModelBase.cs 739-746): each family's finishes by
    id and by name, the model class's own lists, and the key of the bundle
    each is packed under. The finish Create picks when none is (754-771) is
    the family's bundle. Every other one is packed under the family's key and
    its id in lower case, a dot between, as PadForge names the model it
    loads (XboxSeries.Robot)."""
    b = pk.base
    check(b, 739, "Appearances(string family) => family switch")
    check(b, 745, "_ => (null, null),")
    out = []
    for family, line, src, ids_at, names_at, key, create_line, build_one in COLORWAYS:
        check(b, line, '"%s" => (' % family)
        c = pk.source(src)
        check(c, ids_at[0], "AppearanceIds =")
        check(c, names_at[0], "AppearanceNames =")
        ids = c.strings(ids_at[1], ids_at[2])
        names = c.strings(names_at[1], names_at[2])
        if not ids or len(ids) != len(names):
            c.fail(ids_at[0], "lists %d ids and %d names" % (len(ids), len(names)))
        if create_line is None:
            check(b, 761, '"%s" => new ControllerModel%s(),' % (family, family))
            if len(ids) != 1:
                c.fail(ids_at[0], "lists more than one finish for a model Create builds one way")
            default = ids[0]
        else:
            default = appearance_for(pk, family, create_line)
        if default not in ids:
            c.fail(ids_at[0], "does not list %s, the finish Create picks" % default)
        keys = [key if i == default else key + "." + i.lower() for i in ids]
        out.append((family, ids, names, keys, build_one))
    return out


def build(pk, key, **kw):
    m = MODELS[key](pk, **kw)
    m.ensure_highlights()
    return header_of(pk, m, key)


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    models_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    pk = Pack(models_dir)
    files = {}
    for key in MODELS:
        header, blobs = build(pk, key)
        if key in WIRED:
            bare, _ = build(pk, key, wired=False)
            if as_compared(without_extras(header)) != as_compared(bare):
                sys.exit("%s: the extras change more than their own buttons and clicks" % key)
        files[key] = write_bundle(key, header, blobs, out_dir)
    # Every other finish of the families that ship several, each built as
    # Create builds it with that finish.
    lists = {}
    for family, ids, names, keys, build_one in appearances(pk):
        for i, key in zip(ids, keys):
            if key in files:
                continue
            m = build_one(pk, i)
            m.ensure_highlights()
            header, blobs = header_of(pk, m, key)
            files[key] = write_bundle(key, header, blobs, out_dir)
        lists[family] = {"ids": ids, "names": names, "keys": keys}
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(files, f, indent=1, sort_keys=True)
    with open(os.path.join(out_dir, "appearances.json"), "w", encoding="utf-8") as f:
        json.dump(lists, f, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
