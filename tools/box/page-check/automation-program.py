"""An outside program on PadForge's Automation, for a page check on the box.
It speaks the pipe's lines as a script does (AutomationSession.cs and
AutomationSessions.cs under Services/Automation at bb59658c8), over the Unix
socket .NET makes of the pipe on Linux. Only root and the box's own user may
connect.

Usage: python3 automation-program.py PIPE NAME LEVEL SECONDS [LINE...]

PIPE is the socket, /tmp/CoreFxPipe_PadForge.Automation on an installed box,
with a dot and the page's port after it on a second copy. The program waits
for the pipe, says hello as NAME at LEVEL (commands, read, send-inputs or
change-settings), sends each LINE and prints its answer, then beats until
SECONDS are over. A LINE of ~N beats for N seconds, since PadForge's record
joins the same calls in one entry until they pause. A LINE of import NAME
imports a profile of that name from a file made here. PadForge knows a program
by its file, so a check that needs several gives each a copy of this one under
a name of its own.
"""
import base64
import io
import json
import socket
import sys
import time
import zipfile


def import_line(name):
    """import_profile's call with a .pfprofile's bytes (ProfileTransfer.cs 25
    and 80-104): a profile that turns on Head Tracking's UDP input, which the
    question names (AssistantScan.cs 151)."""
    held = io.BytesIO()
    with zipfile.ZipFile(held, "w") as file:
        file.writestr("profile.xml", "<ProfileData><Name>%s</Name><EnableHeadTracking>true</EnableHeadTracking></ProfileData>" % name)
    return "call import_profile " + json.dumps({"file_name": name + ".pfprofile", "content_base64": base64.b64encode(held.getvalue()).decode()})


class Closed(Exception):
    """PadForge closed the pipe."""


class Program:
    def __init__(self, sock, until):
        self.sock, self.until, self.rest, self.beaten = sock, until, b"", 0.0

    def read(self, wait):
        """The lines that came within wait seconds."""
        self.sock.settimeout(wait)
        try:
            data = self.sock.recv(65536)
        except socket.timeout:
            return []
        if not data:
            raise Closed
        *lines, self.rest = (self.rest + data).split(b"\n")
        return [line.decode("utf-8", "replace").strip() for line in lines]

    def say(self, line):
        self.sock.sendall((line + "\n").encode())

    def beat(self, seconds):
        """Stays connected for seconds, or until the program's end."""
        end = min(time.monotonic() + seconds, self.until)
        while time.monotonic() < end:
            if time.monotonic() - self.beaten > 2:
                self.say("beat")
                self.beaten = time.monotonic()
            self.read(0.5)

    def ask(self, line):
        """Sends a line and gives its last answer line, ok or err. One past
        Commands is answered once the user has answered the question."""
        self.say(line)
        while time.monotonic() < self.until:
            for got in self.read(0.5):
                print("  " + got[:200], flush=True)
                if got.startswith(("ok", "err")):
                    return got
        return ""


def main():
    pipe, name, level, seconds = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        sock = socket.socket(socket.AF_UNIX)
        try:
            sock.connect(pipe)
            program = Program(sock, until)
            if program.ask('hello name="%s" kind=script level=%s lease=10000' % (name, level)).startswith("ok"):
                break
        except (OSError, Closed):
            pass
        sock.close()
        time.sleep(0.5)
    else:
        sys.exit("nothing answered on " + pipe)
    try:
        for line in sys.argv[5:]:
            print("> " + line[:200], flush=True)
            if line.startswith("~"):
                program.beat(float(line[1:]))
            elif line.startswith("import "):
                program.ask(import_line(line[7:]))
            else:
                program.ask(line)
        program.beat(seconds)
        program.say("bye")
    except (OSError, Closed):
        print("closed by PadForge", flush=True)


main()
