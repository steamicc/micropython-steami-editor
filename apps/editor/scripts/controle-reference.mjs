// Checks our cards (src/reference/phrases.mjs) against the API of the firmware:
// their modules, classes and functions exist, and their extracts parse, call
// what exists with parameters that fit, and use only names that they declare.
// Checks what we add to the types of the API too (controlerTypes), and the names of Python
// (controlerPython), and those that a module only has elsewhere (controlerAilleurs).
// The student's programs are never checked so: the API of most modules of
// MicroPython is not complete.
// An extract stays simple, since no type is followed: the objects of the cards
// keep their name, and members are asked of a name only. Not checked: the types
// and values of the arguments, the calls of the functions of Python or of the
// extract itself, the members of other values (mesures.append), an object of a
// card given as an argument, and the order in which the names are defined.
import { pythonLanguage } from '@codemirror/lang-python';
import { membres, modules, typeNomme } from '../src/reference/modele.mjs';
import {
  AILLEURS,
  DE_CHAQUE_OBJET,
  NOMS_DE_PYTHON,
  REMPLACEMENTS,
} from '../src/reference/nomsDeLaCarte.mjs';

// The functions of Python that the extracts may use.
const PREDEFINIS = new Set(
  'abs bool enumerate float input int len list max min print range round sorted str sum'.split(' '),
);

function enfants(noeud) {
  const liste = [];
  for (let n = noeud.firstChild; n; n = n.nextSibling) liste.push(n);
  return liste;
}

// Whether this VariableName is given its value here (and not read).
function estDefini(noeud) {
  const { parent } = noeud;
  const voisins = enfants(parent);
  const rang = voisins.findIndex((n) => n.from === noeud.from);
  const avant = voisins.slice(0, rang).map((n) => n.name);
  const apres = voisins.slice(rang + 1).map((n) => n.name);
  if (parent.name === 'AssignStatement') return apres.includes('AssignOp');
  if (parent.name === 'FunctionDefinition') return true;
  if (parent.name === 'ParamList') return avant.at(-1) !== 'AssignOp';
  if (parent.name === 'ForStatement' || parent.name.endsWith('ComprehensionExpression')) {
    return avant.lastIndexOf('for') > avant.lastIndexOf('in');
  }
  return false;
}

const estArgumentNomme = (noeud) =>
  noeud.parent.name === 'ArgList' && noeud.nextSibling?.name === 'AssignOp';

// The arguments of a call: the number of those by position, the names, and what
// Lezer accepts but Python, or this check, does not.
function lireArgumentsAppel(liste, lire) {
  const groupes = [[]];
  for (const n of enfants(liste).slice(1, -1)) {
    if (n.name === ',') groupes.push([]);
    else groupes.at(-1).push(n);
  }
  const nommes = [];
  const problemes = [];
  let position = 0;
  for (const groupe of groupes.filter((g) => g.length)) {
    if (groupe[1]?.name === 'AssignOp') nommes.push(lire(groupe[0]));
    else {
      if (['*', '**'].includes(lire(groupe[0]))) problemes.push('argument with * or **');
      else if (nommes.length) problemes.push('argument by position after one by name');
      position += 1;
    }
  }
  return { position, nommes, problemes };
}

// The problems of a call with these parameters (as membres gives them).
function problemesAppel(parametres, { position, nommes }) {
  const places = parametres.filter((p) => !p.nomme && !p.multiple);
  const remplis = new Set(places.slice(0, position).map((p) => p.nom));
  const problemes = [];
  if (position > places.length && !parametres.some((p) => p.multiple)) {
    problemes.push(`too many arguments (${position}, at most ${places.length})`);
  }
  for (const nom of nommes) {
    if (!parametres.some((p) => p.nom === nom && !p.multiple)) {
      problemes.push(`unknown parameter ${nom}`);
    } else if (remplis.has(nom)) {
      problemes.push(`parameter ${nom} given twice`);
    }
    remplis.add(nom);
  }
  for (const p of parametres) {
    if (p.obligatoire && !remplis.has(p.nom)) problemes.push(`missing parameter ${p.nom}`);
  }
  return problemes;
}

