# The engine of the original VisTrails

VisTrails 3 runs workflows of the original VisTrails with what is in this folder.
[Compatibility with the Python VisTrails](../docs/PYTHON-COMPATIBILITY.md) says how to start it, and what works.

- [`engine`](engine) has the engine and the packages of the original VisTrails, on Python 3, without its interface.
- [`shell`](shell) is a window with the page of VisTrails 3. It starts the engine as a program of its own.

## What was changed in the old code

`engine/vistrails` is the code of the original without its interface and tests. Its license is [there](engine/vistrails/LICENSE). The history
of this repository has the changes in steps: first the old files, then what `2to3` did to them, and then the changes by hand.

- Code in workflows and in packages of users is Python 2. It is translated when it is needed.
- What Python 2, Qt, and older versions of VTK and matplotlib had is in `engine/vistrails_engine`.
- VisTrails could send statistics about its use. This one does not.

## Use the engine from another program

Write a line of JSON to `python -m vistrails_engine`, and it answers with one line for everything that happens.
[`__main__.py`](engine/vistrails_engine/__main__.py) says how.

## Tests

```sh
(cd python/engine && uv run pytest)
(cd python/shell && uv run pytest)
```
