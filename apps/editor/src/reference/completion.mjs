// What the list of the completion offers. Pure: a state of the editor and the API
// file, no DOM.
//
// completer(api, usages) -> a source for @codemirror/autocomplete. usages: how many examples use
//   each name (usages.json, written by scripts/usages.mjs): the most used come first after a
//   dot, the others in the order of the cards. usages.modules: how many import
//   each module. Each option has, besides what CodeMirror reads:
//   phrase: French sentence | null,
//   appel: accepting it writes name(),
//   parametres: the cursor then goes between the parentheses,
//   nomme: it is a parameter, color=,
//   attendue: it is a value expected here (types.mjs), by a parameter or after ==: they
//     come first,
//   importe: { module, nom } to import for it, nom null for import module, or absent,
//   texte: { guillemet, ferme } of the text it is written in, or absent,
//   explicite: the list was asked for with Ctrl+Space, or absent.
// insertion(etat, option, de, a) -> { changes, avecImport, selection, ecrite, suite }:
//   what accepting
//   writes in place of the text typed, from de to a, and of the rest of the word, with the
//   import that it needs.
//   ecrite: where the ) to type over is, in the new text, or null.
//   avecImport: changes holds an import too, above.
//   suite: a value comes next, on(|) or color=: the list may open again.
// cleUsages(api, valeur) -> string | null: where usages has the names of a Valeur (portee.mjs):
//   'objet steami.Led' after led, 'classe steami.Led' after Led, 'module random', and
//   'objet .str' after a text.
// dejaEcrit(etat, option, { entree }) -> boolean: accepting would change nothing. entree: with
//   Enter, on a row that the student did not choose. Where a line may end, it goes to the next
//   one: after a name typed whole, and before a name in the parentheses of an import.
import { TEXTES } from '../textes/fr.mjs';
import { changementsImport } from './insertion.mjs';
import { RANGS } from './liste.mjs';
import {
  importables,
  membres,
  moduleDe,
  modulesParUsage,
  sousModules,
  typesDe,
} from './modele.mjs';
import { parametresANommer, valeurAttendue } from './parametres.mjs';
import {
  analyser,
  estPeutEtreValeur,
  membreDecrit,
  membresSiens,
  portee,
  prudence,
  resultatDe,
} from './portee.mjs';
import { estNombre, typePython } from './types.mjs';

// The words of Python that this MicroPython knows and that a student may write: those
// that start a statement, and those that go on with one.
const MOTS_DEBUT =
  'break class continue def del elif else except finally for from global if import pass raise return try while with yield'.split(
    ' ',
  );
const MOTS_SUITE = 'and as else for from if in is lambda not or yield'.split(' ');
// Between brackets, nothing is imported, caught or named with as.
const MOTS_ENTRE_CROCHETS = MOTS_SUITE.filter((m) => m !== 'as' && m !== 'from');
// At the start of a value.
const MOTS_VALEUR = ['lambda', 'not'];
export const FONCTIONS =
  'abs all any bin bool bytearray bytes chr dict dir enumerate filter float getattr hasattr hex input int isinstance iter len list map max min next open ord pow print range reversed round set setattr sorted str sum super tuple type zip'.split(
    ' ',
  );
// Those of use alone: super().__init__() too. The result of the others would be lost at the
// start of a statement.
const FONCTIONS_DEBUT = ['input', 'print', 'setattr', 'super'];
const VALEURS = ['True', 'False', 'None'];
export const EXCEPTIONS =
  'Exception AttributeError ImportError IndexError KeyError KeyboardInterrupt NameError OSError RuntimeError SystemExit TypeError ValueError ZeroDivisionError'.split(
    ' ',
  );

const MOT = /[\w\u00a1-\uffff]*$/;
const MOT_ENTIER = /^[\w\u00a1-\uffff]*$/;
const LETTRES_MIN = 2;

const ordre = (n) => String(n).padStart(4, '0');
// rang: one of RANGS (liste.mjs). i: its place among those of this rank.
const simple = (label, i, rang = RANGS.ORDINAIRE) => ({
  label,
  boost: rang,
  sortText: ordre(i),
  phrase: null,
  appel: false,
  parametres: false,
});

const estAppel = (genre) => ['classe', 'fonction', 'methode'].includes(genre);
// Only constants are read from a class: the methods are asked of an object.
const GENRES_OBJET = ['classe', 'objet', 'fonction', 'methode', 'propriete', 'constante'];
const GENRES_CLASSE = ['constante', 'propriete', 'methode'];

