#!/usr/bin/env python3
"""Makes the keyboard layouts in winshim.c and the list of them in
model/KeyboardLayouts.cs. Runs on Windows.

A layout answers four questions: the virtual key of a scan code, the
characters that key types alone, with Shift, with AltGr and with both, which
of those are accents that wait for the next key, and what an accent and a
letter make together. Windows keeps the answers in one file for each layout,
kbd*.dll in System32, whose KbdLayerDescriptor returns the tables kbd.h
describes (Windows SDK, um/kbd.h, KBDTABLES). This script opens those files in
its own process and reads the tables. It loads no layout into the session, so
the computer it runs on keeps its keyboard as it is. The registry names each
layout's file and its number (HKLM, SYSTEM, CurrentControlSet, Control,
Keyboard Layouts, by the layout's identifier).

xkeyboard-config describes the same layouts for Linux and does not serve
here: it has no virtual keys, and its AltGr characters are not Windows' ones
(xkb's French types a cent sign where Windows types nothing).

winshim.c already holds the US layout, so each layout is written as what it
changes in the US one: the scan codes with another virtual key, the virtual
keys with other characters, and the accents. Left out:

  the Ctrl column     a key with Ctrl alone types a control character, which
                      no caller asks for
  the E0 keys         they differ in the Korean layout alone, where right Alt
                      and right Ctrl are Hangul and Hanja. The Korean computer
                      reads those two keys as Hangul and Hanja by itself, and
                      PadForge's table sends VK_HANGUL as the Japanese Kana
                      key (KbmHidKeyMap.cs, BuildFixed), which it does not
  Japanese lock keys  0x3A and 0x70 stay as the US layout has them, for the
                      same reason: PadForge has no usage for the codes the
                      Japanese layout gives them
  KANALOK, GRPSELTAP  Kana Lock, which the box has no key state for
  chained accents     BEPO's five accents made of two

  keylayouts.py                            prints winshim.c's tables
  keylayouts.py --list                     prints KeyboardLayouts.cs's list
  keylayouts.py --check winshim.c KeyboardLayouts.cs
                                           exits 1 unless both hold what this
                                           script makes
  keylayouts.py --answers                  prints what Windows' files answer
                                           for each layout and key, in the
                                           form layout-test.c prints the
                                           shim's answers
"""
import argparse
import ctypes as C
import os
import sys
import winreg

NONE, DEAD, LIGATURE = 0xF000, 0xF001, 0xF002
CAPLOK, SGCAPS, CAPLOKALTGR = 1, 2, 4
SHIFT, CTRL, ALT, KANA = 1, 2, 4, (0x15, 8)
LEVELS = (0, SHIFT, CTRL | ALT, SHIFT | CTRL | ALT)

# The layouts the box offers, by Windows' identifier, in the order the page
# lists them: the US one, then the rest by name. A name is Windows' own (the
# registry's Layout Text) but for the ones given here, whose text names no
# language or reads as another layout's.
LAYOUTS = """
    00020409 00010409 00060409 00000809 00000452 0000040c 0001040c 0002040c 0000080c 00000813 0001080c 00000407
    00010407 00000807 0000100c 0000046e 0000040a 0001040a 0000080a 00000410 00010410 00000816 00000416 00010416
    00000406 00000414 0000041d 0000040b 0000040f 00000413 00000415 00010415 00000405 00010405 0000041b 0001041b
    0000040e 0001040e 00000418 00010418 00020418 0000041a 00000424 0000081a 00000c1a 0000041f 0001041f 00000408
    00000419 00010419 00000422 00020422 00000423 00000402 00030402 00020402 00040402 0000040d 0002040d 00000401
    00010401 00020401 00000425 00010426 00020426 00010427 00000427 00001009 00000c0c 0000041e 0000041c 0000042f
    0000042a 00000411 00000412
""".split()
NAMES = {"0000041a": "Croatian"}

# The file of a Japanese or Korean keyboard follows the keyboard's type, which
# the registry sets for the whole computer: the 106-key Japanese board and the
# 101-key Korean one of type A, the ones Windows sets up in those languages.
FILES = {"00000411": "kbd106.dll", "00000412": "kbd101a.dll"}

# Plain scan codes that keep the US layout's virtual key (see the docstring).
KEPT = {"00000411": (0x3A, 0x70)}


class VkToBit(C.Structure):
    _fields_ = [("vk", C.c_ubyte), ("bits", C.c_ubyte)]


