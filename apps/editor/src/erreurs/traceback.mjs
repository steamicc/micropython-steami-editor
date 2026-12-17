// Reads the Python error that the board prints (mp_obj_print_exception in
// py/obj.c): a header, one line per frame, the most recent one last, then
// "Type: message". MicroPython has no chained exceptions (py/vm.c), but a program
// may print traces of its own: the last one counts.
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';

const ENTETE = 'Traceback (most recent call last):\n';
// The name of the block is missing for a syntax error (py/parse.c).
const CADRE = /^ +File "(.*)", line (\d+)(?:, in .*)?$/;
const ERREUR = /^([^\s:]+):(?: ([\s\S]*))?$/;
// The header is only printed with a frame. An error that comes before any code
// runs (no memory left to read the program) has none.
const SANS_TRACE = /^\w*(?:Error|Interrupt): [^\n]*\n?$/;

// The file of the project that the board calls `chemin`, or null. Its folder
// counts: steami/device.py, a module of the board, is not device.py.
function fichierDuProjet(chemin, fichiers, dossiers) {
  const coupe = chemin.lastIndexOf('/');
  if (!dossiers.includes(chemin.slice(0, Math.max(coupe, 0)))) return null;
  const nom = chemin.slice(coupe + 1);
  // /flash is FAT: Capteurs.py and capteurs.py are the same file.
  return (
    fichiers.find((f) => f === nom) ??
    fichiers.find((f) => f.toLowerCase() === nom.toLowerCase()) ??
    null
  );
}

// texte: a whole error; it comes in pieces from the board, so the caller waits for
// its end. Gives { fichier, ligne, type, message }, or null without an error.
// fichier and ligne: the last frame in a file of the project, null without one.
// stdin: the file that "<stdin>" is, null for none (a line typed in the console).
// dossiers: the folders where the files of the project are on the board.
export function analyserTraceback(
  texte,
  fichiersDuProjet = [],
  { stdin = FICHIER_PRINCIPAL, dossiers = ['', '/ram', '/flash'] } = {},
) {
  if (!texte) return null;
  const tout = texte.replace(/\r\n?/g, '\n');
  const debut = tout.lastIndexOf(ENTETE);
  if (debut < 0 && !SANS_TRACE.test(tout)) return null;
  const lignes = (debut < 0 ? tout : tout.slice(debut + ENTETE.length)).split('\n');
  let fichier = null;
  let ligne = null;
  let i = 0;
  for (let cadre; (cadre = CADRE.exec(lignes[i])); i++) {
    const nom =
      cadre[1] === '<stdin>' ? stdin : fichierDuProjet(cadre[1], fichiersDuProjet, dossiers);
    if (nom === null) continue;
    fichier = nom;
    ligne = Number(cadre[2]);
  }
  const erreur = ERREUR.exec(lignes.slice(i).join('\n').trimEnd());
  if (!erreur) return null;
  return { fichier, ligne, type: erreur[1], message: erreur[2] ?? '' };
}
