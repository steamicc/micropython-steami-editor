import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]
# Le script, l'outil qu'il appelle à côté de lui et le greffon que cet outil lit : copiés tels
# qu'ils sont rangés dans le paquet, et lancés depuis la racine d'un site de test.
FICHIERS_DU_SCRIPT = [
    "outils/fetch-firmwares.sh",
    "outils/bibliotheques-micropython.mjs",
    "greffon/bibliotheques.cjs",
]

MPY_VERSION = "v9.8.7"
MPY_BIN = b"micropython-firmware-fixture"
BIB_FICHIERS = {"jacdac.mpy": b"M\x06jacdac", "jacdac_slider.mpy": b"M\x06slider"}
DAP_RELEASE = "2026-11-25.3"
DAP_BIN = b"daplink-firmware-fixture"
PILE_RELEASE = "v1.3"
PILE_FICHIERS = {
    "wb55_operator.hex": b":operateur\n:00000001FF\n",
    "wb55_operator_no_end.hex": b":operateur\n",
    "stm32wb5xxG_BLE_HCILayer_fw.hex": b":pile\n:00000001FF\n",
}

INSTALLATION = (
    PILE_FICHIERS["wb55_operator_no_end.hex"] + PILE_FICHIERS["stm32wb5xxG_BLE_HCILayer_fw.hex"]
)


def sha(data):
    return hashlib.sha256(data).hexdigest()


