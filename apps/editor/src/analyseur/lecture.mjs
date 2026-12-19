// Reads the output of the capture script (see script.mjs): `LA:DEBUT <n>
// <flags>`, base64 lines of packed samples (one nibble per sample, first
// sample in the low nibble), `LA:FIN`; or `LA:AUCUN_FRONT`; or
// `LA:ERREUR_DMA <flags>`. The text comes from the REPL and may hold a banner,
// prompts, CRLF line ends or a traceback.

export class ErreurCapture extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ErreurCapture';
    this.code = code;
  }
}

function decoder(base64) {
  const binaire = atob(base64);
  const octets = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i += 1) octets[i] = binaire.charCodeAt(i);
  return octets;
}

export function lireCapture(texte, { broches, frequence }) {
  const lignes = texte.split(/\r?\n/).map((l) => l.trim());
  const debut = lignes.findIndex((l) => l.startsWith('LA:DEBUT'));
  const avant = debut === -1 ? lignes : lignes.slice(0, debut);
  if (avant.some((l) => l.startsWith('LA:AUCUN_FRONT'))) {
    throw new ErreurCapture('aucun-front', 'no edge on the trigger pin');
  }
  const dma = avant.find((l) => l.startsWith('LA:ERREUR_DMA'));
  if (dma) throw new ErreurCapture('dma', dma);
  if (debut === -1) throw new ErreurCapture('incomplet', 'no capture header');

  const entete = /^LA:DEBUT (\d+) \d+$/.exec(lignes[debut]);
  if (!entete) throw new ErreurCapture('incomplet', 'bad capture header');
  const n = Number(entete[1]);
  const fin = lignes.indexOf('LA:FIN', debut + 1);
  if (fin === -1) throw new ErreurCapture('incomplet', 'capture not finished');

  const attendus = (n + 1) >> 1;
  const octets = [];
  try {
    for (const ligne of lignes.slice(debut + 1, fin)) {
      if (ligne) octets.push(decoder(ligne));
    }
  } catch {
    throw new ErreurCapture('incomplet', 'invalid base64 data');
  }
  const total = octets.reduce((somme, o) => somme + o.length, 0);
  if (total !== attendus) throw new ErreurCapture('incomplet', 'missing or surplus samples');

  const echantillons = new Uint8Array(n);
  let k = 0;
  for (const bloc of octets) {
    for (const octet of bloc) {
      if (k < n) echantillons[k++] = octet & 0x0f;
      if (k < n) echantillons[k++] = octet >> 4;
    }
  }
  return { broches, frequence, echantillons };
}
