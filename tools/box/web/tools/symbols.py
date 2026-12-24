"""Writes controls/symbols.js: the outlines of the Fluent UI System Icons the
page draws, read from the two icon fonts WPF-UI 4.3.0 ships
(src/Wpf.Ui/Resources/Fonts/FluentSystemIcons-Regular.ttf and -Filled.ttf,
MIT, Copyright (c) 2020 Microsoft Corporation). The box serves no font files
(model/PageServer.cs, ContentType), so each icon goes to the page as an SVG
path instead of a glyph. A name is WPF-UI's (SymbolRegular.cs, SymbolFilled.cs), and its
code point is read from the same file.

Usage: python -I -B symbols.py WPFUI_CLONE OUT_JS [NAME | NAME:filled] ...
With no names it writes the set below. The script needs nothing outside
Python's own library.
"""
import os
import re
import struct
import sys

DEFAULT = [
    "ChevronDown24", "ChevronUp24", "ChevronUpDown24", "Dismiss24", "Add24", "Search24",
    "Games24", "Keyboard24", "MusicNote224", "HeadsetVr24",
    "Info24:filled", "CheckmarkCircle24:filled", "ErrorCircle24:filled", "DismissCircle24:filled",
    # PadForge's own (PadPage.xaml 3151, WPF-UI CheckBox.xaml 91).
    "Filter24", "Checkmark48",
    # Stand-ins for glyphs of Segoe MDL2 Assets, a Windows font that cannot
    # ship: E72C on every reset button (App.xaml 755, PadPage.xaml 278), E962
    # Mouse (DeviceTypeGlyph.cs 28, PadPage.xaml 6476), and E7C8 Record and
    # E71A Stop (MappingItem.cs 1191).
    "ArrowClockwise24", "CursorClick24", "Record24", "RecordStop24",
    # More stand-ins: E767 Audio and EFA5 Touchpad, two of the stage chips
    # (InputService.cs 4704-4705), and E738, the palette's remove button
    # (PadPage.xaml 6049). Its add button, E710 (6101), takes Add24.
    "Speaker224", "Tablet24", "Subtract24",
    # The stand-ins KindIcon draws for the device kinds whose Segoe MDL2
    # glyphs cannot ship (controls.js, KindIcon): NFC, consumer control,
    # headset motion, microphone, handheld and system motion, head tracker,
    # web menus, telemetry, Twitch chat and Program.
    "ArrowSwap24", "MoviesAndTv24", "Headphones24", "Mic24", "Laptop24", "Person24",
    "Grid24", "Gauge24", "ChatMultiple24", "Braces24",
    # The pad page's view toggle, E8B9 Photo and F158 for the 3D view
    # (PadPage.xaml 3640, PadPage.xaml.cs 937), and E946 Info on its refusal
    # line (3676).
    "Image24", "Cube24", "Info24",
    # Motion & Touch's lines: E7AD Rotate (8792, 9552), E815 and EDA4 (9051,
    # 10072), E7E8 (9078), EAFC (9328), E809 (9432), E8B4 (9508), E774 (9591),
    # E8B0 (9999), F271 (10202), ED5F (10253), F4A5 (10481) and E877.
    "ArrowRotateClockwise24", "TapSingle24", "Power24", "ArrowTrending24", "Table24",
    "Orientation24", "Globe24", "Cursor24", "HandPoint24", "SwipeRight24", "Sparkle24",
    "PhoneVibrate24",
    # Lights & Sound: E706 Brightness on the Guide Button LED line (12276) and
    # Keep Awake (4906), and E781, KindIcon's lighting glyph (6785, 10715).
    "BrightnessHigh24", "LightbulbFilament24",
    # Rumble & Haptics: E72A Forward, a straight arrow, on the Trigger Routing
    # card (PadPage.xaml 7170), and E7F5, a speaker cabinet with two drivers,
    # on the Bass Shakers card (8544), which SpeakerBox24 stands in for.
    "ArrowRight24", "SpeakerBox24",
    # The controller views' Mapping Annotations button: E8EC Tag
    # (ControllerModelView.xaml 80, ControllerModel2DView.xaml 49).
    "Tag24",
    # Lights & Sound: EF31 on Indicator LEDs (11927), a traffic light, which
    # Fluent lacks. E790 and E74D on the Key Colors buttons (12645, 12660),
    # F404 Parametric EQ (13181), EC48 Limiter (13339), EC4F Sound Macros
    # and Open Macro (13371, 13389) and E8B7 Sound Packages (13402). E7E8 on
    # Control and LED Strips (12202, 12332) takes Power24.
    "GridCircles24", "Color24", "Delete24", "DataBarVertical24", "TopSpeed24",
    "MusicNote124", "Folder24",
    # The scroll bar's arrows, which WPF-UI's ScrollBar.xaml draws filled
    # (39-46): CaretUp24 and CaretDown24 on a vertical bar (135, 164),
    # CaretLeft24 and CaretRight24 on a horizontal one (255, 282).
    "CaretUp24:filled", "CaretDown24:filled", "CaretLeft24:filled", "CaretRight24:filled",
    # Devices: Pair a Controller's Bluetooth24 (DevicesPage.xaml 638), and
    # EyeOff24 on Hide from List and Eye24 on Show in List (1063, 1073).
    "Bluetooth24", "EyeOff24", "Eye24",
    # The macro editor's steps: E75C on the Clear button beside a step's
    # source Record button (PadPage.xaml 14651) and E8C8 on Duplicate (16166).
    "Eraser24", "Copy24",
    # Extras' Remote Play: EA6C, a phone before a screen (ExtrasPage.xaml,
    # RemotePlayTile).
    "PhoneDesktop24",
    # The touchpad's Stick / D-Pad Output line (PadPage.xaml 9903). PadForge
    # draws TouchpadStickIconGeometry (ControllerIcons.xaml 57), an outline
    # taken from Segoe Fluent Icons' F108 (PadForge 1e6296568), which cannot
    # ship. Joystick20 is the nearest Fluent symbol, not the same shape.
    "Joystick20",
    # The battery's picture before its level under Add a Controller's Driven
    # By (AddControllerView.xaml 20, Common/BatteryGlyphs.cs 31-38): Battery0
    # to Battery10 for E850 to E859 and E83F, and BatteryCharge24, a battery
    # with a bolt and no level, for the eleven charging glyphs.
    "Battery024", "Battery124", "Battery224", "Battery324", "Battery424", "Battery524",
    "Battery624", "Battery724", "Battery824", "Battery924", "Battery1024", "BatteryCharge24",
    # The pad page's assignment offer: E8DE, a door with an arrow into it
    # (PadPage.xaml 2849).
    "DoorArrowLeft24",
    # Extras: E969, a device sending, on Remote Link's tile and badge
    # (ExtrasPage.xaml 450 and 1375), which Router24 stands in for, and
    # E700, GlobalNavButton, on the Overlays' (476 and 1793), which
    # Navigation24 stands in for, and E7F4, TVMonitor, on the Screen
    # Overlay's (496 and 2444), which Tv24 stands in for.
    "Router24", "Navigation24", "Tv24",
    # Extras: E81D Location, a ring with four ticks, on the Crosshair's tile
    # and badge (ExtrasPage.xaml, CrosshairTile and CrosshairPage), which
    # MyLocation20 stands in for.
    "MyLocation20",
    # Devices: E7BA Warning on the flyout before input blocking turns on
    # (DevicesPage.xaml.cs 822-823), which Warning24 stands in for.
    "Warning24",
    # The title bar's Full Screen: E740, FullScreen, and E73F, BackToWindow
    # (MainWindow.xaml 208, MainWindow.xaml.cs 6852 and 6877), which
    # FullScreenMaximize24 and FullScreenMinimize24 stand in for.
    "FullScreenMaximize24", "FullScreenMinimize24",
    # Extras: E8A3 ZoomIn on the Magnifier's tile and badge (ExtrasPage.xaml),
    # which ZoomIn24 stands in for.
    "ZoomIn24",
    # Extras: E9F5 Processing, two gears that turn each other, on
    # Automation's tile and badge (ExtrasPage.xaml 521 and 3132), which
    # SettingsCogMultiple24 stands in for. The connected mark's E839
    # Ethernet (MainWindow.xaml 163), which PlugConnected24 stands in for.
    "SettingsCogMultiple24", "PlugConnected24",
    # Extras: ECF0 WiredUSB, a plug, on Plugins' tile and badge
    # (ExtrasPage.xaml 527 and 3676), which UsbPlug24 stands in for.
    "UsbPlug24",
    # The media and browser keys of a keyboard's picture (MediaGlyph,
    # KBMPreviewView.xaml.cs 551-572): E74F, E993, E768, E71A, E892, E893,
    # E8EF, E715, E80F and E734. The rest of its glyphs are above.
    "SpeakerMute24", "Speaker124", "Play24", "Stop24", "Previous24", "Next24",
    "Calculator24", "Mail24", "Home24", "Star24",
    # The profile overlay on the box's own display: E8F1, E895 and E73E
    # (ProfileSwitchOverlay.xaml.cs), which model/screen/OverlayLayers.cs
    # draws with these outlines.
    "Library24", "ArrowSync24", "Checkmark24",
]


