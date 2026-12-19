// What « Insérer » changes in a program: the line of a card at the cursor, and before it
// the import and the object that it needs. Pure: no editor, no DOM, no API file.
//
// preparerInsertion(texte, curseur, fiche, fonction, { fichiers, colonne })
//   -> { changements, curseur, nombre, ajouts, deplacee, colonne } | { refus }
//   fiche, fonction: an entry of phrases.mjs. fichiers: the files of the project, which
//     may hide a module. colonne: the one of the last insertion, when the cursor has not
//     moved since: otherwise two insertions in turn would go one in the if of the other.
//   changements: [{ from, to?, insert }], in the order of the text, for CodeMirror.
//   curseur: in the new text, at the end of the line.
//   nombre: of the lines of the card; ajouts: what else was added: { type: 'import', nom } | { type: 'ligne', code }.
//   deplacee: why the line is further than the cursor: 'besoin' (what it needs is below),
//     'instruction' (the cursor is inside a statement), or null.
//   refus: the reason, a sentence.
import { pythonLanguage } from '@codemirror/lang-python';
import { TEXTES } from '../textes/fr.mjs';
import { finEnsemble, largeur, lireLignes } from './lignes.mjs';
import { FICHES } from './phrases.mjs';
import { analyserTexte, nomDans } from './portee.mjs';

// What the cards name, in the format of the API file: enough to know what the variables
// of the program are.
const API = { modules: {} };
function moduleApi(nom) {
  API.modules[nom] ??= { classes: {}, instances: {}, fonctions: {}, constantes: [] };
  return API.modules[nom];
}
for (const { module, classe, fonctions } of FICHES) {
  if (classe) {
    moduleApi(module).classes[classe] = { init: [], methodes: {}, proprietes: [], constantes: [] };
  }
  for (const f of fonctions) {
    if (module && !classe) moduleApi(module).fonctions[f.nom] = [];
    for (const i of f.imports ?? []) moduleApi(i.module).fonctions[i.nom] = [];
  }
}

const refuser = (phrase) => ({ refus: phrase });
const estImport = (ligne) => ligne.noeud?.name === 'ImportStatement';
const estBoucle = ({ mot, noeud }) =>
  ['while', 'for'].includes(mot) || (mot === 'async' && noeud.name === 'ForStatement');
const estFonction = ({ noeud }) => noeud?.name === 'FunctionDefinition';
const fonctionDe = (parents) => parents.findLast(estFonction) ?? null;

function noeuds(arbre, garde) {
  const liste = [];
  arbre.iterate({
    enter: ({ node }) => {
      if (garde(node)) liste.push(node);
    },
  });
  return liste;
}

const nombreErreurs = (arbre) => noeuds(arbre, (n) => n.type.isError).length;

const estNom = (n) =>
  n.name === 'VariableName' && !(n.parent.name === 'ArgList' && n.nextSibling?.name === 'AssignOp');

// ---- The program.

function lireProgramme(texte) {
  const analyse = analyserTexte(texte);
  const lignes = lireLignes(analyse);
  const textes = texte.split('\n');
  const debuts = [0];
  for (const ligne of textes) debuts.push(debuts.at(-1) + ligne.length + 1);
  return {
    analyse,
    lignes, // of Python
    textes, // of the text
    debuts,
    erreurs: nombreErreurs(analyse.arbre),
    noms: new Set(noeuds(analyse.arbre, (n) => n.name === 'VariableName').map(analyse.lire)),
    ligneA: (position) => {
      const n = analyse.texte.slice(0, position).split('\n').length - 1;
      return lignes.find((l) => l.de <= n && n <= l.a) ?? null;
    },
    vide: (n) => n < textes.length && textes[n].trim() === '',
    // One more level.
    unite: () => {
      for (const { retrait, parents } of lignes) {
        const dehors = parents.at(-1)?.retrait;
        if (dehors !== undefined && retrait.length > dehors.length) {
          return retrait.slice(dehors.length);
        }
      }
      return '    ';
    },
  };
}

// ---- The place: between two lines of text. { n: the line goes before the line n, or
// takes its place (vide); retrait; parents: the blocks that it is in }.

