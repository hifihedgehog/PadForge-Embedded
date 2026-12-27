"""Loads a page in Firefox or in WebKitGTK, whose engine is the one of Safari,
and takes the steps and the page's bindings of cdp.py, so that a click script
made for Edge runs in them too. It runs on Linux, and the browser's window
stands on a display of its own that nobody sees (xvfb).

Usage: python3 other-browsers.py firefox|webkit [--eval-timeout SECONDS]
                     [--ignore-certificate-errors] URL OUTPREFIX STEPS...

The steps are cdp.py's (its header), and so is what is printed. A script finds
cdpMouse, cdpFocus, cdpView, cdpShot, cdpTouch, cdpType and cdpDrag on the page
as it does there.

Firefox (Debian's firefox-esr) is driven over WebDriver BiDi, which it serves
itself with --remote-debugging-port (python3-websocket). It does not run
headless, since it draws no 3D then. WebKitGTK's page stands in a window of
this program (python3-gi, gir1.2-webkit2-4.1), and its keys are the display's
own. WebKit's driver is not used: it lets go of the left button whichever
button was pressed (WebKitWebDriver 2.54.5). Both take the display's own mouse
(python3-xlib), since Firefox drops nothing for a mouse of its driver's.

What differs from cdp.py:
- cdpDrag moves the real mouse, and the browser carries the drag itself. The
  kit's "intercept" is a call for Edge and does nothing here.
- Firefox's window stands in its display's corner, so a mouse that would leave
  it to the left stops at the edge.
- WebKit has no finger here, and cdpTouch says so.
- On Linux and on macOS both raise a right press's contextmenu with the press,
  as Edge does here with --context-menu-on-press.
"""
import atexit
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time

FIREFOX = "/usr/bin/firefox-esr"

# Each key's code in WebDriver (its table of normalized key values) and its
# name in X. The modifiers' bits are those a script gives cdpMouse (cdp.py).
KEYS = {
    "ArrowLeft": (0xE012, "Left"), "ArrowUp": (0xE013, "Up"), "ArrowRight": (0xE014, "Right"), "ArrowDown": (0xE015, "Down"),
    "PageUp": (0xE00E, "Page_Up"), "PageDown": (0xE00F, "Page_Down"), "End": (0xE010, "End"), "Home": (0xE011, "Home"),
    "Tab": (0xE004, "Tab"), "Enter": (0xE006, "Return"), "Escape": (0xE00C, "Escape"), "Space": (0x20, "space"),
    "Alt": (0xE00A, "Alt_L"), "Ctrl": (0xE009, "Control_L"), "Meta": (0xE03D, "Super_L"), "Shift": (0xE008, "Shift_L"),
}
MODIFIERS = {"Alt": 1, "Ctrl": 2, "Meta": 4, "Shift": 8}
BUTTONS = {"left": 0, "middle": 1, "right": 2}
NAMES = ("cdpMouse", "cdpDrag", "cdpFocus", "cdpView", "cdpShot", "cdpTouch", "cdpType")
# The names in X of the characters a script types that are not their own.
CHARACTERS = {",": "comma", ".": "period", "-": "minus"}
WIDTH, HEIGHT = 1600, 1000


class Failed(Exception):
    """The browser refused a command."""


