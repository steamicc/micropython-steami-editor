/**
 * Plugin remark : bouton « Essayer sur la carte » sous les blocs MicroPython
 * exécutables. Le bloc de code reste tel quel (coloré par le thème) ;
 * <EssayerMicroPython> est inséré juste après lui.
 *
 * À placer après remark-code-file, qui remplit les blocs `file=` et garde leur
 * chemin dans node.data.sourceFile.
 *
 * Blocs `python` concernés (marques du meta, retirées après lecture) :
 *
 *   ```python run                               → bouton
 *   ```python norun                             → jamais de bouton (l'emporte)
 *   ```python file=.external/micropython-steami-lib/lib/<driver>/examples/<nom>.py
 *                                               → bouton si aucun import ne vise
 *                                                 un driver marqué .not-frozen (sauf les
 *                                                 pilotes V1a/V1b, que le bouton installe)
 *   ```python file=.external/micropython-steami-sample/examples/<page>/<exemple>/main.py
 *                                               → bouton sauf `norun` ; les autres .py
 *                                                 du dossier sont les annexes (files=
 *                                                 interdit) ; refus au-delà de
 *                                                 SEUIL_RAM_OCTETS sur /ram
 *                                               → attribut exemple="<page>/<exemple>" : lien
 *                                                 « Ouvrir dans STeaMi Python » (pas avec `norun`,
 *                                                 qui n'a pas de composant)
 *                                               → attribut dependances='["jacdac"]' : les
 *                                                 bibliothèques déclarées par le package.json
 *                                                 du dossier (greffon/bibliotheques du paquet @steamicc/docusaurus-steami), que
 *                                                 le bouton installe ; refus si ce ne sont pas
 *                                                 celles que le programme importe
 *
 * Les autres blocs qui ont le bouton reçoivent l'attribut projet= : le même lien ouvre
 * le programme et ses annexes dans un nouveau projet, nommé d'après la section de la page
 * (greffon/projet-editeur.cjs) ; pas de lien si le programme est trop long.
 *
 *   ```python run confirm="Efface la flash"    → demande « Lancer quand même »
 *   ```python run files=.external/a.py,.external/b/c.py
 *                                               → fichiers déposés avant le lancement
 *
 *   ```python file=… simuler consigne="Tenir A."  → bouton « Simuler » : le programme dans la carte
 *                                               simulée, avec cette consigne (composant simuler).
 *                                               Attribut simulation= : la consigne, et ce dont le
 *                                               programme se sert, lu par l'outil de l'archive
 *                                               épinglée dans demo.json (prebuild).
 *                                               Demande un scénario dans e2e/scenarios.mjs
 *
 *   ```python file=… replie                  → le code est replié sous la barre de boutons :
 *                                               « Voir le programme (N lignes) » (attribut replie=N)
 *
 * id du composant : `<chemin de la page sous docs/>#<rang du bloc de code dans
 * la page, à partir de 1>`.
 *
 * Dans le wiki STeaMi, scripts/check-micropython-blocks.py applique les mêmes règles dans le CI.
 */
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { Buffer } = require('node:buffer');
const { resolveAllowedPath, PROGRAMME_SAMPLE } = require('./code-file.cjs');
const { encoderProjet } = require('../greffon/projet-editeur.cjs');
const {
  BIBLIOTHEQUES,
  dependancesDeclarees,
  PILOTES_V1AB,
} = require('../greffon/bibliotheques.cjs');
const {
  pourSimuler,
  refusSimuler,
  chargerLecture,
  direSimulation,
} = require('../greffon/simuler.cjs');

const NOM = 'remark-micropython-run';
const DOSSIER_LIB = '.external/micropython-steami-lib/lib';
const EXEMPLE_LIB = /^\.external\/micropython-steami-lib\/lib\/[^/]+\/examples\/[^/]+\.py$/;

/**
 * Place maximale prise sur le disque /ram par un programme du sample et ses
 * annexes, sans `norun` (voir placeSurRam). PROVISOIRE : valeur de départ
 * (24 ko), à ajuster après un essai sur la carte.
 */
