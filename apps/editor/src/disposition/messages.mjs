// The messages under the header show one at a time, the most important first:
// closing one shows the next. A save conflict or a save error comes before a
// short message: the work is at stake.
const ORDRE = ['conflit', 'erreur', 'avis', 'lectureSeule', 'conseil', 'preliminaire'];

// presents: { [message]: true when it is to show and not closed }.
export function messageAffiche(presents) {
  return ORDRE.find((message) => presents[message]) ?? null;
}

// A closed message comes back when its cause comes back. fermes: { lectureSeule,
// erreur }; causes: { lectureSeule, etatEnregistrement, idProjet }. The save
// error closed stays closed while saves keep failing (each change goes through
// 'enAttente'): it comes back only after a save that worked, or in another
// project.
export function fermesApres(fermes, avant, apres) {
  return {
    lectureSeule: fermes.lectureSeule && avant.lectureSeule === apres.lectureSeule,
    erreur:
      fermes.erreur &&
      apres.etatEnregistrement !== 'enregistre' &&
      avant.idProjet === apres.idProjet,
  };
}

// The preview notice, once closed, stays closed in this browser. Another key
// when its text says something new.
export const CLE_PRELIMINAIRE = 'steami-editeur.preliminaire.v1';

export function preliminaireVu(stockage = globalThis.localStorage) {
  try {
    return stockage.getItem(CLE_PRELIMINAIRE) !== null;
  } catch {
    // Storage blocked: show it; closing it then lasts until the page is left.
    return false;
  }
}

export function marquerPreliminaireVu(stockage = globalThis.localStorage) {
  try {
    stockage.setItem(CLE_PRELIMINAIRE, '1');
  } catch {
    // Nothing to do.
  }
}
