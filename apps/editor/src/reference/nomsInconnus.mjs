// The names that a program reads and that nothing gives: neither the program, anywhere in its
// file, nor Python, nor the board. Over the analysis of portee.mjs. When in doubt, a name is
// known: a correct program is never reported.
//
// nomsInconnus(analyse, api, fichier) -> [{ nom, de, a }], in the order of the text, one for
//   each place where it is read; fichier: the name of the file. null: the program is not read
//   to its end yet.
// aideDuNom(analyse, api, { nom, de }) -> { aide, proposition }: what to write there instead.
//   'module': time.sleep or Led.RED, of what is already imported; 'import': the line of the
//   import; 'proche': a name of the program, or of Python, one letter away; 'soi': the first
//   line of a method without its self; null, null: nobody knows.
// nomAMontrer(analyse, api, fichier, montree) -> the one to show, as a mistake of
//   verification/diagnostic.mjs, or null; undefined: not read to its end. montree: the mistake
//   shown until now, or null: its name stays while it is unknown, though another one comes
//   above it.
// nomDuProgramme(lue, { fichiers, fichier, nom, ligne }) -> the same, for the name of an error
//   on this line, or null. lue: api.json as it was read; fichiers: those of the project.
import { apiDuProjet } from './fichiers.mjs';
import { completerApi } from './micropython.mjs';
import { apiValide, importables, membres } from './modele.mjs';
import { analyserTexte } from './portee.mjs';
import { NATIFS } from './python.mjs';

// The start of the board (boot.py) imports them, in the same place as main.py.
const DU_DEMARRAGE = new Set(['machine', 'pyb']);
const FICHIER_DU_DEMARRAGE = 'main.py';
// They give names, or read those of the program, without writing them.
const CACHENT_LES_NOMS = /^(exec|execfile|globals|locals)$/;
// The types of the machine code (viper), const() that the compiler knows without its import,
// and the names of Python itself.
const TOUJOURS_CONNUS = /^(ptr|ptr8|ptr16|ptr32|uint|const|__\w+__)$/;
const VALEURS = ['True', 'False', 'None'];
// The modules of MicroPython on the board that the API does not describe.
const AUTRES_MODULES =
  /^(array|binascii|collections|errno|framebuf|io|json|micropython|os|pyb|re)$/;
const LETTRES_MIN = 3;
// A short name is close to too many functions of Python: led to len, sec to set.
const LETTRES_MIN_NATIF = 4;

const noeudA = ({ arbre }, position) => arbre.resolveInner(position, 1);

function* portees(portee) {
  yield portee;
  for (const p of portee.dedans) yield* portees(p);
}

function* parents(noeud) {
  for (let n = noeud.parent; n; n = n.parent) yield n;
}

// name -> [node]: where the program gives it. x += 1 reads x, and gives nothing.
function nomsDonnes(analyse) {
  const donnes = new Map();
  for (const { liaisons } of portees(analyse.portees)) {
    for (const [nom, places] of liaisons) {
      const noeuds = places
        .map((l) => noeudA(analyse, l.position))
        .filter((n) => n.parent?.name !== 'UpdateStatement');
      if (noeuds.length > 0) donnes.set(nom, [...(donnes.get(nom) ?? []), ...noeuds]);
    }
  }
  return donnes;
}

// No list of the names of a module is complete: nobody knows what import * gives.
const aDesEtoiles = (analyse) => [...portees(analyse.portees)].some((p) => p.etoiles.length > 0);

// Whether this node is a name that the program reads.
function estLu(noeud) {
  const { parent, nextSibling } = noeud;
  switch (parent.name) {
    case 'ImportStatement':
    case 'ScopeStatement': // global x
    case 'Decorator':
      return false;
    case 'ArgList': // f(x=1)
      return nextSibling?.name !== 'AssignOp';
    default:
      return true;
  }
}

// In a try that catches NameError, the program asks whether the name is there. The body of a
// function in assembler has the names of the assembler.
function estPermis(analyse, noeud) {
  for (const n of parents(noeud)) {
    const { name, parent } = n;
    if (name === 'Body' && parent.name === 'TryStatement') {
      const suite = analyse.texte.slice(n.to, parent.to);
      const essaye = n.from === parent.getChild('Body').from;
      if (essaye && /\bexcept\b[^\n]*\bNameError\b/.test(suite)) return true;
    }
    if (name === 'DecoratedStatement') {
      if (n.getChildren('Decorator').some((d) => /\basm_/.test(analyse.lire(d)))) return true;
    }
  }
  return false;
}

