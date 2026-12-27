"""Turns what the spreadsheet would show into files.

All cells of the old packages end up in two methods of the spreadsheet, and both call `show`.
"""
import os
import shutil

_SIZE = 800, 600

#: Gets the module, the kind of cell, and the name of the file. The engine sets it for a run.
shown = None
#: Where the files go.
folder = "."
_count = 0


def start(to, report):
    global folder, shown, _count
    folder, shown, _count = to, report, 0


def _new_file(suffix):
    global _count
    _count += 1
    return os.path.join(folder, f"cell-{_count}{suffix}")


def show(module, cell_type, inputs):
    kind = cell_type.__name__
    draw = _DRAW.get(kind, _show_files)
    for file in draw(inputs):
        if shown:
            shown(module, kind, file)


def _show_vtk(inputs):
    import vtk

    renderers, view = inputs[:2]
    window = vtk.vtkRenderWindow()
    window.SetOffScreenRendering(1)
    window.SetSize(*_SIZE)
    if view is not None:
        view.vtkInstance.SetRenderWindow(window)
    for renderer in renderers or []:
        window.AddRenderer(renderer.vtkInstance)
    window.Render()
    picture = vtk.vtkWindowToImageFilter()
    picture.SetInput(window)
    writer = vtk.vtkPNGWriter()
    file = _new_file(".png")
    writer.SetFileName(file)
    writer.SetInputConnection(picture.GetOutputPort())
    writer.Write()
    window.Finalize()
    for renderer in renderers or []:
        # A cached renderer is drawn again in the next run, in another window.
        renderer.vtkInstance.SetRenderWindow(None)
    return [file]


def _show_figure(inputs):
    figure = inputs[0]
    figure = figure[0] if isinstance(figure, (list, tuple)) else figure
    file = _new_file(".png")
    getattr(figure, "figInstance", figure).savefig(file)
    return [file]


def _show_table(inputs):
    table = inputs[0]
    file = _new_file(".csv")
    import csv

    with open(file, "w", newline="", encoding="utf-8") as opened:
        writer = csv.writer(opened)
        if table.names is not None:
            writer.writerow(table.names)
        writer.writerows(zip(*(table.get_column(i) for i in range(table.columns))))
    return [file]


def _show_files(inputs):
    """Pictures, pages and others that are files already, or text."""
    files = []
    for value in inputs:
        name = getattr(value, "name", None)
        if isinstance(name, str) and os.path.isfile(name):
            files.append(_new_file(os.path.splitext(name)[1]))
            shutil.copyfile(name, files[-1])
        elif isinstance(value, (str, bytes)) and value:
            files.append(_new_file(".html"))
            with open(files[-1], "wb") as opened:
                opened.write(value.encode() if isinstance(value, str) else value)
    return files


_DRAW = {"QVTKWidget": _show_vtk, "MplFigureCellWidget": _show_figure, "TableCellWidget": _show_table}
