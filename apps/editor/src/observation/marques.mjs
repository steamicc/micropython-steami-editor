// The marks around a line of the program: a call to a function of the board just before and
// just after what the line does. They add no line: the errors keep their line numbers.
import { pythonLanguage } from '@codemirror/lang-python';
import { CODE_VALEURS, VALEURS_MAX } from './valeurs.mjs';

// Put in builtins by the board side of the observation.
export const NOM_MARQUE = '_steami_pt';
// Of the step by step: around what a return gives.
const NOM_RETOUR = `${NOM_MARQUE}r`;

const SIMPLES = new Set([
  'AssignStatement',
  'ExpressionStatement',
  'UpdateStatement',
  'ReturnStatement',
  'RaiseStatement',
  'DeleteStatement',
  'ImportStatement',
  'AssertStatement',
  'PassStatement',
  'BreakStatement',
  'ContinueStatement',
  'YieldStatement',
]);
// The statements with a condition, or with what they go through.
const ENTETES = new Set(['IfStatement', 'WhileStatement', 'ForStatement']);
// After one of these, nothing of the line runs any more.
const SORTIES = new Set([
  'ReturnStatement',
  'RaiseStatement',
  'BreakStatement',
  'ContinueStatement',
]);

// The last source read: several lines are asked about the same one.
let derniere = null;

// The simple statements of the source, in order, with their first and last lines (from 1).
function analyser(source) {
  if (derniere?.source === source) return derniere;
  const debuts = [0];
  for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) debuts.push(i + 1);
  // Number of the line of a position: the lines that start at or before it.
  const ligneDe = (position) => {
    let bas = 0;
    let haut = debuts.length;
    while (haut - bas > 1) {
      const milieu = (bas + haut) >> 1;
      if (debuts[milieu] <= position) bas = milieu;
      else haut = milieu;
    }
    return bas + 1;
  };
  const instructions = [];
  const liaisons = []; // the positions that set a simple name
  // Where viper code is, and assembler code: from and to of the decorated functions.
  const viper = [];
  const assembleur = [];
  const entetes = [];
  const variables = new Set(); // the names, in the order of their first mention
  const fonctions = []; // from, to and first line of each def, the outer ones first
  let erreur = false;
  pythonLanguage.parser.parse(source).iterate({
    enter(n) {
      const { type, name, from, to } = n;
      if (type.isError) erreur = true;
      if (name === 'VariableName') variables.add(source.slice(from, to));
      if (SIMPLES.has(name)) {
        const [debut, fin] = [ligneDe(from), ligneDe(to - 1)];
        instructions.push({ name, from, to, debut, fin, noeud: n.node });
      }
      if (name === 'FunctionDefinition') fonctions.push({ from, to, ligne: ligneDe(from) });
      if (name === 'DecoratedStatement') {
        if (estViper(n.node, source)) viper.push({ from, to });
        if (estAssembleur(n.node, source)) assembleur.push({ from, to });
      }
      if (ENTETES.has(name)) {
        for (const e of entetesDe(n.node)) entetes.push({ ...e, ligne: ligneDe(e.mot) });
      }
      if (lie(n.node, source)) liaisons.push({ from, ligne: ligneDe(from) });
    },
  });
  // Any del of the source may run before an end mark, through a function (global, nonlocal).
  const supprimes = new Set();
  for (const { name, noeud } of instructions) {
    if (name !== 'DeleteStatement') continue;
    for (const n of enfants(noeud)) for (const nom of nomsDe(n, source)) supprimes.add(nom);
  }
  derniere = {
    ...{ source, instructions, liaisons, supprimes, viper, assembleur, entetes },
    ...{ variables, fonctions, erreur },
  };
  return derniere;
}

// The line to observe for the line that was picked: itself, the first line of the statement
// that goes over it, or that of the next statement. A docstring does nothing: marked, it would not
// be one any more.
export function ligneObservable(source, ligne) {
  const { instructions: toutes, erreur } = analyser(source);
  if (erreur) return { refus: 'syntaxe' };
  const instructions = toutes.filter((i) => !estTexte(i));
  const trouvee =
    instructions.find((i) => i.debut === ligne) ??
    instructions.find((i) => i.debut < ligne && ligne <= i.fin) ??
    instructions.find((i) => i.debut > ligne);
  return trouvee ? { ligne: trouvee.debut } : { refus: 'aucune' };
}

// Gathered in a target: not an attribute nor an item, which are not names.
const GROUPES = new Set(['TupleExpression', 'ArrayExpression', 'ParenthesizedExpression']);

