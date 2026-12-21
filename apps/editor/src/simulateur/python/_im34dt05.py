# The microphone of the simulated board: the C module _im34dt05 of the firmware
# (lib/im34dt05/cmod/im34dt05_mod.c of micropython-steami-lib), same functions and same
# errors. The sound comes from puces/micro.mjs: the room of the panel, the buzzer, a
# clap. The stream is a time: the samples are those of the sound at that time.
from uctypes import addressof

import steami_sim
from _carte import attendre

_maintenant = steami_sim.maintenant

_PAR_MS = 16  # samples per ms (16 kHz)
_ANNEAU = 1024  # samples kept for readinto()
_SLOT_AUTO = 0xFF
_VOLUME_MAX = 6
_FENETRE_MIN = 16
_FENETRE_MAX = 64000
_DEMARRAGE_MS = 46  # the first samples, after the start
_FFT = 512

_volume = 5
_fenetre = 1600  # samples of a level window (100 ms)
_mode_slot = _SLOT_AUTO
_slot = 0

_cree = False  # buffers taken: started once, not stopped
_en_marche = False
_lu = 0.0  # time of the next sample to read
_debut = 0.0  # start of the windows of level
_avant = None  # (mean_square, peak, seq, volume) of the last window before a change
_rang = 0  # seq of that window
_debordes = 0


def _changer_fenetres():
    # A new volume or window drops the window in progress: the next ones start now.
    global _avant, _rang, _debut
    if _en_marche:
        derniere = level()
        if derniere[2]:
            _avant, _rang = derniere, derniere[2]
        _debut = _maintenant()


def _lancer():
    global _en_marche, _lu, _debut, _slot
    _en_marche = True
    attendre(_DEMARRAGE_MS)
    _lu = _debut = _maintenant()
    _slot = 0 if _mode_slot == _SLOT_AUTO else _mode_slot


def start(slot=_SLOT_AUTO):
    global _cree, _mode_slot, _avant, _rang, _debordes
    if slot not in (0, 1, _SLOT_AUTO):
        raise ValueError("slot")
    if _en_marche:
        return _slot
    _mode_slot = slot
    if not _cree:
        _cree = True
        _avant, _rang, _debordes = None, 0, 0
    _lancer()
    return _slot


def stop():
    global _cree, _en_marche, _avant, _rang
    _cree = _en_marche = False
    _avant, _rang = None, 0


def power(on):
    global _en_marche
    if not _cree:
        return
    if on and not _en_marche:
        _lancer()
    elif not on:
        _en_marche = False


def running():
    return _en_marche


def alive():
    return _en_marche


def set_slot(slot):
    global _mode_slot, _slot
    if slot not in (0, 1, _SLOT_AUTO):
        return False
    _mode_slot = slot
    if slot != _SLOT_AUTO:
        _slot = slot
    return True


def slot():
    return _slot


def set_volume(volume):
    global _volume
    if not 0 <= volume <= _VOLUME_MAX:
        raise ValueError("volume")
    _changer_fenetres()
    _volume = volume


def volume():
    return _volume


def set_window(samples):
    global _fenetre
    if not _FENETRE_MIN <= samples <= _FENETRE_MAX:
        raise ValueError("window")
    _changer_fenetres()
    _fenetre = samples


def level():
    if not _cree:
        return 0.0, 0, 0, _volume
    duree = _fenetre / _PAR_MS
    fin = _maintenant() if _en_marche else _lu
    n = int((fin - _debut) / duree)
    if n == 0:
        return _avant or (0.0, 0, 0, _volume)
    debut = _debut + (n - 1) * duree
    return (
        steami_sim.micro_carre(debut, debut + duree, _volume),
        steami_sim.micro_crete(debut, debut + duree, _volume),
        _rang + n,
        _volume,
    )


def _attente():
    # Samples waiting, the oldest dropped beyond the ring.
    global _lu, _debordes
    if not _cree:
        return 0
    if _en_marche:
        n = int((_maintenant() - _lu) * _PAR_MS)
        if n > _ANNEAU:
            _debordes += n - _ANNEAU
            _lu += (n - _ANNEAU) / _PAR_MS
            n = _ANNEAU
        return n
    return 0


def available():
    return _attente()


def clear():
    global _lu
    if _cree and _en_marche:
        _lu = _maintenant()


def overruns():
    _attente()
    return _debordes


def dropped():
    return 0


def _echantillons(buf):
    # The number of samples of buf, an array('h') or a memoryview of one; TypeError for
    # another buffer, as the C module, which reads the type of its items.
    try:
        taille = len(bytes(buf[:1])) if len(buf) else 2
    except (TypeError, ValueError):
        raise TypeError("buffer must be array('h')")
    if taille != 2:
        raise TypeError("buffer must be array('h')")
    if len(buf):
        avant = buf[0]
        buf[0] = -1
        signe = buf[0] == -1
        buf[0] = avant
        if not signe:
            raise TypeError("buffer must be array('h')")
    return len(buf)


def _copier(buf, debut, n):
    global _lu
    if n:
        steami_sim.micro_echantillons(addressof(buf), n, _lu, _volume)
    _lu += n / _PAR_MS


def readinto(buf, block=False):
    n = _echantillons(buf)
    if not _cree:
        return 0
    if block and _en_marche:
        attente = _attente()
        if attente < n:
            attendre((n - attente) / _PAR_MS)
        _attente()
        _copier(buf, 0, n)
        return n
    n = min(n, _attente())
    _copier(buf, 0, n)
    return n


def frequency():
    nan = float("nan")
    if not _en_marche:
        return nan, nan
    clear()
    attendre(_FFT / _PAR_MS)
    debut = _lu
    fin = debut + _FFT / _PAR_MS
    clear()
    carre = steami_sim.micro_carre(debut, fin, _volume)
    hz = steami_sim.micro_frequence(debut, fin, _volume)
    if hz < 0 or carre == 0:
        return nan, carre
    return float(hz), carre
