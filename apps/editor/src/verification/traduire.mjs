// What Pyright says of a program, in our terms: the mistake of writing to show, with its cause
// (fr.mjs, verification), and the names that nothing gives. Pure.
//
// traduire(texte, erreurs, fichier) -> { ecriture, noms }. erreurs: see analyser() of
//   pyright.mjs; fichier: the name of the file.
// ecriture: { cause, detail, de, a, ligne }, or null. de, a: the place of the cause, equal for
//   a missing sign; ligne: the line of de; detail: the sign or the word at fault, 'tabulation'
//   for tabs mixed with spaces, or null. One mistake at a time, the first one of the text; null
//   also when no sentence is sure: a wrong explanation is worse than a general one.
// noms: [{ nom, de, a }], in the order of the text.
import { lire } from './lecture.mjs';
import { nomsPermis } from './nomsPermis.mjs';

const COURBE = /[“”„‟‘’‚‛«»]/;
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
const SUITE = /^(else|elif|except|finally)$/;
const AVANT_UNE_SUITE = /^(if|elif|else|for|while|try|except|finally)$/;
const TABULATION = 'inconsistentTabs';
const NOM_INCONNU = 'reportUndefinedVariable';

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
  const dessus = instructions
    .slice(0, rang)
    .findLast((i) => i.colonne <= instructions[rang].colonne);
  return rang >= 0 && !AVANT_UNE_SUITE.test(dessus?.jetons[0].texte);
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

function sansGuillemet(texte, { de: debut, guillemet }) {
  const de = texte.indexOf(guillemet, debut); // after its f
  return { cause: 'guillemet', detail: guillemet, de, a: finDeLigne(texte, de) };
}

// if (x = 3): the bracket is closed, and is not the one of a call.
function egalEntreParentheses({ instructions }, position) {
  const { jetons } = instructions.find((i) => i.jetons.some((j) => j.de === position)) ?? {};
  if (!/^(if|elif|while)$/.test(jetons?.[0].texte)) return null;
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
    if (signe === '=') return { cause: 'egal', detail: null, de, a: de + 1 };
    if (!/^\s*(#.*)?$/.test(texte.slice(de, finDeLigne(texte, de)))) return null;
    const dernier = lecture.jetons.findLast((j) => j.a <= de);
    if (!dernier || dernier.texte === ':') return null;
    return { cause: 'deuxPoints', detail: null, de: dernier.a, a: dernier.a };
  }
  if (FERMETURES.includes(code)) {
    // A string without its end takes the bracket with it.
    const texteCoupe = lecture.jetons.find((j) => j.ouvert && j.de > de);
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
  // Below a """ that never ends, it may be in a string.
  const courbe =
    lecture.texteOuvert?.guillemet.length !== 3 &&
    erreurs.find(({ de }) => COURBE.test(texte[de] ?? ''));
  if (courbe) {
    const { de } = courbe;
    return { cause: 'guillemetCourbe', detail: texte[de], de, a: de + 1 };
  }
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

export function traduire(texte, erreurs, fichier) {
  const ecriture = ecritureDe(
    texte,
    erreurs.filter(({ regle }) => regle === null),
  );
  const inconnus = erreurs
    .filter(({ regle }) => regle === NOM_INCONNU)
    .map(({ valeurs, de, a }) => ({ nom: valeurs[0], de, a }));
  return {
    ecriture: ecriture && { ...ecriture, ligne: ligneDe(texte, ecriture.de) },
    noms: nomsPermis(texte, inconnus, fichier),
  };
}