export function cleUsages(api, valeur) {
  const python = typePython(api, valeur);
  if (python) return `objet .${python}`;
  if (!['module', 'classe', 'objet'].includes(valeur?.genre)) return null;
  const { genre, module, classe } = valeur;
  return genre === 'module' ? `module ${module}` : `${genre} ${module}.${classe}`;
}

// Own names only: a method may be called toString.
const nombreDans = (usages, nom) => (usages && Object.hasOwn(usages, nom) ? usages[nom] : 0);

// seul: the name alone, where a call would be wrong. usages: { name: number } of this list.
function optionsDe(liste, { seul = false, genres = GENRES_OBJET, usages } = {}) {
  return [...liste]
    .sort(
      (a, b) =>
        nombreDans(usages, b.nom) - nombreDans(usages, a.nom) ||
        genres.indexOf(a.genre) - genres.indexOf(b.genre) ||
        a.rang - b.rang ||
        a.place - b.place,
    )
    .map((m, i) => ({
      ...simple(m.nom, i),
      phrase: m.phrase,
      appel: !seul && estAppel(m.genre),
      parametres: m.parametres.length > 0,
    }));
}

// The modules of a package, after its names. connus: how many are above them.
const optionsSousModules = (api, paquet, connus = 0) =>
  sousModules(api, paquet).map((nom, i) => simple(nom, connus + i));

