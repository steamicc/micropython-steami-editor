# The programs and the callbacks of the simulated board. steami_sim is the module of
# moteur.mjs.
import io
import sys
from uctypes import addressof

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
    global _pas_actif
    while True:
        numero = _suivant()
        if numero == _INTERRUPTION:
            # Step by step, no stop any more: the handlers and cleanups of the program run.
            _pas_actif = False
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


_ecoute = False  # the page knows that the program looks at the keyboard


def _clavier_pret():
    # Whether something was typed, without waiting.
    global _ecoute
    if not _ecoute:
        _ecoute = True
        steami_sim.clavier_ecouter(False)
    return steami_sim.clavier() > 0


def _frappes(n):
    # The first n bytes typed, once they are all there.
    global _ecoute
    if steami_sim.clavier() < n:
        _ecoute = True
        steami_sim.clavier_ecouter(True)
        try:
            while steami_sim.clavier() < n:
                synchroniser()
                _dormir(_maintenant() + 1000)
        finally:
            steami_sim.clavier_ecouter(False)
    octets = bytearray(n)
    steami_sim.clavier_lire(addressof(octets), n)
    return octets


def _caractere():
    # In UTF-8, the first byte tells how many follow.
    octets = _frappes(1)
    suite = 3 if octets[0] >= 0xF0 else 2 if octets[0] >= 0xE0 else 1 if octets[0] >= 0xC0 else 0
    return octets + _frappes(suite) if suite else octets


class _Clavier(io.IOBase):
    """sys.stdin: the lines typed in the console. texte: gives str, else bytes."""

    def __init__(self, texte=True):
        self._texte = texte

    def _rendre(self, octets):
        return octets.decode() if self._texte else bytes(octets)

    def _prendre(self):
        return _caractere() if self._texte else _frappes(1)

    def read(self, n=-1):
        # Without n, up to an end that never comes, as on the board.
        lus = bytearray()
        while n != 0:
            lus.extend(self._prendre())
            n -= 1
        return self._rendre(lus)

    def readline(self, n=-1):
        lus = bytearray()
        while n != 0:
            lus.extend(self._prendre())
            if lus[-1] == 10:
                break
            n -= 1
        return self._rendre(lus)

    def readlines(self):
        lignes = []
        while True:
            lignes.append(self.readline())

    def readinto(self, tampon, n=None):
        n = len(tampon) if n is None else n
        tampon[:n] = _frappes(n)
        return n

    def __iter__(self):
        return self

    def __next__(self):
        return self.readline()

    def ioctl(self, requete, argument):
        # 3: poll(), whose bit 1 asks whether there is something to read.
        return 1 if requete == 3 and argument & 1 and _clavier_pret() else 0

    @property
    def buffer(self):
        return _Clavier(False)


def _saisie(invite=""):
    """input(): the line shows in the console when the program gets it, as on the board."""
    print(invite, end="")
    ligne = sys.modules["sys"].stdin.readline()[:-1]
    # The echo is that of the terminal, not a message of the program.
    steami_sim.serie_hors(True)
    try:
        print(ligne)
    finally:
        steami_sim.serie_hors(False)
    return ligne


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


_asyncio = None  # the core of the asyncio of the board, which knows the task that runs


def preparer():
    global _asyncio
    import builtins
    import os

    for nom in _MODULES:
        __import__(nom)
    _asyncio = sys.modules["asyncio.core"]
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


_ligne_finale = 0

# An argument that the mark was not given: None is a value.
_ABSENT = object()

# Of the observation: the passages of the lines, and _texte(v) of the code given to observer().
_passages = {}
_texte = None
# The passage of the last entry of each asyncio task without its exit, None being what runs in no
# task.
_entrees = {}
_entrees_max = 20  # beyond, it is looked for those that will never have their exit
_pendant = steami_sim.pendant
_valeur = steami_sim.valeur


# The mark never raises in the program, even with the memory locked. Not a closure: calling one
# allocates when what it closes over and its arguments are more than five.
def _marque(n, a=_ABSENT, b=_ABSENT, c=_ABSENT, d=_ABSENT):
    global _entrees_max
    try:
        # Only an exit that follows an entry of the same task tells values: after that of a line
        # entered again before its end (recursion), the outer exit would give its values with the
        # passage of the inner one.
        tache = _asyncio.cur_task
        if n > 0:
            _entrees.pop(tache, 0)
            _passages[n] = _passages.get(n, 0) + 1
            _pendant(n, _passages[n])
            _entrees[tache] = _passages[n]
            if len(_entrees) > _entrees_max:
                # Those of the tasks that were cancelled in the line. Not at each entry: many
                # living tasks may be in it.
                for t in list(_entrees):
                    if t is not None and t.done():
                        del _entrees[t]
                _entrees_max = 2 * len(_entrees) + 20
            return
        # The line is over before its values are read.
        _pendant(0, 0)
        # Without a passage (the entry had no memory), the value is not sent.
        passage = _entrees.pop(tache, 0)
        if passage and a is not _ABSENT:
            textes = [_texte(v) for v in (a, b, c, d) if v is not _ABSENT]
            _valeur(-n, passage, *textes)
    except Exception:
        pass


def observer(ligne, lecture):
    """main.py has marks around a line: the exchanges it makes tell its number and passage, and
    its end the values of the variables that it sets.
    ligne: that line when nothing of the program runs after an error raised there, else 0.
    lecture: the code that defines _texte(v)."""
    import builtins

    global _ligne_finale, _texte
    _ligne_finale = ligne
    # Apart from the variables of the program.
    outils = {}
    exec(lecture, outils)
    _texte = outils["_texte"]
    builtins._steami_pt = _marque


