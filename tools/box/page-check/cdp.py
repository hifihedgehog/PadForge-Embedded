"""Loads a page in a headless Edge of its own, prints console messages and
errors, runs optional scripts, and saves screenshots. No window opens, so
nothing shows on the screen.

Usage: python cdp.py [--gpu] [--eval-timeout SECONDS] [--context-menu-on-press]
                     [--ignore-certificate-errors] [--scrollbars] [--browser PATH]
                     URL OUTPREFIX STEPS...
A step is one of:
  wait:SECONDS
  eval:JAVASCRIPT          (prints the result, cut at 2000 characters)
  evalfile:PATH            (the same, with the script read from a file)
  save:PATH                (writes the last eval's whole result to PATH as JSON)
  shot:NAME                (saves OUTPREFIX-NAME.png)
  init:JAVASCRIPT          (runs in the page before its own scripts)
  key:NAME                 (presses and lets go of a key as the keyboard does,
                            to the element with the focus: ArrowUp, ArrowDown,
                            ArrowLeft, ArrowRight, PageUp, PageDown, Home, End,
                            Tab, Enter or Escape, after any of Shift+, Ctrl+,
                            Alt+ and Meta+)

A script can also move and press the mouse as a mouse does, through the
page's cdpMouse binding (mouse below), carry a drag the page starts to a
drop, through the cdpDrag binding (dragcall below), and have the page
act as the focused window, through the cdpFocus binding (focuscall
below), take another window size, through the cdpView binding
(viewcall below), and have the window's picture saved while it runs,
through the cdpShot binding (shotcall below). It can put a finger on the
page through the cdpTouch binding (touchcall below) and type letters through
the cdpType binding (typecall below).

An eval that returns a promise is waited for, 30 s at most unless
--eval-timeout gives longer. --context-menu-on-press has Edge raise a
right press's contextmenu with the press, as Chromium does on macOS and
Linux, where on Windows it comes with the release (context_menu_on_mouse_up,
web_preferences.h 64, read in WebFrameWidgetImpl::HandleMouseDown and
HandleMouseUp, Chromium 971a7443). --ignore-certificate-errors has Edge
take a certificate it cannot verify, as a phone's user takes the Web
Controller's self-signed one past the browser's warning (WebControllerTls.cs
17-19 at bb59658c8). A headless Edge draws no scroll bars, and --scrollbars
has it draw them, with the room they take on a PC. --browser runs another Chromium in place of Edge,
such as Chromium's headless shell, which answers a server's request for a
client certificate with none (HeadlessContentBrowserClient::
SelectClientCertificate), as a phone that holds no certificate does. Edge
here holds certificates a server may take, so at a server that asks for
one it waits on a picker that a headless run never answers. The box's
servers ask for none. WebGL draws with SwiftShader, in software,
unless --gpu asks for the machine's GPU through Direct3D 11. The Edge
profile lives beside OUTPREFIX. Each run lets Edge pick a free DevTools
port and reads it from the profile's DevToolsActivePort file, so runs
whose OUTPREFIX folders differ can overlap without one driving the
other's browser. wsfake.js, given as an init step, wraps the page's
WebSocket so a step can hold back the live messages and deliver its own.
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

import websocket

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

# A key's code and Windows key code, which Chromium needs to run its own
# action for the key, and the modifier bits Input.dispatchKeyEvent takes.
KEYS = {
    "ArrowLeft": 37, "ArrowUp": 38, "ArrowRight": 39, "ArrowDown": 40, "PageUp": 33, "PageDown": 34,
    "End": 35, "Home": 36, "Tab": 9, "Enter": 13, "Escape": 27, "Delete": 46, "Space": 32,
}
# What a key types, for the browser's own action.
TYPED = {"Enter": "\r", "Space": " "}
MODIFIERS = {"Alt": 1, "Ctrl": 2, "Meta": 4, "Shift": 8}


def key_of(name, mods=0):
    """What Input.dispatchKeyEvent takes for a key of KEYS."""
    return {"key": " " if name == "Space" else name, "code": name, "windowsVirtualKeyCode": KEYS[name],
            "nativeVirtualKeyCode": KEYS[name], "modifiers": mods}


def main():
    args = sys.argv[1:]
    gpu, eval_timeout, blink, certs, bars, browser = False, 30.0, [], [], [], EDGE
    while args and args[0].startswith("--"):
        flag = args.pop(0)
        if flag == "--gpu":
            gpu = True
        elif flag == "--context-menu-on-press":
            # Blink applies --blink-settings after the platform's own
            # preferences (WebViewImpl::UpdateWebPreferences).
            blink = ["--blink-settings=showContextMenuOnMouseUp=false"]
        elif flag == "--ignore-certificate-errors":
            certs = [flag]
        elif flag == "--scrollbars":
            bars = ["--hide-scrollbars=false"]
        elif flag == "--eval-timeout":
            eval_timeout = float(args.pop(0))
        elif flag == "--browser":
            browser = args.pop(0)
        else:
            print("unknown flag", flag)
            return 2
    url, prefix, steps = args[0], args[1], args[2:]
    profile = os.path.join(os.path.dirname(os.path.abspath(prefix)), "edge-profile-gpu" if gpu else "edge-profile")
    os.makedirs(profile, exist_ok=True)
    # Edge writes the port it picked for --remote-debugging-port=0 to this
    # file. A file left by an earlier run would name a closed port.
    port_file = os.path.join(profile, "DevToolsActivePort")
    try:
        os.remove(port_file)
    except FileNotFoundError:
        pass
    angle = ["--use-angle=d3d11", "--ignore-gpu-blocklist"] if gpu else ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
    edge = subprocess.Popen([
        browser, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
        f"--user-data-dir={profile}", "--window-size=1600,1000", "--no-first-run",
        # A new profile signs in with the Windows account by itself after
        # some minutes and begins to sync. A private window does neither.
        "--inprivate", "--disable-sync", "--disable-features=msImplicitSignin,msEdgeSyncConsent",
        "--disable-extensions", *angle, *blink, *certs, *bars, "about:blank",
    ])
    try:
        port = None
        for _ in range(150):
            try:
                with open(port_file, encoding="ascii") as f:
                    first = f.readline().strip()
                if first.isdigit():
                    port = int(first)
                    break
            except OSError:
                pass
            time.sleep(0.1)
        if port is None:
            print("Edge wrote no DevTools port")
            return 1
        target = None
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=1) as r:
                    for t in json.load(r):
                        if t.get("type") == "page":
                            target = t
                            break
            except OSError:
                pass
            if target:
                break
            time.sleep(0.1)
        if not target:
            print("no page target")
            return 1
        ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=30)
        ids = [0]

        sent_methods = {}
        shots = {}

        def send(method, params=None):
            ids[0] += 1
            sent_methods[ids[0]] = method
            ws.send(json.dumps({"id": ids[0], "method": method, "params": params or {}}))
            return ids[0]

        def pump(until_id=None, seconds=0.0, timeout=30.0):
            end = time.time() + seconds
            result = None
            while True:
                remaining = end - time.time()
                if until_id is None and remaining <= 0:
                    return result
                ws.settimeout(max(remaining, 0.05) if until_id is None else timeout)
                try:
                    msg = json.loads(ws.recv())
                except websocket.WebSocketTimeoutException:
                    if until_id is None:
                        return result
                    raise
                m = msg.get("method")
                if msg.get("id") in shots:
                    path = shots.pop(msg["id"])
                    if "result" in msg:
                        with open(path, "wb") as f:
                            f.write(base64.b64decode(msg["result"]["data"]))
                        print("saved", path)
                    else:
                        print("cdpShot: no picture for", path)
                elif m == "Runtime.consoleAPICalled":
                    p = msg["params"]
                    text = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
                    print(f"console.{p.get('type')}: {text}")
                elif m == "Runtime.exceptionThrown":
                    d = msg["params"]["exceptionDetails"]
                    ex = d.get("exception", {}).get("description") or d.get("text")
                    print(f"exception: {ex} at {d.get('url', '')}:{d.get('lineNumber')}")
                elif m == "Log.entryAdded":
                    e = msg["params"]["entry"]
                    print(f"log.{e.get('level')}: {e.get('text')} {e.get('url', '')}")
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpMouse":
                    mouse(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpDrag":
                    dragcall(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpFocus":
                    focuscall(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpView":
                    viewcall(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpShot":
                    shotcall(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpTouch":
                    touchcall(msg["params"].get("payload", ""))
                elif m == "Runtime.bindingCalled" and msg["params"].get("name") == "cdpType":
                    typecall(msg["params"].get("payload", ""))
                elif m == "Input.dragIntercepted":
                    held["data"] = msg["params"].get("data")
                elif "error" in msg and msg.get("id") != until_id:
                    # A reply nobody waits for, such as a mouse or drag
                    # event's, says only here that the browser refused it.
                    print(f"cdp error for {sent_methods.get(msg.get('id'), '?')}: {msg['error'].get('message')}")
                if until_id is not None and msg.get("id") == until_id:
                    return msg

        # A script's real mouse: the page calls cdpMouse with a JSON event,
        # {"type": "mousePressed", "mouseMoved" or "mouseReleased", "x", "y",
        # "button": "left" or "none", "buttons", "clickCount" and
        # "modifiers" (Alt 1, Ctrl 2, Meta 4, Shift 8)}, in the
        # page's CSS pixels, and the browser gets it as input, as a mouse
        # gives it. The reply is not waited for, so a script that is itself
        # being waited for can send them.
        def mouse(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpMouse: not JSON")
                return
            if ev.get("type") not in ("mousePressed", "mouseMoved", "mouseReleased"):
                print("cdpMouse: unknown type", ev.get("type"))
                return
            send("Input.dispatchMouseEvent", {
                "type": ev["type"], "x": float(ev.get("x", 0)), "y": float(ev.get("y", 0)),
                "button": ev.get("button", "none"), "buttons": int(ev.get("buttons", 0)),
                "clickCount": int(ev.get("clickCount", 0)), "modifiers": int(ev.get("modifiers", 0)),
                "pointerType": "mouse"})

        # A script's drag and drop. A headless browser has no system drag
        # loop, so a drag the page starts goes nowhere. The page calls
        # cdpDrag with {"type": "intercept", "enabled"}, and while it is on
        # the browser hands each drag that starts here, with its data,
        # instead (Input.setInterceptDrags, Input.dragIntercepted). Then
        # {"type": "dragEnter", "dragOver", "drop" or "dragCancel", "x",
        # "y"}, in the page's CSS pixels, gives the browser that event of
        # the held drag at that place (Input.dispatchDragEvent). A drop or
        # a cancel ends the drag. The reply is not waited for, as for the
        # mouse.
        held = {"data": None}

        def dragcall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpDrag: not JSON")
                return
            kind = ev.get("type")
            if kind == "intercept":
                send("Input.setInterceptDrags", {"enabled": bool(ev.get("enabled", True))})
                return
            if kind not in ("dragEnter", "dragOver", "drop", "dragCancel"):
                print("cdpDrag: unknown type", kind)
                return
            if held["data"] is None:
                print("cdpDrag: no drag is held")
                return
            send("Input.dispatchDragEvent", {
                "type": kind, "x": float(ev.get("x", 0)), "y": float(ev.get("y", 0)), "data": held["data"]})
            if kind in ("drop", "dragCancel"):
                held["data"] = None

        # A headless browser's page is never the focused window, so focus()
        # and blur() move the focus with no focus or blur event. The page
        # calls cdpFocus with {"enabled": true} to have the browser act as
        # if the page were the focused, active window, which raises those
        # events as a person's browser does, and with false to stop
        # (Emulation.setFocusEmulationEnabled). The reply is not waited for,
        # as for the mouse.
        def focuscall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpFocus: not JSON")
                return
            send("Emulation.setFocusEmulationEnabled", {"enabled": bool(ev.get("enabled", True))})

        # The page calls cdpView with {"width": W, "height": H} to take
        # that window size, as a person's smaller window does, and with
        # {} to go back to the 1600 by 1000 every run starts at
        # (Emulation.setDeviceMetricsOverride). The reply is not waited for,
        # as for the mouse: the page waits for its own resize.
        def viewcall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpView: not JSON")
                return
            send("Emulation.setDeviceMetricsOverride", {
                "width": int(ev.get("width", 1600)), "height": int(ev.get("height", 1000)),
                "deviceScaleFactor": 1, "mobile": False})

        # The page calls cdpType with {"text": T} to have each character of T
        # typed as a key does, into the element with the focus, or with
        # {"key": K, "how": "down" or "up"} to have a key of KEYS pressed or
        # let go. The reply is not waited for, as for the mouse.
        def typecall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpType: not JSON")
                return
            if ev.get("key") in KEYS:
                text = TYPED.get(ev["key"]) if ev.get("how") != "up" else None
                kind = "keyUp" if ev.get("how") == "up" else "keyDown" if text else "rawKeyDown"
                send("Input.dispatchKeyEvent", dict(key_of(ev["key"]), type=kind, **({"text": text} if text else {})))
                return
            for letter in str(ev.get("text", "")):
                send("Input.dispatchKeyEvent", {"type": "keyDown", "key": letter, "text": letter, "unmodifiedText": letter})
                send("Input.dispatchKeyEvent", {"type": "keyUp", "key": letter})

        # The page calls cdpTouch with {"type": "emulate", "enabled"} to have
        # the browser behave as one on a touch screen or to end that
        # (Emulation.setTouchEmulationEnabled), and with {"type":
        # "touchStart", "touchMove" or "touchEnd", "x", "y"}, in the page's
        # CSS pixels, to move one finger (Input.dispatchTouchEvent). The
        # browser scrolls, taps and cancels pointers for it as it does for a
        # person's. The reply is not waited for, as for the mouse.
        def touchcall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpTouch: not JSON")
                return
            kind = ev.get("type")
            if kind == "emulate":
                send("Emulation.setTouchEmulationEnabled", {"enabled": bool(ev.get("enabled")), "maxTouchPoints": 1})
            elif kind in ("touchStart", "touchMove", "touchEnd"):
                points = [] if kind == "touchEnd" else [{"x": float(ev.get("x", 0)), "y": float(ev.get("y", 0))}]
                send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
            else:
                print("cdpTouch: unknown type", kind)

        # The page calls cdpShot with {"name": N}, a name of up to 40
        # lower-case letters, digits and dashes, to have the window's
        # picture saved beside the end one as PREFIX-N.png. The reply is
        # not waited for, as for the mouse: the page waits a moment itself.
        def shotcall(payload):
            try:
                ev = json.loads(payload)
            except ValueError:
                print("cdpShot: not JSON")
                return
            name = str(ev.get("name", ""))
            if not re.fullmatch(r"[a-z0-9-]{1,40}", name):
                print("cdpShot: not a name")
                return
            shots[send("Page.captureScreenshot", {"format": "png"})] = f"{prefix}-{name}.png"

        for method in ("Runtime.enable", "Log.enable", "Page.enable"):
            pump(send(method))
        pump(send("Runtime.addBinding", {"name": "cdpMouse"}))
        pump(send("Runtime.addBinding", {"name": "cdpDrag"}))
        pump(send("Runtime.addBinding", {"name": "cdpFocus"}))
        pump(send("Runtime.addBinding", {"name": "cdpView"}))
        pump(send("Runtime.addBinding", {"name": "cdpShot"}))
        pump(send("Runtime.addBinding", {"name": "cdpTouch"}))
        pump(send("Runtime.addBinding", {"name": "cdpType"}))
        pump(send("Emulation.setDeviceMetricsOverride",
                  {"width": 1600, "height": 1000, "deviceScaleFactor": 1, "mobile": False}))
        for step in steps:
            if step.startswith("init:"):
                pump(send("Page.addScriptToEvaluateOnNewDocument", {"source": step[5:]}))
        steps = [s for s in steps if not s.startswith("init:")]
        pump(send("Page.navigate", {"url": url}))
        pump(seconds=3)
        last = None
        for step in steps:
            kind, _, arg = step.partition(":")
            if kind == "wait":
                pump(seconds=float(arg))
            elif kind in ("eval", "evalfile"):
                if kind == "evalfile":
                    with open(arg, encoding="utf-8") as f:
                        arg = f.read()
                r = pump(send("Runtime.evaluate", {"expression": arg, "awaitPromise": True, "returnByValue": True}),
                         timeout=eval_timeout)
                res = r.get("result", {})
                if "exceptionDetails" in res:
                    last = None
                    print("eval error:", res["exceptionDetails"].get("exception", {}).get("description"))
                else:
                    last = res.get("result", {}).get("value")
                    print("eval:", json.dumps(last)[:2000])
            elif kind == "save":
                with open(arg, "w", encoding="utf-8") as f:
                    json.dump(last, f, ensure_ascii=False, indent=1)
                print("saved", arg)
            elif kind == "key":
                parts = arg.split("+")
                name, mods = parts[-1], 0
                if name not in KEYS or any(m not in MODIFIERS for m in parts[:-1]):
                    print("unknown key", arg)
                    return 2
                for m in parts[:-1]:
                    mods |= MODIFIERS[m]
                key = key_of(name, mods)
                pump(send("Input.dispatchKeyEvent", dict(key, type="rawKeyDown")))
                pump(send("Input.dispatchKeyEvent", dict(key, type="keyUp")))
                print("key", arg)
            elif kind == "shot":
                r = pump(send("Page.captureScreenshot", {"format": "png"}))
                path = f"{prefix}-{arg}.png"
                with open(path, "wb") as f:
                    f.write(base64.b64decode(r["result"]["data"]))
                print("saved", path)
        ws.close()
        return 0
    finally:
        edge.terminate()
        try:
            edge.wait(10)
        except subprocess.TimeoutExpired:
            edge.kill()


if __name__ == "__main__":
    sys.exit(main())
