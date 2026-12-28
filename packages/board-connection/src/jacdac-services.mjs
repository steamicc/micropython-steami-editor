// The services of the Jacdac modules that the library drives, and what their registers, commands
// and events hold. The numbers and the formats are those of the Jacdac specification, which the
// tests of the editor compare with its src/simulateur/extensions/servicesJacdac.json.
//
// A format is a list of types: u16 (an integer), i12.20 (20 bits after the point), u0.16 (0 to 1),
// bool, b (any bytes). It starts with « r: » when it is repeated.
import { TEXTES_JACDAC as T } from './jacdac-textes.mjs';

const R = T.registres;
const E = T.evenements;
const M = T.mots;

// The value of a type at the start of these bytes, the lightest first: { valeur, taille }.
function lireType(type, octets) {
  if (type === 'b') return { valeur: octets, taille: octets.length };
  const [, signe, entiers, decimales = 0] =
    type === 'bool' ? [null, 'u', 8] : type.match(/^([ui])(\d+)(?:\.(\d+))?$/);
  const bits = Number(entiers) + Number(decimales);
  const taille = bits / 8;
  if (octets.length < taille) return null;
  let valeur = 0;
  for (let i = taille - 1; i >= 0; i--) valeur = valeur * 256 + octets[i];
  if (signe === 'i' && valeur >= 2 ** (bits - 1)) valeur -= 2 ** bits;
  // Without an integer part, all the bits at 1 are 1.
  if (Number(entiers) === 0) valeur /= 2 ** bits - 1;
  else valeur /= 2 ** Number(decimales);
  return { valeur, taille };
}

// The values of a format, null when the bytes are too few. What comes after them is left out.
function lireFormat(format, octets) {
  const repete = format.startsWith('r: ');
  const types = format.replace('r: ', '').split(' ').filter(Boolean);
  const valeurs = [];
  let reste = octets;
  do {
    if (repete && !reste.length) break;
    for (const type of types) {
      const lu = lireType(type, reste);
      if (!lu) return null;
      valeurs.push(lu.valeur);
      reste = reste.slice(lu.taille);
    }
  } while (repete);
  return valeurs;
}

// At most this many decimals, the zeros at the end left out; the + 0 takes the sign off a zero.
const nombre = (valeur, decimales = 1) =>
  String(Math.round(valeur * 10 ** decimales) / 10 ** decimales + 0).replace('.', ',');

const pourcent = ([v]) => `${nombre(v * 100)} %`;
const degres = ([v]) => `${nombre(v)} °C`;
const milliamperes = ([v]) => `${v} mA`;
const leds = ([v]) => `${v} LED`;
// Three bytes for each colour.
const couleurs = ([octets]) => (octets.length % 3 ? null : T.couleurs(octets.length / 3));
const mots =
  (liste) =>
  ([v]) => ({ texte: liste[Number(v)] ?? T.code(Number(v)), mot: true });

const membre = (texte, format, dire) => ({ texte, format, dire });
const mesure = (format, dire, texte = R.mesure) => ({ 0x101: membre(texte, format, dire) });

// Every service has them.
const ETAT = { 0x103: membre(R.etat, 'u16 u16', mots(M.etats)) };
const CHANGEMENT = { 0x04: membre(E.etat, 'u16 u16', mots(M.etats)) };
// Of the sensors that sleep. It is not in the table: it comes from the base of all the services.
const VEILLE = { 0x001: membre(R.mode, 'u8', ([v]) => mots(M.veille)([v ? 1 : 0])) };

const service = (cle, { registres = {}, commandes = {}, evenements = {} } = {}) => {
  const [article, nom] = T.services[cle];
  return {
    nom,
    article,
    registres: { ...ETAT, ...registres },
    commandes,
    evenements: { ...CHANGEMENT, ...evenements },
  };
};
const capteur = (cle, format, dire) =>
  service(cle, { registres: { ...VEILLE, ...mesure(format, dire) } });

// The bytes of the colours, three for each, of the light programs that are read here, or null for
// another one: setall, then show, with one colour for each LED (the libraries) or one for the whole
// strip (the explorer of MakeCode).
export function couleursDuRuban(octets) {
  const debut = { 0xc0: 3, 0xc1: 2 }[octets[1]];
  const n = octets[1] === 0xc1 ? 1 : octets[2];
  if (octets[0] !== 0xd0 || !debut || octets.length !== debut + 3 * n + 2) return null;
  return octets.slice(debut, debut + 3 * n);
}

function programmeDuRuban([octets]) {
  const couleurs = couleursDuRuban(octets);
  return couleurs ? T.affichage(couleurs.length / 3) : T.programme;
}

// Steps of [units of 8 ms, strength].
function vibration(pas) {
  let ms = 0;
  let force = 0;
  for (let i = 0; i < pas.length; i += 2) {
    ms += pas[i] * 8;
    force = Math.max(force, pas[i + 1]);
  }
  return ms && force ? T.vibration(ms, pourcent([force])) : T.finVibration;
}

