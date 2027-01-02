// The settings of the simulated sensors, in the order of the panel. id: the name that
// the controller knows (simulateur.mjs); classes: those of steami that read it; action: a
// button, that starts something for a while (mouvement.mjs), instead of a cursor; bascule: a
// button that sets a cursor to one of two values, and back; crans: the values of the notches
// of a cursor, when they are not evenly spaced, in place of min, max and pas.
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { DISTANCE_MAX } from './puces/vl53l1x.mjs';

const T = TEXTES.simulateurCapteurs;

const MOUVEMENT = ['Accelerometer', 'Gyroscope'];
const CHAMP = ['Magnetometer', 'Compass'];
const DISTANCE = ['Distance', 'Proximity'];
const MICRO = ['Microphone'];

// A small magnet: measured on a V1c, about 300 µT a few centimetres away, 2000 and more
// against the board. A tenth of the first is enough to disturb the compass: one µT a notch
// there, then larger steps.
const CRANS_AIMANT = Object.freeze([
  ...Array.from({ length: 100 }, (_, i) => i),
  ...Array.from({ length: 40 }, (_, i) => 100 + 10 * i),
  ...Array.from({ length: 51 }, (_, i) => 500 + 50 * i),
]);

// The drivers of the library that a program may import without steami, and the classes of steami
// that read the same sensor. Those of the simulated board, a V1c.
export const CLASSES_DU_PILOTE = Object.freeze({
  bme280: ['Temperature', 'Humidity', 'Pressure'],
  bq27441: ['Battery'],
  im34dt05: ['Microphone'],
  ism330dl: ['Accelerometer'],
  lis2mdl: ['Magnetometer'],
  vl53l1x: ['Distance'],
});

// The notch of a value set otherwise: the nearest one.
export const cranDe = (crans, valeur) =>
  crans.reduce((r, v, i) => (Math.abs(v - valeur) < Math.abs(crans[r] - valeur) ? i : r), 0);

export const GROUPES_CAPTEURS = Object.freeze(['ambiance', 'mouvement', 'alimentation']);

export const CAPTEURS = Object.freeze([
  {
    id: 'temperature',
    groupe: 'ambiance',
    classes: ['Temperature'],
    min: -10,
    max: 50,
    pas: 0.1,
    ...T.temperature,
  },
  {
    id: 'humidite',
    groupe: 'ambiance',
    classes: ['Humidity'],
    min: 0,
    max: 100,
    pas: 1,
    ...T.humidite,
  },
  {
    id: 'pression',
    groupe: 'ambiance',
    classes: ['Pressure'],
    min: 950,
    max: 1050,
    pas: 1,
    ...T.pression,
  },
  {
    id: 'cap',
    groupe: 'mouvement',
    classes: [...CHAMP, 'Gyroscope'],
    min: 0,
    max: 359,
    pas: 1,
    ...T.cap,
  },
  {
    id: 'tangage',
    groupe: 'mouvement',
    classes: [...MOUVEMENT, ...CHAMP],
    min: -180,
    max: 180,
    pas: 1,
    ...T.tangage,
  },
  {
    id: 'roulis',
    groupe: 'mouvement',
    classes: [...MOUVEMENT, ...CHAMP],
    min: -90,
    max: 90,
    pas: 1,
    ...T.roulis,
  },
  {
    id: 'aimant',
    groupe: 'mouvement',
    classes: CHAMP,
    crans: CRANS_AIMANT,
    ...T.aimant,
  },
  {
    id: 'distance',
    groupe: 'ambiance',
    classes: DISTANCE,
    min: 0,
    max: DISTANCE_MAX,
    pas: 10,
    ...T.distance,
  },
  {
    id: 'batterie',
    groupe: 'alimentation',
    classes: ['Battery'],
    min: 0,
    max: 100,
    pas: 1,
    ...T.batterie,
  },
  // The sound of the room, a tone: the buzzer of the board and a clap add to it.
  { id: 'son', groupe: 'ambiance', classes: MICRO, min: 30, max: 110, pas: 1, ...T.son },
  {
    id: 'frequenceSon',
    groupe: 'ambiance',
    classes: MICRO,
    min: 50,
    max: 4000,
    pas: 10,
    ...T.frequenceSon,
  },
  // Screen down, then up again.
  {
    id: 'retourner',
    groupe: 'mouvement',
    classes: [...MOUVEMENT, ...CHAMP],
    bascule: { capteur: 'tangage', valeurs: [0, 180] },
    ...T.retourner,
  },
  // The USB cable: the battery charges.
  {
    id: 'enCharge',
    groupe: 'alimentation',
    classes: ['Battery'],
    bascule: { capteur: 'enCharge', valeurs: [0, 1] },
    ...T.enCharge,
  },
  // For the calibrations of the compass.
  { id: 'tourner', groupe: 'mouvement', classes: CHAMP, action: true, ...T.tourner },
  { id: 'secousse', groupe: 'mouvement', classes: MOUVEMENT, action: true, ...T.secousse },
  { id: 'chute', groupe: 'mouvement', classes: ['Accelerometer'], action: true, ...T.chute },
  { id: 'claquement', groupe: 'ambiance', classes: MICRO, action: true, ...T.claquement },
  // The crocodile pads, wired to GND or not.
  ...['P24', 'P25', 'P28', 'P29'].map((pad) => ({
    id: `masse${pad}`,
    groupe: 'alimentation',
    classes: ['Pad'],
    bascule: { capteur: `masse${pad}`, valeurs: [0, 1] },
    ...T[`masse${pad}`],
  })),
]);

// Group secondary sensors by usage, omitting any empty group.
export const grouperCapteurs = (capteurs) =>
  GROUPES_CAPTEURS.map((id) => ({
    id,
    nom: TEXTES.simulateurGroupesCapteurs[id],
    capteurs: capteurs.filter((c) => c.groupe === id),
  })).filter((g) => g.capteurs.length > 0);

// The settings of a pin of the edge connector that the program uses (BORD of broches.mjs),
// as those above: its voltage when it reads it with machine.ADC, a wire to GND when it is
// an input.
export const tensionDe = (broche) => ({
  id: `tension${broche}`,
  min: 0,
  max: 3.3,
  pas: 0.01,
  nom: TEXTES.simulateurTension.nom(broche),
  valeur: TEXTES.simulateurTension.valeur,
});
export const masseDe = (broche) => ({
  id: `masse${broche}`,
  bascule: { capteur: `masse${broche}`, valeurs: [0, 1] },
  nom: TEXTES.simulateurMasse(broche),
});
