"""A phone on Answer From Another Device, for a page check on the box. The
check's page sends it the answer page's address and the typed code, a line
each, in a POST to PORT. It pairs as WebAssets/answer.html does (WebAnswer.cs
385-520 at bb59658c8), allows each question the box lists, and ends once the
box no longer knows it or closes the page.

Usage: python3 answer-phone.py PORT NAME SECONDS

It prints what the box answers, and never the address, the code or its key.
The box makes its own certificate, so none is checked.
"""
import http.client
import http.server
import json
import ssl
import sys
import time
import urllib.parse


def told(port, wait):
    """The lines the check's page posts."""
    lines = []

    class Page(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            lines.extend(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode().split("\n"))
            self.send_response(204)
            self.end_headers()

        def log_message(self, *args):
            pass

    with http.server.HTTPServer(("", port), Page) as server:
        server.timeout = wait
        server.handle_request()
    return lines


class Phone:
    def __init__(self, address):
        at = urllib.parse.urlsplit(address)
        self.host, self.path, self.cookie = at.netloc, at.path, None
        self.context = ssl._create_unverified_context()

    def call(self, method, path, body=None):
        """One request of the page's own, with the cookie the box gave."""
        link = http.client.HTTPSConnection(self.host, timeout=20, context=self.context)
        headers = {"Origin": "https://" + self.host, "Content-Type": "application/json"}
        if self.cookie:
            headers["Cookie"] = self.cookie
        link.request(method, self.path + path, None if body is None else json.dumps(body), headers)
        reply = link.getresponse()
        text = reply.read()
        if reply.getheader("Set-Cookie"):
            self.cookie = reply.getheader("Set-Cookie").split(";")[0]
        link.close()
        try:
            return reply.status, json.loads(text)
        except ValueError:
            return reply.status, {}


def main():
    port, name, seconds = int(sys.argv[1]), sys.argv[2], float(sys.argv[3])
    until = time.monotonic() + seconds
    lines = told(port, seconds)
    if len(lines) < 2:
        sys.exit("no page sent an address and a code")
    phone = Phone(lines[0])
    print("before it pairs:", *phone.call("GET", "/state"))
    print("a wrong code:", *phone.call("POST", "/pair", {"code": "none", "name": name}))
    print("paired:", *phone.call("POST", "/pair", {"code": lines[1], "name": name}))
    while time.monotonic() < until:
        try:
            status, said = phone.call("GET", "/state")
        except OSError:
            print("the box closed the page")
            return
        if status != 200:
            print("the box no longer knows it:", status, said)
            return
        for asked in said.get("questions", []):
            print("asked:", asked["title"], asked["detail"])
            print("allowed:", *phone.call("POST", "/answer", {"id": asked["id"], "nonce": asked["nonce"], "allow": True}))
        time.sleep(1)


main()
