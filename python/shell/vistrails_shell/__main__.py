"""Opens the window: `uv run vistrails`."""
import argparse
import pathlib
import sys
import tempfile

import webview

from vistrails_shell.api import Api
from vistrails_shell.engine_process import command
from vistrails_shell.server import Server

PAGES = pathlib.Path(__file__).resolve().parent.parent.parent.parent / "dist"
PAGE = "examples/original/index.html"


def main() -> None:
    parser = argparse.ArgumentParser(prog="vistrails", description=__doc__)
    parser.add_argument("--pages", type=pathlib.Path, default=PAGES, help="what `npm run build` made")
    parser.add_argument("--debug", action="store_true", help="show the tools for developers")
    options = parser.parse_args()
    if not (options.pages / PAGE).exists():
        sys.exit("The page is not there. Run `npm run build` in the main folder first.")
    try:
        command()
    except FileNotFoundError as error:
        sys.exit(str(error))
    home = pathlib.Path.home() / ".vistrails3"
    with tempfile.TemporaryDirectory(prefix="vistrails-") as work:
        server = Server(options.pages, pathlib.Path(work))
        api = Api(server, pathlib.Path(work), home)
        window = webview.create_window("VisTrails", server.page(PAGE), js_api=api, width=1360, height=900)
        api._attach(window)
        webview.start(debug=options.debug)
        api.stop()
        server.stop()


if __name__ == "__main__":
    main()
