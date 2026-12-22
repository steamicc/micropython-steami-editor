// What the checker finds in a program, in terms of the student: the mistake of writing to show,
// with its cause (fr.mjs, verification), and the names that nothing gives. Pure.
//
// traduire(texte, constats, fichier) -> { ecriture, noms }. constats: see constats.mjs, with
//   existe (moteurDeVerification.mjs); fichier: the name of the file. A single finding is
//   enough, and its place is only where the checker stopped: the one to show is looked for here.
// ecriture: { cause, detail, de, a, ligne }, or null. de, a: the place of the cause, equal for
//   a missing sign; ligne: the line of de; detail: the sign or the word at fault, 'tabulation'
//   for tabs mixed with spaces, or null. One mistake at a time, the first one of the text; null
//   also when no sentence is sure: a wrong explanation is worse than a general one.
// noms: [{ nom, de, a, genre }], in the order of the text. genre: 'nom'; 'membre' after a dot;
//   'import' for one that a module does not have. The last two are still to be confirmed by the
//   help (reference/aideDuMembre.mjs).
import { DE_NOMS } from './constats.mjs';
import { aDeuxPoints, estEntete, motDe } from './entetes.mjs';
import { lire } from './lecture.mjs';
import { nomsPermis } from './nomsPermis.mjs';

const CONDITIONS = /^(if|elif|while)$/;
const SUITE = /^(else|elif|except|finally)$/;
const AVANT_UNE_SUITE = /^(if|elif|else|for|while|try|except|finally)$/;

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
// rang: the one of a try without except. A line between them?
function tryCoupe({ instructions }, rang) {
  const { colonne } = instructions[rang];
  const suite = instructions.slice(rang + 1);
  const fin = suite.findIndex((i) => i.colonne === colonne && motDe(i) === 'try');
  const alignees = (fin < 0 ? suite : suite.slice(0, fin)).filter((i) => i.colonne === colonne);
  return alignees.some((i) => /^(except|finally)$/.test(motDe(i)));
}

const instructionDe = ({ instructions }, position) =>
  instructions.find((i) => i.jetons.some((j) => j.de <= position && position < j.a));
// The same, or the last one above.
const instructionAvant = (lecture, position) =>
  instructionDe(lecture, position) ??
  lecture.instructions.findLast((i) => i.jetons[0].de <= position);

function sansGuillemet(texte, { de: debut, guillemet }) {
  const de = texte.indexOf(guillemet, debut); // after its f
  const a = finDeLigne(texte, de);
  // f"{t": the quote is there, a brace is missing.
  if (de > debut && texte.slice(de + guillemet.length, a).includes(guillemet)) return null;
  return { cause: 'guillemet', detail: guillemet, de, a };
}