# Of the step by step. Its marks act only while main.py runs: _pas_actif.
_pas_marque = steami_sim.pas_marque
_pas_sortie = steami_sim.pas_sortie
_pas_actif = False
_etape = True  # stop at the next line
_derniere = 0  # the line of the last mark, negative for its end
# The values that the last end mark was given.
_va = _vb = _vc = _vd = _ABSENT
_noms = {}  # "line" -> the names of these values
_ordre = []  # the names of main.py, in the order to show them
# Handlers that the program runs itself, as the stack does (python/bluetooth.py): no stop there.
dans_un_rappel = [0]


def _generateur():
    yield


def _cachee(v):
    # Modules, functions and classes are not variables to show.
    t = type(v)
    return t is _Sys or t is type(_generateur) or t.__name__ in (
        "module",
        "function",
        "closure",
        "bound_method",
        "type",
    )


def _pas(n, a=_ABSENT, b=_ABSENT, c=_ABSENT, d=_ABSENT):
    """The mark of the step by step. Always None: a condition is « _steami_pt(n) or (...) »."""
    global _pas_actif, _etape, _derniere, _va, _vb, _vc, _vd
    if not _pas_actif:
        return
    ordre = 0
    try:
        quoi = -1 if dans_un_rappel[0] else _pas_marque(n)
        if quoi < 0:
            return
        precedente = _derniere
        _derniere = n
        if quoi == 2:
            ordre = 2
        elif n < 0:
            # One by one: a tuple would be allocated.
            _va = a
            _vb = b
            _vc = c
            _vd = d
        else:
            if quoi == 1 or _etape:
                ordre = _arreter(precedente)
                _etape = ordre == 1
            # Not kept alive after their line.
            _va = _vb = _vc = _vd = _ABSENT
    except Exception:
        pass
    if ordre == 2:
        # Once: a program that catches it goes on without stops.
        _pas_actif = False
        raise KeyboardInterrupt


def _pas_retour(n, v=None):
    """Around what a return of line n gives: the function of this line is left."""
    if _pas_actif and not dans_un_rappel[0]:
        try:
            _pas_sortie(n)
        except Exception:
            pass
    return v


def _compter_variables(precedente):
    try:
        return _dire_variables(precedente)
    except Exception:
        return 0


def _arreter(precedente):
    return steami_sim.pas_arreter(abs(precedente), _compter_variables(precedente))


def _finir_pas(au_bout):
    """main.py is over: the page gets the variables once more, but after « Arrêter ».
    au_bout: it ran to its end. Else, it may have stopped in a function: with its names."""
    global _pas_actif
    if _pas_actif:
        # No stop from the console, nor in the functions of the program that it calls.
        _pas_actif = False
        steami_sim.pas_finir(abs(_derniere), _compter_variables(0 if au_bout else _derniere))


def _dire_variables(precedente):
    """Tell the page the globals of the program, with what the line that ran has set in a
    function: the page's side picks those to show. No code of the program runs. Give how many
    there are."""
    locales = {}
    if precedente < 0:
        for nom, v in zip(_noms.get(str(-precedente), ()), (_va, _vb, _vc, _vd)):
            if v is not _ABSENT and _globaux.get(nom, _ABSENT) is not v:
                locales[nom] = v
    noms = [n for n in _ordre if n in _globaux or n in locales]
    # Those that main.py does not name: « from reglages import * ».
    connus = set(_ordre)
    noms += sorted(n for n in _globaux if type(n) is str and n not in connus)
    total = 0
    for nom in noms:
        try:
            v = locales[nom] if nom in locales else _globaux[nom]
            if nom.startswith("_") or _cachee(v):
                continue
            total += 1
            steami_sim.pas_variable(nom, _texte(v))
        except Exception:
            pass
    return total


def pas_a_pas(noms, ordre, lecture):
    """main.py has marks on every line: stop before each one, until the page says otherwise.
    noms: {"line": the names that its end mark gives}; ordre: the names of main.py; lecture:
    the code that defines _texte(v)."""
    import builtins

    global _pas_actif, _noms, _ordre, _texte
    outils = {}
    exec(lecture, outils)
    _texte = outils["_texte"]
    _noms = noms
    _ordre = ordre
    builtins._steami_pt = _pas
    builtins._steami_ptr = _pas_retour
    _pas_actif = True


def lancer():
    """Run main.py, in the current folder."""
    try:
        with open("main.py") as fichier:
            source = fichier.read()
    except OSError as erreur:
        sys.print_exception(erreur)
        steami_sim.echouer()
        return
    _finir_pas(_executer(source, "main.py", "exec"))


def commander(source, mode):
    """Run what was typed in the console."""
    _executer(source, "<stdin>", mode)


def _executer(source, nom, mode):
    """Give whether the code ran to its end."""
    try:
        exec(compile(source, nom, mode), _globaux)
        return True
    except SystemExit:
        pass
    except BaseException as erreur:
        # The traceback is not a message of the program.
        steami_sim.serie_hors(True)
        try:
            sys.print_exception(erreur)
        finally:
            steami_sim.serie_hors(False)
        if _ligne_finale:
            _finir_ligne(erreur)
        steami_sim.echouer()
    return False


def _finir_ligne(erreur):
    # An error that the program does not catch ends the observed line: its end is not missed.
    trace = io.StringIO()
    sys.print_exception(erreur, trace)
    if 'File "main.py", line {}, '.format(_ligne_finale) in trace.getvalue():
        steami_sim.pendant(0, 0)
