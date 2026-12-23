// What the completion, the help and the « Référence » tab ask about the API: the
// only module that knows the format of public/reference/api.json (put there by
// scripts/reference.mjs). `api` is this file, parsed. Pure: no DOM, no fetch.
//
// apiValide(donnees) -> boolean: ask it of the file fetched; the functions below
//   do not throw on a valid api.
// modules(api) -> [name]: the modules that a program can import: those of the cards
//   first, then those of MicroPython, then the drivers, the old boards last. The files of
//   the project (fichiers.mjs) before them all.
// moduleDe(api, nom) -> name | null: the module of the file that import nom gives: time for
//   utime, its old name, which is never offered. null when the file does not have it.
// sousModules(api, nom) -> [name]: the modules inside a package, 'const' for bme280: from
//   bme280.const import OSRS_X2. The functions below take 'bme280.const' as a module; the lists
//   of modules, and importables(), leave it out: only who reads a data sheet looks for it.
// modulesParUsage(api, nombres) -> [name]: the same for the completion: the files of the
//   project, steami, then the most used. nombres: { name: number of examples that import it }.
// importables(api) -> [{ module, nom, membre, place }]: the names that a program can import,
//   once each, and the modules themselves (nom and membre null). place: 0 those of the project
//   and of the cards,
//   1 the others of MicroPython and of the modules of the cards, 2 the drivers.
// apiSans(api, fichiers) -> api: without the modules that a file of the project hides,
//   random.py for example. The same object when there is none.
// membres(api, module, classe) -> [Membre]: every public name of a class, or of
//   the module itself when classe is null; [] when unknown. A missing name proves
//   no mistake of the student: the modules of MicroPython are not listed in full.
//   module null: the methods of a type of Python, 'str' or 'list' (python.mjs).
// membresDeClasse(classe) -> [Membre]: the same for a class that is in no module, in the format
//   of the file.
// typesDe(api, module, classe, nom) -> { parametres: { name: [form] }, retour: [form] }:
//   what a name takes and gives; nom: '__init__' for the creation of an object. Both are
//   empty when the file does not say it, as the files before the types. A form: 'int',
//   'list[str]', the name of a type of the file, or 'module.Class'.
// typeNomme(api, nom) -> { valeurs: [[code, module | null]], autres: [form] } | null: a type
//   of the file, such as ScreenColor: its values, and what else is taken.
// nomsDesTypes(api) -> [name].
// signature(nom, parametres) -> string: is_near(threshold_mm=100).
// morceaux(parametres) -> [{ texte, parametre }]: what a signature shows between its
//   parentheses, from the parametres of a Membre; parametre is null for a lone *.
// fichePour(module, classe, nom) -> { fiche, fonction } | null: the ids of the card that
//   describes a name; fonction: null for the class itself.
// chercher(q, fiches) -> [{ fiche, fonction }]: entries of phrases.mjs.
//
// Membre: {
//   nom,
//   appel: what to show: "on(color)", or the name alone when it is not called,
//   genre: 'classe' | 'objet' | 'fonction' | 'constante' in a module ('objet': an
//     object ready to use, such as Steami, whose members are asked by its name);
//     'methode' | 'propriete' | 'constante' in a class. After a class (Led.), only
//     its constants are useful; after an object (led.), everything is,
//   phrase: French sentence | null,
//   detail: more of it | null,
//   rang: what to offer first: 0 in the cards, 1 in the cards but avancee, or a
//     setting of a const module, 2 the others, 3 common to every class (begin,
//     is_available...), 4 the driver of a chip (Steami.bme280) or a register of its const module, 5 a chip that only the V1a and V1b
//     boards have,
//   place: its order for the same rang, the most useful first,
//   parametres: [{ nom, texte, obligatoire, nomme, multiple }]: texte as in
//     appel ("color=DARK", "*lines"); nomme: only as color=…; multiple: *lines. []
//     when it is not called,
// }
import { normaliser } from '../exemples/catalogue.mjs';
import { FICHES, PHRASES_COMMUNES } from './phrases.mjs';
import { MODULES, PYTHON } from './python.mjs';

// The format written by steamicc/micropython-steami-lib. A page stays open for
// hours, and may read the file of a later deployment.
export const FORMAT_API = 1;

const estTexte = (v) => typeof v === 'string';
const estTable = (v, valide) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(valide);
const estListe = (v, valide) => Array.isArray(v) && v.every(valide);
const estParametre = (p) => Array.isArray(p) && estTexte(p[0]) && (p[1] === null || estTexte(p[1]));
const sontParametres = (v) => estListe(v, estParametre);
// The types are optional: a file made before them has none.
const sontTypes = (v) =>
  v === undefined ||
  estTable(
    v,
    (t) =>
      estTable(t, () => true) &&
      estTable(t.parametres ?? {}, (formes) => estListe(formes, estTexte)) &&
      estListe(t.retour ?? [], estTexte),
  );
