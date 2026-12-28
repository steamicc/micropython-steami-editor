// Du .hex que compile MakeCode aux octets à écrire sur la carte : trois fois plus court, donc trois
// fois plus vite envoyé. Même règle que l'éditeur MakeCode (makecode-steami, pxt-steami/editor/hex.ts).
// La copie du projet que porte le .hex n'est pas dans la mémoire flash : elle est laissée de côté.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';

const DEBUT_FLASH = 0x08000000;
const TAILLE_FLASH = 0x100000;

/** Les octets de la mémoire flash, depuis son début. Lève une erreur si le fichier n'est pas pour la carte. */
export function octetsDuHex(hex) {
  const refus = () =>
    new ErreurLecteur('Le fichier compilé par MakeCode n’est pas pour cette carte.');
  const morceaux = [];
  let base = 0;
  let fin = 0;
  for (const ligne of hex.split(/\r?\n/)) {
    if (ligne[0] !== ':') continue;
    const trame = Uint8Array.from({ length: (ligne.length - 1) >> 1 }, (_, i) =>
      Number.parseInt(ligne.slice(1 + 2 * i, 3 + 2 * i), 16),
    );
    const type = trame[3];
    const octets = trame.subarray(4, 4 + trame[0]);
    if (type === 1) break;
    if (type === 2) base = ((octets[0] << 8) | octets[1]) * 16;
    if (type === 4) base = ((octets[0] << 8) | octets[1]) * 65536;
    if (type !== 0) continue;
    const adresse = base + ((trame[1] << 8) | trame[2]) - DEBUT_FLASH;
    if (adresse < 0 || adresse + octets.length > TAILLE_FLASH) throw refus();
    morceaux.push([adresse, octets]);
    fin = Math.max(fin, adresse + octets.length);
  }
  // La carte démarre avec les premiers octets.
  if (!morceaux.some(([adresse]) => adresse === 0)) throw refus();
  const image = new Uint8Array(fin).fill(0xff);
  for (const [adresse, octets] of morceaux) image.set(octets, adresse);
  return image;
}
