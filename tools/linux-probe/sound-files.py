"""Holds what the box decoded from sound files against the sounds the files
were made from.
Usage: sound-files.py DECODE_LOG SAMPLES_DIR SOURCES_DIR [OTHER_DIR]
DECODE_LOG is what CoreCheck --sound printed with --out SAMPLES_DIR, and
SOURCES_DIR holds the sounds as 16-bit WAV files. For each decoded file it
finds the source of the same rate and channels that fits best and prints the
place of the source's first sample in the decoded sound, how long the sound
is above a tenth of full scale, each channel's pitch, the level against the
source's, and what is left when the source is taken away, all in dB. OTHER_DIR
holds another decoder's samples of the same files under the same names, which
are compared the same way. Needs numpy.
"""
import os
import re
import sys
import wave

import numpy as np


def pitch(x, rate):
    up = np.nonzero((x[:-1] < 0) & (x[1:] >= 0))[0]
    return (len(up) - 1) * rate / (up[-1] - up[0]) if len(up) > 1 else 0.0


def fit(got, ref):
    """The offset of ref in got, the level in dB and the rest in dB."""
    n = 1 << (len(got) + len(ref)).bit_length()
    c = np.fft.irfft(sum(np.fft.rfft(got[:, k], n) * np.conj(np.fft.rfft(ref[:, k], n)) for k in range(ref.shape[1])), n)
    at = int(np.argmax(c))
    if at > n // 2:
        at -= n
    a, b = got[max(at, 0):], ref[max(-at, 0):]
    m = min(len(a), len(b))
    a, b = a[:m].astype(float), b[:m].astype(float)
    if m == 0 or (b ** 2).sum() == 0 or (a ** 2).sum() == 0:
        return at, -200.0, 0.0
    whole = (b ** 2).sum()
    return at, 10 * np.log10((a ** 2).sum() / whole), 10 * np.log10(max(((a - b) ** 2).sum(), 1e-20) / whole)


def samples(path, channels):
    return np.fromfile(path, dtype='<f4').reshape(-1, channels)


log, folder, sources = sys.argv[1:4]
other = sys.argv[4] if len(sys.argv) > 4 else None
refs = {}
for name in sorted(n for n in os.listdir(sources) if n.endswith('.wav')):
    with wave.open(os.path.join(sources, name), 'rb') as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').reshape(-1, w.getnchannels()) / 32768
        refs[name] = (w.getframerate(), w.getnchannels(), data)
for line in open(log, encoding='utf-8'):
    m = re.match(r'DECODE (.+) (file|stream) rate (\d+) channels (\d+) frames (\d+)', line)
    if not m:
        if 'DECODE' in line:
            print(ascii(line[7:].strip()))
        continue
    name, how, rate, channels, frames = m[1], m[2], int(m[3]), int(m[4]), int(m[5])
    got = samples(os.path.join(folder, name + '.' + how + '.f32'), channels)
    text = '%-28s %-6s %d Hz %d ch %6d frames' % (ascii(name)[1:-1][:28], how, rate, channels, frames)
    if len(got) != frames:
        text += ' BUT %d IN THE FILE' % len(got)
    if how == 'stream':
        twin = os.path.join(folder, name + '.file.f32')
        if os.path.exists(twin) and np.array_equal(samples(twin, channels), got):
            print(text, 'the same samples as the file')
            continue
    loud = np.nonzero(np.abs(got[:, 0]) > 0.1)[0]
    if len(loud) == 0:
        print(text, 'silent')
        continue
    half = got[loud[0] + rate // 4:loud[0] + rate // 4 + rate // 2]
    text += ' loud %.3f s, %s Hz' % ((loud[-1] - loud[0]) / rate, ' '.join('%.1f' % pitch(half[:, k], rate) for k in range(channels)))
    fits = [(fit(got, data), source) for source, (r, c, data) in refs.items() if (r, c) == (rate, channels)]
    if fits:
        (at, level, rest), source = min(fits, key=lambda f: f[0][2])
        text += ', %s from sample %d, level %+.2f, rest %.1f' % (source, at, level, rest)
    beside = other and os.path.join(other, name + '.' + how + '.f32')
    if beside and os.path.exists(beside) and os.path.getsize(beside) % (4 * channels) == 0:
        ref = samples(beside, channels)
        if len(ref):
            at, level, rest = fit(got, ref)
            text += '. OTHER %d frames, from sample %d, level %+.2f, rest %.1f' % (len(ref), at, level, rest)
    print(text)
