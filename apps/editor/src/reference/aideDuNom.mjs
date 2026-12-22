// What to write instead of a name that the program reads and that nothing gives. Over the
// analysis of portee.mjs. Pure.
//
// aideDuNom(analyse, api, { nom, de, genre }) -> { aide, proposition }, or null: not sure that
//   it is a mistake. genre: 'membre' and 'import', see aideDuMembre.mjs; 'nom', a name alone,
//   is always one:
//   'module': time.sleep or Led.RED, of what is already imported; 'import': the line of the
//   import; 'proche': a name of the program, or of Python, one letter away; 'soi': the first
//   line of a method without its self; 'absent': only on a computer, with the name to
//   write instead, or null; null, null: nobody knows.
// nomDuProgramme(lue, { fichiers, fichier, nom, genre, ligne }) -> the mistake to show for the
//   name of an error on this line (NameError, AttributeError, ImportError), or null. lue: api.json as it was read; fichiers: those of the
//   project.
import { aideDeLImport, aideDuMembre } from './aideDuMembre.mjs';
import { apiDuProjet } from './fichiers.mjs';
import { completerApi } from './micropython.mjs';
import { apiValide, importables, membres } from './modele.mjs';
import { analyserTexte, resultatDe } from './portee.mjs';
import { ABSENTS, NATIFS } from './python.mjs';
import { aLesMemesLettres, aUneLettre, seul } from './voisins.mjs';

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

const suitLePoint = ({ parent }) => parent.name === 'MemberExpression';
const estAppele = ({ parent }) => parent.name === 'CallExpression';
const estAsync = (noeud) =>
  [...parents(noeud)].some((n) => n.name === 'FunctionDefinition' && n.getChild('async'));

// The class of the API whose object has a method called with this name: led.on(RED).
function classeServie(analyse, api, noeud) {
  if (noeud.parent.name !== 'ArgList') return null;
  const methode = noeud.parent.parent.firstChild;
  if (methode.name !== 'MemberExpression') return null;
  const objet = resultatDe(analyse, api, methode.firstChild);
  return objet?.genre === 'objet' ? objet.classe : null;
}

