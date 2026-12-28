#!/usr/bin/env python3
"""Writes the stand-ins for the pads whose haptics play tones, from
HIDMaestro's profile data: the 2015 Steam Controller on its cable
(28de:1102), the 2026 one on its cable (28de:1302), the Steam Deck's own
controller (28de:1205) and an SInput pad (2e8a:10c6). A fifth file is the
2026 pad on Bluetooth (28de:1303), for uhid-persona.c, with the cable's report
descriptor, since no capture of the one it gives over Bluetooth is at hand. A
sixth is that pad's wireless adapter (28de:1304), for persona.c, with one of
its slots and none of its other interfaces: SDL takes interfaces 2 to 5 of an
adapter and calls a slot connected when a pad's report arrives on it
(SDL_hidapi_steam_triton.c 457-461 and 532-538). Its report descriptor is the
cable's as well. OpenPuck's copy of the adapter's own (puck_hid.cpp 51-87)
holds one report more, the input report 47, and the same output reports. An
adapter is polled every 2 ms (steam-controller-stuff, readme.md 16).

The three Valve profiles hold whole USB configurations, so their files go to
persona.c (tools/usb-gadget) and give a device with the pad's own interface
numbers, endpoints and polling intervals. SDL takes a 2015 pad on a cable by
its interface 2 alone (SDL_hidapi_steam.c 1074-1101 at the SDL fork's
7bd9f13988), and a uhid device has no interface number. The SInput profile
holds a report descriptor alone, and SDL takes that pad by its IDs, so its
file goes to uhid-persona.c, with the configuration SINPUT-LIB-HID gives
(sinput_lib_hid.c 132-181) and the profile's answer to the features command.

The 2026 pad answers the order that starts its sample stream, once for each
grip, with input report 44: the grip and a status, 20 for an order it took
(steam-controller-stuff, dissector.lua 150-159). A seventh file is the
adapter whose radio passes 200 reports a second, too few for the 258 of an
8 kHz stream, an eighth is the cable's pad with a status of 10, for an
order it refuses, and a ninth pulls its right trigger from rest to full
once in two seconds.

Each file answers the feature read SDL makes with the profile's
ID_GET_ATTRIBUTES_VALUES answer, the first of its feature stubs, and streams
the profile's idle report. The serial numbers a profile holds are left out:
the device descriptor names no serial string.

Usage: tone-personas.py HIDMAESTRO_PROFILES_FOLDER OUT_FOLDER"""
import json
import sys
from pathlib import Path


def spaced(data):
    return " ".join("%02x" % b for b in data)


def string(text):
    return spaced(text.encode("utf-16-le"))


def write(path, title, lines):
    path.write_text("# persona: " + title + "\n" + "\n".join(lines) + "\n", encoding="ascii", newline="\n")
    print(path.name, len(lines), "lines")


def composite(profiles, out, source, name, report_length, counter):
    d = json.loads((profiles / source).read_text(encoding="utf-8"))
    u = d["usbConfiguration"]
    device = bytearray.fromhex(u["deviceDescriptor"])
    device[16] = 0
    config = bytes.fromhex(u["configurationDescriptor"])
    lines = ["speed full", "device " + spaced(device), "fs-config " + spaced(config),
             "string 1 " + string(d["manufacturerString"]), "string 2 " + string(d["productString"])]
    reports, main, endpoint = {}, None, None
    for i in u["interfaces"]:
        a = i["altSettings"][0]
        if a["interfaceClass"] != 3:
            continue
        n = i["interfaceNumber"]
        if "reportDescriptor" in a:
            reports[n] = bytes.fromhex(a["reportDescriptor"])
        else:
            reports[n] = bytes.fromhex(d["descriptor"])
            main = n
            endpoint = next(e["address"] for e in a["endpoints"] if e["address"] & 0x80)
    # The HID descriptor that follows each interface descriptor.
    at, n = 0, None
    while at < len(config):
        size, kind = config[at], config[at + 1]
        if kind == 4:
            n = config[at + 2]
        elif kind == 0x21 and n in reports:
            assert config[at + 7] | config[at + 8] << 8 == len(reports[n]), "interface %d's report length" % n
            numbered = n == main and int(d["extendedReport"]["reportId"], 16) != 0
            lines += ["hid %d %s" % (n, spaced(config[at:at + size])), "report %d %s" % (n, spaced(reports[n])),
                      "report-ids %d %s" % (n, "yes" if numbered else "no")]
        at += size
    stub = d["featureStubs"]["reports"][0]
    answer = bytes.fromhex(stub["data"]).ljust(stub["size"], b"\0")
    assert answer[1 if numbered else 0] == 0x83, "the first stub is not the attributes answer"
    lines.append("feature %d %d 0 - %s" % (int(stub["id"], 16), len(answer), spaced(answer)))
    idle = bytearray(d["extendedReport"]["size"])
    assert len(idle) == report_length
    for f in d["extendedReport"]["fields"]:
        if "initial" in f:
            idle[f["byte"]] = f["initial"]
    offset, width = counter
    lines.append("input 0x%02x %d %s %s" % (endpoint, main, "0x%02x" % idle[0] if numbered else "none", spaced(idle)))
    lines.append("counter 0x%02x rolling %d %d" % (endpoint, offset, width))
    write(out / name, "a stand-in for %s, for persona.c only" % d["name"], lines)
    return d["name"], device, lines