def own_display():
    """Starts a display of the run's own and names it to what starts after.

    It is never the one of the person at the computer, whose desktop the
    window would open on. No window manager runs there, so a window takes the
    size and the place it asks for."""
    for name in ("DISPLAY", "WAYLAND_DISPLAY"):
        os.environ.pop(name, None)
    r, w = os.pipe()
    process = started(["Xvfb", "-displayfd", str(w), "-screen", "0", "2560x1600x24", "-nolisten", "tcp"],
                      pass_fds=[w], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    os.close(w)
    with os.fdopen(r) as f:
        number = f.readline().strip()
    if not number:
        raise Failed("Xvfb gave no display")
    os.environ.update(DISPLAY=":" + number, GDK_BACKEND="x11")
    return process


class Browser:
    """What the two browsers share: the bindings' checks and the mouse.

    pointer takes steps of the mouse, each ("move", x, y), ("down", button) or
    ("up", button), and keys takes ("down", name) and ("up", name)."""

    corner = (0, 0)            # where the page's top left stands on the display

    def __init__(self, prefix):
        self.prefix = prefix
        self.held = 0          # the modifier bits held down now
        self.at = None         # where the mouse stands
        self.size = (WIDTH, HEIGHT)
        self.display = own_display()
        from Xlib import X, XK, display
        from Xlib.ext import xtest
        self.X, self.XK, self.xtest, self.x = X, XK, xtest, display.Display()

    # The page's calls. Each takes the JSON text cdp.py's binding takes.
    def called(self, name, payload):
        try:
            ev = json.loads(payload)
        except ValueError:
            print(name + ": not JSON")
            return
        try:
            getattr(self, "call_" + name)(ev)
        except Failed as e:
            print("%s: %s" % (name, e))

    def call_cdpMouse(self, ev):
        kind = ev.get("type")
        if kind not in ("mousePressed", "mouseMoved", "mouseReleased"):
            print("cdpMouse: unknown type", kind)
            return
        self.hold(int(ev.get("modifiers", 0)), True)
        steps = self.to(ev, kind == "mouseMoved")
        if kind != "mouseMoved":
            steps.append(("down" if kind == "mousePressed" else "up", BUTTONS.get(ev.get("button"), 0)))
        self.pointer(steps)
        if kind == "mouseReleased":
            self.hold(0, True)

    # The steps that take the mouse to an event's place. A mouse that stands
    # there already gives no event, and the page counts on hearing one of a
    # move, so that goes one pixel aside first.
    def to(self, ev, heard):
        x, y = (round(float(ev.get(k, 0))) for k in "xy")
        if (x, y) != self.at:
            steps = [("move", x, y)]
        elif heard:
            steps = [("move", x - 1 if x else 1, y), ("move", x, y)]
        else:
            steps = []
        self.at = (x, y)
        return steps

    def pointer(self, steps):
        for s in steps:
            if s[0] == "move":
                x, y = (max(at + by, 0) for at, by in zip(self.corner, s[1:]))
                self.xtest.fake_input(self.x, self.X.MotionNotify, x=x, y=y)
            else:
                self.xtest.fake_input(self.x, self.X.ButtonPress if s[0] == "down" else self.X.ButtonRelease, s[1] + 1)
        self.x.sync()

    # Presses and lets go of the modifier keys that differ from those held.
    # The mouse is the display's own and carries the ones held there, so for
    # the mouse they are the display's keys.
    def hold(self, bits, mouse=False):
        steps = [("down" if bits & bit else "up", name) for name, bit in MODIFIERS.items() if (bits ^ self.held) & bit]
        self.held = bits
        if steps:
            (self.display_keys if mouse else self.keys)(steps)

    def display_keys(self, steps):
        for s in steps:
            code = self.x.keysym_to_keycode(self.XK.string_to_keysym(KEYS[s[1]][1]))
            self.xtest.fake_input(self.x, self.X.KeyPress if s[0] == "down" else self.X.KeyRelease, code)
        self.x.sync()

    def key(self, name, bits):
        self.hold(bits)
        self.keys([("down", name), ("up", name)])
        self.hold(0)

    # A drag runs on the browser's own, so its steps are the mouse's. Firefox
    # takes the first of the mouse's moves for the drag's start and tells the
    # page of the next, so each place is reached in two. WebKitGTK tells of a
    # move alone, and takes two that come together for one, so each has a
    # moment of its own.
    def call_cdpDrag(self, ev):
        kind = ev.get("type")
        if kind == "intercept":
            return
        if kind in ("dragEnter", "dragOver"):
            for step in self.to(ev, True) + self.to(ev, True):
                self.pointer([step])
                time.sleep(0.05)
        elif kind == "drop":
            self.pointer(self.to(ev, False) + [("up", 0)])
        elif kind == "dragCancel":
            self.key("Escape", 0)
        else:
            print("cdpDrag: unknown type", kind)

    def call_cdpFocus(self, ev):
        if ev.get("enabled", True):
            self.focus()

    def call_cdpView(self, ev):
        self.size = (int(ev.get("width", WIDTH)), int(ev.get("height", HEIGHT)))
        self.view(*self.size)

    def call_cdpShot(self, ev):
        name = str(ev.get("name", ""))
        if not re.fullmatch(r"[a-z0-9-]{1,40}", name):
            print("cdpShot: not a name")
            return
        self.shot(name)

    def shot(self, name):
        path = "%s-%s.png" % (self.prefix, name)
        self.picture(path)
        print("saved", path)

    def call_cdpTouch(self, ev):
        kind = ev.get("type")
        if kind == "emulate":
            return
        if kind not in ("touchStart", "touchMove", "touchEnd"):
            print("cdpTouch: unknown type", kind)
            return
        self.finger(kind, round(float(ev.get("x", 0))), round(float(ev.get("y", 0))))

    def call_cdpType(self, ev):
        if ev.get("key") in KEYS:
            self.keys([("up" if ev.get("how") == "up" else "down", ev["key"])])
            return
        for letter in str(ev.get("text", "")):
            self.letter(letter)


class Firefox(Browser):
    def __init__(self, prefix, certs):
        super().__init__(prefix)
        profile = os.path.join(os.path.dirname(os.path.abspath(prefix)), "firefox-profile")
        shutil.rmtree(profile, ignore_errors=True)
        os.makedirs(profile)
        with open(os.path.join(profile, "user.js"), "w", encoding="ascii") as f:
            f.write('user_pref("browser.shell.checkDefaultBrowser", false);\n'
                    'user_pref("datareporting.policy.dataSubmissionEnabled", false);\n'
                    'user_pref("app.update.enabled", false);\n'
                    'user_pref("browser.startup.page", 0);\n'
                    'user_pref("browser.aboutwelcome.enabled", false);\n'
                    'user_pref("webgl.force-enabled", true);\n')
        self.log = open(prefix + "-firefox.log", "w", encoding="utf-8", errors="replace")
        self.process = started(
            [FIREFOX, "--no-remote", "--profile", profile, "--remote-debugging-port", "0",
             "--width", str(WIDTH), "--height", str(HEIGHT + 200), "about:blank"],
            stdout=self.log, stderr=subprocess.PIPE, text=True, errors="replace")
        self.address = None
        threading.Thread(target=self.read_errors, daemon=True).start()
        end = time.time() + 60
        while self.address is None and time.time() < end and self.process.poll() is None:
            time.sleep(0.05)
        if self.address is None:
            raise Failed("Firefox named no address for its driver")
        import websocket
        self.websocket = websocket
        self.ws = websocket.create_connection(self.address + "/session", timeout=60, suppress_origin=True)
        self.ids, self.replies, self.asked = 0, {}, {}
        self.ask("session.new", {"capabilities": {"alwaysMatch": {"acceptInsecureCerts": bool(certs)}}})
        # The tab Firefox starts with leaves the keyboard with the address bar.
        # A new one has it in the page.
        first = self.ask("browsingContext.getTree", {})["contexts"][0]["context"]
        self.context = self.ask("browsingContext.create", {"type": "tab", "background": False})["context"]
        self.ask("browsingContext.close", {"context": first})
        self.ask("session.subscribe", {"events": ["log.entryAdded", "script.message"]})
        # The second line keeps Firefox's own context menu shut, which would
        # take the presses that follow. A headless browser opens none.
        self.ask("script.addPreloadScript", {
            "functionDeclaration": "(send) => { for (const n of %s) window[n] = (p) => send("
                                   "[n, window.mozInnerScreenX, window.mozInnerScreenY, p].join(' '));"
                                   "window.addEventListener('contextmenu', (e) => e.preventDefault()); }" % json.dumps(NAMES),
            "arguments": [{"type": "channel", "value": {"channel": "calls"}}]})
        self.view(WIDTH, HEIGHT)

    def read_errors(self):
        for line in self.process.stderr:
            m = re.search(r"WebDriver BiDi listening on (ws://\S+)", line)
            if m:
                self.address = m.group(1)
            self.log.write(line)

    def send(self, method, params):
        self.ids += 1
        self.asked[self.ids] = method
        self.ws.send(json.dumps({"id": self.ids, "method": method, "params": params}))
        return self.ids

    # Reads what the browser says until the reply to an ask, or for a time.
    def pump(self, until=None, seconds=0.0, timeout=60.0):
        end = time.time() + (timeout if until is not None else seconds)
        while True:
            left = end - time.time()
            if left <= 0:
                if until is not None:
                    raise Failed("no answer to %s in %d s" % (self.asked.get(until), timeout))
                return None
            self.ws.settimeout(max(left, 0.05))
            try:
                msg = json.loads(self.ws.recv())
            except self.websocket.WebSocketTimeoutException:
                continue
            if msg.get("type") == "event":
                self.event(msg["method"], msg["params"])
                continue
            method = self.asked.pop(msg.get("id"), "?")
            if msg.get("id") == until:
                if msg.get("type") == "error":
                    raise Failed("%s: %s" % (msg.get("error"), str(msg.get("message"))[:400]))
                return msg["result"]
            # A reply nobody waits for, such as a move of the mouse's.
            if msg.get("type") == "error":
                print("driver error for %s: %s" % (method, str(msg.get("message"))[:200]))

    def ask(self, method, params, timeout=60.0):
        return self.pump(self.send(method, params), timeout=timeout)

    def event(self, method, p):
        if method == "script.message":
            name, left, top, payload = p["data"]["value"].split(" ", 3)
            self.corner = round(float(left)), round(float(top))
            self.called(name, payload)
        elif method == "log.entryAdded":
            text = str(p.get("text"))
            if p.get("type") == "console":
                print("console.%s: %s" % (p.get("method"), text))
            else:
                frames = (p.get("stackTrace") or {}).get("callFrames") or [{}]
                print("%s: %s at %s:%s" % ("exception" if p.get("level") == "error" else "log." + str(p.get("level")), text,
                                           frames[0].get("url", ""), frames[0].get("lineNumber")))

    # No reply is waited for, so a script that is itself being waited for can
    # press a key.
    def perform(self, actions):
        self.send("input.performActions", {"context": self.context, "actions": actions})

    # A finger stays on the page.
    def finger(self, kind, x, y):
        x, y = min(max(x, 0), self.size[0] - 1), min(max(y, 0), self.size[1] - 1)
        move = {"type": "pointerMove", "duration": 0, "x": x, "y": y, "origin": "viewport"}
        steps = {"touchStart": [move, {"type": "pointerDown", "button": 0}], "touchMove": [move],
                 "touchEnd": [{"type": "pointerUp", "button": 0}]}[kind]
        self.perform([{"type": "pointer", "id": "finger", "parameters": {"pointerType": "touch"}, "actions": steps}])

    def keys(self, steps):
        self.perform([{"type": "key", "id": "keyboard", "actions": [
            {"type": "keyDown" if s[0] == "down" else "keyUp", "value": chr(KEYS[s[1]][0])} for s in steps]}])

    def letter(self, letter):
        self.perform([{"type": "key", "id": "keyboard", "actions": [
            {"type": "keyDown", "value": letter}, {"type": "keyUp", "value": letter}]}])

    def focus(self):
        self.send("browsingContext.activate", {"context": self.context})

    def view(self, w, h):
        self.send("browsingContext.setViewport", {"context": self.context, "viewport": {"width": w, "height": h}, "devicePixelRatio": 1})

    def picture(self, path):
        data = self.ask("browsingContext.captureScreenshot", {"context": self.context, "origin": "viewport"})["data"]
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))

    def init(self, script):
        self.ask("script.addPreloadScript", {"functionDeclaration": "() => { (0, eval)(%s); }" % json.dumps(script)})

    def open(self, url):
        self.ask("browsingContext.navigate", {"context": self.context, "url": url, "wait": "complete"})

    def eval(self, script, timeout):
        r = self.ask("script.evaluate", {
            "expression": "Promise.resolve((0, eval)(%s)).then((v) => JSON.stringify(v === undefined ? null : v))" % json.dumps(script),
            "target": {"context": self.context}, "awaitPromise": True, "resultOwnership": "none"}, timeout=timeout)
        if r.get("type") == "exception":
            raise Failed(str(r["exceptionDetails"].get("text"))[:1000])
        return json.loads(r["result"]["value"])

    def close(self):
        try:
            self.ask("browser.close", {}, timeout=10)
        except (Failed, OSError, self.websocket.WebSocketException):
            pass
        end(self.process)
        end(self.display)
        self.log.close()


