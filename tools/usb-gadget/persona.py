"""Compiles one controller from HIDMaestro's profile data into a persona file,
the input persona.c serves to a USB host through Raw Gadget.

Usage: python -I -B persona.py HIDMAESTRO_DIR PROFILE_ID OUTFILE [options]
  --hid-only            keep only the HID interface of an authored
                        configuration, renumbered 0. persona.c serves no USB
                        audio, so the DualSense's three audio interfaces are
                        left out.
  --index N             the transport index that answer patches read
                        (ValueSources "index" in HIDMaestro). Default 0.
  --in-interval N       replace bInterval of the streaming IN endpoint in both
                        configurations, for rows beyond the real pad's rate.
  --count-bytes OFFSET  put a 32-bit report counter at OFFSET of the input
                        report, in bytes no profile field writes.
  --count-sticks        put a 24-bit report counter in the leftStickX and
                        leftStickY fields, 12 bits each:
                        X = (count & 0xfff) - 2048, Y = ((count >> 12) & 0xfff) - 2048.

  --idle HEX            the idle input report of a derived HID device, in hex,
                        at the length of its longest input report.
Test options that change the presentation, each noted in the file:
  --connect-full        a high-speed device connects at full speed.
  --bcd-device N        bcdDevice. Windows keeps the Microsoft OS descriptor
                        answer per vendor ID, product ID and revision, so a
                        new revision makes it ask again.
  --serial TEXT         the serial string, in place of the host name. Windows
                        keys a device's node on IDs and serial, so a new serial
                        gets a new node and a new driver match.
  --ids VVVV:PPPP       the vendor and product IDs of an XUSB function, in
                        place of the profile's. With IDs outside the function's
                        inboxHardwareIds, its Microsoft OS descriptors are
                        served, as XusbFunction.Build serves them.
  --device-class CC,SS,PP  the device descriptor's class, subclass and protocol.
  --xusb-codes SS,PP    the subclass and protocol of the XUSB interface.
  --drop-xusb-descriptor  leave out the type 0x21 descriptor of the XUSB
                        interface, after the function's fields are written.
  --no-msos             serve no Microsoft OS descriptors.

A persona file holds the whole presentation as data: the device descriptor,
the configuration for each speed, the strings, each HID interface's class and
report descriptors, the feature answer table, the idle input report with the
fields that change in every report, and the Microsoft OS descriptors.
persona.c holds no controller bytes of its own.

The presentation is resolved as HIDMaestro's USB/IP backend resolves it
(sdk/HIDMaestro.Core/Internal/Usbip/UsbPresentation.cs): authored when the
profile's usbConfiguration carries device and configuration descriptors, the
XUSB function when its xinput block names xusbCompanion
(profiles/models/xusb-companion.json, chosen and filled as XusbFunction.cs
For and Build do), and derived HID otherwise. The derived kind is written for
a profile with no usbConfiguration at all, at full speed, as Derive builds it
(UsbPresentation.cs 193-353): pins, a high-speed derived device, and the GIP
and Bluetooth HID forms stop with a message. Its idle input report is given
with --idle, since the report builder (HidReportBuilder.cs) is not
written here.

One byte is changed for the board and noted in the file. Raw Gadget passes
the device descriptor through untouched, and dwc2 runs its control endpoint
with 64-byte packets, so a descriptor that declares less is served with 64
in bMaxPacketSize0, as usb-proxy does for such controllers (proxy.cpp,
ep0_loop). Manufacturer and product strings are neutral ("PadForge", "Test
pad"), and a serial string, where the device has one, is the board's host
name.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys

NEUTRAL = {1: "PadForge", 2: "Test pad"}
SUPPORTED_STUB_KEYS = {"id", "size", "sizes", "minLength", "data", "notify", "patch", "comment"}
SUPPORTED_PATCH_KEYS = {"at", "length", "encoding", "source"}
TICKS_PER_SECOND = 3000000  # 1/3 microsecond, the DualSense's unit (HMGamepadState.cs, SensorTimestamp)
# XInputSpec.cs, SubTypes
SUBTYPES = {"unknown": 0x00, "gamepad": 0x01, "wheel": 0x02, "arcadeStick": 0x03, "flightStick": 0x04,
            "dancePad": 0x05, "guitar": 0x06, "guitarAlternate": 0x07, "drumKit": 0x08,
            "guitarBass": 0x0B, "arcadePad": 0x13}
# XusbFunction.cs, ValueWidths
VALUE_WIDTHS = {"vid": 2, "pid": 2, "subType": 1, "information.vid": 2, "information.pid": 2}


def fail(text):
    sys.exit("persona.py: " + text)


def hexbytes(text):
    return bytes.fromhex(text.replace(" ", ""))


def hx(data):
    return " ".join("%02x" % b for b in data)


def number(text, what):
    try:
        return int(str(text), 0)
    except ValueError:
        fail("%s is %r, not a number" % (what, text))


class Sources:
    """Loads JSON files from the HIDMaestro checkout and keeps their hashes."""

    def __init__(self, root):
        self.root = root
        self.files = []

    def load(self, rel):
        with open(os.path.join(self.root, rel), "rb") as f:
            raw = f.read()
        self.files.append((rel.replace(os.sep, "/"), hashlib.sha256(raw).hexdigest()))
        return json.loads(raw.decode("utf-8"))

    def profile_path(self, profile_id):
        """The profile whose id field is profile_id. File names and ids
        differ for many profiles, and HIDMaestro finds a profile by its id."""
        hits = []
        for d, _, names in os.walk(os.path.join(self.root, "profiles")):
            if os.path.basename(d) == "models":
                continue
            for n in names:
                if not n.endswith(".json"):
                    continue
                path = os.path.join(d, n)
                try:
                    with open(path, encoding="utf-8") as f:
                        j = json.load(f)
                except (OSError, ValueError):
                    continue
                if isinstance(j, dict) and j.get("id") == profile_id:
                    hits.append(os.path.relpath(path, self.root))
        if len(hits) != 1:
            fail("%d profiles under %s have the id %s" % (len(hits), os.path.join(self.root, "profiles"), profile_id))
        return hits[0]


def descriptors(blob):
    """Splits a configuration blob into its descriptors."""
    out, i = [], 0
    while i < len(blob):
        n = blob[i]
        if n < 2 or i + n > len(blob):
            fail("a descriptor at byte %d has length %d, past the blob's %d bytes" % (i, n, len(blob)))
        out.append(bytearray(blob[i:i + n]))
        i += n
    return out


def normal_config(blob, what):
    """Checks a configuration or other-speed configuration and returns it as
    a configuration (type 2). persona.c writes the type each request asks for."""
    blob = bytearray(blob)
    if len(blob) < 9 or blob[0] != 9 or blob[1] not in (0x02, 0x07):
        fail("%s does not start with a configuration descriptor" % what)
    total = blob[2] | (blob[3] << 8)
    if total != len(blob):
        fail("%s declares wTotalLength %d and holds %d bytes" % (what, total, len(blob)))
    descriptors(blob)
    blob[1] = 0x02
    return bytes(blob)


def interface_groups(blob):
    """Returns the configuration header and a list of groups, each an
    interface descriptor and the descriptors after it up to the next one."""
    parts = descriptors(blob)
    header, groups = parts[0], []
    for d in parts[1:]:
        if d[1] == 0x04:
            groups.append([d])
        elif groups:
            groups[-1].append(d)
        else:
            fail("a descriptor of type 0x%02x comes before the first interface" % d[1])
    return header, groups


def hid_only(blob, interface_number):
    header, groups = interface_groups(blob)
    keep = [g for g in groups if g[0][2] == interface_number]
    if not keep:
        fail("the configuration has no interface %d" % interface_number)
    for g in keep:
        if g[0][5] != 0x03:
            fail("interface %d is class 0x%02x, not HID" % (interface_number, g[0][5]))
        g[0][2] = 0  # the one interface left, so its number is 0 (USB 2.0 9.6.5)
    body = b"".join(bytes(d) for g in keep for d in g)
    head = bytearray(header)
    total = len(head) + len(body)
    head[2], head[3] = total & 0xFF, total >> 8
    head[4] = 1
    return bytes(head) + body


def endpoints(blob):
    """Returns {address: (descriptor bytes, interface number)} for a configuration."""
    out, current = {}, None
    for d in descriptors(blob)[1:]:
        if d[1] == 0x04:
            current = d[2]
        elif d[1] == 0x05:
            if len(d) < 7:
                fail("endpoint 0x%02x has a %d-byte descriptor" % (d[2], len(d)))
            out[d[2]] = (bytes(d[:7]), current)
    return out


def set_interval(blob, address, interval):
    parts = descriptors(blob)
    hit = False
    for d in parts:
        if d[1] == 0x05 and d[2] == address:
            d[6] = interval
            hit = True
    if not hit:
        fail("no endpoint 0x%02x to set bInterval on" % address)
    return b"".join(bytes(d) for d in parts)


def string_indexes(device, configs):
    """The string indexes the descriptors name: the device's three, each
    configuration's iConfiguration and each interface's iInterface."""
    used = {device[14], device[15], device[16]}
    for c in configs:
        parts = descriptors(c)
        used.add(parts[0][6])
        used.update(d[8] for d in parts[1:] if d[1] == 0x04)
    used.discard(0)
    return used


def uses_report_ids(desc):
    """True when the HID report descriptor has a Report ID item (HID 1.11
    6.2.2.7, tag 1000 01 nn), walking the items so data bytes are skipped."""
    i = 0
    while i < len(desc):
        b = desc[i]
        if b == 0xFE:  # long item: bDataSize, bLongItemTag, data
            if i + 1 >= len(desc):
                fail("the report descriptor ends inside a long item")
            i += 3 + desc[i + 1]
            continue
        if (b & 0xFC) == 0x84:
            return True
        i += 1 + (4 if (b & 3) == 3 else b & 3)
    if i != len(desc):
        fail("the report descriptor's last item runs past its end")
    return False


def report_lengths(desc):
    """The longest input report's and the longest output report's lengths on
    the wire, and whether the descriptor declares an output report, counted
    as HIDMaestro's HidReportMap counts them (HidReportMap.cs 82-87, 194-231
    and 346): globals persist and stack with Push and Pop, each report ID of
    each kind counts its bits from zero, every Input, Output and Feature item
    adds its size times its count, constant or not, and a report's length is
    its data bytes and a report ID byte when the ID is not 0."""
    found, g, stack, i = {}, {"size": 0, "count": 0, "id": 0}, [], 0
    while i < len(desc):
        b = desc[i]
        if b == 0xFE:  # long item: bDataSize, bLongItemTag, data
            if i + 1 >= len(desc):
                fail("the report descriptor ends inside a long item")
            i += 3 + desc[i + 1]
            continue
        size = 4 if (b & 3) == 3 else b & 3
        if i + 1 + size > len(desc):
            fail("the report descriptor's last item runs past its end")
        data = int.from_bytes(desc[i + 1:i + 1 + size], "little")
        kind, tag = (b >> 2) & 3, b >> 4
        if kind == 0 and tag in (0x8, 0x9, 0xB):
            key = ({0x8: "input", 0x9: "output", 0xB: "feature"}[tag], g["id"])
            found[key] = found.get(key, 0) + g["size"] * g["count"]
        elif kind == 1:
            if tag == 0x7:
                g["size"] = data
            elif tag == 0x8:
                g["id"] = data
            elif tag == 0x9:
                g["count"] = data
            elif tag == 0xA:
                stack.append(dict(g))
            elif tag == 0xB and stack:
                g = stack.pop()
        i += 1 + size

    def longest(which):
        return max([(n + 7) // 8 + (1 if rid else 0) for (k, rid), n in found.items() if k == which], default=0)
    return longest("input"), longest("output"), any(k == "output" for k, _ in found)


def derive(profile, report_desc, rel):
    """The device descriptor and the full-speed configuration of a derived HID
    device with no pins, as UsbPresentation.Derive builds them (193-353):
    bcdUSB 0x0200, class 0, bMaxPacketSize0 64, the profile's IDs, bcdDevice
    its versionNumber or 0x0100, string 1 the manufacturer and 2 the product
    where the profile has them, 3 the serial, 4 a configuration string where
    it has one, one configuration of value 1, bus powered at 500 mA, one HID
    interface of class 3, subclass 0 and protocol 0 with the HID class
    descriptor 09 21 11 01 00 01 22 and the report descriptor's length, an
    interrupt IN endpoint 0x81 and, where an output report is declared, an
    interrupt OUT endpoint 0x01, each sized to its longest report, 1 ms
    apart. Answers the device, the configuration and the longest input
    report's length."""
    longest_in, longest_out, declares_output = report_lengths(report_desc)
    # DeviceOrchestrator.DriverInputReport (4244-4261): inputReportSize
    # where it is set, and an extended report's size.
    longest_in = max(longest_in, profile.get("inputReportSize") or 0)
    ext = profile.get("extendedReport") or {}
    longest_in = max(longest_in, ext.get("size") or 0)
    if longest_in <= 0:
        longest_in = 8
    if max(longest_in, longest_out) > 64:
        fail("%s derives a high-speed device, which is not written here" % rel)
    version = profile.get("versionNumber")
    bcd = number(version, "versionNumber") if version is not None else 0x0100
    vid, pid = number(profile["vid"], "vid"), number(profile["pid"], "pid")
    device = bytearray([18, 0x01, 0x00, 0x02, 0x00, 0x00, 0x00, 64, vid & 0xFF, vid >> 8, pid & 0xFF, pid >> 8,
                        bcd & 0xFF, bcd >> 8, 1 if profile.get("manufacturerString") else 0,
                        2 if profile.get("productString") else 0, 3, 1])
    i_config = 4 if profile.get("configurationString") else 0
    eps = [(0x81, min(longest_in, 64))]
    if declares_output:
        eps.append((0x01, min(max(1, longest_out), 64)))
    total = 9 + 9 + 9 + 7 * len(eps)
    config = bytearray([9, 0x02, total & 0xFF, total >> 8, 0x01, 0x01, i_config, 0x80, 250,
                        9, 0x04, 0x00, 0x00, len(eps), 0x03, 0x00, 0x00, 0x00,
                        9, 0x21, 0x11, 0x01, 0x00, 0x01, 0x22, len(report_desc) & 0xFF, len(report_desc) >> 8])
    for address, size in eps:
        config += bytes([7, 0x05, address, 0x03, size & 0xFF, size >> 8, 1])
    return device, config, longest_in


