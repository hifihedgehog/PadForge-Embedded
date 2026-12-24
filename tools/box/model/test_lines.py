"""Tests for lines.py on a source file of their own, so they need no PadForge.
Run: python -I -B tools/box/model/test_lines.py"""

import json
import os
import subprocess
import sys
import tempfile
import unittest

TOOL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lines.py")

# Lines 3-5 are copied, 6-8 have the box's text in their place, 9-10 are
# copied, 11 is left out with nothing in its place, 12-13 are copied.
SOURCE = ["class A", "{", "    int B()", "    {", "        int x = 1;", "        x += 1;", "        x += 2;",
          "        x += 3;", "        return x;", "    }", "", "    int C()", "        => 4;", "}"]
ENTRY = {
    "name": "A.B.cs", "source": "A.cs",
    "parts": [{"first": 3, "last": 5}, {"text": "        x += 6;"}, {"first": 9, "last": 10}, {"first": 12, "last": 13}],
    "check": {"1": "class A"},
    "prefix": "class A\n{", "suffix": "}",
}


class Lines(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = folder.name
        self.listing = os.path.join(self.root, "lines.json")
        self.source(SOURCE)
        with open(self.listing, "w", encoding="utf-8", newline="") as f:
            json.dump([ENTRY, dict(ENTRY, name="other.cs")], f)

    def source(self, lines, end="\n"):
        with open(os.path.join(self.root, "A.cs"), "w", encoding="utf-8", newline="") as f:
            f.write(end.join(lines) + end)

    def entries(self):
        with open(self.listing, encoding="utf-8") as f:
            return json.load(f)

    def run_tool(self, *args):
        return subprocess.run([sys.executable, "-I", "-B", TOOL, *args], capture_output=True, text=True)

    def stamp(self, *names):
        return self.run_tool("--stamp", self.root, self.listing, *names)

    def copy(self):
        return self.run_tool(self.root, "0123abc", self.listing, os.path.join(self.root, "out"))

    def stops(self, name, *words):
        done = self.copy()
        self.assertNotEqual(done.returncode, 0)
        for word in (name, *words):
            self.assertIn(word, done.stderr)

    def test_copies_what_it_was_written_for(self):
        self.assertEqual(self.stamp("A.B.cs", "other.cs").returncode, 0)
        done = self.copy()
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(os.path.join(self.root, "out", "A.B.cs"), encoding="utf-8") as f:
            out = f.read().split("\n")
        self.assertEqual(out[3:], SOURCE[2:5] + ["        x += 6;"] + SOURCE[8:10] + SOURCE[11:13] + ["}"])
        self.source(SOURCE, "\r\n")
        self.assertEqual(self.copy().returncode, 0)

    def test_stops_at_a_block_that_moved_or_changed(self):
        self.stamp("A.B.cs", "other.cs")
        self.source(SOURCE[:2] + ["", "    }"] + SOURCE[2:])
        self.stops("A.B.cs", "the lines it copies")
        self.source(SOURCE[:4] + ["        int x = 2;"] + SOURCE[5:])
        self.stops("A.B.cs", "3-5 and 9-10 and 12-13", "the lines it copies")
        self.source(SOURCE[:6] + ["        x += 9;"] + SOURCE[7:])
        self.stops("A.B.cs", "6-8", "the lines its text stands in for")

    def test_a_line_left_out_with_nothing_in_its_place_may_change(self):
        self.stamp("A.B.cs", "other.cs")
        self.source(SOURCE[:10] + ["    // C"] + SOURCE[11:])
        self.assertEqual(self.copy().returncode, 0)

    def test_an_entry_without_its_values_stops(self):
        self.stamp("A.B.cs")
        self.stops("other.cs", "not None")

    def test_stamps_only_what_is_named(self):
        self.stamp("A.B.cs")
        first, other = self.entries()
        self.assertEqual((len(first["sha"]), len(first["left"])), (16, 16))
        self.assertNotIn("sha", other)
        self.assertNotEqual(self.stamp().returncode, 0)
        self.assertNotEqual(self.stamp("none.cs").returncode, 0)
        self.assertNotIn("sha", self.entries()[1])

    def test_a_stamp_takes_away_a_value_that_is_no_longer_needed(self):
        self.stamp("A.B.cs", "other.cs")
        entries = self.entries()
        entries[0]["parts"] = [{"first": 3, "last": 10}]
        with open(self.listing, "w", encoding="utf-8", newline="") as f:
            json.dump(entries, f)
        self.stamp("A.B.cs")
        self.assertNotIn("left", self.entries()[0])
        self.assertEqual(self.copy().returncode, 0)


if __name__ == "__main__":
    unittest.main()
