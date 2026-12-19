// The text of a program that is being written, before it is parsed. Pure.
//
// reparer(texte) -> { texte, ajouts }: the program with what is open in it closed.
// toutFerme(texte) -> boolean: no bracket, string or comment of this text is still open.
const FERMANTES = { '(': ')', '[': ']', '{': '}' };

// What is missing at the end of a line such as « for i in », or « if a == », which
// the parser would look for on the next line.
const ENTETE = /^[ \t]*(if|elif|else|for|while|with|try|except|finally|def|class)\b(.*)$/;
function finEntete(ligne) {
  const [, mot, suite] = ligne.match(ENTETE) ?? [];
  if (!mot || ligne.includes(':') || ligne.endsWith('\\')) return '';
  const vide = suite.trim() === '';
  if (mot === 'for' && !/\bin\b/.test(suite)) return `${vide ? ' _' : ''} in _:`;
  if (mot === 'for' && /\bin$/.test(suite)) return ' _:';
  if (mot === 'def' && !suite.includes('(')) return `${vide ? ' _' : ''}():`;
  return vide && !/^(else|try|except|finally)$/.test(mot) ? ' _:' : ':';
}

// x. if y: the word after the dot is not a name of x.
const POINT_SEUL = /^\.[ \t]+(and|else|for|if|in|is|not|or)\b/;

// The lines, the brackets left open and those on several lines. perdu: a string of
// several lines never ends, and nothing can be said of what is below it.
function lire(texte) {
  // fin: before the comment; dedans: it starts in a string or in brackets.
  const lignes = [{ debut: 0, fin: null, guillemet: '', dedans: false }];
  const ouvertes = []; // { car, ligne }
  const points = [];
  const etendues = []; // [first line, last line] of the brackets on several lines
  let ouvert = false; // the text ends in a string or in a comment
  const lu = { lignes, ouvertes, points, etendues };
  const finir = (i) => {
    lignes.at(-1).fin ??= i;
  };
  const passer = (i, dedans) => {
    finir(i);
    lignes.push({ debut: i + 1, fin: null, guillemet: '', dedans });
  };
  for (let i = 0; i < texte.length; i += 1) {
    const car = texte[i];
    if (car === '\n') {
      ouvert = false;
      passer(i, false);
    } else if (car === '#') {
      ouvert = true;
      finir(i);
      while (i + 1 < texte.length && texte[i + 1] !== '\n') i += 1;
    } else if (car === '"' || car === "'") {
      const triple = texte.startsWith(car.repeat(3), i);
      const fin = triple ? car.repeat(3) : car;
      i += fin.length;
      while (i < texte.length && !texte.startsWith(fin, i)) {
        if (texte[i] === '\n' && !triple) break;
        if (texte[i] === '\\') i += 1;
        if (texte[i] === '\n') passer(i, true);
        i += 1;
      }
      if (texte.startsWith(fin, i)) i += fin.length - 1;
      else {
        if (triple) return { ...lu, ouvert: true, perdu: true };
        ouvert = true;
        lignes.at(-1).guillemet = car;
        i -= 1;
      }
    } else if (car === '.') {
      const seul = POINT_SEUL.test(texte.slice(i, i + 20));
      if (seul && !/(^|\W)\d+$/.test(texte.slice(lignes.at(-1).debut, i))) points.push(i + 1);
    } else if (FERMANTES[car]) {
      ouvertes.push({ car, ligne: lignes.length - 1 });
    } else if (')]}'.includes(car)) {
      const place = ouvertes.findLastIndex((o) => FERMANTES[o.car] === car);
      if (place < 0) continue;
      const { ligne } = ouvertes[place];
      if (ligne < lignes.length - 1) etendues.push([ligne, lignes.length - 1]);
      ouvertes.length = place;
    }
  }
  finir(texte.length);
  return { ...lu, ouvert, perdu: false };
}

// While a call is being typed, its parenthesis is open, and for Python everything
// below is in it: the rest of the program would be lost. Such a bracket is closed at
// the end of its line, or further when the next lines go on with the call. ajouts:
// [{ position, longueur }], in the order of the text.
export function reparer(texte) {
  const { lignes, ouvertes, points, etendues, perdu } = lire(texte);
  if (perdu) return { texte, ajouts: [] };

  const retrait = (n) => texte.slice(lignes[n].debut).search(/[^ \t]|$/);
  const contenu = (n) => texte.slice(lignes[n].debut, lignes[n].fin).trimEnd();
  const derniere = (premiere) => {
    let n = premiere;
    for (;;) {
      const ligne = n;
      const dedans = etendues.find(([de, a]) => de <= ligne && ligne < a);
      if (dedans) n = dedans[1];
      else if (
        n + 1 < lignes.length &&
        /[,([{]$/.test(contenu(n)) &&
        retrait(n + 1) > retrait(premiere)
      )
        n += 1;
      else return n;
    }
  };
  const fins = new Map(); // line -> what closes there
  let plusLoin = 0;
  for (const { car, ligne } of ouvertes.reverse()) {
    const n = Math.max(derniere(ligne), plusLoin >= ligne ? plusLoin : 0);
    plusLoin = n;
    if (n > ligne) etendues.push([ligne, n]);
    fins.set(n, (fins.get(n) ?? lignes[n].guillemet) + FERMANTES[car]);
  }
  for (const [de, a] of etendues) {
    for (let n = de; n <= a; n += 1) lignes[n].dedans = true;
  }
  // The last line is being written: nothing is below it.
  for (let n = 0; n < lignes.length - 1; n += 1) {
    if (lignes[n].dedans || contenu(n) === '') continue;
    const fin = finEntete(contenu(n) + (fins.get(n) ?? ''));
    if (fin) fins.set(n, (fins.get(n) ?? '') + fin);
  }
  const morceaux = points.map((position) => ({ position, ajout: '_' }));
  for (const [n, ajout] of fins) {
    const commente = texte[lignes[n].fin] === '#';
    const position = commente ? lignes[n].debut + contenu(n).length : lignes[n].fin;
    morceaux.push({ position, ajout });
  }
  morceaux.sort((a, b) => a.position - b.position);
  let resultat = '';
  let fait = 0;
  for (const { position, ajout } of morceaux) {
    resultat += texte.slice(fait, position) + ajout;
    fait = position;
  }
  return {
    texte: resultat + texte.slice(fait),
    ajouts: morceaux.map(({ position, ajout }) => ({ position, longueur: ajout.length })),
  };
}

export function toutFerme(texte) {
  const { ouvertes, ouvert } = lire(texte);
  return ouvertes.length === 0 && !ouvert;
}
