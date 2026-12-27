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
import importlib.util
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
_package_converter = None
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


class _OldPackageLoader(importlib.machinery.SourceFileLoader):
    """Loads a file as it is, or translated if it is Python 2."""

    def source_to_code(self, data, path, **options):
        try:
            return super().source_to_code(data, path, **options)
        except SyntaxError:
            return super().source_to_code(_translate(importlib.util.decode_source(data), path).encode(), path, **options)


class _OldPackageFinder(importlib.abc.MetaPathFinder):
    """Finds the packages that people wrote themselves."""

    def find_spec(self, name, path, target=None):
        if not name.startswith("userpackages."):
            return None
        spec = importlib.machinery.PathFinder.find_spec(name, path, target)
        if spec and type(spec.loader) is importlib.machinery.SourceFileLoader:
            spec.loader = _OldPackageLoader(spec.loader.name, spec.loader.path)
        return spec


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
    sys.meta_path[:0] = [_Finder(), _OldPackageFinder()]
    # Now, because the old package manager replaces `__import__` in a way that this cannot use.
    global _converter, _package_converter
    from lib2to3 import refactor

    names = refactor.get_fixers_from_package("lib2to3.fixes")
    _converter = refactor.RefactoringTool([name for name in names if not name.endswith(_WITHOUT_FIXERS)])
    # A file has others next to it, which Python 2 imported by their short names
    others = [name for name in _WITHOUT_FIXERS if name != "fix_import"]
    _package_converter = refactor.RefactoringTool([name for name in names if not name.endswith(tuple(others))])


def _translate(code, file, converter=None):
    code = code.replace("\r\n", "\n").rstrip() + "\n"
    return str((converter or _package_converter).refactor_string(code, file))


def python3(code):
    """Python 2 code of a workflow, as Python 3. What is not Python 2 stays as it is."""
    if _converter is None:
        install()
    try:
        return _translate(code, "code", _converter)
    except Exception:
        # It is Python 3 already, or wrong. Running it says which.
        return code
