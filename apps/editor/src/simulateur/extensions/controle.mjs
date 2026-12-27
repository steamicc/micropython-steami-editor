// What comes out of the room of an extension (piece.js) is not trusted: its code may send
// anything to the page. Here only: each message is read again field by field, its texts, its
// numbers and its sizes are bounded, and an extension that sends too much is refused. What
// passes is plain data, that React shows as text.
//
// What a connection of the device is asked for is read again by the connection itself
// (branchements/), with the same functions.
//
// A refusal is an error (Refus) whose message is for the author of the extension, in French.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';

const T = TEXTES.simulateurExtensions;

// ligne: when it is not that of the whole message.
export class Refus extends Error {}

// An extension that sends more than this is stopped: at once for RAFALE messages, then
// PAR_SECONDE.
export const RAFALE = 300;
export const PAR_SECONDE = 100;

export const CODE_MAX = 256 * 1024; // bytes
// The versions of the interface that the harness runs (VERSIONS of harnais.js).
export const VERSIONS_INTERFACE = Object.freeze([1, 2, 3]);
// The names of the connections that the editor has (branchements/), those of appareils.mjs.
export const BRANCHEMENTS_CONNUS = Object.freeze(['radio', 'jacdac']);
// Those of an extension that does not say them: one of the interface 1.
export const BRANCHEMENTS_DEFAUT = Object.freeze(['radio']);
export const NOM_MAX = 40;
const LIBELLE_MAX = 80;
const TEXTE_MAX = 500;
const CONTROLES_MAX = 40;
const PROFONDEUR_MAX = 3;
const UTILES_MAX = 20;
const BRANCHEMENTS_MAX = 10;
const CHOIX_MAX = 50; // the options of a list
const LEDS_MAX = { bande: 300, anneau: 24 }; // by their shape
const OCTETS_LEDS_MAX = 3 * LEDS_MAX.bande;

// An object is never turned into a text: it may hold a toString() of its own.
export function montrer(valeur) {
  if (typeof valeur === 'object' && valeur !== null) return 'un objet';
  const texte = typeof valeur === 'string' ? `« ${valeur} »` : String(valeur);
  return texte.length > 40 ? `${texte.slice(0, 40)}…` : texte;
}
export const connu = (table, nom) => typeof nom === 'string' && Object.hasOwn(table, nom);

// A counter that empties with the time. maintenant(): ms. Gives a function that throws
// for one message too many.
export function creerDebit(maintenant = () => performance.now()) {
  let reste = RAFALE;
  let avant = maintenant();
  return () => {
    const t = maintenant();
    reste = Math.min(RAFALE, reste + ((t - avant) * PAR_SECONDE) / 1000);
    avant = t;
    reste -= 1;
    if (reste < 0) {
      throw new Refus(`trop de messages : ${PAR_SECONDE} par seconde au plus`);
    }
  };
}

export const absent = (valeur) => valeur === undefined || valeur === null;

function texte(valeur, quoi, max = TEXTE_MAX) {
  if (typeof valeur !== 'string') {
    throw new Refus(`${quoi} : un texte est attendu, pas ${montrer(valeur)}`);
  }
  if (valeur.length > max) {
    throw new Refus(`${quoi} : ${valeur.length} caractères, ${max} au plus`);
  }
  return valeur;
}
const texteOuRien = (valeur, quoi, max) => (absent(valeur) ? null : texte(valeur, quoi, max));

export function libelle(valeur, quoi, max = LIBELLE_MAX) {
  if (absent(valeur) || (typeof valeur === 'string' && valeur.trim() === '')) {
    throw new Refus(`${quoi} manque`);
  }
  return texte(valeur, quoi, max).trim();
}

export function nombre(valeur, quoi) {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) {
    throw new Refus(`${quoi} : un nombre est attendu, pas ${montrer(valeur)}`);
  }
  return valeur;
}

export function objet(valeur, quoi) {
  if (typeof valeur !== 'object' || valeur === null || Array.isArray(valeur)) {
    throw new Refus(`${quoi} : un objet est attendu, pas ${montrer(valeur)}`);
  }
  return valeur;
}

