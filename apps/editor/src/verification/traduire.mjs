// What Pyright says of a program, in our terms: the mistake of writing to show, with its cause
// (fr.mjs, verification), and the names that nothing gives. Pure.
//
// traduire(texte, erreurs, fichier) -> { ecriture, noms }. erreurs: see analyser() of
//   pyright.mjs; fichier: the name of the file.
// ecriture: { cause, detail, de, a, ligne }, or null. de, a: the place of the cause, equal for
//   a missing sign; ligne: the line of de; detail: the sign or the word at fault, 'tabulation'
//   for tabs mixed with spaces, or null. One mistake at a time, the first one of the text; null
//   also when no sentence is sure: a wrong explanation is worse than a general one.
// noms: [{ nom, de, a, genre }], in the order of the text. genre: 'nom'; 'membre' after a dot;
//   'import' for one that a module does not have. The last two are still to be confirmed by the
//   help (reference/aideDuMembre.mjs).
import { lire } from './lecture.mjs';
import { nomsPermis } from './nomsPermis.mjs';

const FERMETURES = ['expectedCloseParen', 'expectedCloseBracket', 'expectedCloseBrace'];
// The word at fault is the place of the error.
const MOT_FAUTIF = {
  tryWithoutExcept: 'trySeul',
  returnOutsideFunction: 'horsFonction',
  yieldOutsideFunction: 'horsFonction',
  awaitNotInAsync: 'horsFonction',
  breakOutsideLoop: 'horsBoucle',
  continueOutsideLoop: 'horsBoucle',
};
const CONDITIONS = /^(if|elif|while)$/;
const SUITE = /^(else|elif|except|finally)$/;
const AVANT_UNE_SUITE = /^(if|elif|else|for|while|try|except|finally)$/;
const TABULATION = 'inconsistentTabs';
// Not memberSet: led.compteur = 3 is right, the object takes it.
const GENRES = {
  symbolIsUndefined: 'nom',
  memberAccess: 'membre',
  moduleUnknownMember: 'membre',
  importSymbolUnknown: 'import',
};

const ligneDe = (texte, position) => texte.slice(0, position).split('\n').length;
const finDeLigne = (texte, position) => {
  const fin = texte.indexOf('\n', position);
  return fin < 0 ? texte.length : fin;
};
const margeDeLigne = (texte, position) => {
  const de = texte.lastIndexOf('\n', position - 1) + 1;
  return { de, a: de + /^[ \t]*/.exec(texte.slice(de))[0].length };
};