// The place at this line, at the allowed column that is the closest to the asked one.
function placeA(programme, n, vide, colonne) {
  const { lignes } = programme;
  const iSuivante = lignes.findIndex((l) => l.de >= n);
  const suivante = lignes[iSuivante] ?? null;
  const precedente = lignes[(iSuivante < 0 ? lignes.length : iSuivante) - 1] ?? null;
  if (!precedente) return { n, vide, retrait: suivante?.retrait ?? '', parents: [] };
  const apres = suivante ? largeur(suivante.retrait) : 0;

  if (precedente.ouvre) {
    const corps = apres > largeur(precedente.retrait);
    const retrait = corps ? suivante.retrait : precedente.retrait + programme.unite();
    return { n, vide, retrait, parents: [...precedente.parents, precedente] };
  }
  // The blocks that can go on here, from the inside.
  const niveaux = [precedente, ...precedente.parents.toReversed()].map((l) => l.retrait);
  const fermee = suivante?.suite && colonne <= apres;
  if (fermee || precedente.decorateur) {
    // Between if and else, or under a decorator: after the whole statement.
    const fin = lignes[finEnsemble(lignes, fermee ? iSuivante : iSuivante - 1)];
    const place = placeA(programme, fin.a + 1, false, fermee ? apres : colonne);
    return { ...place, deplacee: 'instruction' };
  }
  const permis = niveaux.filter((r) =>
    suivante?.suite ? largeur(r) > apres : largeur(r) >= apres,
  );
  const retrait =
    permis.find((r) => largeur(r) <= colonne) ?? permis.at(-1) ?? suivante?.retrait ?? '';
  const parents = precedente.parents.filter((p) => largeur(p.retrait) < largeur(retrait));
  return { n, vide, retrait, parents };
}

function placeDuCurseur(programme, curseur, colonneVoulue) {
  const { lignes, textes, debuts } = programme;
  const n = debuts.findLastIndex((d) => d <= curseur && d <= debuts.at(-2));
  const i = lignes.findIndex((l) => l.de <= n && n <= l.a);
  const colonneTexte = largeur(textes[n].match(/^\s*/)[0]);
  if (i < 0) {
    const vide = programme.vide(n);
    return placeA(programme, vide ? n : n + 1, vide, colonneVoulue ?? colonneTexte);
  }
  let ligne = lignes[i];
  // Not before the text that describes the function.
  if (/^(def|class|async)$/.test(ligne.mot) && ligne.ouvre && lignes[i + 1]?.description) {
    ligne = lignes[i + 1];
  }
  const colonne = colonneVoulue ?? largeur(ligne.retrait);
  const place = placeA(programme, ligne.a + 1, false, colonne);
  return lignes[i].a > n ? { deplacee: 'instruction', ...place } : place;
}

// ---- The top of the program: its imports and its first objects, up to the first loop or
// function. What is added goes there.

const estCreation = ({ noeud }, lire) => {
  const valeur = noeud?.name === 'AssignStatement' ? noeud.lastChild : null;
  return valeur?.name === 'CallExpression' && /(^|\.)[A-Z]\w*$/.test(lire(valeur.firstChild));
};

