// Manifeste des blocs (static/blocs/blocs.json) et fichiers publiés
// static/blocs/<page>__<exemple>.py (code régénéré par Vittascience) et
// <page>__<exemple>.svg (image des blocs).
//
// Le manifeste associe à chaque sample cité par <Blocs sample="<page>/<exemple>">
// la première page Blocs qui le cite, le fichier lu dans le sample
// (main-vittascience.py ou main.py), l'empreinte (sha256) de son code sans
// docstring et le commit de steamicc/interfaces qui a produit ses fichiers :
//   { "<page>/<exemple>": { "page": "...", "source": "main.py",
//                           "empreinte": "<sha256>", "interfaces": "<commit>" } }
//
// Usage (appelé par generer.sh), en deux temps :
//   node node_modules/@steamicc/docusaurus-steami/src/outils/blocs/manifeste.mjs trier <dossier-de-travail> <commit-interfaces>
//     retire de <dossier-de-travail>/programmes/ les programmes inchangés (même
//     empreinte, même commit d'interfaces, fichiers présents) : ni conversion
//     ni rendu pour eux, leurs fichiers restent tels quels ;
//   node node_modules/@steamicc/docusaurus-steami/src/outils/blocs/manifeste.mjs maj <dossier-de-travail> <commit-interfaces>
//     lit rapport.json (rapport de py2vitta.py), vitta/<fichier>_vitta.py
//     (projets Vittascience) et svg/<fichier>.svg (rendus), puis écrit
//     static/blocs/ et blocs-echecs.md (liste des échecs pour le corps de PR).
//
// Blocs isolés (<Bloc type="…" />, relevés dans toutes les pages de docs/) :
// manifeste séparé static/blocs/blocs-isoles.json, image bloc__<type>.svg :
//   { "<type>": { "interfaces": "<commit>", "texte": "<texte lu dans le SVG>",
//                 "page": "<première page qui cite>" } }
// `trier` écrit dans <dossier-de-travail>/blocs-isoles.txt les types à rendre
// (un par ligne ; un bloc inchangé, même commit d'interfaces et image présente,
// n'y figure pas) ; `maj` lit svg/bloc__<type>.svg et svg/echecs-blocs.json
// (rendus et échecs de rendre-blocs.mjs).
//
// `maj` sort avec le code 1 si tous les programmes et blocs isolés cités (au
// moins un) sont en échec : c'est alors l'outillage qui est en panne
// (navigateur, py2vitta…). Dans GitHub Actions, chaque échec est aussi
// signalé par un ::warning::.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extraireBlocsIsoles, extraireProgrammes } from './extraire.mjs';

const { fichierBlocs, SAMPLE_VALIDE, fichierBloc, TYPE_VALIDE } = createRequire(import.meta.url)(
  '../../greffon/blocs.cjs',
);

const MANIFESTE = 'static/blocs/blocs.json';
const MANIFESTE_ISOLES = 'static/blocs/blocs-isoles.json';
const A_RENDRE = 'blocs-isoles.txt';
const DOSSIER_BLOCS = 'static/blocs';
const ECHECS = 'blocs-echecs.md';

/** Raison de l'échec d'une entrée du rapport de py2vitta, ou null si elle a réussi. */
function raisonEchec(entree) {
  if (!entree) return 'absent du rapport de py2vitta';
  if (entree.error) return entree.error;
  if (entree.generic?.length) return `blocs génériques : ${entree.generic.join(' ; ')}`;
  // Équivalent : seule l'écriture change (`a <= x <= b`, constantes…), pas ce que fait le programme.
  if (entree.equal !== true && entree.equivalent !== true) {
    return 'code régénéré différent du code du sample';
  }
  return null;
}

const trier = (objet) =>
  Object.fromEntries(
    Object.keys(objet)
      .sort()
      .map((cle) => [cle, objet[cle]]),
  );

/**
 * Samples inchangés depuis le manifeste `ancien` : même empreinte, même commit
 * d'interfaces, et `fichiersPresents(fichier)` vrai (<fichier>.py et
 * <fichier>.svg publiés). Ils ne sont ni reconvertis ni rendus.
 */
export function programmesInchanges(ancien, programmes, commit, fichiersPresents) {
  return new Set(
    programmes
      .filter(
        ({ sample, fichier, empreinte }) =>
          ancien[sample]?.empreinte === empreinte &&
          ancien[sample]?.interfaces === commit &&
          fichiersPresents(fichier),
      )
      .map(({ sample }) => sample),
  );
}

