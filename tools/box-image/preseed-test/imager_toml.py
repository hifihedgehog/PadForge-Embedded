#!/usr/bin/env python3
"""Writes the rpi-preseed.toml Raspberry Pi Imager writes for a set of settings.

    imager_toml.py SETTINGS.json > rpi-preseed.toml

A port of CustomisationGenerator::generateRpiPreseedToml and its helpers
(tomlQuote, ssidOctetsFromSettings, resolveWifiPassphrase,
stripLineTerminators and isValidUtf8 in src/customization_generator.cpp, at
rpi-imager 3f3cf66), so a test can apply the file Imager would write without
building Imager. SETTINGS.json holds the wizard's settings under the keys
Imager uses. Imager passes sshEnabled from those settings
(_applyRpiPreseedCustomisationFromSettings in src/imagewriter.cpp) and a
Raspberry Pi Connect token, which this port leaves out. wifiSsidOctetsBase64
is base64, as the wizard stores it.
"""
import base64
import json
import re
import sys


def toml_quote(value):
    v = value.replace("\\", "\\\\").replace('"', '\\"')
    v = v.replace("\r", "").replace("\n", "")
    return '"' + v + '"'


def strip_line_terminators(secret):
    return secret.replace("\r", "").replace("\n", "")


def is_valid_utf8(data):
    try:
        data.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def ssid_octets(s, wifi_configured):
    if not wifi_configured:
        return b""
    if "wifiSsidOctetsBase64" in s:
        return base64.b64decode(s["wifiSsidOctetsBase64"])
    return str(s.get("wifiSSID", "")).encode("utf-8")


def generate(s):
    lines = []
    push = lines.append

    hostname = str(s.get("hostname", "")).strip()
    if hostname:
        push("[system]")
        push("hostname = " + toml_quote(hostname))
        push("")

    user_name = str(s.get("sshUserName", "")).strip()
    user_pass = str(s.get("sshUserPassword", ""))
    passwordless_sudo = bool(s.get("passwordlessSudo", False))
    if user_name or user_pass:
        push("[user]")
        push("name = " + toml_quote(user_name or "pi"))
        if user_pass:
            push("password = " + toml_quote(user_pass))
            push("password_encrypted = true")
        push('groups = ["sudo"]')
        if passwordless_sudo:
            push("passwordless_sudo = true")
        push("")

    if bool(s.get("sshEnabled", False)):
        password_auth = bool(s.get("sshPasswordAuth", False))
        public_key = str(s.get("sshPublicKey", "")).strip()
        authorized = str(s.get("sshAuthorizedKeys", "")).strip()
        raw = authorized if authorized else public_key
        keys = [k.strip() for k in re.split(r"\r?\n", raw) if k and k.strip()] if raw else []
        push("[ssh]")
        push("enabled = true")
        push("password_authentication = " + ("true" if password_auth else "false"))
        if keys:
            push("authorized_keys = [")
            for k in keys:
                push("  " + toml_quote(k) + ",")
            push("]")
        push("")

    wifi_configured = bool(s.get("wifiConfigured", True))
    octets = ssid_octets(s, wifi_configured)
    if octets:
        hidden = bool(s.get("wifiHidden", False) or s.get("wifiSSIDHidden", False)) if wifi_configured else False
        country = str(s.get("recommendedWifiCountry", "")).strip()
        open_network = s.get("wifiMode", "") == "open"
        passphrase = "" if open_network else (
            strip_line_terminators(str(s.get("wifiPassword", ""))) if wifi_configured else "")
        push("[wlan]")
        if is_valid_utf8(octets):
            push("ssid = " + toml_quote(octets.decode("utf-8")))
        else:
            push("ssid_hex = " + toml_quote(octets.hex()))
        if passphrase:
            push("password = " + toml_quote(passphrase))
        push("hidden = " + ("true" if hidden else "false"))
        if country:
            push("country = " + toml_quote(country))
        push("")

    timezone = str(s.get("timezone", "")).strip()
    keymap = str(s.get("keyboard", "")).strip()
    if timezone or keymap:
        push("[locale]")
        if keymap:
            push("keymap = " + toml_quote(keymap))
        if timezone:
            push("timezone = " + toml_quote(timezone))
        push("")

    if not lines:
        return b""
    out = 'config_version = "1.0"\n\n' + "".join(line + "\n" for line in lines)
    while out.endswith("\n\n"):
        out = out[:-1]
    return out.encode("utf-8")


def main(argv):
    if len(argv) != 2:
        sys.exit("usage: imager_toml.py SETTINGS.json")
    with open(argv[1], encoding="utf-8") as f:
        settings = json.load(f)
    sys.stdout.buffer.write(generate(settings))


if __name__ == "__main__":
    main(sys.argv)
