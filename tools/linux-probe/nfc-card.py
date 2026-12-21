"""A stand-in NFC tag for the virtual smart card reader of Debian's
vsmartcard-vpcd package, for a setup with no NFC reader.

Usage: python3 nfc-card.py UID HOLD_MS [TIMES [GAP_MS [PORT]]]

UID is the tag's number in hex. The tag lies on the reader for HOLD_MS, TIMES
times, GAP_MS apart. The reader listens on 127.0.0.1:35963 for a card, and on
35964 for its second slot (vpcd.h 59 and ifd-vpcd's reader.conf).

The reader takes a connection as a card laid on it and its end as the card
taken off. Each message is two bytes of length, big endian, then the message
(vpcd.c, sendToVICC and recvFromVICC). A message of one byte is the reader's
own: 0 power off, 1 power on, 2 reset, which take no answer, and 4, which asks
for the card's ATR (vpcd.h 38-43). Any other is a command for the card. The
one PadForge sends, FF CA 00 00 00, asks for the tag's number (WinScard.cs
215-220). A tag answers it with the number and 90 00, and any other command
with 6A 81, function not supported.

The ATR is the one a contactless reader makes for an NTAG or MIFARE
Ultralight tag (PC/SC part 3, the ATR of a contactless storage card).
"""
import socket
import sys
import time

ATR = bytes.fromhex("3B8F8001804F0CA0000003060300030000000068")


def take(s, n):
    data = b""
    while len(data) < n:
        got = s.recv(n - len(data))
        if not got:
            raise ConnectionError
        data += got
    return data


def lie(uid, hold, port):
    """Lies on the reader for hold seconds and gives the times it was read."""
    reads = 0
    end = time.monotonic() + hold
    with socket.create_connection(("127.0.0.1", port)) as s:
        while (left := end - time.monotonic()) > 0:
            s.settimeout(left)
            try:
                message = take(s, int.from_bytes(take(s, 2), "big"))
            except TimeoutError:
                break
            if len(message) == 1:
                answer = ATR if message[0] == 4 else None
            elif message == bytes.fromhex("FFCA000000"):
                answer = uid + b"\x90\x00"
                reads += 1
            else:
                answer = b"\x6a\x81"
            if answer is not None:
                s.sendall(len(answer).to_bytes(2, "big") + answer)
    return reads


def main():
    uid = bytes.fromhex(sys.argv[1])
    hold = int(sys.argv[2]) / 1000
    times = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    gap = int(sys.argv[4]) / 1000 if len(sys.argv) > 4 else 1
    port = int(sys.argv[5]) if len(sys.argv) > 5 else 35963
    for i in range(times):
        if i:
            time.sleep(gap)
        print(f"tap {i + 1}: the tag's number was read {lie(uid, hold, port)} times", flush=True)


main()
