// The places of the Jacdac modules on the line of the board (ligneJacdac.mjs), all of them played by
// the page (modulesExternes.mjs): those of the KittenBot modules of kit A (kitA/), then those of the
// extensions. The library sorts the ids: a place gives the rank of its module in devices().
export { crc16, trame } from './ligneJacdac.mjs';

// A module blinks so long after identify().
export const IDENTIFICATION_MS = 2000;

export const GENRES = Object.freeze([
  'KeycapButton',
  'RotaryButton',
  'Slider',
  'LightSensor',
  'MagnetSensor',
  'RgbRing',
]);

// Two modules of each kind at most: 'Slider1', 'Slider2'...
export const EMPLACEMENTS = Object.freeze(
  GENRES.flatMap((genre) =>
    [1, 2].map((numero) => Object.freeze({ cle: `${genre}${numero}`, genre, numero })),
  ),
);

// 8 bytes, distinct, stable: the first grows with the slot, as the order of devices().
function idDe(rang, premier = 0x10 + 0x13 * rang) {
  const id = [premier];
  let x = 0x9e3779b1 ^ (rang * 0x85ebca6b);
  for (let i = 1; i < 8; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    id.push(x >>> 24);
  }
  return id;
}

// The first announce after the module is powered: spread up to about 518 ms (measured).
const premiereAnnonce = (rang) => 37 + ((rang * 167) % 480);

// The places of the extensions, after those of kit A, the last of which starts with 225.
export const PLACES_EXTERNES = 16;
const PREMIER_EXTERNE = 226;
export function appareilExterne(place) {
  const rang = EMPLACEMENTS.length + place;
  return { id: idDe(rang, PREMIER_EXTERNE + place), premiereAnnonce: premiereAnnonce(rang) };
}

// That of a place of kit A.
export function appareilDuKit(cle) {
  const rang = EMPLACEMENTS.findIndex((e) => e.cle === cle);
  if (rang < 0) throw new Error(`jacdac: unknown module ${cle}`);
  return { id: idDe(rang), premiereAnnonce: premiereAnnonce(rang) };
}
