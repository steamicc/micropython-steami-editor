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
//   { genre: 'donnee', type }: type is a form of the API file (modele.mjs), where an object of a
//   class of the program is @ and the place of this class, and one of several classes @ alone:
//   list[@120]. And perhaps:
//   parfois: it may be None too, vide: a list or a dictionary with nothing in it yet,
//   textes: [text], all that a text written in the program may be, parmi: [text], those of
//   its type, when they are its only values.
// donnee(type) -> Valeur. litteral(code) -> Valeur: a text written in the program.
// estNombre(v) -> boolean. estRempli(v) -> boolean: a list or a dictionary.
// autreChose(v) -> Valeur: the same, without what it is: nothing of Python, and no more.
// cleDe(v) -> text: the same one for two values that are the same.
// sansElements(v) -> Valeur: a list or a dictionary that nobody knows the elements of.
// depuisFormes(api, formes) -> Valeur | null: several forms are unknown, but int and float,
//   which give a number; None makes it parfois.
// deConstante(api, { module, classe, nom }) -> Valeur | null: of the only type that has it.
// fusion(a, b) -> Valeur | null: what is one or the other. undefined: nothing yet.
// operation(a, signe, b), element(api, v, rang), tranche(v): of a + b, v[rang] and v[1:];
//   element without rang: what a for gives.
// contenant(base, valeurs) -> Valeur: [a, b], (a, b), {a: b}.
// rendue(api, v, forme) -> Valeur | null: what a method of v gives, T being its element.
// typePython(api, v) -> 'str' | 'list'... | null: whose methods v has.
// phraseDuResultat(api, valeur, estAppel) -> French sentence | null.
// quoiEcrire(api, { module, classe, nom }, parametre) -> 'un nombre' | null: in a sentence.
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
  if (nomme) {
    // An object fits too, such as the pin of ADC(pin): the values are not the usual choice.
    const objet = formes.some((f) => f.includes('.') && !types.has(f));
    return objet ? { ...types.get(nomme), ferme: false } : types.get(nomme);
  }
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
export const donnee = (type) => ({ genre: 'donnee', type });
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

// A value of a type that has a list of them.
function duType(api, nom) {
  const textes = lireTypes(api)
    .types.get(nom)
    .valeurs.map((v) => v.texte);
  const parmi = textesSeuls(api, nom) ? textes : null;
  return { ...donnee(nom), ...(parmi && { parmi }) };
}

function textesSeuls(api, nom) {
  const { valeurs } = lireTypes(api).types.get(nom);
  const { autres } = typeNomme(api, nom);
  return autres.every((f) => f === 'str') && valeurs.every((a) => a.texte !== undefined);
}

function depuisForme(api, forme) {
  if (lireTypes(api).types.has(forme)) return duType(api, forme);
  const nomme = typeNomme(api, forme);
  if (nomme)
    return depuisFormes(
      api,
      nomme.autres.filter((f) => !typeNomme(api, f)),
    );
  if (SIMPLES.includes(decouper(forme).base)) return donnee(forme);
  // An object of a class of the program, in a list: see formeDe().
  if (forme === '@') return { genre: 'autre' };
  if (/^@\d+$/.test(forme)) return { genre: 'instance', de: Number(forme.slice(1)) };
  const [classe, ...module] = forme.split('.').reverse();
  const lieu = module.reverse().join('.');
  const connue = propre(propre(api.modules, lieu)?.classes, classe);
  return connue ? { genre: 'objet', module: lieu, classe } : null;
}

export function depuisFormes(api, formes) {
  const pleines = formes.filter((f) => f !== 'None');
  if (pleines.length === 0) return formes.length > 0 ? donnee('None') : null;
  const valeur = pleines.map((f) => depuisForme(api, f)).reduce(fusion);
  return valeur && pleines.length < formes.length ? { ...valeur, parfois: true } : valeur;
}

export function deConstante(api, { module, classe, nom }) {
  const code = classe ? `${classe}.${nom}` : nom;
  const types = lireTypes(api).constantes.get(`${module}/${code}`) ?? [];
  return types.length === 1 ? duType(api, types[0]) : null;
}

