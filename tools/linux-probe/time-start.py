"""Times whole runs of a program from outside: wall time and peak resident memory.
Usage: python3 time-start.py RUNS LABEL -- COMMAND [ARGS...]
The first run fills the file cache. It is printed but left out of the summary.
"""
import os
import statistics
import sys
import time

runs = int(sys.argv[1])
label = sys.argv[2]
cmd = sys.argv[sys.argv.index("--") + 1:]
walls, peaks = [], []
for i in range(runs):
    start = time.monotonic_ns()
    pid = os.fork()
    if pid == 0:
        quiet = os.open(os.devnull, os.O_WRONLY)
        os.dup2(quiet, 1)
        os.dup2(quiet, 2)
        try:
            os.execvp(cmd[0], cmd)
        finally:
            os._exit(127)
    _, status, usage = os.wait4(pid, 0)
    wall = (time.monotonic_ns() - start) / 1e6
    peak = usage.ru_maxrss / 1024  # ru_maxrss is in KiB on Linux
    code = os.waitstatus_to_exitcode(status)
    print("%s run %d: wall %.1f ms, peak RSS %.1f MB, exit %d%s"
          % (label, i + 1, wall, peak, code, ", left out" if i == 0 else ""))
    if i > 0:
        walls.append(wall)
        peaks.append(peak)
print("%s: wall median %.0f ms, least %.0f, most %.0f | peak RSS median %.1f MB"
      % (label, statistics.median(walls), min(walls), max(walls), statistics.median(peaks)))