const SEUIL_RAM_OCTETS = 24576;
const BLOC_RAM = 512;

// Identifiant d'un exemple du sample (`<page>/<exemple>`), tel que l'éditeur en
// ligne le connaît : minuscules, chiffres et tirets.
const ID_EXEMPLE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `<page>/<exemple>` d'un programme du sample ; erreur si l'identifiant est mal formé. */
function idExemple(source) {
  const id = source.split('/').slice(-3, -1).join('/');
  if (!ID_EXEMPLE.test(id)) {
    throw new Error(
      `[${NOM}] Identifiant d'exemple mal formé : ${id} (${source}). ` +
        'Attendu <page>/<exemple> en minuscules, chiffres et tirets : ' +
        "c'est l'identifiant de l'éditeur en ligne (?exemple=).",
    );
  }
  return id;
}

// Jetons du meta : clé=valeur (valeur entre guillemets possible) ou mot seul.
const JETON = /([A-Za-z_][\w-]*)=(?:"([^"]*)"|'([^']*)'|(\S+))|\S+/g;

/** Lit les marques du plugin dans le meta d'un bloc ; `reste` : les autres jetons. */
function lireMeta(meta) {
  const resultat = {
    run: false,
    norun: false,
    simuler: false,
    replie: false,
    confirm: undefined,
    consigne: undefined,
    files: undefined,
    reste: [],
  };
  for (const m of (meta || '').matchAll(JETON)) {
    const [jeton, cle] = m;
    const valeur = m[2] ?? m[3] ?? m[4];
    if (jeton === 'run') resultat.run = true;
    else if (jeton === 'norun') resultat.norun = true;
    else if (jeton === 'simuler') resultat.simuler = true;
    else if (jeton === 'replie') resultat.replie = true;
    else if (cle === 'confirm') resultat.confirm = valeur;
    else if (cle === 'consigne') resultat.consigne = valeur.trim();
    else if (cle === 'files') resultat.files = valeur.split(',').filter(Boolean);
    else resultat.reste.push(jeton);
  }
  return resultat;
}

/**
 * Retire les commentaires et le contenu des chaînes (y compris triples) d'un
 * code Python, pour ne pas prendre « from x import y » cité dans une docstring
 * pour un import.
 */
function sansChainesNiCommentaires(code) {
  let sortie = '';
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === '#') {
      while (i < code.length && code[i] !== '\n') i += 1;
    } else if (c === '"' || c === "'") {
      const triple = code.startsWith(c.repeat(3), i);
      const fin = triple ? c.repeat(3) : c;
      i += fin.length;
      while (i < code.length && !code.startsWith(fin, i)) {
        if (code[i] === '\\') i += 1;
        else if (!triple && code[i] === '\n') break;
        i += 1;
      }
      if (code.startsWith(fin, i)) i += fin.length;
      sortie += '""';
    } else {
      sortie += c;
      i += 1;
    }
  }
  return sortie;
}

/** Modules de premier niveau importés par un code Python (imports relatifs exclus). */
function modulesImportes(code) {
  // Une instruction logique par ligne : parenthèses et « \ » de fin de ligne joints.
  let texte = '';
  let profondeur = 0;
  const source = sansChainesNiCommentaires(code).replace(/\\\r?\n/g, ' ');
  for (const c of source) {
    if ('([{'.includes(c)) profondeur += 1;
    else if (')]}'.includes(c)) profondeur = Math.max(0, profondeur - 1);
    texte += c === '\n' && profondeur > 0 ? ' ' : c;
  }
  const modules = new Set();
  for (const instruction of texte.split(/[\n;]/)) {
    const ligne = instruction.trim();
    const depuis = ligne.match(/^from\s+([\w.]+)\s+import\b/);
    if (depuis) {
      if (!depuis[1].startsWith('.')) modules.add(depuis[1].split('.')[0]);
      continue;
    }
    const simple = ligne.match(/^import\s+(.+)$/);
    if (simple) {
      for (const partie of simple[1].split(',')) {
        const nom = partie.trim().match(/^([A-Za-z_]\w*)/);
        if (nom) modules.add(nom[1]);
      }
    }
  }
  return modules;
}