class Modifiers(C.Structure):
    _fields_ = [("keys", C.POINTER(VkToBit)), ("max_bits", C.c_ushort), ("number", C.c_ubyte * 64)]


class ScanVk(C.Structure):
    _fields_ = [("scan", C.c_ubyte), ("vk", C.c_ushort)]


class CharTable(C.Structure):
    _fields_ = [("rows", C.c_void_p), ("columns", C.c_ubyte), ("size", C.c_ubyte)]


class DeadKey(C.Structure):
    _fields_ = [("both", C.c_uint32), ("composed", C.c_ushort), ("flags", C.c_ushort)]


class KbdTables(C.Structure):
    _fields_ = [("modifiers", C.POINTER(Modifiers)), ("chars", C.POINTER(CharTable)), ("dead", C.POINTER(DeadKey)),
                ("names", C.c_void_p), ("names_ext", C.c_void_p), ("names_dead", C.c_void_p),
                ("scans", C.POINTER(C.c_ushort)), ("scan_count", C.c_ubyte), ("e0", C.POINTER(ScanVk)),
                ("e1", C.POINTER(ScanVk)), ("flags", C.c_uint32), ("ligature_max", C.c_ubyte),
                ("ligature_size", C.c_ubyte), ("ligatures", C.c_void_p), ("type", C.c_uint32),
                ("subtype", C.c_uint32)]


class Layout:
    """One layout file, read into plain lists."""

    def __init__(self, dll):
        lib = C.WinDLL(os.path.join(os.environ["SystemRoot"], "System32", dll))
        lib.KbdLayerDescriptor.restype = C.POINTER(KbdTables)
        t = lib.KbdLayerDescriptor().contents
        m = t.modifiers.contents
        keys, i = [], 0
        while m.keys[i].vk:
            keys.append((m.keys[i].vk, m.keys[i].bits))
            i += 1
        if keys not in ([(0x10, SHIFT), (0x11, CTRL), (0x12, ALT)], [(0x10, SHIFT), (0x11, CTRL), (0x12, ALT), KANA]):
            sys.exit("%s has another set of modifier keys" % dll)
        self.column = [m.number[b] if b <= m.max_bits else 15 for b in LEVELS]
        self.scans = [(t.scans[i] & 0xFF) % 0xFF for i in range(t.scan_count)] + [0] * (0x80 - t.scan_count)
        self.rows = []
        i = 0
        while t.chars[i].rows:
            at, columns = t.chars[i].rows, t.chars[i].columns
            while C.c_ubyte.from_address(at).value:
                self.rows.append((C.c_ubyte.from_address(at).value, C.c_ubyte.from_address(at + 1).value,
                                  [C.c_ushort.from_address(at + 2 + 2 * j).value for j in range(columns)]))
                at += t.chars[i].size
            i += 1
        self.dead = {}
        i = 0
        while t.dead and t.dead[i].both:
            d = t.dead[i]
            if not d.flags & 1:
                self.dead.setdefault(d.both >> 16, []).append((d.both & 0xFFFF, d.composed))
            i += 1
        self.ligatures = {}
        at = t.ligatures
        while t.ligature_max and at and C.c_ubyte.from_address(at).value:
            chars = [C.c_ushort.from_address(at + 4 + 2 * j).value for j in range(t.ligature_max)]
            self.ligatures[C.c_ubyte.from_address(at).value, C.c_ushort.from_address(at + 2).value] = \
                [c for c in chars if c != NONE]
            at += t.ligature_size

    def key(self, vk):
        """What a virtual key types: its Caps Lock rule, the four characters
        as (kind, character), and the two that Caps Lock leaves in place of
        the first two, or None. Windows takes the first row it finds."""
        for i, (v, attributes, chars) in enumerate(self.rows):
            if v != vk:
                continue
            four = [self.char(i, vk, n) for n in range(4)]
            caps = [self.char(i + 1, vk, n) for n in range(2)] if attributes & SGCAPS else None
            return attributes & (CAPLOK | SGCAPS | CAPLOKALTGR), four, caps
        return 0, [None] * 4, None

    def char(self, i, vk, level):
        chars, column = self.rows[i][2], self.column[level]
        if column >= len(chars) or chars[column] == NONE:
            return None
        if chars[column] == DEAD:
            return "dead", self.rows[i + 1][2][column]
        if chars[column] == LIGATURE:
            return "text", self.ligatures[vk, column]
        return "char", chars[column]


