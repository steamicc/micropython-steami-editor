// What the names of a program are: which class of the API a variable comes from.
// Pure: a state of the editor and the API file, no DOM.
//
// portee(etat, position, api) -> Map<name, Valeur | null>: every name known at this
//   position; null when it exists and nobody knows what it is. A variable that is
//   given two different things is unknown, null here: no help rather than the help of another
//   class. None does not count, and int with float is a number.
// prudence(etat, position, api) -> { donne, plusBas, dAilleurs… }, for a name to write here:
//   donne(nom): the program gives it somewhere, outside of its functions;
//   plusBas(nom): the program gives it below only, and what is written here runs before;
//     in a function, when the program calls it above.
//   inconnu: an import * of a module that nobody knows may give any name here.
//   importe(nom): what it is here comes from an import only, not from the student;
//   modules: Set of the names of the modules that the program imports, anywhere;
//   imbriquee: this place is in a function written inside another one.
//   dAilleurs(nom): the program reads it besides here, and perhaps from such an import.
// resoudre(etat, position, api) -> { module, classe, membre, phrase, de, a } | null: the
//   name of the API written at this position (from de to a); membre: see modele.mjs.
//   phrase: its French sentence, or the one of what it gives, or null. A variable of the
//   program whose type is sure: { module: null, classe: null, membre: null, nom, phrase… }.
// valeurDe(analyse, api, noeud) -> Valeur | null: what an expression names, a member being
//   itself: led.RED.
// resultatDe(analyse, api, noeud) -> Valeur | null: what it gives once read: the type of a
//   property, not the property; a method stays itself.
// phraseDe(api, valeur) -> French sentence | null, of the member that a Valeur names.
// appeleeAvant(analyse, noeud, enonce) -> boolean: whether a function or a class (noeud) may
//   run before this statement, of the block around it.
// membresSiens(analyse, api, noeud, valeur) -> [Membre] | null: the names of a class of the
//   program, or of an object of it, that this expression gives (valeur: what resultatDe() says
//   of it); null for anything else. The private ones only after self, the first argument of a
//   method, whatever its name.
// estPeutEtreValeur(analyse, noeud) -> boolean: of an expression that nobody knows: not a
//   name that the program does not give, nor one that only comes from an import.
// analyser(etat) -> Analyse: the tree of the program, that the functions above use.
// analyserTexte(programme) -> Analyse: the same without an editor.
// nomDans(api, portee, nom) -> { valeur, positions } | null: what this part of the program
//   alone (one of Analyse.portees) says of a name, and where it is given.
//
// Valeur: { genre: 'module', module }
//   | { genre: 'classe' | 'objet', module, classe, nom? }: a class, or an object of it
//     (nom: its name in the module, for an object ready to use such as Steami)
//   | { genre: 'membre', module, classe | null, nom }: function, method, constant...
//   | { genre: 'sienne', de, parametres, estClasse }: function or class of the program
//   | { genre: 'instance', de }: an object of the class of the program that starts there
//   | { genre: 'autre', cree? }: one of several of those above, or one that nobody follows:
//     nothing is known of it but that it has not the methods of Python. cree: calling it makes
//     an object.
//   | { genre: 'donnee', type }: a value of Python (types.mjs). Its methods are members,
//     with module: null, the type as classe, and sur: the value they are asked of.
import { pythonLanguage } from '@codemirror/lang-python';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { decorateursDe, enfants, lireClasse, meresDe } from './classes.mjs';
import { membres, membresDeClasse, moduleDe, typesDe } from './modele.mjs';
import { FONCTIONS } from './python.mjs';
import { reparer } from './reparer.mjs';
import {
  autreChose,
  cleDe,
  contenant,
  deConstante,
  depuisFormes,
  donnee,
  element,
  estRempli,
  fusion,
  litteral,
  operation,
  phraseDuResultat,
  rendue,
  sansElements,
  tranche,
  typePython,
} from './types.mjs';

const COMPREHENSIONS = new Set([
  'ComprehensionExpression',
  'ArrayComprehensionExpression',
  'DictionaryComprehensionExpression',
  'SetComprehensionExpression',
]);

function nouvellePortee(analyse, genre, noeud, parent) {
  return {
    analyse,
    genre, // 'module' | 'fonction' | 'classe' | 'comprehension'
    de: noeud.from,
    a: noeud.to,
    // The column of def or class: the blank lines below belong to it when they go
    // further to the right.
    colonne: null,
    parent,
    dedans: [],
    // name -> [{ position, de, a, valeur(api, env), cite(nom), avec }]: cite: whether its
    // expression reads a name, avec: those given with it, a, b = b, a, itself included.
    liaisons: new Map(),
    usages: new Map(), // name -> [node]: where it is written
    lues: new Map(), // name -> { api, valeur }: what all of them give
    etoiles: [], // from module import *
    ailleurs: new Map(), // name -> 'global' | 'nonlocal'
  };
}

