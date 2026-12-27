"""What Python 2 and Qt had.

`install` changes Python itself, such as `cmp`, because old packages and the code in workflows use these names. So this
belongs in a process of its own.
"""
import builtins
import collections
import collections.abc
import hashlib
import importlib.abc
import importlib.machinery
import inspect
import sys
import types
import warnings

_ABSTRACT = ("Callable", "Iterable", "Mapping", "MutableMapping", "MutableSet", "Sequence", "Set")
_STAND_INS = ("PyQt4", "sip")
_STAND_IN_PARTS = ("vistrails.gui", "vtk.qt4", "matplotlib.backends.backend_qt4")
#: These would change what a script means, or cannot work without its package.
_WITHOUT_FIXERS = ("fix_import", "fix_idioms", "fix_set_literal", "fix_buffer", "fix_ws_comma")

_converter = None
_sha1 = hashlib.sha1


class _TextSha1:
    """Python 2 had no difference between text and bytes, so the old code hashes both."""

    def __init__(self, data=b"", **_options):
        self._hash = _sha1()
        self.update(data)

    def update(self, data):
        self._hash.update(data.encode("utf-8", "surrogateescape") if isinstance(data, str) else data)

    def digest(self):
        return self._hash.digest()

    def hexdigest(self):
        return self._hash.hexdigest()


class _StandInType(type):
    def __getattr__(cls, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _StandInType(name, (_StandIn,), {})

    def __add__(cls, _other):
        return cls

    __radd__ = __or__ = __ror__ = __add__


class _StandIn(metaclass=_StandInType):
    """A class of the interface. It can be made and called, and does nothing."""

    def __init__(self, *_args, **_options):
        pass

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return lambda *_args, **_options: _StandIn()


class _StandInModule(types.ModuleType):
    __path__ = []

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        made = _StandInType(name, (_StandIn,), {})
        setattr(self, name, made)
        return made


class _Finder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path, target=None):
        if name.split(".")[0] in _STAND_INS or name.startswith(_STAND_IN_PARTS):
            return importlib.machinery.ModuleSpec(name, self, is_package=True)
        return None

    def create_module(self, spec):
        return _StandInModule(spec.name)

    def exec_module(self, module):
        pass


def install():
    if any(isinstance(finder, _Finder) for finder in sys.meta_path):
        return
    warnings.simplefilter("ignore")
    for name in _ABSTRACT:
        setattr(collections, name, getattr(collections.abc, name))
    inspect.getargspec = inspect.getfullargspec
    hashlib.sha1 = _TextSha1
    builtins.apply = lambda function, args=(), options={}: function(*args, **options)
    builtins.basestring = builtins.unicode = str
    builtins.cmp = lambda a, b: (a > b) - (a < b)
    builtins.file = open
    builtins.long = int
    builtins.xrange = range
    sys.meta_path.insert(0, _Finder())
    # Now, because the old package manager replaces `__import__` in a way that this cannot use.
    python3("")


def python3(code):
    """Python 2 code of a workflow, as Python 3. What is not Python 2 stays as it is."""
    global _converter
    if _converter is None:
        from lib2to3 import refactor

        names = refactor.get_fixers_from_package("lib2to3.fixes")
        _converter = refactor.RefactoringTool([name for name in names if not name.endswith(_WITHOUT_FIXERS)])
    code = code.replace("\r\n", "\n").rstrip() + "\n"
    try:
        return str(_converter.refactor_string(code, "code"))
    except Exception:
        # It is Python 3 already, or wrong. Running it says which.
        return code
