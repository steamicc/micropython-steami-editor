// The Rotary Button of kit A, described as an extension (docs/interface.md of steamicc/
// steami-simulator-extensions): alone in its file, it also runs in the room of an extension.

const CRANS_PAR_TOUR = 20;

const ecrire = (n) => `${String(n).replace('-', '−')} cran${Math.abs(n) > 1 ? 's' : ''}`;

// --- A held button ------------------------------------------------------------------
// As the module says it: "down", "hold" every 500 ms with the time since then, "up" with that of the
// whole press. Counted on the clock: the timers of a page that was blocked are late, and lost ones
// do not come back. All the holds that are due leave when it wakes up, and before "up".
const MAINTIEN_MS = 500;
// The last ones only: the page keeps 64 events for the program, and "down" is one of them.
const RATTRAPAGE_MAX = 20;

// garder(fn): fn for a timer, whose error is then told (jouer.mjs); a room tells it by itself.
function creerAppui(bouton, garder = (fn) => fn) {
  let debut = null; // of the press, null when it is not held
  let dits = 0; // the holds told
  let minuterie;

  const duree = () => Math.floor(performance.now() - debut);
  function rattraper(ms) {
    const dus = Math.floor(ms / MAINTIEN_MS);
    for (let n = Math.max(dits, dus - RATTRAPAGE_MAX) + 1; n <= dus; n++) {
      bouton.envoyer('hold', n * MAINTIEN_MS);
    }
    dits = dus;
  }
  function attendre() {
    minuterie = setTimeout(
      garder(() => {
        rattraper(duree());
        attendre();
      }),
      (dits + 1) * MAINTIEN_MS - duree(),
    );
    minuterie.unref?.(); // Node, for the tests: it does not wait for a held button
  }
  // Its power is cut: nothing more is said of this press.
  function couper() {
    clearTimeout(minuterie);
    debut = null;
  }

  return {
    couper,
    changer(appuye) {
      if (appuye) {
        debut = performance.now();
        dits = 0;
        bouton.changer('pressure', 1);
        bouton.envoyer('down');
        attendre();
      } else if (debut !== null) {
        const ms = duree();
        rattraper(ms);
        couper();
        bouton.changer('pressure', 0);
        bouton.envoyer('up', ms);
      }
    },
  };
}
// ------------------------------------------------------------------------------------

export default {
  interface: 3,
  nom: 'Rotary Button',
  branchements: ['jacdac'],
  utile: { classes: ['RotaryButton'], parObjet: true },
  demarrer({ jacdac, panneau, garder }) {
    const module = jacdac.brancher({
      services: [
        { service: 'rotaryencoder', valeurs: { clicks_per_turn: CRANS_PAR_TOUR } },
        'button',
      ],
    });
    const [molette, bouton] = module.services;
    const appui = creerAppui(bouton, garder);
    let position = 0; // kept as long as the page, as a cursor
    const tourner = (sens) => () => {
      position += sens;
      molette.changer('position', position);
      panneau.changer('position', { valeur: ecrire(position) });
    };
    panneau.decrire([
      { type: 'valeur', id: 'position', nom: 'Position', valeur: ecrire(position) },
      { type: 'bouton', id: 'gauche', nom: 'Tourner à gauche', action: tourner(-1) },
      { type: 'bouton', id: 'droite', nom: 'Tourner à droite', action: tourner(1) },
      { type: 'touche', id: 'appuyer', nom: 'Appuyer', action: appui.changer },
    ]);
    // Plugged again, its registers are at 0: the knob has not moved, and the pupil may still hold
    // the button, whose time starts again.
    module.surBranchement((oui) => {
      appui.couper();
      if (!oui) return;
      molette.changer('position', position);
      if (panneau.lire('appuyer')) appui.changer(true);
    });
  },
};