export function liste(valeur, quoi, max) {
  if (!Array.isArray(valeur)) throw new Refus(`${quoi} : une liste est attendue`);
  if (valeur.length > max) throw new Refus(`${quoi} : ${valeur.length} éléments, ${max} au plus`);
  return valeur;
}

export const entier = (valeur) => (Number.isSafeInteger(valeur) && valeur > 0 ? valeur : null);

// Up to max bytes, a copy.
export function donnees(valeur, quoi, max) {
  if (!(valeur instanceof Uint8Array)) throw new Refus(`${quoi} : un Uint8Array est attendu`);
  if (valeur.length > max) {
    throw new Refus(`${quoi} : ${valeur.length} octets, ${max} au plus`);
  }
  return Uint8Array.from(valeur);
}

function positif(valeur, quoi) {
  if (nombre(valeur, quoi) <= 0) throw new Refus(`${quoi} : un nombre positif est attendu`);
  return valeur;
}

// min, max and valeur of a number, valeur in between.
function entreBornes(c, ou) {
  const min = nombre(c.min, `${ou}, min`);
  const max = nombre(c.max, `${ou}, max`);
  if (min >= max) throw new Refus(`${ou} : min doit être plus petit que max`);
  if (!Number.isFinite(max - min)) {
    throw new Refus(`${ou} : l’écart entre min et max est trop grand`);
  }
  const valeur = absent(c.valeur) ? min : nombre(c.valeur, `${ou}, valeur`);
  return { min, max, valeur: Math.min(max, Math.max(min, valeur)) };
}
// The same with its step.
const bornes = (c, ou) => ({
  ...entreBornes(c, ou),
  pas: absent(c.pas) ? 1 : positif(c.pas, `${ou}, pas`),
});

function vraiOuFaux(valeur, quoi) {
  if (absent(valeur)) return false;
  if (typeof valeur === 'boolean') return valeur;
  throw new Refus(`${quoi} : true ou false est attendu, pas ${montrer(valeur)}`);
}

const unite = (c, ou) => texteOuRien(c.unite, `${ou}, unite`, 10);
const aide = (c, ou) => texteOuRien(c.aide, `${ou}, aide`);

// The options of a list, [{ valeur, nom }], each valeur once.
function optionsDe(c, ou) {
  const vues = new Set();
  return liste(c.liste ?? [], `${ou}, liste`, CHOIX_MAX).map((element) => {
    const { valeur, nom } = objet(element, `${ou}, liste`);
    const lue = libelle(valeur, `${ou}, liste, valeur`);
    if (vues.has(lue)) throw new Refus(`${ou}, liste : deux fois la valeur « ${lue} »`);
    vues.add(lue);
    return Object.freeze({ valeur: lue, nom: libelle(nom, `${ou}, liste, nom`) });
  });
}