const estTypeNomme = (t) =>
  estTable(t, () => true) && estListe(t.valeurs, estParametre) && estListe(t.autres, estTexte);
const classeValide = (c) =>
  estTable(c, () => true) &&
  sontTypes(c.types) &&
  estTable(c.methodes, sontParametres) &&
  estListe(c.proprietes, estTexte) &&
  estListe(c.constantes, estTexte);
const moduleValide = (m) =>
  estTable(m, () => true) &&
  sontTypes(m.types) &&
  estTable(m.classes, (c) => classeValide(c) && sontParametres(c.init)) &&
  estTable(m.instances, classeValide) &&
  estTable(m.fonctions, sontParametres) &&
  estListe(m.constantes, estTexte) &&
  // Optional: all the names of a module of MicroPython.
  estListe(m.noms ?? [], estTexte);

export const apiValide = (donnees) =>
  donnees?.format === FORMAT_API &&
  estTexte(donnees.version) &&
  estTable(donnees.types ?? {}, estTypeNomme) &&
  estTable(donnees.modules, moduleValide) &&
  // Optional: a file made before them has none.
  estTable(donnees.sous_modules ?? {}, (m) => moduleValide(m) && estListe(m.choix ?? [], estTexte));

// A parameter of the file: [name, default, keyword only]. A null default means
// required; '...' unknown; a name such as _MAX_AGE_MS says nothing to a student.
function parametre([nom, defaut, nomme = false]) {
  const multiple = nom.startsWith('*');
  const valeur = defaut === '...' || defaut?.startsWith('_') ? '…' : defaut;
  return {
    nom: nom.replace(/^\*+/, ''),
    texte: defaut === null ? nom : `${nom}=${valeur}`,
    obligatoire: defaut === null && !multiple,
    nomme,
    multiple,
  };
}

export function morceaux(parametres) {
  const resultat = [];
  let etoile = false;
  for (const p of parametres) {
    if (p.nomme && !etoile) resultat.push({ texte: '*', parametre: null });
    etoile ||= p.nomme || p.multiple;
    resultat.push({ texte: p.texte, parametre: p });
  }
  return resultat;
}

export function signature(nom, parametres) {
  const textes = morceaux(parametres.map(parametre)).map((m) => m.texte);
  return `${nom}(${textes.join(', ')})`;
}

// The drivers: a student asks Led, not mcp23009e.
const PUCES_ANCIENNES = ['apds9960', 'ssd1327', 'wsen_hids', 'wsen_pads'];
const estPuce = (api, nom) =>
  Object.hasOwn(api.modules, nom) || PUCES_ANCIENNES.includes(nom) || /\d\d/.test(nom);

// Among the constants of a chip: how its driver talks to it, not what a program chooses.
const REGISTRE = /(^|_)(REG|MASK|SHIFT)(_|$)/;

const MODULES_DES_FICHES = [...new Set(FICHES.map((f) => f.module))];

export function modules(api) {
  const rang = (nom) => {
    if (api.modules[nom].source === 'projet') return -1;
    const place = MODULES_DES_FICHES.indexOf(nom);
    if (place >= 0) return place;
    if (api.modules[nom].source === 'micropython') return MODULES_DES_FICHES.length;
    return MODULES_DES_FICHES.length + (PUCES_ANCIENNES.includes(nom) ? 2 : 1);
  };
  return Object.keys(api.modules)
    .filter((nom) => !api.modules[nom].interne)
    .sort((a, b) => rang(a) - rang(b));
}

const lireModule = (api, nom) => propre(api.modules, nom) ?? propre(api.sous_modules, nom);

export const sousModules = (api, nom) =>
  Object.keys(api.sous_modules ?? {})
    .filter((sous) => sous.startsWith(`${nom}.`))
    .map((sous) => sous.slice(nom.length + 1));

export function moduleDe(api, nom) {
  if (lireModule(api, nom)) return nom;
  // Not a time.py of the project: utime is always the one of MicroPython.
  return nom === 'utime' && propre(api.modules, 'time')?.source === 'micropython' ? 'time' : null;
}

export function modulesParUsage(api, nombres = {}) {
  // A file of the project may have the name of a module: the examples do not count it.
  const rang = (nom) => {
    if (api.modules[nom].source === 'projet') return Infinity;
    if (nom === 'steami') return Number.MAX_VALUE;
    return Object.hasOwn(nombres, nom) ? nombres[nom] : 0;
  };
  // Infinity - Infinity is NaN: the order of modules().
  return modules(api).sort((a, b) => rang(b) - rang(a) || 0);
}