// In an import, from its first word: { modules } to choose one, { paquet } to choose one of
// its modules, { module, pris } for
// the names of a module, { mot: 'import' }, {} when there is nothing to offer, or null
// outside of an import.
function lireImport(texte) {
  const t = texte.replace(/\\\n|[\n(]/g, ' ');
  if (!/^(from|import)\s/.test(t)) return null;
  if (/\bas\s+\S*$/.test(t)) return {};
  if (/^from\s+\w*$/.test(t) || /^import\s+(.*,\s*)?\w*$/.test(t)) return { modules: true };
  const [, paquet] = t.match(/^(?:from\s+|import\s+(?:.*,\s*)?)([\w.]+)\.\w*$/) ?? [];
  if (paquet) return { paquet };
  if (/^from\s+\S+\s+[a-z]*$/.test(t)) return { mot: 'import' };
  const [, module, noms] = t.match(/^from\s+(\S+)\s+import\s(.*)$/) ?? [];
  if (!module || !/(^|,)\s*\w*$/.test(noms)) return {};
  return { module, pris: noms.split(',').map((n) => n.trim().split(/\s/)[0]) };
}

function importAutour(noeud) {
  let n = noeud;
  while (n && n.name !== 'ImportStatement') n = n.parent;
  return n;
}

// For the parser, print alone at the end of the program is the statement of Python 2.
const estNom = ({ name, parent }) =>
  name === 'VariableName' || (name === 'print' && parent.name === 'PrintStatement');

// Where the student gives a new name: def, class, for, as, a parameter.
function estNouveau(noeud) {
  const { parent, prevSibling: avant } = noeud;
  if (avant?.name === 'as') return true;
  switch (parent.name) {
    case 'FunctionDefinition':
    case 'ClassDefinition':
      return true;
    case 'ParamList':
      return avant?.name !== 'AssignOp';
    case 'ForStatement': {
      for (let n = avant; n; n = n.prevSibling) if (n.name === 'in') return false;
      return true;
    }
    default:
      return false;
  }
}

// @name, except Name, class A(Name), x: Name.
function sansAppel(noeud) {
  const { parent, prevSibling: avant } = noeud;
  if (parent.name === 'Decorator' || avant?.name === 'except') return true;
  if (parent.name === 'ArgList' && parent.parent?.name === 'ClassDefinition') return true;
  for (let n = parent; n; n = n.parent) if (n.name === 'TypeDef') return true;
  return false;
}

// In a string or a comment there is no code, but in the {…} of an f-string.
function horsDuCode(noeud) {
  for (let n = noeud; n; n = n.parent) {
    if (n.name === 'FormatReplacement') return false;
    if (['String', 'ContinuedString', 'FormatString', 'FormatSpec', 'Comment'].includes(n.name)) {
      return true;
    }
  }
  return false;
}

const OUVRANTES = { '(': ')', '[': ']', '{': '}' };

function entreCrochets(noeud, place) {
  for (let n = noeud; n; n = n.parent) {
    for (const [ouvrante, fermante] of Object.entries(OUVRANTES)) {
      const debut = n.getChild(ouvrante);
      const fin = n.getChildren(fermante).at(-1);
      if (debut && debut.to <= place && (!fin || place <= fin.from)) return true;
    }
    if (n.name === 'Body') return false;
  }
  return false;
}

// avant: the line before the word; precedente: the line above.
function motsDe(noeud, place, avant, precedente) {
  if (entreCrochets(noeud, place)) return MOTS_ENTRE_CROCHETS;
  for (let n = noeud; n && n.name !== 'Body'; n = n.parent) {
    if (n.name === 'LambdaExpression' || n.name === 'TypeDef') return MOTS_SUITE;
  }
  const continuee = /^[^#]*\\$/.test(precedente);
  const debut = /([:;]|\basync)\s*$/.test(avant) || (avant.trim() === '' && !continuee);
  return debut ? MOTS_DEBUT : MOTS_SUITE;
}

function optionsNommees(etat, position, api) {
  return parametresANommer(etat, position, api).map((p, i) => {
    const defaut = p.texte.slice(p.nom.length + 1);
    return {
      ...simple(`${p.nom}=`, i, RANGS.PARAMETRE),
      phrase: TEXTES.codeParametreFacultatif(
        ['None', '…'].includes(defaut) ? null : defaut,
        p.quoi,
      ),
      nomme: true,
    };
  });
}

// What is of use alone, as a whole statement: Steami, or a function that does something. Not
// Screen(): the student writes ecran = first. When the file does not say what a function
// gives, it stays. The others have ecartee: they are offered typed whole only, or Enter would
// write a longer name, len_max for len.
function sertAuDebut(api, module, membre) {
  if (membre.genre === 'objet') return true;
  if (membre.genre !== 'fonction') return false;
  const { retour } = typesDe(api, module, null, membre.nom);
  return retour.length === 0 || retour.includes('None');
}

// After an operator, a bracket, a comma or a word of Python: a value starts here.
const DEBUT_VALEUR =
  /(^|[^\w\s)\]}'"@\u00a1-\uffff]|\b(and|or|not|in|is|if|elif|else|while|with|return|yield|assert))\s*$/;

// The words of Python that only some programs or places have. avant: the line before the word.
function motsEnPlus({ modules: importes, imbriquee }, avant, debut) {
  const mots = [];
  const apresAsync = /\basync\s*$/.test(avant);
  if (!apresAsync && (importes.has('asyncio') || importes.has('aioble'))) {
    if (debut) mots.push('async', 'await');
    else if (DEBUT_VALEUR.test(avant)) mots.push('await');
  }
  if (debut && !apresAsync && imbriquee) mots.push('nonlocal');
  if (/^\s*if\s+$/.test(avant)) mots.push('__name__');
  return mots;
}

// mots: the words of Python that are right here; null: nothing of Python. exceptions: after except or raise.
// Elsewhere, x = val is not ValueError.
// debut: at the start of a statement. importe(nom): an import gives it; there, the names of
// the student stay all.
function nomsDuProgramme(connus, api, { seul, exceptions, mots, debut, importe }) {
  const options = [];
  for (const [nom, valeur] of connus) {
    const membre = membreDecrit(api, valeur);
    const ecartee = debut && membre && importe(nom) && !sertAuDebut(api, valeur.module, membre);
    const sienne = valeur?.genre === 'sienne';
    options.push({
      ...simple(nom, options.length, RANGS.NOM_DU_PROGRAMME),
      phrase: membre?.phrase ?? null,
      appel: !seul && (sienne || Boolean(membre && estAppel(membre.genre))),
      parametres: sienne ? valeur.parametres : Boolean(membre?.parametres.length),
      ...(ecartee && { ecartee }),
    });
  }
  if (!mots) return options;
  const pris = new Set(options.map((o) => o.label));
  const python = [
    ...mots.map((m, i) => simple(m, i, RANGS.MOT_PYTHON)),
    ...(debut ? MOTS_VALEUR : []).map((m, i) => ({ ...simple(m, i), ecartee: true })),
    ...VALEURS.map((m, i) => ({ ...simple(m, i), ...(debut && { ecartee: true }) })),
    ...(exceptions ? EXCEPTIONS : []).map((m, i) => simple(m, i, RANGS.EXCEPTION)),
    ...FONCTIONS.map((m, i) => ({
      ...simple(m, i),
      appel: !seul,
      parametres: true,
      ...(debut && !FONCTIONS_DEBUT.includes(m) && { ecartee: true }),
    })),
  ];
  return [...options, ...python.filter((o) => !pris.has(o.label))];
}

// ---- The names that the program does not have yet, with their import.

function nomsAImporter(programme, api, mot, { seul, debut, usages }) {
  const { connus, donne, dAilleurs } = programme;
  const usage = ({ module, nom }) => (nom ? nombreDans(usages[`module ${module}`], nom) : 0);
  return importables(api)
    .filter(({ module, nom }) => {
      const ecrit = nom ?? module;
      if (!commence(ecrit, mot) || connus.has(ecrit) || donne(ecrit)) return false;
      return !dAilleurs(ecrit);
    })
    .sort((a, b) => a.place - b.place || usage(b) - usage(a))
    .map(({ module, nom, membre, place }, i) => ({
      ...simple(nom ?? module, i, RANGS.A_IMPORTER[place]),
      phrase: membre?.phrase ?? null,
      appel: !seul && Boolean(membre) && estAppel(membre.genre),
      parametres: Boolean(membre?.parametres.length),
      importe: { module, nom },
      ...(debut && membre && !sertAuDebut(api, module, membre) && { ecartee: true }),
    }));
}

// ---- The values that a parameter expects.

// How this program writes a constant: { code, importe? }; null when it is not in the API, or
// when its name is, or may be, something else. entier: the whole word at the cursor.
function ecrireConstante(programme, { module, classe = null, nom }) {
  const { api, connus, plusBas, dAilleurs, inconnu, entier } = programme;
  const membre = membres(api, module, classe).find((m) => m.nom === nom);
  if (!membre) return null;
  const { phrase } = membre;
  const cible = classe ?? nom;
  const fin = classe ? `.${nom}` : '';
  const estElle = (v) =>
    v?.module === module &&
    (classe
      ? v.genre === 'classe' && v.classe === classe
      : v.genre === 'membre' && v.classe === null && v.nom === nom);
  const prets = (garde) => [...connus].filter(([n, v]) => garde(v) && !plusBas(n)).map(([n]) => n);
  const noms = prets(estElle);
  if (noms.length > 0) return { code: (noms.includes(cible) ? cible : noms[0]) + fin, phrase };
  const [parModule] = prets((v) => v?.genre === 'module' && v.module === module);
  if (parModule) return { code: `${parModule}.${cible}${fin}`, phrase };
  // The same, imported below: once more above.
  if (connus.has(cible) && !estElle(connus.get(cible))) return null;
  if (dAilleurs(cible)) return null;
  // Written whole here, it may come from the import * of a module that nobody knows.
  if (inconnu && entier === cible + fin) return { code: entier, phrase };
  return { code: cible + fin, phrase, importe: { module, nom: cible } };
}

const memeMot = (a, b) => a.toLowerCase() === b.toLowerCase();
const commence = (label, mot) => label.toLowerCase().startsWith(mot.toLowerCase());

// '' and NONE, « nothing », are compared with, but seldom given: last, or not at all.
const estRien = (v) => v.texte === '' || v.nom === 'NONE';
function valeursDe({ type, comparee }) {
  const { valeurs } = type;
  if (!comparee) return valeurs.filter((v) => v.texte !== '');
  return [...valeurs.filter((v) => !estRien(v)), ...valeurs.filter(estRien)];
}

function optionsDuType(programme, attendue, mot) {
  const ecrites = valeursDe(attendue).map((v) => {
    if (v.mot) return { code: v.mot, phrase: null };
    if (v.texte !== undefined) return { code: `'${v.texte}'`, phrase: v.phrase };
    return ecrireConstante(programme, v);
  });
  return ecrites
    .filter((e) => e && commence(e.code, mot))
    .map(({ code, phrase, importe }, i) => ({
      ...simple(code, i, RANGS.VALEUR_ATTENDUE),
      phrase,
      attendue: true,
      ...(importe && { importe }),
    }));
}

// A variable, whatever it holds: not a class, a function, a module nor what is imported.
const estVariable = (valeur) =>
  !valeur ||
  ['donnee', 'instance'].includes(valeur.genre) ||
  (valeur.genre === 'objet' && !valeur.nom);

// In a text: what it can be, without the quotes.
function optionsDuTexte(etat, position, { type, texte }) {
  const { debut, fin, guillemet, ferme } = texte;
  // All of a closed text is replaced: not at='C|, color=' of a quote left open.
  if (!MOT_ENTIER.test(etat.sliceDoc(debut, ferme ? fin : position))) return null;
  const mot = etat.sliceDoc(debut, position);
  return type.valeurs
    .filter((v) => v.texte && commence(v.texte, mot))
    .map((v, i) => ({ ...simple(v.texte, i), phrase: v.phrase, texte: { guillemet, ferme } }));
}

// After a name that nobody knows, what a text, a list and a dictionary have: nom.st gives
// startswith. The most used first, each name once.
const TYPES_POSSIBLES = ['str', 'list', 'dict'];
function optionsSansType(api, mot, usages) {
  const uniques = new Map();
  const nombres = {};
  for (const type of TYPES_POSSIBLES) {
    for (const m of membres(api, null, type)) {
      nombres[m.nom] = Math.max(nombres[m.nom] ?? 0, nombreDans(usages[`objet .${type}`], m.nom));
      // count() of a text or of a list: its sentence would be wrong one time out of two.
      uniques.set(m.nom, uniques.has(m.nom) ? { ...m, phrase: null } : m);
    }
  }
  const choisis = [...uniques.values()].filter((m) => commence(m.nom, mot));
  return optionsDe(choisis, { usages: nombres });
}

// Whether the program calls begin() elsewhere, on the same object as this ecran.|
function dejaDemarre({ arbre, lire }, acces) {
  const appel = `${lire(acces.firstChild)}.begin`;
  let trouve = false;
  arbre.iterate({
    enter: ({ name, node }) => {
      if (name === 'CallExpression' && node.firstChild.from !== acces.from) {
        trouve ||= lire(node.firstChild) === appel;
      }
      return !trouve;
    },
  });
  return trouve;
}

// What can be written at this position, after `mot`, or null. nombre: a number is expected.
function optionsA(etat, position, mot, api, { explicite, assez, attendue, nombre, usages: tous }) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const noeud = analyse.arbre.resolveInner(place, -1);
  if (horsDuCode(noeud)) return null;

  const importe = importAutour(noeud);
  const ligne = etat.doc.lineAt(position);
  const debut = importe ? analyse.depuis(importe.from) : ligne.from + ligne.text.search(/\S|$/);
  const demande = lireImport(etat.sliceDoc(Math.min(debut, position), position));
  if (demande) {
    if (demande.modules) return modulesParUsage(api, tous.modules).map((m, i) => simple(m, i));
    if (demande.paquet) return optionsSousModules(api, demande.paquet);
    if (demande.mot) return mot || explicite ? [simple(demande.mot, 0)] : null;
    const { module, pris = [] } = demande;
    if (!module) return null;
    const lu = moduleDe(api, module);
    if (!lu) return null;
    const libre = (nom) => nom === mot || !pris.includes(nom);
    const libres = membres(api, lu, null).filter((m) => libre(m.nom));
    return [
      ...optionsDe(libres, { seul: true, usages: tous[`module ${lu}`] }),
      ...optionsSousModules(api, lu, libres.length).filter((o) => libre(o.label)),
    ];
  }

  const avantMot = etat.sliceDoc(Math.max(0, position - mot.length - 1), position - mot.length);
  if (avantMot === '.') {
    const acces = noeud.name === 'MemberExpression' ? noeud : noeud.parent;
    if (acces?.name !== 'MemberExpression') return null;
    const valeur = resultatDe(analyse, api, acces.firstChild);
    if (!valeur && (explicite || mot.length >= LETTRES_MIN)) {
      if (!estPeutEtreValeur(analyse, acces.firstChild)) return null;
      return optionsSansType(api, mot, tous);
    }
    const siens = membresSiens(analyse, api, acces.firstChild, valeur);
    if (siens) {
      return optionsDe(siens, { genres: valeur.estClasse ? GENRES_CLASSE : GENRES_OBJET });
    }
    const cle = cleUsages(api, valeur);
    if (!cle) return null;
    let usages = tous[cle];
    const python = typePython(api, valeur);
    if (python) return optionsDe(membres(api, null, python), { usages });
    // Once is enough.
    if (usages?.begin && dejaDemarre(analyse, acces)) usages = { ...usages, begin: 0 };
    const { module, classe = null, genre } = valeur;
    const siennes = membres(api, module, classe);
    return [
      ...optionsDe(siennes, {
        genres: genre === 'classe' ? GENRES_CLASSE : GENRES_OBJET,
        usages,
      }),
      ...(genre === 'module' ? optionsSousModules(api, module, siennes.length) : []),
    ];
  }

  if (/^\d/.test(mot) || !assez) return null;
  if (mot && (!estNom(noeud) || estNouveau(noeud))) return null;
  const nommees = optionsNommees(etat, position, api);
  const suite = etat.sliceDoc(position, ligne.to);
  // title('a', co|=RED): only the name of a parameter is right.
  if (noeud.parent?.name === 'ArgList' && /^[\w\u00a1-\uffff]*\s*=(?!=)/.test(suite))
    return nommees;
  const avant = ligne.text.slice(0, position - mot.length - ligne.from);
  const precedente = ligne.number > 1 ? etat.doc.line(ligne.number - 1).text : '';
  const connus = portee(etat, position, api);
  const entier = mot + suite.match(/^[\w\u00a1-\uffff]*/)[0];
  const programme = { api, connus, entier, ...prudence(etat, position, api) };
  const valeurs = attendue && optionsDuType(programme, attendue, mot);
  // The list opens by itself: the values, and what the program may have put one in.
  if (attendue && !mot && !explicite) {
    const variables = new Map([...connus].filter(([, valeur]) => estVariable(valeur)));
    return [...valeurs, ...nomsDuProgramme(variables, api, { seul: true, mots: null })];
  }
  let mots = MOTS_VALEUR;
  // if not x == …: at the left, as elsewhere. At the right, a word of Python is a mistake.
  if (!attendue || attendue.aGauche) mots = motsDe(noeud, place, avant, precedente);
  else if (attendue.comparee) mots = [];
  const auDebut = mots === MOTS_DEBUT;
  if (mots.length > 0) mots = [...mots, ...motsEnPlus(programme, avant, auDebut)];
  const seul = mot !== '' && sansAppel(noeud);
  const exceptions = /(^|:)\s*(except|raise)\b/.test(avant);
  const noms = nomsDuProgramme(connus, api, {
    seul,
    exceptions,
    mots,
    debut: auDebut,
    importe: programme.importe,
  });
  // Not at the right of ==, nor for an exception. Without a letter, they would be a thousand.
  if (mot && mots.length > 0 && !exceptions) {
    const pris = new Set(noms.map((o) => o.label));
    const aImporter = nomsAImporter(programme, api, mot, {
      seul,
      debut: auDebut,
      usages: tous,
    });
    noms.push(...aImporter.filter((o) => !pris.has(o.label)));
  }
  if (nombre) {
    const boost = nombre.demandee ? RANGS.PARAMETRE : RANGS.PARAMETRE_AVANT_NOMBRE;
    return [
      ...nommees.map((o) => ({ ...o, boost })),
      ...noms.map((o) =>
        estNombre(connus.get(o.label)) ? { ...o, boost: RANGS.VARIABLE_NOMBRE } : o,
      ),
    ];
  }
  if (!attendue) return [...nommees, ...noms];
  const pris = new Set(valeurs.map((o) => o.label));
  return [...valeurs, ...nommees, ...noms.filter((o) => !pris.has(o.label))].map((o) =>
    o.label === mot ? { ...o, boost: RANGS.MOT_ENTIER } : o,
  );
}

