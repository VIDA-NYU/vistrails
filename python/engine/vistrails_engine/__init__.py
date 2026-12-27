"""Runs workflows of the original VisTrails on Python 3, without its interface.

`vistrails` next to this is the old code. This package has what it needs around it:

- `compat`: what Python 2 and Qt had, so that the old code and packages can be loaded
- `legacy_vtk`, `legacy_matplotlib`: what newer versions of these libraries no longer have
- `cells`: turns what the spreadsheet would show into files
- `engine`: runs a version of a file, and says what each module does
- `__main__`: the same for another program, with lines of JSON
"""