function lireHaut({ analyse, lignes, textes, vide }) {
  const imports = [];
  let description = null;
  let derniere = null; // the last import or object
  const creees = new Set();
  for (let i = 0; i < lignes.length; i += 1) {
    const ligne = lignes[i];
    if (ligne.parents.length > 0 || ligne.suite) continue;
    if (ligne.ouvre || ligne.compacte || ligne.decorateur) {
      // try: import... except ImportError: is still the top.
      const bloc = lignes.slice(i + 1, finEnsemble(lignes, i) + 1);
      if (!/^(try|if)$/.test(ligne.mot) || !bloc.some(estImport)) break;
      if (bloc.some(estImport)) derniere = bloc.at(-1);
      continue;
    }
    if (i === 0 && ligne.description) description = ligne;
    if (estImport(ligne)) {
      imports.push(ligne);
      derniere = ligne;
    } else if (estCreation(ligne, analyse.lire)) {
      creees.add(analyse.lire(ligne.noeud.firstChild));
      derniere = ligne;
    } else if (ligne.noeud && estDemarrage(ligne, creees, analyse.lire)) derniere = ligne;
  }
  // Without an import: under what describes the program.
  let debut = 0;
  while (textes[debut]?.trimStart().startsWith('#')) debut += 1;
  if (description) debut = Math.max(debut, description.a + 1);
  const dernierImport = imports.at(-1);
  return {
    imports,
    // Where an import goes, then an object.
    lieuImport: dernierImport ? dernierImport.a + 1 : debut,
    lieuObjet: derniere ? derniere.a + 1 : debut,
    // Whether the line above is an object: the next one goes right under it.
    apresObjet: Boolean(derniere) && !estImport(derniere) && derniere.parents.length === 0,
    auDebut: !dernierImport && debut > 0 && !vide(debut - 1),
  };
}

const estDemarrage = ({ noeud }, noms, lire) =>
  noeud?.name === 'ExpressionStatement' &&
  [...noms].some((nom) => lire(noeud).startsWith(`${nom}.begin(`));

// ---- The names.

// The scopes of the names read at a place, from the inside.
function porteesA({ analyse }, parents) {
  const entetes = parents.filter(({ noeud }) =>
    ['FunctionDefinition', 'ClassDefinition'].includes(noeud?.name),
  );
  const portees = [analyse.portees];
  for (const { noeud } of entetes) {
    const dedans = portees[0].dedans.find((p) => p.de === noeud.from);
    if (dedans) portees.unshift(dedans);
  }
  return portees.filter((p, i) => p.genre !== 'classe' || i === 0);
}

const memeValeur = (v, besoin) =>
  Boolean(v) &&
  v.genre === besoin.genre &&
  v.module === besoin.module &&
  (besoin.genre === 'membre'
    ? v.nom === besoin.nom && v.classe === null
    : v.classe === besoin.classe);

// What the names of an extract are, besides those that it gives.
function besoinsDe(fiche, { nom, imports = [], objets = [] }) {
  const besoins = new Map();
  const objet = (f) => {
    besoins.set(f.variable, { genre: 'objet', module: f.module, classe: f.classe, fiche: f });
    besoins.set(f.classe, { genre: 'classe', module: f.module, classe: f.classe, nom: f.classe });
  };
  for (const id of objets) objet(FICHES.find((f) => f.id === id));
  for (const i of imports) besoins.set(i.nom, { genre: 'membre', module: i.module, nom: i.nom });
  if (fiche.classe) objet(fiche);
  else if (fiche.module) besoins.set(nom, { genre: 'membre', module: fiche.module, nom });
  return besoins;
}

function lireExtrait(extrait) {
  const arbre = pythonLanguage.parser.parse(extrait);
  const lire = (n) => extrait.slice(n.from, n.to);
  const noms = noeuds(arbre, estNom).map((n) => ({ de: n.from, a: n.to, nom: lire(n) }));
  const portees = [analyserTexte(extrait).portees];
  for (const p of portees) portees.push(...p.dedans);
  const tous = portees.flatMap((p) => [...p.liaisons.keys()]);
  // donnes: what the program keeps after it; siens: the parameters of its functions too.
  return { noms, donnes: new Set(portees[0].liaisons.keys()), siens: new Set(tous) };
}

// Names in the place of others, found in the tree: not in a text, nor in color=.
function renommer(extrait, noms, remplacements) {
  let sortie = '';
  let fait = 0;
  for (const { de, a, nom } of noms) {
    sortie += extrait.slice(fait, de) + (remplacements.get(nom) ?? nom);
    fait = a;
  }
  return sortie + extrait.slice(fait);
}

// ---- The line.

// tours = 0, while True: and its content: in a loop of the program, the content alone,
// and what is above it before this loop.
function contenuDeBoucle(code) {
  const lignes = code.split('\n');
  const tete = lignes.indexOf('while True:');
  if (tete < 0) return null;
  const fin = lignes.findIndex((l, i) => i > tete && l !== '' && !l.startsWith(' '));
  return {
    avant: lignes.slice(0, tete),
    contenu: lignes.slice(tete + 1, fin < 0 ? undefined : fin).map((l) => l.slice(4)),
  };
}

