// What a program says of itself, read once in its files: the only place of the simulator that
// reads Python. Those who ask only look in these facts: the sensors, the radio and the file
// (capteursUtilises.mjs), the Jacdac modules (modulesJacdac.mjs), the numbers that the
// extensions follow (extensions/appels.mjs), what is not simulated (scripts/essai-simulateur.mjs).
// Loaded apart from the page, with the reading of Python that the help on the code uses.
import { estPython } from '../projet/projet.mjs';
import { noeuds } from '../reference/programme.mjs';
import { analyserTexte, resultatDe } from '../reference/portee.mjs';
import { CAPTEURS } from './capteurs.mjs';

const classe = { init: [], methodes: {}, proprietes: [], constantes: [] };
// What portee.mjs has to know of the library: these classes.
const API = {
  modules: {
    steami: {
      classes: Object.fromEntries(
        [...CAPTEURS.flatMap((c) => c.classes), 'Radio', 'UsbFile'].map((n) => [n, classe]),
      ),
      instances: {},
      fonctions: {},
      constantes: [],
    },
  },
};

const estNom = (n) => n.name === 'VariableName' || n.name === 'MemberExpression';
const toutes = (portee) => [portee, ...portee.dedans.flatMap(toutes)];

// The classes of steami that it names, whatever their name here.
function classesDe(analyse) {
  const valeurs = [
    ...toutes(analyse.portees).flatMap((p) =>
      [...p.liaisons.values()].flat().map((liaison) => liaison.valeur(API, {})),
    ),
    ...noeuds(analyse.arbre.topNode, estNom).map((n) => resultatDe(analyse, API, n)),
  ];
  return valeurs
    .filter((v) => v?.module === 'steami' && ['classe', 'objet'].includes(v.genre))
    .map((v) => v.classe);
}

const SEPARATEURS = ['.', ',', '(', ')'];

// The imports of a statement: [{ local, chemin }], the name in the program and the dotted one.
function imports(noeud, lire) {
  const mots = noeuds(noeud, (n) => !n.firstChild && n.name !== 'Comment').map(lire);
  const depuis = mots[0] === 'from';
  const milieu = depuis ? mots.indexOf('import') : 0;
  const module = mots.slice(1, milieu).join('');
  const trouves = depuis ? [{ local: null, chemin: module }] : [];
  for (const partie of mots
    .slice(milieu + 1)
    .join(' ')
    .split(',')) {
    const [nom, alias] = partie.split(' as ').map((m) =>
      m
        .split(' ')
        .filter((x) => x === '.' || !SEPARATEURS.includes(x))
        .join(''),
    );
    if (!nom) continue;
    const chemin = depuis ? `${module}.${nom}` : nom;
    // import a.b gives the name a.
    if (alias || depuis) trouves.push({ local: alias ?? nom, chemin });
    else trouves.push({ local: nom.split('.')[0], chemin: nom.split('.')[0] });
  }
  return trouves;
}

const nombreDe = (texte) =>
  /^(\d[\d_]*|0x[\da-f_]+)$/i.test(texte) ? Number(texte.replaceAll('_', '')) : null;

// The first argument of a call: { nombre }, { nom } of a variable, or null: anything else.
function argumentDe(appel, lire) {
  const argument = appel.getChild('ArgList')?.firstChild?.nextSibling;
  if (argument?.name === 'Number') return { nombre: nombreDe(lire(argument)) };
  return argument?.name === 'VariableName' ? { nom: lire(argument) } : null;
}

// The last name of an expression: register_services for aioble.register_services.
const dernier = (noeud) => (noeud?.name === 'MemberExpression' ? noeud.lastChild : noeud);