// env: name -> { genre, parametres, membres } for what the extract receives:
// membres of the class for an object ('objet') or a class ('classe').
// reserves: the names that an extract must not redefine. Returns { problemes, vus }:
// vus holds the names of env read, and the members used, as "distance.read".
function controlerExtrait(extrait, env, reserves) {
  const problemes = [];
  const vus = new Set();
  const definis = new Set();
  const lus = [];
  const lire = (n) => extrait.slice(n.from, n.to);
  const arbre = pythonLanguage.parser.parse(extrait);

  const estAppele = ({ parent, from }) =>
    parent.name === 'CallExpression' && parent.firstChild.from === from;

  // A use of something the extract receives: called, when it must be, as it must be.
  const verifierUsage = (noeud, quoi, { genre, parametres }) => {
    const appele = estAppele(noeud);
    if (['fonction', 'methode', 'classe'].includes(genre)) {
      if (appele) {
        const recus = lireArgumentsAppel(noeud.parent.lastChild, lire);
        for (const p of problemesAppel(parametres, recus)) problemes.push(`${quoi}: ${p}`);
      } else if (genre !== 'classe') problemes.push(`${quoi} without a call`);
    } else if (appele) problemes.push(`${quoi} is not a function`);
  };

  const verifierMembre = (noeud) => {
    const objet = noeud.firstChild;
    const propriete = noeud.lastChild;
    if (propriete.name !== 'PropertyName') return; // mesures[0]
    const quoi = lire(noeud);
    if (objet.name !== 'VariableName') {
      problemes.push(`${quoi}: a member is asked only of a name`);
      return;
    }
    const type = env.get(lire(objet));
    if (!type?.membres) return;
    const membre = type.membres.find((m) => m.nom === lire(propriete));
    if (!membre) problemes.push(`${quoi} does not exist`);
    else if (type.genre === 'classe' && membre.genre !== 'constante') {
      problemes.push(`${quoi} is asked of an object, not of the class`);
    } else verifierUsage(noeud, quoi, membre);
    vus.add(quoi);
  };

  let erreur = false;
  arbre.iterate({
    enter: (ref) => {
      const noeud = ref.node;
      if (ref.type.isError) erreur = true;
      if (ref.name === 'ImportStatement') {
        problemes.push('import: use the field "imports"');
        return false;
      }
      if (ref.name === 'MemberExpression') verifierMembre(noeud);
      if (ref.name === 'CallExpression') {
        const recus = lireArgumentsAppel(noeud.lastChild, lire);
        for (const p of recus.problemes) problemes.push(`${lire(noeud.firstChild)}: ${p}`);
      }
      if (ref.name === 'VariableName' && !estArgumentNomme(noeud)) {
        if (estDefini(noeud)) definis.add(lire(noeud));
        else lus.push(noeud);
      }
      return true;
    },
  });
  if (erreur) return { problemes: ['syntax error in the extract'], vus, erreur };

  if (/^\s/.test(extrait)) problemes.push('the extract starts with a space or an empty line');
  for (const nom of definis) {
    if (env.has(nom) || reserves.has(nom) || PREDEFINIS.has(nom)) {
      problemes.push(`${nom} is redefined: it has another use`);
    }
  }
  const inconnus = new Set();
  for (const noeud of lus) {
    const nom = lire(noeud);
    const type = env.get(nom);
    if (type) {
      vus.add(nom);
      verifierUsage(noeud, nom, type);
      const place = ['MemberExpression', 'CallExpression', 'ArgList'];
      if (type.membres && !place.includes(noeud.parent.name)) {
        problemes.push(`${nom} is given another name, or put in a value`);
      }
    } else if (!definis.has(nom) && !PREDEFINIS.has(nom)) inconnus.add(nom);
  }
  for (const nom of inconnus) problemes.push(`unknown name ${nom}`);
  return { problemes, vus };
}

