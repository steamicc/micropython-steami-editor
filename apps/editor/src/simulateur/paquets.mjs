// The output of a program, gathered in packets for the page.

const TAILLE = 4096; // bytes, of a text without a line end
// A complete line is always sent at once: a program that computes for ever after it
// cannot send anything. So a program that prints without pause is slowed down instead, to
// about the rate of the serial port of the board: 500 short lines a second.
const FENETRE_MS = 16;
const ENVOIS_PAR_FENETRE = 8;

const SAUT = 10;

// The functions of machine, pyb, time and bluetooth are in C on the board: no line of a traceback
// names them. The drivers are in the firmware there, without the folder /lib.
const CADRES_CACHES =
  /^ {2}File "\/lib\/(?:_carte|bluetooth|machine|pyb|time|steami\/_simulateur)\.py", line \d+.*\n/gm;
// "./": a file js.py of the project (python/_carte.py).
const CADRES_LIB = /^( {2}File ")(?:\/lib|\.)\//gm;

// The text of the output as the board would have written it; also for the messages of the
// serial line (journalSerie.mjs).
export const commeSurLaCarte = (texte) =>
  texte.replace(CADRES_CACHES, '').replace(CADRES_LIB, '$1');

// envoyer(texte) sends one packet, and apres() is called after each one, even without any text
// left to send; horloge() gives milliseconds; attendre(ms) waits with
// the processor at rest.
// A text without a line end leaves with the next wait, or the next relancer() after 16 ms.
// It stays hidden if the program computes for ever first: the engine writes byte after
// byte, and does not say where a print() ends.
export function creerPaquets({ envoyer, horloge, attendre, apres = () => {} }) {
  const octets = new Uint8Array(TAILLE);
  // A character cut between two packets waits in the decoder for its end.
  const decodeur = new TextDecoder();
  let taille = 0;
  let debut = -Infinity; // of the window
  let envois = 0; // in the window

  function ouvrirFenetre() {
    const t = horloge();
    if (t - debut < FENETRE_MS) return;
    debut = t;
    envois = 0;
  }

  function envoyerTout(dernier = false) {
    const texte = commeSurLaCarte(
      decodeur.decode(octets.subarray(0, taille), { stream: !dernier }),
    );
    taille = 0;
    envois++;
    if (texte) envoyer(texte);
    apres();
  }

  function vider() {
    if (taille === 0) return;
    ouvrirFenetre();
    envoyerTout();
  }

  return {
    ecrire(octet) {
      octets[taille++] = octet;
      if (octet !== SAUT && taille < TAILLE) return;
      ouvrirFenetre();
      while (envois >= ENVOIS_PAR_FENETRE) {
        attendre(debut + FENETRE_MS - horloge());
        ouvrirFenetre();
      }
      envoyerTout();
    },
    // Called often: sends what has waited long enough.
    relancer() {
      if (taille > 0 && horloge() - debut >= FENETRE_MS) vider();
    },
    vider,
    terminer: () => envoyerTout(true),
  };
}
