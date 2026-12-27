# Running workflows of the original VisTrails

VisTrails 3 opens the `.vt` files of the original VisTrails, but their modules are Python code. With what is in this folder, it
also runs them.

- [`engine`](engine) has the engine and the packages of the original VisTrails, on Python 3, without its interface.
- [`shell`](shell) is a window with the page of VisTrails 3. It starts the engine as a program of its own.

## Start it

You need [uv](https://docs.astral.sh/uv/) and Node. The libraries of the engine take about 700 MB.

```sh
npm install && npm run build
(cd python/engine && uv sync)
cd python/shell && uv run vistrails
```

Open a `.vt` file, choose a version and press **Run**. Each module shows what it does, and pictures, tables and printed text appear
on the right. The **Log** in the panel keeps the run. **Stop** ends the engine, and the next run starts it again.

**A workflow is a program.** It can do with your files whatever you can do, so the window asks before it runs a file. Only run
files from people you trust.

Downloads and settings are in `~/.vistrails3`. The old `~/.vistrails` stays as it is.

## What works

The original VisTrails came with 124 examples. 86 of them run without an error, with the packages for VTK, matplotlib, tables, files from the
web, control flow and others. To check this:

```sh
cd python/engine && uv run python check_examples.py ~/VisTrails/examples
```

- **A workflow that runs can still show another picture than before.** VTK and matplotlib changed in the years since. Compare it with the
  picture in the **Gallery**.
- Some need libraries that are not installed here: scikit-learn, TensorFlow, SUDS, MongoDB, R, and those for remote computers.
- Some use what VTK or matplotlib no longer have, such as `vtkStreamLine`.
- Some need files or addresses that are gone. Files are looked up next to a copy of the workflow, so a name needs its whole path.
- Interaction in the cells of the spreadsheet, parameter explorations and mashups are not there.
- Your own old packages can run too: copy them from `~/.vistrails/userpackages` to `~/.vistrails3/userpackages`. Python 2 is translated when they
  load. The libraries that they use have to be in the environment of the engine, and code that needs the old interface does nothing.

## What was changed in the old code

`engine/vistrails` is the code of VisTrails 2 without its interface and tests. Its license is [there](engine/vistrails/LICENSE). The history of
this repository has the changes in steps: first the old files, then what `2to3` did to them, and then the changes by hand.

- Code in workflows is Python 2. It is translated before it runs.
- What Python 2, Qt, and older versions of VTK and matplotlib had is in `engine/vistrails_engine`.
- VisTrails sent statistics about its use. This one does not.

The engine also works without the window: write a line of JSON to `python -m vistrails_engine`, and it answers with one line for
everything that happens. [`__main__.py`](engine/vistrails_engine/__main__.py) says how.