class TestFetchFirmwares(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.work = self.tmp / "work"
        for fichier in FICHIERS_DU_SCRIPT:
            (self.work / "paquet" / fichier).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(RACINE / fichier, self.work / "paquet" / fichier)
        self.base = self.tmp / "base"
        mpy = self.base / "steamicc/micropython-steami-lib/releases/download" / MPY_VERSION
        dap = self.base / "steamicc/DAPLink/releases/download" / DAP_RELEASE
        mpy.mkdir(parents=True)
        dap.mkdir(parents=True)
        self.mpy_file = mpy / f"steami-micropython-firmware-{MPY_VERSION}.bin"
        self.dap_file = dap / "stm32f103xb_steami32_if_crc.bin"
        self.mpy_file.write_bytes(MPY_BIN)
        self.dap_file.write_bytes(DAP_BIN)
        self.mpy_dir = mpy
        for nom, contenu in BIB_FICHIERS.items():
            (mpy / nom).write_bytes(contenu)
        self.ecrire_sommes()
        self.bib_base = self.tmp / "bib-base"
        self.paquet = self.bib_base / "steamicc/micropython-steami-lib" / MPY_VERSION / "lib/jacdac/package.json"
        self.paquet.parent.mkdir(parents=True)
        self.ecrire_paquet(*BIB_FICHIERS)
        self.pile_base = self.tmp / "pile-base"
        self.pile_dir = self.pile_base / "steamicc/DapLink-EasyFlash" / PILE_RELEASE / "wireless_stack"
        self.pile_dir.mkdir(parents=True)
        for nom, contenu in PILE_FICHIERS.items():
            (self.pile_dir / nom).write_bytes(contenu)
        self.pin(sha(MPY_BIN), sha(DAP_BIN))

    def ecrire_sommes(self, firmware=MPY_BIN, autres=None):
        empreintes = {f"steami-micropython-firmware-{MPY_VERSION}.bin": sha(firmware)}
        empreintes.update({nom: sha(contenu) for nom, contenu in BIB_FICHIERS.items()})
        empreintes.update({nom: sha(contenu) for nom, contenu in (autres or {}).items()})
        (self.mpy_dir / "SHA256SUMS").write_text(
            "".join(f"{somme}  {nom}\n" for nom, somme in empreintes.items())
        )

    def ecrire_paquet(self, *noms):
        # Adresses « latest » injoignables : elles ne doivent pas servir.
        self.paquet.write_text(json.dumps({"urls": [[n, f"file:///absent/{n}"] for n in noms]}))

    def pin(self, mpy_sha, dap_sha):
        (self.work / "micropython.json").write_text(
            json.dumps({"version": MPY_VERSION, "sha256": mpy_sha})
        )
        (self.work / "daplink.json").write_text(
            json.dumps({"release": DAP_RELEASE, "sha256": dap_sha})
        )
        self.pin_pile()

    def pin_pile(self, empreintes=None):
        empreintes = empreintes or {n: sha(c) for n, c in PILE_FICHIERS.items()}
        (self.work / "pile-radio.json").write_text(
            json.dumps(
                {
                    "release": PILE_RELEASE,
                    "version": "1.20.0",
                    "secteurs": 20,
                    "fichiers": empreintes,
                }
            )
        )

    def run_script(self, **extra):
        env = {
            **os.environ,
            "FIRMWARES_URL_BASE": f"file://{self.base}",
            "BIBLIOTHEQUES_URL_BASE": f"file://{self.bib_base}",
            "PILE_RADIO_URL_BASE": f"file://{self.pile_base}",
            "REPRISES": "0",
            **extra,
        }
        return subprocess.run(
            ["bash", "paquet/outils/fetch-firmwares.sh"],
            cwd=self.work,
            env=env,
            capture_output=True,
            text=True,
        )

    def verifier_introuvable(self, fichier, pin):
        fichier.unlink()
        res = self.run_script()
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("introuvable", res.stderr)
        self.assertIn("Vérifier le réseau (github.com)", res.stderr)
        self.assertIn(f"version épinglée dans {pin}", res.stderr)

    def test_micropython_introuvable_indique_micropython_json(self):
        self.verifier_introuvable(self.mpy_file, "micropython.json")

    def test_daplink_introuvable_indique_daplink_json(self):
        self.verifier_introuvable(self.dap_file, "daplink.json")

    def test_pile_radio_introuvable_indique_pile_radio_json(self):
        self.verifier_introuvable(self.pile_dir / "wb55_operator.hex", "pile-radio.json")

    def test_sha_incorrect_echoue_sans_rien_remplacer(self):
        ok = self.run_script()
        self.assertEqual(ok.returncode, 0, ok.stderr)
        avant = (self.work / "static/micropython/firmware.bin").read_bytes()
        self.pin("0" * 64, sha(DAP_BIN))
        res = self.run_script()
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("sha256", res.stderr)
        self.assertEqual((self.work / "static/micropython/firmware.bin").read_bytes(), avant)

    def test_sha_incorrect_sans_cible_ne_cree_rien(self):
        self.pin("0" * 64, sha(DAP_BIN))
        res = self.run_script()
        self.assertNotEqual(res.returncode, 0)
        self.assertFalse((self.work / "static/micropython").exists())

    def test_firmware_et_index_ecrits(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        dest = self.work / "static/micropython"
        self.assertEqual((dest / "firmware.bin").read_bytes(), MPY_BIN)
        self.assertEqual(
            json.loads((dest / "index.json").read_text()),
            {"version": MPY_VERSION, "taille": len(MPY_BIN), "sha256": sha(MPY_BIN)},
        )

    def test_daplink_json_au_format_codespace(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        dest = self.work / "static/daplink"
        self.assertEqual((dest / "firmware.bin").read_bytes(), DAP_BIN)
        self.assertEqual(
            json.loads((dest / "firmware.json").read_text()),
            {
                "release": DAP_RELEASE,
                "numero": 3,
                "date": 20261125,
                "taille": len(DAP_BIN),
                "sha256": sha(DAP_BIN),
            },
        )

    def test_rien_retelecharge_si_deja_present(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.mpy_file.unlink()
        self.dap_file.unlink()
        for nom in PILE_FICHIERS:
            (self.pile_dir / nom).unlink()
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("déjà présent", res.stdout)

    def test_pile_radio_installe_les_trois_fichiers(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        dest = self.work / "static/pile-radio"
        self.assertEqual(
            (dest / "operateur.hex").read_bytes(), PILE_FICHIERS["wb55_operator.hex"]
        )
        self.assertEqual(
            (dest / "installation.hex").read_bytes(),
            PILE_FICHIERS["wb55_operator_no_end.hex"]
            + PILE_FICHIERS["stm32wb5xxG_BLE_HCILayer_fw.hex"],
        )
        self.assertEqual(
            json.loads((dest / "index.json").read_text()),
            {
                "release": "v1.3",
                "pile": "BLE HCI Layer",
                "version": "1.20.0",
                "secteurs": 20,
                "sha256Installation": sha(INSTALLATION),
            },
        )

    def test_pile_radio_empreinte_egale_au_fichier_servi(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        dest = self.work / "static/pile-radio"
        index = json.loads((dest / "index.json").read_text())
        self.assertEqual(
            index["sha256Installation"], sha((dest / "installation.hex").read_bytes())
        )

    def test_pile_radio_index_sans_empreinte_est_refait(self):
        self.assertEqual(self.run_script().returncode, 0)
        dest = self.work / "static/pile-radio"
        (dest / "index.json").write_text(
            '{"release": "v1.3", "pile": "BLE HCI Layer", "version": "1.20.0", "secteurs": 20}\n'
        )
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("Pile radio v1.3 prête", res.stdout)
        index = json.loads((dest / "index.json").read_text())
        self.assertEqual(index["sha256Installation"], sha(INSTALLATION))

    def test_pile_radio_installation_modifiee_est_refaite(self):
        self.assertEqual(self.run_script().returncode, 0)
        dest = self.work / "static/pile-radio"
        (dest / "installation.hex").write_bytes(b":abime\n")
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("Pile radio v1.3 prête", res.stdout)
        self.assertEqual((dest / "installation.hex").read_bytes(), INSTALLATION)

    def test_pile_radio_sha_different_echoue(self):
        ok = self.run_script()
        self.assertEqual(ok.returncode, 0, ok.stderr)
        avant = (self.work / "static/pile-radio/installation.hex").read_bytes()
        (self.pile_dir / "stm32wb5xxG_BLE_HCILayer_fw.hex").write_bytes(b":autre\n")
        res = self.run_script(FORCER_FIRMWARES="1")
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("sha256", res.stderr)
        self.assertEqual((self.work / "static/pile-radio/installation.hex").read_bytes(), avant)

    def test_pile_radio_deja_presente_pas_de_telechargement(self):
        self.assertEqual(self.run_script().returncode, 0)
        for nom in PILE_FICHIERS:
            (self.pile_dir / nom).unlink()
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("Pile radio v1.3 déjà présente", res.stdout)
        self.assertNotIn("Téléchargement", res.stdout)

    def lib(self):
        return self.work / "static/micropython/lib"

    def retirer_de_la_release(self):
        for fichier in self.mpy_dir.iterdir():
            fichier.unlink()
        self.paquet.unlink()

    def test_bibliotheques_et_index_ecrits(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        for nom, contenu in BIB_FICHIERS.items():
            self.assertEqual((self.lib() / "jacdac" / nom).read_bytes(), contenu)
        self.assertEqual(
            json.loads((self.lib() / "index.json").read_text()),
            {
                "version": MPY_VERSION,
                "bibliotheques": [
                    {
                        "nom": "jacdac",
                        "fichiers": [
                            {"nom": nom, "taille": len(contenu), "sha256": sha(contenu)}
                            for nom, contenu in BIB_FICHIERS.items()
                        ],
                    }
                ],
            },
        )

    def test_bibliotheques_deja_presentes_pas_de_telechargement(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.retirer_de_la_release()
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertNotIn("Téléchargement", res.stdout)
        self.assertNotEqual(self.run_script(FORCER_FIRMWARES="1").returncode, 0)

    def test_bibliotheque_modifiee_ou_absente_refaite_sans_le_firmware(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.mpy_file.unlink()
        fichier = self.lib() / "jacdac/jacdac.mpy"
        for abimer in (lambda: fichier.write_bytes(b"abime"), fichier.unlink, lambda: shutil.rmtree(self.lib())):
            abimer()
            res = self.run_script()
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertEqual(fichier.read_bytes(), BIB_FICHIERS["jacdac.mpy"])
            self.assertEqual(
                (self.work / "static/micropython/firmware.bin").read_bytes(), MPY_BIN
            )

    def test_bibliotheque_refusee_ne_remplace_rien(self):
        self.assertEqual(self.run_script().returncode, 0)
        avant = {
            p: p.read_bytes() for p in (self.work / "static/micropython").rglob("*") if p.is_file()
        }

        def fichier_change():
            (self.mpy_dir / "jacdac.mpy").write_bytes(b"autre")

        def sommes_d_un_autre_firmware():
            (self.mpy_dir / "jacdac.mpy").write_bytes(BIB_FICHIERS["jacdac.mpy"])
            self.ecrire_sommes(firmware=b"autre firmware")

        def nom_hors_du_dossier():
            self.ecrire_sommes()
            self.ecrire_paquet("../../evasion.mpy")

        def fichier_absent_des_sommes():
            self.ecrire_paquet("jacdac.mpy", "inconnu.mpy")

        for cas, message in (
            (fichier_change, "sha256 de jacdac.mpy"),
            (sommes_d_un_autre_firmware, "firmware épinglé"),
            (nom_hors_du_dossier, "nom de fichier refusé"),
            (fichier_absent_des_sommes, "inconnu.mpy"),
        ):
            with self.subTest(cas.__name__):
                cas()
                res = self.run_script(FORCER_FIRMWARES="1")
                self.assertNotEqual(res.returncode, 0)
                self.assertIn(message, res.stderr)
                apres = {
                    p: p.read_bytes()
                    for p in (self.work / "static/micropython").rglob("*")
                    if p.is_file()
                }
                self.assertEqual(apres, avant)

    def test_nouveau_firmware_remplace_aussi_les_bibliotheques(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.mpy_file.write_bytes(b"nouveau")
        self.pin(sha(b"nouveau"), sha(DAP_BIN))
        self.ecrire_sommes(firmware=b"nouveau")
        self.ecrire_paquet("jacdac.mpy")
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual([p.name for p in (self.lib() / "jacdac").iterdir()], ["jacdac.mpy"])

    def sortir_du_firmware(self, dossier, fichiers):
        """Le pilote a un .not-frozen au tag épinglé ; ses fichiers sont joints à plat."""
        lib = self.bib_base / "steamicc/micropython-steami-lib" / MPY_VERSION / "lib" / dossier
        lib.mkdir(parents=True)
        (lib / ".not-frozen").write_text("")
        (lib / "package.json").write_text(
            json.dumps({"urls": [[n, f"file:///absent/{n}"] for n in fichiers]})
        )
        aplatis = {nom.replace("/", "."): contenu for nom, contenu in fichiers.items()}
        for nom, contenu in aplatis.items():
            (self.mpy_dir / nom).write_bytes(contenu)
        self.ecrire_sommes(autres=aplatis)

    def test_pilote_gele_non_servi(self):
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        index = json.loads((self.lib() / "index.json").read_text())
        self.assertEqual([b["nom"] for b in index["bibliotheques"]], ["jacdac"])
        self.assertFalse((self.lib() / "wsen_pads").exists())

    def test_pilote_hors_du_firmware_servi_dans_son_dossier(self):
        pads = {"wsen_pads/__init__.mpy": b"M\x06init", "wsen_pads/device.mpy": b"M\x06device"}
        self.sortir_du_firmware("wsen-pads", pads)
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        for nom, contenu in pads.items():
            self.assertEqual((self.lib() / "wsen_pads" / nom).read_bytes(), contenu)
        index = json.loads((self.lib() / "index.json").read_text())
        self.assertEqual(
            index["bibliotheques"][1],
            {
                "nom": "wsen_pads",
                "condition": "v1ab",
                "fichiers": [
                    {"nom": nom, "taille": len(contenu), "sha256": sha(contenu)}
                    for nom, contenu in pads.items()
                ],
            },
        )
        # Déjà là : rien n'est retéléchargé.
        self.retirer_de_la_release()
        res = self.run_script()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertNotIn("Téléchargement", res.stdout)

    def test_pilote_absent_des_sommes_ne_remplace_rien(self):
        self.sortir_du_firmware("wsen-pads", {"wsen_pads/device.mpy": b"M\x06device"})
        self.ecrire_sommes()
        res = self.run_script()
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("wsen_pads.device.mpy", res.stderr)
        self.assertFalse((self.work / "static/micropython").exists())

    def depot_git(self, source, depot, tag):
        """Dépôt git local, étiqueté, qui contient les fichiers de `source`."""
        chemin = self.tmp / "git" / "steamicc" / f"{depot}.git"
        shutil.copytree(source, chemin)
        identite = ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false"]
        for commande in (
            ["init", "-q"],
            ["add", "-A"],
            [*identite, "commit", "-q", "-m", "x"],
            ["-c", "tag.gpgsign=false", "tag", tag],
        ):
            subprocess.run(["git", *commande], cwd=chemin, check=True, capture_output=True)

    def lancer_avec_git(self):
        return self.run_script(
            BIBLIOTHEQUES_URL_BASE="",
            PILE_RADIO_URL_BASE="",
            DEPOTS_GIT_BASE=f"file://{self.tmp / 'git'}",
            REPRISES="4",
            ATTENTE_REPRISE="0",
        )

    def test_fichiers_des_depots_lus_dans_un_clone_git(self):
        pads = {"wsen_pads/device.mpy": b"M\x06device"}
        self.sortir_du_firmware("wsen-pads", pads)
        self.depot_git(self.paquet.parents[2], "micropython-steami-lib", MPY_VERSION)
        self.depot_git(self.pile_dir.parent, "DapLink-EasyFlash", PILE_RELEASE)
        res = self.lancer_avec_git()
        self.assertEqual(res.returncode, 0, res.stderr)
        index = json.loads((self.lib() / "index.json").read_text())
        self.assertEqual([b["nom"] for b in index["bibliotheques"]], ["jacdac", "wsen_pads"])
        self.assertEqual(
            (self.work / "static/pile-radio/installation.hex").read_bytes(), INSTALLATION
        )

    def test_clone_git_impossible_est_retente_puis_echoue(self):
        res = self.lancer_avec_git()
        self.assertNotEqual(res.returncode, 0)
        self.assertEqual(res.stderr.count("nouvel essai"), 4)
        self.assertIn(f"micropython-steami-lib introuvable au tag {MPY_VERSION}", res.stderr)
        self.assertFalse((self.work / "static/micropython").exists())

    def test_forcer_retelecharge(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.mpy_file.unlink()
        res = self.run_script(FORCER_FIRMWARES="1")
        self.assertNotEqual(res.returncode, 0)


if __name__ == "__main__":
    unittest.main()
