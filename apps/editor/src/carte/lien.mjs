// The serial port as one REPL sees it, until it is cut: an exchange left
// waiting when the board was unplugged must neither write to the next
// connection nor take its bytes.
import { ErreurLecteur, MESSAGE_SANS_CARTE } from '@steamicc/board-connection/carte-logique';

export function lienSerie(carte) {
  let coupe = false;
  return {
    async ecrire(octets) {
      if (coupe) throw new ErreurLecteur(MESSAGE_SANS_CARTE, 'sans-carte');
      return carte.ecrireSerie(octets);
    },
    ecouter: (fn) =>
      carte.ecouterSerie((octets) => {
        if (!coupe) fn(octets);
      }),
    couper() {
      coupe = true;
    },
  };
}
