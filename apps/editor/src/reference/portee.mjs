// What the names of a program are: which class of the API a variable comes from.
// Pure: a state of the editor and the API file, no DOM.
//
// portee(etat, position, api) -> Map<name, Valeur | null>: every name known at this
//   position; null when it exists and nobody knows what it is. A variable that is
//   given two different things is unknown: no help rather than the help of another
//   class.
// resoudre(etat, position, api) -> { module, classe, membre, de, a } | null: the
//   name of the API written at this position (from de to a); membre: see modele.mjs.
// valeurDe(analyse, api, noeud) -> Valeur | null: what an expression gives.
// analyser(etat) -> Analyse: the tree of the program, that the functions above use.
// reparer(texte) -> { texte, ajouts }: the program with what is open in it closed.
//
// Valeur: { genre: 'module', module }
//   | { genre: 'classe' | 'objet', module, classe, nom? }: a class, or an object of it
//     (nom: its name in the module, for an object ready to use such as Steami)
//   | { genre: 'membre', module, classe | null, nom }: function, method, constant...
//   | { genre: 'sienne', de, parametres }: function or class of the program.
import { pythonLanguage } from '@codemirror/lang-python';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { membres } from './modele.mjs';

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

// While a call is being typed, its parenthesis is open, and for Python everything
// below is in it: the rest of the program would be lost. Such a bracket is closed at
// the end of its line, or further when the next lines go on with the call. ajouts:
// [{ position, longueur }], in the order of the text.
export function reparer(texte) {
  // fin: before the comment; dedans: it starts in a string or in brackets.
  const lignes = [{ debut: 0, fin: null, guillemet: '', dedans: false }];
  const ouvertes = []; // { car, ligne }
  const points = [];
  const etendues = []; // [first line, last line] of the brackets on several lines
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
      passer(i, false);
    } else if (car === '#') {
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
      else if (triple) return { texte, ajouts: [] };
      else {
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

const COMPREHENSIONS = new Set([
  'ComprehensionExpression',
  'ArrayComprehensionExpression',
  'DictionaryComprehensionExpression',
  'SetComprehensionExpression',
]);

const enfants = (noeud) => {
  const liste = [];
  for (let n = noeud.firstChild; n; n = n.nextSibling) liste.push(n);
  return liste;
};

function nouvellePortee(genre, noeud, parent) {
  return {
    genre, // 'module' | 'fonction' | 'classe' | 'comprehension'
    de: noeud.from,
    a: noeud.to,
    // The column of def or class: the blank lines below belong to it when they go
    // further to the right.
    colonne: null,
    parent,
    dedans: [],
    liaisons: new Map(), // name -> [{ position, de, a, valeur(api) }]
    etoiles: [], // from module import *
    ailleurs: new Map(), // name -> 'global' | 'nonlocal'
  };
}

// The names that each part of the program gives, with what they are given.
function lirePortees(analyse) {
  const { arbre, lire, colonneDe } = analyse;
  const inconnue = () => null;

  // affectation: [from, to] of an assignment, not done yet when the cursor is in it.
  const lier = (portee, noeud, valeur = inconnue, affectation = null) => {
    const nom = lire(noeud);
    if (!portee.liaisons.has(nom)) portee.liaisons.set(nom, []);
    const [de, a] = affectation ?? [-1, -1];
    portee.liaisons.get(nom).push({ position: noeud.from, de, a, valeur });
  };
  const lierTout = (portee, noeud, affectation) => {
    if (noeud.name === 'VariableName') lier(portee, noeud, inconnue, affectation);
    else if (/^(Tuple|Array|Parenthesized)Expression$/.test(noeud.name)) {
      for (const n of enfants(noeud)) lierTout(portee, n, affectation);
    }
  };

  function lireImport(portee, noeud) {
    const tout = enfants(noeud);
    const place = tout.findIndex((n) => n.name === 'import');
    const depuis = tout[0].name === 'from';
    const module = depuis
      ? tout
          .slice(1, place < 0 ? undefined : place)
          .map(lire)
          .join('')
      : null;
    if (place < 0) return;
    const suite = tout.slice(place + 1);
    for (let i = 0; i < suite.length; i += 1) {
      const n = suite[i];
      if (depuis && n.name === '*') portee.etoiles.push({ position: n.from, module });
      if (n.name !== 'VariableName') continue;
      let cible = n;
      let nom = lire(n);
      // import a.b gives a, and a.b is not in the API.
      while (suite[i + 1]?.name === '.') {
        nom += `.${suite[i + 2] ? lire(suite[i + 2]) : ''}`;
        i += 2;
      }
      if (suite[i + 1]?.name === 'as') {
        cible = suite[i + 2];
        i += 2;
        if (cible?.name !== 'VariableName') continue;
      }
      lier(portee, cible, (api) =>
        depuis ? membreDe(api, { genre: 'module', module }, nom) : valeurModule(api, nom),
      );
    }
  }

  function lireAffectation(portee, noeud) {
    const groupes = [[]];
    for (const n of enfants(noeud)) {
      if (n.name === 'AssignOp') groupes.push([]);
      else if (n.name !== 'TypeDef' && n.name !== ',') groupes.at(-1).push(n);
    }
    const affectation = [noeud.from, noeud.to];
    const valeurs = groupes.length > 1 ? groupes.pop() : [];
    for (const cibles of groupes) {
      const simples =
        cibles.length === valeurs.length &&
        ![...cibles, ...valeurs].some((n) => n.name === '*' || n.type.isError);
      cibles.forEach((cible, i) => {
        if (!simples || cible.name !== 'VariableName') lierTout(portee, cible, affectation);
        else lier(portee, cible, (api) => affectee(analyse, api, valeurs[i]), affectation);
      });
    }
  }

  // The names between two words: for a, b in; as a.
  function lireCibles(portee, noeud, apres, avant) {
    let dedans = false;
    for (const n of enfants(noeud)) {
      if (n.name === apres) dedans = true;
      else if (avant.includes(n.name)) dedans = false;
      else if (dedans) lierTout(portee, n);
    }
  }

  function lireParametres(portee, noeud) {
    let precedent = null;
    for (const n of enfants(noeud)) {
      if (n.name === 'VariableName' && precedent !== 'AssignOp') lier(portee, n);
      precedent = n.name;
    }
  }

  function ouvrir(genre, noeud, parent) {
    const portee = nouvellePortee(genre, noeud, parent);
    if (noeud.name !== 'LambdaExpression' && genre !== 'comprehension') {
      portee.a = noeud.from + lire(noeud).trimEnd().length;
      portee.colonne = colonneDe(noeud.from);
    }
    parent.dedans.push(portee);
    return portee;
  }

  function parcourir(noeud, portee) {
    let ici = portee;
    switch (noeud.name) {
      case 'ImportStatement':
        lireImport(portee, noeud);
        return;
      case 'AssignStatement':
        lireAffectation(portee, noeud);
        break;
      case 'NamedExpression': {
        // Seen outside of the comprehension that holds it.
        let dehors = portee;
        while (dehors.genre === 'comprehension') dehors = dehors.parent;
        lireAffectation(dehors, noeud);
        break;
      }
      case 'UpdateStatement':
      case 'DeleteStatement':
        for (const n of enfants(noeud)) {
          if (n.name === 'UpdateOp') break;
          lierTout(portee, n, [noeud.from, noeud.to]);
        }
        break;
      case 'ForStatement':
        lireCibles(portee, noeud, 'for', ['in', 'Body']);
        break;
      case 'WithStatement':
      case 'TryStatement':
        lireCibles(portee, noeud, 'as', ['Body', ',', 'except']);
        break;
      case 'CapturePattern':
      case 'AsPattern':
        for (const n of enfants(noeud)) lierTout(portee, n);
        break;
      case 'ScopeStatement': {
        const [mot, ...reste] = enfants(noeud);
        for (const n of reste) {
          if (n.name === 'VariableName') portee.ailleurs.set(lire(n), mot.name);
        }
        break;
      }
      case 'FunctionDefinition':
      case 'ClassDefinition':
      case 'LambdaExpression': {
        const nom = noeud.getChild('VariableName');
        ici = ouvrir(noeud.name === 'ClassDefinition' ? 'classe' : 'fonction', noeud, portee);
        if (nom && noeud.name !== 'LambdaExpression') {
          const sienne = { genre: 'sienne', de: noeud.from, parametres: aParametres(noeud, lire) };
          lier(portee, nom, () => sienne);
        }
        const parametres = noeud.getChild('ParamList');
        if (parametres) lireParametres(ici, parametres);
        break;
      }
      default:
        // f(x for x in y) has no node of its own.
        if (COMPREHENSIONS.has(noeud.name) || (noeud.name === 'ArgList' && noeud.getChild('for'))) {
          ici = ouvrir('comprehension', noeud, portee);
          lireCibles(ici, noeud, 'for', ['in']);
        }
    }
    for (let n = noeud.firstChild; n; n = n.nextSibling) parcourir(n, ici);
  }

  const racine = nouvellePortee('module', arbre.topNode, null);
  parcourir(arbre.topNode, racine);
  deplacer(racine, racine);
  return racine;
}

// Whether a function of the program takes parameters; a class, those of __init__.
function aParametres(noeud, lire) {
  if (noeud.name === 'FunctionDefinition') {
    return Boolean(noeud.getChild('ParamList')?.getChild('VariableName'));
  }
  const creation = noeud
    .getChild('Body')
    ?.getChildren('FunctionDefinition')
    .find((f) => lire(f.getChild('VariableName') ?? f) === '__init__');
  return (creation?.getChild('ParamList')?.getChildren('VariableName').length ?? 0) > 1;
}

// The names said global or nonlocal are given outside of the function.
function deplacer(portee, racine) {
  for (const [nom, mot] of portee.ailleurs) {
    const liaisons = portee.liaisons.get(nom);
    if (!liaisons) continue;
    let cible = racine;
    if (mot === 'nonlocal') {
      cible = portee.parent ?? racine;
      while (cible.parent && !cible.liaisons.has(nom)) cible = cible.parent;
    }
    if (cible === portee) continue;
    portee.liaisons.delete(nom);
    cible.liaisons.set(nom, [...(cible.liaisons.get(nom) ?? []), ...liaisons]);
  }
  for (const p of portee.dedans) deplacer(p, racine);
}

const memoire = new WeakMap();

// Once for each text: the completion, the help and the parameters ask in turn.
export function analyser(etat) {
  const connue = memoire.get(etat.doc);
  if (connue) return connue;
  const { texte, ajouts } = reparer(etat.doc.toString());
  const arbre =
    ajouts.length > 0
      ? pythonLanguage.parser.parse(texte)
      : (ensureSyntaxTree(etat, etat.doc.length, 100) ?? syntaxTree(etat));
  const analyse = {
    arbre,
    texte,
    lire: (noeud) => texte.slice(noeud.from, noeud.to),
    colonneDe: (p) => {
      const debut = texte.lastIndexOf('\n', p - 1) + 1;
      return Math.min(p - debut, texte.slice(debut).search(/[^ \t]|$/));
    },
    // From the program to the tree, and back.
    vers: (p) => ajouts.reduce((n, a) => (a.position < p ? n + a.longueur : n), p),
    depuis: (p) =>
      ajouts.reduceRight((n, a, i) => {
        const avant = ajouts.slice(0, i).reduce((m, b) => m + b.longueur, 0);
        const debut = a.position + avant;
        return n <= debut ? n : n - Math.min(a.longueur, n - debut);
      }, p),
  };
  analyse.portees = lirePortees(analyse);
  memoire.set(etat.doc, analyse);
  return analyse;
}

const valeurModule = (api, module) =>
  Object.hasOwn(api.modules, module) ? { genre: 'module', module } : null;

function membreDe(api, valeur, nom) {
  if (!valeur || !['module', 'classe', 'objet'].includes(valeur.genre)) return null;
  const { module, classe = null } = valeur;
  const membre = membres(api, module, classe).find((m) => m.nom === nom);
  if (!membre) return null;
  if (membre.genre === 'classe') return { genre: 'classe', module, classe: nom };
  if (membre.genre === 'objet') return { genre: 'objet', module, classe: nom, nom };
  return { genre: 'membre', module, classe, nom };
}

const cleDe = (v) => v && [v.genre, v.module, v.classe, v.nom, v.de].join('/');
const enCours = new Set();

// All the values that a name is given, or null when they differ. A program may give
// a name from itself (a = b, b = a): nothing is known of it.
function accord(api, liaisons) {
  let commune;
  for (const liaison of liaisons) {
    if (enCours.has(liaison)) return null;
    enCours.add(liaison);
    let valeur;
    try {
      valeur = liaison.valeur(api);
    } finally {
      enCours.delete(liaison);
    }
    if (!valeur || (commune && cleDe(commune) !== cleDe(valeur))) return null;
    commune = valeur;
  }
  return commune;
}

const contient = (p, position) => p.de <= position && position <= p.a;

function porteeA(analyse, portee, position) {
  const dedans = portee.dedans.findLast(
    (p) =>
      contient(p, position) ||
      (p.colonne !== null &&
        p.a < position &&
        analyse.texte.slice(p.a, position).trim() === '' &&
        analyse.colonneDe(position) > p.colonne),
  );
  return dedans ? porteeA(analyse, dedans, position) : portee;
}

// undefined: this part of the program does not give the name.
function dansPortee(api, portee, nom, position) {
  const liaisons = (portee.liaisons.get(nom) ?? []).filter((l) => !contient(l, position));
  const toutes = [...liaisons];
  for (const { position: place, module } of portee.etoiles) {
    const connu = valeurModule(api, module);
    const valeur = membreDe(api, connu, nom);
    if (valeur) toutes.push({ position: place, valeur: () => valeur });
  }
  if (toutes.length === 0) return undefined;
  const premiere = Math.min(...toutes.map((l) => l.position));
  const masque = portee.etoiles.some((e) => e.position > premiere && !valeurModule(api, e.module));
  return masque ? null : accord(api, toutes);
}

// The scopes where a name is looked for, from the inside: the body of a class is not
// seen from its methods.
function* visibles(analyse, position) {
  const depart = porteeA(analyse, analyse.portees, position);
  for (let p = depart; p; p = p.parent) {
    if (p.genre !== 'classe' || p === depart) yield p;
  }
}

function chercherNom(analyse, api, nom, position) {
  for (const p of visibles(analyse, position)) {
    const valeur = dansPortee(api, p, nom, position);
    if (valeur !== undefined) return valeur;
  }
  return null;
}

export function valeurDe(analyse, api, noeud) {
  if (!noeud) return null;
  if (noeud.name === 'VariableName') {
    return chercherNom(analyse, api, analyse.lire(noeud), noeud.from);
  }
  if (noeud.name === 'MemberExpression') {
    const nom = noeud.getChild('PropertyName');
    return nom && membreDe(api, valeurDe(analyse, api, noeud.firstChild), analyse.lire(nom));
  }
  if (noeud.name === 'ParenthesizedExpression') {
    return valeurDe(analyse, api, noeud.firstChild?.nextSibling);
  }
  if (noeud.name === 'CallExpression') {
    const appele = valeurDe(analyse, api, noeud.firstChild);
    // What a function gives is not in the API.
    if (appele?.genre !== 'classe') return null;
    return { genre: 'objet', module: appele.module, classe: appele.classe };
  }
  return null;
}

// x = led.RED gives a number, not the constant; x = led.on is still the method.
function affectee(analyse, api, noeud) {
  const valeur = valeurDe(analyse, api, noeud);
  if (valeur?.genre !== 'membre') return valeur;
  return membreDecrit(api, valeur)?.genre.match(/^(fonction|methode)$/) ? valeur : null;
}

export function portee(etat, position, api) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const resultat = new Map();
  for (const p of visibles(analyse, place)) {
    const noms = [...p.liaisons.keys()];
    for (const { module } of p.etoiles) noms.push(...membres(api, module, null).map((m) => m.nom));
    for (const nom of noms) {
      // _ is also what reparer() adds.
      if (nom === '_' || resultat.has(nom)) continue;
      const valeur = dansPortee(api, p, nom, place);
      if (valeur !== undefined) resultat.set(nom, valeur);
    }
  }
  return resultat;
}

// The Membre (modele.mjs) that a Valeur names, or null: an object made by the program
// has none.
export function membreDecrit(api, valeur) {
  if (!valeur || valeur.genre === 'module' || valeur.genre === 'sienne') return null;
  const { genre, module, classe, nom } = valeur;
  if (genre === 'objet' && !nom) return null;
  const [dans, cherche] = genre === 'membre' ? [classe, nom] : [null, classe];
  return membres(api, module, dans).find((m) => m.nom === cherche) ?? null;
}

export function resoudre(etat, position, api) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  let noeud = null;
  for (const cote of [1, -1]) {
    const n = analyse.arbre.resolveInner(place, cote);
    if (n.name === 'VariableName' || n.name === 'PropertyName') {
      noeud = n;
      break;
    }
  }
  if (!noeud) return null;
  const { parent } = noeud;
  let valeur;
  if (noeud.name === 'PropertyName') {
    if (parent.name !== 'MemberExpression') return null;
    valeur = valeurDe(analyse, api, parent);
  } else if (parent.name === 'ImportStatement' && noeud.prevSibling?.name !== 'as') {
    const tout = enfants(parent);
    const place2 = tout.findIndex((n) => n.name === 'import');
    if (tout[0].name !== 'from' || place2 < 0 || noeud.from < tout[place2].from) return null;
    const module = tout.slice(1, place2).map(analyse.lire).join('');
    valeur = membreDe(api, { genre: 'module', module }, analyse.lire(noeud));
  } else {
    // The name of an argument: f(color=3).
    if (parent.name === 'ArgList' && noeud.nextSibling?.name === 'AssignOp') return null;
    valeur = valeurDe(analyse, api, noeud);
  }
  const membre = membreDecrit(api, valeur);
  if (!membre) return null;
  return {
    module: valeur.module,
    classe: valeur.genre === 'membre' ? valeur.classe : null,
    membre,
    de: analyse.depuis(noeud.from),
    a: analyse.depuis(noeud.to),
  };
}
