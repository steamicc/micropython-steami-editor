// What the list of the completion offers. Pure: a state of the editor and the API
// file, no DOM.
//
// completer(api) -> a source for @codemirror/autocomplete. Each option has, besides
//   what CodeMirror reads:
//   phrase: French sentence | null,
//   appel: accepting it writes name(),
//   parametres: the cursor then goes between the parentheses.
// insertion(etat, option, de, a) -> { changes, selection }: what accepting writes in
//   place of the text typed, from de to a.
// dejaEcrit(etat, option) -> boolean: accepting would write what is before the cursor.
import { membres, modules } from './modele.mjs';
import { analyser, membreDecrit, portee, valeurDe } from './portee.mjs';

// The words of Python that this MicroPython knows and that a student may write.
const MOTS =
  'and as break class continue def del elif else except finally for from global if import in is lambda not or pass raise return try while with yield'.split(
    ' ',
  );
const FONCTIONS =
  'abs all any bin bool bytearray bytes chr dict dir enumerate filter float getattr hasattr hex input int isinstance iter len list map max min next open ord pow print range reversed round set setattr sorted str sum super tuple type zip'.split(
    ' ',
  );
const VALEURS =
  'True False None Exception AttributeError ImportError IndexError KeyError KeyboardInterrupt NameError OSError RuntimeError TypeError ValueError ZeroDivisionError'.split(
    ' ',
  );

const MOT = /[\w\u00a1-\uffff]*$/;
const MOT_ENTIER = /^[\w\u00a1-\uffff]*$/;
const LETTRES_MIN = 2;

const ordre = (n) => String(n).padStart(4, '0');
const simple = (label, i, boost = 0) => ({
  label,
  boost,
  sortText: ordre(i),
  phrase: null,
  appel: false,
  parametres: false,
});

const estAppel = (genre) => ['classe', 'fonction', 'methode'].includes(genre);
// Only constants are read from a class: the methods are asked of an object.
const GENRES_OBJET = ['classe', 'objet', 'fonction', 'methode', 'propriete', 'constante'];
const GENRES_CLASSE = ['constante', 'propriete', 'methode'];

// seul: the name alone, where a call would be wrong.
function optionsDe(liste, { seul = false, genres = GENRES_OBJET } = {}) {
  return [...liste]
    .sort(
      (a, b) =>
        genres.indexOf(a.genre) - genres.indexOf(b.genre) || a.rang - b.rang || a.place - b.place,
    )
    .map((m, i) => ({
      ...simple(m.nom, i),
      phrase: m.phrase,
      appel: !seul && estAppel(m.genre),
      parametres: m.parametres.length > 0,
    }));
}