export function nomsInconnus(analyse, api, fichier) {
  // The parser had no time to finish: what is below is not known.
  if (analyse.arbre.length < analyse.texte.length) return null;
  if (aDesEtoiles(analyse)) return [];
  const donnes = nomsDonnes(analyse);
  const inconnus = [];
  let caches = false;
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (name !== 'VariableName') return;
      const nom = analyse.lire(node);
      if (donnes.has(nom)) return;
      caches ||= CACHENT_LES_NOMS.test(nom);
      if (NATIFS.has(nom) || TOUJOURS_CONNUS.test(nom) || !estLu(node)) return;
      if (fichier === FICHIER_DU_DEMARRAGE && DU_DEMARRAGE.has(nom)) return;
      if (estPermis(analyse, node)) return;
      inconnus.push({ nom, de: analyse.depuis(node.from), a: analyse.depuis(node.to) });
    },
  });
  return caches ? [] : inconnus;
}

// ---- The help.

const suitLePoint = ({ parent }) => parent.name === 'MemberExpression';
const estAppele = ({ parent }) => parent.name === 'CallExpression';
const estAsync = (noeud) =>
  [...parents(noeud)].some((n) => n.name === 'FunctionDefinition' && n.getChild('async'));

// The name to write for one of a module or of a class that the program imports: time.sleep,
// Led.RED. voulu: the module that the completion would import for it.
function deCeQuiEstImporte(analyse, api, nom, noeud, voulu) {
  const trouves = [];
  for (const { liaisons } of portees(analyse.portees)) {
    for (const [ici, places] of liaisons) {
      for (const l of places) {
        if (noeudA(analyse, l.position).parent?.name !== 'ImportStatement') continue;
        const { genre, module, classe } = l.valeur(api) ?? {};
        // Without await, asyncio.sleep() does not wait.
        if (genre === 'module' && module === 'asyncio' && !estAsync(noeud)) continue;
        if (genre !== 'module' && genre !== 'classe') continue;
        const membre = membres(api, module, classe ?? null).find((m) => m.nom === nom);
        if (!membre || (genre === 'classe' && membre.genre !== 'constante')) continue;
        trouves.push({ ecrit: `${ici}.${nom}`, module });
      }
    }
  }
  return (trouves.find((t) => t.module === voulu) ?? trouves[0])?.ecrit ?? null;
}

function ligneDImport(api, nom, noeud) {
  // One letter is a variable: e is not the one of math.
  if (nom.length < 2) return null;
  const connus = importables(api);
  const exact = connus.find((i) => (i.nom ?? i.module) === nom);
  if (exact) {
    const { module } = exact;
    if (exact.nom) return `from ${module} import ${nom}`;
    // A module is not called: random() is the function of random.
    const fonction = estAppele(noeud) && membres(api, module, null).some((m) => m.nom === nom);
    return fonction ? `from ${module} import ${nom}` : `import ${module}`;
  }
  if (AUTRES_MODULES.test(nom)) return `import ${nom}`;
  // LED(): the class Led.
  const memes = connus.filter((i) => i.nom?.toLowerCase() === nom.toLowerCase());
  return estAppele(noeud) && memes.length === 1
    ? `from ${memes[0].module} import ${memes[0].nom}`
    : null;
}

// One letter more, less or changed, or two neighbours in the wrong order.
function aUneLettre(un, autre) {
  if (un.length > autre.length) return aUneLettre(autre, un);
  if (autre.length - un.length > 1) return false;
  let i = 0;
  while (i < un.length && un[i] === autre[i]) i += 1;
  if (un.length < autre.length) return un.slice(i) === autre.slice(i + 1);
  if (un.slice(i + 1) === autre.slice(i + 1)) return true;
  return un[i] === autre[i + 1] && un[i + 1] === autre[i] && un.slice(i + 2) === autre.slice(i + 2);
}

const enonceDe = (noeud) => [...parents(noeud)].find((n) => n.name.endsWith('Statement'));

