// The settings of the simulated sensors, in the order of the panel. id: the name that
// the controller knows (simulateur.mjs); classes: those of steami that read it; action: a
// button, that starts something for a while (mouvement.mjs), instead of a cursor; bascule: a
// button that sets a cursor to one of two values, and back.
import { TEXTES } from '../textes/fr.mjs';
import { DISTANCE_MAX } from './puces/vl53l1x.mjs';

const T = TEXTES.simulateurCapteurs;

const MOUVEMENT = ['Accelerometer', 'Gyroscope'];
const CHAMP = ['Magnetometer', 'Compass'];
const DISTANCE = ['Distance', 'Proximity'];
const MICRO = ['Microphone'];

export const CAPTEURS = Object.freeze([
  { id: 'temperature', classes: ['Temperature'], min: -10, max: 50, pas: 0.1, ...T.temperature },
  { id: 'humidite', classes: ['Humidity'], min: 0, max: 100, pas: 1, ...T.humidite },
  { id: 'pression', classes: ['Pressure'], min: 950, max: 1050, pas: 1, ...T.pression },
  { id: 'cap', classes: [...CHAMP, 'Gyroscope'], min: 0, max: 359, pas: 1, ...T.cap },
  { id: 'tangage', classes: [...MOUVEMENT, ...CHAMP], min: -180, max: 180, pas: 1, ...T.tangage },
  { id: 'roulis', classes: [...MOUVEMENT, ...CHAMP], min: -90, max: 90, pas: 1, ...T.roulis },
  { id: 'aimant', classes: CHAMP, min: 0, max: 120, pas: 1, ...T.aimant },
  { id: 'distance', classes: DISTANCE, min: 0, max: DISTANCE_MAX, pas: 10, ...T.distance },
  { id: 'batterie', classes: ['Battery'], min: 0, max: 100, pas: 1, ...T.batterie },
  // The sound of the room, a tone: the buzzer of the board and a clap add to it.
  { id: 'son', classes: MICRO, min: 30, max: 110, pas: 1, ...T.son },
  { id: 'frequenceSon', classes: MICRO, min: 50, max: 4000, pas: 10, ...T.frequenceSon },
  // Screen down, then up again.
  {
    id: 'retourner',
    classes: [...MOUVEMENT, ...CHAMP],
    bascule: { capteur: 'tangage', valeurs: [0, 180] },
    ...T.retourner,
  },
  // The USB cable: the battery charges.
  {
    id: 'enCharge',
    classes: ['Battery'],
    bascule: { capteur: 'enCharge', valeurs: [0, 1] },
    ...T.enCharge,
  },
  // For the calibrations of the compass.
  { id: 'tourner', classes: CHAMP, action: true, ...T.tourner },
  { id: 'secousse', classes: MOUVEMENT, action: true, ...T.secousse },
  { id: 'chute', classes: ['Accelerometer'], action: true, ...T.chute },
  { id: 'claquement', classes: MICRO, action: true, ...T.claquement },
]);
