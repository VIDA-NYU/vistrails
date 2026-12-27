"""Starts the engine of the original VisTrails, which needs an old Python and old libraries, and can crash."""
import json
import os
import pathlib
import subprocess
import sys
import threading
from typing import Callable

ENGINE = pathlib.Path(__file__).resolve().parent.parent.parent / "engine"


def command() -> list[str]:
    """`VISTRAILS_ENGINE` can name another Python that has the engine."""
    own = ENGINE / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    python = os.environ.get("VISTRAILS_ENGINE") or str(own)
    if not os.path.exists(python):
        raise FileNotFoundError(f"The engine is not installed. Run `uv sync` in {ENGINE}")
    return [python, "-m", "vistrails_engine"]


class EngineProcess:
    """Runs one workflow at a time. It keeps running between them, because then it still has the results of modules."""

    def __init__(self, home: pathlib.Path, receive: Callable[[dict], None]):
        """`receive` gets the events, in another thread. After each `run`, there is exactly one `end`."""
        self._home = home
        self._receive = receive
        self._lock = threading.Lock()
        self._process: subprocess.Popen | None = None
        self._number = 0
        self._is_running = False

    def run(self, file: pathlib.Path, version: int, folder: pathlib.Path) -> None:
        with self._lock:
            if self._is_running:
                raise RuntimeError("Another workflow is still running")
            if self._process is None or self._process.poll() is not None:
                self._start()
            self._number += 1
            self._is_running = True
            request = {"id": self._number, "run": {"file": str(file), "version": version, "folder": str(folder)}}
            try:
                self._process.stdin.write(json.dumps(request) + "\n")
                self._process.stdin.flush()
            except OSError:
                # It just ended. The thread that reads from it says so.
                pass

    def stop(self) -> None:
        """End the program, because nothing else stops code that does not listen. The next run starts it again."""
        with self._lock:
            process = self._process
        if process:
            process.kill()
            process.wait()

    def _start(self) -> None:
        env = {**os.environ, "VISTRAILS_ENGINE_HOME": str(self._home)}
        # The Python of this window has nothing to do with the other one
        for name in ("PYTHONHOME", "PYTHONPATH", "VIRTUAL_ENV"):
            env.pop(name, None)
        self._process = subprocess.Popen(
            command(), cwd=ENGINE, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8"
        )
        threading.Thread(target=self._read, args=(self._process,), daemon=True).start()

    def _read(self, process: subprocess.Popen) -> None:
        for line in process.stdout:
            event = json.loads(line)
            if event["event"] == "end":
                self._end(event)
            elif event["event"] != "ready":
                self._receive(event)
        code = process.wait()
        with self._lock:
            is_current = process is self._process
            if is_current:
                self._process = None
        if is_current:
            self._end({"event": "end", "ok": False, "error": "Stopped" if code == -9 else f"The engine ended ({code})"})

    def _end(self, event: dict) -> None:
        with self._lock:
            if not self._is_running:
                return
            self._is_running = False
        self._receive(event)