class Font:
    def __init__(self, path):
        with open(path, "rb") as f:
            self.d = f.read()
        n = struct.unpack(">H", self.d[4:6])[0]
        self.t = {}
        for i in range(n):
            tag, _, off, ln = struct.unpack(">4sIII", self.d[12 + 16 * i:28 + 16 * i])
            self.t[tag.decode("latin-1")] = (off, ln)
        head = self.t["head"][0]
        self.em = struct.unpack(">H", self.d[head + 18:head + 20])[0]
        self.long_loca = struct.unpack(">h", self.d[head + 50:head + 52])[0] == 1
        hhea = self.t["hhea"][0]
        self.ascent, self.descent = struct.unpack(">hh", self.d[hhea + 4:hhea + 8])
        self.nhm = struct.unpack(">H", self.d[hhea + 34:hhea + 36])[0]
        self.cmap = self._cmap()

    def _cmap(self):
        base = self.t["cmap"][0]
        n = struct.unpack(">H", self.d[base + 2:base + 4])[0]
        for i in range(n):
            pid, eid, off = struct.unpack(">HHI", self.d[base + 4 + 8 * i:base + 12 + 8 * i])
            sub = base + off
            if pid == 3 and eid == 10 and struct.unpack(">H", self.d[sub:sub + 2])[0] == 12:
                groups = struct.unpack(">I", self.d[sub + 12:sub + 16])[0]
                table = []
                for g in range(groups):
                    table.append(struct.unpack(">III", self.d[sub + 16 + 12 * g:sub + 28 + 12 * g]))
                return table
        raise ValueError("no format 12 cmap")

    def glyph_id(self, cp):
        for start, end, gid in self.cmap:
            if start <= cp <= end:
                return gid + cp - start
        raise KeyError(hex(cp))

    def advance(self, gid):
        hmtx = self.t["hmtx"][0]
        i = min(gid, self.nhm - 1)
        return struct.unpack(">H", self.d[hmtx + 4 * i:hmtx + 4 * i + 2])[0]

    def _loca(self, gid):
        loca = self.t["loca"][0]
        if self.long_loca:
            a, b = struct.unpack(">II", self.d[loca + 4 * gid:loca + 4 * gid + 8])
        else:
            a, b = struct.unpack(">HH", self.d[loca + 2 * gid:loca + 2 * gid + 4])
            a, b = a * 2, b * 2
        return a, b

    def contours(self, gid, dx=0, dy=0):
        """The glyph's contours as lists of (x, y, on_curve)."""
        a, b = self._loca(gid)
        if a == b:
            return []
        g = self.t["glyf"][0] + a
        nc = struct.unpack(">h", self.d[g:g + 2])[0]
        p = g + 10
        if nc < 0:
            out = []
            while True:
                flags, sub = struct.unpack(">HH", self.d[p:p + 4])
                p += 4
                if flags & 1:
                    x, y = struct.unpack(">hh", self.d[p:p + 4])
                    p += 4
                else:
                    x, y = struct.unpack(">bb", self.d[p:p + 2])
                    p += 2
                if flags & 8:
                    p += 2
                elif flags & 0x40:
                    p += 4
                elif flags & 0x80:
                    p += 8
                if not flags & 2:
                    raise ValueError("point-matched component")
                out += self.contours(sub, dx + x, dy + y)
                if not flags & 0x20:
                    return out
        ends = struct.unpack(">%dH" % nc, self.d[p:p + 2 * nc])
        p += 2 * nc
        p += 2 + struct.unpack(">H", self.d[p:p + 2])[0]
        count = ends[-1] + 1
        flags = []
        while len(flags) < count:
            f = self.d[p]
            p += 1
            flags.append(f)
            if f & 8:
                flags += [f] * self.d[p]
                p += 1
        xs, ys = [], []
        for coords, short, same in ((xs, 2, 16), (ys, 4, 32)):
            v = 0
            for f in flags[:count]:
                if f & short:
                    step = self.d[p]
                    p += 1
                    v += step if f & same else -step
                elif not f & same:
                    v += struct.unpack(">h", self.d[p:p + 2])[0]
                    p += 2
                coords.append(v)
        out, start = [], 0
        for e in ends:
            out.append([(xs[i] + dx, ys[i] + dy, bool(flags[i] & 1)) for i in range(start, e + 1)])
            start = e + 1
        return out


