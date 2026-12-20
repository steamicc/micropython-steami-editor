// The settings of the simulated sensors, in the order of the panel. id: the name that
// the controller knows (simulateur.mjs); classes: those of steami that read it; action: a
// button, that starts something for a while (mouvement.mjs), instead of a cursor; bascule: a
// button that sets a cursor to one of two values, and back.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.simulateurCapteurs;

const MOUVEMENT = ['Accelerometer', 'Gyroscope'];

export const CAPTEURS = Object.freeze([
  { id: 'temperature', classes: ['Temperature'], min: -10, max: 50, pas: 0.1, ...T.temperature },
  { id: 'humidite', classes: ['Humidity'], min: 0, max: 100, pas: 1, ...T.humidite },
  { id: 'pression', classes: ['Pressure'], min: 950, max: 1050, pas: 1, ...T.pression },
  { id: 'tangage', classes: MOUVEMENT, min: -180, max: 180, pas: 1, ...T.tangage },
  { id: 'roulis', classes: MOUVEMENT, min: -90, max: 90, pas: 1, ...T.roulis },
  // Screen down, then up again.
  {
    id: 'retourner',
    classes: MOUVEMENT,
    bascule: { capteur: 'tangage', valeurs: [0, 180] },
    ...T.retourner,
  },
  { id: 'secousse', classes: MOUVEMENT, action: true, ...T.secousse },
  { id: 'chute', classes: ['Accelerometer'], action: true, ...T.chute },
]);
