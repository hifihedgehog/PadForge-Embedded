#!/usr/bin/env python3
"""Writes StockLooks.g.cs, the colors and brushes of the dictionaries that
PadForge's App.xaml merges into the application's resources (App.xaml
15-285): WPF UI's theme dictionary, Light or Dark, its controls dictionary,
and PadForge's own after them. The box loads no XAML, so it takes them from
this file (StockLooks.cs).

    python stocklooks.py WPFUI_SRC PADFORGE_APP COMMIT OUT

WPFUI_SRC is src/Wpf.Ui of a WPF UI clone at the version PadForge takes
(PadForge.App.csproj: WPF-UI 4.3.0). PADFORGE_APP is PadForge.App of the
PadForge tree the box builds, and COMMIT the start of that tree's commit
(PFCOMMIT in tools/box/padforge.source). No build step runs this script, so
run it whenever the box moves to another PadForge commit, or the colors stay
those of the old one.

A brush whose Color is {StaticResource K} takes K's value from its own file.
A brush whose Color is {DynamicResource K}, or a StaticResource its file does
not define, follows K through the application's resources when it is read.
Every other kind of entry is left out and counted."""
import os
import re
import sys
import xml.etree.ElementTree as ET

P = "{http://schemas.microsoft.com/winfx/2006/xaml/presentation}"
X = "{http://schemas.microsoft.com/winfx/2006/xaml}"
NAMED = {"Transparent": 0x00FFFFFF, "White": 0xFFFFFFFF, "Black": 0xFF000000}
REF = re.compile(r"^\{(StaticResource|DynamicResource)\s+(?:ResourceKey=)?([^}\s]+)\s*\}$")


def argb(text):
    t = text.strip()
    if t in NAMED:
        return NAMED[t]
    if not t.startswith("#"):
        return None
    h = t[1:]
    if len(h) == 3:
        h = "F" + h
    if len(h) == 4:
        h = "".join(c * 2 for c in h)
    if len(h) == 6:
        h = "FF" + h
    if len(h) != 8 or not re.fullmatch(r"[0-9A-Fa-f]{8}", h):
        return None
    return int(h, 16)


class Dictionary:
    def __init__(self, name, cite):
        self.name, self.cite = name, cite
        self.lines, self.left = [], {}
        self.colors = {}

    def note(self, why):
        self.left[why] = self.left.get(why, 0) + 1


def color_of(value, dictionary, follows):
    """A literal's ARGB, a same-file StaticResource's, or a key to follow."""
    a = argb(value)
    if a is not None:
        return ("lit", a)
    m = REF.match(value.strip())
    if not m:
        return None
    kind, key = m.groups()
    if kind == "StaticResource" and key in dictionary.colors:
        return ("lit", dictionary.colors[key])
    follows.add(key)
    return ("key", key)


def lit(v):
    return f"0x{v:08X}"


def read(path, dictionary, root=None):
    """The keyed colors and brushes among a ResourceDictionary's children,
    in file order. Merged dictionaries inside it are not read."""
    if root is None:
        root = ET.parse(path).getroot()
    follows = set()
    for el in root:
        if not isinstance(el.tag, str):
            continue
        key = el.get(X + "Key")
        if key is None:
            continue
        tag = el.tag[len(P):] if el.tag.startswith(P) else el.tag
        if tag == "Color":
            a = argb(el.text or "")
            if a is None:
                dictionary.note("a Color that is no literal")
                continue
            dictionary.colors[key] = a
            dictionary.lines.append(f'        d["{key}"] = C({lit(a)});')
        elif tag == "SolidColorBrush":
            c = color_of(el.get("Color", "#00000000"), dictionary, follows)
            if c is None:
                dictionary.note("a SolidColorBrush whose Color is no literal or resource")
                continue
            op = el.get("Opacity")
            tail = f", {float(op)!r}" if op is not None else ""
            if c[0] == "lit":
                dictionary.lines.append(f'        d["{key}"] = B({lit(c[1])}{tail});')
            else:
                dictionary.lines.append(f'        d["{key}"] = F("{c[1]}"{tail});')
        elif tag in ("LinearGradientBrush", "RadialGradientBrush"):
            stops = []
            for s in el.iter(P + "GradientStop"):
                c = color_of(s.get("Color", "#00000000"), dictionary, follows)
                if c is None or c[0] != "lit":
                    stops = None
                    break
                stops.append(f"({lit(c[1])}, {float(s.get('Offset', '0'))!r})")
            if not stops:
                dictionary.note(f"a {tag} with a stop that is no literal or same-file color")
                continue
            op = el.get("Opacity")
            mode = el.get("MappingMode", "RelativeToBoundingBox")
            if tag == "LinearGradientBrush":
                sp = el.get("StartPoint", "0,0")
                ep = el.get("EndPoint", "1,1")
                dictionary.lines.append(
                    f'        d["{key}"] = L(BrushMappingMode.{mode}, new Point({sp}), new Point({ep}), {float(op or 1)!r}, '
                    + ", ".join(stops) + ");")
            else:
                ce = el.get("Center", "0.5,0.5")
                go = el.get("GradientOrigin", "0.5,0.5")
                rx = float(el.get("RadiusX", "0.5"))
                ry = float(el.get("RadiusY", "0.5"))
                dictionary.lines.append(
                    f'        d["{key}"] = Q(BrushMappingMode.{mode}, new Point({ce}), new Point({go}), {rx!r}, {ry!r}, {float(op or 1)!r}, '
                    + ", ".join(stops) + ");")
        else:
            dictionary.note(tag)
    return follows


