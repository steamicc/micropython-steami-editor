// The modules of kit A, plugged when a program that names them starts. One that has been played stays
// until the page closes, unplugged when the program does not name it: its cursor is kept.
import { nomsDesModules } from '../modulesJacdac.mjs';
import { EMPLACEMENTS } from '../puces/jacdac.mjs';
import aimant from './aimant.mjs';
import anneau from './anneau.mjs';
import bouton from './bouton.mjs';
import { jouer } from './jouer.mjs';
import lumiere from './lumiere.mjs';
import rotatif from './rotatif.mjs';
import slider from './slider.mjs';

// By their kind, that of EMPLACEMENTS.
export const DESCRIPTIONS = Object.freeze({
  KeycapButton: bouton,
  RotaryButton: rotatif,
  Slider: slider,
  LightSensor: lumiere,
  MagnetSensor: aimant,
  RgbRing: anneau,
});

// undefined for a sensor of the board.
export const genreDe = (cle) => EMPLACEMENTS.find((e) => e.cle === cle)?.genre;

// modules: [{ cle }], in the order of EMPLACEMENTS.
const rangDe = ({ cle }) => EMPLACEMENTS.findIndex((e) => e.cle === cle);
export const enOrdre = (modules) => [...modules].sort((a, b) => rangDe(a) - rangDe(b));

// externes: creerModulesExternes(). surChangement(): what the panel of a module shows changed;
// externes tells itself when one is plugged, unplugged, or blinks.
export function creerModulesKitA({
  externes,
  descriptions = DESCRIPTIONS,
  surChangement = () => {},
}) {
  const joues = new Map(); // key of EMPLACEMENTS -> jouer()
  let noms = {}; // key -> name, of those of the last program
  let liste = Object.freeze([]);
  let lue = null; // externes.liste, when liste was made

  const connait = (genre) => Object.hasOwn(descriptions, genre);

  function changer() {
    lue = null;
    surChangement();
  }
  function poser(cle) {
    const options = { externes, emplacement: cle, surChangement: changer };
    joues.set(cle, jouer(descriptions[genreDe(cle)], options));
  }
  const controleDe = (cle, voulu) => joues.get(cle)?.controles.find(({ type }) => type === voulu);
  const curseurDe = (cle) => controleDe(cle, 'curseur');

  return {
    connait,
    // [{ cle: 'Slider1', genre, nom ('Slider 1' when there are two), branche, identifie, panneau }],
    // those of the last program, in the order of EMPLACEMENTS. panneau: jouer(). The same array as
    // long as nothing changed.
    get liste() {
      if (lue === externes.liste) return liste;
      lue = externes.liste;
      liste = Object.freeze(
        Object.keys(noms).flatMap((cle) => {
          const panneau = joues.get(cle);
          // Not played yet: this may be read while accorder() works.
          return (panneau?.modules ?? []).map(({ branche, identifie }) =>
            Object.freeze({
              cle,
              genre: genreDe(cle),
              nom: noms[cle],
              branche,
              identifie,
              panneau,
            }),
          );
        }),
      );
      return liste;
    },
    // By the pupil.
    brancher: (cle, oui) => joues.get(cle)?.brancherModule(cle, oui),
    // Its cursor, which it has once a program has named it.
    regler(cle, valeur) {
      const curseur = curseurDe(cle);
      if (curseur) joues.get(cle).agir(curseur.id, valeur);
    },
    reglage: (cle) => curseurDe(cle)?.valeur,
    // Its button, held or released, even once no program names it. False: it has none here.
    presser(cle, appuye) {
      const touche = controleDe(cle, 'touche');
      if (touche) joues.get(cle).agir(touche.id, appuye);
      return Boolean(touche);
    },
    // Something starts, with the modules cles, in the order of EMPLACEMENTS. neuf: a program, for
    // which they are all started afresh, one that an error has stopped being played again from its
    // start; one that the pupil has unplugged stays so, as long as each program names it. For a
    // line of the console, nothing moves.
    // Gives those that have no description. All is in externes.etat() when it returns.
    accorder(cles, { neuf }) {
      const connues = cles.filter((cle) => connait(genreDe(cle)));
      if (neuf) {
        const tous = nomsDesModules(cles);
        const avant = noms;
        noms = Object.fromEntries(connues.map((cle) => [cle, tous[cle]]));
        for (const [cle, joue] of joues)
          if (!connues.includes(cle)) joue.brancherModule(cle, false);
        for (const cle of connues) {
          const joue = joues.get(cle);
          if (joue && !joue.arret) joue.repartir({ revient: !Object.hasOwn(avant, cle) });
          else {
            joue?.fermer();
            poser(cle);
          }
        }
        changer();
      }
      return cles.filter((cle) => !connues.includes(cle));
    },
  };
}