// The names that each part of the program gives, with what they are given.
function lirePortees(analyse) {
  const { arbre, lire, colonneDe } = analyse;
  const inconnue = () => null;

  // affectation: [from, to] of an assignment, not done yet when the cursor is in it.
  // reste: { cite, avec }, see nouvellePortee().
  const lier = (portee, noeud, valeur = inconnue, affectation = null, reste = SEUL) => {
    const nom = lire(noeud);
    if (!portee.liaisons.has(nom)) portee.liaisons.set(nom, []);
    const [de, a] = affectation ?? [-1, -1];
    portee.liaisons.get(nom).push({ position: noeud.from, de, a, valeur, ...reste });
  };
  const citer = (sources) => (nom) =>
    sources.some((source) => {
      let trouve = false;
      if (!lire(source).includes(nom)) return trouve;
      source.cursor().iterate((n) => {
        trouve ||= n.name === 'VariableName' && lire(n) === nom;
        return !trouve;
      });
      return trouve;
    });
  const simples = (noeuds) => noeuds.filter((n) => n.name === 'VariableName').map(lire);
  const usages = [];
  const sansVirgules = (noeuds) => noeuds.filter((n) => n.name !== ',' && n.name !== 'Comment');
  const sur = (noeuds) => !noeuds.some((n) => n.name === '*' || n.type.isError);
  // self.a = 3: what the objects of the classes have. signe: of self.a += 3.
  const donner = (objet, nom, valeur, signe = null) => {
    const { attributs } = analyse;
    if (!attributs.has(nom)) attributs.set(nom, []);
    attributs.get(nom).push({ objet, valeur, signe });
  };
  const attribuer = (cible, valeur = inconnue, signe = null) => {
    const nom = cible.getChild('PropertyName');
    if (nom) donner(cible.firstChild, lire(nom), valeur, signe);
  };
  // a, b = f(), or for a, b in...: one by one. lu(api, env): the value of all of them.
  const deballer = (portee, cibles, lu, affectation, reste) => {
    cibles.forEach((cible, i) => {
      const un = cibles.length === 1 ? lu : (api, env) => element(api, lu(api, env), i);
      if (cible.name === 'MemberExpression') attribuer(cible, un);
      else if (cible.name !== 'VariableName') lierTout(portee, cible, affectation);
      else lier(portee, cible, un, affectation, reste);
    });
  };
  const lierTout = (portee, noeud, affectation) => {
    if (noeud.name === 'VariableName') lier(portee, noeud, inconnue, affectation);
    else if (noeud.name === 'MemberExpression') attribuer(noeud);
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
    if (depuis) analyse.modules.add(module.split('.')[0]);
    if (place < 0) return;
    const suite = tout.slice(place + 1);
    for (let i = 0; i < suite.length; i += 1) {
      const n = suite[i];
      if (depuis && n.name === '*') portee.etoiles.push({ position: n.from, module });
      if (n.name !== 'VariableName') continue;
      let cible = n;
      let nom = lire(n);
      const paquet = nom;
      while (suite[i + 1]?.name === '.') {
        nom += `.${suite[i + 2] ? lire(suite[i + 2]) : ''}`;
        i += 2;
      }
      if (!depuis) analyse.modules.add(nom.split('.')[0]);
      // import a.b gives a, but import a.b as c gives a.b.
      if (suite[i + 1]?.name !== 'as') nom = paquet;
      else {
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
    const { groupes, valeurs } = cotes(noeud);
    const affectation = [noeud.from, noeud.to];
    const avec = simples(groupes.flat());
    for (const cibles of groupes) {
      const lisible = sur([...cibles, ...valeurs]);
      if (lisible && cibles.length === valeurs.length) {
        cibles.forEach((cible, i) => {
          const lu = (api, env) => resultatDe(analyse, api, valeurs[i], env);
          // a = b = []: two names for one list.
          const une = (api, env) =>
            groupes.length > 1 ? sansElements(lu(api, env)) : lu(api, env);
          deballer(portee, [cible], une, affectation, { cite: citer([valeurs[i]]), avec });
        });
      } else if (lisible && (valeurs.length === 1 || cibles.length === 1)) {
        // a, b = c, or x = 1, 2
        const lu = (api, env) => {
          const lus = valeurs.map((v) => resultatDe(analyse, api, v, env));
          return valeurs.length === 1 ? lus[0] : contenant('tuple', lus);
        };
        deballer(portee, cibles, lu, affectation, { cite: citer(valeurs), avec });
      } else for (const cible of cibles) lierTout(portee, cible, affectation);
    }
  }

  // x += 1
  function lireAjout(portee, noeud) {
    const [cible, signe, valeur] = sansVirgules(enfants(noeud));
    const affectation = [noeud.from, noeud.to];
    if (signe?.name !== 'UpdateOp' || !valeur) return false;
    if (cible.name === 'MemberExpression') {
      const ajout = (api, env) => resultatDe(analyse, api, valeur, env);
      attribuer(cible, ajout, lire(signe).slice(0, -1));
      return true;
    }
    if (cible.name !== 'VariableName') return false;
    const lu = (api, env) => ajoutee(analyse, api, noeud, env);
    lier(portee, cible, lu, affectation, { cite: citer([noeud]), avec: simples([cible]) });
    return true;
  }

  // for a, b in c, also several times in a comprehension.
  function lireBoucles(portee, noeud) {
    let cibles = null;
    for (let n = noeud.firstChild; n && n.name !== 'Body'; n = n.nextSibling) {
      if (n.name === 'for') cibles = [];
      else if (n.name === 'in' && cibles) {
        const source = n.nextSibling;
        const lies = sansVirgules(cibles);
        cibles = null;
        if (!source || source.type.isError || source.nextSibling?.name === ',' || !sur(lies)) {
          for (const nom of lies) lierTout(portee, nom);
          continue;
        }
        const lu = (api, env) => element(api, resultatDe(analyse, api, source, env));
        deballer(portee, lies, lu, null, { cite: citer([source]), avec: simples(lies) });
      } else cibles?.push(n);
    }
    for (const n of cibles ?? []) lierTout(portee, n);
  }

  // async with scan() as a: what it gives is itself, for those of the API.
  function lireAvec(portee, noeud) {
    for (const n of enfants(noeud)) {
      if (n.name === 'Body') break;
      const cible = n.name === 'as' ? n.nextSibling : null;
      if (cible?.name !== 'VariableName') continue;
      const source = n.prevSibling;
      const lu = (api, env) => {
        const valeur = resultatDe(analyse, api, source, env);
        if (estSienne(valeur)) return valeurDuWith(analyse, api, valeur);
        const ouvert = valeur?.genre === 'objet' || /^iter\b/.test(valeur?.type ?? '');
        return ouvert ? valeur : null;
      };
      // with open('a') as self.b: the parser stops at self.
      const [, attribut] = analyse.texte.slice(cible.to).match(ATTRIBUT) ?? [];
      if (attribut) {
        donner(cible, attribut, lu);
        continue;
      }
      lier(portee, cible, lu, null, { cite: citer([source]), avec: [lire(cible)] });
    }
  }

  // The names between two words: as a.
  function lireCibles(portee, noeud, apres, avant) {
    let dedans = false;
    for (const n of enfants(noeud)) {
      if (n.name === apres) dedans = true;
      else if (avant.includes(n.name)) dedans = false;
      else if (dedans) lierTout(portee, n);
    }
  }

  // soi: what the first one is, in a method.
  function lireParametres(portee, noeud, soi) {
    let precedent = null;
    for (const n of enfants(noeud)) {
      if (soi && n.name === 'VariableName' && precedent === '(') {
        lier(portee, n, () => soi, null, { ...SEUL, soi: true });
      } else if (n.name === 'VariableName' && precedent !== 'AssignOp') lier(portee, n);
      precedent = n.name;
    }
  }

  function ouvrir(genre, noeud, parent) {
    const portee = nouvellePortee(analyse, genre, noeud, parent);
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
      case 'MemberExpression': {
        const nom = noeud.getChild('PropertyName');
        if (!nom) break;
        const { acces } = analyse;
        if (!acces.has(lire(nom))) acces.set(lire(nom), []);
        acces.get(lire(nom)).push(noeud);
        break;
      }
      case 'VariableName':
        usages.push({ portee, nom: lire(noeud), noeud });
        return;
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
        if (noeud.name === 'UpdateStatement' && lireAjout(portee, noeud)) break;
        for (const n of enfants(noeud)) {
          if (n.name === 'UpdateOp') break;
          lierTout(portee, n, [noeud.from, noeud.to]);
        }
        break;
      case 'ForStatement':
        lireBoucles(portee, noeud);
        break;
      case 'WithStatement':
        lireAvec(portee, noeud);
        break;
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
          const sienne = {
            genre: 'sienne',
            de: noeud.from,
            parametres: aParametres(noeud, lire),
            estClasse: ici.genre === 'classe',
          };
          analyse.siennes.set(noeud.from, { noeud, portee: ici, valeur: sienne });
          lier(portee, nom, () => sienne);
        }
        const parametres = noeud.getChild('ParamList');
        if (parametres) lireParametres(ici, parametres, soiDe(analyse, noeud, portee));
        for (let n = noeud.firstChild; n; n = n.nextSibling) {
          // Its name and a=b are read outside.
          if (n.name !== 'ParamList') parcourir(n, n.name === 'VariableName' ? portee : ici);
          else {
            for (let p = n.firstChild; p; p = p.nextSibling) {
              parcourir(p, p.prevSibling?.name === 'AssignOp' ? portee : ici);
            }
          }
        }
        return;
      }
      default:
        // f(x for x in y) has no node of its own.
        if (COMPREHENSIONS.has(noeud.name) || (noeud.name === 'ArgList' && noeud.getChild('for'))) {
          ici = ouvrir('comprehension', noeud, portee);
          lireBoucles(ici, noeud);
        }
    }
    for (let n = noeud.firstChild; n; n = n.nextSibling) parcourir(n, ici);
  }

  const racine = nouvellePortee(analyse, 'module', arbre.topNode, null);
  parcourir(arbre.topNode, racine);
  deplacer(racine, racine);
  for (const { portee, nom, noeud } of usages) {
    for (const p of dAuDehors(portee, nom)) {
      if (!p.liaisons.has(nom)) continue;
      if (!p.usages.has(nom)) p.usages.set(nom, []);
      p.usages.get(nom).push(noeud);
      break;
    }
  }
  return racine;
}

