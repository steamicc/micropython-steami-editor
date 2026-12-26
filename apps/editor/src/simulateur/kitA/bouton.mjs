// The Keycap Button of kit A, described as an extension (docs/interface.md of steamicc/
// steami-simulator-extensions): alone in its file, it also runs in the room of an extension.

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
  nom: 'Keycap Button',
  branchements: ['jacdac'],
  utile: { classes: ['KeycapButton'], parObjet: true },
  demarrer({ jacdac, panneau, garder }) {
    const module = jacdac.brancher({ produit: 926152985, services: ['button'] });
    const appui = creerAppui(module.services[0], garder);
    panneau.decrire([{ type: 'touche', id: 'appuyer', nom: 'Appuyer', action: appui.changer }]);
    // Plugged again, its register is at 0: the pupil may still hold it, and its time starts again.
    module.surBranchement((oui) => {
      appui.couper();
      if (oui && panneau.lire('appuyer')) appui.changer(true);
    });
  },
};