/**
 * Noms importables du driver lib/<driver>/ : paquets (dossier avec __init__.py)
 * et modules (.py hors manifest.py) ; à défaut (dossier vide ou absent), le nom
 * du dossier.
 */
function modulesDuDriver(racine, driver) {
  const dossier = path.join(racine, DOSSIER_LIB, driver);
  const noms = [];
  const entrees = fs.existsSync(dossier) ? fs.readdirSync(dossier, { withFileTypes: true }) : [];
  for (const entree of entrees) {
    if (entree.isDirectory() && fs.existsSync(path.join(dossier, entree.name, '__init__.py'))) {
      noms.push(entree.name);
    } else if (entree.isFile() && entree.name.endsWith('.py') && entree.name !== 'manifest.py') {
      noms.push(entree.name.slice(0, -3));
    }
  }
  return noms.length > 0 ? noms : [driver.replaceAll('-', '_')];
}

/**
 * Noms importables des drivers de la bibliothèque marqués .not-frozen, hors pilotes
 * V1a/V1b : le bouton les installe sur ces cartes (PILOTES_V1AB).
 */
function modulesNonGeles(racine) {
  const lib = path.join(racine, DOSSIER_LIB);
  const modules = new Set();
  for (const driver of fs.readdirSync(lib, { withFileTypes: true })) {
    if (!driver.isDirectory()) continue;
    if (!fs.existsSync(path.join(lib, driver.name, '.not-frozen'))) continue;
    if (PILOTES_V1AB.some((p) => p.dossier === driver.name)) continue;
    modulesDuDriver(racine, driver.name).forEach((nom) => modules.add(nom));
  }
  return modules;
}

function lireFichiersAnnexes(chemins, racine) {
  const vus = new Set();
  return chemins.map((chemin) => {
    const absolu = resolveAllowedPath(chemin, racine, NOM);
    const nom = path.basename(absolu);
    if (vus.has(nom)) {
      throw new Error(
        `[${NOM}] Deux fichiers annexes s'appellent ${nom} (files=${chemins.join(',')})`,
      );
    }
    vus.add(nom);
    try {
      return { nom, contenu: fs.readFileSync(absolu, 'utf-8') };
    } catch {
      throw new Error(
        `[${NOM}] Fichier annexe introuvable : ${chemin}. Lancer "npm run prebuild".`,
      );
    }
  });
}

// Ni le programme lui-même, ni sa variante pour les blocs de Vittascience
// (main-vittascience.py, lue par outils/blocs/extraire.mjs du paquet) : pas des annexes.
const PAS_ANNEXES = new Set(['main.py', 'main-vittascience.py']);

/**
 * Annexes automatiques d'un programme du sample : les autres .py de son
 * dossier, triés par nom (main.py et main-vittascience.py exclus), jointes
 * comme avec `run files=`.
 */
function annexesDuSample(source, racine) {
  const dossier = resolveAllowedPath(path.posix.dirname(source), racine, NOM);
  let entrees;
  try {
    entrees = fs.readdirSync(dossier, { withFileTypes: true });
  } catch {
    throw new Error(
      `[${NOM}] Dossier du programme introuvable : ${source}. Lancer "npm run prebuild".`,
    );
  }
  return entrees
    .filter((e) => e.isFile() && e.name.endsWith('.py') && !PAS_ANNEXES.has(e.name))
    .map((e) => e.name)
    .sort()
    .map((nom) => ({ nom, contenu: fs.readFileSync(path.join(dossier, nom), 'utf-8') }));
}

/**
 * Bibliothèques à installer pour un programme du sample : celles que déclare le
 * package.json de son dossier. Erreur si ce ne sont pas celles que le programme
 * ou ses annexes importent (un module fourni par une annexe ne compte pas).
 */