const importablesDe = new WeakMap(); // api -> the list

export function importables(api) {
  if (!importablesDe.has(api)) importablesDe.set(api, lireImportables(api));
  return importablesDe.get(api);
}

function lireImportables(api) {
  const trouves = [];
  for (const module of modules(api)) {
    const { source, parModule } = api.modules[module];
    const deMicroPython = source === 'micropython';
    const duProjet = source === 'projet';
    const desFiches = MODULES_DES_FICHES.includes(module);
    const reste = [duProjet, deMicroPython || desFiches, true].indexOf(true);
    trouves.push({ module, nom: null, membre: null, place: deMicroPython ? 0 : reste });
    if (parModule) continue;
    for (const membre of membres(api, module, null)) {
      // What a module of the library has for itself: registers, delays. Not steami.PAD_P24.
      const interne = source === 'lib' && module !== 'steami' && membre.rang > 1;
      if (interne && membre.genre === 'constante') continue;
      trouves.push({ module, nom: membre.nom, membre, place: membre.rang <= 1 ? 0 : reste });
    }
  }
  // A module before its member of the same name: time, random. Stable for the rest.
  trouves.sort((a, b) => a.place - b.place);
  const uniques = new Map();
  for (const t of trouves.filter((u) => u.nom === null)) uniques.set(t.module, t);
  for (const t of trouves) {
    if (t.nom !== null && !uniques.has(t.nom)) uniques.set(t.nom, t);
  }
  return [...uniques.values()].sort((a, b) => a.place - b.place);
}

export function apiSans(api, fichiers) {
  // /flash does not tell the case.
  const caches = new Set(fichiers.map((nom) => nom.toLowerCase()));
  const garder = (table) =>
    Object.entries(table).filter(([nom]) => !caches.has(`${nom.split('.')[0]}.py`));
  const gardes = garder(api.modules);
  if (gardes.length === Object.keys(api.modules).length) return api;
  return {
    ...api,
    modules: Object.fromEntries(gardes),
    sous_modules: Object.fromEntries(garder(api.sous_modules ?? {})),
  };
}

const cle = (module, classe, nom) => [module, classe ?? '', nom].join('/');

// The entries of the cards by the name they describe; a card describes its class.
const DECRITS = new Map();
for (const fiche of FICHES.filter((f) => f.module)) {
  if (fiche.classe) DECRITS.set(cle(fiche.module, null, fiche.classe), fiche);
  for (const f of fiche.fonctions) DECRITS.set(cle(fiche.module, fiche.classe, f.nom), f);
}
const PLACES = new Map([...DECRITS.values()].map((decrit, i) => [decrit, i]));

const LIEUX = new Map(
  FICHES.filter((f) => f.module).flatMap((fiche) => [
    ...(fiche.classe ? [[fiche, { fiche: fiche.id, fonction: null }]] : []),
    ...fiche.fonctions.map((f) => [f, { fiche: fiche.id, fonction: f.nom }]),
  ]),
);
export const fichePour = (module, classe, nom) =>
  LIEUX.get(DECRITS.get(cle(module, classe, nom))) ?? null;

// Not in the cards, which show them one by one: the usual order.
const COULEURS = ['RED', 'GREEN', 'BLUE'];

const propre = (objet, nom) => (objet && Object.hasOwn(objet, nom) ? objet[nom] : null);

const AUCUN = { parametres: {}, retour: [] };

export function typesDe(api, module, classe, nom) {
  const m = lireModule(api, module);
  let dans = m;
  if (module === null) dans = propre(PYTHON, classe);
  else if (classe !== null) dans = propre(m?.classes, classe) ?? propre(m?.instances, classe);
  const trouve = propre(dans?.types, nom);
  if (trouve) return { ...AUCUN, ...trouve };
  const forme = m?.source === 'micropython' && !classe && propre(propre(MODULES, module), nom);
  return forme ? { ...AUCUN, retour: [forme] } : AUCUN;
}

export const typeNomme = (api, nom) => propre(api.types, nom);
export const nomsDesTypes = (api) => Object.keys(api.types ?? {});

const listes = new WeakMap(); // api -> Map: the same members are asked many times.

export function membres(api, module, classe) {
  if (!listes.has(api)) listes.set(api, new Map());
  const connues = listes.get(api);
  const nom = `${module}/${classe}`;
  if (!connues.has(nom)) connues.set(nom, lireMembres(api, module, classe));
  return connues.get(nom);
}

export const membresDeClasse = (classe) =>
  lireMembres({ modules: { '': { classes: { '': classe } } } }, '', '');

