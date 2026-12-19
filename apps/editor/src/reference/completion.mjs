// What the list of the completion offers. Pure: a state of the editor and the API
// file, no DOM.
//
// completer(api) -> a source for @codemirror/autocomplete. Each option has, besides
//   what CodeMirror reads:
//   phrase: French sentence | null,
//   appel: accepting it writes name(),
//   parametres: the cursor then goes between the parentheses,
//   nomme: it is a parameter, color=.
// insertion(etat, option, de, a) -> { changes, selection, ecrite }: what accepting writes in
//   place of the text typed, from de to a, and of the rest of the word.
//   ecrite: where the ) to type over is, in the new text, or null.
// dejaEcrit(etat, option) -> boolean: accepting would change nothing.
import { TEXTES } from '../textes/fr.mjs';
import { membres, modules } from './modele.mjs';
import { parametresANommer } from './parametres.mjs';
import { analyser, membreDecrit, portee, valeurDe } from './portee.mjs';

// The words of Python that this MicroPython knows and that a student may write: those
// that start a statement, and those that go on with one.
const MOTS_DEBUT =
  'break class continue def del elif else except finally for from global if import lambda not pass raise return try while with yield'.split(
    ' ',
  );
const MOTS_SUITE = 'and as else for from if in is lambda not or yield'.split(' ');
// Between brackets, nothing is imported, caught or named with as.
const MOTS_ENTRE_CROCHETS = MOTS_SUITE.filter((m) => m !== 'as' && m !== 'from');
const FONCTIONS =
  'abs all any bin bool bytearray bytes chr dict dir enumerate filter float getattr hasattr hex input int isinstance iter len list map max min next open ord pow print range reversed round set setattr sorted str sum super tuple type zip'.split(
    ' ',
  );
const VALEURS = ['True', 'False', 'None'];
const EXCEPTIONS =
  'Exception AttributeError ImportError IndexError KeyError KeyboardInterrupt NameError OSError RuntimeError TypeError ValueError ZeroDivisionError'.split(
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

// @name, except Name, class A(Name), x: Name.
function sansAppel(noeud) {
  const { parent, prevSibling: avant } = noeud;
  if (parent.name === 'Decorator' || avant?.name === 'except') return true;
  if (parent.name === 'ArgList' && parent.parent?.name === 'ClassDefinition') return true;
  for (let n = parent; n; n = n.parent) if (n.name === 'TypeDef') return true;
  return false;
}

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

const OUVRANTES = { '(': ')', '[': ']', '{': '}' };

function entreCrochets(noeud, place) {
  for (let n = noeud; n; n = n.parent) {
    for (const [ouvrante, fermante] of Object.entries(OUVRANTES)) {
      const debut = n.getChild(ouvrante);
      const fin = n.getChildren(fermante).at(-1);
      if (debut && debut.to <= place && (!fin || place <= fin.from)) return true;
    }
    if (n.name === 'Body') return false;
  }
  return false;
}

// avant: the line before the word; precedente: the line above.
function motsDe(noeud, place, avant, precedente) {
  if (entreCrochets(noeud, place)) return MOTS_ENTRE_CROCHETS;
  for (let n = noeud; n && n.name !== 'Body'; n = n.parent) {
    if (n.name === 'LambdaExpression' || n.name === 'TypeDef') return MOTS_SUITE;
  }
  const continuee = /^[^#]*\\$/.test(precedente);
  const debut = /([:;]|\basync)\s*$/.test(avant) || (avant.trim() === '' && !continuee);
  return debut ? MOTS_DEBUT : MOTS_SUITE;
}

function optionsNommees(etat, position, api) {
  return parametresANommer(etat, position, api).map((p, i) => {
    const defaut = p.texte.slice(p.nom.length + 1);
    return {
      ...simple(`${p.nom}=`, i, 4),
      phrase: TEXTES.codeParametreFacultatif(['None', '…'].includes(defaut) ? null : defaut),
      nomme: true,
    };
  });
}

// mots: the words of Python that are right here. exceptions: after except or raise.
// Elsewhere, x = val is not ValueError.
function nomsDuProgramme(etat, position, api, { seul, exceptions, mots }) {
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
    ...mots.map((m, i) => simple(m, i, 1)),
    ...VALEURS.map((m, i) => simple(m, i)),
    ...(exceptions ? EXCEPTIONS : []).map((m, i) => simple(m, i, 3)),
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
  const nommees = optionsNommees(etat, position, api);
  const suite = etat.sliceDoc(position, ligne.to);
  // title('a', co|=RED): only the name of a parameter is right.
  if (noeud.parent?.name === 'ArgList' && /^[\w\u00a1-\uffff]*\s*=(?!=)/.test(suite))
    return nommees;
  const avant = ligne.text.slice(0, position - mot.length - ligne.from);
  const precedente = ligne.number > 1 ? etat.doc.line(ligne.number - 1).text : '';
  const noms = nomsDuProgramme(etat, position, api, {
    seul: mot !== '' && sansAppel(noeud),
    exceptions: /(^|:)\s*(except|raise)\b/.test(avant),
    mots: motsDe(noeud, place, avant, precedente),
  });
  return [...nommees, ...noms];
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
  const { appel, parametres, nomme } = option;
  const ligne = etat.doc.lineAt(a);
  const suite = ligne.text.slice(a - ligne.from);
  // The rest of the word goes after a dot or when it belongs to this name, but stays
  // when the student writes just before it: pri|valeur.
  const fin = suite.match(/^[\w\u00a1-\uffff]*/)[0];
  const dejaEgal = nomme && /^\s*=(?!=)/.test(suite.slice(fin.length));
  const label = dejaEgal ? option.label.slice(0, -1) : option.label;
  const entier = (etat.sliceDoc(de, a) + fin).toLowerCase();
  const remplace =
    etat.sliceDoc(de - 1, de) === '.' || (de < a && label.toLowerCase().startsWith(entier));
  const reste = remplace ? fin.length : 0;
  const apres = suite.slice(reste);
  const ajoute = appel && !/^\s*\(/.test(apres);
  const vide = appel && apres.startsWith('()');
  const nom = de + label.length;
  let anchor = nom;
  if (ajoute || vide) anchor = nom + (parametres ? 1 : 2);
  return {
    changes: { from: de, to: a + reste, insert: ajoute ? `${label}()` : label },
    selection: { anchor },
    ecrite: ajoute && parametres ? anchor : null,
  };
}

export function dejaEcrit(etat, option) {
  const { head } = etat.selection.main;
  const mot = motAvant(etat, head);
  const { changes, selection } = insertion(etat, option, head - mot.length, head);
  return changes.insert === mot && changes.to === head && selection.anchor === head;
}
