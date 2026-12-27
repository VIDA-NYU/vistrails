"""What the page can ask for, as `window.pywebview.api`."""
import base64
import json
import pathlib
import queue
import shutil
import threading

import webview

from vistrails_shell.engine_process import EngineProcess
from vistrails_shell.server import Server


class Api:
    """The page can call each method without a `_`."""

    def __init__(self, server: Server, work: pathlib.Path, home: pathlib.Path):
        self._server = server
        self._work = work
        self._window = None
        self._count = 0
        self._events: queue.Queue[dict] = queue.Queue()
        self._engine = EngineProcess(home, self._events.put)

    def _attach(self, window) -> None:
        self._window = window
        # In a call from the page, pywebview cannot call the page, so another thread does
        threading.Thread(target=self._send, daemon=True).start()

    def run(self, file: str, version: int) -> None:
        """Run a version of a file, which is in base64. `window.vistrailsReceive` gets the events."""
        self._count += 1
        name = f"run-{self._count}"
        # The page only shows the last one
        shutil.rmtree(self._work / f"run-{self._count - 1}", ignore_errors=True)
        folder = self._work / name
        folder.mkdir()
        path = folder / "workflow.vt"
        path.write_bytes(base64.b64decode(file))
        self._engine.run(path, int(version), folder)

    def stop(self) -> None:
        self._engine.stop()

    def save(self, file: str, name: str) -> bool:
        """Ask where a file goes, and save it. The window cannot download files itself."""
        chosen = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name)
        if not chosen:
            return False
        path = chosen if isinstance(chosen, str) else chosen[0]
        pathlib.Path(path).write_bytes(base64.b64decode(file))
        return True

    def _send(self) -> None:
        while True:
            event = self._events.get()
            if event["event"] == "cell":
                event["url"] = self._server.result(f"run-{self._count}/{event['file']}")
            self._window.evaluate_js(f"window.vistrailsReceive({json.dumps(event)})")
