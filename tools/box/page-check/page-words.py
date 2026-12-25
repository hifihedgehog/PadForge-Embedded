"""Finds the words of the page that stay in English under every other language.

A page file keeps PadForge's English in a table it hands to BoxWords
(web/data/words.js). The box sends each translation with a mark of the English
it stands for, and the page takes the translation only where its own English
carries that mark. So an entry stays English when

- its text differs from PadForge's English for that key (Strings.resx),
- its key is one only the box has and its text differs from the box's English
  (s_boxWords in model/PlatformWords.cs), or
- its key is in neither, so that nothing is ever sent for it.

An entry whose text this check cannot read is listed as well.

A key of PadForge's in a table that never goes through BoxWords is listed
too. MEANT holds the entries that differ on purpose, each with its reason. One
that no longer differs is listed as well, so the list stays true.

Usage: python -I -B page-words.py [--padforge FOLDER]
FOLDER is PadForge's source, by default ../PadForge beside this repository.
Exit status 0 means nothing was listed, 1 means something was.
"""
import os
import re
import sys
import xml.etree.ElementTree as ET

sys.stdout.reconfigure(encoding="utf-8")

HERE = os.path.dirname(os.path.abspath(__file__))
BOXDIR = os.path.dirname(HERE)
WEB = os.path.join(BOXDIR, "web")

# (file, key): why the page has other words there than PadForge's English.
MEANT = {
}

LITERAL = r'(?:"(?:[^"\\\n]|\\.)*"|String\.fromCharCode\(0x[0-9A-Fa-f]+\))'
ENTRY = re.compile(r'(?<![\w.$"])"?([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)"?\s*:\s*(' + LITERAL + r'(?:\s*\+\s*' + LITERAL + r')*)\s*(?=[,}\n/])')
# The start of an entry, whatever stands behind it.
START = re.compile(r'(?<![\w.$"])"?([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)"?\s*:')
# A name for one character, which entries join like a literal.
NAMED = re.compile(r'\bvar ([A-Z]+) = (String\.fromCharCode\(0x[0-9A-Fa-f]+\));')
SIMPLE = {"n": "\n", "r": "\r", "t": "\t", "0": "\0", "b": "\b", "f": "\f", "v": "\v"}


def text_of(literals):
    """The text of one or more joined literals, whose escapes C# and
    JavaScript share. JavaScript's String.fromCharCode of one code is one
    too."""
    def one(m):
        e = m.group(1)
        return chr(int(e[1:], 16)) if len(e) > 1 else SIMPLE.get(e, e)
    joined = "".join(s[1:-1] if s[0] == '"' else "\\u%04x" % int(s[s.index("(") + 1:-1], 16) for s in re.findall(LITERAL, literals))
    out = re.sub(r"\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)", one, joined)
    return out.encode("utf-16", "surrogatepass").decode("utf-16")


def without_comments(source):
    """The source with each comment blanked, its lines and columns kept."""
    pattern = LITERAL + r"|'(?:[^'\\\n]|\\.)*'|//[^\n]*|/\*.*?\*/"
    return re.sub(pattern, lambda m: re.sub(r"[^\n]", " ", m.group(0)) if m.group(0)[0] == "/" else m.group(0),
                  source, flags=re.S)


def tables(source):
    """The ranges of the tables that go through BoxWords, written in its
    call or handed to it by their name."""
    starts = [m.end() for m in re.finditer(r"BoxWords\(\s*\{", source)]
    for m in re.finditer(r"BoxWords\(\s*(\w+)\s*\)", source):
        starts += [t.end() for t in re.finditer(r"\bvar " + m.group(1) + r" = \{", source)]
    for start in starts:
        depth, i = 0, start - 1
        while i < len(source):
            s = re.compile(LITERAL).match(source, i)
            if s:
                i = s.end()
                continue
            depth += {"{": 1, "}": -1}.get(source[i], 0)
            i += 1
            if not depth:
                break
        yield start, i


def main():
    at = sys.argv.index("--padforge") if "--padforge" in sys.argv else 0
    padforge = sys.argv[at + 1] if at else os.path.join(BOXDIR, "..", "..", "..", "PadForge")
    resx = os.path.join(padforge, "PadForge.App", "Resources", "Strings", "Strings.resx")
    english = {d.get("name"): d.findtext("value") or "" for d in ET.parse(resx).getroot().iter("data")}
    with open(os.path.join(BOXDIR, "model", "PlatformWords.cs"), encoding="utf-8") as f:
        cs = without_comments(f.read())
    body = cs[cs.index("s_boxWords ="):]
    body = body[:body.index("\n    };")]
    box = {k: text_of(v) for k, v in re.findall(
        r'\["(\w+)"\]\s*=\s*(' + LITERAL + r'(?:\s*\+\s*' + LITERAL + r')*)', body)}

    listed, met, files, entries = [], set(), 0, 0
    for folder, _, names in sorted(os.walk(WEB)):
        for name in sorted(names):
            if not name.endswith(".js"):
                continue
            path = os.path.join(folder, name)
            rel = os.path.relpath(path, WEB).replace(os.sep, "/")
            with open(path, encoding="utf-8") as f:
                source = without_comments(f.read())
            for named, literal in NAMED.findall(source):
                source = re.sub(r"\+(\s*)" + named + r"\b", lambda m: "+" + m.group(1) + literal, source)
            ranges = list(tables(source))
            files += bool(ranges)
            read = {m.start() for m in ENTRY.finditer(source)} | {
                i for m in re.finditer(LITERAL, source) for i in range(m.start(), m.end())}
            for a, b in ranges:
                listed += ["%s:%d %s: this check cannot read its text" % (rel, source.count("\n", 0, m.start()) + 1, m.group(1))
                           for m in START.finditer(source, a, b) if m.start() not in read]
            for m in ENTRY.finditer(source):
                key, text = m.group(1), text_of(m.group(2))
                inside = any(a <= m.start() < b for a, b in ranges)
                if not inside and key not in english and key not in box:
                    continue
                entries += 1
                right = english.get(key, box.get(key))
                if not inside:
                    fault = "its table never goes through BoxWords"
                elif right is None:
                    fault = "the key is neither PadForge's nor the box's"
                elif text != right:
                    fault = "reads %r where %s English is %r" % (text, "PadForge's" if key in english else "the box's", right)
                else:
                    continue
                if (rel, key) in MEANT:
                    met.add((rel, key))
                    continue
                listed.append("%s:%d %s: %s" % (rel, source.count("\n", 0, m.start()) + 1, key, fault))
    listed += ["%s %s: listed in MEANT and no longer differs" % k for k in sorted(set(MEANT) - met)]
    for line in listed:
        print(line)
    print("%d entries in %d files, %d listed, %d meant" % (entries, files, len(listed), len(met)))
    # A reading that found next to nothing is no pass.
    if not entries or not english or not box:
        print("nothing was read")
        return 1
    return 1 if listed else 0


if __name__ == "__main__":
    sys.exit(main())
