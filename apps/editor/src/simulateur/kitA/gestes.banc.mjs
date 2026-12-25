// What a pupil does with the modules of kit A and sees of them, for the tests and the scenarios:
// wherever these modules live, a test asks for them here. Their buttons are those of the page
// (creerMemoire(), appuyer() and relacher()).
import { EMPLACEMENTS } from '../puces/jacdac.mjs';

// cle: 'Slider1', 'RotaryButton2'... A sensor of the panel is not one.
export const estDuKit = (cle) => EMPLACEMENTS.some((e) => e.cle === cle);

export const creerGestes = ({ page }) => ({
  // valeur: 0 to 100, or the position of a Rotary Button, in clicks.
  regler: (cle, valeur) => page.regler(cle, valeur),
  brancher: (cle, oui) => page.brancherJacdac(cle, oui),
  // Those of the program: [{ cle, nom, branche, identifie (it blinks), anneau: { pixels,
  // luminosite (0 to 255) } or null }].
  modules: () =>
    page.lireJacdac().modules.map(({ cle, nom, branche, identifie, anneau = null }) => ({
      ...{ cle, nom, branche, identifie, anneau },
    })),
});
