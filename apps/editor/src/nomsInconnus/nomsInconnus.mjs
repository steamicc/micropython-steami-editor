// The unknown names of a program, those that nothing gives, and what to write instead: all that
// decides it is behind this module. Pure.
//
// creerNomsInconnus(lue) -> { duProgramme, deLErreur }. lue: api.json as it was read, that apiValide() takes.
// duProgramme(constats, { nom, contenu, fichiers }, { max }) -> [{ nom, de, a, aide, proposition,
//   objet }], in the order of the text, at most max: what the checker finds (constats.mjs, with
//   existe, see moteurDeVerification.mjs) and that is surely wrong. When in doubt, a name is known:
//   a correct program is never reported. nom, contenu: the file; fichiers: [{ nom, contenu }],
//   those of its project.
// deLErreur({ type, nom, ligne }, { fichier, fichiers }) -> { nom, de, a, ligne, aide,
//   proposition, objet }, or null when there is nothing to say of it: the name of an error of
//   the program, on this line of the file fichier. It has just failed there: no doubt is left, and
//   more is said than by duProgramme. The name twice on the line: the first one, when the advice is
//   the same for both, or null, as nobody knows which one failed.
// aide: what to do about the name, see conseilDuNom.mjs and conseilDuMembre.mjs; proposition: what
//   to write, or null; objet: what is before the dot, or the module of the import, or null.
//   For a name that a module only has elsewhere, aide 'ordinateur' or 'autreCarte': avant too, and
//   proposition is a key of the texts, see conseilDuMembre.mjs.
import { apiDuProjet } from '../reference/fichiers.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { analyserTexte } from '../reference/portee.mjs';
import { DE_NOMS } from '../verification/constats.mjs';
import { horsDesCommentaires } from '../verification/lecture.mjs';
import { autresFichiers } from './conseilDuMembre.mjs';
import { conseilDuNom } from './conseilDuNom.mjs';
import { nomsPermis } from './permis.mjs';
import { placesDuNom } from './place.mjs';

export { apiValide } from '../reference/modele.mjs';

// The name is not on the board: to know it is enough, without anything to write instead.
const SANS_DOUTE = ['absent', 'ordinateur', 'autreCarte'];

const memeConseil = (x, y) =>
  ['aide', 'objet', 'avant', 'proposition'].every((cle) => x?.[cle] === y?.[cle]);

// The errors that an unknown name gives. steami also raises an AttributeError for a name that it
// does not have, in an import: placesDuNom() sees it.
const GENRES = new Map([
  ['NameError', 'nom'],
  ['AttributeError', 'membre'],
  ['ImportError', 'import'],
]);

// The names that the checker does not know, and that the program may not explain.
function nomsAConfirmer(constats, nom, contenu) {
  const inconnus = constats
    .filter(({ sorte }) => DE_NOMS.includes(sorte))
    .map((c) => ({ nom: c.nom, de: c.de, a: c.a, genre: c.sorte, existe: c.existe }))
    .sort((x, y) => x.de - y.de);
  return nomsPermis(contenu, horsDesCommentaires(contenu, inconnus), nom);
}

export function creerNomsInconnus(lue) {
  const api = completerApi(lue);

  function duProgramme(constats, { nom, contenu, fichiers }, { max = Infinity } = {}) {
    const surs = [];
    const noms = nomsAConfirmer(constats, nom, contenu);
    if (noms.length === 0) return surs;
    const analyse = analyserTexte(contenu);
    const duProjet = apiDuProjet(api, fichiers, nom);
    const autres = autresFichiers(fichiers, nom);
    for (const trouve of noms) {
      if (surs.length >= max) break;
      const conseil = conseilDuNom(analyse, duProjet, trouve, { autres });
      const { de, a, genre, existe } = trouve;
      // A variable may hold more than what the checker sees: this name is right for something else.
      // Not after a module.
      if (existe && genre === 'membre' && !SANS_DOUTE.includes(conseil?.aide)) continue;
      if (conseil) surs.push({ nom: trouve.nom, de, a, objet: null, ...conseil });
    }
    return surs;
  }

  function deLErreur({ type, nom, ligne }, { fichier, fichiers }) {
    const ouvert = fichiers.find((f) => f.nom === fichier);
    if (!ouvert || !nom || !GENRES.has(type)) return null;
    const analyse = analyserTexte(ouvert.contenu);
    const places = placesDuNom(analyse, nom, GENRES.get(type), ligne);
    if (places.length === 0) return null;
    const duProjet = apiDuProjet(api, fichiers, fichier);
    const [conseil, ...suivants] = places.map((place) =>
      conseilDuNom(analyse, duProjet, place, { sure: true }),
    );
    if (suivants.some((autre) => !memeConseil(autre, conseil))) return null;
    if (!conseil?.proposition && !SANS_DOUTE.includes(conseil?.aide)) return null;
    const [{ de, a }] = places;
    return { nom, de, a, ligne, objet: null, ...conseil };
  }

  return { duProgramme, deLErreur };
}