def svg_path(font, gid):
    """TrueType quadratic contours as SVG path data in a box of the em's
    width and the ascent-to-descent height, y down."""
    top = font.ascent

    def pt(x, y):
        return "%g %g" % (x, top - y)

    parts = []
    for c in font.contours(gid):
        if not c:
            continue
        # Start on an on-curve point, or at the midpoint of two off-curve ones.
        k = next((i for i, q in enumerate(c) if q[2]), None)
        if k is None:
            a, b = c[0], c[1]
            first = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, True)
            c = c[1:] + c[:1]
        else:
            c = c[k:] + c[:k]
            first = c[0]
            c = c[1:]
        parts.append("M" + pt(first[0], first[1]))
        ctrl = None
        for x, y, on in c + [first]:
            if on:
                parts.append(("Q%s %s" % (pt(*ctrl), pt(x, y))) if ctrl else ("L" + pt(x, y)))
                ctrl = None
            elif ctrl:
                mx, my = (ctrl[0] + x) / 2, (ctrl[1] + y) / 2
                parts.append("Q%s %s" % (pt(*ctrl), pt(mx, my)))
                ctrl = (x, y)
            else:
                ctrl = (x, y)
        if ctrl:
            parts.append("Q%s %s" % (pt(*ctrl), pt(first[0], first[1])))
        parts.append("Z")
    return "".join(parts)


