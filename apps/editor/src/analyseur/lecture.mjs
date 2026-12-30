// Reads the output of the capture script (its format: scriptCapture, in script.mjs). The text comes
// from the REPL and may hold a banner, prompts, CRLF line ends, a traceback, or the marker of the
// bytes that the DAPLink lost.
import { OCTETS_PAR_LIGNE } from './script.mjs';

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

const TABLE_CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});

// The CRC-32 of an ASCII text, as binascii.crc32() gives it.
function crc32(texte) {
  let c = 0xffffffff;
  for (let i = 0; i < texte.length; i += 1) {
    c = TABLE_CRC[(c ^ texte.charCodeAt(i)) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// A line as the board prints it: the text, then its CRC.
export const signer = (texte) => `${texte} ${crc32(texte)}`;

// Reads the lines of a capture of `echantillons` samples, that may come in several times when some
// were lost on the way: a DAPLink whose bytes are not read in time drops them.
// ajouter(texte): what the board sent. aRedemander(): the numbers of the lines to ask for again
// (none when only the header is missing), or null when nothing is missing or nothing can come.
// capture(): { broches, frequence, echantillons, front }, or an ErreurCapture. front: the sample
// at 0 ms, that of the edge of the trigger, or the first one without a trigger.
export function creerLecture({ broches, frequence, echantillons: demandes, declenchement = null }) {
  const lignes = new Map();
  let entete = null;
  let refus = null;

  const octetsAttendus = () => ((entete?.n ?? demandes) + 1) >> 1;
  function manquantes() {
    const nombre = Math.ceil(octetsAttendus() / OCTETS_PAR_LIGNE);
    return Array.from({ length: nombre }, (_, k) => k).filter((k) => !lignes.has(k));
  }

  function lireLigne(ligne) {
    if (ligne.startsWith('LA:AUCUN_FRONT')) {
      refus ??= new ErreurCapture('aucun-front', 'no edge on the trigger pin');
      return;
    }
    if (ligne.startsWith('LA:ERREUR_DMA')) {
      refus ??= new ErreurCapture('dma', ligne);
      return;
    }
    const texte = ligne.slice(0, Math.max(0, ligne.lastIndexOf(' ')));
    if (!texte || signer(texte) !== ligne) return;
    const debut = /^LA:DEBUT (\d+) \d+ (\d+) (\d+)$/.exec(texte);
    if (debut) {
      const [n, premier, avant] = debut.slice(1).map(Number);
      if (premier < n && avant < n) entete = { n, premier, avant };
      return;
    }
    const donnees = /^(\d+) ([A-Za-z0-9+/]+=*)$/.exec(texte);
    if (donnees) lignes.set(Number(donnees[1]), decoder(donnees[2]));
  }

  return {
    ajouter(texte) {
      for (const ligne of texte.split(/\r?\n/)) lireLigne(ligne.trim());
    },
    aRedemander() {
      if (refus) return null;
      const liste = manquantes();
      return entete && !liste.length ? null : liste;
    },
    capture() {
      if (refus) throw refus;
      if (!entete) throw new ErreurCapture('incomplet', 'no capture header');
      if (manquantes().length) throw new ErreurCapture('incomplet', 'missing samples');
      const { n, premier, avant } = entete;
      const octets = new Uint8Array(octetsAttendus());
      for (let debut = 0; debut < octets.length; debut += OCTETS_PAR_LIGNE) {
        const bloc = lignes.get(debut / OCTETS_PAR_LIGNE);
        if (bloc.length !== Math.min(OCTETS_PAR_LIGNE, octets.length - debut)) {
          throw new ErreurCapture('incomplet', 'missing or surplus samples');
        }
        octets.set(bloc, debut);
      }
      // A ring: its first sample is `premier`.
      const echantillons = Uint8Array.from({ length: n }, (_, i) => {
        const j = (i + premier) % n;
        return (octets[j >> 1] >> (j & 1 ? 4 : 0)) & 0x0f;
      });
      const front = declenchement ? placerFront(echantillons, declenchement, broches, avant) : 0;
      return { broches, frequence, echantillons, front };
    },
  };
}
