"""Writes data/scan-keys.js: the scan key a Windows key message carries for
each key a browser names by KeyboardEvent.code, from Chromium's key table.

Usage: python -I -B tools/scan-keys.py DOM_CODE_DATA OUT_JS

DOM_CODE_DATA is ui/events/keycodes/dom/dom_code_data.inc of a Chromium
checkout (BSD-style license, Copyright 2013 The Chromium Authors). Each of its
DOM_CODE rows gives a key's USB usage, its evdev and XKB codes, the scan code
Windows reports for it, its Mac code, its code string and its name. A row with
a code string and a Windows scan code goes into the table, the scan code in
the form PadForge's key picture reads from a key message (KeyLightsView.cs
763-768): the low byte, and 0x100 for the E0 form.
"""
import re
import sys

src, out = sys.argv[1:3]
with open(src, encoding="utf-8") as f:
    text = f.read()
row = re.compile(r'DOM_CODE\(\s*(0x[0-9a-fA-F]+)\s*,\s*(0x[0-9a-fA-F]+)\s*,\s*(0x[0-9a-fA-F]+)\s*,'
                 r'\s*(0x[0-9a-fA-F]+)\s*,\s*(0x[0-9a-fA-F]+)\s*,\s*("[^"]*"|NULL)\s*,\s*(\w+)\s*\)')
pairs = []
for usb, evdev, xkb, win, mac, code, name in row.findall(text):
    w = int(win, 16)
    if code == "NULL" or w == 0:
        continue
    if w > 0xFFFF or (w >> 8) not in (0x00, 0xE0):
        sys.exit(f"{code}: Windows scan code {win} is in no form the table knows")
    key = (w & 0xFF) | (0x100 if (w >> 8) == 0xE0 else 0)
    pairs.append((code.strip('"'), key, int(usb, 16)))
codes = [p[0] for p in pairs]
if len(set(codes)) != len(codes):
    sys.exit("a code string names two rows")
lines = [
    "// The scan key a Windows key message carries for each key a browser names",
    "// by KeyboardEvent.code, written by tools/scan-keys.py from Chromium's key",
    "// table (ui/events/keycodes/dom/dom_code_data.inc, BSD-style license,",
    "// Copyright 2013 The Chromium Authors). The low byte is the scan code, and",
    "// 0x100 marks the E0 form, as PadForge's key picture reads a key message",
    "// (KeyLightsView.cs 763-768).",
    "(function (global) {",
    "    \"use strict\";",
    "    global.BoxScanKeys = {",
]
for i, (code, key, usb) in enumerate(pairs):
    comma = "," if i < len(pairs) - 1 else ""
    lines.append(f"        {code}: 0x{key:03X}{comma} // usage 0x{usb:06X}")
lines += ["    };", "})(window);", ""]
with open(out, "w", encoding="ascii", newline="\n") as f:
    f.write("\n".join(lines))
print(f"{len(pairs)} keys")
