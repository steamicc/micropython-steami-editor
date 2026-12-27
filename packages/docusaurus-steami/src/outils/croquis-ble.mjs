// Liste des croquis d'arduino-steami-sample qui utilisent le Bluetooth.
//
// Un croquis du sample utilise le Bluetooth quand son .ino inclut
// STM32duinoBLE.h (version complète) ou SteamiRadio.h (version simplifiée,
// dossiers <exemple>-radio) : le code décide, pas le nom (les croquis sont
// renommés sans cesse, par page). Écrit src/data/croquis-ble.json, tableau trié des
// ids « page/exemple », lu par EssayerExemple pour afficher « Vérifier la
// pile radio » (pileRadioVisible, pile-radio/etat.mjs du paquet). Fichier généré, ignoré
// par git, comme src/data/jumelles.json.
//
// Lancer, depuis la racine du site :
// node node_modules/@steamicc/docusaurus-steami/src/outils/croquis-ble.mjs
// (étape de npm run prebuild, après la récupération de .external/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Racine du site : l'outil se lance depuis elle.
const RACINE = process.cwd();
const EXEMPLES = path.join(RACINE, '.external/arduino-steami-sample/examples');
const SORTIE = path.join(RACINE, 'src/data/croquis-ble.json');

// #include <STM32duinoBLE.h> ou <SteamiRadio.h>, avec <> ou "", en début de
// ligne (un commentaire ne compte pas). SteamiRadio s'appuie sur STM32duinoBLE
// et demande la même pile radio.
const INCLUSION = /^[ \t]*#[ \t]*include[ \t]*[<"](?:STM32duinoBLE|SteamiRadio)\.h[>"]/m;

// ids « page/exemple » des croquis <dossier>/<page>/<exemple>/<exemple>.ino
// qui incluent l'en-tête ; liste vide si le dossier n'existe pas.
export function croquisBluetooth(dossier) {
  const ids = [];
  const sousDossiers = (d) =>
    fs.existsSync(d)
      ? fs
          .readdirSync(d, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => e.name)
      : [];
  for (const page of sousDossiers(dossier)) {
    for (const exemple of sousDossiers(path.join(dossier, page))) {
      const ino = path.join(dossier, page, exemple, `${exemple}.ino`);
      if (fs.existsSync(ino) && INCLUSION.test(fs.readFileSync(ino, 'utf8'))) {
        ids.push(`${page}/${exemple}`);
      }
    }
  }
  return ids.sort();
}

export function ecrireListe(dossier = EXEMPLES, sortie = SORTIE) {
  const ids = croquisBluetooth(dossier);
  fs.mkdirSync(path.dirname(sortie), { recursive: true });
  fs.writeFileSync(sortie, `${JSON.stringify(ids, null, 2)}\n`);
  return ids;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = ecrireListe();
  console.log(`[croquis-ble] ${ids.length} croquis Bluetooth dans le sample`);
}
