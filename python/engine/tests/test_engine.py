"""Runs real workflows of the original VisTrails, through the same lines of JSON as another program."""
import json
import os
import pathlib
import subprocess
import sys

import pytest

from check_examples import last_version

FILES = pathlib.Path(__file__).parent / "files"
ENGINE = pathlib.Path(__file__).parent.parent


@pytest.fixture
def run(tmp_path):
    def run(*requests):
        """The events of each request."""
        lines = [json.dumps({"id": i, "run": {"folder": str(tmp_path / str(i)), **each}}) for i, each in enumerate(requests)]
        done = subprocess.run(
            [sys.executable, "-m", "vistrails_engine"],
            cwd=ENGINE,
            env={**os.environ, "VISTRAILS_ENGINE_HOME": str(tmp_path / "home")},
            input="\n".join(lines),
            capture_output=True,
            text=True,
            timeout=100,
        )
        events = [json.loads(line) for line in done.stdout.splitlines()]
        assert events[0] == {"event": "ready"}, done.stderr
        return [[event for event in events[1:] if event["id"] == i] for i in range(len(requests))]

    return run


def request(name, version=None):
    file = FILES / name
    return {"file": str(file), "version": version or last_version(file)}


def printed(events):
    return "".join(event["text"] for event in events if event["event"] == "text")


def statuses(events):
    return {event["module"]: event["status"] for event in events if event["event"] == "module"}


def test_a_loop_of_2013_and_its_cache(run):
    before = (FILES / "gcd.vt").read_bytes()
    first, second = run(request("gcd.vt"), request("gcd.vt"))
    assert printed(first) == printed(second) == "3\n"
    # The numbers are those in the file, although the modules were upgraded, and so were others in the group
    assert statuses(first) == {24: "done", 25: "done", 26: "done"}
    assert statuses(second) == {24: "reused", 25: "reused", 26: "done"}
    assert first[-1]["ok"] and second[-1]["ok"]
    assert (FILES / "gcd.vt").read_bytes() == before


def test_a_version_that_is_not_there(run):
    ((end,), (*_, good)) = run(request("gcd.vt", 9999), request("gcd.vt"))
    assert not end["ok"] and "9999" in end["error"]
    assert good["ok"]


def test_a_cell_becomes_a_picture(run, tmp_path):
    (events,) = run(request("Cone.vt"))
    assert events[-1]["ok"], events
    (cell,) = [event for event in events if event["event"] == "cell"]
    assert (tmp_path / "0" / cell["file"]).read_bytes().startswith(b"\x89PNG")


def test_python_2_in_a_workflow():
    from vistrails_engine.compat import python3

    assert python3("print 1, u'a'") == "print(1, 'a')\n"
    assert python3("print('a')") == "print('a')\n"
