// The lines that the program prints on the serial line, gathered in batches for the page: one
// message a line, with the bytes that the board sends. Nothing is measured: no time, no rate.
import { creerLots } from './journalLots.mjs';
import { commeSurLaCarte } from './paquets.mjs';

// How many messages are kept, by a sending as by the page (simulateur.mjs).
export const MESSAGES_GARDES = 500;

// A line that never ends (print('x', end='') in a loop) would grow without limit: beyond this
// many bytes, it is cut before its next character and goes on in another message.
export const MESSAGE_MAX = 1024;

const [LF, CR] = [10, 13];
// In UTF-8, not the first byte of a character: at most 3 follow the first one.
const suite = (octet) => (octet & 0xc0) === 0x80;

// The bytes of a line, without its end, as the board would have written it (paquets.mjs, as for
// the console): null for one that it does not write. A byte a character, to keep any of them.
function ligneDeLaCarte(octets) {
  let texte = '';
  for (const octet of octets) texte += String.fromCharCode(octet);
  const rendu = commeSurLaCarte(`${texte}\n`);
  if (rendu === `${texte}\n`) return octets;
  return rendu ? Array.from(rendu.slice(0, -1), (c) => c.charCodeAt(0)) : null;
}

// envoyer({ liste, oublies, plages?, ouvert? }): as creerLots(), but nothing leaves by the time
// alone: prendre() is called with each packet of the console, so the list has all that the
// console has. ouvert: the line that is not ended yet, with each batch as long as there is one.
export function creerJournalSerie({ envoyer, horloge, taille = MESSAGES_GARDES }) {
  let ouvert = null;
  let change = false; // ouvert has something that the page has not

  const lots = creerLots({
    ...{ envoyer, horloge, taille, periode: Infinity },
    annexe: {
      attend: () => change,
      presse: () => false,
      prendre() {
        change = false;
        if (!ouvert) return {};
        // A copy: it goes on.
        const [{ sens, octets }] = ouvert.parties;
        return { ouvert: { ...ouvert, parties: [{ sens, octets: octets.slice() }] } };
      },
    },
  });

  function finir(coupe = false) {
    const message = ouvert;
    ouvert = null;
    change = false;
    message.coupe = coupe;
    lots.finir(message);
  }

  function ajouter(octet) {
    if (!ouvert) {
      ouvert = lots.nouveau('SERIE');
      ouvert.parties.push({ sens: 'ecriture', octets: [] });
    }
    ouvert.parties[0].octets.push(octet);
    if (!change) {
      lots.attendre();
      change = true;
    }
  }

  return {
    // A byte that the program writes on stdout. The board sends a \r before each \n, even
    // after one of the program.
    octet(octet) {
      const longueur = ouvert?.parties[0].octets.length ?? 0;
      // Not before the end of a line that is just long enough.
      const coupable = octet !== LF && octet !== CR && !suite(octet);
      if (longueur >= MESSAGE_MAX && (coupable || longueur >= MESSAGE_MAX + 3)) {
        finir(true);
      }
      if (octet !== LF) return ajouter(octet);
      const [partie] = ouvert?.parties ?? [];
      if (partie) {
        const octets = ligneDeLaCarte(partie.octets);
        if (!octets) {
          // The page may have its start: the next batch says that no line is open.
          ouvert = null;
          change = true;
          return;
        }
        partie.octets = octets;
      }
      ajouter(CR);
      ajouter(LF);
      finir();
    },
    // The line that is open ends here: what follows is another message.
    couper() {
      if (ouvert) finir();
    },
    pendant: lots.pendant,
    // The lines that the end of the line marks may have left already: told soon. Not at each
    // end: a line may be run thousands of times a second.
    sortir() {
      if (lots.sortir(ouvert ? [ouvert] : [])) lots.signaler();
    },
    prendre: lots.prendre,
    expedier: lots.expedier,
    // What ran is over: all leaves, an unfinished line as it is.
    vider() {
      if (ouvert) finir();
      lots.expedier();
    },
  };
}