class WebKit(Browser):
    # Its window stands where the mouse can leave it on every side with a button
    # held.
    corner = LEFT, TOP = 400, 300

    def __init__(self, prefix, certs):
        super().__init__(prefix)
        import gi
        gi.require_version("Gdk", "3.0")
        gi.require_version("Gtk", "3.0")
        gi.require_version("WebKit2", "4.1")
        from gi.repository import Gdk, GLib, Gtk, WebKit2
        self.Gdk, self.GLib, self.Gtk, self.WebKit2 = Gdk, GLib, Gtk, WebKit2
        context = WebKit2.WebContext.new_ephemeral()
        if certs:
            context.get_website_data_manager().set_tls_errors_policy(WebKit2.TLSErrorsPolicy.IGNORE)
        self.content = WebKit2.UserContentManager()
        self.content.connect("script-message-received::calls", self.message)
        self.content.register_script_message_handler("calls")
        self.init("%s.forEach(function (n) { window[n] = function (p) { window.webkit.messageHandlers.calls.postMessage(n + ' ' + p); }; });"
                  % json.dumps(NAMES))
        self.page = WebKit2.WebView(web_context=context, user_content_manager=self.content)
        self.page.get_settings().set_enable_write_console_messages_to_stdout(True)
        # No context menu of WebKit's own, as in Firefox.
        self.page.connect("context-menu", lambda *a: True)
        self.loaded = None
        self.page.connect("load-changed", self.load_changed)
        self.page.connect("load-failed", self.load_failed)
        self.page.connect("web-process-terminated", lambda *a: print("exception: the page's process ended"))
        self.page.connect("create", self.opened)
        self.window = Gtk.Window()
        self.window.set_decorated(False)
        self.window.add(self.page)
        self.window.set_default_size(WIDTH, HEIGHT)
        self.window.move(self.LEFT, self.TOP)
        self.window.show_all()
        self.focus()

    # A window the page opens stands in the display's corner, beside the
    # page's own.
    def opened(self, page, _action):
        other = self.WebKit2.WebView.new_with_related_view(page)
        window = self.Gtk.Window()
        window.set_decorated(False)
        window.add(other)
        window.set_default_size(self.LEFT, self.TOP)
        window.move(0, 0)
        other.connect("ready-to-show", lambda _other: window.show_all())
        other.connect("close", lambda _other: window.destroy())
        return other

    # Runs the window's events for a time, or until done says so.
    def pump(self, seconds=0.0, done=None):
        end = time.time() + seconds
        context = self.GLib.MainContext.default()
        while time.time() < end and not (done and done()):
            if not context.iteration(False):
                time.sleep(0.002)
        sys.stdout.flush()

    def message(self, _manager, result):
        name, _, payload = result.get_js_value().to_string().partition(" ")
        if name in NAMES:
            self.called(name, payload)

    def load_changed(self, _page, event):
        if event == self.WebKit2.LoadEvent.FINISHED:
            self.loaded = self.loaded or "yes"

    def load_failed(self, _page, _event, _address, error):
        self.loaded = error.message
        return False

    def keys(self, steps):
        self.display_keys(steps)

    def letter(self, letter):
        code = self.x.keysym_to_keycode(self.XK.string_to_keysym(CHARACTERS.get(letter, letter)))
        self.xtest.fake_input(self.x, self.X.KeyPress, code)
        self.xtest.fake_input(self.x, self.X.KeyRelease, code)
        self.x.sync()

    def finger(self, kind, x, y):
        raise Failed("WebKit has no finger here")

    def focus(self):
        self.window.present()
        self.page.grab_focus()

    def view(self, w, h):
        self.window.resize(w, h)

    def picture(self, path):
        at = self.window.get_window()
        self.Gdk.pixbuf_get_from_window(at, 0, 0, at.get_width(), at.get_height()).savev(path, "png", [], [])

    def init(self, script):
        self.content.add_script(self.WebKit2.UserScript(script, self.WebKit2.UserContentInjectedFrames.ALL_FRAMES,
                                                        self.WebKit2.UserScriptInjectionTime.START, None, None))

    def open(self, url):
        self.page.load_uri(url)
        self.pump(60, lambda: self.loaded)
        if self.loaded != "yes":
            raise Failed("the page did not load: %s" % self.loaded)

    def eval(self, script, timeout):
        got = []

        def answer(page, result):
            try:
                got.append(json.loads(page.call_async_javascript_function_finish(result).to_string()))
            except self.GLib.Error as e:
                got.append(Failed(e.message))

        self.page.call_async_javascript_function(
            "const v = await (0, eval)(text); return JSON.stringify(v === undefined ? null : v);", -1,
            self.GLib.Variant("a{sv}", {"text": self.GLib.Variant("s", script)}), None, None, None, answer)
        self.pump(timeout, lambda: got)
        if not got:
            raise Failed("the script gave no result in %d s" % timeout)
        if isinstance(got[0], Failed):
            raise got[0]
        return got[0]

    def close(self):
        self.window.destroy()
        self.pump(0.2)
        end(self.display)


