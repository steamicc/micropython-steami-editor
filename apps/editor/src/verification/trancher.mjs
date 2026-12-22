// The mistake to show, once MicroPython has decided whether there is one.
//
// trancher(texte, candidate, compiler) -> null for a correct text, else { cause, detail, de, a,
//   ligne, ligneMoteur }. candidate: the cause that the checker gives (traduire.mjs), or null: it
//   sees nothing, is not sure, or is not there. ligneMoteur: the line of MicroPython, null when
//   it accepts the text. Without a cause, « autre » on its line.
import { lire } from './lecture.mjs';

const COURBE = /[“”„‟‘’‚‛«»]/;

const ligneDe = (texte, position) => texte.slice(0, position).split('\n').length;

// The one mistake that MicroPython may accept: such a quote is a letter for it.
function guillemetCourbe({ jetons, texteOuvert }) {
  // After a """ without its end, what is outside the strings is no longer known.
  const triple = texteOuvert?.guillemet.length === 3;
  const limite = triple ? jetons.find((j) => j.guillemet?.length === 3).de : Infinity;
  const mot = jetons.find((j) => j.sorte === 'mot' && j.de < limite && COURBE.test(j.texte));
  if (!mot) return null;
  const de = mot.de + mot.texte.search(COURBE);
  return { cause: 'guillemetCourbe', detail: mot.texte[de - mot.de], de, a: de + 1 };
}

// 'return' outside function, 'break'/'continue' outside loop: MicroPython says it all.
function horsDePlace({ message, ligne }, { jetons }) {
  const [, mots, lieu] = /^('\w+'(?:\/'\w+')*) outside (function|loop)$/.exec(message) ?? [];
  const mot = mots && jetons.find((j) => j.ligne === ligne && mots.includes(`'${j.texte}'`));
  if (!mot) return null;
  const cause = lieu === 'loop' ? 'horsBoucle' : 'horsFonction';
  return { cause, detail: mot.texte, de: mot.de, a: mot.a };
}

// The line of MicroPython, or the last one with something above it.
function ligneEntiere(texte, ligneMoteur) {
  const lignes = texte.split('\n').slice(0, ligneMoteur);
  while (lignes.length > 1 && !lignes.at(-1).trim()) lignes.pop();
  const derniere = lignes.pop();
  const debut = lignes.reduce((somme, l) => somme + l.length + 1, 0);
  const de = debut + derniere.search(/\S|$/);
  return { cause: 'autre', detail: null, de, a: debut + derniere.trimEnd().length };
}

// Tabs mixed with spaces may be right for MicroPython: they explain what it says of their line,
// or of the margins.
const explique = (candidate, refus) =>
  candidate?.detail !== 'tabulation' ||
  refus.type === 'IndentationError' ||
  refus.ligne === candidate.ligne;

export function trancher(texte, trouvee, compiler) {
  const refus = compiler(texte);
  const lecture = lire(texte);
  const courbe = guillemetCourbe(lecture);
  if (!refus && !courbe) return null;
  const candidate = refus && explique(trouvee, refus) ? trouvee : null;
  const { cause, detail, de, a } =
    courbe ?? candidate ?? horsDePlace(refus, lecture) ?? ligneEntiere(texte, refus.ligne);
  return { cause, detail, de, a, ligne: ligneDe(texte, de), ligneMoteur: refus?.ligne ?? null };
}
