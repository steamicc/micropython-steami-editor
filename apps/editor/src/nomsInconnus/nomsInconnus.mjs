// The unknown names of a program, those that nothing gives, and what to write instead: all that
// decides it is behind this module. Pure.
//
// creerNomsInconnus(lue) -> { duProgramme }. lue: api.json as it was read, that apiValide() takes.
// duProgramme(constats, { nom, contenu, fichiers }, { max }) -> [{ nom, de, a, aide, proposition,
//   objet }], in the order of the text, at most max: what the checker finds (constats.mjs, with
//   existe, see moteurDeVerification.mjs) and that is surely wrong. When in doubt, a name is known:
//   a correct program is never reported. nom, contenu: the file; fichiers: [{ nom, contenu }],
//   those of its project.
// aide: what to do about the name, see conseilDuNom.mjs and conseilDuMembre.mjs; proposition: what
//   to write, or null; objet: what is before the dot, or the module of the import, or null.
import { apiDuProjet } from '../reference/fichiers.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { analyserTexte } from '../reference/portee.mjs';
import { DE_NOMS } from '../verification/constats.mjs';
import { horsDesCommentaires } from '../verification/lecture.mjs';
import { autresFichiers } from './conseilDuMembre.mjs';
import { conseilDuNom } from './conseilDuNom.mjs';
import { nomsPermis } from './permis.mjs';

export { apiValide } from '../reference/modele.mjs';

// The names that the checker does not know, and that the program may not explain.
function nomsAConfirmer(constats, nom, contenu) {
  const inconnus = constats
    .filter(({ sorte }) => DE_NOMS.includes(sorte))
    // A variable may hold more than what the checker sees: this name is right for something else.
    .filter(({ sorte, existe }) => !(existe && sorte === 'membre'))
    .map((c) => ({ nom: c.nom, de: c.de, a: c.a, genre: c.sorte }))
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
      const { de, a } = trouve;
      if (conseil) surs.push({ nom: trouve.nom, de, a, objet: null, ...conseil });
    }
    return surs;
  }

  return { duProgramme };
}
