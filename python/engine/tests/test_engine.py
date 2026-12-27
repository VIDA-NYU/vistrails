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


OLD_PACKAGE = {
    "__init__.py": """
identifier = 'org.example.old'
name = 'Old'
version = '1.0'
""",
    "init.py": """
from core.modules.vistrails_module import Module, ModuleError
import core.modules.basic_modules as basic
from helper import double

class Twice(Module):
    _input_ports = [('value', (basic.Integer, 'a number'))]
    _output_ports = [('value', (basic.Integer, 'twice as much'))]

    def compute(self):
        try:
            value = double(self.getInputFromPort('value'))
        except ValueError, e:
            raise ModuleError(self, str(e))
        print "twice:", value
        self.setResult('value', value)

_modules = [Twice]
""",
    "helper.py": "def double(value):\n    return reduce(lambda a, b: a + b, [value, value]) if value <> 0 else 0L\n",
}
USE_IT = """
import sys
from vistrails_engine.engine import Engine, api
Engine(sys.argv[1])
api.load_package('org.example.old')
controller = api.Vistrail().controller
controller.change_selected_version(0)
twice = controller.add_module('org.example.old', 'Twice')
controller.update_function(twice, 'value', ['21'])
controller.execute_current_workflow()
"""


def test_a_package_that_someone_wrote_for_python_2(tmp_path):
    folder = tmp_path / "userpackages" / "old"
    folder.mkdir(parents=True)
    (tmp_path / "userpackages" / "__init__.py").touch()
    for name, code in OLD_PACKAGE.items():
        (folder / name).write_text(code)
    done = subprocess.run([sys.executable, "-c", USE_IT, str(tmp_path)], cwd=ENGINE, capture_output=True, text=True)
    assert "twice: 42" in done.stdout, done.stderr[-3000:]


USE_IN_CODE = """
import sys
from vistrails_engine.engine import Engine, api
engine = Engine(sys.argv[1])
controller = api.Vistrail().controller
controller.change_selected_version(0)
source = controller.add_module('org.vistrails.vistrails.basic', 'PythonSource')
controller.update_function(source, 'source', ["from packages.pythonCalc import identifier%0A'edu.utah.sci.vistrails.matplotlib'"])
engine._load_packages_in_code(controller.current_pipeline)
packages = api.get_package_manager()
print([packages.has_package('org.vistrails.vistrails.' + name) for name in ('pythoncalc', 'matplotlib', 'vtk')])
"""


def test_a_package_that_only_code_uses(tmp_path):
    done = subprocess.run([sys.executable, "-c", USE_IN_CODE, str(tmp_path)], cwd=ENGINE, capture_output=True, text=True)
    assert "[True, True, False]" in done.stdout, done.stderr[-3000:]