// The name to write for one of a module or of a class that the program imports: time.sleep,
// Led.RED. voulu: the module that the completion would import for it.
function deCeQuiEstImporte(analyse, api, nom, noeud, voulu) {
  const trouves = [];
  const servie = classeServie(analyse, api, noeud);
  for (const { liaisons } of portees(analyse.portees)) {
    for (const [ici, places] of liaisons) {
      for (const l of places) {
        if (noeudA(analyse, l.position).parent?.name !== 'ImportStatement') continue;
        const { genre, module, classe } = l.valeur(api) ?? {};
        // Without await, asyncio.sleep() does not wait: the one of time.
        if (genre === 'module' && module === 'asyncio' && voulu && !estAsync(noeud)) continue;
        // Led.RED is not a colour of the screen.
        if (genre === 'classe' && voulu && classe !== servie) continue;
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
  if (nom === 'array' && estAppele(noeud)) return 'from array import array';
  if (AUTRES_MODULES.test(nom)) return `import ${nom}`;
  // LED(): the class Led. distance() may be a function still to be written.
  const memes = connus.filter((i) => i.nom?.toLowerCase() === nom.toLowerCase());
  return estAppele(noeud) && /^[A-Z]/.test(nom) && memes.length === 1
    ? `from ${memes[0].module} import ${memes[0].nom}`
    : null;
}

// A name for the inside of its expression: [x for x in y], lambda x: x.
const estASoi = (noeud) => {
  for (const { name } of parents(noeud)) {
    if (/Comprehension|Lambda/.test(name)) return true;
    if (name.endsWith('Statement')) return false;
  }
  return false;
};
const enonceDe = (noeud) => [...parents(noeud)].find((n) => n.name.endsWith('Statement'));

// { memes, proches }: the names that differ by their capitals only, and those one letter away.
function nomsVoisins(analyse, nom, noeud) {
  // Not the name that this very statement creates: led = LED().
  const enonce = enonceDe(noeud);
  const estCible = (n) => enonceDe(n)?.from === enonce?.from && !estASoi(n);
  const siens = [...nomsDonnes(analyse)]
    .filter(([, places]) => !places.every(estCible))
    .map(([n]) => n);
  // A function of Python is called: liste is a French word, not list. What comes before a dot
  // is an object.
  const natifs = [...NATIFS, ...VALEURS].filter((n) =>
    /^[a-z]/.test(n) ? estAppele(noeud) : /^[A-Z]/.test(n) && !suitLePoint(noeud),
  );
  const garder = (noms, voisin) => [...new Set(noms)].filter((n) => n !== nom && voisin(n));
  return {
    memes: garder([...siens, ...natifs], (n) => aLesMemesLettres(n, nom)),
    proches: garder(
      [
        ...(nom.length < LETTRES_MIN ? [] : siens),
        ...(nom.length < LETTRES_MIN_NATIF ? [] : natifs),
      ],
      (n) => aUneLettre(nom, n),
    ),
  };
}

// For a method that reads self and does not have it, its first line: { manque: 'def f(self, x)' };
// { mal } when it is there, misspelt; {} for anything else.
function methodeSansSoi(analyse, nom, noeud) {
  if (nom !== 'self') return {};
  const autour = [...parents(noeud)];
  const i = autour.findIndex((n) => n.name === 'FunctionDefinition');
  if (i < 0 || autour[i + 2]?.name !== 'ClassDefinition') return {};
  const nomme = autour[i].getChild('VariableName');
  const parametres = autour[i].getChild('ParamList');
  if (!nomme || !parametres) return {};
  const autres = analyse.lire(parametres).slice(1, -1).trim();
  if (/[\n#]/.test(autres)) return {};
  const ecrire = (dedans) =>
    `${estAsync(noeud) ? 'async ' : ''}def ${analyse.lire(nomme)}(${dedans})`;
  const [premier] = autres.match(/^\w*/);
  if (premier === 'this' || aUneLettre('self', premier))
    return { mal: ecrire(`self${autres.slice(premier.length)}`) };
  return { manque: ecrire(autres ? `self, ${autres}` : 'self') };
}

function aideDUnNomSeul(analyse, api, { nom, de }) {
  const noeud = noeudA(analyse, analyse.vers(de));
  const voulu = importables(api).find((i) => (i.nom ?? i.module) === nom);
  const { memes, proches } = nomsVoisins(analyse, nom, noeud);
  const { manque, mal } = methodeSansSoi(analyse, nom, noeud);
  const essais = [
    ['soi', manque],
    ['proche', mal],
    ['module', deCeQuiEstImporte(analyse, api, nom, noeud, voulu?.module)],
    ['absent', Object.hasOwn(ABSENTS, nom)],
    // Before an import that only looks like it: Led, already there, for LED.
    ['proche', voulu ? null : seul(memes)],
    ['import', ligneDImport(api, nom, noeud)],
    ['proche', seul(memes.length > 0 ? memes : proches)],
  ];
  const [aide, proposition] = essais.find(([, trouve]) => trouve) ?? [null, null];
  return { aide, proposition: aide === 'absent' ? ABSENTS[nom] : proposition };
}

const PAR_GENRE = { nom: aideDUnNomSeul, membre: aideDuMembre, import: aideDeLImport };
export const aideDuNom = (analyse, api, trouve, options) =>
  PAR_GENRE[trouve.genre ?? 'nom'](analyse, api, trouve, options);

// Where the name is on this line, { nom, genre, de, a }; null when it is there twice.
function placeDuNom(analyse, nom, genre, ligne) {
  const places = [];
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (!/^(VariableName|PropertyName)$/.test(name) || analyse.lire(node) !== nom) return;
      if (analyse.texte.slice(0, node.from).split('\n').length !== ligne) return;
      const dansUnImport = node.parent.name === 'ImportStatement';
      // steami raises an AttributeError for from steami import Ledd.
      if (genre !== 'nom' && dansUnImport) places.push([node, 'import']);
      else if ((name === 'PropertyName') === (genre === 'membre')) places.push([node, genre]);
    },
  });
  // Of a name alone, the first one is as good.
  if (places.length === 0 || (genre !== 'nom' && places.length > 1)) return null;
  const [[node, trouve]] = places;
  return { nom, genre: trouve, de: analyse.depuis(node.from), a: analyse.depuis(node.to) };
}

export function nomDuProgramme(lue, { fichiers, fichier, nom, genre = 'nom', ligne }) {
  const ouvert = fichiers.find((f) => f.nom === fichier);
  if (!ouvert || !apiValide(lue)) return null;
  const analyse = analyserTexte(ouvert.contenu);
  const place = placeDuNom(analyse, nom, genre, ligne);
  if (!place) return null;
  const api = apiDuProjet(completerApi(lue), fichiers, fichier);
  const { de, a } = place;
  const aide = aideDuNom(analyse, api, place, { sure: true });
  if (!aide) return null;
  return { cause: 'nomInconnu', detail: nom, ...aide, de, a, ligne, ligneMoteur: null };
}
