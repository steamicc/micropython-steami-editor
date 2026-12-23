# The programs and the callbacks of the simulated board. steami_sim is the module of
# moteur.mjs.
import io
import sys

import steami_sim

_suivant = steami_sim.suivant
_fini = steami_sim.fini
_dormir = steami_sim.dormir
_maintenant = steami_sim.maintenant

# Imported before the program, so that a file of the project named like one of their
# modules does not reach them, and to start at once.
_MODULES = (
    "machine",
    "time",
    "asyncio",
    "steami.screen",
    "steami.buttons",
    "steami.led",
    "steami.temperature",
    "steami.humidity",
    "steami.pressure",
    "steami.buzzer",
    "steami_screen",
    "gc9a01",
    "bme280",
    "mcp23009e",
    "daplink_bridge.device",
)

# Number of an interrupt line (0 to 15) or of a timer -> function that runs its callback.
rappels = {}

# What steami_sim.suivant() gives when the page asks to stop, as Ctrl-C on the board.
_INTERRUPTION = -2

# The variables of the program, then of the lines typed in the console.
_globaux = {"__name__": "__main__"}


def synchroniser():
    """Run the callbacks of what has happened up to now."""
    while True:
        numero = _suivant()
        if numero == _INTERRUPTION:
            raise KeyboardInterrupt
        if numero < 0:
            return
        try:
            rappels[numero]()
        finally:
            _fini()


def attendre(ms):
    """Wait, callbacks included; the processor rests."""
    fin = _maintenant() + ms
    while True:
        synchroniser()
        if not _dormir(fin):
            return


# A stream written in Python may become ready with the time only.
_PAS_FLUX = 20


def attendre_flux(sondeur, ms):
    """sondeur.poll(ms), callbacks included; the processor rests. ms < 0: no limit."""
    fin = float("inf") if ms < 0 else _maintenant() + ms
    while True:
        synchroniser()
        prets = sondeur.poll(0)
        if prets or _maintenant() >= fin:
            return prets
        _dormir(min(fin, _maintenant() + _PAS_FLUX))


def entier(valeur):
    """valeur, or the TypeError of the board when it is not a whole number."""
    range(valeur)
    return valeur


def _saisie(*args):
    from steami._simulateur import non_simule

    raise non_simule("input")


class _Clavier(io.IOBase):
    def read(self, *args):
        from steami._simulateur import non_simule

        raise non_simule("stdin")

    readline = readlines = readinto = read

    def ioctl(self, requete, argument):
        return 0  # no key to read, for poll()

    @property
    def buffer(self):
        return self


class _Sys:
    # The module sys, whose stdin cannot be changed.
    stdin = _Clavier()

    def __getattr__(self, nom):
        return getattr(sys, nom)

    def __setattr__(self, nom, valeur):
        setattr(sys, nom, valeur)

    def __repr__(self):
        return repr(sys)


# The errors of files: numbers of Emscripten -> those of the board.
_ERREURS = {2: 13, 20: 17, 28: 22, 31: 21, 44: 2, 54: 20, 55: 39, 63: 1}


def _erreurs_de_la_carte(fonction):
    def appeler(*args, **kwargs):
        try:
            return fonction(*args, **kwargs)
        except OSError as erreur:
            numero = _ERREURS.get(erreur.errno)
            if numero is None:
                raise
        raise OSError(numero)

    return appeler


def preparer():
    import builtins
    import os

    for nom in _MODULES:
        __import__(nom)
    # These names always give the module of the engine, whose waits are busy loops.
    sys.modules["utime"] = sys.modules["time"]
    sys.modules["umachine"] = sys.modules["machine"]
    sys.modules["sys"] = _Sys()
    builtins.input = _saisie
    builtins.open = _erreurs_de_la_carte(open)
    for nom in ("chdir", "ilistdir", "listdir", "mkdir", "remove", "rename", "rmdir", "stat"):
        setattr(os, nom, _erreurs_de_la_carte(getattr(os, nom)))


def _de_la_bibliotheque(globaux):
    # Whether the module that imports is one of /lib.
    return (globaux or {}).get("__file__", "").startswith("/lib/")


def _modules_de_la_carte(projet):
    # - The modules of the engine that the board does not have. They win over the files of
    #   the project: a file js.py is loaded under another name.
    # - The modules of the board that are not simulated, said to the program only: the
    #   library imports some of its own.
    import builtins

    from steami._simulateur import MODULES, non_simule

    importer = builtins.__import__

    def importer_de_la_carte(nom, globaux=None, locaux=None, noms=None, niveau=0):
        racine = nom.split(".")[0]
        if niveau == 0 and racine in ("js", "jsffi") and racine not in sys.modules:
            if racine not in projet:
                raise ImportError("no module named '{}'".format(racine))
            sys.modules[racine] = importer("./" + racine)
        if niveau == 0 and racine not in projet and not _de_la_bibliotheque(globaux):
            quoi = MODULES.get(racine) or MODULES.get(nom)
            if quoi:
                raise non_simule(quoi)
        return importer(nom, globaux, locaux, noms, niveau)

    builtins.__import__ = importer_de_la_carte


def _laisser_place(projet):
    # The files of the project win over the modules already imported, for the program
    # only: the drivers also import at their first use.
    import builtins

    des_pilotes = {}
    for nom in list(sys.modules):
        if nom != "sys" and nom.split(".")[0] in projet:
            des_pilotes[nom] = sys.modules.pop(nom)
    if not des_pilotes:
        return
    importer = builtins.__import__

    def importer_selon(nom, globaux=None, *args):
        if nom not in des_pilotes or not _de_la_bibliotheque(globaux):
            return importer(nom, globaux, *args)
        du_programme = {n: sys.modules.pop(n) for n in des_pilotes if n in sys.modules}
        sys.modules.update(des_pilotes)
        try:
            return importer(nom, globaux, *args)
        finally:
            for n in des_pilotes:
                sys.modules.pop(n)
            sys.modules.update(du_programme)

    builtins.__import__ = importer_selon


def ouvrir():
    """The files of the project, in the current folder, are those of the board."""
    import os

    # The modules and the packages; not the files of data.
    projet = [n[:-3] if n.endswith(".py") else n for n in os.listdir()]
    _modules_de_la_carte(projet)
    _laisser_place(projet)
    # "" is the current folder, as on the board: a traceback names "robot.py".
    sys.path[:] = ["", ".frozen", "/projet", "/lib"]


def lancer():
    """Run main.py, in the current folder."""
    try:
        with open("main.py") as fichier:
            source = fichier.read()
    except OSError as erreur:
        sys.print_exception(erreur)
        steami_sim.echouer()
        return
    _executer(source, "main.py", "exec")


def commander(source, mode):
    """Run what was typed in the console."""
    _executer(source, "<stdin>", mode)


def _executer(source, nom, mode):
    try:
        exec(compile(source, nom, mode), _globaux)
    except SystemExit:
        pass
    except BaseException as erreur:
        sys.print_exception(erreur)
        steami_sim.echouer()
