// La docstring de tête d'un programme de micropython-steami-sample, retirée à l'affichage des pages
// (greffon remark du site) comme pour ses blocs (outils/blocs/extraire.mjs).
const path = require('node:path');

/**
 * Programme d'un exemple du sample ou sa variante pour les blocs de
 * Vittascience, `main-vittascience.py`, dans le même dossier : la docstring de
 * tête de l'un comme de l'autre est retirée (stripSampleDocstring), à
 * l'affichage comme pour les blocs (outils/blocs/extraire.mjs).
 */
const PROGRAMME_OU_VARIANTE_SAMPLE =
  /^\.external\/micropython-steami-sample\/examples\/[^/]+\/[^/]+\/main(?:-vittascience)?\.py$/;

/**
 * Retire la docstring de tête d'un programme du sample (main.py ou
 * main-vittascience.py), ainsi que les lignes vides qui la suivent : elle
 * décrit l'exemple pour le dépôt, la page du wiki le décrit déjà. Règle sûre : seul un fichier qui COMMENCE (premier octet) par
 * une chaîne entre triples guillemets, dont la fin est seule sur sa ligne, est
 * modifié. Un shebang, un commentaire ou un `r"""` avant, du code après les
 * guillemets fermants, une docstring non fermée ou un fichier qui n'aurait plus
 * rien ensuite : rien n'est retiré.
 */
function stripSampleDocstring(content, normalizedPath) {
  if (!PROGRAMME_OU_VARIANTE_SAMPLE.test(normalizedPath.split(path.sep).join('/'))) return content;
  const debut = content.slice(0, 3);
  if (debut !== '"' + '""' && debut !== "'" + "''") return content;
  let i = 3;
  while (i < content.length && !content.startsWith(debut, i)) {
    i += content[i] === '\\' ? 2 : 1;
  }
  if (i >= content.length) return content;
  const fin = i + 3;
  const finLigne = content.indexOf('\n', fin);
  if (finLigne === -1 || content.slice(fin, finLigne).trim() !== '') return content;
  const suite = content.slice(finLigne + 1).replace(/^(?:[ \t]*\r?\n)+/, '');
  return suite.trim() === '' ? content : suite;
}

module.exports = { PROGRAMME_OU_VARIANTE_SAMPLE, stripSampleDocstring };
