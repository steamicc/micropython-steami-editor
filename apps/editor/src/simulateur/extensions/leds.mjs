// The LEDs of the panel of an extension: where each one is drawn and its colour, for
// PanneauExtension.jsx, and the sentence that says them.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { couleurAffichee } from '../peinture.mjs';

const T = TEXTES.simulateurExtensions;

// In the unit of the drawing, where a LED has a radius of 9 with its glow (Led.jsx).
const PAS = 20; // from one to the next
const PAR_LIGNE = 20;
const LIGNE = 28;
const RAYON_MIN = 36; // of a ring: that of the kit A, with its 8 LEDs
const MARGE = 14; // around it

function anneau(nombre) {
  const rayon = Math.max(RAYON_MIN, (nombre * PAS) / (2 * Math.PI));
  const centre = rayon + MARGE;
  return {
    largeur: 2 * centre,
    hauteur: 2 * centre,
    // Clockwise from the top.
    place(i) {
      const angle = (2 * Math.PI * i) / nombre;
      return { x: centre + rayon * Math.sin(angle), y: centre - rayon * Math.cos(angle) };
    },
  };
}

const bande = (nombre) => ({
  largeur: PAS * Math.min(nombre, PAR_LIGNE),
  hauteur: LIGNE * Math.ceil(nombre / PAR_LIGNE),
  place: (i) => ({
    x: PAS * ((i % PAR_LIGNE) + 0.5),
    y: LIGNE * (Math.floor(i / PAR_LIGNE) + 0.5),
  }),
});

// A control « leds » (controle.mjs) -> { largeur, hauteur, leds: [{ x, y, couleur }] }. A LED that
// valeur does not reach is off; what goes beyond the last one is not drawn.
export function ledsDe({ forme, nombre, valeur, luminosite }) {
  const { largeur, hauteur, place } = (forme === 'anneau' ? anneau : bande)(nombre);
  const canal = (i) => valeur[i] ?? 0;
  const leds = Array.from({ length: nombre }, (_, i) => ({
    ...place(i),
    couleur: couleurAffichee([canal(3 * i), canal(3 * i + 1), canal(3 * i + 2)], 255 * luminosite),
  }));
  return { largeur, hauteur, leds };
}

export const ledsEcrites = ({ nom, nombre, luminosite }) =>
  T.leds(nom, nombre, Math.round(100 * luminosite));