def registry(klid):
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                        "SYSTEM\\CurrentControlSet\\Control\\Keyboard Layouts\\" + klid) as key:
        def value(name):
            try:
                return winreg.QueryValueEx(key, name)[0]
            except OSError:
                return None
        return value("Layout File"), value("Layout Text"), value("Layout Id")


def handle_of(klid, number):
    """The handle Windows gives a layout: the language in both halves for a
    language's first layout, or 0xF000 and the layout's number above the
    language."""
    language = int(klid, 16) & 0xFFFF
    return (0xF000 | int(number, 16)) << 16 | language if number else language << 16 | language


def layouts():
    """(handle, name, identifier, file, layout, scan codes kept) of each
    layout, the US one first and then by name."""
    out = []
    for klid in LAYOUTS:
        dll, text, number = registry(klid)
        dll = FILES.get(klid, dll).lower()
        out.append((handle_of(klid, number), NAMES.get(klid, text), klid, dll, Layout(dll), KEPT.get(klid, ())))
    out.sort(key=lambda row: row[1].lower())
    if len({row[0] for row in out}) != len(out) or len({row[1] for row in out}) != len(out):
        sys.exit("two layouts share a handle or a name")
    return [(0x04090409, "US", "00000409", "kbdus.dll", Layout("kbdus.dll"), ())] + out


def number(c):
    if 0x20 < c < 0x7F:
        return "'%s'" % chr(c).replace("\\", "\\\\").replace("'", "\\'")
    return "0x%02X" % c


def wide(text):
    """A C string of UTF-16 units. A universal character name below 0xA0 is
    not allowed, so ASCII is written as itself. The long dash some layouts
    type is written as its number, which ends the string's part, since a
    number takes every hex digit that follows."""
    out = ""
    for c in text:
        if 0x20 <= c < 0x7F:
            out += chr(c).replace("\\", "\\\\").replace('"', '\\"').replace("?", "\\?")
        elif c == 0x2014:
            out += chr(92) + 'x2014" u"'
        elif c >= 0xA0:
            out += chr(92) + "u%04X" % c
        else:
            sys.exit("an accent makes the control character 0x%02X" % c)
    return ('u"%s"' % out).removesuffix(' u""')


def wrap(items, width=118):
    lines, line = [], "   "
    for item in items:
        if line.strip() and len(line) + len(item) + 2 > width:
            lines.append(line)
            line = "   "
        line += " " + item + ","
    lines.append(line.rstrip(","))
    return lines


def changes(us, layout, kept):
    """What a layout changes in the US one: scan codes, keys, accents and the
    texts of more than one character."""
    scans = [(s, layout.scans[s]) for s in range(1, 0x80)
             if layout.scans[s] != us.scans[s] and s not in kept]
    if any(0x47 <= s <= 0x53 for s, vk in scans):
        sys.exit("a layout moves the number pad")
    keys, texts = [], []
    for vk in range(1, 0xFF):
        caps, four, caps_two = layout.key(vk)
        if (caps, four, caps_two) == us.key(vk):
            continue
        if four == [None] * 4 and us.key(vk)[1] == [None] * 4:
            continue
        dead = sum(1 << n for n in range(4) if four[n] and four[n][0] == "dead")
        chars = [NONE if c is None else LIGATURE if c[0] == "text" else c[1] for c in four]
        if caps_two and any(c and c[0] == "text" for c in caps_two):
            sys.exit("Caps Lock types a text")
        keys.append((vk, caps, dead, chars))
        if caps & SGCAPS:
            keys.append((0xFF, 0, sum(1 << n for n in range(2) if caps_two[n] and caps_two[n][0] == "dead"),
                         [NONE if c is None else c[1] for c in caps_two] + [NONE, NONE]))
        texts += [(vk, n, c[1]) for n, c in enumerate(four) if c and c[0] == "text"]
    accents = {c[1] for vk in range(1, 0xFF) for c in layout.key(vk)[1] + (layout.key(vk)[2] or []) if c and c[0] == "dead"}
    dead = [(a, [c for pair in layout.dead[a] for c in pair]) for a in sorted(layout.dead) if a in accents]
    return scans, keys, dead, texts


