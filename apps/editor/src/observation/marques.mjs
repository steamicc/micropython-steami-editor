// The marks around a line of the program: a call to a function of the board just before and
// just after what the line does. They add no line: the errors keep their line numbers.
import { pythonLanguage } from '@codemirror/lang-python';
import { CODE_VALEURS, VALEURS_MAX } from './valeurs.mjs';

// Put in builtins by the board side of the observation.
export const NOM_MARQUE = '_steami_pt';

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
  // Where viper code is: from and to of the decorated functions.
  const viper = [];
  let erreur = false;
  pythonLanguage.parser.parse(source).iterate({
    enter(n) {
      const { type, name, from, to } = n;
      if (type.isError) erreur = true;
      if (SIMPLES.has(name)) {
        const [debut, fin] = [ligneDe(from), ligneDe(to - 1)];
        instructions.push({ name, from, to, debut, fin, noeud: n.node });
      }
      if (name === 'DecoratedStatement' && estViper(n.node, source)) viper.push({ from, to });
      if (lie(n.node, source)) liaisons.push({ from, ligne: ligneDe(from) });
    },
  });
  // Any del of the source may run before an end mark, through a function (global, nonlocal).
  const supprimes = new Set();
  for (const { name, noeud } of instructions) {
    if (name !== 'DeleteStatement') continue;
    for (const n of enfants(noeud)) for (const nom of nomsDe(n, source)) supprimes.add(nom);
  }
  derniere = { source, instructions, liaisons, supprimes, viper, erreur };
  return derniere;
}

// The line to observe for the line that was picked: itself, the first line of the statement
// that goes over it, or that of the next statement.
export function ligneObservable(source, ligne) {
  const { instructions, erreur } = analyser(source);
  if (erreur) return { refus: 'syntaxe' };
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

// @micropython.viper, whatever the name of the module, or viper alone. Not native: its variables are objects.
const estViper = (noeud, source) =>
  [...enfants(noeud)].some(
    (d) =>
      d.name === 'Decorator' && /^@\s*(?:\w+\s*\.\s*)?viper\b/.test(source.slice(d.from, d.to)),
  );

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
    if (viper.some((f) => f.from <= from && from < f.to)) continue;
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

// The source with marks around the statements that start on each of these lines, which
// ligneObservable() gave. A line that is left by return, break... has no mark at its end.
export function marquer(source, lignes) {
  const analyse = analyser(source);
  const { instructions } = analyse;
  const ajouts = [];
  for (const ligne of new Set(lignes)) {
    const sur = instructions.filter((i) => i.debut === ligne);
    if (sur.length === 0) continue;
    ajouts.push([sur[0].from, `${NOM_MARQUE}(${ligne}); `]);
    if (!sur.some((i) => SORTIES.has(i.name))) {
      const valeurs = [-ligne, ...nomsDesInstructions(sur, analyse)].join(', ');
      ajouts.push([sur.at(-1).to, `; ${NOM_MARQUE}(${valeurs})`]);
    }
  }
  ajouts.sort(([a], [b]) => a - b);
  let marquee = '';
  let copie = 0;
  for (const [position, texte] of ajouts) {
    marquee += source.slice(copie, position) + texte;
    copie = position;
  }
  return marquee + source.slice(copie);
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