def answers(pad, modes, status):
    title, device, lines = pad
    return title, device, lines + ["reply 4 86 02 02 %02x 44 %02x %02x 00 00 00" % (mode, grip, status) for mode in modes for grip in (0, 1)]


def bluetooth(out, name, pad, product):
    title, device, lines = pad
    device[10:12] = product.to_bytes(2, "little")
    lines[1] = "device " + spaced(device)
    write(out / name, "a stand-in for %s on Bluetooth, for uhid-persona.c only" % title, lines + ["bus bluetooth", "log whole"])


def adapter(out, name, pad, product, slot, more=()):
    title, device, lines = pad
    device[10:12] = product.to_bytes(2, "little")
    number = {"fs-config": 12, "hid": 1, "report": 1, "report-ids": 1, "input": 2}
    kept = []
    for line in lines:
        words = line.split(" ")
        if words[0] == "device":
            words[1:] = spaced(device).split(" ")
        elif words[0] in number:
            assert words[number[words[0]]] in ("0", "00"), line[:40]
            words[number[words[0]]] = "%02x" % slot if words[0] == "fs-config" else str(slot)
        if words[0] == "fs-config":
            words[34] = words[41] = "02"
        if words[0] != "feature":
            kept.append(" ".join(words))
    write(out / name, "a stand-in for %s on its wireless adapter, for persona.c only" % title, kept + list(more))


def sinput(profiles, out):
    d = json.loads((profiles / "handheld-legend/sinput.json").read_text(encoding="utf-8"))
    vid, pid, version = int(d["vid"], 16), int(d["pid"], 16), d["versionNumber"]
    report = bytes.fromhex(d["descriptor"])
    device = bytes([18, 1, 0, 2, 0, 0, 0, 64, vid & 255, vid >> 8, pid & 255, pid >> 8, version & 255, version >> 8, 1, 2, 0, 1])
    hid = bytes([9, 0x21, 0x11, 1, 0, 1, 0x22, len(report) & 255, len(report) >> 8])
    config = (bytes([9, 2, 41, 0, 1, 1, 0, 0xA0, 0xAF, 9, 4, 0, 0, 2, 3, 0, 0, 0]) + hid
              + bytes([7, 5, 0x81, 3, 64, 0, 1, 7, 5, 0x01, 3, 64, 0, 4]))
    rule = next(r for r in d["protocol"]["commands"]["rules"] if r["match"] == "03 02")
    answer = b"".join(bytes.fromhex(p["hex"]) if "hex" in p else b"\0" for p in rule["reply"]).ljust(rule["replyLength"], b"\0")
    # Report 1 with nothing pressed. SDL reads the two triggers from bytes 15
    # and 17 as signed numbers whose lowest value is a released trigger
    # (SDL_hidapi_sinput.c, SINPUT_REPORT_IDX_LEFT_TRIGGER).
    idle = bytearray(64)
    idle[0] = 1
    idle[16] = idle[18] = 0x80
    write(out / "sinput.persona", "a stand-in for an SInput pad, for uhid-persona.c only", [
        "speed full", "device " + spaced(device), "fs-config " + spaced(config),
        "string 1 " + string(d["manufacturerString"]), "string 2 " + string(d["productString"]),
        "hid 0 " + spaced(hid), "report 0 " + spaced(report), "report-ids 0 yes",
        "input 0x81 0 0x01 " + spaced(idle), "reply 2 03 02 " + spaced(answer), "log whole"])


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    profiles, out = Path(sys.argv[1]), Path(sys.argv[2])
    composite(profiles, out, "valve/steam-controller-composite.json", "steam-2015.persona", 64, (4, 4))
    pad = composite(profiles, out, "valve/steam-controller-2.json", "steam-2026.persona", 54, (1, 1))
    for name, status in (("steam-2026.persona", 0x20), ("steam-2026-refuses.persona", 0x10)):
        title, _, lines = answers(pad, [0], status)
        write(out / name, "a stand-in for %s, for persona.c only" % title, lines)
    # The right trigger is the signed number at byte 8, 0 at rest
    # (TritonMTUFull_t). The clock runs through both halves of its range, and
    # SDL doubles the number into 16 bits, so each half is a whole pull.
    title, _, lines = answers(pad, [0], 0x20)
    write(out / "steam-2026-pulls.persona", "a stand-in for %s that pulls its right trigger, for persona.c only" % title,
          lines + ["counter 0x81 clock 8 2 16384"])
    bluetooth(out, "steam-2026-bt.persona", answers(pad, [9], 0x20), 0x1303)
    adapter(out, "steam-2026-puck.persona", answers(pad, [8, 9], 0x20), 0x1304, 2)
    adapter(out, "steam-2026-puck-slow.persona", answers(pad, [8, 9], 0x20), 0x1304, 2, ["out-every 5000"])
    composite(profiles, out, "valve/steam-deck-composite.json", "steam-deck.persona", 64, (4, 4))
    sinput(profiles, out)


main()
