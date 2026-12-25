#!/usr/bin/env python3
"""Writes a Raspberry Pi Imager manifest for the box's image.

    manifest.py IMAGE URL OUT

Imager offers its settings (the board's name, a user, SSH, Wi-Fi, the
locale) only for an image whose manifest entry gives its init_format, and a
local image file has none (doc/local_json/README.md in rpi-imager at
3f3cf66). With "init_format": "rpi-preseed" Imager writes the settings to
rpi-preseed.toml on the boot partition (doc/json-schema/os-list-schema.json),
which the image's rpi-preseed applies at the first boot.

IMAGE is the image as a user gets it, the .img.zst the build makes. URL is
where Imager reads it: an https address, or for a local file the file URL
that Imager's create_local_json.py writes (pathlib's as_uri, file:///C:/...
on Windows). OUT is the manifest, which Imager opens on a double click when
its name ends in .rpi-imager-manifest. The image is decompressed with the
zstd command to measure and hash what Imager writes.

The entry lists no capabilities. Interface options such as USB gadget mode
need the capability on both the board and the image (the schema's
capabilities), and the USB-C port is the one the box presents its
controller on.
"""
import datetime
import hashlib
import json
import os
import subprocess
import sys

NAME = "PadForge Embedded"
DESCRIPTION = "For the Raspberry Pi 4 Model B, 400, 5, 500 and 500+."
# Imager's own entries for the two families of boards use these tags (the
# device list in src/test/qml/fixtures/os_list.json). One image is built for
# both (config/raspberry-pi.yaml), and Compute Modules are not handled. Imager
# opens its list of boards on the default.
DEVICES = [
    {
        "name": "Raspberry Pi 5",
        "description": "Raspberry Pi 5, 500 and 500+",
        "icon": "",
        "tags": ["pi5-64bit"],
        "matching_type": "exclusive",
        "architecture": "armv8",
        "capabilities": [],
    },
    {
        "name": "Raspberry Pi 4",
        "description": "Raspberry Pi 4 Model B and Raspberry Pi 400",
        "icon": "",
        "tags": ["pi4-64bit"],
        "matching_type": "exclusive",
        "architecture": "armv8",
        "capabilities": [],
        "default": True,
    },
]
CHUNK = 1 << 20


def hash_stream(stream):
    digest = hashlib.sha256()
    size = 0
    for chunk in iter(lambda: stream.read(CHUNK), b""):
        digest.update(chunk)
        size += len(chunk)
    return size, digest.hexdigest()


def main(argv):
    if len(argv) != 4:
        sys.exit("usage: manifest.py IMAGE URL OUT")
    image, url, out = argv[1:]
    with open(image, "rb") as f:
        download_size, download_sha256 = hash_stream(f)
    unzstd = subprocess.Popen(["zstd", "-dc", "--", image], stdout=subprocess.PIPE)
    extract_size, extract_sha256 = hash_stream(unzstd.stdout)
    if unzstd.wait() != 0:
        sys.exit("manifest.py: zstd could not decompress " + image)
    built = datetime.datetime.fromtimestamp(os.stat(image).st_mtime, datetime.timezone.utc)
    entry = {
        "name": NAME,
        "description": DESCRIPTION,
        "icon": "",
        "url": url,
        "extract_size": extract_size,
        "extract_sha256": extract_sha256,
        "image_download_size": download_size,
        "image_download_sha256": download_sha256,
        "release_date": built.date().isoformat(),
        "init_format": "rpi-preseed",
        "devices": [tag for device in DEVICES for tag in device["tags"]],
        "architecture": "armv8",
        "capabilities": [],
    }
    manifest = {"imager": {"devices": DEVICES}, "os_list": [entry]}
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print(f"{out}: {extract_size} bytes extracted, sha256 {extract_sha256}")


if __name__ == "__main__":
    main(sys.argv)
