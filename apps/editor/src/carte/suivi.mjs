// Follows main.py after a soft restart of the board, over the normal REPL:
// its output comes as it is, and its end is the banner of MicroPython followed
// by the prompt.
const REDEMARRAGE = /soft reboot\r?\n/;
// The prompt is needed: a program may print its version, which looks the same.
const FIN = /MicroPython [^\r\n]* on [^\r\n]*\r?\n(?:Type "help\(\)"[^\r\n]*\r?\n)?>>> $/;
const TRACE = /Traceback \(most recent call last\):\r?\n(?: +[^\r\n]*\r?\n)+[^\s][^\r\n]*\r?\n$/;
// Enough for the trace of a recursion that went too deep.
const GARDE = 16 * 1024;

// ajouter(text) gives { sortie, fin }: the output to show, and at the end
// { trace, aRetirer }: the Python error or null, and the end of the output
// that is not from the program (the trace, shown apart, and the banner).
export function creerLecteur() {
  let parti = false;
  let queue = '';
  return {
    ajouter(texte) {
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
      const trace = TRACE.exec(queue.slice(0, fin.index))?.[0] ?? null;
      return { sortie, fin: { trace, aRetirer: (trace ?? '') + fin[0] } };
    },
  };
}

// Restarts the board (at rest) and follows its program for the run `jeton`:
// 'muet' (no restart), 'arrete' (stopped, replaced or board lost), or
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
  });
  try {
    return (await repl.redemarrerLogiciel()) ? await fin : 'muet';
  } finally {
    desabonner();
    surveiller();
  }
}
