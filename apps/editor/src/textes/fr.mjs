// All the strings of the interface, in French. A translation is another file
// with the same keys.
// Program given to every new project (uses the Screen API of the firmware).
export const PROGRAMME_DEPART = `from steami import Screen

ecran = Screen()
ecran.begin()
ecran.clear()
ecran.title('Bonjour')
ecran.show()
`;

export const TEXTES = {
  titrePage: 'STeaMi Python : éditeur MicroPython',
  marque: 'STeaMi',
  marqueSuite: 'Python',
  versionPreliminaire: 'Version préliminaire : référence, exemples et simulateur arrivent',
  projetSansNom: 'Sans titre',
  nomDuProjet: 'Nom du projet',
  renommerProjetTitre: 'Renommer le projet',
  enregistreNavigateur: 'Enregistré dans ce navigateur seulement',
  enregistrementEnCours: 'Enregistrement…',
  erreurStockage: 'Enregistrement impossible dans ce navigateur',
  conseilPremierLancement:
    'Le projet reste dans ce navigateur : en fin de séance, penser à l’enregistrer en fichier ou à le partager par lien.',
  conseilFermer: 'Compris',
  projetOuvertAilleurs:
    'Ce projet est ouvert dans un autre onglet : lecture seule ici. Fermer l’autre onglet pour modifier le projet.',
  erreurNomVide: 'Le nom du fichier est vide.',
  erreurNomFichier:
    'Nom de fichier invalide : lettres sans accent, chiffres et _, sans espace, terminé par .py (exemple : capteurs.py).',
  erreurNomDoublon: 'Un fichier porte déjà ce nom.',
  erreurMainProtege: 'Le fichier main.py ne peut être ni renommé ni supprimé.',
  erreurFichierInconnu: 'Ce fichier n’existe pas.',
  projetActions: 'Projet',
  nouveau: 'Nouveau',
  ouvrir: 'Ouvrir',
  enregistrer: 'Enregistrer',
  partagerLien: 'Partager le lien',
  carteDeconnectee: 'Carte non connectée',
  disposition: 'Disposition',
  panneauGauche: 'Afficher ou masquer le panneau de gauche',
  panneauBas: 'Afficher ou masquer la console',
  panneauDroite: 'Afficher ou masquer le panneau de droite',
  titreGauche: 'Panneau de gauche (Ctrl+B)',
  titreBas: 'Console (Ctrl+J)',
  titreDroite: 'Panneau de droite (Ctrl+Alt+B)',
  panneaux: 'Panneaux',
  ongletFichiers: 'Fichiers',
  editeur: 'Éditeur',
  console: 'Console',
  carte: 'Carte',
  redimensionner: 'Redimensionner le panneau',
  pied: 'Éditeur MicroPython STeaMi',
  versionEditeur: 'version',
};
