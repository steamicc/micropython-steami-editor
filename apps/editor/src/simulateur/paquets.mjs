// The output of a program, gathered in packets for the page.

const TAILLE = 4096; // bytes
const DELAI_MS = 16;
// Lines sent at once in DELAI_MS: a program that prints a few lines, then computes for
// long without any wait, has them displayed.
const LIGNES_IMMEDIATES = 8;

const SAUT = 10;

// The functions of machine and time are in C on the board: no line of a traceback
// names them. The drivers are in the firmware there, without the folder /lib.
const CADRES_CACHES =
  /^ {2}File "\/lib\/(?:_carte|machine|time|steami\/_simulateur)\.py", line \d+.*\n/gm;
const CADRES_LIB = /^( {2}File ")\/lib\//gm;

// envoyer(texte) sends one packet; horloge() gives milliseconds.
export function creerPaquets({ envoyer, horloge }) {
  const octets = new Uint8Array(TAILLE);
  // A character cut between two packets waits in the decoder for its end.
  const decodeur = new TextDecoder();
  let taille = 0;
  let finLigne = 0; // after the last line end
  let dernier = -Infinity;
  let immediates = 0;

  function envoyerJusqua(fin, dernierPaquet = false) {
    const texte = decodeur
      .decode(octets.subarray(0, fin), { stream: !dernierPaquet })
      .replace(CADRES_CACHES, '')
      .replace(CADRES_LIB, '$1');
    octets.copyWithin(0, fin, taille);
    taille -= fin;
    finLigne = 0;
    if (texte) envoyer(texte);
  }

  return {
    ecrire(octet) {
      octets[taille++] = octet;
      if (octet === SAUT) {
        finLigne = taille;
        const t = horloge();
        if (t - dernier >= DELAI_MS) {
          dernier = t;
          immediates = 0;
        }
        if (immediates < LIGNES_IMMEDIATES) {
          immediates++;
          envoyerJusqua(taille);
        }
      }
      // Cut after a line when there is one: the frames above are whole lines.
      if (taille === TAILLE) envoyerJusqua(finLigne || taille);
    },
    // Called often: sends what has waited long enough.
    relancer() {
      if (taille > 0 && horloge() - dernier >= DELAI_MS) this.vider();
    },
    vider() {
      if (taille === 0) return;
      dernier = horloge();
      immediates = 0;
      envoyerJusqua(taille);
    },
    terminer: () => envoyerJusqua(taille, true),
  };
}
