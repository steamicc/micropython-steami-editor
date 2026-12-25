// The messages of the board in the output of the console: "\x1e", a JSON object that has a
// type, then the end of the line. The filter takes them out of the text to show.
const DEBUT = '\x1e';
// Where the output stops at the end of a run, a message cut there is not shown.
const RECONNU = '\x1e{"type"';
// A longer line is not a message: it is not held back any more.
const LONGUEUR_MAX = 4096;

function lireMessage(ligne) {
  try {
    const message = JSON.parse(ligne);
    return typeof message?.type === 'string' ? message : null;
  } catch {
    return null;
  }
}

// surMessage(message) is called for each one. ajouter(texte) gives the text to show now,
// finir() what was still held back.
export function creerFiltre(surMessage) {
  // Empty, or the start of what may be a message.
  let attente = '';

  function ajouter(texte) {
    let reste = attente + texte;
    let montre = '';
    for (;;) {
      const debut = reste.indexOf(DEBUT);
      if (debut < 0) {
        attente = '';
        return montre + reste;
      }
      montre += reste.slice(0, debut);
      reste = reste.slice(debut);
      const fin = reste.indexOf('\n');
      // A message has no separator in it: one before the end of the line starts again.
      const autre = reste.indexOf(DEBUT, 1);
      if (autre > 0 && (fin < 0 || autre < fin)) {
        montre += reste.slice(0, autre);
        reste = reste.slice(autre);
        continue;
      }
      const longueur = (fin < 0 ? reste.length : fin) - 1;
      const possible = (reste.length === 1 || reste[1] === '{') && longueur <= LONGUEUR_MAX;
      if (possible && fin < 0) {
        attente = reste;
        return montre;
      }
      const message = possible ? lireMessage(reste.slice(1, fin)) : null;
      if (message) {
        surMessage(message);
        reste = reste.slice(fin + 1);
      } else {
        montre += DEBUT;
        reste = reste.slice(1);
      }
    }
  }

  function finir() {
    const reste = attente.startsWith(RECONNU) ? '' : attente;
    attente = '';
    return reste;
  }

  return { ajouter, finir };
}