/**
 * Nouveau manifeste à partir de l'ancien, des programmes extraits du wiki et du
 * rapport de py2vitta (entrées reconnues au nom de fichier `<fichier>.py`).
 * Un sample de `inchanges` (voir programmesInchanges) garde son entrée sans
 * passer par le rapport. Un programme en échec garde son ancienne entrée (s'il
 * en avait une) et est listé dans `echecs` ; une entrée dont le sample n'est
 * plus cité est retirée. Les clés du manifeste sont triées.
 */
export function majManifeste(ancien, programmes, rapport, commit, inchanges = new Set()) {
  const parFichier = new Map(rapport.map((e) => [path.basename(e.input, '.py'), e]));
  const manifeste = {};
  const echecs = [];
  for (const { sample, fichier, page, source, empreinte } of programmes) {
    const raison = inchanges.has(sample) ? null : raisonEchec(parFichier.get(fichier));
    if (raison === null) {
      manifeste[sample] = { page, source, empreinte, interfaces: commit };
    } else {
      echecs.push({ sample, raison });
      if (ancien[sample]) manifeste[sample] = ancien[sample];
    }
  }
  echecs.sort((a, b) => a.sample.localeCompare(b.sample));
  return { manifeste: trier(manifeste), echecs };
}

/** JSON du manifeste : clés triées, indentation de 2 espaces, fin de ligne finale. */
export function serialiserManifeste(manifeste) {
  return `${JSON.stringify(trier(manifeste), null, 2)}\n`;
}

/** Code d'un projet Vittascience (sortie de py2vitta) sans sa docstring d'en-tête. */
export function codeRegenere(projet) {
  const fin = projet.startsWith('"""\n') ? projet.indexOf('\n"""\n', 3) : -1;
  if (fin < 0) throw new Error('en-tête """…""" du projet Vittascience introuvable');
  return `${projet
    .slice(fin + 5)
    .replace(/^\n+/, '')
    .replace(/\n*$/, '')}\n`;
}

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decoderEntites(texte) {
  return texte.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, nom) => {
    if (nom[0] === '#') {
      const code =
        nom[1] === 'x' || nom[1] === 'X' ? parseInt(nom.slice(2), 16) : Number(nom.slice(1));
      return String.fromCodePoint(code);
    }
    return ENTITES[nom] ?? m;
  });
}

/**
 * Texte d'un bloc lu dans son SVG (texte alternatif de l'image) : les <text>
 * dans l'ordre de lecture, ligne par ligne de haut en bas puis de gauche à
 * droite. La position de chaque texte cumule les translate() des groupes
 * englobants et ses attributs x et y ; deux textes à moins de 8 px de hauteur
 * l'un de l'autre sont sur la même ligne. Entités décodées, espaces normalisés.
 */