function dependancesDuSample(source, code, annexes, racine, parPrefixe = false) {
  const paquet = path.posix.join(path.posix.dirname(source), 'package.json');
  const absolu = resolveAllowedPath(paquet, racine, NOM);
  const declarees = fs.existsSync(absolu)
    ? dependancesDeclarees(fs.readFileSync(absolu, 'utf-8'), `[${NOM}] ${paquet}`)
    : [];
  const importes = new Set(
    [code, ...annexes.map((a) => a.contenu)].flatMap((c) => [...modulesImportes(c)]),
  );
  annexes.forEach((a) => importes.delete(a.nom.slice(0, -3)));
  for (const nom of BIBLIOTHEQUES) {
    // Un site dont le prebuild ne récupère pas micropython-steami-lib reconnaît aussi les modules
    // de la bibliothèque (jacdac_slider…) à leur préfixe : option `modulesParPrefixe`.
    const importee =
      modulesDuDriver(racine, nom).some((m) => importes.has(m)) ||
      (parPrefixe && [...importes].some((m) => m.startsWith(`${nom}_`)));
    if (importee && !declarees.includes(nom)) {
      throw new Error(
        `[${NOM}] ${source} importe la bibliothèque ${nom} sans la déclarer dans ${paquet} : ` +
          'corriger le programme dans micropython-steami-sample, ou ajouter `norun` au bloc.',
      );
    }
    if (!importee && declarees.includes(nom)) {
      throw new Error(
        `[${NOM}] ${paquet} déclare la bibliothèque ${nom}, que le programme n'importe pas : ` +
          'corriger le programme dans micropython-steami-sample, ou ajouter `norun` au bloc.',
      );
    }
  }
  return declarees;
}

/** Place prise sur /ram : chaque fichier occupe un nombre entier de blocs de 512 octets. */
function placeSurRam(code, annexes) {
  return [code, ...annexes.map((a) => a.contenu)].reduce(
    (total, texte) => total + Math.ceil(Buffer.byteLength(texte, 'utf-8') / BLOC_RAM) * BLOC_RAM,
    0,
  );
}

function cheminPage(file, racine) {
  if (!file.path) return 'page';
  const docs = path.join(racine, 'docs');
  const relatif = path.relative(docs, file.path);
  const base = relatif.startsWith('..') ? path.relative(racine, file.path) : relatif;
  return base.split(path.sep).join('/');
}