def bits(spec):
    lo, hi = (int(x) for x in spec.split("-"))
    if not 0 <= lo <= hi:
        fail("bit range %s" % spec)
    return lo, hi


def put_bits(report, byte, lo, hi, value):
    if hi > 7:
        fail("the bit range %d-%d at byte %d crosses into the next byte" % (lo, hi, byte))
    mask = ((1 << (hi - lo + 1)) - 1) << lo
    report[byte] = (report[byte] & ~mask & 0xFF) | ((value << lo) & mask)


def build_input(spec, counters):
    """The idle report from a report block's fields (a profile's extendedReport,
    or an XUSB function's report). Each field type gets its idle value here, and
    a type this script does not know stops it, since zero is not idle for every
    field: a hat's neutral is 8 and a lifted finger sets bit 7 (StateOps.cs in
    HIDMaestro, hat-octant and touchpad-finger). Returns the report and the
    bytes the fields write."""
    size = spec["size"]
    if size < 1:
        fail("the report has size %d" % size)
    report = bytearray(size)
    report[0] = number(spec["reportId"], "reportId")
    claimed = {0}
    for f in spec["fields"]:
        t, sem, b = f["type"], f.get("semantic"), f.get("byte")
        if b is None or not 0 < b < size:
            fail("field %s has byte %s outside the %d-byte report" % (f, b, size))
        width = 1
        if t == "uint8-axis":
            report[b] = f.get("center", 128)  # StateOps.cs: Int(keys, "center") ?? 128
        elif t in ("uint8-trigger", "uint8-pressure"):
            report[b] = 0
        elif t == "uint8":
            report[b] = f.get("initial", 0)
        elif t == "uint8-rolling":
            report[b] = f.get("initial", 0)
            counters.append("rolling %d 1" % b)
        elif t == "hat-octant":
            neutral = f.get("neutralValue", 8)
            if "bits" in f:
                put_bits(report, b, *bits(f["bits"]), neutral)
            else:
                report[b] = neutral
        elif t == "button-mask":
            if "bits" in f:
                width = bits(f["bits"])[1] // 8 + 1
            else:
                width = max(1, (len(f.get("buttons", [])) + 7) // 8)
        elif t == "bitfield":
            lo, hi = bits(f.get("bits", "0-7"))
            value = 0
            for j, name in enumerate(f.get("buttons", [])):
                if name == "batteryFull":
                    value |= 1 << j
            put_bits(report, b, lo, hi, value)
        elif t == "uint8-battery":
            lo, hi = bits(f.get("bits", "0-7"))
            put_bits(report, b, lo, hi, f.get("fullValue", 10))
        elif t == "int16-le":
            width = 2
        elif t == "int16-axis":
            width = 2
            center = (f.get("min", -32768) + f.get("max", 32767) + 1) // 2
            report[b], report[b + 1] = center & 0xFF, (center >> 8) & 0xFF
        elif t == "uint32-le":
            width = 4
            if sem == "sensorTimestamp":
                counters.append("clock %d 4 %d" % (b, TICKS_PER_SECOND))
        elif t == "touchpad-finger":
            width = 4
            report[b] = 0x80  # lifted, tracking ID 0
        else:
            fail("field type %s (byte %d) has no idle value in this script" % (t, b))
        if b + width > size:
            fail("field %s runs past the %d-byte report" % (f, size))
        claimed.update(range(b, b + width))
    return report, claimed


def feature_table(model, index):
    """The answer table as FeatureStubTable.cs builds and reads it: each
    entry's bytes padded with zeros to its size and patched at load, its sizes
    largest first, and the shortest request it serves."""
    lines = []
    for r in model.get("featureStubs", {}).get("reports", []):
        extra = set(r) - SUPPORTED_STUB_KEYS
        if extra:
            fail("feature answer %s uses %s, which this script does not handle" % (r.get("id"), sorted(extra)))
        rid = number(r["id"], "feature id")
        data = bytearray(hexbytes(r["data"]))
        sizes = sorted(r.get("sizes", []), reverse=True)
        size = max(sizes) if sizes else (r.get("size", 0) or len(data))
        min_length = min(sizes) if sizes else r.get("minLength", 0)
        if len(data) > size:
            fail("feature 0x%02x carries %d bytes for size %d" % (rid, len(data), size))
        data += bytes(size - len(data))
        for p in r.get("patch", []):
            if set(p) - SUPPORTED_PATCH_KEYS or p.get("encoding") != "uint8" or p.get("source") != "index" or p.get("length") != 1:
                fail("feature 0x%02x has a patch this script does not handle: %s" % (rid, p))
            data[p["at"]] = index & 0xFF
        lines.append("feature 0x%02x %d %d %s %s" % (rid, size, min_length,
                                                     ",".join(str(s) for s in sizes) if sizes else "-", hx(data)))
    return lines


def byte_list(text, count, what):
    """COUNT hex bytes separated by commas, as the test options take them."""
    parts = text.split(",")
    try:
        values = [int(p, 16) for p in parts]
    except ValueError:
        values = []
    if len(values) != count or not all(0 <= v <= 255 for v in values):
        fail("%s takes %d hex bytes separated by commas, not %r" % (what, count, text))
    return values


def xusb_variant(cfg, iface, a, notes):
    """The test changes to the XUSB interface of a configuration: its
    subclass and protocol, and its type 0x21 descriptor left out. The
    function's fields are written before this runs, so a field inside the
    left-out descriptor goes with it."""
    if not a.xusb_codes and not a.drop_xusb_descriptor:
        return bytes(cfg)
    header, groups = interface_groups(cfg)
    hit = [g for g in groups if g[0][2] == iface]
    if not hit:
        fail("the configuration has no interface %d" % iface)
    for g in hit:
        if a.xusb_codes:
            g[0][6], g[0][7] = byte_list(a.xusb_codes, 2, "--xusb-codes")
        if a.drop_xusb_descriptor:
            kept = [d for d in g[1:] if d[1] != 0x21]
            if len(kept) == len(g) - 1:
                fail("interface %d has no type 0x21 descriptor to leave out" % iface)
            g[1:] = kept
    if a.xusb_codes:
        notes.append("test change: XUSB interface %d subclass and protocol set to %s" % (iface, a.xusb_codes))
    if a.drop_xusb_descriptor:
        notes.append("test change: the type 0x21 descriptor of XUSB interface %d left out" % iface)
    body = b"".join(bytes(d) for g in groups for d in g)
    head = bytearray(header)
    total = len(head) + len(body)
    head[2], head[3] = total & 0xFF, total >> 8
    return bytes(head) + body


def subtype(xinput, xm):
    """XusbFunction.SubType: the profile's xinput.subType, or the XUSB model's default."""
    value = xinput.get("subType", xm["xusbAnswers"]["defaults"].get("subType", "gamepad"))
    if value in SUBTYPES:
        return SUBTYPES[value]
    n = number(value, "xinput.subType")
    if not 0 <= n <= 255:
        fail("xinput.subType %r is out of range" % value)
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("profile")
    ap.add_argument("out")
    ap.add_argument("--hid-only", action="store_true")
    ap.add_argument("--index", type=int, default=0)
    ap.add_argument("--in-interval", type=int)
    ap.add_argument("--count-bytes", type=int)
    ap.add_argument("--count-sticks", action="store_true")
    ap.add_argument("--connect-full", action="store_true")
    ap.add_argument("--bcd-device")
    ap.add_argument("--serial")
    ap.add_argument("--ids")
    ap.add_argument("--device-class")
    ap.add_argument("--xusb-codes")
    ap.add_argument("--drop-xusb-descriptor", action="store_true")
    ap.add_argument("--no-msos", action="store_true")
    ap.add_argument("--idle")
    a = ap.parse_args()

    src = Sources(a.root)
    rel = src.profile_path(a.profile)
    profile = src.load(rel)
    vid, pid = number(profile["vid"], "vid"), number(profile["pid"], "pid")
    notes, counters = [], []
    cfg = profile.get("usbConfiguration") or {}
    xinput = profile.get("xinput") or {}
    hid_iface = xusb_iface = None
    model = model_name = msos = report_desc = None

    if cfg.get("deviceDescriptor") and cfg.get("configurationDescriptor"):
        if a.ids or a.xusb_codes or a.drop_xusb_descriptor or a.no_msos:
            fail("--ids, --xusb-codes, --drop-xusb-descriptor and --no-msos are for an XUSB function")
        kind = "authored"
        device = bytearray(hexbytes(cfg["deviceDescriptor"]))
        main_cfg = normal_config(hexbytes(cfg["configurationDescriptor"]), "configurationDescriptor")
        other = cfg.get("otherSpeedConfigurationDescriptor")
        other = normal_config(hexbytes(other), "otherSpeedConfigurationDescriptor") if other else None
        speed = cfg.get("busSpeed", "full")
        hids = [i for i in cfg.get("interfaces", []) if i.get("function") == "hid"]
        if len(hids) != 1:
            fail("%s has %d interfaces whose function is hid, and this script serves one" % (rel, len(hids)))
        hid_iface = hids[0]["interfaceNumber"]
        if a.hid_only:
            main_cfg = hid_only(main_cfg, hid_iface)
            other = hid_only(other, hid_iface) if other else None
            notes.append("HID interface %d alone, renumbered 0. Left out: %s."
                         % (hid_iface, ", ".join("interface %d (%s)" % (i["interfaceNumber"], i.get("function"))
                                                 for i in cfg.get("interfaces", []) if i["interfaceNumber"] != hid_iface)))
            hid_iface = 0
        report_spec = profile.get("extendedReport")
        if not report_spec:
            fail("%s has no extendedReport to stream" % rel)
        report_desc = hexbytes(profile["descriptor"])
        strings = {}
        if device[14]:
            strings[device[14]] = ("text", NEUTRAL[1])
        if device[15]:
            strings[device[15]] = ("text", NEUTRAL[2])
        if device[16]:
            strings[device[16]] = ("hostname", None)
        if (device[8] | device[9] << 8, device[10] | device[11] << 8) != (vid, pid):
            fail("the device descriptor's IDs differ from the profile's %04X:%04X" % (vid, pid))
        if profile.get("deviceModelFrom"):
            model_name = profile["deviceModelFrom"]
            model = src.load(os.path.join("profiles", "models", model_name + ".json"))
    elif xinput.get("via") == "xusbCompanion":
        kind = "XUSB function"
        xm = src.load(os.path.join("profiles", "models", "xusb-companion.json"))
        functions = xm["usbFunction"]["functions"]
        fn = next((f for f in functions
                   if not f.get("when") or f["when"].get("connection") == profile.get("connection")), functions[-1])
        fcfg = fn["usbConfiguration"]
        device = bytearray(hexbytes(fcfg["deviceDescriptor"]))
        main_cfg = bytearray(normal_config(hexbytes(fcfg["configurationDescriptor"]), "the XUSB configuration"))
        other = None
        speed = fcfg.get("busSpeed", "full")
        info = xinput.get("information") or {}
        if a.ids:
            ids = a.ids.split(":")
            if len(ids) != 2:
                fail("--ids takes VVVV:PPPP, not %r" % a.ids)
            vid, pid = (number("0x" + x, "--ids") for x in ids)
            notes.append("test change: vendor and product IDs %04X:%04X in place of the profile's" % (vid, pid))
        for fld in fn.get("fields", []):
            value = fld["value"]
            if value in ("vid", "pid"):
                v = vid if value == "vid" else pid
            elif value == "subType":
                v = subtype(xinput, xm)
            elif value in ("information.vid", "information.pid"):
                key = value.split(".")[1]
                v = number(info[key], "xinput.information." + key) if key in info else (vid if key == "vid" else pid)
            else:
                fail("the XUSB function's field value %s has no source" % value)
            target = device if fld["descriptor"] == "device" else main_cfg
            for k in range(VALUE_WIDTHS[value]):
                target[fld["at"] + k] = (v >> (8 * k)) & 0xFF
        xusb_iface = next(i["interfaceNumber"] for i in fcfg["interfaces"] if i.get("function") == "xusb")
        main_cfg = xusb_variant(main_cfg, xusb_iface, a, notes)
        report_spec = fn["report"]
        strings = {int(k): ("text", NEUTRAL.get(int(k), text)) for k, text in fn.get("strings", {}).items()}
        if device[16]:
            strings[device[16]] = ("hostname", None)
        presented = (device[8] | device[9] << 8, device[10] | device[11] << 8)
        inbox = {tuple(int(x, 16) for x in h.split(":")) for h in fn.get("inboxHardwareIds", [])}
        if fn.get("microsoftOs") and presented in inbox:
            notes.append("Microsoft OS descriptors not served: %04X:%04X is in the function's inboxHardwareIds, "
                         "which xusb22.inf matches by hardware ID (XusbFunction.cs, Build)" % presented)
        else:
            msos = fn.get("microsoftOs")
        if a.no_msos and msos:
            msos = None
            notes.append("test change: no Microsoft OS descriptors served")
        vid, pid = presented
        notes.append("XUSB function '%s' of profiles/models/xusb-companion.json" % fn["name"])
    else:
        if profile.get("usbConfiguration") is not None:
            fail("%s pins a derived HID device, and pins are not written here" % rel)
        if xinput.get("via") or profile.get("bluetoothHid"):
            fail("%s presents the GIP function or its Bluetooth HID device, which are not written here" % rel)
        if a.ids or a.xusb_codes or a.drop_xusb_descriptor or a.no_msos or a.hid_only:
            fail("--ids, --xusb-codes, --drop-xusb-descriptor, --no-msos and --hid-only do not apply to a derived device")
        kind = "derived HID"
        report_desc = hexbytes(profile["descriptor"])
        device, main_cfg, input_length = derive(profile, report_desc, rel)
        other, speed, hid_iface = None, "full", 0
        strings = {}
        if device[14]:
            strings[device[14]] = ("text", NEUTRAL[1])
        if device[15]:
            strings[device[15]] = ("text", NEUTRAL[2])
        strings[device[16]] = ("hostname", None)
        if main_cfg[6]:
            strings[main_cfg[6]] = ("text", "PadForge")
        report_spec = profile.get("extendedReport")
        if a.idle:
            report_spec = None
            idle = bytearray(hexbytes(a.idle))
            if len(idle) != input_length:
                fail("--idle has %d bytes and the longest input report %d" % (len(idle), input_length))
            notes.append("test change: idle input report %s given on the command line" % hx(idle))
        elif not report_spec:
            fail("%s has no extendedReport, so give the idle report with --idle" % rel)

    if a.bcd_device:
        v = number(a.bcd_device, "--bcd-device")
        if not 0 <= v <= 0xFFFF:
            fail("--bcd-device %r is out of range" % a.bcd_device)
        device[12], device[13] = v & 0xFF, v >> 8
        notes.append("test change: bcdDevice 0x%04x" % v)
    if a.device_class:
        device[4], device[5], device[6] = byte_list(a.device_class, 3, "--device-class")
        notes.append("test change: device class, subclass and protocol set to %s" % a.device_class)
    if a.serial:
        if not device[16]:
            fail("the device descriptor names no serial string")
        strings[device[16]] = ("text", a.serial)
        notes.append("test change: serial string %r in place of the host name" % a.serial)

    if speed == "high":
        if other is None:
            fail("%s is high speed and carries no other-speed configuration for a full-speed host" % rel)
        fs_cfg, hs_cfg = other, main_cfg
    elif speed == "full":
        fs_cfg, hs_cfg = main_cfg, None
    else:
        fail("bus speed %s is not served" % speed)
    if a.connect_full:
        if speed != "high":
            fail("--connect-full is for a high-speed device")
        notes.append("test change: the device connects at full speed, as on a full-speed port")
    if device[7] != 64:
        notes.append("bMaxPacketSize0 %d served as 64, the packet size of dwc2's control endpoint" % device[7])
        device[7] = 64
    missing = string_indexes(device, [c for c in (fs_cfg, hs_cfg) if c]) - set(strings)
    if missing:
        fail("the descriptors name string indexes %s, which the presentation does not give" % sorted(missing))

    # The streaming endpoint: the first interrupt IN endpoint of the report interface.
    report_iface = hid_iface if hid_iface is not None else xusb_iface
    eps = endpoints(hs_cfg or fs_cfg)
    ins = [ad for ad, (d, i) in sorted(eps.items()) if i == report_iface and ad & 0x80 and (d[3] & 3) == 3]
    if not ins:
        fail("interface %d has no interrupt IN endpoint" % report_iface)
    stream_ep = ins[0]
    if a.in_interval is not None:
        fs_cfg = set_interval(fs_cfg, stream_ep, a.in_interval)
        if hs_cfg:
            hs_cfg = set_interval(hs_cfg, stream_ep, a.in_interval)
        notes.append("test change: bInterval of endpoint 0x%02x set to %d in every configuration" % (stream_ep, a.in_interval))
    if hs_cfg and set(endpoints(fs_cfg)) != set(endpoints(hs_cfg)):
        fail("the two configurations list different endpoints")

    if report_spec is None:
        report, claimed = idle, set()
    else:
        report, claimed = build_input(report_spec, counters)
        notes.append("idle report: sticks centered, triggers and buttons at 0, hat neutral, fingers lifted, "
                     "motion 0, battery level 10 and full, where the report has those fields")
    if a.count_bytes is not None:
        span = set(range(a.count_bytes, a.count_bytes + 4))
        if a.count_bytes + 4 > len(report) or span & claimed:
            fail("bytes %d to %d are outside the report or written by a profile field" % (a.count_bytes, a.count_bytes + 3))
        counters.append("count %d 4" % a.count_bytes)
        notes.append("test counter: 32 bits at bytes %d to %d, which no profile field writes" % (a.count_bytes, a.count_bytes + 3))
    if a.count_sticks:
        by = {f.get("semantic"): f for f in report_spec["fields"]}
        x, y = by.get("leftStickX"), by.get("leftStickY")
        if not x or not y or x["type"] != "int16-axis" or y["type"] != "int16-axis" or y["byte"] != x["byte"] + 2:
            fail("the report has no adjacent int16-axis leftStickX and leftStickY")
        counters.append("split12 %d" % x["byte"])
        notes.append("test counter: 12 bits in each of leftStickX and leftStickY (bytes %d to %d)" % (x["byte"], x["byte"] + 3))

    head = subprocess.run(["git", "-C", a.root, "rev-parse", "--short=9", "HEAD"], capture_output=True, text=True).stdout.strip()
    dirty = subprocess.run(["git", "-C", a.root, "status", "--porcelain", "--", "profiles"], capture_output=True, text=True).stdout.strip()

    lines = ["# persona: %s (%s), %s presentation, from HIDMaestro %s%s"
             % (a.profile, profile.get("name", ""), kind, head or "(no git)", ", profiles modified" if dirty else "")]
    lines += ["# source: %s sha256 %s" % f for f in src.files]
    lines += ["# note: " + n for n in notes]
    lines.append("identity %04x %04x" % (vid, pid))
    lines.append("speed " + speed)
    if a.connect_full:
        lines.append("connect full")
    lines.append("device " + hx(device))
    lines.append("fs-config " + hx(fs_cfg))
    if hs_cfg:
        lines.append("hs-config " + hx(hs_cfg))
    for k in sorted(strings):
        how, text = strings[k]
        lines.append("string %d @hostname" % k if how == "hostname" else "string %d %s" % (k, hx(text.encode("utf-16-le"))))
    rid = "none"
    if hid_iface is not None:
        hid_desc = [d for d in descriptors(hs_cfg or fs_cfg) if d[1] == 0x21]
        if len(hid_desc) != 1 or len(hid_desc[0]) != 9:
            fail("expected one 9-byte HID class descriptor")
        declared = hid_desc[0][7] | (hid_desc[0][8] << 8)
        if declared != len(report_desc):
            fail("the HID class descriptor declares a %d-byte report descriptor and the profile's is %d" % (declared, len(report_desc)))
        ids = uses_report_ids(report_desc)
        lines.append("hid %d %s" % (hid_iface, hx(hid_desc[0])))
        lines.append("report %d %s" % (hid_iface, hx(report_desc)))
        lines.append("report-ids %d %s" % (hid_iface, "yes" if ids else "no"))
        rid = "0x%02x" % report[0] if ids else "none"
    if xusb_iface is not None:
        lines.append("xusb %d" % xusb_iface)
    if model is not None:
        lines.append("# features: profiles/models/%s.json" % model_name)
        lines.extend(feature_table(model, a.index))
    lines.append("input 0x%02x %d %s %s" % (stream_ep, report_iface, rid, hx(report)))
    lines += ["counter 0x%02x %s" % (stream_ep, c) for c in counters]
    if msos:
        lines.append("msos-string " + hx(hexbytes(msos["string"])))
        if msos.get("extendedCompatId"):
            lines.append("msos-feature 4 " + hx(hexbytes(msos["extendedCompatId"])))
        if msos.get("extendedProperties"):
            lines.append("msos-feature 5 " + hx(hexbytes(msos["extendedProperties"])))
    with open(a.out, "w", encoding="ascii", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    print("wrote %s: %s, %s speed, endpoint 0x%02x streams %d-byte reports, %d feature answers"
          % (a.out, kind, speed, stream_ep, len(report), sum(1 for x in lines if x.startswith("feature "))))


if __name__ == "__main__":
    main()
