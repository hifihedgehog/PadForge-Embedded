#!/usr/bin/env python3
"""Usage: sdl-words.py libSDL3.so.0

Lets SDL list a Wii Remote with a Nunchuk. payload.sh runs it on the payload's copy of the library.

On Linux SDL drops every joystick whose name ends in one of seven words, so that the event nodes the kernel makes for
a controller's parts are no gamepads (SDL_gamepad_blacklist_words, src/joystick/SDL_gamepad.c 209-220 at the SDL fork's
a322fcfced). One of them is " Nunchuk", for the node hid-wiimote makes. SDL's own driver names a remote with that
extension "Nintendo Wii Remote with Nunchuk" (src/joystick/hidapi/SDL_hidapi_wii_ext_proto.c 368), so SDL drops its
own joystick. Windows has no such words, and there the remote works. The box keeps hid-wiimote unloaded
(padforge-embedded-modprobe.conf), so the word hides nothing else on it.

The fork's source does not change. The list is a table of pointers that the loader fills in, and this points the
word's entry at the entry before it, " Motion Plus". The word's text stays, since the linker made it the end of the
remote's name. It stops when the library does not hold the table as it was at a322fcfced: a build of SDL whose rule
is gone needs no such step.
"""
import struct
import sys

WORD, BEFORE = b" Nunchuk\0", b" Motion Plus\0"
R_AARCH64_RELATIVE = 1027


def main(path):
    with open(path, "rb") as f:
        lib = bytearray(f.read())
    if lib[:6] != b"\x7fELF\x02\x01":
        sys.exit("%s is no 64-bit little-endian library" % path)
    at, = struct.unpack_from("<Q", lib, 0x28)
    count, = struct.unpack_from("<H", lib, 0x3C)
    # sh_name, sh_type, sh_flags, sh_addr, sh_offset, sh_size
    sections = [struct.unpack_from("<IIQQQQ", lib, at + 64 * i) for i in range(count)]

    def addresses(text):
        """Where the text is in memory, in the sections that are loaded."""
        found, i = [], lib.find(text)
        while i >= 0:
            found += [s[3] + i - s[4] for s in sections if s[1] == 1 and s[2] & 2 and s[4] <= i < s[4] + s[5]]
            i = lib.find(text, i + 1)
        return found

    relocations = []                    # of a table's pointers: file offset, place, what it points at
    for s in sections:
        if s[1] == 4:                   # SHT_RELA
            for i in range(s[4], s[4] + s[5], 24):
                place, kind, target = struct.unpack_from("<QQq", lib, i)
                if kind == R_AARCH64_RELATIVE:
                    relocations.append((i, place, target))
    word = [r for r in relocations if r[2] in addresses(WORD)]
    before = [r for r in relocations if r[2] in addresses(BEFORE)]
    if len(word) != 1 or len(before) != 1 or word[0][1] != before[0][1] + 16:
        sys.exit("%s does not hold SDL's word list as it was at a322fcfced (%d and %d entries)" % (path, len(word), len(before)))
    struct.pack_into("<q", lib, word[0][0] + 16, before[0][2])
    with open(path, "r+b") as f:
        f.seek(word[0][0] + 16)
        f.write(lib[word[0][0] + 16:word[0][0] + 24])
    print("SDL lists a Wii Remote with a Nunchuk")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
