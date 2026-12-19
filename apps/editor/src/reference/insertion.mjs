// What « Insérer » changes in a program: the line of a card at the cursor, and before it
// the import and the object that it needs. Pure: no editor, no DOM, no API file.
//
// preparerInsertion(texte, curseur, fiche, fonction, { fichiers, colonne, jamaisPlace })
//   -> { changements, curseur, nombre, ajouts, deplacee, mot, colonne } | { refus }
//   fiche, fonction: an entry of phrases.mjs. fichiers: the files of the project, which
//     may hide a module. colonne: the one of the last insertion, when the cursor has not
//     moved since: otherwise two insertions in turn would go one in the if of the other.
//     jamaisPlace: the cursor is at the start because nobody has placed it.
//   changements: [{ from, to?, insert }], in the order of the text, for CodeMirror.
//   curseur: in the new text, at the end of the line.
//   nombre: of the lines of the card; ajouts: what else was added:
//     { type: 'import', nom } | { type: 'ligne', code }.
//   deplacee: why the line is not at the cursor: 'besoin' (what it needs is below), what
//     place.mjs gives, with its mot, or null.
//   refus: the reason, a sentence.
// changementsImport(texte, position, { module, nom }) -> [{ from, to?, insert }] | null: the
//   import alone, above the statement at this position, for the completion (completion.mjs).
//   null when it has no safe place.
import { pythonLanguage } from '@codemirror/lang-python';
import { TEXTES } from '../textes/fr.mjs';
import { finEnsemble, largeur } from './lignes.mjs';
import { FICHES } from './phrases.mjs';
import { estPerdue, placeDuCurseur, placeSansCurseur } from './place.mjs';
import { analyserTexte, nomDans, valeurDe } from './portee.mjs';
import {
  API,
  estBoucle,
  estDefinition,
  estFonction,
  estImport,
  lireProgramme,
  noeuds,
} from './programme.mjs';

const refuser = (phrase) => ({ refus: phrase });
const fonctionDe = (parents) => parents.findLast(estFonction) ?? null;

const estNom = (n) =>
  n.name === 'VariableName' && !(n.parent.name === 'ArgList' && n.nextSibling?.name === 'AssignOp');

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
      // Not one inside a function, which runs later.
      const importe = bloc.some((l) => estImport(l) && !l.parents.some(estFonction));
      if (!/^(try|if)$/.test(ligne.mot) || !importe) break;
      derniere = bloc.at(-1);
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
    debut,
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
  const entetes = parents.filter(estDefinition);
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
  const noms = noeuds(arbre.topNode, estNom).map((n) => ({ de: n.from, a: n.to, nom: lire(n) }));
  const portees = [analyserTexte(extrait).portees];
  for (const p of portees) portees.push(...p.dedans);
  const tous = portees.flatMap((p) => [...p.liaisons.keys()]);
  // donnes: what the program keeps after it; siens: the parameters of its functions too.
  return { arbre, lire, noms, donnes: new Set(portees[0].liaisons.keys()), siens: new Set(tous) };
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

// Of an extract that repeats without end, what goes in a loop of the program.
const SANS_FIN = 'while True:\n';
const contenuDeBoucle = (code) =>
  code.startsWith(SANS_FIN) ? code.slice(SANS_FIN.length).replace(/^ {4}/gm, '') : code;

const indenter = (lignes, retrait, unite) =>
  lignes.map((ligne) => {
    if (ligne === '') return '';
    const niveaux = ligne.match(/^ */)[0].length / 4;
    return retrait + unite.repeat(niveaux) + ligne.trimStart();
  });

// A program being written can be anything: never an exception for the student.
export function preparerInsertion(...demande) {
  try {
    return preparer(...demande);
  } catch {
    return refuser(TEXTES.referenceRefus.erreur);
  }
}