function motAvant(etat, position) {
  const ligne = etat.doc.lineAt(position);
  return ligne.text.slice(0, position - ligne.from).match(MOT)[0];
}

export const completer = (api, usages = {}) => {
  function proposer(contexte) {
    const lu = chercher(contexte);
    if (!lu || !contexte.explicit) return lu;
    return { ...lu, options: lu.options.map((o) => ({ ...o, explicite: true })) };
  }
  function chercher({ state: etat, pos: position, explicit: explicite }) {
    const mot = motAvant(etat, position);
    const from = position - mot.length;
    // At an expected value, the order depends on the letters: read again at each one, as it
    // was asked the first time.
    const update = (_, de, a, { state, pos }) => {
      const suivant = proposer({ state, pos, explicit: explicite });
      return suivant?.from === de ? suivant : null;
    };
    const lue = valeurAttendue(etat, position, api);
    const nombre = lue?.type.nom === 'nombre' ? lue : null;
    const attendue = nombre ? null : lue;
    const seule = Boolean(attendue?.demandee) && attendue.type.ferme;
    const assez = explicite || seule || mot.length >= LETTRES_MIN;
    if (attendue?.texte) {
      const options = assez && optionsDuTexte(etat, position, attendue);
      return options?.length ? { from, options, update } : null;
    }
    const trouvees = optionsA(etat, position, mot, api, {
      explicite,
      assez,
      attendue,
      nombre,
      usages,
    });
    const options = trouvees?.filter((o) => !o.ecartee || o.label === mot);
    if (!options?.length) return null;
    // No value to open the list for (a file of the project hides the module): as elsewhere.
    if (seule && !explicite && mot.length < LETTRES_MIN && !options.some((o) => o.attendue)) {
      return null;
    }
    if (attendue) return { from, options, update };
    // The names to import are those that start with these letters.
    const ecartees = new Set(trouvees.filter((o) => o.ecartee).map((o) => o.label));
    const validFor = (lu) => MOT_ENTIER.test(lu) && commence(lu, mot) && !ecartees.has(lu);
    return { from, options, validFor };
  }
  return proposer;
};

