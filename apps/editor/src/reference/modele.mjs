// What the completion, the help and the « Référence » tab ask about the API: the
// only module that knows the format of public/reference/api.json (put there by
// scripts/reference.mjs). `api` is this file, parsed. Pure: no DOM, no fetch.
//
// modules(api) -> [name]: the modules that a program can import.
// membres(api, module, classe) -> [Membre]: every public name of a class, or of
//   the module itself when classe is null; [] when unknown. A missing name proves
//   no mistake of the student: the modules of MicroPython are not listed in full.
// signature(nom, parametres) -> string: is_near(threshold_mm=100).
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
//   parametres: [{ nom, texte, obligatoire, nomme, multiple }]: texte as in
//     appel ("color=DARK", "*lines"); nomme: only as color=…; multiple: *lines. []
//     when it is not called,
// }
import { normaliser } from '../exemples/catalogue.mjs';
import { FICHES, PHRASES_COMMUNES } from './phrases.mjs';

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

export function signature(nom, parametres) {
  const textes = [];
  let etoile = false;
  for (const p of parametres.map(parametre)) {
    if (p.nomme && !etoile) textes.push('*');
    etoile ||= p.nomme || p.multiple;
    textes.push(p.texte);
  }
  return `${nom}(${textes.join(', ')})`;
}

export const modules = (api) => Object.keys(api.modules);

const cle = (module, classe, nom) => [module, classe ?? '', nom].join('/');

// The entries of the cards by the name they describe; a card describes its class.
const DECRITS = new Map();
for (const fiche of FICHES.filter((f) => f.module)) {
  if (fiche.classe) DECRITS.set(cle(fiche.module, null, fiche.classe), fiche);
  for (const f of fiche.fonctions) DECRITS.set(cle(fiche.module, fiche.classe, f.nom), f);
}

const propre = (objet, nom) => (objet && Object.hasOwn(objet, nom) ? objet[nom] : null);

export function membres(api, module, classe) {
  const m = propre(api.modules, module);
  const decrire = (genre, nom, parametres, commune) => {
    const decrit = DECRITS.get(cle(module, classe, nom));
    return {
      nom,
      appel: parametres ? signature(nom, parametres) : nom,
      genre,
      phrase: decrit?.phrase ?? commune ?? null,
      detail: decrit?.detail ?? null,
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

// The entries that hold every word of q (case and accents ignored), in the order
// of the cards: first those that say them, then those of a card whose sentence
// says them. Entries with avancee: true are given too. [] when q is empty.
export function chercher(q, fiches = FICHES) {
  const mots = pourChercher(q).replaceAll('()', '').split(/\s+/).filter(Boolean);
  if (mots.length === 0) return [];
  const directs = [];
  const parFiche = [];
  for (const fiche of fiches) {
    for (const fonction of fiche.fonctions) {
      const { nom, phrase, detail } = fonction;
      const { variable, classe } = fiche;
      const noms = [fiche.nom, classe, `${variable}.${nom}`, `${classe}.${nom}`, nom];
      const meule = pourChercher([...noms, phrase, detail].join('\n'));
      const large = `${meule}\n${pourChercher(fiche.phrase)}`;
      if (mots.every((mot) => meule.includes(mot))) directs.push({ fiche, fonction });
      else if (mots.every((mot) => large.includes(mot))) parFiche.push({ fiche, fonction });
    }
  }
  return [...directs, ...parFiche];
}