def end(process):
    process.terminate()
    try:
        process.wait(10)
    except subprocess.TimeoutExpired:
        process.kill()


def started(*args, **options):
    """A process that ends with this script, also when a browser fails to start."""
    process = subprocess.Popen(*args, **options)
    atexit.register(end, process)
    return process


def main():
    args = sys.argv[1:]
    if len(args) < 3 or args[0] not in ("firefox", "webkit"):
        print(__doc__)
        return 2
    kind = args.pop(0)
    certs, eval_timeout = False, 30.0
    while args and args[0].startswith("--"):
        flag = args.pop(0)
        if flag == "--ignore-certificate-errors":
            certs = True
        elif flag == "--eval-timeout":
            eval_timeout = float(args.pop(0))
        else:
            print("unknown flag", flag)
            return 2
    url, prefix, steps = args[0], args[1], args[2:]
    os.makedirs(os.path.dirname(os.path.abspath(prefix)), exist_ok=True)
    browser = (Firefox if kind == "firefox" else WebKit)(prefix, certs)
    try:
        for step in steps:
            if step.startswith("init:"):
                browser.init(step[5:])
        browser.open(url)
        browser.pump(seconds=3)
        last = None
        for step in steps:
            what, _, arg = step.partition(":")
            if what == "wait":
                browser.pump(seconds=float(arg))
            elif what in ("eval", "evalfile"):
                if what == "evalfile":
                    with open(arg, encoding="utf-8") as f:
                        arg = f.read()
                try:
                    last = browser.eval(arg, eval_timeout)
                    print("eval:", json.dumps(last)[:2000])
                except Failed as e:
                    last = None
                    print("eval error:", e)
            elif what == "save":
                with open(arg, "w", encoding="utf-8") as f:
                    json.dump(last, f, ensure_ascii=False, indent=1)
                print("saved", arg)
            elif what == "key":
                parts = arg.split("+")
                if parts[-1] not in KEYS or parts[-1] in MODIFIERS or any(m not in MODIFIERS for m in parts[:-1]):
                    print("unknown key", arg)
                    return 2
                browser.key(parts[-1], sum(MODIFIERS[m] for m in parts[:-1]))
                print("key", arg)
            elif what == "shot":
                browser.shot(arg)
        return 0
    finally:
        browser.close()


if __name__ == "__main__":
    sys.exit(main())
