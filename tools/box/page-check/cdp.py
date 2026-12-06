"""Loads a page in a headless Edge of its own, prints console messages and
errors, runs optional scripts, and saves screenshots. No window opens, so
nothing shows on the screen.

Usage: python cdp.py [--gpu] URL OUTPREFIX STEPS...
A step is one of:
  wait:SECONDS
  eval:JAVASCRIPT          (prints the result)
  shot:NAME                (saves OUTPREFIX-NAME.png)
  init:JAVASCRIPT          (runs in the page before its own scripts)

WebGL draws with SwiftShader, in software, unless --gpu asks for the
machine's GPU through Direct3D 11. The Edge profile lives beside
OUTPREFIX. Each run lets Edge pick a free DevTools port and reads it from
the profile's DevToolsActivePort file, so runs whose OUTPREFIX folders
differ can overlap without one driving the other's browser. wsfake.js,
given as an init step, wraps the page's WebSocket so a step can hold back
the live messages and deliver its own.
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.request

import websocket

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def main():
    args = sys.argv[1:]
    gpu = bool(args) and args[0] == "--gpu"
    if gpu:
        args = args[1:]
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
        EDGE, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
        f"--user-data-dir={profile}", "--window-size=1600,1000", "--no-first-run",
        "--disable-extensions", *angle, "about:blank",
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

        def send(method, params=None):
            ids[0] += 1
            ws.send(json.dumps({"id": ids[0], "method": method, "params": params or {}}))
            return ids[0]

        def pump(until_id=None, seconds=0.0):
            end = time.time() + seconds
            result = None
            while True:
                remaining = end - time.time()
                if until_id is None and remaining <= 0:
                    return result
                ws.settimeout(max(remaining, 0.05) if until_id is None else 30)
                try:
                    msg = json.loads(ws.recv())
                except websocket.WebSocketTimeoutException:
                    if until_id is None:
                        return result
                    raise
                m = msg.get("method")
                if m == "Runtime.consoleAPICalled":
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
                if until_id is not None and msg.get("id") == until_id:
                    return msg

        for method in ("Runtime.enable", "Log.enable", "Page.enable"):
            pump(send(method))
        pump(send("Emulation.setDeviceMetricsOverride",
                  {"width": 1600, "height": 1000, "deviceScaleFactor": 1, "mobile": False}))
        for step in steps:
            if step.startswith("init:"):
                pump(send("Page.addScriptToEvaluateOnNewDocument", {"source": step[5:]}))
        steps = [s for s in steps if not s.startswith("init:")]
        pump(send("Page.navigate", {"url": url}))
        pump(seconds=3)
        for step in steps:
            kind, _, arg = step.partition(":")
            if kind == "wait":
                pump(seconds=float(arg))
            elif kind == "eval":
                r = pump(send("Runtime.evaluate", {"expression": arg, "awaitPromise": True, "returnByValue": True}))
                res = r.get("result", {})
                if "exceptionDetails" in res:
                    print("eval error:", res["exceptionDetails"].get("exception", {}).get("description"))
                else:
                    print("eval:", json.dumps(res.get("result", {}).get("value"))[:2000])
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
