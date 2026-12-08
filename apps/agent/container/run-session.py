"""Run one command in its own session and terminate processes left behind."""

import signal
import subprocess
import sys
import time


def run(seconds, command):
    stopped = False
    child = None

    def kill_session():
        child.kill()
        subprocess.run(["/usr/bin/pkill", "-KILL", "-s", str(child.pid)], check=False)

    def stop(_signum, _frame):
        nonlocal stopped
        stopped = True
        if child is not None:
            kill_session()

    signal.signal(signal.SIGTERM, stop)
    # Popen calls setsid() in the child before exec, so child.pid is the session ID.
    child = subprocess.Popen(
        ["/usr/bin/timeout", "--foreground", "--kill-after=5s", f"{seconds}s", *command],
        start_new_session=True,
    )
    if stopped:
        kill_session()
    code = child.wait()
    if subprocess.run(["/usr/bin/pgrep", "-s", str(child.pid)],
                      stdout=subprocess.DEVNULL, check=False).returncode == 0:
        if not stopped:
            time.sleep(2)
        kill_session()
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(run(sys.argv[1], sys.argv[2:]))