def merged_of(root):
    md = root.find(P + "ResourceDictionary.MergedDictionaries")
    return [] if md is None else [el for el in md if isinstance(el.tag, str)]


def main():
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    wpfui, app, commit, out = sys.argv[1:]
    dicts, follows = [], {}

    def one(name, cite, path, root=None):
        d = Dictionary(name, cite)
        follows[name] = read(path, d, root)
        dicts.append(d)
        return d

    one("Light", "src/Wpf.Ui/Resources/Theme/Light.xaml", os.path.join(wpfui, "Resources/Theme/Light.xaml"))
    one("Dark", "src/Wpf.Ui/Resources/Theme/Dark.xaml", os.path.join(wpfui, "Resources/Theme/Dark.xaml"))

    # ui:ControlsDictionary is Resources/Wpf.Ui.xaml, whose merged files are
    # read in order into one dictionary, a later file's key over an earlier's,
    # as lookup takes the last merged dictionary first.
    controls = Dictionary("Controls", "src/Wpf.Ui/Resources/Wpf.Ui.xaml and the files it merges")
    controls_root = ET.parse(os.path.join(wpfui, "Resources/Wpf.Ui.xaml")).getroot()
    seen = {}
    controls_follows = set()
    for el in merged_of(controls_root):
        src = el.get("Source", "")
        m = re.match(r"pack://application:,,,/Wpf\.Ui;component/(.+)$", src)
        if not m:
            controls.note("a merged dictionary with no Wpf.Ui source")
            continue
        part = Dictionary(m.group(1), m.group(1))
        controls_follows |= read(os.path.join(wpfui, m.group(1)), part)
        for line in part.lines:
            k = line.split('"')[1]
            seen[k] = line
        for why, n in part.left.items():
            controls.left[why] = controls.left.get(why, 0) + n
    controls.lines = list(seen.values())
    follows["Controls"] = controls_follows
    dicts.append(controls)

    # App.xaml's merged dictionaries after the two of WPF UI (App.xaml 16-285).
    app_root = ET.parse(os.path.join(app, "App.xaml")).getroot()
    rd = app_root.find(P + "Application.Resources/" + P + "ResourceDictionary")
    app_merged = merged_of(rd)
    names = []
    for i, el in enumerate(app_merged[2:], start=2):
        src = el.get("Source")
        if src:
            rel = src.lstrip("/")
            names.append(one(f"App{i}", f"PadForge.App/{rel}, App.xaml's merged dictionary {i}", os.path.join(app, rel)).name)
        else:
            names.append(one(f"App{i}", f"PadForge.App/App.xaml, its merged dictionary {i}", None, el).name)
    own = Dictionary("AppOwn", "PadForge.App/App.xaml, its own entries")
    follows["AppOwn"] = read(None, own, rd)
    dicts.append(own)

    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Made by stocklooks.py from WPF UI 4.3.0 (lepoco/wpfui, MIT) and from\n")
        f.write(f"// PadForge's App.xaml and the files it merges at {commit}. Run it again\n")
        f.write("// when either changes. Do not edit.\n")
        f.write("using System.Windows;\nusing System.Windows.Media;\n\nnamespace BoxModel;\n\n")
        f.write("internal static partial class StockLooks\n{\n")
        f.write("    /// <summary>The App.xaml merged dictionaries after WPF UI's two, in\n")
        f.write("    /// order.</summary>\n")
        f.write("    static readonly System.Action<ResourceDictionary>[] AppMerged = { " + ", ".join(names) + " };\n")
        for d in dicts:
            f.write(f"\n    // {d.cite}: {len(d.lines)} entries.")
            shown = {why: n for why, n in d.left.items() if why.startswith("a ") or why.endswith(("Brush", "Color"))}
            other = sum(d.left.values()) - sum(shown.values())
            parts = [f"{n} {why}" for why, n in sorted(shown.items())]
            if other:
                parts.append(f"{other} of other kinds")
            if parts:
                f.write(" Left out: " + ", ".join(parts) + ".")
            f.write("\n")
            f.write(f"    static void {d.name}(ResourceDictionary d)\n    {{\n")
            for line in d.lines:
                f.write(line + "\n")
            f.write("    }\n")
        f.write("}\n")
    for d in dicts:
        print(f"{d.name}: {len(d.lines)} entries, left out {sum(d.left.values())}, follows {len(follows[d.name])}: {', '.join(sorted(follows[d.name]))}")


main()