function preparer(
  texte,
  curseur,
  fiche,
  fonction,
  { fichiers = [], colonne = null, jamaisPlace = false } = {},
) {
  const programme = lireProgramme(texte);
  const { analyse, lignes, textes } = programme;
  const { portees: racine } = analyse;
  const impossible = () =>
    refuser(programme.erreurs > 0 ? TEXTES.referenceRefus.erreur : TEXTES.referenceRefus.endroit);
  const extrait = lireExtrait(fonction.extrait);
  const besoins = besoinsDe(fiche, fonction);
  const haut = lireHaut(programme);
  const objetDessine =
    [...besoins.values()].find((b) => b.genre === 'objet' && b.fiche.affichage)?.fiche ?? null;
  let place = jamaisPlace
    ? placeSansCurseur(programme, objetDessine)
    : placeDuCurseur(programme, curseur, colonne, objetDessine);
  if (!place) return impossible();

  const modulesVoulus = [...besoins.values()].map((b) => b.module);
  const cache = fichiers.find((f) => modulesVoulus.some((m) => f.toLowerCase() === `${m}.py`));
  if (cache) return refuser(TEXTES.referenceRefus.fichier(cache));

  // ---- Where a name given by the program can be used.

  // Whether the line reaches this block: 'oui', 'apres' (once below it), or null when it
  // may not have run, or in another function.
  function acces(ligne) {
    if (!ligne || ligne.compacte || ligne.ouvre || estPerdue(programme, ligne)) return null;
    if (!ligne.parents.every((p) => place.parents.includes(p))) return null;
    if (fonctionDe(ligne.parents) !== fonctionDe(place.parents)) {
      const cadre = place.parents.find((p) => estDefinition(p) && !ligne.parents.includes(p));
      return appeleeAvant(analyse, cadre.noeud, ligne.noeud) ? null : 'oui';
    }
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

  const imports = []; // { module, noms: ['Distance as D'], avant: a line of text or null }
  const creations = [];
  let tot = null; // { n, code }: an object that goes before one of the program
  const ajouts = [];
  function importer(besoin, avant = null) {
    const nom = libre(besoin.nom, besoin);
    nouveaux.set(nom, besoin);
    let groupe = imports.find((i) => i.module === besoin.module && i.avant === avant);
    if (!groupe) imports.push((groupe = { module: besoin.module, noms: [], avant }));
    groupe.noms.push(nom === besoin.nom ? nom : `${besoin.nom} as ${nom}`);
    ajouts.push({ type: 'import', nom: besoin.nom });
    return nom;
  }
  const dejaImporte = (besoin) =>
    [...nouveaux].find(([, b]) => b.genre === besoin.genre && memeValeur(b, besoin))?.[0];

  function creer(besoin) {
    const classe = { ...besoin, genre: 'classe', nom: besoin.classe };
    const connue = meilleur(connus(classe, [racine], accesHaut));
    let avant = premierDe(programme, haut, besoin.fiche.avant ?? []);
    // Not above its own import.
    if (avant !== null && connue && connue.ligne.a >= avant) avant = null;
    const code = dejaImporte(classe) ?? connue?.code ?? importer(classe, avant);
    const nom = libre(besoin.fiche.variable, besoin);
    nouveaux.set(nom, besoin);
    const suites = [`${nom} = ${code}()`];
    const { demarrage, variable } = besoin.fiche;
    if (demarrage) {
      suites.push(renommer(demarrage, lireExtrait(demarrage).noms, new Map([[variable, nom]])));
    }
    if (avant === null) creations.push(...suites);
    else tot = { n: avant, code: suites };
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
  const seuil = Math.max(
    creations.length > 0 ? haut.lieuObjet : 0,
    tot?.n ?? 0,
    imports.length > 0 ? haut.lieuImport : 0,
  );
  const base = { vide: false, retrait: '', parents: [], deplacee: 'besoin', auHaut: true };
  // At the same line, what is added at the top would close the block of the place.
  const audessus = place.n < seuil || (place.n === seuil && place.parents.length > 0);
  if (!dansFonction && sousHaut && audessus) place = { ...base, n: haut.lieuObjet };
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
  const nomsIci = dansFonction ? nomsDans(analyse, ici) : new Set();
  const siennes = enoncesDe(extrait, remplacements);
  // Whether the program uses this name for something else than these same lines.
  function occupe(nom, base) {
    if (nouveaux.has(nom)) return true;
    const sien = nomDans(API, ici, nom);
    if (!sien) return nomsIci.has(nom) || (nom !== base && programme.noms.has(nom));
    return !sien.positions.every((p) => {
      const enonce = enonceA(analyse.arbre, analyse.lire, p);
      return siennes.get(base).some((motif) => motif(nom).test(enonce));
    });
  }
  for (const nom of extrait.donnes) {
    let choisi = nom;
    for (let n = 2; occupe(choisi, nom); n += 1) choisi = `${nom}_${n}`;
    nouveaux.set(choisi, { genre: 'donne' });
    if (choisi !== nom) remplacements.set(nom, choisi);
  }

  // ---- The text.

  const unite = programme.unite();
  const code = renommer(fonction.extrait, extrait.noms, remplacements);
  const dernierCadre = place.parents.findLastIndex((p) => estFonction(p) || p.mot === 'class');
  const enBoucle = place.parents.slice(dernierCadre + 1).some(estBoucle);
  const reduit = enBoucle ? contenuDeBoucle(code) : code;
  const corps = indenter(reduit.split('\n'), place.retrait, unite);

  const avant = new Map(); // line of text -> the lines that go before it
  const poser = (n, nouvelles) => avant.set(n, [...(avant.get(n) ?? []), ...nouvelles]);
  const changements = [];
  let importsPoses = false;
  for (const { module, noms, avant: limite } of imports) {
    const ligne = haut.imports.findLast(
      (l) => (limite === null || l.a < limite) && peutRecevoir(l, module, analyse.lire),
    );
    if (ligne) changements.push(...completerImport(programme, ligne, noms));
    else if (limite !== null && limite < haut.lieuImport) {
      poser(limite, [`from ${module} import ${noms.join(', ')}`]);
    } else {
      if (!importsPoses && haut.auDebut) poser(haut.lieuImport, ['']);
      poser(haut.lieuImport, [`from ${module} import ${noms.join(', ')}`]);
      importsPoses = true;
    }
  }
  if (tot) {
    const colle = avant.has(tot.n) || estSurImport(lignes, tot.n - 1);
    poser(tot.n, [...(colle ? [''] : []), ...tot.code]);
  }
  // An empty line between the imports, the objects and the rest.
  const { lieuImport, lieuObjet, apresObjet } = haut;
  const remplacee = place.vide ? place.n : -1;
  const objets = [...creations];
  if (place.auHaut) objets.push(...(creations.length > 0 ? [''] : []), ...corps);
  let lieuPose = null;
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
    lieuPose = n;
  }
  if (importsPoses && ![lieuPose, tot?.n].includes(lieuImport)) {
    if (
      lieuImport === place.n ||
      (!programme.vide(lieuImport) && !estSurImport(lignes, lieuImport))
    ) {
      poser(lieuImport, ['']);
    }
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

  if (!estJuste(programme, texte, changements, { arrivee, corps, place })) return impossible();
  return {
    changements,
    curseur: arrivee,
    nombre: corps.length,
    ajouts,
    deplacee: place.deplacee ?? null,
    mot: place.mot ?? null,
    colonne: largeur(place.retrait),
  };
}

// The names written in a function.
const nomsDans = ({ arbre, lire }, portee) =>
  new Set(
    noeuds(arbre.topNode, (n) => estNom(n) && portee.de <= n.from && n.to <= portee.a).map(lire),
  );

// The statement that gives a name at this position: the header of a block alone, the
// whole of a function. On one line, spaces aside.
const ENONCE = /^(Assign|Update|Import|Delete|For|With|Try|While|If)Statement$|^\w+Definition$/;
function noeudEnonce(arbre, position) {
  let noeud = arbre.resolveInner(position, 1);
  while (noeud.parent && !ENONCE.test(noeud.name)) noeud = noeud.parent;
  const corps = noeud.name.endsWith('Definition') ? null : noeud.getChild('Body');
  return { noeud, fin: corps?.from ?? noeud.to };
}
function enonceA(arbre, lire, position) {
  const { noeud, fin } = noeudEnonce(arbre, position);
  return plat(lire({ from: noeud.from, to: fin }));
}
const plat = (texte) => texte.trim().replace(/\s+/g, ' ');

// name given by the extract -> the statements that give it, as (name in the program) ->
// RegExp: the other names may have been changed too, when they were inserted.
function enoncesDe({ arbre, lire, donnes, noms }, remplacements) {
  const portee = analyserTexte(lire(arbre.topNode)).portees;
  const marques = new Map(remplacements);
  for (const nom of donnes) marques.set(nom, `<<${nom}>>`);
  const ecrit = (de, a) => {
    const dedans = noms.filter((n) => de <= n.de && n.a <= a);
    const decales = dedans.map((n) => ({ ...n, de: n.de - de, a: n.a - de }));
    return renommer(lire({ from: de, to: a }), decales, marques);
  };
  const enonces = new Map();
  for (const base of donnes) {
    // Only what is read again (a call) or defined again: a constant, an empty list may be
    // where a count or a list of the student starts.
    const liaisons = portee.liaisons.get(base).filter(({ position }) => {
      const { noeud, fin } = noeudEnonce(arbre, position);
      const appelle = (n) => n.name === 'CallExpression' && n.from < fin;
      return noeud.name.endsWith('Definition') || noeuds(noeud, appelle).length > 0;
    });
    const motifs = liaisons.map(({ position }) => {
      const texte = enonceA(arbre, (n) => ecrit(n.from, n.to), position);
      const echappe = texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return (nom) =>
        new RegExp(
          `^${echappe.replace(/<<(\w+)>>/g, (_, n) => (n === base ? nom : `${n}(_\\d+)?`))}$`,
        );
    });
    enonces.set(base, motifs);
  }
  return enonces;
}

// ---- What runs before what.

// Whether a function or a class (noeud) may run before this statement, of the block around
// it: its name is written above, or the one of a function that uses it.
function appeleeAvant({ arbre, lire }, noeud, enonce) {
  const nomDe = (n) => lire(n.getChild('VariableName') ?? n);
  let autour = enonce?.parent ?? arbre.topNode;
  while (autour.parent && !autour.name.endsWith('Definition')) autour = autour.parent;
  const usages = noeuds(autour, (n) => n.name === 'VariableName').map((n) => {
    // The function that the name is in, right inside of this block.
    let dans = null;
    for (let p = n.parent; p && p.from !== autour.from; p = p.parent) {
      if (p.name.endsWith('Definition')) dans = p;
    }
    return { nom: lire(n), de: n.from, dans };
  });
  const actifs = new Set([nomDe(noeud)]);
  for (const actif of actifs) {
    for (const { nom, de, dans } of usages) {
      if (nom !== actif) continue;
      if (!dans && de < enonce.from) return true;
      if (dans) actifs.add(nomDe(dans));
    }
  }
  return false;
}

// The line of text of the first statement that creates an object of these cards at the top
// of the program, with the comments above it; null without one.
function premierDe({ analyse, textes, ligneA }, haut, ids) {
  const classes = FICHES.filter((f) => ids.includes(f.id));
  if (classes.length === 0) return null;
  const creation = noeuds(analyse.arbre.topNode, (n) => n.name === 'CallExpression').find((n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (/^(FunctionDefinition|LambdaExpression)$/.test(p.name)) return false;
    }
    const valeur = valeurDe(analyse, API, n);
    return classes.some((f) => f.module === valeur?.module && f.classe === valeur.classe);
  });
  const ligne = creation && ligneA(creation.from);
  if (!ligne) return null;
  let n = ligneA((ligne.parents[0] ?? ligne).noeud?.from ?? creation.from).de;
  if (n >= haut.lieuObjet) return null;
  while (textes[n - 1]?.startsWith('#')) n -= 1;
  return n;
}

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

const estSurImport = (lignes, n) => lignes.some((l) => l.de <= n && n <= l.a && estImport(l));

export function changementsImport(...demande) {
  try {
    return importerSeul(...demande);
  } catch {
    return null;
  }
}

function importerSeul(texte, position, { module, nom }) {
  const programme = lireProgramme(texte);
  const { analyse, lignes, debuts } = programme;
  const ligne = programme.ligneA(analyse.vers(position));
  if (!ligne) return null;
  // Below the statement, or in its block, the import would come too late.
  const limite = (ligne.parents[0] ?? ligne).de;
  const haut = lireHaut(programme);
  const imports = haut.imports.filter((l) => l.a < limite);
  const existant = imports.findLast((l) => peutRecevoir(l, module, analyse.lire));
  let changements;
  if (existant) changements = completerImport(programme, existant, [nom]);
  else {
    const n = imports.length > 0 ? imports.at(-1).a + 1 : haut.debut;
    if (n > limite) return null;
    const nouvelles = [`from ${module} import ${nom}`];
    if (imports.length === 0 && n > 0 && !programme.vide(n - 1)) nouvelles.unshift('');
    if (!programme.vide(n) && !estSurImport(lignes, n)) nouvelles.push('');
    changements = [{ from: debuts[n], insert: `${nouvelles.join('\n')}\n` }];
  }
  const apres = lireProgramme(appliquer(texte, changements));
  const juste =
    apres.erreurs <= programme.erreurs &&
    apres.retraitsFaux <= programme.retraitsFaux &&
    nomDans(API, apres.analyse.portees, nom);
  return juste ? changements : null;
}

// ---- The last word: the new program is read again.

function appliquer(texte, changements) {
  let nouveau = '';
  let fait = 0;
  for (const { from, to = from, insert } of changements) {
    nouveau += texte.slice(fait, from) + insert;
    fait = to;
  }
  return nouveau + texte.slice(fait);
}

// The line is a statement of its block, with the indentation of Python, and the lines of
// the program keep theirs.
function estJuste(programme, texte, changements, { arrivee, corps, place }) {
  if (arrivee === null) return false;
  const apres = lireProgramme(appliquer(texte, changements));
  if (apres.erreurs > programme.erreurs || apres.retraitsFaux > programme.retraitsFaux) {
    return false;
  }
  // The line of text that a line of the program has become.
  const devenue = (n) => {
    const debut = programme.debuts[n];
    const ajoute = changements
      .filter((c) => c.from <= debut)
      .reduce((total, { from, to = from, insert }) => total + insert.length - (to - from), 0);
    return apres.debuts.indexOf(debut + ajoute);
  };
  const dansSesBlocs = (ligne, parents) =>
    Boolean(ligne) &&
    ligne.parents.length === parents.length &&
    ligne.parents.every((p, i) => p.de === devenue(parents[i].de));

  const derniere = apres.debuts.findLastIndex((d) => d <= arrivee && d <= apres.debuts.at(-2));
  const enonce = corps.findIndex((l) => !/^\s*#/.test(l));
  const premiere = derniere - corps.length + 1 + enonce;
  const ligne = apres.lignes.find((l) => l.de === premiere);
  if (!ligne?.noeud || ligne.retrait !== place.retrait) return false;
  if (!dansSesBlocs(ligne, place.parents)) return false;
  // With mistakes, what is below them may be read in another way.
  if (programme.erreurs > 0) return true;
  return programme.lignes.every((l) => {
    const de = devenue(l.de);
    return dansSesBlocs(
      apres.lignes.find((a) => a.de === de),
      l.parents,
    );
  });
}
