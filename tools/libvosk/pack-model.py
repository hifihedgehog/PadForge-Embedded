#!/usr/bin/env python3
"""Packs PadForge's speech model as PadForge's build packs it.

    python -I -B tools/libvosk/pack-model.py MODEL_ZIP OUT

MODEL_ZIP is PadForge.App/VoiceModels/vosk-model-small-en-us-0.15.zip from
the PadForge source the box is built from. OUT takes the pack under the name
PadForge reads it by (VoskVoiceEngine.cs, ModelResource) and its SHA-256
beside it. payload.sh checks the pack against that list and embeds it in the
box's program (BoxModel.csproj, VoiceModelPack).

The pack is what PadForge's own packer makes of the same file
(PadForge.App.csproj, PackAssets): the zip's members stored rather than
deflated, and the whole compressed with Brotli at its smallest size, quality
11 with a window of 22 bits. It takes about three minutes on one core. The
result is read back and each member compared before the file takes its name.
"""
import hashlib
import io
import os
import sys
import zipfile

import brotli

src, out = sys.argv[1:3]
name = "PadForge.VoiceModels." + os.path.splitext(os.path.basename(src))[0] + ".zipbr"
members = []
stored = io.BytesIO()
with zipfile.ZipFile(src) as given, zipfile.ZipFile(stored, "w", zipfile.ZIP_STORED) as kept:
    for info in given.infolist():
        body = given.read(info)
        members.append((info.filename, hashlib.sha256(body).hexdigest()))
        kept.writestr(zipfile.ZipInfo(info.filename, info.date_time), body)
plain = stored.getvalue()
packed = brotli.compress(plain, quality=11, lgwin=22)
with zipfile.ZipFile(io.BytesIO(brotli.decompress(packed))) as back:
    read = [(i.filename, hashlib.sha256(back.read(i)).hexdigest()) for i in back.infolist()]
if read != members:
    sys.exit("the pack does not hold the model's members, nothing written")
path = os.path.join(out, name)
with open(path + ".new", "wb") as f:
    f.write(packed)
os.replace(path + ".new", path)
with open(path + ".sha256", "w", newline="\n") as f:
    f.write("%s *%s\n" % (hashlib.sha256(packed).hexdigest(), name))
print("%s: %d members, %d bytes stored, %d packed" % (name, len(members), len(plain), len(packed)))
