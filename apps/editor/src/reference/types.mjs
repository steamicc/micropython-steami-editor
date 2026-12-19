// What the types of the API file mean: the values to offer first at a place, and what a
// value of the program is. Pure: no DOM, no program.
// A type only ranks the proposals: it hides no name of the program, and nothing is said
// to be a mistake because of it. In doubt, null: nobody knows.
//
// typeDuParametre(api, { module, classe, nom }, parametre) -> Type | null. nom: none for the
//   creation of an object, Pad(pad).
// typeDeValeur(api, valeur) -> Type | null: the one of a value of the program, when it has a
//   list of values.
// Type: { nom, ferme, valeurs: [Attendue] }, in the order of the file. ferme: nothing else is
//   usually written there, so the list may open before any letter; nom: 'nombre' for a
//   number, which has no values. Attendue:
//   { module, classe?, nom }: a constant, of a module or of a class,
//   { mot }: a word of Python or a number, { texte, phrase }: a text, with its French
//   sentence | null.
// PHRASES: { name of a type: { text: sentence } }: only what the file does not say.
//   The build checks that it has these texts (scripts/controle-reference.mjs).
//
// The values of the program (Valeur, portee.mjs), those of a type of Python being
//   { genre: 'donnee', type }: type is a form of the API file (modele.mjs).
// depuisFormes(api, formes) -> Valeur | null: None does not count; several forms are
//   unknown, but int and float, which give a number.
// deConstante(api, { module, classe, nom }) -> Valeur | null: of the only type that has it.
// fusion(a, b) -> Valeur | null: what is one or the other. undefined: nothing yet.
// operation(a, signe, b), element(api, v, rang), tranche(v): of a + b, v[rang] and v[1:];
//   element without rang: what a for gives.
// contenant(base, valeurs) -> Valeur: [a, b], (a, b), {a: b}.
// rendue(api, v, forme) -> Valeur | null: what a method of v gives, T being its element.
// typePython(api, v) -> 'str' | 'list'... | null: whose methods v has.
// phraseDuResultat(api, valeur, estAppel) -> French sentence | null.
import { nomsDesTypes, typeNomme, typesDe } from './modele.mjs';

const CARDINAUX = {
  N: 'En haut.',
  S: 'En bas.',
  E: 'À droite.',
  W: 'À gauche.',
  NE: 'En haut à droite.',
  NW: 'En haut à gauche.',
  SE: 'En bas à droite.',
  SW: 'En bas à gauche.',
};
const PLACES = { CENTER: 'Au centre.', ...CARDINAUX };

export const PHRASES = {
  Position: PLACES,
  CardinalPosition: PLACES,
  Face: {
    happy: 'Content.',
    sad: 'Triste.',
    surprised: 'Surpris.',
    sleeping: 'Endormi.',
    angry: 'En colère.',
    love: 'Amoureux.',
    skull: 'Tête de mort.',
  },
  ButtonName: {
    A: 'Le bouton A.',
    B: 'Le bouton B.',
    MENU: 'Le bouton MENU.',
    UP: 'La croix, vers le haut.',
    DOWN: 'La croix, vers le bas.',
    LEFT: 'La croix, vers la gauche.',
    RIGHT: 'La croix, vers la droite.',
  },
  CompassDirection: {
    N: 'Nord.',
    NE: 'Nord-est.',
    E: 'Est.',
    SE: 'Sud-est.',
    S: 'Sud.',
    SW: 'Sud-ouest.',
    W: 'Ouest.',
    NW: 'Nord-ouest.',
    '': 'Pas de mesure.',
  },
  BoardOrientation: {
    SCREEN_DOWN: 'L’écran vers le bas.',
    SCREEN_UP: 'L’écran vers le haut.',
    TOP_EDGE_DOWN: 'Le bord du haut vers le bas.',
    BOTTOM_EDGE_DOWN: 'Le bord du bas vers le bas.',
    RIGHT_EDGE_DOWN: 'Le bord droit vers le bas.',
    LEFT_EDGE_DOWN: 'Le bord gauche vers le bas.',
    MOVING: 'La carte bouge, ou est penchée.',
    '': 'Pas de mesure.',
  },
};

