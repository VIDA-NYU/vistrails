"""Serves folders to the window, and to nobody else.

Results go this way and not through the bridge, because that turns everything into JSON.
"""
import functools
import http.server
import pathlib
import secrets
import threading


class _Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".csv": "text/plain"}

    def __init__(self, *args, folders, **options):
        self._folders = folders
        super().__init__(*args, **options)

    def translate_path(self, path):
        parts = [part for part in path.split("?")[0].split("#")[0].split("/") if part]
        folder = self._folders.get(parts[0]) if parts else None
        if folder is None:
            return ""
        # This one also removes `..`
        self.directory = str(folder)
        return super().translate_path("/" + "/".join(parts[1:]))

    def list_directory(self, _path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *_args):
        pass


class Server:
    """Other programs on this computer could ask too, so the addresses cannot be guessed."""

    def __init__(self, page: pathlib.Path, results: pathlib.Path):
        self._page, self._results = secrets.token_urlsafe(), secrets.token_urlsafe()
        handler = functools.partial(_Handler, folders={self._page: page, self._results: results})
        self._server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self._server.daemon_threads = True
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def _url(self, folder, name):
        return f"http://127.0.0.1:{self._server.server_port}/{folder}/{name}"

    def page(self, name: str) -> str:
        return self._url(self._page, name)

    def result(self, name: str) -> str:
        return self._url(self._results, name)

    def stop(self):
        self._server.shutdown()
        self._server.server_close()
