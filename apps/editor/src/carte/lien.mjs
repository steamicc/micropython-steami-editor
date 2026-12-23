// The serial port as one REPL sees it, until it is cut: an exchange left
// waiting when the board was unplugged must neither write to the next
// connection nor take its bytes.
import { erreurPour } from '@steamicc/board-connection/carte-logique';
import { dire } from '@steamicc/board-connection/dits';

export function lienSerie(carte) {
  let coupe = false;
  return {
    async ecrire(octets) {
      if (coupe) throw erreurPour(dire('sans-carte'), 'sans-carte');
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
