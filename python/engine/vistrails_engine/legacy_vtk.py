"""Classes for volumes that VTK 7 to 9 removed, made of the ones that replaced them.

The wrapper finds the ports of a class in the documentation of its methods, so they need one in the format of VTK.
"""
import vtk


def _method(name, argument, argument_type, call):
    call.__name__ = name
    signature = f"{name}(self, {argument}:{argument_type}) -> None"
    call.__doc__ = f"{signature}\nC++: void {name}({argument_type})\n\nFor old workflows."
    return call


def _add(name, base, **methods):
    if hasattr(vtk, name):
        return getattr(vtk, name)
    made = type(name, (base,), {**methods, "__doc__": f"Stands for {name}, which VTK no longer has."})
    setattr(vtk, name, made)
    return made


def _set_iso_value(self, value):
    self.iso_value = value


def _set_function(self, function):
    name = type(function).__name__
    if "MIP" in name:
        self.SetBlendModeToMaximumIntensity()
    elif "Isosurface" in name:
        self.SetBlendModeToIsoSurface()
    else:
        self.SetBlendModeToComposite()


_function = _add("vtkVolumeRayCastFunction", vtk.vtkObject)
_add("vtkVolumeRayCastCompositeFunction", _function)
_add("vtkVolumeRayCastMIPFunction", _function)
_add(
    "vtkVolumeRayCastIsosurfaceFunction",
    _function,
    SetIsoValue=_method("SetIsoValue", "value", "float", _set_iso_value),
)
_add(
    "vtkVolumeRayCastMapper",
    vtk.vtkFixedPointVolumeRayCastMapper,
    SetVolumeRayCastFunction=_method("SetVolumeRayCastFunction", "f", "vtkVolumeRayCastFunction", _set_function),
)
_texture_3d = _add("vtkVolumeTextureMapper3D", vtk.vtkSmartVolumeMapper)
_add("vtkOpenGLVolumeTextureMapper3D", _texture_3d)
_add("vtkVolumeTextureMapper2D", vtk.vtkSmartVolumeMapper)
_add("vtkVolumeProMapper", vtk.vtkSmartVolumeMapper)