// ---- The types with a list of values.

const propre = (objet, nom) => (objet && Object.hasOwn(objet, nom) ? objet[nom] : null);
const TEXTE = /^'([^'\\]*)'$/;

function lireAttendue(type, [code, module]) {
  if (module !== null) {
    const [nom, classe] = code.split('.').reverse();
    return classe ? { module, classe, nom } : { module, nom };
  }
  const [, texte] = code.match(TEXTE) ?? [];
  if (texte === undefined) return { mot: code };
  return { texte, phrase: propre(propre(PHRASES, type), texte) };
}

const lus = new WeakMap(); // api -> { types: Map, constantes: Map }

function lireTypes(api) {
  if (lus.has(api)) return lus.get(api);
  const types = new Map();
  const constantes = new Map(); // module/code -> the types that have it
  for (const nom of nomsDesTypes(api)) {
    const { valeurs } = typeNomme(api, nom);
    if (valeurs.length === 0) continue;
    types.set(nom, { nom, ferme: true, valeurs: valeurs.map((v) => lireAttendue(nom, v)) });
    for (const [code, module] of valeurs) {
      const cle = `${module}/${code}`;
      if (module) constantes.set(cle, [...(constantes.get(cle) ?? []), nom]);
    }
  }
  lus.set(api, { types, constantes });
  return lus.get(api);
}

const BOOLEEN = { nom: 'bool', ferme: false, valeurs: [{ mot: 'True' }, { mot: 'False' }] };
const NOMBRE = { nom: 'nombre', ferme: false, valeurs: [] };

export function typeDuParametre(api, { module, classe = null, nom }, parametre) {
  const { parametres } = nom
    ? typesDe(api, module, classe, nom)
    : typesDe(api, module, classe, '__init__');
  const formes = propre(parametres, parametre) ?? [];
  const { types } = lireTypes(api);
  const nomme = formes.find((f) => types.has(f));
  if (nomme) return types.get(nomme);
  if (formes.includes('bool')) return BOOLEEN;
  // A type of the file without values: what it takes.
  const simples = formes.flatMap((f) => typeNomme(api, f)?.autres ?? [f]);
  return simples.some((f) => f === 'int' || f === 'float') ? NOMBRE : null;
}

export function typeDeValeur(api, valeur) {
  if (valeur?.genre !== 'donnee') return null;
  return valeur.type === 'bool' ? BOOLEEN : (lireTypes(api).types.get(valeur.type) ?? null);
}

// ---- The forms.

const SIMPLES =
  'int float bool str bytes bytearray memoryview tuple list dict iter None T K V'.split(' ');
// A list of lists of lists… written again and again would grow without end.
const LONGUEUR_MAX = 200;
const donnee = (type) => ({ genre: 'donnee', type });
const INCONNUE = '?';

// 'tuple[int, list[str]]' -> { base: 'tuple', dedans: ['int', 'list[str]'] }.
function decouper(forme) {
  const ouvrante = forme.indexOf('[');
  if (ouvrante < 0 || !forme.endsWith(']')) return { base: forme, dedans: [] };
  const dedans = [''];
  let niveau = 0;
  for (const car of forme.slice(ouvrante + 1, -1)) {
    if (car === '[') niveau += 1;
    if (car === ']') niveau -= 1;
    if (car === ',' && niveau === 0) dedans.push('');
    else dedans[dedans.length - 1] += car;
  }
  return { base: forme.slice(0, ouvrante), dedans: dedans.map((d) => d.trim()) };
}

