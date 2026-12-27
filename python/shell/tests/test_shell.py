import queue
import urllib.error
import urllib.request

import pytest

from vistrails_shell.engine_process import ENGINE, EngineProcess, command
from vistrails_shell.server import Server

GCD = ENGINE / "tests" / "files" / "gcd.vt"


def is_installed():
    try:
        return bool(command())
    except FileNotFoundError:
        return False


@pytest.fixture
def engine(tmp_path):
    events = queue.Queue()
    engine = EngineProcess(tmp_path / "home", events.put)
    yield engine, events
    engine.stop()


def until_end(events):
    found = [events.get(timeout=60)]
    while found[-1]["event"] != "end":
        found.append(events.get(timeout=60))
    return found


@pytest.mark.skipif(not is_installed(), reason="needs `uv sync` in python/engine")
def test_it_runs_stops_and_runs_again(engine, tmp_path):
    process, events = engine
    process.run(GCD, 134, tmp_path / "one")
    found = until_end(events)
    assert found[-1]["ok"] and "3" in [event.get("text") for event in found]

    process.run(GCD, 134, tmp_path / "two")
    with pytest.raises(RuntimeError):
        process.run(GCD, 134, tmp_path / "three")
    process.stop()
    # It can have been faster than that
    assert until_end(events)[-1].get("error") in (None, "Stopped")

    process.run(GCD, 134, tmp_path / "four")
    assert until_end(events)[-1]["ok"]
    assert events.empty()


def test_the_server_only_has_its_folders(tmp_path):
    (tmp_path / "secret").write_text("no")
    for name in ("page", "results"):
        (tmp_path / name).mkdir()
        (tmp_path / name / "a.txt").write_text(name)
    server = Server(tmp_path / "page", tmp_path / "results")
    try:
        get = lambda url: urllib.request.urlopen(url).read().decode()
        assert get(server.page("a.txt")) == "page"
        assert get(server.result("a.txt")) == "results"
        root = server.page("").rsplit("/", 2)[0]
        for url in (server.page("../secret"), server.page("%2e%2e/secret"), server.page(""), f"{root}/a.txt", f"{root}/"):
            with pytest.raises(urllib.error.HTTPError):
                get(url)
    finally:
        server.stop()