def render(rows):
    us, seen, out, table = rows[0][4], {}, [], []

    def array(kind, name, head, items, end):
        """Writes one list, or names the earlier one that is the same."""
        if not items:
            return "no_" + kind
        body = "\n".join(wrap(items + [end]))
        if (kind, body) not in seen:
            seen[kind, body] = name + "_" + kind
            out.append("static const %s = {\n%s\n};" % (head % (name + "_" + kind), body))
        return seen[kind, body]

    for handle, title, klid, dll, layout, kept in rows[1:]:
        name = dll.replace(".dll", "").replace("kbd", "", 1)
        name = "layout_" + name
        scans, keys, dead, texts = changes(us, layout, kept)
        fields = [
            array("scans", name, "uint16_t %s[][2]", ["{ 0x%02X, 0x%02X }" % s for s in scans], "{ 0xFFFF, 0 }"),
            array("keys", name, "struct layout_key %s[]",
                  ["{ 0x%02X, %d, %d, { %s } }" % (vk, caps, d, ", ".join("NK" if c == NONE else "TX" if c == LIGATURE
                                                                           else number(c) for c in chars))
                   for vk, caps, d, chars in keys], "{ 0 }"),
            array("dead", name, "struct layout_dead %s[]", ["{ %s, %s }" % (number(a), wide(p)) for a, p in dead], "{ 0 }"),
            array("texts", name, "struct layout_text %s[]",
                  ["{ 0x%02X, %d, %s }" % (vk, n, wide(text)) for vk, n, text in texts], "{ 0 }"),
        ]
        table.append("    { 0x%08X, %s }, /* %s */" % (handle, ", ".join(fields), klid.upper() + " " + title.split(" (")[0]))
    return "\n".join(out + ["static const struct layout layouts[] = {"] + table + ["};"]) + "\n"


def render_list(rows):
    """KeyboardLayouts.cs's list: the handle and the name. The parenthesis in
    one Polish and one Romanian name goes by its number, since a search for
    British spellings takes the word after it for one."""
    def text(name):
        return "".join(c if c.isascii() else chr(92) + "u%04X" % ord(c) for c in name).replace(
            "(Pr", chr(92) + "u0028Pr")
    return "\n".join('            new(0x%08X, "%s"),' % (row[0], text(row[1])) for row in rows) + "\n"


def answers(rows):
    """One line for each layout and key: the scan code, its virtual key, the
    first scan code of that virtual key, and the characters without and with
    Caps Lock. Then one line for each accent and each character of the
    layout's keys it changes. The US layout is not here: the shim's own table
    of it follows Wine, where Shift with Caps Lock types a capital."""
    def show(c):
        if c is None:
            return "-"
        if c[0] == "text":
            return "+".join("%04X" % x for x in c[1])
        return ("~%04X" if c[0] == "dead" else "%04X") % c[1]

    for handle, title, klid, dll, layout, kept in rows[1:]:
        scans = [rows[0][4].scans[s] if s in kept else vk for s, vk in enumerate(layout.scans)]
        typed, accents = set(), set()
        for s in range(1, 0x80):
            vk = scans[s]
            if not vk or 0x47 <= s <= 0x53 or vk in (0x10, 0x11, 0x12):
                continue
            caps, four, caps_two = layout.key(vk)
            typed |= {c[1] for c in four if c and c[0] != "text"}
            accents |= {c[1] for c in four if c and c[0] == "dead"}
            upper = list(four)
            if caps & SGCAPS:
                upper[:2] = caps_two
            elif caps & CAPLOK:
                upper[:2] = [four[1], four[0]]
            if caps & CAPLOKALTGR:
                upper[2:] = [four[3], four[2]]
            yield "%08X %02X %02X %02X %s | %s" % (handle, s, vk, scans.index(vk), " ".join(map(show, four)),
                                                    " ".join(map(show, upper)))
        for accent in layout.dead:
            for base, composed in layout.dead[accent]:
                if accent in accents and base in typed:
                    yield "%08X %04X %04X %04X" % (handle, accent, base, composed)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--answers", action="store_true")
    ap.add_argument("--check", nargs=2)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    rows = layouts()
    if a.check:
        bad = 0
        for path, want in zip(a.check, (render(rows), render_list(rows))):
            with open(path, encoding="utf-8") as f:
                if want not in f.read().replace("\r\n", "\n"):
                    print("%s does not hold what keylayouts.py makes" % path)
                    bad = 1
        if not bad:
            print("the layouts match (%d of them)" % len(rows))
        return bad
    if a.answers:
        print("\n".join(sorted(set(answers(rows)))))
        return 0
    sys.stdout.write(render_list(rows) if a.list else render(rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