/** Texte d'un titre, sans son identifiant `{#...}`. */
function texteTitre(noeud) {
  const texte = (n) => n.value ?? (n.children ?? []).map(texte).join('');
  return texte(noeud)
    .replace(/\{#[^}]*\}\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Un bloc du sous-arbre porte `simuler` ou sa consigne. */
function aSimuler(noeud) {
  if (noeud.type === 'code') return noeud.lang === 'python' && pourSimuler(lireMeta(noeud.meta));
  return (noeud.children ?? []).some(aSimuler);
}

function attribut(name, value) {
  return { type: 'mdxJsxAttribute', name, value };
}

/**
 * Option `modulesParPrefixe`, pour un site dont le prebuild ne récupère pas micropython-steami-lib :
 * un module importé `<bibliothèque>_…` compte pour cette bibliothèque.
 */
function remarkMicropythonRun({ modulesParPrefixe = false } = {}) {
  return (tree, file) => {
    const racine = file.cwd || process.cwd();
    const page = cheminPage(file, racine);
    let rang = 0;
    let nonGeles;
    let section = '';
    let lireProgramme;

    const traiter = (noeud) => {
      rang += 1;
      if (noeud.lang !== 'python') return null;
      const meta = lireMeta(noeud.meta);
      const source = noeud.data?.sourceFile;
      const exempleLib = typeof source === 'string' && EXEMPLE_LIB.test(source);
      const programmeSample = typeof source === 'string' && PROGRAMME_SAMPLE.test(source);
      if (meta.reste.length > 0) noeud.meta = meta.reste.join(' ');
      else delete noeud.meta;

      if (programmeSample && meta.files) {
        throw new Error(
          `[${NOM}] files= est interdit sur un programme du sample (${source}) : ` +
            'les autres .py de son dossier sont joints automatiquement.',
        );
      }
      const refuser = (raison) => {
        throw new Error(`[${NOM}] ${page}, bloc de code ${rang} : ${raison}`);
      };
      const refus = refusSimuler(meta, { avecBarre: programmeSample });
      if (refus) refuser(refus);
      if (meta.replie && meta.norun) refuser('`replie` demande la barre de boutons, pas `norun`');
      if (meta.norun) return null;
      if (!meta.run && !programmeSample) {
        if (!exempleLib) return null;
        nonGeles = nonGeles || modulesNonGeles(racine);
        const imports = modulesImportes(noeud.value);
        if ([...imports].some((m) => nonGeles.has(m))) return null;
      }

      const attributs = [attribut('id', `${page}#${rang}`), attribut('code', noeud.value)];
      let fichiers = [];
      let dependances = [];
      if (programmeSample) {
        fichiers = annexesDuSample(source, racine);
        const place = placeSurRam(noeud.value, fichiers);
        if (place > SEUIL_RAM_OCTETS) {
          throw new Error(
            `[${NOM}] ${source} prendrait ${place} octets sur /ram (${fichiers.length} annexe(s), ` +
              `blocs de ${BLOC_RAM} octets), au-delà de ${SEUIL_RAM_OCTETS} : ` +
              'ajouter `norun` au bloc (pas de bouton « Essayer »).',
          );
        }
        dependances = dependancesDuSample(source, noeud.value, fichiers, racine, modulesParPrefixe);
      } else if (meta.files && meta.files.length > 0) {
        fichiers = lireFichiersAnnexes(meta.files, racine);
      }
      if (programmeSample) {
        attributs.push(attribut('exemple', idExemple(source)));
      } else {
        const nom = section || path.basename(page, path.extname(page));
        const projet = encoderProjet(nom, noeud.value, fichiers);
        if (projet) attributs.push(attribut('projet', projet));
      }
      if (fichiers.length > 0) attributs.push(attribut('fichiers', JSON.stringify(fichiers)));
      if (dependances.length > 0) {
        attributs.push(attribut('dependances', JSON.stringify(dependances)));
      }
      if (meta.replie) {
        attributs.push(attribut('replie', String(noeud.value.trimEnd().split('\n').length)));
      }
      if (meta.confirm) attributs.push(attribut('confirmation', meta.confirm));
      if (meta.simuler) {
        const { consigne } = meta;
        const texte = direSimulation({ consigne, code: noeud.value, fichiers, lireProgramme });
        attributs.push(attribut('simulation', texte));
      }
      return {
        type: 'mdxJsxFlowElement',
        name: 'EssayerMicroPython',
        attributes: attributs,
        children: [],
      };
    };

    const parcourir = (parent) => {
      if (!parent.children) return;
      for (let i = 0; i < parent.children.length; i += 1) {
        const enfant = parent.children[i];
        if (enfant.type === 'heading') section = texteTitre(enfant);
        if (enfant.type === 'code') {
          const composant = traiter(enfant);
          if (composant) {
            parent.children.splice(i + 1, 0, composant);
            i += 1;
          }
        } else {
          parcourir(enfant);
        }
      }
    };
    if (!aSimuler(tree)) return parcourir(tree);
    return chargerLecture(racine).then((outil) => {
      lireProgramme = outil;
      parcourir(tree);
    });
  };
}

module.exports = remarkMicropythonRun;
module.exports.lireMeta = lireMeta;
module.exports.modulesImportes = modulesImportes;
module.exports.modulesNonGeles = modulesNonGeles;
module.exports.idExemple = idExemple;
module.exports.placeSurRam = placeSurRam;
module.exports.SEUIL_RAM_OCTETS = SEUIL_RAM_OCTETS;
