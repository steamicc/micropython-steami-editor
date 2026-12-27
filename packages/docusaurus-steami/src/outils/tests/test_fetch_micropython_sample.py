"""Tests de fetch-micropython-sample.sh sans réseau.

Un faux curl (copie d'une archive de test) est placé en tête du PATH.
"""

import hashlib
import io
import json
import os
import shutil
import stat
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "fetch-micropython-sample.sh"
VERSION = "v9.8.7"

FAUX_CURL = """#!/bin/bash
# Faux curl : note l'appel, puis copie l'archive de test vers -o.
out=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    *) shift ;;
  esac
done
echo appel >> "$FAUX_CURL_JOURNAL"
[ -n "${FAUX_CURL_ECHEC:-}" ] && exit 22
cp "$FAUX_CURL_ARCHIVE" "$out"
"""

PROGRAMMES = {
    "examples/activites/led-blink/main.py": 'import led\nled.on()\n',
    "examples/activites/led-blink/led.py": "def on():\n    pass\n",
    "examples/io/boutons/main.py": "print('a')\n",
}


def sha(contenu):
    return hashlib.sha256(contenu).hexdigest()


def sommes(programmes):
    return "".join(f"{sha(c.encode())}  {n}\n" for n, c in programmes.items())


def archive_de_test(programmes=None, sha256sums=None, extra=()):
    """Archive de test ; `extra` : (ZipInfo ou nom, contenu) ajoutés tels quels."""
    programmes = PROGRAMMES if programmes is None else programmes
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for nom, contenu in programmes.items():
            z.writestr(nom, contenu)
        z.writestr("SHA256SUMS", sommes(programmes) if sha256sums is None else sha256sums)
        for nom, contenu in extra:
            z.writestr(nom, contenu)
    return buf.getvalue()


def lien_symbolique(nom, cible):
    info = zipfile.ZipInfo(nom)
    info.create_system = 3
    info.external_attr = (stat.S_IFLNK | 0o777) << 16
    return info, cible