// What each kind of control keeps of its description. dedans(list): the controls inside. avant: the
// control that changes, undefined when it is described.
const CONTROLES = {
  champ: (c, ou, dedans) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: absent(c.valeur) ? '' : texte(c.valeur, `${ou}, valeur`),
    bouton: absent(c.bouton) ? null : libelle(c.bouton, `${ou}, bouton`),
    nomBouton: texteOuRien(c.nomBouton, `${ou}, nomBouton`, LIBELLE_MAX),
    aide: aide(c, ou),
    options: dedans(c.options ?? [], `${ou}, options`),
  }),
  nombre: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    ...bornes(c, ou),
    unite: unite(c, ou),
    aide: aide(c, ou),
  }),
  curseur: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    ...bornes(c, ou),
    unite: unite(c, ou),
  }),
  bouton: (c, ou) => ({ nom: libelle(c.nom, `${ou}, nom`) }),
  // valeur: true while the pupil holds it.
  touche: (c, ou, dedans, avant) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: avant?.valeur ?? false,
  }),
  // valeur: '' when nothing is chosen, or when what was chosen is no longer in the list.
  choix(c, ou) {
    const options = optionsDe(c, ou);
    const valeur = texteOuRien(c.valeur, `${ou}, valeur`) ?? '';
    return {
      nom: libelle(c.nom, `${ou}, nom`),
      liste: Object.freeze(options),
      valeur: options.some((o) => o.valeur === valeur) ? valeur : '',
    };
  },
  valeur: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: typeof c.valeur === 'number' ? String(c.valeur) : (texteOuRien(c.valeur, ou) ?? ''),
    unite: unite(c, ou),
  }),
  // vitesse: of its needle, in units per second; null, it is there at once. repos: greyed.
  cadran: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    ...entreBornes(c, ou),
    unite: unite(c, ou),
    vitesse: absent(c.vitesse) ? null : positif(c.vitesse, `${ou}, vitesse`),
    repos: vraiOuFaux(c.repos, `${ou}, repos`),
  }),
  // valeur: 3 bytes for each LED, red, green, blue; kept whole when nombre changes.
  leds(c, ou) {
    const forme = absent(c.forme) ? 'bande' : c.forme;
    if (!connu(LEDS_MAX, forme)) {
      const formes = Object.keys(LEDS_MAX).join(', ');
      throw new Refus(`${ou}, forme inconnue, ${montrer(forme)} : ${formes} sont possibles`);
    }
    const max = LEDS_MAX[forme];
    if (!Number.isInteger(c.nombre) || c.nombre < 1 || c.nombre > max) {
      throw new Refus(
        `${ou}, nombre : un entier de 1 à ${max} est attendu, pas ${montrer(c.nombre)}`,
      );
    }
    const luminosite = absent(c.luminosite) ? 1 : nombre(c.luminosite, `${ou}, luminosite`);
    return {
      nom: libelle(c.nom, `${ou}, nom`),
      forme,
      nombre: c.nombre,
      valeur: donnees(c.valeur ?? new Uint8Array(0), `${ou}, valeur`, OCTETS_LEDS_MAX),
      luminosite: Math.min(1, Math.max(0, luminosite)),
    };
  },
  journal: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    vide: texteOuRien(c.vide, `${ou}, vide`),
  }),
  ligne: (c, ou) => ({ texte: texteOuRien(c.texte, `${ou}, texte`) ?? '' }),
  groupe: (c, ou, dedans) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: Boolean(c.valeur ?? c.ouvert),
    contenu: dedans(c.contenu ?? [], `${ou}, contenu`),
  }),
};

// What every control has. visible: false hides it, with what it holds.
const commun = (c) => ({ type: c.type, id: c.id, visible: c.visible !== false });

// The controls of a panel, [{ type, id, ... }]: those of CONTROLES, with their defaults. One
// without an id (a line that never changes) gets one that no author can write.
export function lirePanneau(description) {
  const ids = new Set();
  let nombreDeControles = 0;
  const lire = (elements, quoi, profondeur) =>
    liste(elements, quoi, CONTROLES_MAX).map((element) => {
      nombreDeControles += 1;
      if (nombreDeControles > CONTROLES_MAX) {
        throw new Refus(`panneau.decrire : ${CONTROLES_MAX} contrôles au plus`);
      }
      if (profondeur > PROFONDEUR_MAX) throw new Refus('panneau.decrire : trop de groupes');
      const c = objet(element, quoi);
      if (!connu(CONTROLES, c.type)) {
        throw new Refus(
          `type inconnu, ${montrer(c.type)} : ${Object.keys(CONTROLES).join(', ')} sont possibles`,
        );
      }
      if (absent(c.id) && c.type !== 'ligne') throw new Refus(`${c.type} : « id » manque`);
      const id = absent(c.id) ? `_${nombreDeControles}` : c.id;
      if (!absent(c.id) && !(typeof c.id === 'string' && /^[a-z][\w-]{0,39}$/i.test(c.id))) {
        throw new Refus(`id ${montrer(c.id)} : des lettres sans accent et des chiffres`);
      }
      if (ids.has(id)) throw new Refus(`deux contrôles ont l’id « ${id} »`);
      ids.add(id);
      const dedans = (suite, ou) => lire(suite, ou, profondeur + 1);
      return Object.freeze({
        ...commun({ ...c, id }),
        ...CONTROLES[c.type](c, `« ${id} »`, dedans),
      });
    });
  return Object.freeze(lire(description, 'panneau.decrire', 1));
}

// A control with these fields changed, checked as at first. What it holds stays.
export function changerControle(controle, champs) {
  const { contenu, options } = controle;
  const { type, id } = controle;
  const change = { ...controle, ...objet(champs, 'panneau.changer'), type, id };
  const ou = `« ${id} »`;
  if (type === 'touche' && champs.valeur !== undefined) {
    throw new Refus(`${ou}, valeur : ${T.toucheDeLEleve}`);
  }
  const lu = CONTROLES[type](change, ou, () => contenu ?? options, controle);
  return Object.freeze({ ...commun(change), ...lu });
}