// The names that it takes from jacdac, or from one of its files (jacdac_servo): the first one of
// jacdac.Servo.choose. After an import *, every name that the file does not give itself.
// Each file is read alone: a class of another file of the project is taken for one of jacdac when it
// comes by a second import *, or from a file whose name starts with jacdac. Accepted: a module is
// plugged for nothing, and a copy of jacdac_servo.py in the project counts.
function nomsDeJacdac(chemins, { portees, modules }, ecrits) {
  const pris = chemins.map((c) => /^jacdac\w*\.(\w+)/.exec(c)?.[1]).filter(Boolean);
  const etoile = toutes(portees).some((p) => p.etoiles.some((e) => e.module.startsWith('jacdac')));
  const siens = (nom) => portees.liaisons.has(nom) || modules.has(nom);
  const autres = etoile ? ecrits.filter((nom) => !siens(nom)) : [];
  return [...new Set([...pris, ...autres])];
}

function lire(contenu) {
  const analyse = analyserTexte(contenu);
  const { arbre, lire: texte } = analyse;
  const tous = (nom) => noeuds(arbre.topNode, (n) => n.name === nom);
  const importes = tous('ImportStatement').flatMap((n) => imports(n, texte));
  const locaux = new Map(importes.map(({ local, chemin }) => [local, chemin]));
  // A name taken from jacdac: that of the library, whatever its name here.
  const nomDe = (n) =>
    (n.name === 'VariableName' && /^jacdac\w*\.(\w+)$/.exec(locaux.get(texte(n)))?.[1]) || texte(n);
  const membres = tous('MemberExpression');
  const constantes = new Map();
  for (const n of tous('AssignStatement').filter((a) => a.firstChild.name === 'VariableName')) {
    const nom = texte(n.firstChild);
    const valeur = n.lastChild.name === 'Number' ? nombreDe(texte(n.lastChild)) : null;
    constantes.set(nom, [...(constantes.get(nom) ?? []), valeur]);
  }
  const chemins = [
    ...importes.map(({ chemin }) => chemin),
    ...membres
      .map((n) => texte(n).split('.'))
      .filter(([premier]) => locaux.has(premier))
      .map(([premier, ...suite]) => [locaux.get(premier), ...suite].join('.')),
  ];
  return Object.freeze({
    classes: classesDe(analyse),
    modules: [...analyse.modules],
    chemins,
    jacdac: nomsDeJacdac(chemins, analyse, tous('VariableName').map(texte)),
    attributs: membres.map((n) => /\.\s*(\w+)$/.exec(texte(n))?.[1]).filter(Boolean),
    noms: new Set(
      noeuds(arbre.topNode, (n) => ['VariableName', 'PropertyName'].includes(n.name)).map(texte),
    ),
    appels: tous('CallExpression').map((n) => {
      const appelee = n.firstChild;
      const objet = appelee.name === 'MemberExpression' ? dernier(appelee.firstChild) : null;
      return {
        nom: nomDe(dernier(appelee)),
        sur: ['VariableName', 'PropertyName'].includes(objet?.name) ? nomDe(objet) : null,
        argument: argumentDe(n, texte),
      };
    }),
    constantes,
  });
}

// The last texts read: only the file being typed changes, and those who ask do it for the
// same program.
let lus = new Map();

// fichiers: those of a project, [{ nom, contenu }]. Gives, for each Python file, in order:
//   classes     those of steami that it names, whatever their name in the program
//   modules     that it imports, anywhere: aioble for aioble.central
//   chemins     the dotted names of what it uses of its imports: steami.Steami.vl53l1x
//   jacdac      the names that it takes from jacdac: Servo for jacdac.Servo()
//   attributs   the last name of each attribute, of any object: connect for device.connect()
//   noms        Set of all the names written in the code
//   appels      [{ nom, sur, argument }], in order: choose, 'KeycapButton', and the first
//               argument for KeycapButton.choose(4): { nombre }, { nom } or null; a name taken
//               from jacdac is that of the library
//   constantes  Map name -> what it is given, [integer, or null for anything else]
export function lireProjet(fichiers) {
  const avant = lus;
  lus = new Map();
  return fichiers
    .filter(({ nom }) => estPython(nom))
    .map(({ contenu }) => {
      const lu = lus.get(contenu) ?? avant.get(contenu) ?? lire(contenu);
      lus.set(contenu, lu);
      return lu;
    });
}