@unittest.skipUnless(shutil.which("flock") and shutil.which("unzip"), "flock et unzip requis")
class TestFetchMicropythonSample(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.work = self.tmp / "work"
        (self.work / "scripts").mkdir(parents=True)
        shutil.copy(SCRIPT, self.work / "scripts" / SCRIPT.name)
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        (self.bin / "curl").write_text(FAUX_CURL)
        (self.bin / "curl").chmod(0o755)
        self.journal = self.tmp / "curl.log"
        self.archive = self.tmp / "archive.zip"
        self.deposer(archive_de_test())

    def deposer(self, donnees, sha256=None):
        self.archive.write_bytes(donnees)
        (self.work / "exemples-micropython-sample.json").write_text(
            json.dumps({"version": VERSION, "sha256": sha256 or sha(donnees)})
        )

    def executer(self, **extra):
        env = dict(
            os.environ,
            PATH=f"{self.bin}{os.pathsep}{os.environ['PATH']}",
            FAUX_CURL_JOURNAL=str(self.journal),
            FAUX_CURL_ARCHIVE=str(self.archive),
            **extra,
        )
        p = subprocess.run(
            ["bash", f"scripts/{SCRIPT.name}"],
            cwd=self.work,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        return p.returncode, p.stdout, p.stderr

    def telechargements(self):
        return len(self.journal.read_text().splitlines()) if self.journal.exists() else 0

    def dest(self):
        return self.work / ".external/micropython-steami-sample"

    def restes(self):
        return [n for n in os.listdir(self.work / ".external") if n.startswith(".fetch-")]

    def test_installe_puis_deja_present(self):
        code, _, err = self.executer()
        self.assertEqual(code, 0, err)
        self.assertTrue((self.dest() / "examples/activites/led-blink/main.py").is_file())
        self.assertTrue((self.dest() / "examples/activites/led-blink/led.py").is_file())
        self.assertEqual((self.dest() / ".sha256").read_text().strip(), sha(self.archive.read_bytes()))
        self.assertEqual(self.restes(), [])
        self.assertEqual(self.telechargements(), 1)
        code, out, _ = self.executer()
        self.assertEqual(code, 0)
        self.assertIn("déjà présents", out)
        self.assertEqual(self.telechargements(), 1)

    def test_forcer_retelecharge(self):
        self.assertEqual(self.executer()[0], 0)
        self.assertEqual(self.executer(FORCER_PROGRAMMES_MICROPYTHON="1")[0], 0)
        self.assertEqual(self.telechargements(), 2)

    def test_nouvelle_version_remplace_l_ancienne(self):
        self.assertEqual(self.executer()[0], 0)
        self.deposer(archive_de_test({"examples/io/seul/main.py": "pass\n"}))
        self.assertEqual(self.executer()[0], 0)
        self.assertTrue((self.dest() / "examples/io/seul/main.py").is_file())
        self.assertFalse((self.dest() / "examples/activites").exists())
        self.assertEqual(self.restes(), [])

    def test_archive_introuvable_indique_le_fichier_d_epinglage(self):
        code, _, err = self.executer(FAUX_CURL_ECHEC="1")
        self.assertEqual(code, 1)
        self.assertIn("archive introuvable", err)
        self.assertIn("Vérifier le réseau (github.com)", err)
        self.assertIn("version épinglée dans exemples-micropython-sample.json", err)

    def test_epinglage_absent(self):
        (self.work / "exemples-micropython-sample.json").unlink()
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("exemples-micropython-sample.json", err)

    def test_mauvais_sha256_sans_installation_prealable(self):
        self.deposer(archive_de_test(), sha256="0" * 64)
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("sha256", err)
        self.assertFalse(self.dest().exists())
        self.assertEqual(self.restes(), [])

    def test_mauvais_sha256_laisse_l_existant_intact(self):
        self.assertEqual(self.executer()[0], 0)
        self.deposer(archive_de_test(), sha256="0" * 64)
        code, _, _ = self.executer(FORCER_PROGRAMMES_MICROPYTHON="1")
        self.assertEqual(code, 1)
        self.assertTrue((self.dest() / "examples/activites/led-blink/main.py").is_file())

    def test_archive_avec_chemin_parent_refusee(self):
        self.deposer(archive_de_test(extra=[("examples/../../evil.py", "x")]))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("hors du dossier", err)
        self.assertFalse(self.dest().exists())
        self.assertFalse((self.work / "evil.py").exists())

    def test_archive_avec_chemin_absolu_refusee(self):
        self.deposer(archive_de_test(extra=[("/tmp/evil.py", "x")]))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("hors du dossier", err)
        self.assertFalse(self.dest().exists())

    def test_archive_avec_lien_symbolique_refusee(self):
        self.deposer(archive_de_test(extra=[lien_symbolique("examples/io/boutons/lien.py", "/etc/passwd")]))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("liens symboliques", err)
        self.assertFalse(self.dest().exists())

    def test_sha256sums_faux_refuse(self):
        faux = sommes(PROGRAMMES).replace(sha(b"print('a')\n"), "0" * 64)
        self.deposer(archive_de_test(sha256sums=faux))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("SHA256SUMS", err)
        self.assertFalse(self.dest().exists())

    def test_fichier_modifie_apres_sha256sums_refuse(self):
        programmes = dict(PROGRAMMES)
        sommes_ok = sommes(programmes)
        programmes["examples/io/boutons/main.py"] = "print('modifié')\n"
        self.deposer(archive_de_test(programmes, sha256sums=sommes_ok))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("SHA256SUMS", err)

    def test_sha256sums_absent_refuse(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("examples/io/boutons/main.py", "pass\n")
        self.deposer(buf.getvalue())
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("SHA256SUMS absent", err)

    def test_archive_sans_programme_refusee(self):
        self.deposer(archive_de_test({"examples/io/boutons/readme.md": "x\n"}))
        code, _, err = self.executer()
        self.assertEqual(code, 1)
        self.assertIn("main.py", err)
        self.assertFalse(self.dest().exists())


if __name__ == "__main__":
    unittest.main()
