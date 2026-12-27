"""Runs a version of a `.vt` file, and says what each module does."""
import functools
import os
import re
import sys
import time
import urllib.parse

from vistrails_engine import cells, compat

compat.install()

from vistrails.core import api  # noqa: E402
from vistrails.core.packagemanager import get_package_manager  # noqa: E402
from vistrails.core.interpreter.default import get_default_interpreter  # noqa: E402
from vistrails.core.upgradeworkflow import UpgradeWorkflowHandler  # noqa: E402
from vistrails.core.utils import DummyView  # noqa: E402

#: How code names a package: by its folder, or by its identifier, which was another one in older versions.
_FOLDER = re.compile(r"\bpackages\.(\w+)")
_IDENTIFIER = re.compile(r"\b(?:edu\.utah\.sci|org\.vistrails)\.vistrails\.(\w+)")


class WorkflowError(Exception):
    """The workflow cannot run at all, for example because a package is missing."""


class _View(DummyView):
    """The engine tells this what happens. In the old program, it colored the modules."""

    def __init__(self, tell):
        super().__init__()
        self._tell = tell

    def set_module_computing(self, module, *_):
        self._tell(module, "running")

    def set_module_success(self, module, *_):
        self._tell(module, "done")

    def set_module_persistent(self, module, *_):
        self._tell(module, "reused")

    def set_module_suspended(self, module, error=None, *_):
        self._tell(module, "failed", error=str(error))

    def set_module_error(self, module, message, trace=None, *_):
        self._tell(module, "failed", error=str(message), trace=trace)

    def set_module_progress(self, module, progress, *_):
        self._tell(module, "running", progress=progress)


class _Text:
    """Gets what the workflow prints."""

    encoding = "utf-8"

    def __init__(self, report):
        self._report = report

    def write(self, text):
        text = text.decode("utf-8", "replace") if isinstance(text, bytes) else str(text)
        if text:
            self._report({"event": "text", "text": text})
        return len(text)

    def flush(self):
        pass

    def isatty(self):
        return False


class Engine:
    """Keeps the results of modules between runs, as VisTrails did."""

    def __init__(self, home):
        """`home` is for settings and downloads. It is not `~/.vistrails`, which an old VisTrails could still use."""
        os.makedirs(home, exist_ok=True)
        start = api.vistrails.core.application.init
        options = {"dotVistrails": home}

        def init(options_dict, args):
            return start(options_dict={**options_dict, **options}, args=args)

        api.vistrails.core.application.init = init
        try:
            api.initialize()
        finally:
            api.vistrails.core.application.init = start
        # Others only have cells if this is there before them.
        api.load_package("org.vistrails.vistrails.spreadsheet")
        self._old_ids = {}
        self._remember_upgrades()

    def run(self, file, version, folder, report):
        """
        Run one version. The file stays as it is, also if modules have to be upgraded.

        `report` gets a dictionary for each event: a `module` with its ID in the file and a `status`, a `cell` with the
        file that shows it, or `text` that the workflow printed.

        Names of files without a folder are looked up next to the file.

        Returns whether everything ran.
        """
        self._old_ids.clear()
        told = set()
        folder = os.path.abspath(folder)
        os.makedirs(folder, exist_ok=True)

        def tell(module, status, **more):
            told.add(module)
            more = {key: value for key, value in more.items() if value is not None}
            report({"event": "module", "module": self._id_in_file(module), "status": status, "time": time.time(), **more})

        def shown(module, kind, name):
            event = {"event": "cell", "module": self._id_in_file(module.moduleInfo.get("moduleId")), "kind": kind}
            report({**event, "file": os.path.basename(name)})

        cells.start(folder, shown)
        before = os.getcwd()
        printed = sys.stdout
        sys.stdout = _Text(report)
        try:
            controller = self._open(file, version)
            self._load_packages_in_code(controller.current_pipeline)
            # Workflows name their files from there
            os.chdir(os.path.dirname(os.path.abspath(file)))
            result = self._execute(controller, _View(tell))
            if not result.errors:
                # What comes before a reused result was not needed, so the old engine does not mention it
                for module in set(controller.current_pipeline.modules) - told:
                    tell(module, "reused")
        finally:
            os.chdir(before)
            sys.stdout = printed
        return not result.errors

    def clear(self):
        """Forget all results."""
        get_default_interpreter().flush()

    def _open(self, file, version):
        try:
            vistrail = api.load_vistrail(file)
            vistrail.select_version(int(version))
        except Exception as error:
            raise WorkflowError(str(error).strip() or type(error).__name__) from error
        return vistrail.controller

    def _load_packages_in_code(self, pipeline):
        """A script can use a package that no module comes from. In VisTrails, people had turned it on before."""
        packages = get_package_manager()
        for module in pipeline.module_list:
            if module.is_group():
                self._load_packages_in_code(module.pipeline)
            texts = [parameter.strValue for function in module.functions for parameter in function.params]
            code = urllib.parse.unquote("\n".join(texts))
            known = set(packages.available_package_names_list())
            found = {packages.get_available_package(name).identifier for name in _FOLDER.findall(code) if name in known}
            found.update(f"org.vistrails.vistrails.{name}" for name in _IDENTIFIER.findall(code))
            for identifier in found:
                try:
                    api.load_package(identifier)
                except Exception as error:
                    # The code can still work, and otherwise says itself what is missing
                    print(f"{identifier} could not be loaded: {error}", file=sys.stderr)

    @staticmethod
    def _execute(controller, view):
        job = [controller.locator, controller.current_version, controller.current_pipeline, view]
        # Aliases, parameters, reason, sinks and other information
        (result,), _changed = controller.execute_workflow_list([[*job, None, None, "Run", None, None]])
        return result

    def _remember_upgrades(self):
        """An upgrade replaces a module by one with another ID, but people know the one in the file."""
        replace = UpgradeWorkflowHandler.replace_generic

        @functools.wraps(replace)
        def remember(controller, pipeline, old_module, new_module, *args, **options):
            # Modules inside groups have numbers of their own, and get others from another scope
            if controller.id_scope is controller.vistrail.idScope:
                self._old_ids[new_module.id] = old_module.id
            return replace(controller, pipeline, old_module, new_module, *args, **options)

        UpgradeWorkflowHandler.replace_generic = staticmethod(remember)

    def _id_in_file(self, module):
        while module in self._old_ids:
            module = self._old_ids[module]
        return module