// if (x = 3): the bracket is closed, and is not the one of a call.
function egalEntreParentheses(lecture, position) {
  const { jetons } = instructionAvant(lecture, position) ?? {};
  if (!CONDITIONS.test(jetons?.[0].texte)) return null;
  const signe = jetons.find((j) => {
    if (j.texte !== '=' || !j.dans) return false;
    const avant = jetons[jetons.indexOf(j.dans) - 1];
    return /^(if|elif|while|and|or|not|\()$/.test(avant?.texte);
  });
  return signe ? { cause: 'egal', detail: null, de: signe.de, a: signe.a } : null;
}

function signeOuvert(texte, lecture, de) {
  const { ouverts } = lecture;
  // The margins tell the row of a table from the table: the sign of the checker may be closed.
  const dernier = ouverts.findLast((o) => o.de <= de);
  const ici = dernier && instructionDe(lecture, dernier.de);
  const jamais =
    ouverts.find((o) => o.de === de) ?? ouverts.find((o) => ici?.jetons.includes(o)) ?? ouverts[0];
  // A string without its end takes the bracket with it.
  for (const place of [de, jamais?.de]) {
    if (place === undefined) continue;
    const coupe = instructionDe(lecture, place)?.jetons.find((j) => j.ouvert && j.de > place);
    if (coupe) return sansGuillemet(texte, coupe);
  }
  // All closed: a comma is missing, ...
  if (!jamais) return egalEntreParentheses(lecture, de);
  return { cause: 'ouvert', detail: jamais.texte, de: jamais.de, a: jamais.a };
}

const apresLeDernier = ({ a }) => ({ cause: 'deuxPoints', detail: null, de: a, a });
// A string or a bracket without its end takes the colon with it.
const resteOuvert = ({ ouverts }, { jetons }) =>
  jetons.some((j) => j.ouvert || ouverts.includes(j));
function deuxPoints(texte, lecture, de) {
  if (texte[de] === '=') {
    // Not def f(x) = 2, nor x => 3, written for x >= 3.
    const [premier] = instructionDe(lecture, de)?.jetons ?? [];
    const compare = CONDITIONS.test(premier?.texte) && !/[<>!]/.test(texte[de + 1] ?? '');
    return compare ? { cause: 'egal', detail: null, de, a: de + 1 } : null;
  }
  const { instructions, jetons } = lecture;
  // On the line below.
  const rang = instructions.findIndex((i) => i.jetons[0].de === de);
  const entete = instructions[rang - 1];
  if (rang > 0 && estEntete(entete) && !aDeuxPoints(entete)) {
    const egal = entete.jetons.some((j) => j.texte === '=');
    return egal || resteOuvert(lecture, entete) ? null : apresLeDernier(entete.jetons.at(-1));
  }
  if (!/^\s*(#.*)?$/.test(texte.slice(de, finDeLigne(texte, de)))) return null;
  const dernier = jetons.findLast((j) => j.a <= de);
  const ligne = instructions.find((i) => i.jetons.includes(dernier));
  if (!dernier || !estEntete(ligne) || aDeuxPoints(ligne)) return null;
  return apresLeDernier(dernier);
}

function trySeul(texte, lecture, de) {
  const { instructions } = lecture;
  const rang = instructions.findLastIndex((i) => i.jetons[0].de <= de && motDe(i) === 'try');
  if (rang < 0) return null;
  if (rang === instructions.length - 1) return blocAttendu(texte, lecture, texte.length);
  if (tryCoupe(lecture, rang)) return null;
  const [mot] = instructions[rang].jetons;
  return { cause: 'trySeul', detail: null, de: mot.de, a: mot.a };
}

const motA = (texte, de) => /^\w*/.exec(texte.slice(de))[0];
const marge = (cause) => (texte, lecture, de) => ({
  cause,
  detail: null,
  ...margeDeLigne(texte, de),
});
const motDehors = (cause, mots) => (texte, lecture, de) => {
  const mot = motA(texte, de);
  return mots.test(mot) ? { cause, detail: mot, de, a: de + mot.length } : null;
};

// kind of the finding -> its cause { cause, detail, de, a }, or null when no sentence is sure.
const CAUSES = {
  signeOuvert,
  deuxPoints,
  trySeul,
  texteSansFin(texte, { jetons }, de) {
    // The first one: a string cut by Enter has another one on the line below.
    const jeton = jetons.find((j) => j.ouvert && j.de <= de);
    return jeton ? sansGuillemet(texte, jeton) : null;
  },
  bloc: blocAttendu,
  decalageEnTrop: (texte, lecture, de) =>
    lecture.enTrop.length === 0 ? marge('tropDecale')(texte, lecture, de) : null,
  decalageSansBloc: marge('decalageInconnu'),
  tabulations: marge('decalageInconnu'),
  horsFonction: motDehors('horsFonction', /^(return|yield|await)$/),
  horsBoucle: motDehors('horsBoucle', /^(break|continue)$/),
  expression(texte, lecture, de) {
    const mot = motA(texte, de);
    if (!SUITE.test(mot) || !motSeul(lecture, de)) return null;
    return { cause: 'orphelin', detail: mot, de, a: de + mot.length };
  },
};

function causeDe(texte, lecture, { sorte, de }) {
  const chercheUnSigne = ['signeOuvert', 'deuxPoints'].includes(sorte);
  if (!chercheUnSigne && lecture.enTrop.some((j) => j.de === de))
    return { cause: 'fermeEnTrop', detail: texte[de], de, a: de + 1 };
  return Object.hasOwn(CAUSES, sorte) ? CAUSES[sorte](texte, lecture, de) : null;
}

function ecritureDe(texte, constats) {
  if (constats.length === 0) return null;
  const lecture = lire(texte);
  const tries = constats.toSorted((x, y) => x.de - y.de);
  const numero = ({ de }) => ligneDe(texte, de);
  // Mixed tabs may be right for MicroPython: they come after any other error, but explain
  // one on their line.
  const tabulations = tries.filter((e) => e.sorte === 'tabulations');
  const autres = tries.filter((e) => e.sorte !== 'tabulations');
  const premier = autres[0] ?? tabulations[0];
  if (tabulations.some((e) => numero(e) === numero(premier)))
    return { cause: 'decalageInconnu', detail: 'tabulation', ...margeDeLigne(texte, premier.de) };
  // The next ones of the line may say it better; those below only follow from it.
  for (const constat of autres.filter((e) => numero(e) === numero(premier))) {
    const cause = causeDe(texte, lecture, constat);
    if (cause) return cause;
  }
  return null;
}

// Some checkers read the types in the comments, « # type: int »; MicroPython does not.
function horsDesCommentaires(texte, constats) {
  if (!texte.includes('#')) return constats;
  const { jetons } = lire(texte);
  return constats.filter(({ de }) => {
    if (de === finDeLigne(texte, de)) return true; // a colon missing before the comment
    const debut = texte.lastIndexOf('\n', de - 1) + 1;
    const avant = jetons.findLast((j) => j.de <= de);
    return !texte.slice(Math.max(debut, avant?.a ?? 0), de).includes('#');
  });
}

export function traduire(texte, recus, fichier) {
  const constats = recus.length > 0 ? horsDesCommentaires(texte, recus) : recus;
  const estUnNom = ({ sorte }) => DE_NOMS.includes(sorte);
  const ecriture = ecritureDe(
    texte,
    constats.filter((c) => !estUnNom(c)),
  );
  const inconnus = constats
    .filter(estUnNom)
    // A variable may hold more than what the checker sees: this name is right for something else.
    .filter(({ sorte, existe }) => !(existe && sorte === 'membre'))
    .map(({ sorte, nom, de, a }) => ({ nom, de, a, genre: sorte }))
    .sort((x, y) => x.de - y.de);
  return {
    ecriture: ecriture && { ...ecriture, ligne: ligneDe(texte, ecriture.de) },
    noms: nomsPermis(texte, inconnus, fichier),
  };
}
