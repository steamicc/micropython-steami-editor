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
  suffixePartage: '(partagé)',
  suffixeRecupere: '(récupéré)',
  rechargerProjet: 'Recharger le projet',
  conseilFermer: 'Compris',
  projetOuvertAilleurs:
    'Ce projet est déjà ouvert dans un autre onglet ou une autre fenêtre : il est en lecture seule ici. Le fermer là-bas permet de le modifier ici aussitôt ; sinon, recharger cette page.',
  erreurNomVide: 'Le nom du fichier est vide.',
  erreurNomFichier:
    'Nom de fichier invalide : utiliser des lettres sans accent, des chiffres et le tiret bas (_), sans espace, sans chiffre au début, et finir par .py (exemple : capteurs.py).',
  erreurNomDoublon: 'Un fichier porte déjà ce nom (les majuscules ne comptent pas).',
  erreurTropDeFichiers: 'Un projet ne peut pas contenir plus de 50 fichiers.',
  erreurNomProjetLong: 'Le nom du projet ne peut pas dépasser 100 caractères.',
  lienNonOuvert:
    'Le lien n’a pas pu être ouvert à cet instant (un projet était en cours d’ouverture) : le coller de nouveau dans l’adresse.',
  lienAnnule: 'Le lien n’a pas été ouvert : le projet affiché est resté en place.',
  infoProjetTropGros: (nom) =>
    `Le dernier projet « ${nom} » est trop volumineux pour être ouvert : un nouveau projet est affiché. L’ancien reste dans la liste « Ouvrir ».`,
  infoCopieIgnoree:
    'Une copie de secours trop volumineuse n’a pas été ouverte : elle a été rangée dans la liste « Ouvrir ».',
  infoCopieRecuperee: (nom) =>
    `Des modifications non enregistrées ont été récupérées dans un projet séparé : « ${nom} ». Le projet d’origine reste dans la liste.`,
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
  lienIllisible: 'Ce lien de partage est illisible ou incomplet.',
  lienSuite: 'Le dernier projet est affiché à la place.',
  lienVersionInconnue:
    'Ce lien a été créé par une version plus récente de l’éditeur : il ne peut pas être ouvert ici.',
  lienTropLong:
    'Ce projet est trop long pour tenir dans un lien. Utiliser « Enregistrer » pour l’envoyer sous forme de fichier.',
  lienCopie: 'Lien copié dans le presse-papiers.',
  lienACopier: 'Le lien n’a pas pu être copié automatiquement : le copier à la main (Ctrl+C).',
  lienChamp: 'Lien de partage',
  fichierNonReconnu:
    'Fichier non reconnu : choisir un fichier .py, ou un fichier .zip enregistré depuis cet éditeur.',
  fichierIllisible: 'Ce fichier n’a pas pu être lu.',
  fichierTropGros: 'Ce fichier est trop volumineux (plus de 1 Mo).',
  archiveSansPython:
    'Cette archive ne contient aucun fichier .py utilisable à la racine (ni dans un dossier unique) : rien à ouvrir. Les noms doivent être faits de lettres sans accent, de chiffres et de _.',
  fichierPasUtf8:
    'Ce fichier n’est pas enregistré en UTF-8 : les accents seraient abîmés. L’enregistrer en UTF-8, puis le rouvrir.',
  archiveTropGrosse: 'Cette archive est trop volumineuse : plus de 1 Mo une fois décompressée.',
  archiveTropDeFichiers: 'Cette archive contient trop de fichiers : plus de 50.',
  entreesIgnorees: (noms) =>
    `Entrées ignorées : ${noms.join(', ')}. Seuls les fichiers .py à la racine, au nom valide, sont repris.`,
  operationEchouee: 'L’opération a échoué. Réessayer, ou enregistrer le projet dans un fichier.',
  fermerMessage: 'Fermer le message',
  quitterTitre: 'Modifications non enregistrées',
  quitterMessage:
    'Les dernières modifications de ce projet n’ont pas pu être enregistrées dans ce navigateur. Les enregistrer dans un fichier avant de quitter, sinon elles seront perdues.',
  quitterEnregistrer: 'Enregistrer dans un fichier',
  quitterApresTelechargement:
    'Le téléchargement est lancé. Vérifier que le fichier est bien enregistré avant de quitter le projet : sinon, annuler.',
  quitterContinuer: 'C’est enregistré, continuer',
  quitterEnregistrerEncore: 'Enregistrer à nouveau',
  supprimerAfficheSuite: 'Le projet le plus récent qui reste sera ouvert à sa place.',
  quitterSans: 'Quitter sans enregistrer',
  ouvrirTitre: 'Ouvrir un projet',
  projetsNavigateur: 'Projets de ce navigateur',
  aucunProjet: 'Aucun projet enregistré dans ce navigateur.',
  ouvrirFichier: 'Ouvrir un fichier…',
  ouvrirFichierAide: 'Fichier .py, ou .zip enregistré depuis cet éditeur.',
  projetAffiche: 'affiché',
  fermer: 'Fermer',
  supprimerProjetConfirmer: (nom) =>
    `Supprimer « ${nom} » de ce navigateur ? Cette action ne peut pas être annulée.`,
  suppressionVerrouillee:
    'Ce projet est ouvert dans un autre onglet ou une autre fenêtre : le fermer là-bas pour pouvoir le supprimer.',
  projetIntrouvable: 'Ce projet n’existe plus dans ce navigateur.',
  modifieIl: (quand) => `Modifié ${quand}`,
  projetFige: 'Ce projet n’est plus modifiable ici : rien n’a été enregistré.',
  zoneDeCode: (nom) => `Code de ${nom}`,
  console: 'Console',
  carte: 'Carte',
  redimensionner: 'Redimensionner le panneau',
  pied: 'Éditeur MicroPython STeaMi',
  versionEditeur: 'version',
};