def code_points(cs_file):
    table = {}
    with open(cs_file, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*(\w+) = 0x([0-9A-Fa-f]+),", line)
            if m:
                table[m.group(1)] = int(m.group(2), 16)
    return table


def main():
    clone, out = sys.argv[1], sys.argv[2]
    names = sys.argv[3:] or DEFAULT
    src = os.path.join(clone, "src", "Wpf.Ui")
    sets = {}
    for style, font_file, cs in (("regular", "FluentSystemIcons-Regular.ttf", "SymbolRegular.cs"),
                                 ("filled", "FluentSystemIcons-Filled.ttf", "SymbolFilled.cs")):
        sets[style] = (Font(os.path.join(src, "Resources", "Fonts", font_file)),
                       code_points(os.path.join(src, "Controls", cs)), {})
    for spec in names:
        name, _, style = spec.partition(":")
        style = style or "regular"
        font, cps, got = sets[style]
        gid = font.glyph_id(cps[name])
        got[name] = svg_path(font, gid)
    font = sets["regular"][0]
    width, height = font.advance(font.glyph_id(sets["regular"][1]["ChevronDown24"])), font.ascent - font.descent
    lines = [
        "// Icon outlines from Fluent UI System Icons (MIT, Copyright (c) 2020",
        "// Microsoft Corporation), read from FluentSystemIcons-Regular.ttf and",
        "// FluentSystemIcons-Filled.ttf as WPF-UI 4.3.0 ships them",
        "// (src/Wpf.Ui/Resources/Fonts). The names and code points are WPF-UI's",
        "// (src/Wpf.Ui/Controls/SymbolRegular.cs and SymbolFilled.cs). Written by",
        "// tools/symbols.py: run it again to add an icon, and do not edit by hand.",
        "(function (global) {",
        '    "use strict";',
        "    global.BoxSymbols = {",
        "        box: [%d, %d]," % (width, height),
    ]
    for style in ("regular", "filled"):
        got = sets[style][2]
        lines.append("        %s: {" % style)
        for name in sorted(got):
            lines.append('            %s: "%s",' % (name, got[name]))
        lines.append("        },")
    lines += ["    };", "})(window);", ""]
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print("wrote", out, sum(len(s[2]) for s in sets.values()), "icons, box", width, height,
          "em", font.em, "ascent", font.ascent, "descent", font.descent)


if __name__ == "__main__":
    main()
