// For the tests: what the capture script prints (its format: scriptCapture, in script.mjs).
import { signer } from './lecture.mjs';
import { OCTETS_PAR_LIGNE } from './script.mjs';

// octets: the packed samples; n: their number, two per byte by default. lignes: the numbers of
// the lines that are sent, all of them by default; entete: false to leave the header out.
export function fausseSortie({
  octets,
  n = octets.length * 2,
  premier = 0,
  avant = 0,
  lignes,
  entete = true,
}) {
  const nombre = Math.ceil(octets.length / OCTETS_PAR_LIGNE);
  const textes = entete ? [`LA:DEBUT ${n} 0 ${premier} ${avant}`] : [];
  for (const k of lignes ?? Array.from({ length: nombre }, (_, i) => i)) {
    const bloc = octets.slice(k * OCTETS_PAR_LIGNE, (k + 1) * OCTETS_PAR_LIGNE);
    textes.push(`${k} ${btoa(String.fromCharCode(...bloc))}`);
  }
  return textes.map((t) => `${signer(t)}\r\n`).join('');
}
