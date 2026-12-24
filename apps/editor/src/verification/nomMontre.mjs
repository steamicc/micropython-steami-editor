// The unknown name to show, among those of a program that MicroPython takes, as a mistake. Pure.
//
// nomMontre(noms, { contenu, curseur, montree }) -> { faute, enCours }, as trancher.mjs and
//   enCours.mjs give a mistake: cause 'nomInconnu', detail: the name, ligneMoteur: null, and what
//   to write instead (duProgramme() of nomsInconnus.mjs). noms: from duProgramme(); montree: the
//   mistake shown until now, followed in the text, or null; curseur: null when nothing is being
//   written.
import { estNom } from './message.mjs';

// The first one, or the one shown until now while it is still unknown, though another one comes
// above it.
function choisir(noms, montree) {
  const deja = estNom(montree) ? montree : null;
  return (
    noms.find(({ nom, de }) => nom === deja?.detail && de === deja.de) ??
    noms.find(({ nom }) => nom === deja?.detail) ??
    noms[0]
  );
}

export function nomMontre(noms, { contenu, curseur, montree }) {
  const trouve = choisir(noms, montree);
  if (!trouve) return { faute: null, enCours: false };
  const ligneDe = (place) => contenu.slice(0, place).split('\n').length;
  const { nom, ...reste } = trouve;
  const ligne = ligneDe(trouve.de);
  return {
    faute: { ...reste, cause: 'nomInconnu', detail: nom, ligne, ligneMoteur: null },
    enCours: curseur !== null && ligneDe(curseur) === ligne,
  };
}