function depuisForme(api, forme) {
  if (lireTypes(api).types.has(forme)) return donnee(forme);
  const nomme = typeNomme(api, forme);
  if (nomme)
    return depuisFormes(
      api,
      nomme.autres.filter((f) => !typeNomme(api, f)),
    );
  if (SIMPLES.includes(decouper(forme).base)) return donnee(forme);
  const [classe, ...module] = forme.split('.').reverse();
  const lieu = module.reverse().join('.');
  const connue = propre(propre(api.modules, lieu)?.classes, classe);
  return connue ? { genre: 'objet', module: lieu, classe } : null;
}

export function depuisFormes(api, formes) {
  const pleines = formes.filter((f) => f !== 'None');
  if (pleines.length === 0) return formes.length > 0 ? donnee('None') : null;
  return pleines.map((f) => depuisForme(api, f)).reduce(fusion);
}

export function deConstante(api, { module, classe, nom }) {
  const code = classe ? `${classe}.${nom}` : nom;
  const types = lireTypes(api).constantes.get(`${module}/${code}`) ?? [];
  return types.length === 1 ? donnee(types[0]) : null;
}

const estObjet = (v) => v.genre === 'objet' || v.genre === 'donnee';
const estNone = (v) => v.genre === 'donnee' && v.type === 'None';
const estNombre = (v) => v?.genre === 'donnee' && (v.type === 'int' || v.type === 'float');
const baseDe = (v) => (v?.genre === 'donnee' ? decouper(v.type).base : null);
const cleDe = (v) => [v.genre, v.module, v.classe, v.nom, v.de, v.type].join('/');

// parfois: it may be None too, at another moment.
export function fusion(a, b) {
  if (a === undefined) return b;
  if (!a || !b) return null;
  if (cleDe(a) === cleDe(b)) return a.parfois ? a : b;
  if (estNone(a) && estObjet(b)) return { ...b, parfois: true };
  if (estNone(b) && estObjet(a)) return { ...a, parfois: true };
  if (estNombre(a) && estNombre(b)) return donnee('float');
  const base = baseDe(a);
  return ['list', 'tuple', 'dict'].includes(base) && base === baseDe(b) ? donnee(base) : null;
}

// The form of a value, inside of another one.
function formeDe(v) {
  if (v?.genre === 'donnee') return v.type;
  return v?.genre === 'objet' && !v.nom ? `${v.module}.${v.classe}` : INCONNUE;
}

function composer(base, dedans) {
  const forme = `${base}[${dedans.join(', ')}]`;
  const vide = dedans.length === 0 || dedans.every((d) => d === INCONNUE);
  return donnee(vide || forme.length > LONGUEUR_MAX ? base : forme);
}

const commune = (valeurs) => valeurs.reduce(fusion, undefined);

export function contenant(base, valeurs, cles = null) {
  if (base === 'tuple') return composer(base, valeurs.map(formeDe));
  if (valeurs.length === 0) return donnee(base);
  const dedans = cles ? [commune(cles), commune(valeurs)] : [commune(valeurs)];
  return composer(base, dedans.map(formeDe));
}

export function element(api, v, rang = null) {
  if (v?.genre !== 'donnee') return null;
  const type = typePython(api, v);
  if (type === 'str') return donnee('str');
  if (type === 'bytes' || type === 'bytearray') return donnee('int');
  const { dedans } = decouper(v.type);
  if (dedans.length === 0) return null;
  const lire = (forme) => (forme === INCONNUE ? null : depuisFormes(api, [forme]));
  if (type === 'dict') return lire(dedans[rang === null ? 0 : 1] ?? INCONNUE);
  if (type !== 'tuple') return lire(dedans[0]);
  if (dedans.at(-1) === '...') return lire(dedans[0]);
  if (typeof rang === 'number') return lire(dedans[rang] ?? INCONNUE);
  return commune(dedans.map(lire));
}

export function tranche(v) {
  const base = baseDe(v);
  if (base === 'tuple') return donnee(base);
  return ['str', 'bytes', 'list'].includes(base) ? v : null;
}

