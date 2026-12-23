"""Writes a made-up description of a display (EDID), so that a board can turn
its HDMI socket on with nothing plugged in.

    python edid.py OUT [silent] [4k60]

On the board, as root, with DIR the socket's folder under /sys/kernel/debug/dri:

    cat OUT > DIR/edid_override
    echo on > /sys/class/drm/card1-HDMI-A-1/status

and back again:

    printf reset > DIR/edid_override
    echo detect > /sys/class/drm/card1-HDMI-A-1/status

It lists 1920x1080 at 60, 50 and 120, 1280x720 at 60 and 50, and 3840x2160 at
30, 25 and 24 (with `4k60` also at 60). It takes stereo and six channels of
sound, and none with `silent`.
"""
import sys


def block(b):
    b = bytes(b)
    assert len(b) <= 127, len(b)
    b += bytes(127 - len(b))
    return b + bytes([-sum(b) & 255])


def timing(khz10, wide, wide_blank, wide_front, wide_sync, high, high_blank, high_front, high_sync, mm=(598, 336)):
    return bytes([
        khz10 & 255, khz10 >> 8,
        wide & 255, wide_blank & 255, (wide >> 8) << 4 | wide_blank >> 8,
        high & 255, high_blank & 255, (high >> 8) << 4 | high_blank >> 8,
        wide_front & 255, wide_sync & 255, (high_front & 15) << 4 | high_sync & 15,
        (wide_front >> 8) << 6 | (wide_sync >> 8) << 4 | (high_front >> 4) << 2 | high_sync >> 4,
        mm[0] & 255, mm[1] & 255, (mm[0] >> 8) << 4 | mm[1] >> 8, 0, 0,
        0x1E,  # digital, both syncs positive
    ])


FULL_HD = timing(14850, 1920, 280, 88, 44, 1080, 45, 4, 5)
HD = timing(7425, 1280, 370, 110, 40, 720, 30, 5, 5)


def text(tag, words):
    return bytes([0, 0, 0, tag, 0]) + (words.encode() + b'\n').ljust(13)[:13]


def base():
    maker = 0
    for c in 'TST':
        maker = maker << 5 | ord(c) - 64
    b = bytes([0, 255, 255, 255, 255, 255, 255, 0]) + maker.to_bytes(2, 'big')
    b += bytes([1, 0, 1, 0, 0, 0, 1, 36, 1, 3, 0x80, 60, 34, 120, 0x0A])
    b += bytes([0xEE, 0x91, 0xA3, 0x54, 0x4C, 0x99, 0x26, 0x0F, 0x50, 0x54])  # the colors of sRGB
    b += bytes([0x21, 0x08, 0]) + bytes([1, 1] * 8)
    b += FULL_HD + HD + text(0xFC, 'Test display')
    b += bytes([0, 0, 0, 0xFD, 0, 23, 120, 15, 140, 60, 0, 10, 32, 32, 32, 32, 32, 32])
    return block(b + bytes([1]))


def extension(silent, fast):
    def part(tag, body):
        return bytes([tag << 5 | len(body)]) + bytes(body)

    video = [16 | 128, 4, 31, 19, 63, 5, 3, 1] + ([97, 96] if fast else [])
    parts = part(2, video)
    if not silent:
        # Plain samples at 32, 44.1 and 48 kHz, 16, 20 and 24 bits.
        parts += part(1, [0x09, 0x07, 0x07, 0x0D, 0x07, 0x07]) + part(4, [0x0F, 0, 0])
    # HDMI: up to 300 MHz and three modes of 3840x2160.
    parts += part(3, [0x03, 0x0C, 0, 0x10, 0, 0, 60, 0x20, 0, 0x60, 1, 2, 3])
    if fast:
        parts += part(3, [0xD8, 0x5D, 0xC4, 1, 120, 0x80, 0])
    return block(bytes([2, 3, 4 + len(parts), 0x30 | (0 if silent else 0x40)]) + parts)


if __name__ == '__main__':
    words = sys.argv[2:]
    made = base() + extension('silent' in words, '4k60' in words)
    with open(sys.argv[1], 'wb') as f:
        f.write(made)
    print(len(made), 'bytes')
