// Lit l'erreur Python que la carte affiche (mp_obj_print_exception dans py/obj.c) : un
// en-tête, une ligne par appel, le plus récent à la fin, puis « Type: message ». MicroPython
// n'enchaîne pas les exceptions (py/vm.c), mais un programme peut afficher des traces : la
// dernière compte.

// Le fichier que l'hôte exécute, donné au REPL : « <stdin> » dans une trace.
export const FICHIER_PRINCIPAL = 'main.py';

const ENTETE = 'Traceback (most recent call last):\n';
// Le nom du bloc manque pour une erreur de syntaxe (py/parse.c).
const CADRE = /^ +File "(.*)", line (\d+)(?:, in .*)?$/;
const ERREUR = /^([^\s:]+):(?: ([\s\S]*))?$/;
// L'en-tête ne vient qu'avec un appel. Une erreur survenue avant toute exécution (plus de
// mémoire pour lire le programme) n'en a pas.
const SANS_TRACE = /^\w*(?:Error|Interrupt): [^\n]*\n?$/;

// Le fichier du projet que la carte appelle « chemin », ou null. Son dossier compte :
// steami/device.py, un module de la carte, n'est pas device.py.
function fichierDuProjet(chemin, fichiers, dossiers) {
  const coupe = chemin.lastIndexOf('/');
  if (!dossiers.includes(chemin.slice(0, Math.max(coupe, 0)))) return null;
  const nom = chemin.slice(coupe + 1);
  // /flash est en FAT : Capteurs.py et capteurs.py sont le même fichier.
  return (
    fichiers.find((f) => f === nom) ??
    fichiers.find((f) => f.toLowerCase() === nom.toLowerCase()) ??
    null
  );
}

// texte : une erreur entière ; la carte l'envoie par morceaux, l'appelant en attend la fin.
// Renvoie { fichier, ligne, type, message }, ou null sans erreur.
// fichier et ligne : le dernier appel dans un fichier du projet, null sans lui.
// stdin : le fichier que désigne « <stdin> », null pour aucun (une ligne tapée à la console).
// dossiers : là où sont les fichiers du projet sur la carte.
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
