// La sortie d'une console en blocs de lignes stables : quand le texte s'allonge et perd ses
// premières lignes, seuls le premier et le dernier bloc changent. Le navigateur ne remet donc pas
// en page toute la sortie à chaque image, ce qui retardait la lecture du port série.

export const LIGNES_PAR_BLOC = 50;
export const CARACTERES_PAR_BLOC = 2000;

// Un bloc fini se termine par une fin de ligne ; seul le dernier peut ne pas l'être.
export const estFini = ({ texte }) => texte.endsWith('\n');

// Position qui suit le bloc commencé à debut.
function finDeBloc(texte, debut) {
  let fin = debut;
  for (let n = 0; n < LIGNES_PAR_BLOC && fin - debut < CARACTERES_PAR_BLOC; n++) {
    const ligne = texte.indexOf('\n', fin);
    if (ligne < 0) return texte.length;
    fin = ligne + 1;
  }
  return fin;
}

// Les blocs (sauf le dernier) que texte contient encore, à la suite, et leur place. Le premier est
// cherché parmi les suivants quand il a perdu des lignes. null : rien de commun.
function retrouver(texte, blocs) {
  for (let i = 0; i < blocs.length - 1; i++) {
    const debut = texte.indexOf(blocs[i].texte);
    if (debut < 0) continue;
    // Le début du texte est ce qui reste du bloc d'avant, sinon l'endroit n'est pas le bon.
    if (debut > 0 && !blocs[i - 1]?.texte.endsWith(texte.slice(0, debut))) continue;
    let fin = debut;
    let j = i;
    // Pas le dernier : il peut encore s'allonger.
    while (j < blocs.length - 1 && texte.startsWith(blocs[j].texte, fin)) {
      fin += blocs[j].texte.length;
      j++;
    }
    return { debut, fin, i, j };
  }
  return null;
}

// precedents : les blocs du texte d'avant ([] au départ). Rend [{ cle, texte }], dont les textes mis
// bout à bout donnent toujours texte ; un bloc inchangé est le même objet.
export function enBlocs(texte, precedents = []) {
  const blocs = [];
  let position = 0;
  let suivante = (precedents.at(-1)?.cle ?? -1) + 1;
  const garde = retrouver(texte, precedents);
  if (garde) {
    if (garde.debut > 0) {
      blocs.push({ cle: precedents[garde.i - 1].cle, texte: texte.slice(0, garde.debut) });
    }
    blocs.push(...precedents.slice(garde.i, garde.j));
    position = garde.fin;
    // Le bloc qui s'allonge garde sa clé, donc son élément.
    suivante = precedents[garde.j].cle;
  } else if (precedents.length === 1) {
    suivante = precedents[0].cle;
  }
  while (position < texte.length) {
    const fin = finDeBloc(texte, position);
    blocs.push({ cle: suivante++, texte: texte.slice(position, fin) });
    position = fin;
  }
  return blocs;
}
