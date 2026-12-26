// What a pupil does with the modules of kit A and sees of them, for the tests and the scenarios:
// wherever these modules live, a test asks for them here. Their buttons are those of the page
// (creerMemoire(), appuyer() and relacher()).
import { enOrdre, genreDe } from './modulesKitA.mjs';

// cle: 'Slider1', 'RotaryButton2'... A sensor of the panel is not one.
export const estDuKit = (cle) => genreDe(cle) !== undefined;

// page: creerMemoire(), for those of the engine. kit: creerModulesKitA().
export const creerGestes = ({ page, kit }) => ({
  // valeur: 0 to 100, or the position of a Rotary Button, in clicks.
  regler: (cle, valeur) =>
    kit.connait(genreDe(cle)) ? kit.regler(cle, valeur) : page.regler(cle, valeur),
  brancher: (cle, oui) =>
    kit.connait(genreDe(cle)) ? kit.brancher(cle, oui) : page.brancherJacdac(cle, oui),
  // Those of the program: [{ cle, nom, branche, identifie (it blinks), anneau: { pixels,
  // luminosite (0 to 255) } or null }].
  modules: () =>
    enOrdre([...page.lireJacdac().modules, ...kit.liste]).map(
      ({ cle, nom, branche, identifie, anneau = null }) => ({
        ...{ cle, nom, branche, identifie, anneau },
      }),
    ),
});