export function litteral(code) {
  const [, , texte] = code.match(/^(['"])([^\\'"]*)\1$/) ?? [];
  return texte === undefined ? donnee('str') : { ...donnee('str'), textes: [texte] };
}

const estObjet = (v) => v.genre === 'objet' || v.genre === 'donnee';
const estUnObjet = (v) => estObjet(v) || v.genre === 'instance' || v.genre === 'autre';
const faitDesObjets = (v) => v.genre === 'classe' || Boolean(v.estClasse || v.cree);
export const autreChose = (v) => ({ genre: 'autre', ...(faitDesObjets(v) && { cree: true }) });
const estNone = (v) => v.genre === 'donnee' && v.type === 'None';
export const estNombre = (v) => v?.genre === 'donnee' && (v.type === 'int' || v.type === 'float');
const baseDe = (v) => (v?.genre === 'donnee' ? decouper(v.type).base : null);
const memeChose = (v) => [v.genre, v.module, v.classe, v.nom, v.de, v.type].join('/');
export const cleDe = (v) =>
  v ? [memeChose(v), v.parfois, v.vide, v.textes?.join('\n')].join('/') : String(v);
export const estRempli = (v) => ['list', 'dict'].includes(baseDe(v));
export const sansElements = (v) =>
  estRempli(v) ? { ...donnee(baseDe(v)), ...(v.parfois && { parfois: true }) } : v;

// More texts than this one are not those of a type.
const TEXTES_MAX = 50;
const estTexte = (v) => v.type === 'str' || Boolean(v.parmi);

function fusionTextes(a, b) {
  if (a.parmi && b.parmi) return a.type === b.type ? a : donnee('str');
  const [type, autre] = a.parmi ? [a, b] : [b, a];
  if (type.parmi) return autre.textes?.every((t) => type.parmi.includes(t)) ? type : donnee('str');
  const textes = [...new Set([...(a.textes ?? []), ...(b.textes ?? [])])];
  const connus = a.textes && b.textes && textes.length <= TEXTES_MAX;
  return connus ? { ...donnee('str'), textes } : donnee('str');
}

export function fusion(a, b) {
  if (a === undefined) return b;
  if (!a || !b) return null;
  const valeur = reunir(a, b);
  const parfois = a.parfois || b.parfois || estNone(a) !== estNone(b);
  return valeur && parfois && !valeur.parfois ? { ...valeur, parfois: true } : valeur;
}

function reunir(a, b) {
  if (estNone(a) && estUnObjet(b)) return b;
  if (estNone(b) && estUnObjet(a)) return a;
  if (a.genre === 'donnee' && b.genre === 'donnee') {
    if (estTexte(a) && estTexte(b)) return fusionTextes(a, b);
    if (baseDe(a) === baseDe(b) && (a.vide || b.vide)) return a.vide ? b : a;
    const type = fusionFormes(a.type, b.type);
    return type === INCONNUE ? null : donnee(type);
  }
  if (memeChose(a) === memeChose(b)) return a;
  // Two things, and none of them has the methods of a text.
  if (a.genre === 'donnee' || b.genre === 'donnee') return null;
  return autreChose(faitDesObjets(a) ? b : a);
}

const estFormeObjet = (forme) => /^@\d*$|^[\w.]+\.\w+$/.test(forme);

// Two lists of numbers are a list of numbers; of two things, a list.
function fusionFormes(a, b) {
  if (a === b || b === 'None') return a;
  if (a === 'None') return b;
  if ([a, b].every((f) => f === 'int' || f === 'float')) return 'float';
  if (estFormeObjet(a) && estFormeObjet(b)) return '@';
  const [un, deux] = [decouper(a), decouper(b)];
  if (un.base !== deux.base || !['list', 'tuple', 'dict'].includes(un.base)) return INCONNUE;
  const autant = un.dedans.length === deux.dedans.length && !/\.\.\./.test(a + b);
  if (!autant) return un.base;
  return composer(
    un.base,
    un.dedans.map((f, i) => fusionFormes(f, deux.dedans[i])),
  ).type;
}

// What is read in a list may be changed under its new name.
function sansDedans(forme) {
  const { base, dedans } = decouper(forme);
  if (base === 'list' || base === 'dict') return base;
  return base === 'tuple' && dedans.length > 0
    ? composer(base, dedans.map(sansDedans)).type
    : forme;
}

// The form of a value, inside of another one.
function formeDe(v) {
  if (v?.genre === 'donnee') return v.type;
  if (v?.genre === 'instance') return `@${v.de}`;
  if (v?.genre === 'autre') return '@';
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
  if (valeurs.length === 0) return { ...donnee(base), vide: true };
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
  const lire = (forme) => (forme === INCONNUE ? null : depuisFormes(api, [sansDedans(forme)]));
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
  // 2 ** -1 is 0.5.
  if (signe === '**') return donnee('float');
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
  if (!lireTypes(api).types.has(v.type)) return baseDe(v);
  return textesSeuls(api, v.type) ? 'str' : null;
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

export function quoiEcrire(api, { module, classe = null, nom }, parametre) {
  const { parametres } = typesDe(api, module, classe, nom ?? '__init__');
  const valeur = depuisFormes(api, propre(parametres, parametre) ?? []);
  return valeur && !estNone(valeur) ? nommer(api, valeur) : null;
}

export function phraseDuResultat(api, valeur, estAppel) {
  if (!valeur || !estObjet(valeur)) return null;
  if (estNone(valeur)) return estAppel ? 'Ne donne rien.' : null;
  const nom = nommer(api, valeur);
  if (!nom) return null;
  const suite = valeur.parfois ? ', ou None.' : '.';
  const fin = /…$/.test(nom) && !valeur.parfois ? '' : suite;
  if (estAppel) return `Donne ${nom}${fin}`;
  const seul = nom.replace(/^(un|une) /, '');
  return `${seul[0].toUpperCase()}${seul.slice(1)}${fin}`;
}
