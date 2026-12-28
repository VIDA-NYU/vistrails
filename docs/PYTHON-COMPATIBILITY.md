# Compatibility with the Python VisTrails

The original VisTrails was a Python program, and its modules are Python code. VisTrails 3 opens its files anywhere, and runs their
workflows on your own computer, with the old engine. This page says what works, what does not, and how your own old packages come along.

## In short

| What you have | In a browser | In the window with the engine |
| --- | --- | --- |
| The versions, tags, notes, pictures and logs of a `.vt` file | Yes | Yes |
| Changing a workflow, and saving it for the original VisTrails | Yes | Yes |
| Running a workflow | No | If its [packages](#packages) work |
| Packages that you wrote | No | [Often](#your-own-packages) |
| Interaction in the cells of the spreadsheet | No | No, a cell is a picture, a table or a page |
| Parameter explorations and mashups | No | No. They stay in the file. |

[File format](FILE-FORMAT.md#files-of-the-original-vistrails) says what each part of an old file becomes.

**The original program can still be [downloaded](https://www.vistrails.org/index.php/Downloads)**, for Mac and Windows, with its own Python and
libraries. The one for Windows still ran when we tried it recently. We did not try the one for Mac, which is from 2016. Use it for what does not work here, such as
parameter explorations and mashups. It also opens the files that **Save** makes from an old file.

## Run an old workflow

You need [uv](https://docs.astral.sh/uv/) and Node. The libraries of the engine take about 700 MB. This was only tried on macOS so far.

```sh
npm install && npm run build
(cd python/engine && uv sync)
cd python/shell && uv run vistrails
```

1. Press **Open** and choose a `.vt` file.
2. Choose a version in the panel. You can also change the workflow, and accept the change.
3. Press **Run**. Each module shows what it does. Pictures, tables and printed text appear on the right.

The **Log** in the panel keeps the run as long as the file is open. **Save** adds your versions to the old file, but not the runs. **Stop** ends the engine, and with it
the results that it had kept. The next run starts it again.

**A workflow is a program.** It can do with your files whatever you can do, so the window asks before it runs a file. Only run files from
people you trust.

## The examples

The original VisTrails came with 124 examples. Of each file, the last version was tried, and **86 of them run without an error.** Other versions
of the same file can still fail. Only `terminator.vt` was tried completely: all 12 versions with a name run, and the 10 that have an old
picture look like it. Its cells do not follow each other when you move something, because they are pictures now.

The other 38 do not run:

| Examples | Why |
| --- | --- |
| 17 | They need a library that is not installed: scikit-learn (8), SUDS (3), TensorFlow (2), and one each for MongoDB, R, tej and RemoteQ |
| 11 | The VTK package does not fit VTK 9 there. For example, `vtkStreamLine` and `AddActor2D` are gone, and lists of IDs cannot be parameters. |
| 5 | A file is missing, or an address has other data now |
| 3 | matplotlib has other names for some settings now |
| 2 | One has a file inside that the engine does not know, and one needs a value from another program |

**No error does not mean the same picture.** VTK and matplotlib changed over the years. Most pictures look like those that the files have from
back then, but a few differ: `iceCream.vt` has no scoop, for example. So compare a result with the picture in the **Gallery**.

To check the examples, or a folder of your own, run this. **It runs all of them without asking.**

```sh
cd python/engine && uv run python check_examples.py ~/VisTrails/examples
```

## Packages

These load:

| Package | For |
| --- | --- |
| `basic_modules`, `abstraction` | Values, files, `PythonSource`, groups and subworkflows |
| `controlflow`, `pythonCalc` | Loops, conditions and calculations |
| `vtk`, `matplotlib`, `spreadsheet` | Drawing, and showing it |
| `tabledata` | Tables from CSV, Excel, JSON and numpy |
| `URL` | Files from the web |
| `CLTools`, `ImageMagick` | Other programs, which you install yourself |
| `gmaps`, `reprounzip` | Maps, and experiments packed with ReproZip. Nobody tried their modules yet. |
| `analytics`, `dialogs`, `vtlcreator` | They were for the old interface, so they do little here |

These need more:

| Package | Missing |
| --- | --- |
| `sklearn` | scikit-learn. The package uses parts that newer versions no longer have, so installing it is not enough. |
| `SUDSWebServices`, `webServices` | SUDS, ZSI |
| `mongodb`, `sql` | pymongo, SQLAlchemy |
| `persistence`, `persistent_archive` | dulwich, file_archive |
| `parallelflow` | IPython |
| `RemoteQ`, `tej` | remoteq, tej |
| `rpy`, `tensorflow`, `qgis` | rpy2, TensorFlow, QGIS |
| `reposync`, `pipelineEdit`, `pythonCalcQt` | Not carried over completely |

You can install a library with `uv pip install` in `python/engine`. Nobody tried these packages with it yet, and new versions of a library can be too
different from what the package expects.

## Your own packages

Copy the folder of a package from `~/.vistrails/userpackages` to `~/.vistrails3/userpackages`. The engine then finds it when a workflow needs it.

- **Python 2 is translated** when the package loads. Your files stay as they are. `print x`, `except E, e`, `urllib2` and imports of files
  next to each other work.
- **Old names work**, such as `core.modules` without `vistrails.` before it, `getInputFromPort` and `setResult`.
- **Its libraries** have to be in the environment of the engine, for Python 3.11. Use `uv pip install` in `python/engine`.
- **PyQt is not there.** Classes for configuring a module or for a cell of the spreadsheet can be imported, but do nothing.

What the translation cannot see, you have to change yourself:

- Text and bytes are different things now. A file that is opened with `'rb'` gives bytes.
- `1 / 2` is `0.5`. It was `0`, and this gives another result without an error. Write `//` for the old one. This is also true for the code in
  `PythonSource`.

## How it works

The window shows the same page as a browser, and starts the engine as a program of its own, because the engine needs an old Python and
old libraries. For a run, it writes the workflow to a `.vt` file, and the engine says what each module does.

- **Modules are upgraded** as in VisTrails, so workflows from 2013 use the newer modules. This only happens in the copy that runs.
- **Results are kept** until you stop the engine or close the window, so only what changed runs again.
- **Files without a folder** are not found, because the copy is somewhere else. Use whole paths.
- **`~/.vistrails3`** has downloads and settings. The old `~/.vistrails` stays as it is.
- **Nothing is sent** about your use. The old program could do that.

[`python`](../python/README.md) says where the code is, what was changed in it, and how other programs can use the engine.