export function insertion(etat, option, de, a) {
  const { appel, parametres, nomme, importe, texte } = option;
  const ligne = etat.doc.lineAt(a);
  const suite = ligne.text.slice(a - ligne.from);
  // The rest of the word goes after a dot or when it belongs to this name, but stays
  // when the student writes just before it: pri|valeur.
  const fin = suite.match(/^[\w\u00a1-\uffff]*/)[0];
  if (texte) {
    const insert = option.label + texte.guillemet;
    return {
      changes: { from: de, to: a + fin.length + (texte.ferme ? 1 : 0), insert },
      avecImport: false,
      selection: { anchor: de + insert.length },
      ecrite: null,
      suite: false,
    };
  }
  const dejaEgal = nomme && /^\s*=(?!=)/.test(suite.slice(fin.length));
  const label = dejaEgal ? option.label.slice(0, -1) : option.label;
  const entier = (etat.sliceDoc(de, a) + fin).toLowerCase();
  const remplace =
    etat.sliceDoc(de - 1, de) === '.' || (de < a && label.toLowerCase().startsWith(entier));
  const reste = remplace ? fin.length : 0;
  const apres = suite.slice(reste);
  const ajoute = appel && !/^\s*\(/.test(apres);
  const vide = appel && apres.startsWith('()');
  const nom = de + label.length;
  let anchor = nom;
  if (ajoute || vide) anchor = nom + (parametres ? 1 : 2);
  const changes = { from: de, to: a + reste, insert: ajoute ? `${label}()` : label };
  const ecrite = ajoute && parametres ? anchor : null;
  const suivie = (nomme && !dejaEgal) || (parametres && (ajoute || vide));
  // Without a safe place for the import, the value alone.
  const ajouts = (importe && changementsImport(etat.doc.toString(), de, importe)) ?? [];
  const decalage = ajouts.reduce(
    (n, { from, to = from, insert }) => n + insert.length - to + from,
    0,
  );
  return {
    changes: [...ajouts, changes],
    avecImport: ajouts.length > 0,
    selection: { anchor: anchor + decalage },
    ecrite,
    suite: suivie,
  };
}

// from x import (a, | between the parentheses, where a line may end.
function dansImportOuvert(etat, position) {
  const analyse = analyser(etat);
  const importe = importAutour(analyse.arbre.resolveInner(analyse.vers(position), -1));
  if (!importe) return false;
  return /^from\s+\S+\s+import\s*\(/.test(etat.sliceDoc(analyse.depuis(importe.from), position));
}

// Whether Enter ends the line, when the student has not chosen this row.
function finitLaLigne(etat, option, mot, head) {
  const { label, importe, attendue, texte, explicite } = option;
  if (explicite || attendue || texte) return false;
  if (!mot) return dansImportOuvert(etat, head);
  if (etat.sliceDoc(0, head - mot.length).endsWith('.')) return false;
  return importe ? memeMot(label, mot) : label === mot;
}

export function dejaEcrit(etat, option, { entree = false } = {}) {
  const { head } = etat.selection.main;
  const mot = motAvant(etat, head);
  if (entree && finitLaLigne(etat, option, mot, head)) return true;
  const { changes, selection } = insertion(etat, option, head - mot.length, head);
  return selection.anchor === head && etat.changes(changes).apply(etat.doc).eq(etat.doc);
}
