"""Functions that matplotlib removed, and old workflows use."""
import matplotlib.cbook
import matplotlib.mlab
import matplotlib.pyplot
import numpy
import pylab


def _bivariate_normal(X, Y, sigmax=1.0, sigmay=1.0, mux=0.0, muy=0.0, sigmaxy=0.0):
    x = X - mux
    y = Y - muy
    rho = sigmaxy / (sigmax * sigmay)
    z = x**2 / sigmax**2 + y**2 / sigmay**2 - 2 * rho * x * y / (sigmax * sigmay)
    scale = 2 * numpy.pi * sigmax * sigmay * numpy.sqrt(1 - rho**2)
    return numpy.exp(-z / (2 * (1 - rho**2))) / scale


def _hold(*_args, **_options):
    """Drawing over what is there is the only way now."""


for _module in (pylab, matplotlib.pyplot):
    if not hasattr(_module, "hold"):
        _module.hold = _hold
if not hasattr(matplotlib.mlab, "bivariate_normal"):
    matplotlib.mlab.bivariate_normal = _bivariate_normal
if not hasattr(matplotlib.cbook, "iterable"):
    matplotlib.cbook.iterable = numpy.iterable