// The block that a header waits for: the next line, to be shifted, or its colon when no line
// can be, or when there is only a comment there.
function blocAttendu(texte, { instructions }, de) {
  const rang = instructions.findIndex((i) => i.jetons[0].de >= de);
  const entete = instructions.at(rang < 0 ? -1 : rang - 1);
  const suite = instructions[rang];
  const points = entete?.jetons.at(-1);
  if (points?.texte !== ':') return null;
  const dessous = texte.slice(finDeLigne(texte, points.a), suite?.debut ?? texte.length);
  const commente = [...dessous.matchAll(/\n([ \t]*)#/g)].some(
    ([, marge]) => marge.length > entete.marge.length,
  );
  if (!commente && suite?.colonne === entete.colonne && !SUITE.test(suite.jetons[0].texte)) {
    const [mot] = suite.jetons;
    return { cause: 'blocVide', detail: null, de: mot.de, a: mot.a };
  }
  const detail = commente ? 'commentaire' : null;
  return { cause: 'blocVideFin', detail, de: points.de, a: points.a };
}

// An else that follows an else, a line between a try and its except: the word is not alone.
function motSeul({ instructions }, de) {
  const rang = instructions.findIndex((i) => i.jetons[0].de === de);
  if (rang < 0) return false;
  const dessus = instructions
    .slice(0, rang)
    .findLast((i) => i.colonne <= instructions[rang].colonne);
  return !AVANT_UNE_SUITE.test(dessus?.jetons[0].texte);
}
function tryCoupe({ instructions }, de, erreurs) {
  const { colonne } = instructions.find((i) => i.jetons.some((j) => j.de === de)) ?? {};
  return instructions.some(
    (i) =>
      i.colonne === colonne &&
      /^(except|finally)$/.test(i.jetons[0].texte) &&
      erreurs.some((e) => e.de === i.jetons[0].de),
  );
}

const instructionDe = ({ instructions }, position) =>
  instructions.find((i) => i.jetons.some((j) => j.de <= position && position < j.a));

function sansGuillemet(texte, { de: debut, guillemet }) {
  const de = texte.indexOf(guillemet, debut); // after its f
  const a = finDeLigne(texte, de);
  // f"{t": the quote is there, a brace is missing.
  if (de > debut && texte.slice(de + guillemet.length, a).includes(guillemet)) return null;
  return { cause: 'guillemet', detail: guillemet, de, a };
}

// if (x = 3): the bracket is closed, and is not the one of a call.
function egalEntreParentheses(lecture, position) {
  const { jetons } = instructionDe(lecture, position) ?? {};
  if (!CONDITIONS.test(jetons?.[0].texte)) return null;
  const rang = jetons.findIndex((j) => j.de === position);
  const signe = jetons.find((j) => j.texte === '=' && j.dans?.de === position);
  if (!signe || !/^(if|elif|while|and|or|not|\()$/.test(jetons[rang - 1].texte)) return null;
  return { cause: 'egal', detail: null, de: signe.de, a: signe.a };
}

// { cause, detail, de, a } for this error, or null when no sentence is sure. erreurs: all of
// them.
function causeDe(texte, lecture, { code, de, a }, erreurs) {
  const signe = texte[de] ?? '';
  if (code === 'expectedColon') {
    if (signe === '=') {
      // Not def f(x) = 2, nor x => 3, written for x >= 3.
      const [premier] = instructionDe(lecture, de)?.jetons ?? [];
      const compare = CONDITIONS.test(premier?.texte) && !/[<>!]/.test(texte[de + 1] ?? '');
      return compare ? { cause: 'egal', detail: null, de, a: de + 1 } : null;
    }
    if (!/^\s*(#.*)?$/.test(texte.slice(de, finDeLigne(texte, de)))) return null;
    const dernier = lecture.jetons.findLast((j) => j.a <= de);
    if (!dernier || dernier.texte === ':') return null;
    return { cause: 'deuxPoints', detail: null, de: dernier.a, a: dernier.a };
  }
  if (FERMETURES.includes(code)) {
    // A string without its end takes the bracket with it.
    const texteCoupe = instructionDe(lecture, de)?.jetons.find((j) => j.ouvert && j.de > de);
    if (texteCoupe) return sansGuillemet(texte, texteCoupe);
    // The margins tell the row of a table from the table. All closed: a comma is missing, ...
    const { ouverts } = lecture;
    const jamais = ouverts.find((o) => o.de === de) ?? ouverts[0];
    if (!jamais) return egalEntreParentheses(lecture, de);
    return { cause: 'ouvert', detail: jamais.texte, de: jamais.de, a: jamais.a };
  }
  if (lecture.enTrop.some((j) => j.de === de))
    return { cause: 'fermeEnTrop', detail: signe, de, a: de + 1 };
  if (/[sS]tringUnterminated$/.test(code)) {
    const jeton = lecture.jetons.find((j) => j.de <= de && de < j.a && j.ouvert);
    return jeton ? sansGuillemet(texte, jeton) : null;
  }
  if (code === 'expectedIndentedBlock') return blocAttendu(texte, lecture, de);
  if (code === 'unexpectedIndent' && lecture.enTrop.length === 0)
    return { cause: 'tropDecale', detail: null, ...margeDeLigne(texte, de) };
  if (code === 'inconsistentIndent' || code === TABULATION)
    return { cause: 'decalageInconnu', detail: null, ...margeDeLigne(texte, de) };
  const [mot] = /^\w*/.exec(texte.slice(de, a));
  const lieu = { de, a: de + mot.length };
  if (code === 'expectedExpr' && SUITE.test(mot) && motSeul(lecture, de))
    return { cause: 'orphelin', detail: mot, ...lieu };
  if (code === 'tryWithoutExcept') {
    const vide = erreurs.find((e) => e.code === 'expectedIndentedBlock');
    if (vide && lecture.instructions.at(-1).jetons[0].de === de)
      return blocAttendu(texte, lecture, vide.de);
    return tryCoupe(lecture, de, erreurs) ? null : { cause: 'trySeul', detail: null, ...lieu };
  }
  return code in MOT_FAUTIF ? { cause: MOT_FAUTIF[code], detail: mot, ...lieu } : null;
}

function ecritureDe(texte, erreurs) {
  if (erreurs.length === 0) return null;
  const lecture = lire(texte);
  const triees = erreurs.toSorted((x, y) => x.de - y.de);
  const numero = ({ de }) => ligneDe(texte, de);
  // Mixed tabs may be right for MicroPython: they come after any other error, but explain
  // one on their line.
  const tabulations = triees.filter((e) => e.code === TABULATION);
  const autres = triees.filter((e) => e.code !== TABULATION);
  const premiere = autres[0] ?? tabulations[0];
  if (tabulations.some((e) => numero(e) === numero(premiere)))
    return { cause: 'decalageInconnu', detail: 'tabulation', ...margeDeLigne(texte, premiere.de) };
  // The next ones of the line may say it better; those below only follow from it.
  for (const erreur of autres.filter((e) => numero(e) === numero(premiere))) {
    const cause = causeDe(texte, lecture, erreur, erreurs);
    if (cause) return cause;
  }
  return null;
}

// Pyright reads the types in the comments, « # type: int »; MicroPython does not.
function horsDesCommentaires(texte, erreurs) {
  if (!texte.includes('#')) return erreurs;
  const { jetons } = lire(texte);
  return erreurs.filter(({ de }) => {
    if (de === finDeLigne(texte, de)) return true; // a colon missing before the comment
    const debut = texte.lastIndexOf('\n', de - 1) + 1;
    const avant = jetons.findLast((j) => j.de <= de);
    return !texte.slice(Math.max(debut, avant?.a ?? 0), de).includes('#');
  });
}

export function traduire(texte, recues, fichier) {
  const erreurs = recues.length > 0 ? horsDesCommentaires(texte, recues) : recues;
  const ecriture = ecritureDe(
    texte,
    erreurs.filter(({ regle }) => regle === null),
  );
  const inconnus = erreurs
    .filter(({ regle, code }) => regle !== null && code in GENRES)
    // A variable may hold more than what Pyright sees: this name is right for something else.
    .filter(({ code, existe }) => !(existe && GENRES[code] === 'membre'))
    .map(({ code, valeurs, de, a }) => ({ nom: valeurs[0], de, a, genre: GENRES[code] }))
    .sort((x, y) => x.de - y.de);
  return {
    ecriture: ecriture && { ...ecriture, ligne: ligneDe(texte, ecriture.de) },
    noms: nomsPermis(texte, inconnus, fichier),
  };
}