function utiles(valeur) {
  if (absent(valeur)) return {};
  const { classes, fonctions, modules, parObjet, avec } = objet(valeur, 'utile');
  if (!absent(parObjet) && parObjet !== true) {
    throw new Refus(`utile.parObjet : true est attendu, pas ${montrer(parObjet)}`);
  }
  const noms = (l, quoi) => liste(l ?? [], quoi, UTILES_MAX).map((n) => texte(n, quoi, 60));
  return {
    classes: noms(classes, 'utile.classes'),
    fonctions: noms(fonctions, 'utile.fonctions'),
    modules: noms(modules, 'utile.modules'),
    ...(parObjet && { parObjet }),
    ...(!absent(avec) && { avec: noms(avec, 'utile.avec') }),
  };
}

// The names of the connections that an extension asks for, each once.
function branchementsDe({ interface: version, branchements }) {
  if (!VERSIONS_INTERFACE.includes(version)) {
    throw new Refus(T.interfaceInconnue(montrer(version), VERSIONS_INTERFACE));
  }
  if (version === 1) return BRANCHEMENTS_DEFAUT;
  if (absent(branchements)) throw new Refus(T.branchementsManquent);
  const noms = liste(branchements, 'branchements', BRANCHEMENTS_MAX);
  // from(): a hole in the list is read too, map() would leave it.
  return [...new Set(Array.from(noms, (nom) => texte(nom, 'branchements', NOM_MAX)))];
}

// The line of the extension that a message comes from, null when it does not say it.
export const ligneDe = (data) => entier(data?.ligne);

// fn(), whose Refus gets the line of the part of the message that it reads.
export function aSaLigne(ligne, fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof Refus) e.ligne = ligne;
    throw e;
  }
}

const MESSAGES = {
  ouverte: () => ({}),
  vivant: (m) => ({ n: entier(m.n) }),
  pret: (m) => ({
    nom: libelle(m.nom, 'nom', NOM_MAX),
    utile: utiles(m.utile),
    branchements: branchementsDe(m),
  }),
  demarree: () => ({}),
  erreur: (m) => ({
    message: typeof m.message === 'string' ? m.message.slice(0, TEXTE_MAX) : '',
    syntaxe: m.syntaxe === true,
  }),
  panneau: (m) => ({ controles: lirePanneau(m.controles) }),
  // Those of a turn of the extension, each with its line.
  changer: (m) => ({
    // from(): as for the connections, a hole is read too.
    changements: Array.from(liste(m.changements, 'panneau.changer', CONTROLES_MAX), (c) =>
      aSaLigne(ligneDe(c), () => ({
        id: texte(c?.id, 'id'),
        champs: objet(c.champs, 'panneau.changer'),
        ligne: ligneDe(c),
      })),
    ),
  }),
  ajouter(m) {
    const { de, texte: contenu, envoye } = objet(m.message, 'panneau.ajouter');
    return {
      id: texte(m.id, 'id'),
      message: {
        de: texteOuRien(de, 'panneau.ajouter, de', LIBELLE_MAX),
        texte: texte(contenu, 'panneau.ajouter, texte'),
        envoye: envoye === true,
      },
    };
  },
  suivre: (m) => ({ nom: libelle(m.nom, 'programme.suivreAppel', LIBELLE_MAX) }),
  reponse: (m) => ({
    n: entier(m.n),
    erreur: texteOuRien(m.erreur, 'la phrase renvoyée par action'),
  }),
};

// A message of the harness (harnais.js), read again: { type, ... }. branchements: those that the
// device may have, { name: connection }; what one of them is asked for has its name as its type, and
// n, the number of the request, null without one. Throws a Refus.
export function lireMessage(data, branchements = {}) {
  const type = data?.type;
  if (connu(MESSAGES, type)) return { type, ...MESSAGES[type](data) };
  if (!connu(branchements, type)) throw new Refus('message inconnu');
  return { type, n: entier(data.n), ...branchements[type].verifier(data) };
}
