// The line of the panel for what drives a pin: a PWM, or a servo when it has the frame of
// one (a pulse of 0.4 to 2.6 ms every 20 ms or so).
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';

const nombre = (n, decimales) =>
  n.toLocaleString('fr-FR', { maximumFractionDigits: decimales, useGrouping: false });

function frequenceEcrite(hz) {
  if (hz >= 1000) return `${nombre(hz / 1000, 2)} kHz`;
  return `${nombre(hz, hz < 10 ? 1 : 0)} Hz`;
}

// signal: { broche, frequence, rapport } of lireBroches() (memoire.mjs).
export function decrireSignal({ broche, frequence, rapport }) {
  const largeur = (rapport / frequence) * 1000; // ms
  if (frequence >= 40 && frequence <= 60 && largeur >= 0.4 && largeur <= 2.6) {
    return TEXTES.simulateurServo(broche, nombre(largeur, 2));
  }
  return TEXTES.simulateurPwm(broche, frequenceEcrite(frequence), nombre(rapport * 100, 0));
}