function* enfants(noeud) {
  for (let n = noeud.firstChild; n; n = n.nextSibling) yield n;
}

function* nomsDe(noeud, source) {
  if (noeud.name === 'VariableName') yield source.slice(noeud.from, noeud.to);
  else if (GROUPES.has(noeud.name)) for (const n of enfants(noeud)) yield* nomsDe(n, source);
}

// The targets of an assignment or of an update; without « = » (v: int), nothing is assigned.
function cibles(noeud) {
  const fils = [...enfants(noeud)];
  if (noeud.name === 'UpdateStatement') return fils.slice(0, 1);
  if (noeud.name !== 'AssignStatement') return [];
  return fils.slice(0, fils.findLastIndex((n) => n.name === 'AssignOp') + 1);
}

const decorePar = (motif) => (noeud, source) =>
  [...enfants(noeud)].some((d) => d.name === 'Decorator' && motif.test(source.slice(d.from, d.to)));
// @micropython.viper, whatever the name of the module, or viper alone. Not native: its variables are objects.
const estViper = decorePar(/^@\s*(?:\w+\s*\.\s*)?viper\b/);
// @micropython.asm_thumb and the other inline assemblers.
const estAssembleur = decorePar(/^@\s*(?:\w+\s*\.\s*)?asm_\w+/);

const dans = (plages, position) => plages.some((p) => p.from <= position && position < p.to);

// The headers of an if (and of its elif), of a while or of a for: { mot: where its keyword is,
// boucle: whether it is a for, from, to: the condition, or what the for goes through, noeud: the
// same when it is one node }.
function* entetesDe(noeud) {
  const fils = [...enfants(noeud)].filter((n) => n.name !== 'Comment');
  for (const [i, { name, from }] of fils.entries()) {
    if (name !== 'if' && name !== 'elif' && name !== 'while' && name !== 'for') continue;
    const corps = fils.findIndex((n, j) => j > i && n.name === 'Body');
    const avant = name === 'for' ? fils.findIndex((n) => n.name === 'in') : i;
    if (corps < 0 || avant < 0 || corps <= avant + 1) continue;
    const [premier, dernier] = [fils[avant + 1], fils[corps - 1]];
    const noeud = premier.from === dernier.from ? premier : null;
    yield { mot: from, boucle: name === 'for', from: premier.from, to: dernier.to, noeud };
  }
}

const sansParentheses = (noeud) =>
  noeud.name === 'ParenthesizedExpression' ? sansParentheses(noeud.firstChild.nextSibling) : noeud;

// The end argument of range(...) with one to three plain arguments, or null. MicroPython compiles
// a for over such a call to a counting loop, which takes floats and big integers that a range
// object refuses: the mark goes in this argument, which that loop reads first. With a step that is
// not a constant, the start is read before the stop: only the order of the stops changes.
function finDeRange(noeud, source) {
  const appel = sansParentheses(noeud);
  if (appel.name !== 'CallExpression') return null;
  const { firstChild: nom, lastChild: liste } = appel;
  if (nom.name !== 'VariableName' || source.slice(nom.from, nom.to) !== 'range') return null;
  if (nom.nextSibling.name !== 'ArgList') return null;
  const arguments_ = [[]];
  for (const n of enfants(liste)) {
    if (n.name === ',') arguments_.push([]);
    else if (n.name !== '(' && n.name !== ')' && n.name !== 'Comment') arguments_.at(-1).push(n);
  }
  if (arguments_.at(-1).length === 0) arguments_.pop(); // a last comma
  const { length } = arguments_;
  if (length < 1 || length > 3 || arguments_.some((a) => a.length !== 1)) return null;
  return arguments_[length === 1 ? 0 : 1][0];
}