const indenter = (lignes, retrait, unite) =>
  lignes.map((ligne) => {
    if (ligne === '') return '';
    const niveaux = ligne.match(/^ */)[0].length / 4;
    return retrait + unite.repeat(niveaux) + ligne.trimStart();
  });

export function preparerInsertion(
  texte,
  curseur,
  fiche,
  fonction,
  { fichiers = [], colonne = null } = {},
) {
  const programme = lireProgramme(texte);
  const { analyse, lignes, textes } = programme;
  const { portees: racine } = analyse;
  const extrait = lireExtrait(fonction.extrait);
  const besoins = besoinsDe(fiche, fonction);
  const haut = lireHaut(programme);
  let place = placeDuCurseur(programme, curseur, colonne);

  const modulesVoulus = [...besoins.values()].map((b) => b.module);
  const cache = fichiers.find((f) => modulesVoulus.some((m) => f.toLowerCase() === `${m}.py`));
  if (cache) return refuser(TEXTES.referenceRefus.fichier(cache));

  // ---- Where a name given by the program can be used.

  // Whether the line reaches this block: 'oui', 'apres' (once below it), or null when it
  // may not have run, or in another function.
  function acces(ligne) {
    if (!ligne || ligne.compacte || ligne.ouvre) return null;
    if (!ligne.parents.every((p) => place.parents.includes(p))) return null;
    if (fonctionDe(ligne.parents) !== fonctionDe(place.parents)) return 'oui';
    return ligne.a < place.n ? 'oui' : 'apres';
  }
  const accesHaut = (ligne) =>
    ligne && ligne.parents.length === 0 && !ligne.compacte && ligne.a < haut.lieuObjet
      ? 'oui'
      : null;

  const nouveaux = new Map(); // name -> what it is
  let sousHaut = false; // the line needs something added at the top

  // The names of the program with this value, as the code to write.
  function* connus(besoin, portees, ordre) {
    const vus = new Set();
    for (const portee of portees) {
      for (const nom of nomsDe(portee, besoin)) {
        const trouve = vus.has(nom) ? null : nomDans(API, portee, nom);
        if (!trouve) continue;
        vus.add(nom);
        const suite = memeValeur(trouve.valeur, besoin)
          ? ''
          : besoin.genre !== 'objet' &&
              trouve.valeur?.genre === 'module' &&
              trouve.valeur.module === besoin.module
            ? `.${besoin.nom}`
            : null;
        if (suite === null) continue;
        for (const position of trouve.positions) {
          const ligne = programme.ligneA(position);
          const quand = ordre(ligne);
          if (quand) yield { code: nom + suite, quand, ligne };
        }
      }
    }
  }
  // Its usual name first.
  const nomsDe = (portee, besoin) => {
    const prefere = besoin.fiche?.variable ?? besoin.nom;
    return [prefere, ...[...portee.liaisons.keys()].filter((n) => n !== prefere)];
  };
  const meilleur = (candidats) => {
    const liste = [...candidats];
    return liste.find((c) => c.quand === 'oui') ?? liste[0] ?? null;
  };

  // ---- Free names.

  const etoileInconnue = [racine, ...porteesA(programme, place.parents)].some((p) =>
    p.etoiles.some((e) => !Object.hasOwn(API.modules, e.module)),
  );
  // voulu: what the name may already be.
  function pris(nom, voulu) {
    if (nouveaux.has(nom)) return true;
    if (etoileInconnue && programme.noms.has(nom)) return true;
    const portees = porteesA(programme, place.parents);
    if (portees.some((p) => p !== racine && p.liaisons.has(nom))) return true;
    const dehors = nomDans(API, racine, nom);
    return Boolean(dehors) && !(voulu && memeValeur(dehors.valeur, voulu));
  }
  function autre(nom) {
    let n = 2;
    while (programme.noms.has(`${nom}_${n}`) || nouveaux.has(`${nom}_${n}`)) n += 1;
    return `${nom}_${n}`;
  }
  const libre = (nom, voulu) => (pris(nom, voulu) ? autre(nom) : nom);

  // ---- What is added at the top.

  const imports = new Map(); // module -> ['Distance as D']
  const creations = [];
  const ajouts = [];
  function importer(besoin) {
    const nom = libre(besoin.nom, besoin);
    nouveaux.set(nom, besoin);
    if (!imports.has(besoin.module)) imports.set(besoin.module, []);
    imports.get(besoin.module).push(nom === besoin.nom ? nom : `${besoin.nom} as ${nom}`);
    ajouts.push({ type: 'import', nom: besoin.nom });
    return nom;
  }
  const dejaImporte = (besoin) =>
    [...nouveaux].find(([, b]) => b.genre === besoin.genre && memeValeur(b, besoin))?.[0];

  function creer(besoin) {
    const classe = { ...besoin, genre: 'classe', nom: besoin.classe };
    const code =
      dejaImporte(classe) ??
      meilleur(connus(classe, [racine], accesHaut))?.code ??
      importer(classe);
    const nom = libre(besoin.fiche.variable, besoin);
    nouveaux.set(nom, besoin);
    const suites = [`${nom} = ${code}()`];
    const { demarrage, variable } = besoin.fiche;
    if (demarrage) {
      suites.push(renommer(demarrage, lireExtrait(demarrage).noms, new Map([[variable, nom]])));
    }
    creations.push(...suites);
    for (const ligne of suites) ajouts.push({ type: 'ligne', code: ligne });
    return nom;
  }

  // ---- The names of the extract.

  const remplacements = new Map();
  const portees = porteesA(programme, place.parents);
  const lus = new Set(extrait.noms.map((n) => n.nom));
  for (const nom of lus) {
    if (extrait.siens.has(nom) || besoins.has(nom)) continue;
    if (portees.some((p) => nomDans(API, p, nom))) {
      return refuser(TEXTES.referenceRefus.nom(nom));
    }
  }
  let plusBas = null; // the line of the program that gives something used, below the cursor
  for (const [nom, besoin] of besoins) {
    if (!lus.has(nom)) continue;
    const connu = dejaImporte(besoin) ?? meilleur(connus(besoin, portees, acces));
    if (typeof connu === 'string') remplacements.set(nom, connu);
    else if (connu) {
      remplacements.set(nom, connu.code);
      if (connu.quand === 'apres' && connu.ligne.a > (plusBas?.a ?? -1)) plusBas = connu.ligne;
    } else {
      remplacements.set(nom, besoin.genre === 'objet' ? creer(besoin) : importer(besoin));
      sousHaut = true;
    }
  }

  // ---- Below what it needs.

  const dansFonction = Boolean(fonctionDe(place.parents));
  const base = { vide: false, retrait: '', parents: [], deplacee: 'besoin', auHaut: true };
  if (!dansFonction && sousHaut && place.n < haut.lieuObjet) place = { ...base, n: haut.lieuObjet };
  if (plusBas && plusBas.a >= place.n) {
    if (plusBas.parents.length === 0 && plusBas.a < haut.lieuObjet) {
      place = { ...base, n: haut.lieuObjet };
    } else {
      const { retrait, parents } = plusBas;
      place = { ...base, auHaut: false, n: plusBas.a + 1, retrait, parents };
    }
  }

  // ---- The names that the extract gives. The scopes do not change when the line moves:
  // only a line outside of a function moves to the top.

  const [ici] = porteesA(programme, place.parents);
  const { noms: nomsIci, objets: objetsIci } = emplois(analyse, ici);
  for (const nom of extrait.donnes) {
    const sien = nomDans(API, ici, nom);
    const garde = sien
      ? objetsIci.has(nom) || sien.valeur !== null || donneParImport(programme, sien)
      : dansFonction && nomsIci.has(nom);
    if (garde || nouveaux.has(nom)) {
      const nouveau = autre(nom);
      nouveaux.set(nouveau, { genre: 'donne' });
      remplacements.set(nom, nouveau);
    }
  }

  // ---- The text.

  const unite = programme.unite();
  const code = renommer(fonction.extrait, extrait.noms, remplacements);
  const dernierCadre = place.parents.findLastIndex((p) => estFonction(p) || p.mot === 'class');
  const boucle = place.parents.slice(dernierCadre + 1).findLast(estBoucle);
  const reduit = boucle ? contenuDeBoucle(code) : null;
  const corps = indenter(reduit?.contenu ?? code.split('\n'), place.retrait, unite);

  const avant = new Map(); // line of text -> the lines that go before it
  const poser = (n, nouvelles) => avant.set(n, [...(avant.get(n) ?? []), ...nouvelles]);
  const changements = [];
  let importsPoses = false;
  for (const [module, noms] of imports) {
    const ligne = haut.imports.findLast((l) => peutRecevoir(l, module, analyse.lire));
    if (ligne) changements.push(...completerImport(programme, ligne, noms));
    else {
      if (!importsPoses && haut.auDebut) poser(haut.lieuImport, ['']);
      poser(haut.lieuImport, [`from ${module} import ${noms.join(', ')}`]);
      importsPoses = true;
    }
  }
  // An empty line between the imports, the objects and the rest.
  const { lieuImport, lieuObjet, apresObjet } = haut;
  const remplacee = place.vide ? place.n : -1;
  const objets = [...creations];
  if (place.auHaut) objets.push(...(creations.length > 0 ? [''] : []), ...corps);
  if (objets.length > 0) {
    const dejaVide = programme.vide(lieuObjet) && lieuObjet !== remplacee && lieuObjet > 0;
    // Not under an empty line that the line of the card comes before.
    const devant = !place.auHaut && place.n === lieuObjet;
    const sousVide = !apresObjet && dejaVide && !devant && lieuObjet + 1 < textes.length;
    if (!apresObjet && !sousVide && (lieuObjet > 0 || importsPoses)) objets.unshift('');
    const n = sousVide ? lieuObjet + 1 : lieuObjet;
    if (!place.auHaut && place.n === n) objets.push('');
    const colle = !apresObjet && n < textes.length && !programme.vide(n) && objets.at(-1) !== '';
    poser(n, colle ? [...objets, ''] : objets);
  } else if (importsPoses) {
    if (lieuImport === place.n || (!programme.vide(lieuImport) && !suitUnImport(lieuImport))) {
      poser(lieuImport, ['']);
    }
  }
  function suitUnImport(n) {
    return lignes.some((l) => l.de === n && estImport(l));
  }
  if (reduit && reduit.avant.length > 0) {
    poser(boucle.de, indenter(reduit.avant, boucle.retrait, unite));
    for (const ligne of reduit.avant) ajouts.push({ type: 'ligne', code: ligne });
  }
  if (!place.auHaut && !place.vide) poser(place.n, corps);

  const { debuts } = programme;
  for (const [n, nouvelles] of avant) {
    const bloc = nouvelles.join('\n');
    if (n >= textes.length) changements.push({ from: texte.length, insert: `\n${bloc}`, n });
    else changements.push({ from: debuts[n], insert: `${bloc}\n`, n });
  }
  if (place.vide) {
    const from = debuts[place.n];
    changements.push({
      from,
      to: from + textes[place.n].length,
      insert: corps.join('\n'),
      n: place.n + 0.5,
    });
  }
  changements.sort((x, y) => x.from - y.from || (x.n ?? 0) - (y.n ?? 0));

  // The end of the line in the new text: it is the last thing written in its change.
  const fin = corps.join('\n');
  let decalage = 0;
  let arrivee = null;
  for (const { from, to = from, insert, n } of changements) {
    const sienne = place.vide
      ? n === place.n + 0.5
      : n !== undefined && insert.includes(fin) && contientPlace(n);
    if (sienne) arrivee = from + decalage + insert.lastIndexOf(fin) + fin.length;
    decalage += insert.length - (to - from);
  }
  function contientPlace(n) {
    return place.auHaut ? n === lieuObjet || n === lieuObjet + 1 : n === place.n;
  }
  for (const c of changements) delete c.n;

  if (!estJuste(programme, texte, changements, arrivee, fin.length, place.retrait.length)) {
    return refuser(
      programme.erreurs > 0 ? TEXTES.referenceRefus.erreur : TEXTES.referenceRefus.endroit,
    );
  }
  return {
    changements,
    curseur: arrivee,
    nombre: corps.length,
    ajouts,
    deplacee: place.deplacee ?? null,
    colonne: largeur(place.retrait),
  };
}

