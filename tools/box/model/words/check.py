"""check.py PADFORGE [TAG...] [--stamp]: holds the box's translated words to its own table.

PADFORGE is PadForge's source tree. Each file here holds the box's words in
one of PadForge's languages, by the language's culture name, and stands beside
the English of s_boxWords in ../PlatformWords.cs. Checked for each language
PadForge has a file for:
- a key the box words and the language's own file translates is there, and so
  is a key PadForge has no text for, such as the setup page's (a key PadForge
  leaves in English there may be left out, and then reads the box's English),
- no other key is there,
- the placeholders are the English ones, as often,
- a text names Windows only where the English does, and is not empty,
- a number of the English is in the text, in the language's own digits or not
  (the number 1 may be a word, as in "one controller"),
- a text whose English names Remote Play keeps that name while PadForge's own
  title of the page is English in the language, and has another name once
  PadForge translates the title,
- a text whose English is one of PadForge's Watch_ texts, those of its own window
  that shows another PC, reads as PadForge translates that one, unless PadForge
  calls the place where the picture comes "this PC" there (THIS_PC),
- the file is written as json.dumps(d, indent=2, ensure_ascii=True) and a
  line end, in the table's order.
And for the table: PadForge's own English for each of its keys is the one that
the box's text was last held against. originals.txt has a mark of each, and
--stamp writes them anew, once the box's text follows a changed one.
Prints one line per fault and exits 1 if there is any.
"""
import collections
import hashlib
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ORIGINALS = os.path.join(HERE, "originals.txt")
PLAY, PLAY_TITLE = "Remote Play", "Extras_RemotePlay_Title"
THIS_PC = {("ja", "Box_Screen_End_Stopped_Line_Format"): "\u3053\u306e PC"}
TOKEN = re.compile(r'"((?:[^"\\]|\\.)*)"')


def text_of(literal):
    return re.sub(r"\\(u[0-9a-fA-F]{4}|.)",
                  lambda m: chr(int(m[1][1:], 16)) if m[1][0] == "u" and len(m[1]) == 5 else {"n": "\n", "t": "\t"}.get(m[1], m[1]),
                  literal)


def table():
    """s_boxWords, in its order: each entry's literals joined."""
    source = open(os.path.join(HERE, "..", "PlatformWords.cs"), encoding="utf-8").read()
    body = source.split("s_boxWords = new(StringComparer.Ordinal)", 1)[1].split("\n    };", 1)[0]
    body = "\n".join(line for line in body.split("\n") if not line.lstrip().startswith("//"))
    words = {}
    for entry in re.split(r'\n\s*\[(?=")', body)[1:]:
        key, value = entry.split("]", 1)
        words[text_of(key.strip()[1:-1])] = "".join(text_of(t) for t in TOKEN.findall(value))
    return words


def strings(path):
    return {d.get("name"): d.find("value").text or "" for d in ET.parse(path).getroot().iter("data")}


def holes(text):
    return collections.Counter(re.findall(r"\{\d+(?::[^}]*)?\}", text))


def numbers(text):
    """The numbers outside of placeholders. int() reads any script's digits."""
    return {int(n) for n in re.findall(r"\d+", re.sub(r"\{\d+[^}]*\}", "", text))}


def main():
    root = os.path.join(sys.argv[1], "PadForge.App", "Resources", "Strings")
    english, box = strings(os.path.join(root, "Strings.resx")), table()
    tags = [a for a in sys.argv[2:] if a != "--stamp"] or sorted(f[8:-5] for f in os.listdir(root) if re.fullmatch(r"Strings\..+\.resx", f))
    faults = files = 0
    watch = {}
    for key, value in english.items():
        if key.startswith("Watch_"):
            watch.setdefault(value, key)

    def fault(tag, key, why):
        nonlocal faults
        faults += 1
        print(tag, key, why)

    marks = {k: hashlib.sha256(english[k].encode()).hexdigest()[:12] for k in box if k in english}
    if "--stamp" in sys.argv:
        with open(ORIGINALS, "w", encoding="ascii", newline="\n") as f:
            f.writelines("%s %s\n" % entry for entry in marks.items())
    with open(ORIGINALS, encoding="ascii") as f:
        held = dict(line.split() for line in f)
    for key in sorted(k for k in marks.keys() | held.keys() if marks.get(k) != held.get(k)):
        fault("en", key, "stands for a text that PadForge changed: %s" % english.get(key))

    for tag in tags:
        path = os.path.join(HERE, tag + ".json")
        own = strings(os.path.join(root, "Strings." + tag + ".resx"))
        need = [k for k in box if k not in english or own.get(k, english[k]) != english[k]]
        if tag.split("-")[0] == "en":
            continue
        if not os.path.exists(path):
            if need:
                fault(tag, "-", "has no file, and %d keys need one" % len(need))
            continue
        files += 1
        raw = open(path, "rb").read()
        words = json.loads(raw)
        for key in need:
            if key not in words:
                fault(tag, key, "is missing")
        for key, value in words.items():
            if key not in box:
                fault(tag, key, "is not one of the box's keys")
            elif not isinstance(value, str) or value != value.strip() or not value:
                fault(tag, key, "is empty, or has a space at an end")
            elif holes(value) != holes(box[key]):
                fault(tag, key, "has the placeholders %s, not %s" % (sorted(holes(value).elements()), sorted(holes(box[key]).elements())))
            elif "Windows" in value and "Windows" not in box[key]:
                fault(tag, key, "names Windows")
            elif numbers(box[key]) - numbers(value) - {1}:
                fault(tag, key, "lacks the number %s" % sorted(numbers(box[key]) - numbers(value) - {1}))
            elif PLAY in box[key] and (PLAY in value) != (own.get(PLAY_TITLE, PLAY) == PLAY):
                fault(tag, key, "does not name Remote Play as PadForge does")
            elif box[key] in watch and own.get(watch[box[key]], box[key]) not in (box[key], value):
                if THIS_PC.get((tag, key), "\0") not in own[watch[box[key]]] or THIS_PC[tag, key] in value:
                    fault(tag, key, "does not read as PadForge's %s" % watch[box[key]])
        order = {k: words[k] for k in box if k in words}
        if raw != (json.dumps(order, indent=2, ensure_ascii=True) + "\n").encode() and not set(words) - set(box):
            fault(tag, "-", "is not in the table's order or form")
    print("%d keys, %d files, %d faults" % (len(box), files, faults))
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