// What the first argument of this function is: an object of the class that it is written in, or
// the class itself.
function soiDe({ lire, siennes }, noeud, { genre, de }) {
  if (genre !== 'classe' || noeud.name !== 'FunctionDefinition') return null;
  const decorateurs = decorateursDe(noeud, lire);
  if (decorateurs.includes('@staticmethod')) return null;
  const nom = noeud.getChild('VariableName');
  const deLaClasse = decorateurs.includes('@classmethod') || (nom && lire(nom) === '__new__');
  return deLaClasse ? (siennes.get(de)?.valeur ?? null) : { genre: 'instance', de };
}

// The end of x.name.
const ATTRIBUT = /^\.([A-Za-z_\u00a1-\uffff][\w\u00a1-\uffff]*)(?![\w\u00a1-\uffff.[(])/;
const SEUL = { cite: () => false, avec: [] };

// The two sides of a, b = c = d, e: groupes: the nodes of each target, valeurs: those at the
// right of the last =.
function cotes(noeud) {
  const groupes = [[]];
  for (const n of enfants(noeud)) {
    if (n.name === 'AssignOp') groupes.push([]);
    else if (!['TypeDef', ',', 'Comment'].includes(n.name)) groupes.at(-1).push(n);
  }
  return { valeurs: groupes.length > 1 ? groupes.pop() : [], groupes };
}

// The scopes where a name is looked for, from the inside: the body of a class is not seen
// from its methods, and global goes straight to the program.
function* dAuDehors(depart, nom = null) {
  for (let p = depart; p; p = p.parent) {
    if (p.ailleurs.get(nom) === 'global') {
      while (p.parent) p = p.parent;
    }
    if (p.genre !== 'classe' || p === depart) yield p;
  }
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
  const analyse = analyserTexte(
    etat.doc.toString(),
    () => ensureSyntaxTree(etat, etat.doc.length, 100) ?? syntaxTree(etat),
  );
  // The parser had no time to finish: the next one asks it to go on.
  if (analyse.arbre.length >= analyse.texte.length) memoire.set(etat.doc, analyse);
  return analyse;
}

// intact: gives the tree of the program when nothing is open in it.
export function analyserTexte(programme, intact = () => pythonLanguage.parser.parse(programme)) {
  const { texte, ajouts } = reparer(programme);
  const arbre = ajouts.length > 0 ? pythonLanguage.parser.parse(texte) : intact();
  const analyse = {
    arbre,
    texte,
    modules: new Set(), // those that the program imports, anywhere: aioble for aioble.central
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
  // The classes and the functions of the program, by where they start.
  analyse.siennes = new Map();
  analyse.attributs = new Map(); // name -> [{ objet, valeur(api, env), signe }]: x.name = valeur
  analyse.acces = new Map(); // name -> [node]: where x.name is written
  analyse.lus = new Map(); // what is read of them, see uneFois()
  analyse.portees = lirePortees(analyse);
  return analyse;
}

function valeurModule(api, nom) {
  const module = moduleDe(api, nom);
  return module === null ? null : { genre: 'module', module };
}

function membreDe(api, valeur, nom) {
  const python = typePython(api, valeur);
  if (python) {
    const connu = membres(api, null, python).some((m) => m.nom === nom);
    return connu ? { genre: 'membre', module: null, classe: python, nom, sur: valeur } : null;
  }
  if (!valeur || !['module', 'classe', 'objet'].includes(valeur.genre)) return null;
  const { module, classe = null } = valeur;
  const membre = membres(api, module, classe).find((m) => m.nom === nom);
  // bme280.const: the package imports it itself.
  if (!membre) return valeur.genre === 'module' ? valeurModule(api, `${module}.${nom}`) : null;
  if (membre.genre === 'classe') return { genre: 'classe', module, classe: nom };
  if (membre.genre === 'objet') return { genre: 'objet', module, classe: nom, nom };
  return { genre: 'membre', module, classe, nom };
}

// ---- The classes of the program.

const estSienne = (v) => v?.genre === 'instance' || Boolean(v?.estClasse);

// A class of the program and those above it, the closest first: { siennes: those of
// analyse.siennes, api: [Valeur], classe: see lireClasse() }. What nobody knows is left out.
function classeDe(analyse, api, de) {
  return uneFois(analyse.lus, `classe ${de}`, api, () => {
    const sienne = analyse.siennes.get(de);
    const lue = { siennes: [sienne], api: [] };
    const dessus = [];
    for (const noeud of meresDe(sienne.noeud)) {
      const mere = valeurDe(analyse, api, noeud, {});
      if (mere?.genre === 'classe') lue.api.push(mere);
      const trouvee = mere?.estClasse ? classeDe(analyse, api, mere.de) : null;
      if (!trouvee) continue;
      dessus.push(trouvee.classe);
      lue.siennes.push(...trouvee.siennes.filter((s) => !lue.siennes.includes(s)));
      lue.api.push(...trouvee.api);
    }
    return { ...lue, classe: lireClasse(analyse, sienne.noeud, dessus) };
  });
}

// What a function of the program gives: only an object of its classes is followed, when each
// return gives it.
// attendue: it is called with await.
function resultatSien(analyse, api, de, attendue) {
  const { noeud } = analyse.siennes.get(de);
  if (Boolean(noeud.getChild('async')) !== attendue) return null;
  const valeur = uneFois(analyse.lus, `retour ${de}`, api, () => {
    let commune;
    noeud
      .getChild('Body')
      ?.cursor()
      .iterate(({ name, node }) => {
        if (/^(Function|Class)Definition$|^LambdaExpression$/.test(name)) return false;
        if (name === 'YieldStatement' || name === 'YieldExpression') commune = null;
        if (name !== 'ReturnStatement') return true;
        const [, ...valeurs] = enfants(node);
        const lue = valeurs.length === 1 ? resultatDe(analyse, api, valeurs[0], {}) : null;
        commune = fusion(commune, valeurs.length === 0 ? donnee('None') : lue);
        return true;
      });
    return commune ?? null;
  });
  if (!valeur || valeur.genre === 'donnee' || valeur.genre === 'instance') {
    return valeur?.genre === 'instance' ? valeur : null;
  }
  return autreChose(valeur);
}

// with Robot() as r: what __enter__ gives, itself most of the time.
function valeurDuWith(analyse, api, objet) {
  const entrer = membreSien(analyse, api, objet, '__enter__');
  const donne = entrer?.genre === 'sienne' && resultatSien(analyse, api, entrer.de, false);
  return donne || { genre: 'autre' };
}

// super() in a method: an object of the only class above, or nothing that is known.
function valeurDeSuper(analyse, api, noeud) {
  let classe = noeud;
  while (classe && classe.name !== 'ClassDefinition') classe = classe.parent;
  if (!classe) return null;
  const meres = meresDe(classe);
  const mere = meres.length === 1 ? valeurDe(analyse, api, meres[0], {}) : null;
  if (mere?.estClasse) return { genre: 'instance', de: mere.de };
  if (mere?.genre !== 'classe') return { genre: 'autre' };
  return { genre: 'objet', module: mere.module, classe: mere.classe };
}

// All that a name of an object may be, of those that the program gives it; a null for what
// nobody knows.
function valeursDuMembre(analyse, api, de, nom) {
  const lue = classeDe(analyse, api, de);
  if (!lue) return [null];
  const valeurs = [];
  const dans = lue.siennes.find(({ portee }) => portee.liaisons.has(nom));
  if (dans) {
    const fonctions = dans.portee.liaisons
      .get(nom)
      .map((l) => uneFois(lues, l, api, () => l.valeur(api, {})))
      .filter((v) => v?.genre === 'sienne' && !v.estClasse);
    const decorateursDuNom = (v) => decorateursDe(analyse.siennes.get(v.de).noeud, analyse.lire);
    const propriete = fonctions.find((v) => decorateursDuNom(v).includes('@property'));
    if (propriete) return [resultatSien(analyse, api, propriete.de, false)];
    const methode = fonctions.at(-1);
    if (methode) {
      const parametres = (lue.classe.methodes[nom] ?? []).length > 0;
      valeurs.push({ ...methode, parametres });
    } else valeurs.push(dansPortee(api, dans.portee, nom, NaN) ?? null);
  }
  const ajouts = [];
  for (const { objet, valeur, signe } of analyse.attributs.get(nom) ?? []) {
    const base = resultatDe(analyse, api, objet, {});
    // Of another class.
    if (base && !(estSienne(base) && lue.siennes.some((s) => s.portee.de === base.de))) continue;
    if (base && signe !== null) ajouts.push([signe, valeur(api, {})]);
    else valeurs.push(base ? valeur(api, {}) : null);
  }
  return ajouts.reduce(
    (v, [signe, b]) => [...v, operation(v.reduce(fusion, undefined), signe, b)],
    valeurs,
  );
}

// Valeur | null: what x.nom is, x being an object of a class of the program or this class.
function membreSien(analyse, api, { de }, nom) {
  return uneFois(analyse.lus, `${de}.${nom}`, api, () => {
    const valeurs = valeursDuMembre(analyse, api, de, nom);
    if (valeurs.length > 0) {
      const valeur = valeurs.reduce(fusion, undefined) ?? null;
      if (!estRempli(valeur)) return valeur;
      const { siennes } = classeDe(analyse, api, de);
      // Where nobody knows what x is in x.nom, it may be this one.
      const usages = (analyse.acces.get(nom) ?? []).filter((noeud) => {
        const base = resultatDe(analyse, api, noeud.firstChild, {});
        return !base || siennes.some((s) => s.portee.de === base.de);
      });
      return contenu(analyse, api, valeur, usages, () => ({}));
    }
    for (const { module, classe } of classeDe(analyse, api, de).api) {
      const membre = membreDe(api, { genre: 'objet', module, classe }, nom);
      if (membre) return membre;
    }
    return null;
  });
}

export function membresSiens(analyse, api, noeud, valeur) {
  if (!estSienne(valeur)) return null;
  const lue = classeDe(analyse, api, valeur.de);
  if (!lue) return [];
  const { classe } = lue;
  const nom = analyse.lire(noeud);
  const ici = [...visibles(analyse, noeud.from, nom)].find((p) => p.liaisons.has(nom));
  const estSoi = noeud.name === 'VariableName' && ici?.liaisons.get(nom).every((l) => l.soi);
  // What its objects have is not asked of the class: Robot.nom.
  const siens = membresDeClasse(classe)
    .filter((m) => estSoi || !classe.prives.includes(m.nom))
    .map((m) => ({ ...m, rang: -1 }));
  const dessus = lue.api.flatMap((v) => membres(api, v.module, v.classe));
  const uniques = new Map();
  for (const m of [...siens, ...dessus]) if (!uniques.has(m.nom)) uniques.set(m.nom, m);
  return [...uniques.values()].filter((m) => !valeur.estClasse || m.genre !== 'propriete');
}

// What each assignment gives, read once: in x2 = x1, x1 = x0... each name would
// otherwise be read again for every use of it. Every name of a circle (a = b, b = a)
// is unknown, wherever it is read from.
const lues = new WeakMap(); // liaison -> { api, valeur }

function uneFois(table, cle, api, lire) {
  const lue = table.get(cle);
  if (lue?.api === api) return lue.valeur;
  // While it is being read: a circle.
  table.set(cle, { api, valeur: null });
  const valeur = lire();
  table.set(cle, { api, valeur });
  return valeur;
}

// The names that a statement gives together and that it reads: a, b = b, a + b.
function ensemble(portee, nom) {
  const noms = new Set([nom]);
  for (const n of noms) {
    for (const { avec, cite } of portee.liaisons.get(n) ?? []) {
      for (const autre of avec) if (cite(autre) && portee.liaisons.has(autre)) noms.add(autre);
    }
  }
  return noms;
}

// How many times the values are read again with what they gave.
const TOURS_MAX = 6;

// All the values that a name is given, or null when they differ: first those that do not
// depend on it, then the others, x = x + 1, read with what it is so far, until nothing
// changes. So for the names that depend on each other. env: how the others are given this,
// { portee, valeurs: Map<name, Valeur | null | undefined> }.
function accord(api, portee, nom, position) {
  const valeurs = new Map();
  const suites = new Map();
  const noms = ensemble(portee, nom);
  for (const n of noms) {
    const liaisons = donnees(api, portee, n, position);
    const suit = (l) => [...noms].some(l.cite);
    let commune = liaisons ? undefined : null;
    for (const l of liaisons ?? []) {
      if (commune !== null && !suit(l)) {
        commune = fusion(
          commune,
          uneFois(lues, l, api, () => l.valeur(api, {})),
        );
      }
    }
    valeurs.set(n, noms.size > 1 ? sansElements(commune) : commune);
    suites.set(n, (liaisons ?? []).filter(suit));
  }
  const env = { portee, valeurs };
  // First those that nothing else gives.
  const ordre = [...noms].sort((a, b) => Boolean(valeurs.get(a)) - Boolean(valeurs.get(b)));
  for (let tour = 0; tour < TOURS_MAX; tour += 1) {
    let change = false;
    for (const n of ordre) {
      const avant = valeurs.get(n);
      let valeur = avant;
      for (const l of suites.get(n)) {
        if (valeur !== null) valeur = fusion(valeur, l.valeur(api, env));
      }
      change ||= cleDe(valeur) !== cleDe(avant);
      valeurs.set(n, valeur);
    }
    if (!change) return valeurs.get(nom);
  }
  return null;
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

// undefined: this part of the program does not give the name. env: given inside of the
// expression of an assignment only (accord).
function dansPortee(api, portee, nom, position, env) {
  if (env?.portee === portee && env.valeurs.has(nom)) return env.valeurs.get(nom) ?? null;
  const enCours = (portee.liaisons.get(nom) ?? []).some((l) => contient(l, position));
  // An assignment that reads its own name in another scope.
  if (env && enCours) return null;
  if (enCours) return lireNom(api, portee, nom, position);
  const valeur = uneFois(portee.lues, nom, api, () => lireNom(api, portee, nom, NaN));
  const change = !env && estRempli(valeur) && usagesSauf(portee, nom, position).change;
  return change ? lireNom(api, portee, nom, position) : valeur;
}

// What gives this name, but the assignment at this position; null when a star may hide them.
function donnees(api, portee, nom, position) {
  const toutes = (portee.liaisons.get(nom) ?? []).filter((l) => !contient(l, position));
  for (const { position: place, module } of portee.etoiles) {
    const valeur = membreDe(api, valeurModule(api, module), nom);
    if (valeur) toutes.push({ position: place, valeur: () => valeur, ...SEUL });
  }
  const premiere = Math.min(...toutes.map((l) => l.position));
  const masque = portee.etoiles.some((e) => e.position > premiere && !valeurModule(api, e.module));
  return masque ? null : toutes;
}

function lireNom(api, portee, nom, position) {
  const valeur = accord(api, portee, nom, position);
  return estRempli(valeur) ? remplir(api, portee, nom, valeur, position) : valeur;
}

// ---- A list or a dictionary changed in place, m[0] = 3, m.append(3): its elements are known
// when all of them agree, and when nobody else may change them.

// Where the program writes a name, but in the statement at this position, the part before
// its block. change: there was one.
function usagesSauf(portee, nom, position) {
  const tous = portee.usages.get(nom) ?? [];
  const usages = tous.filter((noeud) => {
    let enonce = noeud.parent;
    while (enonce.parent && !/(Statement|Definition)$/.test(enonce.name)) enonce = enonce.parent;
    const a = enonce.getChild('Body')?.from ?? enonce.to;
    return !contient({ de: enonce.from, a }, position);
  });
  return { usages, change: usages.length < tous.length };
}

function remplir(api, portee, nom, depart, position) {
  const { usages } = usagesSauf(portee, nom, position);
  const envDe = (valeur) => ({ portee, valeurs: new Map([[nom, valeur]]) });
  return contenu(portee.analyse, api, depart, usages, envDe);
}

// A list with what these uses of it put in it. envDe: see accord(), for what it is so far.
function contenu(analyse, api, depart, usages, envDe) {
  let valeur = depart;
  for (let tour = 0; tour < TOURS_MAX; tour += 1) {
    const avant = valeur;
    const env = envDe(avant);
    for (const noeud of usages) {
      const ajout = apport(analyse, api, noeud, env, donnee(typePython(api, depart)));
      if (ajout) valeur = fusion(valeur, ajout);
    }
    if (cleDe(valeur) === cleDe(avant)) return valeur;
  }
  return sansElements(valeur);
}

// The functions that only read what they are given, unless the program has its own.
const FONCTIONS_LISENT = new Set(
  'all any bool bytearray bytes dict enumerate filter isinstance len list map print repr reversed set sorted str sum tuple type zip'.split(
    ' ',
  ),
);
const METHODES_LISENT = new Set('count extend format index join remove update'.split(' '));
const SUITES = new Set(['ParenthesizedExpression', 'ConditionalExpression', 'BinaryExpression']);
const meme = (a, b) => a?.from === b?.from && a?.to === b?.to;

// What this use of a list or of a dictionary puts in it, as another one: [3] for
// m.append(3); inconnu, without elements, when nobody knows; null when it only reads.
function apport(analyse, api, noeud, env, inconnu) {
  const lu = (n) => resultatDe(analyse, api, n, env);
  const avec = (valeur, cle) =>
    inconnu.type === 'dict' ? contenant('dict', [valeur], [cle]) : contenant('list', [valeur]);
  const { parent } = noeud;
  if (parent.name === 'MemberExpression' && meme(parent.firstChild, noeud)) {
    const methode = parent.getChild('PropertyName');
    if (methode) return apportMethode();
    return apportPlace();
  }
  return lit(analyse, api, noeud, env) ? null : inconnu;

  function apportMethode() {
    const appel = parent.parent;
    if (appel.name !== 'CallExpression' || !meme(appel.firstChild, parent)) return inconnu;
    const nom = analyse.lire(parent.getChild('PropertyName'));
    if (!['append', 'insert', 'extend', 'update', 'setdefault'].includes(nom)) return null;
    const liste = appel.getChild('ArgList');
    const lus = liste && dansCrochets(liste);
    if (!lus) return inconnu;
    const place = nom === 'insert' ? 1 : 0;
    // Nothing is written yet.
    if (!lus[place]) return null;
    if (nom === 'setdefault') return avec(lus[1] ? lu(lus[1]) : null, lu(lus[0]));
    const valeur = lu(lus[place]);
    if (nom === 'update') return typePython(api, valeur) === 'dict' ? valeur : inconnu;
    return avec(nom === 'extend' ? element(api, valeur) : valeur);
  }

  // m[0] = 3
  function apportPlace() {
    const dans = parent.parent;
    const [rang] = enfants(parent.getChild('Subscript') ?? parent).filter(
      (n) => !SIGNES.has(n.name),
    );
    const mettre = (valeur) =>
      rang?.name === 'Slice' ? avec(element(api, valeur)) : avec(valeur, rang && lu(rang));
    if (dans.name === 'UpdateStatement' && meme(dans.firstChild, parent)) {
      return mettre(ajoutee(analyse, api, dans, env));
    }
    if (dans.name === 'AssignStatement') {
      const { groupes, valeurs } = cotes(dans);
      const cibles = groupes.find((g) => g.some((n) => meme(n, parent)));
      if (!cibles) return null;
      const i = cibles.findIndex((n) => meme(n, parent));
      if (cibles.some((n) => n.name === '*')) return inconnu;
      if (cibles.length === valeurs.length) return mettre(lu(valeurs[i]));
      return valeurs.length === 1 ? mettre(element(api, lu(valeurs[0]), i)) : inconnu;
    }
    return estCible(parent) ? inconnu : null;
  }
}

// (a, m[0]) = b, for m[0] in b, with b as m[0].
function estCible(noeud) {
  let n = noeud;
  while (/^(Tuple|Array|Parenthesized)Expression$/.test(n.parent.name)) n = n.parent;
  const { name } = n.parent;
  if (name === 'AssignStatement')
    return cotes(n.parent)
      .groupes.flat()
      .some((c) => meme(c, n));
  if (n.prevSibling?.name === 'as') return true;
  if (name !== 'ForStatement' && !COMPREHENSIONS.has(name)) return false;
  let avant = n.prevSibling;
  while (avant && !['for', 'in', 'if'].includes(avant.name)) avant = avant.prevSibling;
  return avant?.name === 'for';
}

// Whether the program only reads a name here. If not, what it names has another name too.
function lit(analyse, api, noeud, env) {
  let n = noeud;
  // a or b, (a), a if b else c are one of them, or what is tested.
  while (SUITES.has(n.parent.name)) {
    const { parent } = n;
    const signe = parent.firstChild.nextSibling;
    if (parent.name === 'BinaryExpression' && !['and', 'or'].includes(signe?.name)) return true;
    if (parent.name === 'ConditionalExpression' && n.prevSibling?.name === 'if') return true;
    n = parent;
  }
  const { parent } = n;
  if (n.prevSibling?.name === 'in') return true;
  switch (parent.name) {
    case 'AssignStatement':
      return n === noeud && cotes(parent).groupes.some((g) => g.some((c) => meme(c, n)));
    case 'UpdateStatement':
    case 'IfStatement':
    case 'WhileStatement':
    case 'ForStatement':
    case 'AssertStatement':
    case 'DeleteStatement':
    case 'ExpressionStatement':
    case 'ScopeStatement':
    case 'UnaryExpression':
    case 'FormatReplacement':
    case 'Subscript':
      return true;
    case 'ArgList':
      return !parent.getChild('for') && appelLit(analyse, api, n, env);
    default:
      // [x for x in y if m]
      return COMPREHENSIONS.has(parent.name) && n.prevSibling?.name === 'if';
  }
}

// f(m): the function may keep it, and change it.
function appelLit(analyse, api, argument, env) {
  if (argument.nextSibling?.name === 'AssignOp') return true; // f(m=3)
  const fonction = argument.parent.parent.firstChild;
  const methode = fonction.name === 'MemberExpression' && fonction.getChild('PropertyName');
  if (methode) {
    const nom = analyse.lire(methode);
    if (METHODES_LISENT.has(nom)) return !analyse.texte.includes(`def ${nom}(`);
  } else if (fonction.name === 'VariableName') {
    const nom = analyse.lire(fonction);
    if (chercherNom(analyse, api, nom, fonction.from, env) === undefined) {
      return FONCTIONS_LISENT.has(nom) || (/^(min|max)$/.test(nom) && seulDe(argument.parent));
    }
  }
  // The functions of the API.
  const appelee = valeurDe(analyse, api, fonction, env);
  return appelee?.genre === 'classe' || (appelee?.genre === 'membre' && !appelee.sur);
}

const seulDe = (liste) => dansCrochets(liste)?.length === 1;

// x += 1, m[0] += 1: what it then is.
function ajoutee(analyse, api, noeud, env) {
  const [cible, signe, valeur] = enfants(noeud).filter((n) => n.name !== 'Comment');
  const [a, b] = [cible, valeur].map((n) => resultatDe(analyse, api, n, env));
  const calcul = signe?.name === 'UpdateOp' ? analyse.lire(signe).slice(0, -1) : '';
  // A list takes the elements of anything.
  const b2 =
    typePython(api, a) === 'list' && calcul === '+' ? contenant('list', [element(api, b)]) : b;
  return operation(a, calcul, b2);
}

// Whether something else than an import gives this name.
function estDonne(analyse, position, nom) {
  for (const p of visibles(analyse, position, nom)) {
    const liaisons = p.liaisons.get(nom);
    if (!liaisons) continue;
    return liaisons.some(
      (l) => analyse.arbre.resolveInner(l.position, 1).parent?.name !== 'ImportStatement',
    );
  }
  return false;
}

export const estPeutEtreValeur = (analyse, noeud) =>
  noeud.name !== 'VariableName' || estDonne(analyse, noeud.from, analyse.lire(noeud));

export function nomDans(api, portee, nom) {
  // At no position: every assignment counts.
  const valeur = dansPortee(api, portee, nom, NaN);
  if (valeur === undefined) return null;
  const etoiles = portee.etoiles.filter(({ module }) =>
    membreDe(api, valeurModule(api, module), nom),
  );
  return {
    valeur,
    positions: [...(portee.liaisons.get(nom) ?? []), ...etoiles].map((l) => l.position),
  };
}

const visibles = (analyse, position, nom) =>
  dAuDehors(porteeA(analyse, analyse.portees, position), nom);

// undefined: the program does not give it. ici: where the scopes are looked for;
// position: where it is read, NaN for every assignment.
function chercherNom(analyse, api, nom, ici, env, position = ici) {
  for (const p of visibles(analyse, ici, nom)) {
    const valeur = dansPortee(api, p, nom, position, env);
    if (valeur !== undefined) return valeur;
  }
  return undefined;
}

// ---- What an expression gives. env: see accord(); {} inside of an assignment that does not
// depend on its own name, and undefined outside of the assignments.

// An expression in an expression in an expression…, or names in a long chain.
const PROFONDEUR_MAX = 200;
let profondeur = 0;

export function valeurDe(analyse, api, noeud, env) {
  if (!noeud || profondeur >= PROFONDEUR_MAX) return null;
  profondeur += 1;
  try {
    return lireExpression(analyse, api, noeud, env) ?? null;
  } finally {
    profondeur -= 1;
  }
}

export function resultatDe(analyse, api, noeud, env) {
  const valeur = valeurDe(analyse, api, noeud, env);
  return valeur?.genre === 'membre' ? resultatDuMembre(api, valeur) : valeur;
}

// x = led.on is still the method.
function resultatDuMembre(api, valeur) {
  const { module, classe, nom } = valeur;
  const genre = membreDecrit(api, valeur)?.genre;
  if (genre === 'fonction' || genre === 'methode') return valeur;
  const { retour } = typesDe(api, module, classe, nom);
  return retour.length > 0 ? depuisFormes(api, retour) : deConstante(api, valeur);
}

const COMPARAISONS = ['CompareOp', 'in', 'not', 'is'];
const SIGNES = new Set(['(', ')', '[', ']', '{', '}', ',', 'Comment']);

// The values between brackets; null when nobody can count them: *a, or x for x in y.
function dansCrochets(noeud) {
  const liste = enfants(noeud).filter((n) => !SIGNES.has(n.name) && !n.type.isError);
  return liste.some((n) => /^(\*\*?|for|AssignOp)$/.test(n.name)) ? null : liste;
}

function lireNombre(texte) {
  if (/^0[xob]/i.test(texte)) return donnee('int');
  if (/j$/i.test(texte)) return null;
  return donnee(/[.e]/i.test(texte) ? 'float' : 'int');
}

function lireExpression(analyse, api, noeud, env) {
  const { lire } = analyse;
  const valeur = (n) => resultatDe(analyse, api, n, env);
  switch (noeud.name) {
    case 'VariableName':
      return chercherNom(analyse, api, lire(noeud), noeud.from, env);
    case 'MemberExpression': {
      const nom = noeud.getChild('PropertyName');
      if (nom) {
        const de = valeur(noeud.firstChild);
        return estSienne(de)
          ? membreSien(analyse, api, de, lire(nom))
          : membreDe(api, de, lire(nom));
      }
      const [rang] = enfants(noeud.getChild('Subscript') ?? noeud).filter(
        (n) => !SIGNES.has(n.name),
      );
      const objet = valeur(noeud.firstChild);
      if (!noeud.getChild('Subscript') || !rang) return null;
      if (rang.name === 'Slice') return tranche(objet);
      return element(api, objet, rang.name === 'Number' ? Number(lire(rang)) : '');
    }
    case 'ParenthesizedExpression':
      return valeurDe(analyse, api, noeud.firstChild?.nextSibling, env);
    case 'NamedExpression':
    case 'AwaitExpression':
      return valeur(noeud.lastChild);
    case 'CallExpression':
      return lireAppel(analyse, api, noeud, env);
    case 'Number':
      return lireNombre(lire(noeud));
    case 'String':
    case 'ContinuedString':
      return /^r?b/i.test(lire(noeud).slice(0, 2)) ? donnee('bytes') : litteral(lire(noeud));
    case 'FormatString':
      return donnee('str');
    case 'Boolean':
      return donnee('bool');
    case 'None':
      return donnee('None');
    case 'ArrayExpression':
      return contenant('list', dansCrochets(noeud)?.map(valeur) ?? [null]);
    case 'TupleExpression': {
      const valeurs = dansCrochets(noeud);
      return valeurs ? contenant('tuple', valeurs.map(valeur)) : donnee('tuple');
    }
    case 'ArrayComprehensionExpression':
      return contenant('list', [valeur(noeud.firstChild.nextSibling)]);
    case 'DictionaryComprehensionExpression':
      return donnee('dict');
    case 'DictionaryExpression': {
      const lus = dansCrochets(noeud)?.filter((n) => n.name !== ':');
      if (!lus || lus.length % 2 > 0) return donnee('dict');
      const cles = lus.filter((_, i) => i % 2 === 0).map(valeur);
      const valeurs = lus.filter((_, i) => i % 2 > 0).map(valeur);
      return contenant('dict', valeurs, cles);
    }
    case 'UnaryExpression':
      if (noeud.firstChild.name === 'not') return donnee('bool');
      return operation(donnee('int'), '-', valeur(noeud.lastChild));
    case 'BinaryExpression': {
      const signe = noeud.firstChild.nextSibling;
      if (!signe || signe.type.isError) return null;
      if (COMPARAISONS.includes(signe.name)) return donnee('bool');
      const [gauche, droite] = [valeur(noeud.firstChild), valeur(noeud.lastChild)];
      if (signe.name === 'and' || signe.name === 'or') return fusion(gauche, droite);
      // 10 ** n may be less than 1.
      const nombres = noeud.firstChild.name === 'Number' && noeud.lastChild.name === 'Number';
      return operation(gauche, nombres && lire(signe) === '**' ? '*' : lire(signe), droite);
    }
    case 'ConditionalExpression':
      return fusion(valeur(noeud.firstChild), valeur(noeud.lastChild));
    default:
      return null;
  }
}

// What a decorator gives may be anything.
const estInconnu = (decorateur) => !['@staticmethod', '@classmethod'].includes(decorateur);

function lireAppel(analyse, api, noeud, env) {
  const fonction = noeud.firstChild;
  const appele = valeurDe(analyse, api, fonction, env);
  if (appele?.genre === 'classe') {
    return { genre: 'objet', module: appele.module, classe: appele.classe };
  }
  if (appele?.estClasse) return { genre: 'instance', de: appele.de };
  if (appele?.cree) return { genre: 'autre' };
  if (appele?.genre === 'sienne') {
    if (decorateursDe(analyse.siennes.get(appele.de).noeud, analyse.lire).some(estInconnu))
      return null;
    return resultatSien(analyse, api, appele.de, noeud.parent?.name === 'AwaitExpression');
  }
  const liste = noeud.getChild('ArgList');
  const lus = liste && dansCrochets(liste);
  const argument = (i) => (lus?.[i] ? resultatDe(analyse, api, lus[i], env) : null);
  if (appele?.genre === 'membre') {
    const { module, classe, nom, sur } = appele;
    const { retour } = typesDe(api, module, classe, nom);
    if (sur) {
      const donne = retour.length > 0 ? rendue(api, sur, retour[0]) : null;
      if (classe !== 'dict' || !['get', 'pop', 'setdefault'].includes(nom)) return donne;
      // The second argument, when the key is not there.
      if (lus?.length === 1) return nom === 'pop' ? donne : fusion(donne, donnee('None'));
      return fusion(sur.vide ? undefined : donne, argument(1));
    }
    if (module === 'random' && nom === 'choice') return element(api, argument(0), '');
    return depuisFormes(api, retour);
  }
  if (appele || fonction.name !== 'VariableName') return null;
  // A function of Python, unless the program gives this name.
  const nom = analyse.lire(fonction);
  if (chercherNom(analyse, api, nom, fonction.from, env) !== undefined) return null;
  switch (nom) {
    case 'super':
      return valeurDeSuper(analyse, api, noeud);
    case 'abs':
      return operation(argument(0), '+', donnee('int'));
    case 'round':
      return donnee(lus?.length === 1 ? 'int' : 'float');
    case 'sum':
      return operation(element(api, argument(0)), '+', donnee('int'));
    case 'min':
    case 'max':
      if (!lus?.length) return null;
      if (lus.length === 1) return element(api, argument(0));
      return lus.map((_, i) => argument(i)).reduce(fusion);
    case 'list':
    case 'sorted':
      return contenant('list', lus?.length === 0 ? [] : [element(api, argument(0))]);
    case 'reversed':
      return contenant('iter', [element(api, argument(0))]);
    case 'enumerate':
      return contenant('iter', [contenant('tuple', [donnee('int'), element(api, argument(0))])]);
    case 'zip': {
      const uns = (lus ?? []).map((_, i) => element(api, argument(i)));
      return contenant('iter', [contenant('tuple', uns)]);
    }
    default:
      return Object.hasOwn(FONCTIONS, nom) ? donnee(FONCTIONS[nom]) : null;
  }
}

export function portee(etat, position, api) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const resultat = new Map();
  const noter = (nom, valeur) => resultat.set(nom, valeur?.genre === 'autre' ? null : valeur);
  for (const p of visibles(analyse, place)) {
    for (const [nom, mot] of p.ailleurs) {
      if (mot !== 'global' || resultat.has(nom)) continue;
      noter(nom, dansPortee(api, analyse.portees, nom, place) ?? null);
    }
    const noms = [...p.liaisons.keys()];
    for (const { module } of p.etoiles) {
      const lu = moduleDe(api, module);
      if (lu) noms.push(...membres(api, lu, null).map((m) => m.nom));
    }
    for (const nom of noms) {
      // _ is also what reparer() adds.
      if (nom === '_' || resultat.has(nom)) continue;
      const valeur = dansPortee(api, p, nom, place);
      if (valeur !== undefined) noter(nom, valeur);
    }
  }
  return resultat;
}

export function appeleeAvant({ arbre, lire }, noeud, enonce) {
  const nomDe = (n) => lire(n.getChild('VariableName') ?? n);
  let autour = enonce?.parent ?? arbre.topNode;
  while (autour.parent && !autour.name.endsWith('Definition')) autour = autour.parent;
  const usages = [];
  autour.cursor().iterate(({ name, node: n }) => {
    if (name !== 'VariableName') return;
    // The function that the name is in, right inside of this block.
    let dans = null;
    for (let p = n.parent; p && p.from !== autour.from; p = p.parent) {
      if (p.name.endsWith('Definition')) dans = p;
    }
    usages.push({ nom: lire(n), de: n.from, dans });
  });
  // Its name is written above, or the one of a function that uses it.
  const actifs = new Set([nomDe(noeud)]);
  for (const actif of actifs) {
    for (const { nom, de, dans } of usages) {
      if (nom !== actif) continue;
      if (!dans && de < enonce.from) return true;
      if (dans) actifs.add(nomDe(dans));
    }
  }
  return false;
}

// The statement at the top of the program that holds this place.
function enonceDuHaut(arbre, place) {
  let noeud = arbre.resolveInner(place, 1);
  while (noeud.parent?.parent) noeud = noeud.parent;
  return noeud;
}

export function prudence(etat, position, api) {
  const analyse = analyser(etat);
  const { arbre, portees } = analyse;
  const place = analyse.vers(position);
  const autour = [...visibles(analyse, place)];
  const plusTard = autour.some((p) => p.genre === 'fonction');
  const inconnu = autour.some((p) => p.etoiles.some((e) => !valeurModule(api, e.module)));
  // The function at the top of the program that holds this place, perhaps in a class.
  let dehors = porteeA(analyse, portees, place);
  while (dehors.parent && dehors.parent !== portees) dehors = dehors.parent;
  const definition = () => {
    for (let n = arbre.resolveInner(dehors.de, 1); n; n = n.parent) {
      if (n.name.endsWith('Definition') && n.from === dehors.de) return n;
    }
    return null;
  };
  return {
    inconnu,
    modules: analyse.modules,
    imbriquee:
      autour[0].genre === 'fonction' && autour.slice(1).some((p) => p.genre === 'fonction'),
    donne: (nom) => nomDans(api, portees, nom) !== null,
    importe: (nom) => !estDonne(analyse, place, nom),
    plusBas(nom) {
      const donne = nomDans(api, portees, nom);
      if (!donne || !donne.positions.every((p) => p > place)) return false;
      if (!plusTard) return true;
      const noeud = definition();
      const premiere = Math.min(...donne.positions);
      return Boolean(noeud) && appeleeAvant(analyse, noeud, enonceDuHaut(arbre, premiere));
    },
    dAilleurs(nom) {
      let lu = false;
      if (!inconnu) return lu;
      arbre.iterate({
        enter: (n) => {
          const ici = n.from <= place && place <= n.to;
          lu ||= n.name === 'VariableName' && !ici && analyse.lire(n) === nom;
          return !lu;
        },
      });
      return lu;
    },
  };
}

// The Membre (modele.mjs) that a Valeur names, or null: an object made by the program
// has none.
export function membreDecrit(api, valeur) {
  if (!valeur || ['module', 'sienne', 'instance', 'autre', 'donnee'].includes(valeur.genre))
    return null;
  const { genre, module, classe, nom } = valeur;
  if (genre === 'objet' && !nom) return null;
  const [dans, cherche] = genre === 'membre' ? [classe, nom] : [null, classe];
  return membres(api, module, dans).find((m) => m.nom === cherche) ?? null;
}

export function phraseDe(api, valeur) {
  const membre = membreDecrit(api, valeur);
  if (!membre || membre.phrase) return membre?.phrase ?? null;
  const { module, classe, nom, genre } = valeur;
  if (genre !== 'membre') return null;
  const { retour } = typesDe(api, module, classe, nom);
  // T, an element of the list: not known here.
  if (module === null && /\b[TKV]\b/.test(retour[0])) return null;
  const resultat = retour.length > 0 ? depuisFormes(api, retour) : null;
  return phraseDuResultat(api, resultat, ['fonction', 'methode'].includes(membre.genre));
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
    // Nothing is being written: the assignment that holds the name counts too.
    valeur = chercherNom(analyse, api, analyse.lire(noeud), noeud.from, undefined, NaN);
  }
  const lieu = { de: analyse.depuis(noeud.from), a: analyse.depuis(noeud.to) };
  const membre = membreDecrit(api, valeur);
  if (!membre) {
    const phrase = phraseDuResultat(api, valeur, false);
    if (!phrase || noeud.name !== 'VariableName') return null;
    return { module: null, classe: null, membre, nom: analyse.lire(noeud), phrase, ...lieu };
  }
  return {
    module: valeur.module,
    classe: valeur.genre === 'membre' ? valeur.classe : null,
    membre,
    phrase: phraseDe(api, valeur),
    ...lieu,
  };
}