// { memes, proches }: the names that differ by their capitals only, and those one letter away.
function nomsVoisins(analyse, nom, noeud) {
  // Not the name that this very statement creates: led = LED().
  const enonce = enonceDe(noeud);
  const ailleurs = ([, places]) =>
    places.some((n) => !enonce || n.from < enonce.from || n.to > enonce.to);
  const siens = [...nomsDonnes(analyse)].filter(ailleurs).map(([n]) => n);
  // What comes before a dot is an object: print. is never right.
  const natifs = suitLePoint(noeud)
    ? []
    : [...NATIFS, ...VALEURS].filter((n) => !n.startsWith('__'));
  const garder = (noms, voisin) => [...new Set(noms)].filter((n) => n !== nom && voisin(n));
  return {
    memes: garder([...siens, ...natifs], (n) => n.toLowerCase() === nom.toLowerCase()),
    proches: garder(
      [
        ...(nom.length < LETTRES_MIN ? [] : siens),
        ...(nom.length < LETTRES_MIN_NATIF ? [] : natifs),
      ],
      (n) => aUneLettre(nom, n),
    ),
  };
}

// def f(self, x), for a method that reads self and does not have it; null for anything else.
function methodeSansSoi(analyse, nom, noeud) {
  if (nom !== 'self') return null;
  const autour = [...parents(noeud)];
  const i = autour.findIndex((n) => n.name === 'FunctionDefinition');
  if (i < 0 || autour[i + 2]?.name !== 'ClassDefinition') return null;
  const nomme = autour[i].getChild('VariableName');
  const parametres = autour[i].getChild('ParamList');
  if (!nomme || !parametres) return null;
  const autres = analyse.lire(parametres).slice(1, -1).trim();
  return `def ${analyse.lire(nomme)}(${autres ? `self, ${autres}` : 'self'})`;
}

export function aideDuNom(analyse, api, { nom, de }) {
  const noeud = noeudA(analyse, analyse.vers(de));
  const voulu = importables(api).find((i) => (i.nom ?? i.module) === nom);
  const { memes, proches } = nomsVoisins(analyse, nom, noeud);
  const seul = (noms) => (noms.length === 1 ? noms[0] : null);
  const essais = [
    ['soi', methodeSansSoi(analyse, nom, noeud)],
    ['module', deCeQuiEstImporte(analyse, api, nom, noeud, voulu?.module)],
    // Before an import that only looks like it: Led, already there, for LED.
    ['proche', voulu ? null : seul(memes)],
    ['import', ligneDImport(api, nom, noeud)],
    ['proche', seul(memes.length > 0 ? memes : proches)],
  ];
  const [aide, proposition] = essais.find(([, trouve]) => trouve) ?? [null, null];
  return { aide, proposition };
}

function enFaute(analyse, api, trouve) {
  const { nom, de, a } = trouve;
  const ligne = analyse.texte.slice(0, analyse.vers(de)).split('\n').length;
  const aide = aideDuNom(analyse, api, trouve);
  return { cause: 'nomInconnu', detail: nom, ...aide, de, a, ligne, ligneMoteur: null };
}

export function nomAMontrer(analyse, api, fichier, montree) {
  const inconnus = nomsInconnus(analyse, api, fichier);
  if (!inconnus) return undefined;
  const deja = montree?.cause === 'nomInconnu' ? montree : null;
  const choisi =
    inconnus.find(({ nom, de }) => nom === deja?.detail && de === deja.de) ??
    inconnus.find(({ nom }) => nom === deja?.detail) ??
    inconnus[0];
  return choisi ? enFaute(analyse, api, choisi) : null;
}

export function nomDuProgramme(lue, { fichiers, fichier, nom, ligne }) {
  const ouvert = fichiers.find((f) => f.nom === fichier);
  if (!ouvert || !apiValide(lue)) return null;
  const api = apiDuProjet(completerApi(lue), fichiers, fichier);
  const analyse = analyserTexte(ouvert.contenu);
  return (
    (nomsInconnus(analyse, api, fichier) ?? [])
      .filter((n) => n.nom === nom)
      .map((n) => enFaute(analyse, api, n))
      .find((f) => f.ligne === ligne) ?? null
  );
}