// The names written in a function, and those that are used as an object or a function:
// x.read(), x().
function emplois(analyse, portee) {
  const dedans = noeuds(analyse.arbre, (n) => estNom(n) && portee.de <= n.from && n.to <= portee.a);
  const appeles = dedans.filter(
    ({ parent, from }) =>
      ['MemberExpression', 'CallExpression'].includes(parent.name) &&
      parent.firstChild.from === from,
  );
  // mesures[0] is a MemberExpression too.
  const objets = appeles.filter(
    ({ parent }) => parent.name === 'CallExpression' || parent.getChild('PropertyName'),
  );
  return {
    noms: new Set(dedans.map(analyse.lire)),
    objets: new Set(objets.map(analyse.lire)),
  };
}

const donneParImport = (programme, { positions }) =>
  positions.some((p) => estImport(programme.ligneA(p) ?? {}));

// ---- The imports.

function peutRecevoir({ noeud }, module, lire) {
  if (noeud.firstChild.name !== 'from' || noeud.getChild('*')) return false;
  const source = lire(noeud).match(/^from\s+([\w.]+)\s+import\b/)?.[1];
  return source === module && !noeudsErreur(noeud);
}
const noeudsErreur = (noeud) => {
  for (let n = noeud.firstChild; n; n = n.nextSibling) if (n.type.isError) return true;
  return false;
};

