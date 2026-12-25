"""Checks the page that asks for the access code, in a headless Edge with no
cookie. It has a field for the code and a button, which need no script. Its one
script (web/at-box.js) shows another button under them, for somebody who stands
at the box. The page is served with that one hidden, and a press on it brings
one line: what to press on a controller, with a row of six keys under it, or
what is in the way. A wrong code brings the page back. The right code, typed with
a space before it, opens PadForge's page, which takes the code off the address,
and the next visit to the plain address needs no code.

Usage: python -I -B code-field.py URL < CODEFILE
URL is the page's plain address, such as http://ADDRESS:8088/. The code comes
on standard input, so no command line holds it. The script prints yes or no
for each part and never the code. The browser's folder, which holds the
page's cookie, is a temporary one that goes at the end. The box counts the
wrong code as a try, one of the 20 it takes in a minute. A new box shows its
code to its first visitor and asks nobody for it, so the script opens the page
with the code once before.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))

SEEN = """(function () {
  var f = document.querySelector("form"), i = f && f.elements.code, b = f && f.querySelector("button");
  var a = document.getElementById("at-box"), k = a && a.querySelector("button"), x = new XMLHttpRequest();
  x.open("GET", "/", false);
  x.send();
  function room(e) { var r = e && e.getBoundingClientRect(); return !!r && r.width > 40 && r.height >= 24 && r.right <= innerWidth; }
  return JSON.stringify({ title: document.title, label: f ? document.querySelector("label[for=code]").textContent : "",
    button: b ? b.textContent : "", shown: room(i) && room(b), empty: !!i && i.value === "",
    scripts: Array.from(document.scripts, function (s) { return s.getAttribute("src"); }),
    ask: k ? k.textContent : "", asks: room(k), asking: !!k && k.disabled, served: x.responseText.indexOf('<div id="at-box" hidden>') > 0,
    lines: Array.from(document.querySelectorAll("#at-box p")).filter(function (e) { return room(e.parentNode) && !e.hidden; }).map(function (e) { return e.getAttribute("data-state"); }),
    keys: Array.from(document.querySelectorAll("#at-box li")).filter(function (e) { return e.getBoundingClientRect().width >= 24; }).length,
    app: document.title === "PadForge" && !!window.BoxShell, code: /code=/.test(location.href) });
})()"""
TYPE = """(function () {
  var i = document.querySelector("form").elements.code;
  i.focus();
  document.execCommand("insertText", false, %s);
  return i.value.length;
})()"""


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"http://[^/]+/", sys.argv[1]):
        sys.exit(__doc__)
    code = sys.stdin.read().strip()
    if not re.fullmatch(r"[0-9]{6}|[0-9]{8}", code):
        sys.exit("no code of six or eight digits on standard input")
    with urllib.request.urlopen(sys.argv[1] + "?code=" + code, timeout=15) as page:
        page.read()
    wrong = str((int(code) + 1) % 10 ** len(code)).zfill(len(code))
    press = 'eval:document.querySelector("form button").click()'
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        def script(name, text):
            path = os.path.join(folder, name)
            with open(path, "w", encoding="ascii") as f:
                f.write(text)
            return "evalfile:" + path
        seen = script("seen.js", SEEN)
        run = subprocess.run(
            [sys.executable, "-I", "-B", os.path.join(HERE, "cdp.py"), sys.argv[1], os.path.join(folder, "page"),
             "wait:2", seen,
             'eval:document.querySelector("#at-box button").click()', "wait:2", seen,
             script("wrong.js", TYPE % json.dumps(wrong)), press, "wait:2", seen,
             script("right.js", TYPE % json.dumps(" " + code)), press, "wait:6", seen,
             'eval:location.href = "/"; 1', "wait:6", seen],
            capture_output=True, text=True, encoding="utf-8", errors="replace")
    found = []
    for line in run.stdout.splitlines():
        if not line.startswith("eval: "):
            continue
        value = line[6:]
        for _ in range(2):  # an eval's string is printed as JSON, and it holds JSON
            try:
                value = json.loads(value)
            except (TypeError, ValueError):
                break
        if isinstance(value, dict):
            found.append(value)
    if len(found) != 5:
        print(run.stdout.replace(code, "CODE").replace(wrong, "WRONG")[-1500:])
        print(run.stderr.replace(code, "CODE").replace(wrong, "WRONG")[-1500:])
        sys.exit("the browser gave %d of 5 readings" % len(found))
    first, asked, after_wrong, opened, plain = found
    parts = [
        ("the page has the field, its label %s and the button %s" % (json.dumps(first["label"]), json.dumps(first["button"])),
         first["shown"] and bool(first["label"]) and bool(first["button"]) and first["empty"] and not first["app"]),
        ("its one script is that of the button %s, which shows" % json.dumps(first["ask"]),
         first["scripts"] == ["/at-box.js"] and first["asks"] and bool(first["ask"]) and not first["asking"]
         and first["lines"] == [] and first["keys"] == 0),
        ("the page as it is served hides that button", first["served"]),
        ("a press on it brings one line, %s, with %d keys, and the field stays" % (", ".join(asked["lines"]), asked["keys"]),
         asked["lines"] in (["press"], ["over display engine"], ["engine", "over display engine"]) and asked["asking"]
         and asked["keys"] == (6 if asked["lines"][0] == "press" else 0) and asked["shown"] and asked["empty"]),
        ("a wrong code brings the page back with an empty field",
         after_wrong["shown"] and after_wrong["empty"] and not after_wrong["app"]),
        ("the right code, typed with a space before it, opens PadForge's page", opened["app"]),
        ("the address holds no code then", opened["app"] and not opened["code"]),
        ("the plain address opens the page without a code from then on", plain["app"] and not plain["code"]),
    ]
    for what, ok in parts:
        print("%s: %s" % (what, "yes" if ok else "no"))
    sys.exit(0 if all(ok for _, ok in parts) else 1)


if __name__ == "__main__":
    main()
