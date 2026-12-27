"""Runs the last version of each `.vt` file in a folder, a few at a time, and lists what failed.

    uv run python check_examples.py ~/src/VisTrails/examples --limit 20 --to /tmp/results
"""
import argparse
import collections
import concurrent.futures
import json
import os
import pathlib
import queue
import re
import subprocess
import sys
import tempfile
import threading
import zipfile

HERE = pathlib.Path(__file__).parent


def last_version(file):
    with zipfile.ZipFile(file) as opened:
        text = opened.read("vistrail").decode("utf-8", "replace")
    return max((int(number) for number in re.findall(r'<action [^>]*?\bid="(\d+)"', text)), default=0)


class Worker:
    """Has an engine for each workflow. In one that is used again, a package can be there because of another workflow."""

    def __init__(self, limit, home):
        self.limit = limit
        #: Engines that start at the same time would write the same settings
        self.home = home
        self.process = None

    def start(self):
        command = [sys.executable, "-m", "vistrails_engine"]
        self.process = subprocess.Popen(
            command,
            cwd=HERE,
            env={**os.environ, "VISTRAILS_ENGINE_HOME": str(self.home)},
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        self.lines = queue.Queue()
        threading.Thread(target=self.read, args=(self.process, self.lines), daemon=True).start()

    @staticmethod
    def read(process, lines):
        for line in process.stdout:
            lines.put(json.loads(line))
        lines.put(None)

    def run(self, file, folder):
        if self.process is None:
            self.start()
            if self.lines.get() is None:
                self.stop()
                return [{"event": "end", "ok": False, "error": "The engine did not start"}]
        request = {"file": str(file), "version": last_version(file), "folder": str(folder)}
        self.process.stdin.write(json.dumps({"id": 1, "run": request}) + "\n")
        self.process.stdin.flush()
        events = []
        while not events or events[-1]["event"] != "end":
            try:
                event = self.lines.get(timeout=self.limit)
            except queue.Empty:
                event = {"event": "end", "ok": False, "error": f"Nothing happened for {self.limit} s"}
                self.stop()
            if event is None:
                event = {"event": "end", "ok": False, "error": "The engine crashed"}
                self.stop()
            events.append(event)
        return events

    def stop(self):
        if self.process:
            self.process.kill()
            self.process.wait()
        self.process = None


def reason(events):
    errors = [event["error"] for event in events if event.get("error")]
    lines = [line.strip() for error in errors for line in error.splitlines() if line.strip(" ^~")]
    return lines[-1] if lines else "failed"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("files", type=pathlib.Path)
    parser.add_argument("--limit", type=float, default=20, help="seconds without any news")
    parser.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2) * 3 // 4))
    parser.add_argument("--to", type=pathlib.Path, help="where the results go")
    options = parser.parse_args()
    root = options.files.resolve()
    files = sorted(root.rglob("*.vt")) if root.is_dir() else [root]
    to = (options.to or pathlib.Path(tempfile.mkdtemp())).resolve()
    waiting = collections.deque(files)
    results = {}
    home = pathlib.Path(tempfile.gettempdir()) / "vistrails-check"

    def work(number):
        worker = Worker(options.limit, home / str(number))
        while waiting:
            try:
                file = waiting.popleft()
            except IndexError:
                break
            name = str(file.relative_to(root)) if root.is_dir() else file.name
            results[name] = worker.run(file, to / name.removesuffix(".vt"))
            worker.stop()

    with concurrent.futures.ThreadPoolExecutor(options.jobs) as pool:
        for job in [pool.submit(work, i) for i in range(min(options.jobs, len(files)))]:
            job.result()
    good = [name for name, events in results.items() if events[-1]["ok"]]
    for name in sorted(set(results) - set(good)):
        print(f"{name}: {reason(results[name])[:220]}")
    print(f"{len(good)} of {len(files)} ran. Results: {to}")


if __name__ == "__main__":
    main()
