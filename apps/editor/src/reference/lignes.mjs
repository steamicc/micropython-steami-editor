// The lines of a program as Python reads them: one statement, perhaps on several lines
// of text, or the header of a block. Pure.
//
// lireLignes(analyse) -> [Ligne], in the order of the text; analyse: see portee.mjs.
// Ligne: {
//   de, a: its first and last lines of text, from 0,
//   retrait: the spaces or tabs before it,
//   ouvre: it opens the block below it; mot: its first word (def, while, else...),
//   suite: it goes on with the statement above (else, except...),
//   compacte: header and block on the same line,
//   decorateur: @something, the function is below,
//   description: a text alone (the first one of a function says what it does),
//   noeud: in the tree,
//   parents: [Ligne], the headers of the blocks that hold it, from the outside,
// }
// largeur(retrait) -> number: its columns, tabs counted as Python does.
// finEnsemble(lignes, i) -> index of the last line of the statement that the line i
//   is in, with its blocks, its else...
export function largeur(retrait) {
  let n = 0;
  for (const car of retrait) n += car === '\t' ? 8 - (n % 8) : 1;
  return n;
}

const COMPOSEES = new Set([
  'IfStatement',
  'WhileStatement',
  'ForStatement',
  'TryStatement',
  'WithStatement',
  'FunctionDefinition',
  'ClassDefinition',
]);

export function lireLignes({ arbre, texte }) {
  const debuts = [0];
  for (let i = texte.indexOf('\n'); i >= 0; i = texte.indexOf('\n', i + 1)) debuts.push(i + 1);
  const ligneDe = (p) => {
    let [bas, haut] = [0, debuts.length - 1];
    while (bas < haut) {
      const milieu = Math.ceil((bas + haut) / 2);
      if (debuts[milieu] <= p) bas = milieu;
      else haut = milieu - 1;
    }
    return bas;
  };
  const texteDe = (n) => texte.slice(debuts[n], (debuts[n + 1] ?? texte.length + 1) - 1);
  const lignes = [];
  const ajouter = (de, a, noeud, parents, reste) => {
    const ligne = {
      de,
      a,
      retrait: texteDe(de).match(/^[ \t]*/)[0],
      ouvre: false,
      mot: texteDe(de).match(/^[ \t]*(\w*)/)[1],
      suite: false,
      compacte: false,
      decorateur: false,
      description: false,
      noeud,
      parents,
      ...reste,
    };
    lignes.push(ligne);
    return ligne;
  };

  function parcourir(noeud, parents) {
    for (let n = noeud.firstChild; n; n = n.nextSibling) {
      if (n.name === 'DecoratedStatement') parcourir(n, parents);
      else if (n.name === 'Decorator') {
        const de = ligneDe(n.from);
        ajouter(de, Math.max(de, ligneDe(n.lastChild.to)), n, parents, { decorateur: true });
      } else if (COMPOSEES.has(n.name) && n.getChild('Body')) composee(n, parents);
      else if (/(Statement|Definition|StatementGroup)$/.test(n.name)) {
        const description = n.name === 'ExpressionStatement' && Boolean(n.getChild('String'));
        ajouter(ligneDe(n.from), ligneDe((n.lastChild ?? n).to), n, parents, { description });
      }
    }
  }

  function composee(noeud, parents) {
    let debut = noeud.firstChild;
    for (let corps = debut; corps; corps = corps.nextSibling) {
      if (corps.name !== 'Body') continue;
      const de = ligneDe(debut.from);
      const points = ligneDe(corps.from);
      const suite = debut.from !== noeud.from;
      let premiere = corps.firstChild?.nextSibling;
      while (premiere?.name === 'Comment' || premiere?.type.isError) {
        premiere = premiere.nextSibling;
      }
      if (premiere && ligneDe(premiere.from) === points) {
        const fin = ligneDe((corps.lastChild.lastChild ?? corps.lastChild).to);
        ajouter(de, fin, noeud, parents, { suite, compacte: true });
      } else {
        const entete = ajouter(de, points, noeud, parents, { suite, ouvre: true });
        parcourir(corps, [...parents, entete]);
      }
      debut = corps.nextSibling;
      // else or except, not what is written above it.
      while (debut?.name === 'Comment') debut = debut.nextSibling;
    }
  }
  parcourir(arbre.topNode, []);

  // What the parser did not understand: a line as it is written.
  const couvertes = new Set();
  for (const { de, a } of lignes) for (let n = de; n <= a; n += 1) couvertes.add(n);
  debuts.forEach((_, n) => {
    if (couvertes.has(n) || /^\s*(#.*)?$/.test(texteDe(n))) return;
    const avant = lignes.findLast((l) => l.a < n);
    const ligne = ajouter(n, n, null, [], {});
    lignes.pop();
    const retrait = largeur(ligne.retrait);
    const autour = avant ? [...avant.parents, ...(avant.ouvre ? [avant] : [])] : [];
    ligne.parents = autour.filter((p) => largeur(p.retrait) < retrait);
    lignes.push(ligne);
    lignes.sort((x, y) => x.de - y.de);
  });
  return lignes;
}

export function finEnsemble(lignes, i) {
  const colonne = largeur(lignes[i].retrait);
  let fin = i;
  let decorateur = lignes[i].decorateur;
  for (let j = i + 1; j < lignes.length; j += 1) {
    const sienne = largeur(lignes[j].retrait);
    if (sienne < colonne || (sienne === colonne && !lignes[j].suite && !decorateur)) break;
    if (sienne === colonne) decorateur = lignes[j].decorateur;
    fin = j;
  }
  return fin;
}