const membresPython = (type) => {
  const { methodes = {}, phrases } = propre(PYTHON, type) ?? {};
  return Object.entries(methodes).map(([nom, parametres], place) => ({
    nom,
    appel: signature(nom, parametres),
    genre: 'methode',
    phrase: phrases[nom],
    detail: null,
    rang: phrases[nom] ? 0 : 2,
    place,
    parametres: parametres.map(parametre),
  }));
};

function lireMembres(api, module, classe) {
  if (module === null) return membresPython(classe);
  const m = lireModule(api, module);
  const estSousModule = Boolean(propre(api.sous_modules, module));
  // The settings that a program chooses, in their order: FILTER_OFF, FILTER_2, FILTER_4.
  const choix = classe === null ? (m?.choix ?? []) : [];
  // The shared object gives every driver by the name of its chip.
  const partage = classe !== null && !propre(m?.classes, classe);
  // Those of micropython.mjs come with their sentences.
  const phrases = classe === null ? m?.phrases : propre(m?.classes, classe)?.phrases;
  const decrire = (genre, nom, parametres, commune) => {
    const decrit = DECRITS.get(cle(module, classe, nom));
    let rang = commune ? 3 : 2;
    if (decrit) rang = decrit.avancee ? 1 : 0;
    else if (propre(phrases, nom)) rang = 1;
    else if (choix.includes(nom)) rang = 1;
    else if (estSousModule && REGISTRE.test(nom)) rang = 4;
    else if (partage && estPuce(api, nom)) rang = PUCES_ANCIENNES.includes(nom) ? 5 : 4;
    return {
      nom,
      appel: parametres ? signature(nom, parametres) : nom,
      genre,
      phrase: decrit?.phrase ?? commune ?? propre(phrases, nom),
      detail: decrit?.detail ?? null,
      rang,
      place: decrit ? PLACES.get(decrit) : (choix.length ? choix : COULEURS).indexOf(nom),
      parametres: (parametres ?? []).map(parametre),
    };
  };
  const liste = (genre, noms) => (noms ?? []).map((nom) => decrire(genre, nom));
  const appels = (genre, table, communes) =>
    Object.entries(table ?? {}).map(([nom, p]) => decrire(genre, nom, p, propre(communes, nom)));

  if (classe === null) {
    return [
      ...Object.entries(m?.classes ?? {}).map(([nom, c]) => decrire('classe', nom, c.init ?? [])),
      ...liste('objet', Object.keys(m?.instances ?? {})),
      ...appels('fonction', m?.fonctions),
      ...liste('constante', m?.constantes),
    ];
  }
  const c = propre(m?.classes, classe);
  // The methods of a shared object have other meanings: Steami.begin().
  const trouve = c ?? propre(m?.instances, classe);
  return [
    ...appels('methode', trouve?.methodes, c && propre(PHRASES_COMMUNES, module)),
    ...liste('propriete', trouve?.proprietes),
    ...liste('constante', trouve?.constantes),
  ];
}

const pourChercher = (texte) => normaliser(texte).replaceAll('’', "'");

// What a search reads of an entry, the closest to it first: itself, then its card
// and what it imports, then the sentence of the card, and the code of the basics,
// the only place that names print() or while.
function rangsDeRecherche(fiche, { nom, phrase, detail, extrait, imports = [] }) {
  const { variable, classe } = fiche;
  const appels = [variable, classe].filter(Boolean).map((devant) => `${devant}.${nom}`);
  return [
    [nom, ...appels, phrase, detail],
    [fiche.nom, classe, ...imports.map((i) => `${i.module}.${i.nom}`)],
    [fiche.phrase, fiche.module ? '' : extrait],
  ].map((textes) => pourChercher(textes.join('\n')));
}

// « allumer » is looked for, and the cards say « Allume »: the infinitive without its end.
function contientMot(meule, mot) {
  if (meule.includes(mot)) return true;
  const racine = mot.length >= 5 && (mot.match(/^(.+e)r$/) ?? mot.match(/^(.+)re$/))?.[1];
  return Boolean(racine) && meule.includes(racine);
}

// The entries that hold every word of q (case and accents ignored): first those
// that say them themselves, then those whose card, then whose sentence of the card
// or code says them too; in the order of the cards each time. Entries with
// avancee: true are given too. [] when q is empty.
export function chercher(q, fiches = FICHES) {
  const mots = pourChercher(q).replaceAll('()', '').split(/\s+/).filter(Boolean);
  if (mots.length === 0) return [];
  const trouves = [[], [], []];
  for (const fiche of fiches) {
    for (const fonction of fiche.fonctions) {
      let meule = '';
      const rang = rangsDeRecherche(fiche, fonction).findIndex((texte) => {
        meule += `\n${texte}`;
        return mots.every((mot) => contientMot(meule, mot));
      });
      if (rang >= 0) trouves[rang].push({ fiche, fonction });
    }
  }
  return trouves.flat();
}
