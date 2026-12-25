// The messages of the board in the output of the console: "\x1e", a JSON object that has a
// type, then the end of the line. The filter takes them out of the text to show, with the
// pieces of those that were cut.
const DEBUT = '\x1e';
// How the board starts a message.
const RECONNU = '\x1e{"type"';
// What MicroPython prints right after what it interrupts, on the same line.
const TRACE = 'Traceback (most recent call last):';
// A longer line is not a message: it is not held back any more.
const LONGUEUR_MAX = 4096;

// Whether a line that is not a message is a piece of one, never shown: it starts like a
// message, or is nothing but the start of that.
function estMorceau(ligne) {
  const debut = ligne.replace(/\r$/, '');
  return debut.startsWith(RECONNU) || (debut.length > 1 && RECONNU.startsWith(debut));
}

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
      // The line stops at its end, or at the next separator: a message has none in it.
      const saut = reste.indexOf('\n');
      const autre = reste.indexOf(DEBUT, 1);
      const fin = autre > 0 && (saut < 0 || autre < saut) ? autre : saut;
      const ligne = fin < 0 ? reste : reste.slice(0, fin);
      const trace = ligne.indexOf(TRACE);
      const avant = trace < 0 ? ligne : ligne.slice(0, trace);
      const morceau = estMorceau(avant);
      // A piece of a message also stops at a traceback.
      const bout = morceau ? avant : ligne;
      const possible =
        (morceau || bout.length === 1 || bout[1] === '{') && bout.length - 1 <= LONGUEUR_MAX;
      if (possible && fin < 0 && bout === reste) {
        attente = reste;
        return montre;
      }
      const entiere = fin >= 0 && fin === saut && bout === ligne;
      const message = possible && entiere ? lireMessage(bout.slice(1)) : null;
      if (message) {
        surMessage(message);
        reste = reste.slice(fin + 1);
      } else if (possible && morceau) {
        // Its end of line goes with it.
        reste = reste.slice(bout === ligne && fin === saut ? fin + 1 : bout.length);
      } else {
        montre += DEBUT;
        reste = reste.slice(1);
      }
    }
  }

  function finir() {
    const reste = estMorceau(attente) ? '' : attente;
    attente = '';
    return reste;
  }

  return { ajouter, finir };
}