const SERVICES = {
  0: service('controle', {
    registres: {
      0x181: membre(
        R.produit,
        'u32',
        ([v]) => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`,
      ),
    },
    commandes: {
      0x00: membre(T.demandeServices, ''),
      0x81: membre(T.identification, ''),
    },
  }),
  // The axes are those that the module sends; the library turns them.
  0x1f140409: service('accelerometre', {
    registres: {
      ...VEILLE,
      0x101: {
        ...membre(R.mesure, 'i12.20 i12.20 i12.20', (axes) =>
          axes.map((v, i) => `${'xyz'[i]} ${nombre(v, 2)} g`).join(', '),
        ),
        note: T.axes,
      },
    },
    // Without the direction, which the library names otherwise.
    evenements: {
      0x81: membre(E.inclinaison, ''),
      0x82: membre(E.inclinaison, ''),
      0x83: membre(E.inclinaison, ''),
      0x84: membre(E.inclinaison, ''),
      0x85: membre(E.retournement, ''),
      0x86: membre(E.retournement, ''),
      0x87: membre(E.chute, ''),
      0x88: membre(E.force(3), ''),
      0x89: membre(E.force(6), ''),
      0x8a: membre(E.force(8), ''),
      0x8b: membre(E.secousse, ''),
      0x8c: membre(E.force(2), ''),
    },
  }),
  0x1421bac7: capteur('temperature', 'i22.10', degres),
  0x16c810b8: capteur('humidite', 'u22.10', ([v]) => `${nombre(v)} %`),
  0x183fc4a2: service('vibreur', {
    commandes: { 0x80: membre(vibration, 'r: u8 u0.8') },
  }),
  0x1473a263: service('bouton', {
    registres: mesure('u0.16', pourcent, R.pression),
    evenements: {
      0x01: membre(E.appui, ''),
      0x02: membre(E.relachement, 'u32'),
      0x81: membre(E.appuiMaintenu, 'u32'),
    },
  }),
  0x17dc9a1c: capteur('lumiere', 'u0.16', pourcent),
  0x126c4cb2: capteur('lumiereReflechie', 'u0.16', pourcent),
  0x12fe180f: service('aimant', {
    // The sign tells the pole; the library takes it off.
    registres: { 0x101: { ...membre(R.mesure, 'i1.15', pourcent), note: T.pole } },
    evenements: { 0x01: membre(E.aimantLa, ''), 0x02: membre(E.aimantParti, '') },
  }),
  0x1d4aa3b3: capteur('humiditeDuSol', 'u0.16', pourcent),
  0x1fa4c95a: service('alimentation', {
    registres: { 0x181: membre(R.etat, 'u8', mots(M.alimentation)) },
    evenements: { 0x03: membre(E.etat, 'u8', mots(M.alimentation)) },
  }),
  0x183fe656: service('relais', {
    registres: { 0x001: membre(R.etat, 'bool', mots(M.actif)) },
  }),
  0x1609d4f0: service('led', {
    registres: {
      0x001: membre(R.luminosite, 'u0.8', pourcent),
      0x002: membre(R.leds, 'b', couleurs),
      0x007: membre(R.courant, 'u16', milliamperes),
      0x182: membre(R.nombreDeLed, 'u16', leds),
    },
  }),
  0x126f00e0: service('ruban', {
    registres: {
      0x001: membre(R.luminosite, 'u0.8', pourcent),
      0x007: membre(R.courant, 'u16', milliamperes),
      0x081: membre(R.nombreDeLed, 'u16', leds),
    },
    commandes: { 0x81: membre(programmeDuRuban, 'b') },
  }),
  0x10fa29c9: service('codeur', { registres: mesure('i32', ([v]) => T.crans(v), R.position) }),
  0x12fc9103: service('servo', {
    registres: {
      0x001: membre(R.moteur, 'bool', mots(M.actif)),
      0x002: membre(R.angle, 'i16.16', ([v]) => `${nombre(v)}°`),
    },
  }),
  0x1f274746: service('potentiometre', { registres: mesure('u0.16', pourcent, R.position) }),
  0x1e9778c5: capteur('ph', 'u4.12', ([v]) => `pH ${nombre(v)}`),
  0x141a6b8a: capteur('distance', 'u16.16', ([v]) => `${nombre(v * 100)} cm`),
};

// { nom, article, registres, commandes, evenements } or null. Each of the last three is, by
// number, { texte, format, dire?, note? }: what it is, and note, a sentence to add after its
// value. The texte of a command may be a function of its values.
export const serviceDe = (classe) => SERVICES[classe] ?? null;

function valeur(membreLu, octets) {
  const valeurs = membreLu?.dire && lireFormat(membreLu.format, octets);
  const dit = valeurs && membreLu.dire(valeurs);
  if (!dit) return null;
  return typeof dit === 'string' ? { texte: dit } : dit;
}

// { texte, mot? }: what a register holds, as it is shown; mot: true for a word, which a sentence
// quotes. null when the register is not known or the bytes do not fit its format.
export const valeurDe = (classe, numero, octets) =>
  valeur(serviceDe(classe)?.registres[numero], octets);

// The same for what an event tells beside itself.
export const valeurDeLEvenement = (classe, code, octets) =>
  valeur(serviceDe(classe)?.evenements[code], octets);

// What a command asks, or null.
export function texteDeLaCommande(classe, commande, octets) {
  const connue = serviceDe(classe)?.commandes[commande];
  if (typeof connue?.texte !== 'function') return connue?.texte ?? null;
  const valeurs = lireFormat(connue.format, octets);
  return valeurs && connue.texte(valeurs);
}
