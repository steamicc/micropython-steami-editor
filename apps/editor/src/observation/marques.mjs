// The marks around a line of the program: a call to a function of the board just before and
// just after what the line does. They add no line: the errors keep their line numbers.
import { pythonLanguage } from '@codemirror/lang-python';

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
  let erreur = false;
  pythonLanguage.parser.parse(source).iterate({
    enter({ type, name, from, to }) {
      if (type.isError) erreur = true;
      if (SIMPLES.has(name)) {
        instructions.push({ name, from, to, debut: ligneDe(from), fin: ligneDe(to - 1) });
      }
    },
  });
  derniere = { source, instructions, erreur };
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

// The source with marks around the statements that start on each of these lines, which
// ligneObservable() gave. A line that is left by return, break... has no mark at its end.
export function marquer(source, lignes) {
  const { instructions } = analyser(source);
  const ajouts = [];
  for (const ligne of new Set(lignes)) {
    const sur = instructions.filter((i) => i.debut === ligne);
    if (sur.length === 0) continue;
    ajouts.push([sur[0].from, `${NOM_MARQUE}(${ligne}); `]);
    if (!sur.some((i) => SORTIES.has(i.name))) {
      ajouts.push([sur.at(-1).to, `; ${NOM_MARQUE}(-${ligne})`]);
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
// sortie: whether the line has a mark at its end, suite: suiteApresErreur() of the project }. null
// when no line can be marked.
export function marquage(source, ligne, fichiers = [{ nom: 'main.py', contenu: source }]) {
  const observable = ligneObservable(source, ligne);
  if (!observable.ligne) return null;
  const marquee = marquer(source, [observable.ligne]);
  return {
    source: marquee,
    ligne: observable.ligne,
    sortie: marquee.includes(`${NOM_MARQUE}(-${observable.ligne})`),
    suite: suiteApresErreur(fichiers),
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