// The names set to const(False), const(0) or const(None).
const CONSTANTES_FAUSSES =
  /^[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*=[ \t]*(?:micropython[ \t]*\.[ \t]*)?const\([ \t]*(?:False|None|0)[ \t]*\)/gmu;

// A condition that is false as written: MicroPython does not compile what it guards.
function estFaux(noeud, source, fausses) {
  const condition = sansParentheses(noeud);
  const texte = source.slice(condition.from, condition.to);
  if (condition.name === 'VariableName') return fausses.has(texte);
  if (condition.name === 'Number') return Number(texte) === 0;
  return texte === 'False' || texte === 'None';
}

// Whether this node puts a value in a simple name, whether the end mark reads it or not. Not an
// import: a module is no value to show.
function lie(noeud, source) {
  const { name } = noeud;
  if (name === 'NamedExpression') return true;
  let sur = cibles(noeud);
  if (name === 'ForStatement') {
    const fils = [...enfants(noeud)];
    sur = fils.slice(
      0,
      fils.findIndex((n) => n.name === 'in'),
    );
  } else if (name === 'WithStatement') {
    sur = [...enfants(noeud)].filter((n) => n.prevSibling?.name === 'as');
  }
  return sur.some((n) => !nomsDe(n, source).next().done);
}

// The names that these statements set, in the order they are written, but for those that a
// del names.
function nomsDesInstructions(sur, { source, supprimes, viper }) {
  const noms = new Set();
  for (const { noeud, from } of sur) {
    // In viper code a variable may be a native integer: giving it to a function makes an
    // object, which raises with the memory locked.
    if (dans(viper, from)) continue;
    for (const n of cibles(noeud)) for (const nom of nomsDe(n, source)) noms.add(nom);
  }
  return [...noms].filter((nom) => !supprimes.has(nom)).slice(0, VALEURS_MAX);
}

// The variables that the line sets, VALEURS_MAX at most: those its end mark is given.
export function nomsAffectes(source, ligne) {
  const analyse = analyser(source);
  return nomsDesInstructions(
    analyse.instructions.filter((i) => i.debut === ligne),
    analyse,
  );
}

// Whether the line sets a simple name: in one of its statements, or in what starts on it.
function affecteUnNom({ instructions, liaisons }, ligne) {
  const sur = instructions.filter((i) => i.debut === ligne);
  return liaisons.some(
    (l) => l.ligne === ligne || sur.some((i) => l.from >= i.from && l.from < i.to),
  );
}

// The source with these texts inserted, each [position, text].
function inserer(source, ajouts) {
  ajouts.sort(([a], [b]) => a - b);
  let marquee = '';
  let copie = 0;
  for (const [position, texte] of ajouts) {
    marquee += source.slice(copie, position) + texte;
    copie = position;
  }
  return marquee + source.slice(copie);
}

// The marks around these statements of one line, the one before them if entree. A line that is
// left by return, break... has no mark at its end.
function marquesAutour(analyse, ligne, sur, entree) {
  const ajouts = entree ? [[sur[0].from, `${NOM_MARQUE}(${ligne}); `]] : [];
  if (!sur.some((i) => SORTIES.has(i.name))) {
    const valeurs = [-ligne, ...nomsDesInstructions(sur, analyse)].join(', ');
    ajouts.push([sur.at(-1).to, `; ${NOM_MARQUE}(${valeurs})`]);
  }
  return ajouts;
}

// The source with marks around the statements that start on each of these lines, which
// ligneObservable() gave.
export function marquer(source, lignes) {
  const analyse = analyser(source);
  const ajouts = [];
  for (const ligne of new Set(lignes)) {
    const sur = analyse.instructions.filter((i) => i.debut === ligne && !estTexte(i));
    if (sur.length > 0) ajouts.push(...marquesAutour(analyse, ligne, sur, true));
  }
  return inserer(source, ajouts);
}

// A lone string: a docstring, which does nothing.
const estTexte = ({ name, noeud }) =>
  name === 'ExpressionStatement' &&
  /^(?:Continued)?String$/.test(noeud.firstChild.name) &&
  !noeud.firstChild.nextSibling;

// The mark of a return, around what it gives, which is computed before the function is left.
function marqueRetour(source, ligne, { from, to, noeud }) {
  const apres = from + 'return'.length;
  let valeur = noeud.firstChild.nextSibling;
  while (valeur?.name === 'Comment') valeur = valeur.nextSibling;
  if (!valeur) return [[apres, ` ${NOM_RETOUR}(${ligne})`]];
  const espace = valeur.from === apres ? ' ' : '';
  return [
    [valeur.from, `${espace}${NOM_RETOUR}(${ligne}, (`],
    [to, '))'],
  ];
}

// The source marked on every line, for the step by step: { source, lignes: those with a mark
// that stops before them, in order; noms: { line: the variables that its end mark is given };
// portees: { line in a function: the line of its def }; ordre: the names of the source, in the
// order of their first mention; lecture: the Python that writes their values }. null with a syntax error or nothing to mark. The caller
// asks nomPris() first. A condition is marked inside its expression: the mark returns None, so
// that `_steami_pt(3) or (n < 5)` keeps its value and stops at each turn. A constant false
// condition is left as it is, and a range() of a for is marked in its end argument.
export function marquagePas(source) {
  const analyse = analyser(source);
  const { instructions, entetes, viper, assembleur, erreur } = analyse;
  if (erreur) return null;
  const parLigne = new Map();
  for (const i of instructions) {
    if (estTexte(i) || dans(assembleur, i.from)) continue;
    if (!parLigne.has(i.debut)) parLigne.set(i.debut, []);
    parLigne.get(i.debut).push(i);
  }
  const ajouts = [];
  const conditions = new Set(); // the lines that stop in a condition
  const fausses = new Set([...source.matchAll(CONSTANTES_FAUSSES)].map((m) => m[1]));
  for (const { ligne, boucle, from, to, noeud } of entetes) {
    // In viper code, « or » would mix an object and a native integer.
    if (dans(viper, from)) continue;
    // A for on one line stops in its body: its header would stop once for the whole loop.
    if (boucle && parLigne.has(ligne)) continue;
    // Marked, a constant false condition is no longer one.
    if (!boucle && noeud && estFaux(noeud, source, fausses)) continue;
    const fin = boucle && noeud ? finDeRange(noeud, source) : null;
    const [debut, apres] = fin ? [fin.from, fin.to] : [from, to];
    // if(x): the name of the mark must not stick to the keyword.
    const espace = fin || /\s/.test(source[debut - 1]) ? '' : ' ';
    ajouts.push([debut, `${espace}${NOM_MARQUE}(${ligne}) or (`], [apres, ')']);
    conditions.add(ligne);
  }
  const noms = {};
  const portees = {};
  const situer = (ligne, position) => {
    const f = analyse.fonctions.findLast((d) => d.from <= position && position < d.to);
    if (f) portees[ligne] = f.ligne;
  };
  for (const { ligne, from } of entetes) situer(ligne, from);
  for (const i of instructions) {
    situer(i.debut, i.from);
    // In viper code, what is returned may be a native integer.
    if (i.name !== 'ReturnStatement' || dans(viper, i.from) || dans(assembleur, i.from)) continue;
    ajouts.push(...marqueRetour(source, i.debut, i));
  }
  // « if x: v = 1 » stops once, in its condition.
  for (const [ligne, sur] of parLigne) {
    if (!sur.some((i) => SORTIES.has(i.name))) {
      const affectes = nomsDesInstructions(sur, analyse);
      if (affectes.length > 0) noms[ligne] = affectes;
    }
    ajouts.push(...marquesAutour(analyse, ligne, sur, !conditions.has(ligne)));
  }
  const lignes = [...new Set([...conditions, ...parLigne.keys()])].sort((a, b) => a - b);
  if (lignes.length === 0) return null;
  const ordre = [...analyse.variables];
  const marquee = inserer(source, ajouts);
  return { source: marquee, lignes, noms, portees, ordre, lecture: CODE_VALEURS };
}

// The source of main.py marked for this line, for the simulator: { source, ligne: that observed,
// sortie: whether the line has a mark at its end, suite: suiteApresErreur() of the project,
// noms: the variables that mark is given, affecte: whether the line sets a simple name, even
// one that the mark is not given, lecture: the Python that writes their values }. null when no
// line can be marked.
export function marquage(source, ligne, fichiers = [{ nom: 'main.py', contenu: source }]) {
  const observable = ligneObservable(source, ligne);
  if (!observable.ligne) return null;
  const { ligne: observee } = observable;
  const marquee = marquer(source, [observee]);
  // The closing parenthesis or the comma: line 6 is not line 60.
  const sortie = new RegExp(`${NOM_MARQUE}\\(-${observee}[,)]`).test(marquee);
  return {
    source: marquee,
    ligne: observee,
    sortie,
    suite: suiteApresErreur(fichiers),
    noms: sortie ? nomsAffectes(source, observee) : [],
    affecte: affecteUnNom(analyser(source), observee),
    lecture: CODE_VALEURS,
  };
}

// What may run code of the program after an error raised by one of its lines: a handler,
// another task, or a callback before the end mark.
const APRES_UNE_ERREUR =
  /\b(?:except|finally|with|u?asyncio|Timer|irq|schedule|callback|_thread|interrupt_on_\w+|watch_changes)\b/;

// Whether a .py file of the project has one of these words, wherever it is: cautious, a word
// in a comment counts.
export const suiteApresErreur = (fichiers) =>
  fichiers.some(({ nom, contenu }) => nom.endsWith('.py') && APRES_UNE_ERREUR.test(contenu));

// Whether the project already uses the name of the mark.
export function nomPris(fichiers) {
  return fichiers.some(({ contenu }) => contenu.includes(NOM_MARQUE));
}
