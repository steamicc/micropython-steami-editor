// What the board draws from its battery, in mA, for the gauge (bq27441.mjs): a base, plus
// the LEDs that are on, the light of the screen and the buzzer while it sounds. Measured on
// a V1c on battery (2026-12-23, one board, Bluetooth off, the gauge itself), to about 1 mA.
import { PALETTE } from '../palette.mjs';

export const BASE_MA = 75;
// Red, green, blue, each at full brightness, as the firmware drives it. They add up.
export const LED_MA = [9, 14, 13];
// The whole screen white, over the black one: the backlight, which draws the most, stays on in both.
export const ECRAN_MA = 0.5;
// At 440 Hz.
export const BUZZER_MA = 63;

const LIGNES = 240;
const PIXELS = LIGNES * LIGNES;
const OCTETS_PAR_LIGNE = LIGNES / 2;
// Light of a pixel, from 0 (black) to 1 (white), by index of the palette.
const LUMIERE = PALETTE.map(([r, v, b]) => (r + v + b) / (3 * 255));
// Light of the two pixels of a byte: the left one in the high bits.
const LUMIERE_OCTET = Float64Array.from(
  { length: 256 },
  (_, o) => LUMIERE[o >> 4] + LUMIERE[o & 0x0f],
);

// leds(): bits 1 red, 2 green, 4 blue; sonne(): true while the buzzer sounds.
export function creerConsommation({ leds, sonne }) {
  const parLigne = new Float64Array(LIGNES);
  let totale = 0;
  return {
    // octets: whole rows of the image, from the row y, as memoire.montrer() takes them.
    afficher(octets, y) {
      const n = Math.min(octets.length / OCTETS_PAR_LIGNE, LIGNES - y);
      for (let ligne = 0; ligne < n; ligne++) {
        let somme = 0;
        const debut = ligne * OCTETS_PAR_LIGNE;
        for (let i = debut; i < debut + OCTETS_PAR_LIGNE; i++) somme += LUMIERE_OCTET[octets[i]];
        totale += somme - parLigne[y + ligne];
        parLigne[y + ligne] = somme;
      }
    },
    courant() {
      const bits = leds();
      const allumees = LED_MA.reduce((somme, ma, i) => somme + (bits & (1 << i) ? ma : 0), 0);
      return BASE_MA + allumees + (ECRAN_MA * totale) / PIXELS + (sonne() ? BUZZER_MA : 0);
    },
  };
}