export function operation(a, signe, b) {
  const [gauche, droite] = [baseDe(a), baseDe(b)];
  const texte = gauche === 'str' || (droite === 'str' && signe !== '%');
  if (texte) return ['+', '*', '%'].includes(signe) ? donnee('str') : null;
  if (signe === '*' && (gauche === 'list' || droite === 'list')) return gauche === 'list' ? a : b;
  if (signe === '+' && gauche === 'list') return droite === 'list' ? fusion(a, b) : donnee('list');
  if (signe === '+' && gauche === 'tuple') return donnee('tuple');
  const nombres = [a, b].every((v) => estNombre(v) || baseDe(v) === 'bool');
  if (!nombres) return null;
  return donnee(signe === '/' || gauche === 'float' || droite === 'float' ? 'float' : 'int');
}

export function rendue(api, v, forme) {
  if (!/\b[TKV]\b/.test(forme)) return depuisFormes(api, [forme]);
  const dans = { T: element(api, v), K: element(api, v), V: element(api, v, '') };
  if (forme.length === 1) return dans[forme];
  const formes = Object.fromEntries(Object.entries(dans).map(([nom, e]) => [nom, formeDe(e)]));
  const { base, dedans } = decouper(forme);
  return composer(
    base,
    dedans.map((d) => d.replace(/\b[TKV]\b/g, (nom) => formes[nom])),
  );
}

export function typePython(api, v) {
  if (v?.genre !== 'donnee') return null;
  const type = lireTypes(api).types.get(v.type);
  if (!type) return baseDe(v);
  const { autres } = typeNomme(api, type.nom);
  const textes =
    autres.every((f) => f === 'str') && type.valeurs.every((a) => a.texte !== undefined);
  return textes ? 'str' : null;
}

// ---- What is said of a value.

const NOMS = {
  int: 'un nombre entier',
  float: 'un nombre',
  str: 'un texte',
  bool: 'True ou False',
  bytes: 'une suite d’octets',
  bytearray: 'une suite d’octets',
  list: 'une liste',
  dict: 'un dictionnaire',
  tuple: 'plusieurs valeurs',
};
const PLURIELS = { int: 'nombres entiers', float: 'nombres', str: 'textes' };
const CHIFFRES = ['', '', 'deux', 'trois', 'quatre'];

function nommer(api, v) {
  if (v.genre === 'objet') return `un objet ${v.classe}`;
  const type = typeDeValeur(api, v);
  if (type?.ferme) {
    const codes = type.valeurs
      .map(
        (a) =>
          a.mot ??
          (a.texte === undefined ? [a.classe, a.nom].filter(Boolean).join('.') : `'${a.texte}'`),
      )
      .filter((code) => code !== "''");
    const liste =
      codes.length > 3
        ? `${codes.slice(0, 3).join(', ')}…`
        : codes.join(', ').replace(/, ([^,]*)$/, ' ou $1');
    return typePython(api, v) === 'str' ? `un texte : ${liste}` : liste;
  }
  const { base, dedans } = decouper(v.type);
  if (base === 'list' && PLURIELS[dedans[0]]) return `une liste de ${PLURIELS[dedans[0]]}`;
  const memes = dedans.every((d) => d === dedans[0]) && PLURIELS[dedans[0]];
  if (base === 'tuple' && memes && CHIFFRES[dedans.length]) {
    return `${CHIFFRES[dedans.length]} ${memes}`;
  }
  return propre(NOMS, base);
}

export function phraseDuResultat(api, valeur, estAppel) {
  if (!valeur || !estObjet(valeur)) return null;
  if (estNone(valeur)) return estAppel ? 'Ne donne rien.' : null;
  const nom = nommer(api, valeur);
  if (!nom) return null;
  const fin = /…$/.test(nom) ? '' : '.';
  if (estAppel) return `Donne ${nom}${fin}`;
  const seul = nom.replace(/^(un|une) /, '');
  return `${seul[0].toUpperCase()}${seul.slice(1)}${fin}`;
}
