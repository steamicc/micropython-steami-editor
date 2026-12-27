// The strings of the demo, in French, beside those of the simulated board
// (src/textes/simulateur.fr.mjs). They name what the reader sees here: neither console nor editor.
export const TEXTES = {
  titre: 'Carte simulée',
  arreter: 'Arrêter',
  relancer: 'Relancer',
  progression: 'Chargement du simulateur',
  // What replaces the instruction of the wiki, by the state (etats.mjs).
  etats: {
    chargement: 'Chargement du simulateur…',
    marche: 'Le programme est en marche.', // without an instruction
    arret: 'Simulation arrêtée. Relancer pour continuer.',
    fin: 'Programme terminé. Relancer pour recommencer.',
    erreur: 'Le programme s’est arrêté sur une erreur. Relancer pour recommencer.',
  },
  texte: 'Texte affiché par le programme',
  // The line of the program first: the reader has it above, in the page of the wiki.
  erreur: ({ fichier, ligne }, titre) =>
    `Ligne ${ligne}${fichier === 'main.py' ? '' : ` de ${fichier}`} : ${titre}`,
  // The file of the curves, « mesures-courbes.csv ».
  fichierCourbes: 'mesures',
  attendReponse: 'Le programme attend une réponse : l’écrire en bas, puis « Envoyer ».',
  reponse: 'Réponse',
  envoyer: 'Envoyer',
  // By the code of the message to the wiki (messages.mjs).
  echecs: {
    isolation: 'Le simulateur ne peut pas s’ouvrir dans ce navigateur.',
    chargement: 'Le simulateur ne s’est pas chargé.',
    contrat: 'Le simulateur ne s’est pas chargé.',
  },
  // Opened alone.
  horsDuWiki: {
    debut: 'Cette page montre la carte simulée des programmes du wiki STeaMi. Pour l’ouvrir : ',
    lien: 'aller sur le wiki',
    fin: ', puis cliquer sur « Simuler » au-dessus d’un programme.',
  },
};