export function texteDuSvg(svg) {
  const pile = [];
  const textes = [];
  const balise = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let courant = null;
  const decalage = () => pile.reduce((s, d) => ({ x: s.x + d.x, y: s.y + d.y }), { x: 0, y: 0 });
  const nombre = (attributs, nom) => {
    const m = new RegExp(`\\s${nom}="(-?[\\d.]+)"`).exec(attributs);
    return m ? Number(m[1]) : 0;
  };
  for (const [, fermante, nom, attributs = '', autoFermante, contenu] of svg.matchAll(balise)) {
    if (contenu !== undefined) {
      if (courant) courant.texte += contenu;
      continue;
    }
    if (nom === 'g') {
      if (fermante) pile.pop();
      else if (!autoFermante) {
        const t = /\stransform="translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)"/.exec(attributs);
        pile.push(t ? { x: Number(t[1]), y: Number(t[2]) } : { x: 0, y: 0 });
      }
    } else if (nom === 'text') {
      if (fermante) {
        if (courant) textes.push(courant);
        courant = null;
      } else if (!autoFermante) {
        const d = decalage();
        courant = { x: d.x + nombre(attributs, 'x'), y: d.y + nombre(attributs, 'y'), texte: '' };
      }
    }
  }
  textes.sort((a, b) => a.y - b.y || a.x - b.x);
  const lignes = [];
  for (const t of textes) {
    const ligne = lignes.at(-1);
    if (ligne && t.y - ligne[0].y < 8) ligne.push(t);
    else lignes.push([t]);
  }
  return lignes
    .flatMap((ligne) => ligne.sort((a, b) => a.x - b.x))
    .map((t) => decoderEntites(t.texte))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Types des blocs isolés inchangés depuis le manifeste `ancien` : même commit
 * d'interfaces et `imagePresente(fichier)` vrai. Ils ne sont pas rendus.
 */
export function blocsIsolesInchanges(ancien, blocs, commit, imagePresente) {
  return new Set(
    blocs
      .filter(({ type, fichier }) => ancien[type]?.interfaces === commit && imagePresente(fichier))
      .map(({ type }) => type),
  );
}

/**
 * Nouveau manifeste des blocs isolés. `rendus` associe à un type rendu son SVG
 * ({ svg }) ou la raison de son échec ({ raison }) ; un type absent de `rendus`
 * et de `inchanges` est en échec (rendu manquant). Un bloc inchangé garde son
 * texte et son commit ; un bloc en échec garde son ancienne entrée (s'il en
 * avait une) et est listé dans `echecs` ; un type qui n'est plus cité est
 * retiré. La page est toujours la première page qui cite le bloc.
 */
export function majBlocsIsoles(ancien, blocs, rendus, commit, inchanges = new Set()) {
  const manifeste = {};
  const echecs = [];
  for (const { type, page } of blocs) {
    const rendu = rendus.get(type);
    if (inchanges.has(type)) {
      manifeste[type] = { interfaces: commit, texte: ancien[type].texte, page };
    } else if (rendu?.svg !== undefined) {
      manifeste[type] = { interfaces: commit, texte: texteDuSvg(rendu.svg), page };
    } else {
      echecs.push({ type, raison: rendu?.raison ?? 'rendu SVG impossible (rendre-blocs.mjs)' });
      if (ancien[type]) manifeste[type] = ancien[type];
    }
  }
  echecs.sort((a, b) => a.type.localeCompare(b.type));
  return { manifeste: trier(manifeste), echecs };
}

function lireJson(chemin, defaut) {
  return fs.existsSync(chemin) ? JSON.parse(fs.readFileSync(chemin, 'utf-8')) : defaut;
}

function texteEchecs(echecs, programmes, echecsIsoles = [], blocs = []) {
  let texte;
  if (echecs.length === 0) texte = 'Aucun programme en échec.\n';
  else {
    const pages = new Map(programmes.map((p) => [p.sample, p.page]));
    const lignes = echecs.map(
      ({ sample, raison }) =>
        `- \`${sample}\` (\`${pages.get(sample)}\`) : ${raison.replace(/\s+/g, ' ')}`,
    );
    texte =
      'Programmes en échec (ancienne version gardée s’il y en avait une) :\n\n' +
      `${lignes.join('\n')}\n`;
  }
  if (echecsIsoles.length > 0) {
    const pages = new Map(blocs.map((b) => [b.type, b.page]));
    const lignes = echecsIsoles.map(
      ({ type, raison }) =>
        `- \`${type}\` (\`${pages.get(type)}\`) : ${raison.replace(/\s+/g, ' ')}`,
    );
    texte +=
      '\nBlocs isolés (`<Bloc type>`) en échec (ancienne image gardée s’il y en avait une) :\n\n' +
      `${lignes.join('\n')}\n`;
  } else if (blocs.length > 0) {
    texte += '\nAucun bloc isolé en échec.\n';
  }
  return texte;
}

async function principal(action, travail, commit) {
  const site = process.cwd();
  const programmes = await extraireProgrammes(site);
  const cheminManifeste = path.join(site, MANIFESTE);
  const ancien = lireJson(cheminManifeste, {});
  const dossier = path.join(site, DOSSIER_BLOCS);
  const inchanges = programmesInchanges(ancien, programmes, commit, (fichier) =>
    ['py', 'svg'].every((ext) => fs.existsSync(path.join(dossier, `${fichier}.${ext}`))),
  );
  const blocs = extraireBlocsIsoles(site);
  const cheminIsoles = path.join(site, MANIFESTE_ISOLES);
  const ancienIsoles = lireJson(cheminIsoles, {});
  const isolesInchanges = blocsIsolesInchanges(ancienIsoles, blocs, commit, (fichier) =>
    fs.existsSync(path.join(dossier, `${fichier}.svg`)),
  );

  if (action === 'trier') {
    for (const sample of inchanges) {
      fs.rmSync(path.join(travail, 'programmes', `${fichierBlocs(sample)}.py`));
    }
    const aRendre = blocs.filter(({ type }) => !isolesInchanges.has(type)).map(({ type }) => type);
    fs.writeFileSync(path.join(travail, A_RENDRE), aRendre.map((type) => `${type}\n`).join(''));
    console.log(`${inchanges.size} programme(s) inchangé(s) : ni conversion ni rendu`);
    console.log(`${isolesInchanges.size} bloc(s) isolé(s) inchangé(s) : pas de rendu`);
    return;
  }

  const rapport = lireJson(path.join(travail, 'rapport.json'), []);
  // Un rendu SVG manquant fait échouer le programme comme une conversion ratée.
  for (const entree of rapport) {
    const fichier = path.basename(entree.input, '.py');
    if (
      raisonEchec(entree) === null &&
      !fs.existsSync(path.join(travail, 'svg', `${fichier}.svg`))
    ) {
      entree.error = 'rendu SVG impossible (render-blocks.mjs)';
    }
  }
  const { manifeste, echecs } = majManifeste(ancien, programmes, rapport, commit, inchanges);

  fs.mkdirSync(dossier, { recursive: true });
  const enEchec = new Set(echecs.map((e) => e.sample));
  for (const { sample, fichier } of programmes) {
    if (enEchec.has(sample) || inchanges.has(sample)) continue;
    const projet = fs.readFileSync(path.join(travail, 'vitta', `${fichier}_vitta.py`), 'utf-8');
    fs.writeFileSync(path.join(dossier, `${fichier}.py`), codeRegenere(projet));
    fs.copyFileSync(
      path.join(travail, 'svg', `${fichier}.svg`),
      path.join(dossier, `${fichier}.svg`),
    );
  }
  // Sample qui n'est plus cité : ses fichiers partent avec son entrée.
  // Clé hors <page>/<exemple> (manifeste modifié à la main) : aucun fichier touché.
  for (const sample of Object.keys(ancien)) {
    if (sample in manifeste || !SAMPLE_VALIDE.test(sample)) continue;
    for (const ext of ['py', 'svg']) {
      fs.rmSync(path.join(dossier, `${fichierBlocs(sample)}.${ext}`), { force: true });
    }
  }
  fs.writeFileSync(cheminManifeste, serialiserManifeste(manifeste));

  // Blocs isolés : rendus de rendre-blocs.mjs (images et raisons des échecs).
  const raisons = lireJson(path.join(travail, 'svg', 'echecs-blocs.json'), {});
  const rendus = new Map();
  for (const { type, fichier } of blocs) {
    const svg = path.join(travail, 'svg', `${fichier}.svg`);
    if (fs.existsSync(svg)) rendus.set(type, { svg: fs.readFileSync(svg, 'utf-8') });
    else if (raisons[type]) rendus.set(type, { raison: raisons[type] });
  }
  const { manifeste: isoles, echecs: echecsIsoles } = majBlocsIsoles(
    ancienIsoles,
    blocs,
    rendus,
    commit,
    isolesInchanges,
  );
  const isolesEnEchec = new Set(echecsIsoles.map((e) => e.type));
  for (const { type, fichier } of blocs) {
    if (isolesEnEchec.has(type) || isolesInchanges.has(type)) continue;
    fs.copyFileSync(
      path.join(travail, 'svg', `${fichier}.svg`),
      path.join(dossier, `${fichier}.svg`),
    );
  }
  // Bloc qui n'est plus cité : son image part avec son entrée.
  for (const type of Object.keys(ancienIsoles)) {
    if (type in isoles || !TYPE_VALIDE.test(type)) continue;
    fs.rmSync(path.join(dossier, `${fichierBloc(type)}.svg`), { force: true });
  }
  if (blocs.length > 0 || fs.existsSync(cheminIsoles)) {
    fs.writeFileSync(cheminIsoles, serialiserManifeste(isoles));
  }
  fs.writeFileSync(path.join(site, ECHECS), texteEchecs(echecs, programmes, echecsIsoles, blocs));

  console.log(
    `${programmes.length} programme(s) : ${inchanges.size} inchangé(s), ` +
      `${programmes.length - inchanges.size - echecs.length} régénéré(s), ${echecs.length} en échec`,
  );
  console.log(
    `${blocs.length} bloc(s) isolé(s) : ${isolesInchanges.size} inchangé(s), ` +
      `${blocs.length - isolesInchanges.size - echecsIsoles.length} rendu(s), ${echecsIsoles.length} en échec`,
  );
  const actions = process.env.GITHUB_ACTIONS === 'true';
  for (const { nom, raison } of [
    ...echecs.map((e) => ({ nom: e.sample, raison: e.raison })),
    ...echecsIsoles.map((e) => ({ nom: `<Bloc type="${e.type}">`, raison: e.raison })),
  ]) {
    const ligne = `échec ${nom} : ${raison.replace(/\s+/g, ' ')}`;
    console.log(actions ? `::warning::Blocs : ${ligne}` : `  ${ligne}`);
  }
  const cites = programmes.length + blocs.length;
  if (cites > 0 && echecs.length + echecsIsoles.length === cites) {
    console.error(
      'Erreur : tous les programmes et blocs isolés cités sont en échec, outillage en panne ? (voir blocs-echecs.md)',
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, travail, commit] = process.argv.slice(2);
  if (!['trier', 'maj'].includes(action) || !travail || !commit) {
    console.error(
      'Usage : node node_modules/@steamicc/docusaurus-steami/src/outils/blocs/manifeste.mjs trier|maj <dossier-de-travail> <commit-interfaces>',
    );
    process.exit(2);
  }
  await principal(action, travail, commit);
}
