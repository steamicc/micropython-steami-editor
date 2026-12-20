// The settings of the simulated sensors, in the order of the panel. id: the name that
// the controller knows (simulateur.mjs); classe: the class of steami that reads it.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.simulateurCapteurs;

export const CAPTEURS = Object.freeze([
  { id: 'temperature', classe: 'Temperature', min: -10, max: 50, pas: 0.1, ...T.temperature },
  { id: 'humidite', classe: 'Humidity', min: 0, max: 100, pas: 1, ...T.humidite },
  { id: 'pression', classe: 'Pressure', min: 950, max: 1050, pas: 1, ...T.pression },
]);