// The problems of what we add to the types of the API, one sentence each: the sentences of
// the texts (PHRASES, src/reference/types.mjs) and what the modules of MicroPython give
// (MODULES, src/reference/python.mjs). A file made before the types says nothing of them.
export function controlerTypes({ phrases, resultats, api }) {
  const problemes = [];
  for (const [type, textes] of api.types ? Object.entries(phrases) : []) {
    const connu = typeNomme(api, type);
    if (!connu) problemes.push(`sentences of ${type}: no such type`);
    const codes = new Set(connu?.valeurs.map(([code]) => code));
    for (const texte of connu ? Object.keys(textes) : []) {
      if (!codes.has(`'${texte}'`)) problemes.push(`sentences of ${type}: no text '${texte}'`);
    }
  }
  for (const [module, noms] of Object.entries(resultats)) {
    const connus = new Set(membres(api, module, null).map((m) => m.nom));
    for (const nom of Object.keys(noms)) {
      if (!connus.has(nom)) problemes.push(`types: ${module}.${nom} does not exist`);
    }
  }
  return problemes;
}

// The problems of the names of Python (NOMS_DE_PYTHON, src/reference/nomsDeLaCarte.mjs), one
// sentence each: python, in the API, gives those of the firmware. A file made before it says nothing.
export function controlerPython({ python }) {
  if (!python) return [];
  const attendus = [...NOMS_DE_PYTHON].filter((nom) => !DE_CHAQUE_OBJET.includes(nom));
  return [
    ...python.filter((nom) => !NOMS_DE_PYTHON.has(nom)).map((nom) => `${nom} is missing`),
    ...attendus.filter((nom) => !python.includes(nom)).map((nom) => `${nom}: not in the firmware`),
  ];
}

// The problems of the names that a module only has elsewhere (AILLEURS and REMPLACEMENTS,
// src/reference/nomsDeLaCarte.mjs), one sentence each. A module without all its names in the API
// says nothing.
export function controlerAilleurs(api) {
  const nomsDe = (module) => api.modules[module]?.noms;
  const venus = Object.entries(AILLEURS).flatMap(([module, noms]) =>
    Object.keys(noms)
      .filter((nom) => nomsDe(module)?.includes(nom))
      .map((nom) => `${module}.${nom} is on the board now`),
  );
  const partis = Object.entries(REMPLACEMENTS).flatMap(([cle, utiles]) =>
    utiles
      .filter((ecrit) => {
        const [module, nom] = ecrit.split('.');
        return nomsDe(module) && !nomsDe(module).includes(nom);
      })
      .map((ecrit) => `${cle}: ${ecrit} is not on the board`),
  );
  return [...venus, ...partis];
}

