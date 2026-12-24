"""Fills a Steam Workshop cache of PadForge's with a made-up game, for a click script on a box that cannot ask Steam.

Usage: python workshop-cache.py CACHE FILE.vdf[=TAG] ...

CACHE is the program's folder SteamWorkshopCache, in PadForge's folder under
the user's .local/share. Each FILE is a Steam Input config, such as those of
PadForge.SteamWorkshop.Tests/Fixtures in PadForge's source, and TAG the
controller tag Steam gives it, such as controller_neptune for the Steam Deck.
The configs are listed in the order given, titled "page-check 1" and on.
"old" in place of a FILE is a config of Steam's old format, for which Steam
gives no file.

The game is found by the search for "page-check pads". The cache's files are
those SteamWorkshopCache writes: games holds the store's answer
(StoreSearchResponse), search the Workshop's (CPublishedFile_QueryFiles_Response,
a protobuf message), and vdf the configs. The store's and the Workshop's
answers count for 24 hours from when they were written (CacheTtls).
"""
import hashlib, json, os, sys

GAME, APP, FIRST, UPDATED = "page-check pads", 1, 9000001, 1700000000


def varint(n):
    out = bytearray()
    while True:
        n, low = n >> 7, n & 0x7F
        out.append(low | (0x80 if n else 0))
        if not n:
            return bytes(out)


def number(field, value):
    return varint(field << 3) + varint(value)


def block(field, data):
    data = data.encode() if isinstance(data, str) else data
    return varint(field << 3 | 2) + varint(len(data)) + data


def put(root, folder, key, ending, data):
    # SafeFileName: a key of plain characters is the file's name, any other
    # goes in as its hash.
    plain = len(key) <= 96 and all(c.isascii() and (c.isalnum() or c in "._-") for c in key)
    name = key if plain else hashlib.sha256(key.encode()).hexdigest()
    os.makedirs(os.path.join(root, folder), exist_ok=True)
    with open(os.path.join(root, folder, name + ending), "wb") as f:
        f.write(data)


def main(root, configs):
    put(root, "games", "storesearch_" + GAME, ".json",
        json.dumps({"total": 1, "items": [{"type": "app", "id": APP, "name": GAME}]}).encode())
    details = []
    for i, config in enumerate(configs):
        path, _, tag = config.partition("=")
        data = None
        if path != "old":
            with open(path, "rb") as f:
                data = f.read()
        # PublishedFileDetails, by SteamKit2's numbers: result, the file's id,
        # its size, its address, its title, when it changed and its tags. The
        # address is never asked, since the cache has the file.
        one = (number(1, 1) + number(2, FIRST + i)
               + (number(8, len(data)) + block(10, "https://localhost/none") if data is not None else b"")
               + block(16, "page-check %d" % (i + 1)) + number(20, UPDATED))
        if tag:
            one += block(52, block(1, tag))
        details.append(block(2, one))
        if data is not None:
            put(root, "vdf", "%d_%d" % (FIRST + i, UPDATED), ".vdf", data)
    # BuildSearchKey: the game, the order (0 is by vote), the page, the most
    # on a page and no tags. The games list asks for one, a game for 30.
    for most in (1, 30):
        put(root, "search", "%d_0_1_%d_" % (APP, most), ".json", number(1, len(details)) + b"".join(details[:most]))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
