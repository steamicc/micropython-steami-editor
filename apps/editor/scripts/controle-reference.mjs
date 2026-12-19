// Checks our cards (src/reference/phrases.mjs) against the API of the firmware:
// their modules, classes and functions exist, and their extracts parse, call
// what exists with parameters that fit, and use only names that they declare.
// The student's programs are never checked so: the API of the modules of
// MicroPython is not complete.
import { pythonLanguage } from '@codemirror/lang-python';
import { membres, modules } from '../src/reference/modele.mjs';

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

// The arguments of a call: the number of those by position, and the names.
function lireArgumentsAppel(liste, lire) {
  const groupes = [[]];
  for (const n of enfants(liste).slice(1, -1)) {
    if (n.name === ',') groupes.push([]);
    else groupes.at(-1).push(n);
  }
  const nommes = [];
  let position = 0;
  for (const groupe of groupes.filter((g) => g.length)) {
    if (groupe[1]?.name === 'AssignOp') nommes.push(lire(groupe[0]));
    else position += 1;
  }
  return { position, nommes };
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

  const verifierAppel = (noeud, quoi, parametres) => {
    const appel = noeud.parent;
    if (appel.name !== 'CallExpression' || appel.firstChild.from !== noeud.from) {
      problemes.push(`${quoi} without a call`);
      return;
    }
    const recus = lireArgumentsAppel(appel.lastChild, lire);
    for (const p of problemesAppel(parametres, recus)) problemes.push(`${quoi}: ${p}`);
  };

  const verifierMembre = (noeud) => {
    const objet = noeud.firstChild;
    const propriete = noeud.lastChild;
    const type = objet.name === 'VariableName' ? env.get(lire(objet)) : null;
    if (!type?.membres || propriete.name !== 'PropertyName') return;
    const quoi = lire(noeud);
    const membre = type.membres.find((m) => m.nom === lire(propriete));
    if (!membre) problemes.push(`${quoi} does not exist`);
    else if (type.genre === 'classe' && membre.genre !== 'constante') {
      problemes.push(`${quoi} is asked of an object, not of the class`);
    } else if (membre.genre === 'methode') verifierAppel(noeud, quoi, membre.parametres);
    else if (
      noeud.parent.name === 'CallExpression' &&
      noeud.parent.firstChild.from === noeud.from
    ) {
      problemes.push(`${quoi} is not a function`);
    }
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
      if (ref.name === 'VariableName' && !estArgumentNomme(noeud)) {
        if (estDefini(noeud)) definis.add(lire(noeud));
        else lus.push(noeud);
      }
      return true;
    },
  });
  if (erreur) return { problemes: ['syntax error in the extract'], vus, erreur };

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
      if (type.genre === 'fonction') verifierAppel(noeud, nom, type.parametres);
    } else if (!definis.has(nom) && !PREDEFINIS.has(nom)) inconnus.add(nom);
  }
  for (const nom of inconnus) problemes.push(`unknown name ${nom}`);
  return { problemes, vus };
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