// The problems of the cards, one sentence each; [] when all is right. communes:
// PHRASES_COMMUNES; pages: Set of the known addresses of the wiki.
export function controlerReference({ fiches, communes, api, pages }) {
  const problemes = [];
  const connus = new Set(modules(api));
  const parId = new Map();
  const variables = new Set();
  const reserves = new Set();

  for (const fiche of fiches) {
    if (parId.has(fiche.id)) problemes.push(`${fiche.id}: identifier used twice`);
    parId.set(fiche.id, fiche);
    const { variable, classe } = fiche;
    if (!variable !== !classe) problemes.push(`${fiche.id}: a class goes with a variable`);
    if (variables.has(variable)) problemes.push(`${fiche.id}: variable ${variable} used twice`);
    if (variable) variables.add(variable);
    if (fiche.module && !classe) for (const f of fiche.fonctions) reserves.add(f.nom);
    for (const nom of [variable, classe]) if (nom) reserves.add(nom);
  }

  // A name of a module, in the form of env; null when it does not exist.
  const importer = (module, nom) => {
    const membre = membres(api, module, null).find((m) => m.nom === nom);
    if (!membre) return null;
    const { genre, parametres } = membre;
    const aMembres = genre === 'classe' || genre === 'objet';
    return { genre, parametres, membres: aMembres ? membres(api, module, nom) : null };
  };
  // Adds what a card brings to an extract: its class and its object.
  const ajouterObjet = (env, fiche) => {
    const classe = importer(fiche.module, fiche.classe);
    if (!classe) return;
    env.set(fiche.classe, classe);
    env.set(fiche.variable, { ...classe, genre: 'objet' });
  };

  const controlerFonction = (fiche, fonction, dire) => {
    const { nom, extrait, imports = [], objets = [] } = fonction;
    const env = new Map();
    if (fiche.classe) ajouterObjet(env, fiche);
    else if (fiche.module) {
      const type = importer(fiche.module, nom);
      if (type) env.set(nom, type);
    }
    const attendus = [];
    for (const { module, nom: importe } of imports) {
      const type = importer(module, importe);
      if (!type) dire(`${module}.${importe} does not exist`);
      else {
        env.set(importe, type);
        attendus.push(importe);
      }
    }
    for (const id of objets) {
      const autre = parId.get(id);
      if (!autre?.variable) dire(`no card ${id} with an object`);
      else {
        ajouterObjet(env, autre);
        attendus.push(autre.variable);
      }
    }
    const { problemes: trouves, vus, erreur } = controlerExtrait(extrait, env, reserves);
    trouves.forEach(dire);
    if (erreur) return;
    for (const attendu of attendus) if (!vus.has(attendu)) dire(`${attendu} is not used`);
    const prefixe = fiche.variable ? `${fiche.variable}.` : '';
    if (fiche.module && !vus.has(prefixe + nom)) dire(`the extract does not use ${prefixe}${nom}`);
  };

  for (const fiche of fiches) {
    const { id, module, classe, page } = fiche;
    if (page && !pages.has(page)) problemes.push(`${id}: unknown page ${page}`);
    const ou = [module, classe].filter(Boolean).join('.');
    if (module && !connus.has(module)) {
      problemes.push(`${id}: unknown module ${module}`);
      continue;
    }
    const type = classe ? importer(module, classe) : null;
    if (classe && type?.genre !== 'classe') {
      problemes.push(`${id}: unknown class ${ou}`);
      continue;
    }
    // The tab creates the object so, whatever the class.
    for (const p of type ? problemesAppel(type.parametres, { position: 0, nommes: [] }) : []) {
      problemes.push(`${id}: ${classe}(): ${p}`);
    }
    if (fiche.demarrage) {
      const env = new Map();
      ajouterObjet(env, fiche);
      for (const p of controlerExtrait(fiche.demarrage, env, reserves).problemes) {
        problemes.push(`${id}: ${fiche.demarrage}: ${p}`);
      }
    }
    const noms = module ? new Set(membres(api, module, classe).map((m) => m.nom)) : null;
    const vus = new Set();
    for (const fonction of fiche.fonctions) {
      const { nom } = fonction;
      const dire = (probleme) => problemes.push(`${id}.${nom}: ${probleme}`);
      if (vus.has(nom)) dire('described twice');
      else if (noms && !noms.has(nom)) dire(`does not exist in ${ou}`);
      else controlerFonction(fiche, fonction, dire);
      vus.add(nom);
    }
  }

  for (const [module, phrases] of Object.entries(communes)) {
    const classes = membres(api, module, null).filter((m) => m.genre === 'classe');
    const methodes = new Set(
      classes.flatMap((c) =>
        membres(api, module, c.nom)
          .filter((m) => m.genre === 'methode')
          .map((m) => m.nom),
      ),
    );
    for (const nom of Object.keys(phrases)) {
      if (!methodes.has(nom)) problemes.push(`common sentences of ${module}: no method ${nom}`);
    }
  }
  return problemes;
}
