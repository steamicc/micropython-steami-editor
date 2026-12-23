// Reads the text of a program that may be wrong: its words, its strings, its brackets.
// Pure, and as MicroPython reads them. Lines start at 1, positions are indices of the text.
const FERMANTES = { '(': ')', '[': ']', '{': '}' };

const ESPACES = /[ \t\f\r]*/y;
// As for MicroPython, any character that is not ASCII is a letter.
const MOT = /[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y;
const NOMBRE = /0[xob]\w*|\.?\d(?:e[+-]|[\w.])*/iy;
const TEXTE = /(?:[rbuf]|rb|br|rf|fr)?("""|'''|"|')/iy;
const SIGNE = /\*\*=?|\/\/=?|<<=?|>>=?|->|[-+*/%&|^@=!<>:]=|[^]/y;

function lu(motif, texte, position) {
  motif.lastIndex = position;
  return motif.exec(texte);
}

// The end of a string that starts at position, after its quote: { a, ouvert }.
function finTexte(texte, position, guillemet, f) {
  const triple = guillemet.length === 3;
  let accolades = 0; // f"{d["a"]}": the quotes in the braces do not end the string
  let i = position;
  while (i < texte.length) {
    if (texte[i] === '\n' && !triple) return { a: i, ouvert: true };
    if (!accolades && texte.startsWith(guillemet, i))
      return { a: i + guillemet.length, ouvert: false };
    if (f && !accolades && texte.startsWith('{{', i)) i += 1;
    else if (f && texte[i] === '{') accolades += 1;
    else if (accolades && texte[i] === '}') accolades -= 1;
    else if (texte[i] === '\\') i += 1;
    i += 1;
  }
  return { a: texte.length, ouvert: true };
}

// The start of the line of this token, the spaces there and their column: a tab goes to
// the next multiple of 8.
export function margeDe(texte, { de }) {
  const debut = texte.lastIndexOf('\n', de - 1) + 1;
  const marge = texte.slice(debut, de).match(/^[ \t]*/)[0];
  let colonne = 0;
  for (const car of marge) colonne = car === '\t' ? colonne - (colonne % 8) + 8 : colonne + 1;
  return { debut, marge, colonne };
}

// The words, numbers, strings and signs of the text, without the comments:
//   { sorte: 'mot' | 'nombre' | 'texte' | 'signe', texte, de, a, ligne, fin, dans, suite }
// fin: its last line; dans: the bracket it is in, or null; suite: after a \ at the end of
// a line. A string also has guillemet and ouvert (it never ends); an opening bracket has
// ferme, the bracket that closes it, or null, and then coupePar, the bracket before which it
// had to be closed: the ) of « (t[0) », which closes one around it, or the one that opens
// the next row of a table.
// parMarges: the margins tell which bracket is not closed, see lire().
function lireJetons(texte, parMarges = false) {
  const jetons = [];
  const enTrop = [];
  const pile = [];
  let ligne = 1;
  let suite = false;
  let i = 0;
  while (i < texte.length) {
    i += lu(ESPACES, texte, i)[0].length;
    const car = texte[i];
    if (car === undefined) break;
    if (car === '#') {
      const fin = texte.indexOf('\n', i);
      i = fin < 0 ? texte.length : fin;
      continue;
    }
    if (car === '\n' || (car === '\\' && texte[i + 1] === '\n')) {
      suite = car === '\\';
      i += suite ? 2 : 1;
      ligne += 1;
      continue;
    }
    const jeton = { sorte: 'signe', texte: '', de: i, a: i, ligne, fin: ligne, suite };
    jeton.dans = pile.at(-1) ?? null;
    suite = false;
    const debutTexte = lu(TEXTE, texte, i);
    const autre = lu(MOT, texte, i) ?? lu(NOMBRE, texte, i);
    if (debutTexte) {
      jeton.sorte = 'texte';
      jeton.guillemet = debutTexte[1];
      const apres = i + debutTexte[0].length;
      Object.assign(jeton, finTexte(texte, apres, debutTexte[1], /^\w?f/i.test(debutTexte[0])));
      jeton.a = Math.min(jeton.a, texte.length);
    } else if (autre) {
      jeton.sorte = /[\d.]/.test(car) ? 'nombre' : 'mot';
      jeton.a = i + autre[0].length;
    } else {
      jeton.a = i + lu(SIGNE, texte, i)[0].length;
    }
    jeton.texte = texte.slice(i, jeton.a);
    if (jeton.sorte === 'texte') ligne += jeton.texte.split('\n').length - 1;
    jeton.fin = ligne;
    const commence = parMarges && jetons.at(-1)?.fin !== ligne; // the first one of its line
    if (FERMANTES[car]) {
      // A row under a row: the first one is over, without its end.
      if (commence && memeRang(texte, pile.at(-1), jeton) && pile.at(-1).texte === car) {
        const rangee = pile.pop();
        rangee.coupePar = jeton;
        jeton.dans = rangee.dans;
      }
      jeton.ferme = null;
      jeton.coupePar = null;
      pile.push(jeton);
    } else if (')]}'.includes(car)) {
      const ferme = (o) => FERMANTES[o.texte] === car;
      let place = pile.findLastIndex(ferme);
      if (commence) {
        // At the margin of the line of [, a ] is the one of this [.
        const alignee = pile.findLastIndex((o) => ferme(o) && memeMarge(texte, o, jeton));
        if (alignee >= 0) place = alignee;
      }
      if (place < 0) enTrop.push(jeton);
      else {
        for (const perdu of pile.splice(place + 1)) perdu.coupePar = jeton;
        const ouvrant = pile.pop();
        ouvrant.ferme = jeton;
        jeton.dans = ouvrant.dans;
        jeton.ouvrant = ouvrant;
      }
    }
    jetons.push(jeton);
    i = jeton.a;
  }
  return { jetons, enTrop };
}

const memeMarge = (texte, x, y) => margeDe(texte, x).colonne === margeDe(texte, y).colonne;

// Whether these two brackets each start their line, at the same column.
function memeRang(texte, x, y) {
  if (!x) return false;
  const debut = ({ debut, marge }) => debut + marge.length;
  return debut(margeDe(texte, x)) === x.de && memeMarge(texte, x, y);
}

function dansUnePaire(jeton) {
  if (jeton.ouvrant) return true;
  for (let o = jeton.dans; o; o = o.dans) if (o.ferme) return true;
  return false;
}

// lire(texte) -> { jetons, instructions, ouverts, enTrop, texteOuvert }
// ouverts: the brackets that are never closed; enTrop: those that close nothing;
// texteOuvert: the string that goes to the end of the text without its quote, or null.
// instructions: { jetons, ligne, fin, debut, marge, colonne }, with debut the position of
// its first line, marge the spaces there and colonne their column. A bracket that is
// never closed does not join the lines below it.
export function lire(texte) {
  let { jetons, enTrop } = lireJetons(texte);
  if (jetons.some((j) => j.ferme === null)) {
    // In a table, a row that is never closed would take the end of the table, and the
    // table would be the one that is never closed. The margins say better.
    const autre = lireJetons(texte, true);
    if (autre.enTrop.length <= enTrop.length) ({ jetons, enTrop } = autre);
  }
  const instructions = [];
  for (const jeton of jetons) {
    const derniere = instructions.at(-1);
    if (derniere && (jeton.ligne === derniere.fin || jeton.suite || dansUnePaire(jeton))) {
      derniere.jetons.push(jeton);
      derniere.fin = jeton.fin;
      continue;
    }
    const { ligne, fin } = jeton;
    instructions.push({ jetons: [jeton], ligne, fin, ...margeDe(texte, jeton) });
  }
  const dernier = jetons.at(-1);
  return {
    jetons,
    instructions,
    ouverts: jetons.filter((j) => j.ferme === null),
    enTrop,
    texteOuvert: dernier?.ouvert && dernier.a === texte.length ? dernier : null,
  };
}

// What closes these brackets, all open at the same place.
export function fermetures(ouverts) {
  return ouverts
    .map((o) => FERMANTES[o.texte])
    .reverse()
    .join('');
}

export const finDeLigne = (texte, position) => {
  const fin = texte.indexOf('\n', position);
  return fin < 0 ? texte.length : fin;
};

// Some checkers read the types in the comments, « # type: int »; MicroPython does not.
export function horsDesCommentaires(texte, constats) {
  if (constats.length === 0 || !texte.includes('#')) return constats;
  const { jetons } = lire(texte);
  return constats.filter(({ de }) => {
    if (de === finDeLigne(texte, de)) return true; // a colon missing before the comment
    const debut = texte.lastIndexOf('\n', de - 1) + 1;
    const avant = jetons.findLast((j) => j.de <= de);
    return !texte.slice(Math.max(debut, avant?.a ?? 0), de).includes('#');
  });
}