function completerImport({ analyse, debuts, textes }, { noeud }, noms) {
  const enfants = [];
  for (let n = noeud.firstChild; n; n = n.nextSibling) enfants.push(n);
  const iDernier = enfants.findLastIndex((n) => n.name === 'VariableName');
  const dernier = analyse.depuis(enfants[iDernier].to);
  const virgule = enfants[iDernier + 1]?.name === ',';
  const fermante = enfants.at(-1).name === ')' ? analyse.depuis(enfants.at(-1).from) : null;
  const ligne = debuts.findLastIndex((d) => d <= dernier);
  const finLigne = debuts[ligne] + textes[ligne].length;
  // The closing parenthesis on a line of its own: one line for each name.
  if (fermante !== null && fermante > finLigne) {
    const retrait = textes[ligne].match(/^\s*/)[0];
    const nouvelles = noms.map((nom) => `\n${retrait}${nom}`).join(',');
    const seule = { from: finLigne, insert: nouvelles + (virgule ? ',' : '') };
    return virgule ? [seule] : [{ from: dernier, insert: ',' }, seule];
  }
  const apres = virgule ? analyse.depuis(enfants[iDernier + 1].to) : dernier;
  return [{ from: apres, insert: `${virgule ? '' : ','} ${noms.join(', ')}` }];
}

// ---- The last word: the new program is read again.

function estJuste({ erreurs }, texte, changements, curseur, longueur, retrait) {
  if (curseur === null) return false;
  let nouveau = '';
  let fait = 0;
  for (const { from, to = from, insert } of changements) {
    nouveau += texte.slice(fait, from) + insert;
    fait = to;
  }
  nouveau += texte.slice(fait);
  const { arbre, vers } = analyserTexte(nouveau);
  if (nombreErreurs(arbre) > erreurs) return false;
  // Not in a text, nor in the parentheses of something else.
  let noeud = arbre.resolveInner(vers(curseur - longueur + retrait), 1);
  const debut = noeud.from;
  while (noeud && !/(Statement|Definition|StatementGroup|Comment)$/.test(noeud.name)) {
    noeud = noeud.parent;
  }
  return noeud !== null && noeud.from === debut && debut === vers(curseur - longueur + retrait);
}
