// What a class or a function of a program gives, in the format of the API file. Pure: it takes
// the tree of an analysis already made (portee.mjs), and asks what is above it of the caller.
// A program being written can be anything: what is not understood is left out.
//
// lireClasse(analyse, noeud, dessus) -> { init, methodes, proprietes, constantes, prives }: those
//   of a class of the API, and prives: its names that start with _, which are in the lists too.
//   __init__ and the like are left out. dessus: what this function gave for those of meresDe()
//   that are known.
// meresDe(noeud) -> [node]: the classes that a class is made from, between its parentheses.
// lireParametres(noeud, lire) -> the parameters of a function.
// enonces(bloc, lire) -> [{ noeud, decorateurs: [text] }]: the statements of a block.
// decorateursDe(noeud, lire) -> [text]: those of a function: '@property'.
// nomDe(noeud, lire) -> the name of a function or of a class, '_' when it has none.
// ciblesDe(noeud, lire) -> [name]: those that an assignment gives.
// enfants(noeud) -> [node]: what is right in it; [] for no node.
export const enfants = (noeud) => {
  const liste = [];
  for (let n = noeud?.firstChild; n; n = n.nextSibling) liste.push(n);
  return liste;
};
const estReserve = (nom) => /^__.*__$/.test(nom);

// def f(a, b=3, *c, d=4) as the API file has it.
export function lireParametres(noeud, lire) {
  const parametres = [];
  let etoile = '';
  let nommes = false;
  const tout = enfants(noeud.getChild('ParamList'));
  tout.forEach((n, i) => {
    if (n.name === '*' || n.name === '**') {
      etoile = n.name;
      nommes = true;
    } else if (n.name === ',') etoile = '';
    else if (n.name === 'VariableName' && tout[i - 1]?.name !== 'AssignOp') {
      const egal = tout.slice(i + 1, i + 3).find((m) => m.name !== 'TypeDef');
      const valeur = egal?.name === 'AssignOp' ? lire(egal.nextSibling ?? egal) : null;
      const nomme = nommes && !etoile;
      parametres.push([etoile + lire(n), valeur, ...(nomme ? [true] : [])]);
    }
  });
  return parametres;
}

export const decorateursDe = (noeud, lire) =>
  noeud.parent?.name === 'DecoratedStatement'
    ? noeud.parent.getChildren('Decorator').map((d) => lire(d).trim())
    : [];

export function enonces(bloc, lire) {
  return enfants(bloc).map((n) => {
    const noeud = n.name === 'DecoratedStatement' ? n.lastChild : n;
    return { noeud, decorateurs: decorateursDe(noeud, lire) };
  });
}

export const nomDe = (noeud, lire) => {
  const nom = noeud.getChild('VariableName');
  return nom ? lire(nom) : '_';
};

// A = B = 3: [A, B]. Not self.a, nor a[0].
export function ciblesDe(noeud, lire) {
  const tout = enfants(noeud);
  const dernier = tout.findLastIndex((n) => n.name === 'AssignOp');
  return tout
    .slice(0, Math.max(0, dernier))
    .filter((n) => n.name === 'VariableName')
    .map(lire);
}

// self.x = … in a method, however it is written: an object has x. In the order of the text.
function attributsDe({ attributs, lire }, methode) {
  const soi = nomDe(methode.getChild('ParamList') ?? methode, lire);
  const trouves = [];
  for (const [nom, donnes] of attributs) {
    const premier = donnes.find(
      ({ objet }) => methode.from < objet.from && objet.to <= methode.to && lire(objet) === soi,
    );
    if (premier) trouves.push({ nom, place: premier.objet.from });
  }
  return trouves.sort((a, b) => a.place - b.place).map((t) => t.nom);
}

// Not metaclass=Meta.
export function meresDe(noeud) {
  const tout = enfants(noeud.getChild('ArgList'));
  return tout.filter((n, i) => {
    const nomme = [tout[i - 1], tout[i + 1]].some((m) => m?.name === 'AssignOp');
    return /^(VariableName|MemberExpression)$/.test(n.name) && !nomme;
  });
}

export function lireClasse(analyse, noeud, dessus) {
  const { lire } = analyse;
  const classe = { init: [], methodes: {}, proprietes: [], constantes: [] };
  // What it has from the classes above it.
  for (const mere of dessus) {
    classe.init = mere.init;
    Object.assign(classe.methodes, mere.methodes);
    classe.proprietes.push(...mere.proprietes);
    classe.constantes.push(...mere.constantes);
  }
  const attributs = [];
  for (const { noeud: n, decorateurs } of enonces(noeud.getChild('Body'), lire)) {
    if (n.name === 'AssignStatement') classe.constantes.push(...ciblesDe(n, lire));
    if (n.name !== 'FunctionDefinition') continue;
    const nom = nomDe(n, lire);
    const parametres = lireParametres(n, lire);
    if (!decorateurs.includes('@staticmethod')) {
      parametres.shift();
      attributs.push(...attributsDe(analyse, n));
    }
    if (nom === '__init__') classe.init = parametres;
    // A name still to come: none, or the '_' that reparer() writes for it.
    else if (['', '_'].includes(nom) || estReserve(nom)) continue;
    else if (decorateurs.some((d) => /\.(setter|deleter)$/.test(d))) continue;
    else if (decorateurs.includes('@property')) {
      delete classe.methodes[nom];
      classe.proprietes.push(nom);
    } else classe.methodes[nom] = parametres;
  }
  const uniques = (noms, sauf) =>
    [...new Set(noms)].filter(
      (nom) => !Object.hasOwn(classe.methodes, nom) && !sauf.includes(nom) && !estReserve(nom),
    );
  classe.proprietes = uniques([...classe.proprietes, ...attributs], []);
  classe.constantes = uniques(classe.constantes, classe.proprietes);
  const noms = [...Object.keys(classe.methodes), ...classe.proprietes, ...classe.constantes];
  classe.prives = noms.filter((nom) => nom.startsWith('_'));
  return classe;
}
