# The types of MicroPython on the board, for the checker: those of the wheels of a folder, without
# their docstrings. Run by construire.sh.
#   python3 -I types-micropython.py <folder of the wheels> <output folder>
import ast
import json
import sys
from pathlib import Path
from zipfile import ZipFile

RACINE = "/typeshed/stdlib/"
# Not on the board, or made from the API of our library (scripts/pyright.mjs).
SANS = ("lcd160cr.", "network", "umqtt", "steami.", "__builtins__.", "stubs/")


class SansTexte(ast.NodeTransformer):
    def visit(self, noeud):
        self.generic_visit(noeud)
        if not isinstance(noeud, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            return noeud
        if ast.get_docstring(noeud, clean=False) is not None:
            vide = [] if isinstance(noeud, ast.Module) else [ast.Expr(ast.Constant(...))]
            noeud.body = noeud.body[1:] or vide
        return noeud


def lire(roues):
    """{path: text} of the wheels, and the text of their licence."""
    fichiers, licence = {}, None
    for roue in sorted(roues):
        with ZipFile(roue) as zip_:
            for nom in zip_.namelist():
                if nom.endswith("LICENSE.md"):
                    licence = zip_.read(nom).decode()
                if (nom.endswith(".pyi") and not nom.startswith(SANS)) or nom == "stdlib/VERSIONS":
                    fichiers[nom] = zip_.read(nom).decode()
    return fichiers, licence


def main(entree, sortie):
    lus, licence = lire(Path(entree).glob("*.whl"))
    types = {}
    # The modules of the port come before the same ones of the standard library.
    for nom in sorted(lus, key=lambda n: (n.startswith("stdlib/"), n)):
        chemin = RACINE + nom.removeprefix("stdlib/")
        if chemin in types:
            continue
        texte = lus[nom]
        if nom.endswith(".pyi"):
            texte = ast.unparse(SansTexte().visit(ast.parse(texte))) + "\n"
        types[chemin] = texte
    if licence is None or len(types) < 100:
        raise SystemExit("not the wheels that are expected")
    dossier = Path(sortie)
    dossier.mkdir()
    ecrit = json.dumps(types, sort_keys=True, ensure_ascii=False, indent=0)
    (dossier / "micropython.json").write_text(ecrit + "\n", encoding="utf-8")
    (dossier / "LICENSE-micropython-stubs").write_text(licence, encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:])
