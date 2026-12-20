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

// red 1, green 2, blue 4. Keys of TEXTES.simulateurLed, and of style.css.
const COULEURS = ['eteinte', 'rouge', 'verte', 'jaune', 'bleue', 'magenta', 'cyan', 'blanche'];
export const couleurLed = ({ rouge, vert, bleu }) => COULEURS[rouge + 2 * vert + 4 * bleu];
