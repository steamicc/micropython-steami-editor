// What the simulated board shows, from what the controller gives (simulateur.mjs).
import { PALETTE } from './palette.mjs';

// The pixels of the screen, red, green, blue and alpha, for ImageData.
export function pixelsDe(image) {
  const pixels = new Uint8ClampedArray(image.length * 8);
  let i = 0;
  const poser = (couleur) => {
    const [rouge, vert, bleu] = PALETTE[couleur];
    pixels[i++] = rouge;
    pixels[i++] = vert;
    pixels[i++] = bleu;
    pixels[i++] = 255;
  };
  for (const octet of image) {
    poser(octet >> 4);
    poser(octet & 15);
  }
  return pixels;
}

// red 1, green 2, blue 4. Keys of TEXTES.simulateurLed, and of simulateur.css.
export const COULEURS_LED = Object.freeze([
  'eteinte',
  'rouge',
  'verte',
  'jaune',
  'bleue',
  'magenta',
  'cyan',
  'blanche',
]);
export const couleurLed = ({ rouge, vert, bleu }) => COULEURS_LED[rouge + 2 * vert + 4 * bleu];

// A pixel of a RGB Ring, [red, green, blue] from 0 to 255, as one of COULEURS_LED: each
// channel lit from half of it.
const MOITIE = 128;
export const couleurPixel = ([rouge, vert, bleu]) =>
  couleurLed({ rouge: rouge >= MOITIE, vert: vert >= MOITIE, bleu: bleu >= MOITIE });

// The colour that the page draws for a pixel at luminosite (u0.8): the eye sees a LED at
// 10 % far brighter than a tenth of it, so the drawing follows a gamma of 2.2.
export function couleurAffichee([rouge, vert, bleu], luminosite) {
  const facteur = (luminosite / 255) ** (1 / 2.2);
  const canal = (c) => Math.round(c * facteur);
  return `rgb(${canal(rouge)}, ${canal(vert)}, ${canal(bleu)})`;
}
