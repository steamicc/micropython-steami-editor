// What a pupil does with the modules of kit A and sees of them, for the tests and the scenarios:
// wherever these modules live, a test asks for them here.
import { enOrdre, genreDe } from './modulesKitA.mjs';

// cle: 'Slider1', 'RotaryButton2'... A sensor of the panel is not one.
export const estDuKit = (cle) => genreDe(cle) !== undefined;

// The knob of a Rotary Button is turned click by click, from where it is.
function tourner(kit, cle, position) {
  const panneau = kit.liste.find((m) => m.cle === cle)?.panneau;
  if (!panneau) return;
  const { valeur } = panneau.controles.find(({ id }) => id === 'position');
  const crans = position - parseInt(valeur.replace('−', '-'), 10);
  for (let n = Math.abs(crans); n > 0; n--) panneau.agir(crans < 0 ? 'gauche' : 'droite', null);
}

// What the row of a RGB Ring shows: 3 bytes for each LED, 0 for those that are not written.
function anneauDe({ controles }) {
  const leds = controles.find(({ type }) => type === 'leds');
  if (!leds) return null;
  return {
    pixels: Array.from({ length: 3 * leds.nombre }, (_, i) => leds.valeur[i] ?? 0),
    luminosite: Math.round(255 * leds.luminosite),
  };
}

// page: creerMemoire(), for those of the engine. kit: creerModulesKitA().
export const creerGestes = ({ page, kit }) => ({
  // valeur: 0 to 100, or the position of a Rotary Button, in clicks.
  regler(cle, valeur) {
    if (genreDe(cle) === 'RotaryButton') tourner(kit, cle, valeur);
    else if (kit.connait(genreDe(cle))) kit.regler(cle, valeur);
    else page.regler(cle, valeur);
  },
  appuyer: (cle) => kit.presser(cle, true),
  relacher: (cle) => kit.presser(cle, false),
  brancher: (cle, oui) =>
    kit.connait(genreDe(cle)) ? kit.brancher(cle, oui) : page.brancherJacdac(cle, oui),
  // Those of the program: [{ cle, nom, branche, identifie (it blinks), anneau: { pixels,
  // luminosite (0 to 255) } or null }].
  modules: () =>
    enOrdre([...page.lireJacdac().modules, ...kit.liste]).map(
      ({ cle, nom, branche, identifie, panneau, anneau = panneau ? anneauDe(panneau) : null }) => ({
        ...{ cle, nom, branche, identifie, anneau },
      }),
    ),
});
