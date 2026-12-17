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
  erreurStockage:
    'Enregistrement impossible dans ce navigateur : le travail sera perdu à la fermeture de l’onglet. L’enregistrer dans un fichier avant de partir.',
  conseilPremierLancement:
    'Le projet est enregistré dans ce navigateur seulement. Sur un ordinateur partagé, il peut être effacé : en fin de séance, l’enregistrer dans un fichier ou le partager par lien.',
  conflitEnregistrement:
    'Ce projet a été modifié ailleurs depuis son ouverture : rien n’est enregistré ici, pour ne pas écraser ce travail. Recharger le projet pour reprendre la version enregistrée (les modifications non enregistrées de cet onglet seront perdues).',
  garderCopie: 'Garder ma version comme copie',
  suffixeCopie: '(copie)',
  rechargerProjet: 'Recharger le projet',
  conseilFermer: 'Compris',
  projetOuvertAilleurs:
    'Ce projet est déjà ouvert dans un autre onglet ou une autre fenêtre : il est en lecture seule ici. Le fermer là-bas permet de le modifier ici aussitôt ; sinon, recharger cette page.',
  erreurNomVide: 'Le nom du fichier est vide.',
  erreurNomFichier:
    'Nom de fichier invalide : utiliser des lettres sans accent, des chiffres et le tiret bas (_), sans espace, sans chiffre au début, et finir par .py (exemple : capteurs.py).',
  erreurNomDoublon: 'Un fichier porte déjà ce nom (les majuscules ne comptent pas).',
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
  fichiersOuverts: 'Fichiers du projet',
  sectionProjet: 'Projet',
  ajouterFichier: '+ Fichier',
  ajouterFichierTitre: 'Ajouter un fichier',
  renommerFichierTitre: 'Renommer le fichier',
  nomDuFichier: 'Nom du fichier',
  renommer: 'Renommer',
  supprimer: 'Supprimer',
  valider: 'Valider',
  annuler: 'Annuler',
  confirmerSuppressionTitre: 'Supprimer le fichier',
  confirmerSuppression: (nom) => `Supprimer ${nom} ? Cette action ne peut pas être annulée.`,
  aideSortieCode: (raccourci) =>
    `Tab indente. Pour quitter le code au clavier : Échap, puis Tab (ou ${raccourci}).`,
  aideCodeLectureSeule: 'Tab sort directement du code.',
  projetFige: 'Ce projet n’est plus modifiable ici : rien n’a été enregistré.',
  zoneDeCode: (nom) => `Code de ${nom}`,
  console: 'Console',
  carte: 'Carte',
  redimensionner: 'Redimensionner le panneau',
  pied: 'Éditeur MicroPython STeaMi',
  versionEditeur: 'version',
};
