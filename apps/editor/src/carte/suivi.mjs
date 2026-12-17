// Follows main.py after a soft restart of the board, over the normal REPL:
// its output comes as it is, and its end is the banner of MicroPython followed
// by the prompt.
const REDEMARRAGE = /soft reboot\r?\n/;
// The whole banner and the prompt are needed: a program may print its version.
// Not "at the start of a line": the board adds no line end to an output that
// has none (pyexec_friendly_repl).
const FIN =
  /MicroPython [^\r\n]* on \d{4}-\d\d-\d\d; [^\r\n]* with [^\r\n]*\r?\n(?:Type "help\(\)"[^\r\n]*\r?\n)?>>> $/;
// A trace that ends the output.
export const TRACE =
  /Traceback \(most recent call last\):\r?\n(?: +[^\r\n]*\r?\n)+[^\s][^\r\n]*\r?\n$/;
// The message of the error may have several lines, like an output that follows a
// trace printed by the program itself. Only after an error does the board flash
// its LEDs, for 1.5 s, before the banner (boardctrl.c).
const TRACE_LONGUE =
  /Traceback \(most recent call last\):\r?\n(?: +[^\r\n]*\r?\n)+[^\s][^\r\n]*\r?\n[\s\S]*$/;
const CLIGNOTEMENT_MS = [1200, 3000];
// Enough for the trace of a recursion that went too deep.
export const GARDE = 16 * 1024;

// ajouter(text, time of arrival) gives { sortie, fin }: the output to show, and
// at the end { trace, aRetirer }: the Python error or null, and the end of the
// output that is not from the program (the trace, shown apart, and the banner).
export function creerLecteur() {
  let parti = false;
  let queue = '';
  let total = 0; // characters received
  let dernier = 0; // when the last ones came
  let silence = null; // where the last pause as long as the flashes was
  return {
    ajouter(texte, quand = Date.now()) {
      const pause = quand - dernier;
      if (pause >= CLIGNOTEMENT_MS[0] && pause <= CLIGNOTEMENT_MS[1]) silence = total;
      dernier = quand;
      total += texte.length;
      let sortie = texte;
      if (!parti) {
        queue += texte;
        const debut = REDEMARRAGE.exec(queue);
        if (!debut) {
          queue = queue.slice(-GARDE);
          return { sortie: '', fin: null };
        }
        parti = true;
        sortie = queue.slice(debut.index + debut[0].length);
        queue = '';
      }
      queue = (queue + sortie).slice(-GARDE);
      const fin = queue.endsWith('>>> ') ? FIN.exec(queue) : null;
      if (!fin) return { sortie, fin: null };
      const avant = queue.slice(0, fin.index);
      const clignote = silence === total - fin[0].length;
      const trace =
        TRACE.exec(avant)?.[0] ??
        (clignote
          ? TRACE_LONGUE.exec(avant.slice(avant.lastIndexOf('Traceback (most')))?.[0]
          : null) ??
        null;
      return { sortie, fin: { trace, aRetirer: (trace ?? '') + fin[0] } };
    },
  };
}

// Restarts the board (at rest) and follows its program for the run `jeton`:
// 'muet' (no restart), 'arrete' (stopped, replaced or board lost), 'boucle' (it
// restarts for ever, see boucle.mjs), or
// { erreur } at its end.
export async function redemarrerEtSuivre({ repl, carte, session, jeton }) {
  const lecteur = creerLecteur();
  const decodeur = new TextDecoder();
  let finir;
  const fin = new Promise((resoudre) => {
    finir = resoudre;
  });
  const desabonner = carte.ecouterSerie((octets) => {
    const recu = lecteur.ajouter(decodeur.decode(octets, { stream: true }));
    if (recu.sortie) session.ajouterSortie(jeton, recu.sortie);
    if (!recu.fin) return;
    session.retirerSortie(jeton, recu.fin.aRetirer);
    finir({ erreur: recu.fin.trace });
  });
  const surveiller = session.abonner(() => {
    if (session.jeton !== jeton || session.etat.etape !== 'programme') finir('arrete');
    else if (session.etat.boucle) finir('boucle');
  });
  try {
    return (await repl.redemarrerLogiciel()) ? await fin : 'muet';
  } finally {
    desabonner();
    surveiller();
  }
}
