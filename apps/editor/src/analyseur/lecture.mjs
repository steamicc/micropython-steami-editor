// Reads the output of the capture script (see script.mjs): `LA:DEBUT <n>
// <flags> <first> <before>`, base64 lines of packed samples (one nibble per
// sample, first sample in the low nibble), `LA:FIN`; or `LA:AUCUN_FRONT`; or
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

// The sample of the edge: the first one at the level of the trigger. The board tells it from its
// clock, a sample or two later than the DMA at the highest frequency.
function placerFront(echantillons, { broche, niveau }, broches, avant) {
  const voie = broches.indexOf(broche);
  const auNiveau = (i) => ((echantillons[i] >> voie) & 1) === niveau;
  let i = avant;
  while (i > 0 && auNiveau(i - 1)) i -= 1;
  // At this level from the first sample: nothing better than what the board says.
  return i > 0 ? i : avant;
}

// Gives { broches, frequence, echantillons, front }: front, the sample at 0 ms, that of the edge
// of the trigger, or the first one without a trigger.
export function lireCapture(texte, { broches, frequence, declenchement = null }) {
  const lignes = texte.split(/\r?\n/).map((l) => l.trim());
  const debut = lignes.findIndex((l) => l.startsWith('LA:DEBUT'));
  const avant = debut === -1 ? lignes : lignes.slice(0, debut);
  if (avant.some((l) => l.startsWith('LA:AUCUN_FRONT'))) {
    throw new ErreurCapture('aucun-front', 'no edge on the trigger pin');
  }
  const dma = avant.find((l) => l.startsWith('LA:ERREUR_DMA'));
  if (dma) throw new ErreurCapture('dma', dma);
  if (debut === -1) throw new ErreurCapture('incomplet', 'no capture header');

  const entete = /^LA:DEBUT (\d+) \d+ (\d+) (\d+)$/.exec(lignes[debut]);
  if (!entete) throw new ErreurCapture('incomplet', 'bad capture header');
  const [n, premier, avantFront] = entete.slice(1).map(Number);
  if (premier >= n || avantFront >= n) throw new ErreurCapture('incomplet', 'bad capture header');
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

  // A ring: its first sample is `premier`.
  const echantillons = new Uint8Array(n);
  let k = n - premier;
  const ajouter = (quartet) => {
    if (k < 2 * n - premier) echantillons[k++ % n] = quartet;
  };
  for (const bloc of octets) {
    for (const octet of bloc) {
      ajouter(octet & 0x0f);
      ajouter(octet >> 4);
    }
  }
  const front = declenchement ? placerFront(echantillons, declenchement, broches, avantFront) : 0;
  return { broches, frequence, echantillons, front };
}