// In an import, from its first word: { modules } to choose one, { module, pris } for
// the names of a module, { mot: 'import' }, {} when there is nothing to offer, or null
// outside of an import.
function lireImport(texte) {
  const t = texte.replace(/\\\n|[\n(]/g, ' ');
  if (!/^(from|import)\s/.test(t)) return null;
  if (/\bas\s+\S*$/.test(t)) return {};
  if (/^from\s+\w*$/.test(t) || /^import\s+(.*,\s*)?\w*$/.test(t)) return { modules: true };
  if (/^from\s+\S+\s+[a-z]*$/.test(t)) return { mot: 'import' };
  const [, module, noms] = t.match(/^from\s+(\S+)\s+import\s(.*)$/) ?? [];
  if (!module || !/(^|,)\s*\w*$/.test(noms)) return {};
  return { module, pris: noms.split(',').map((n) => n.trim().split(/\s/)[0]) };
}

// Where the student gives a new name: def, class, for, as, a parameter.
function estNouveau(noeud) {
  const { parent, prevSibling: avant } = noeud;
  if (avant?.name === 'as') return true;
  switch (parent.name) {
    case 'FunctionDefinition':
    case 'ClassDefinition':
      return true;
    case 'ParamList':
      return avant?.name !== 'AssignOp';
    case 'ForStatement': {
      for (let n = avant; n; n = n.prevSibling) if (n.name === 'in') return false;
      return true;
    }
    default:
      return false;
  }
}

// @name, except Name, class A(Name).
const sansAppel = ({ parent, prevSibling: avant }) =>
  parent.name === 'Decorator' ||
  avant?.name === 'except' ||
  (parent.name === 'ArgList' && parent.parent?.name === 'ClassDefinition');

// In a string or a comment there is no code, but in the {…} of an f-string.
function horsDuCode(noeud) {
  for (let n = noeud; n; n = n.parent) {
    if (n.name === 'FormatReplacement') return false;
    if (['String', 'ContinuedString', 'FormatString', 'FormatSpec', 'Comment'].includes(n.name)) {
      return true;
    }
  }
  return false;
}

function nomsDuProgramme(etat, position, api, seul) {
  const options = [];
  for (const [nom, valeur] of portee(etat, position, api)) {
    const membre = membreDecrit(api, valeur);
    const sienne = valeur?.genre === 'sienne';
    options.push({
      ...simple(nom, options.length, 2),
      phrase: membre?.phrase ?? null,
      appel: !seul && (sienne || Boolean(membre && estAppel(membre.genre))),
      parametres: sienne ? valeur.parametres : Boolean(membre?.parametres.length),
    });
  }
  const pris = new Set(options.map((o) => o.label));
  const python = [
    ...MOTS.map((m, i) => simple(m, i, 1)),
    ...VALEURS.map((m, i) => simple(m, i)),
    ...FONCTIONS.map((m, i) => ({ ...simple(m, i), appel: !seul, parametres: true })),
  ];
  return [...options, ...python.filter((o) => !pris.has(o.label))];
}

// What can be written at this position, after `mot`, or null.
function optionsA(etat, position, mot, api, explicite) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const noeud = analyse.arbre.resolveInner(place, -1);
  if (horsDuCode(noeud)) return null;

  let importe = noeud;
  while (importe && importe.name !== 'ImportStatement') importe = importe.parent;
  const ligne = etat.doc.lineAt(position);
  const debut = importe ? analyse.depuis(importe.from) : ligne.from + ligne.text.search(/\S|$/);
  const demande = lireImport(etat.sliceDoc(Math.min(debut, position), position));
  if (demande) {
    if (demande.modules) return modules(api).map((m, i) => simple(m, i));
    if (demande.mot) return mot || explicite ? [simple(demande.mot, 0)] : null;
    const { module, pris = [] } = demande;
    if (!module) return null;
    const libres = membres(api, module, null).filter((m) => m.nom === mot || !pris.includes(m.nom));
    return optionsDe(libres, { seul: true });
  }

  const avantMot = etat.sliceDoc(Math.max(0, position - mot.length - 1), position - mot.length);
  if (avantMot === '.') {
    const acces = noeud.name === 'MemberExpression' ? noeud : noeud.parent;
    if (acces?.name !== 'MemberExpression') return null;
    const valeur = valeurDe(analyse, api, acces.firstChild);
    if (!valeur || !['module', 'classe', 'objet'].includes(valeur.genre)) return null;
    const { module, classe = null, genre } = valeur;
    return optionsDe(membres(api, module, classe), {
      genres: genre === 'classe' ? GENRES_CLASSE : GENRES_OBJET,
    });
  }

  if (/^\d/.test(mot) || (!explicite && mot.length < LETTRES_MIN)) return null;
  if (mot && (noeud.name !== 'VariableName' || estNouveau(noeud))) return null;
  return nomsDuProgramme(etat, position, api, mot !== '' && sansAppel(noeud));
}

function motAvant(etat, position) {
  const ligne = etat.doc.lineAt(position);
  return ligne.text.slice(0, position - ligne.from).match(MOT)[0];
}

export const completer = (api) => (contexte) => {
  const { state: etat, pos: position, explicit: explicite } = contexte;
  const mot = motAvant(etat, position);
  const options = optionsA(etat, position, mot, api, explicite);
  if (!options?.length) return null;
  return { from: position - mot.length, options, validFor: MOT_ENTIER };
};

export function insertion(etat, option, de, a) {
  const { label, appel, parametres } = option;
  const ligne = etat.doc.lineAt(a);
  const suite = ligne.text.slice(a - ligne.from);
  // The end of the same name, already there: re|ad().
  const [fin] = suite.match(/^[\w\u00a1-\uffff]*/);
  const reste = label.startsWith(etat.sliceDoc(de, a) + fin) ? fin.length : 0;
  const ecrit = appel && !/^\s*\(/.test(suite.slice(reste)) ? `${label}()` : label;
  const recul = ecrit !== label && parametres ? 1 : 0;
  return {
    changes: { from: de, to: a + reste, insert: ecrit },
    selection: { anchor: de + ecrit.length - recul },
  };
}

export function dejaEcrit(etat, option) {
  const { head } = etat.selection.main;
  const mot = motAvant(etat, head);
  return insertion(etat, option, head - mot.length, head).changes.insert === mot;
}
