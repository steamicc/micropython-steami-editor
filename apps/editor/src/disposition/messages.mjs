// The messages under the header show one at a time, the most important first:
// closing one shows the next. A save conflict or a save error comes before a
// short message: the work is at stake.
const ORDRE = [
  ...['conflit', 'erreur'],
  // Short messages (Avis.jsx): what was just done, a share link that opens, what the project opened
  // says, the link that the tab started with, the example of an address.
  ...['avis', 'ouverture', 'info', 'lien', 'exemple'],
  ...['lectureSeule', 'conseil'],
];

// sources: { [cle]: { avis?, fermer? } }, nothing for a message that is not to show, or that was
// closed. avis: for Avis.jsx; fermer(): closes this one only.
// Gives { cle, avis, fermer }, the one to show, or null.
export function premierMessage(sources) {
  const inconnue = Object.keys(sources).find((cle) => !ORDRE.includes(cle));
  if (inconnue) throw new RangeError(`message without a place: ${inconnue}`);
  const cle = ORDRE.find((c) => sources[c]);
  return cle ? { cle, ...sources[cle] } : null;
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
