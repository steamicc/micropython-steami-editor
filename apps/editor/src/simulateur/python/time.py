# The time of the simulated board: same as the module of the firmware, whose waits
# leave the processor at rest here.
from math import ldexp

from utime import gmtime as _gmtime
from utime import mktime as _mktime
from utime import ticks_add, ticks_diff
from utime import time as _time

import steami_sim
from _carte import attendre, entier, synchroniser

# The clock of the board starts in 2000.
_EPOQUE = 946684800

_patienter_us = steami_sim.patienter_us
_ticks_ms = steami_sim.ticks_ms
_ticks_us = steami_sim.ticks_us


def sleep_ms(ms):
    attendre(entier(ms))


def sleep(s):
    attendre(int(1000 * ldexp(s, 0)))  # ldexp: refuses what is not a number


def sleep_us(us):
    if entier(us) >= 1000:
        attendre(us / 1000)
    else:
        synchroniser()
        _patienter_us(us)


def ticks_ms():
    synchroniser()
    return _ticks_ms()


def ticks_us():
    synchroniser()
    return _ticks_us()


ticks_cpu = ticks_us


def time():
    return int(_time()) - _EPOQUE + steami_sim.decalage_heure_s()


def time_ns():
    return time() * 1000000000


def gmtime(s=None):
    return _gmtime((time() if s is None else int(s)) + _EPOQUE)


localtime = gmtime


def mktime(t):
    return int(_mktime(t)) - _EPOQUE
