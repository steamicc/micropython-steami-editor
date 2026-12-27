// Contrôle du build : les produits des blocs (static/blocs/) sont à jour.
// Chaque sample cité par <Blocs sample="<page>/<exemple>"> dans les pages Blocs
// doit avoir une entrée du manifeste avec la même empreinte et le commit
// d'interfaces que le sample épingle (interfaces.json de son archive), et ses
// fichiers <page>__<exemple>.svg et .py doivent exister. Sinon : sortie 1 avec
// la liste. Un sample cité absent de l'archive fait aussi échouer (message de
// extraireProgrammes). Une entrée dont le sample n'est plus cité n'est pas
// signalée (le workflow Blocs retire les orphelins).
// Même contrôle pour les blocs isolés (<Bloc type="…" /> dans docs/) : entrée
// dans static/blocs/blocs-isoles.json au commit d'interfaces épinglé, image
// bloc__<type>.svg présente.
// Usage : npm run lint:blocs (après le prebuild, qui récupère .external/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extraireBlocsIsoles, extraireProgrammes, lireCommitInterfaces } from './extraire.mjs';

const CONSEIL = 'lancer le workflow Blocs';

/**
 * Messages d'erreur (vide si tout va bien). `fichiersPresents(fichier, ext)`
 * dit si static/blocs/<fichier>.<ext> existe (ext : 'svg' ou 'py').
 */
export function verifier(programmes, manifeste, commitEpingle, fichiersPresents) {
  const erreurs = [];
  for (const { sample, fichier, page, source, empreinte } of programmes) {
    const entree = manifeste[sample];
    if (!entree) {
      erreurs.push(`${sample} (${page}) : absent du manifeste, ${CONSEIL}`);
      continue;
    }
    if (entree.empreinte !== empreinte) {
      erreurs.push(
        `${sample} (${page}) : ${sample}/${source} a changé depuis la génération, ${CONSEIL}`,
      );
    }
    if (entree.interfaces !== commitEpingle) {
      erreurs.push(
        `${sample} (${page}) : interfaces ${entree.interfaces} ≠ commit épinglé par le sample ${commitEpingle}, ${CONSEIL}`,
      );
    }
    for (const ext of ['svg', 'py']) {
      if (!fichiersPresents(fichier, ext)) {
        erreurs.push(`${sample} (${page}) : static/blocs/${fichier}.${ext} manquant, ${CONSEIL}`);
      }
    }
  }
  return erreurs;
}

/**
 * Messages d'erreur des blocs isolés (vide si tout va bien).
 * `imagePresente(fichier)` dit si static/blocs/<fichier>.svg existe.
 */
export function verifierBlocsIsoles(blocs, manifeste, commitEpingle, imagePresente) {
  const erreurs = [];
  for (const { type, fichier, page } of blocs) {
    const nom = `<Bloc type="${type}"> (${page})`;
    const entree = manifeste[type];
    if (!entree) {
      erreurs.push(`${nom} : absent de static/blocs/blocs-isoles.json, ${CONSEIL}`);
      continue;
    }
    if (entree.interfaces !== commitEpingle) {
      erreurs.push(
        `${nom} : interfaces ${entree.interfaces} ≠ commit épinglé par le sample ${commitEpingle}, ${CONSEIL}`,
      );
    }
    if (!imagePresente(fichier)) {
      erreurs.push(`${nom} : static/blocs/${fichier}.svg manquant, ${CONSEIL}`);
    }
  }
  return erreurs;
}

/**
 * Contrôle d'un site (dossier contenant docs/, static/blocs/ et .external/) :
 * { programmes, blocs, erreurs }. Lève si un sample cité est introuvable dans
 * l'archive.
 */
export async function controlerSite(site) {
  const cheminManifeste = path.join(site, 'static/blocs/blocs.json');
  const cheminIsoles = path.join(site, 'static/blocs/blocs-isoles.json');
  const programmes = await extraireProgrammes(site);
  const blocs = extraireBlocsIsoles(site);
  const commit = programmes.length + blocs.length > 0 ? lireCommitInterfaces(site) : null;
  const lire = (chemin) =>
    fs.existsSync(chemin) ? JSON.parse(fs.readFileSync(chemin, 'utf-8')) : {};
  const present = (fichier, ext) =>
    fs.existsSync(path.join(site, 'static/blocs', `${fichier}.${ext}`));
  const erreurs = [
    ...verifier(programmes, lire(cheminManifeste), commit, present),
    ...verifierBlocsIsoles(blocs, lire(cheminIsoles), commit, (fichier) => present(fichier, 'svg')),
  ];
  return { programmes, blocs, erreurs };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const site = process.cwd();
  let resultat;
  try {
    resultat = await controlerSite(site);
  } catch (err) {
    console.error(`Blocs : ${err.message}`);
    process.exit(1);
  }
  const { programmes, blocs, erreurs } = resultat;
  if (erreurs.length > 0) {
    console.error(`Produits des blocs périmés :\n${erreurs.map((e) => `  - ${e}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`Blocs : ${programmes.length} sample(s) et ${blocs.length} bloc(s) isolé(s) à jour`);
}
