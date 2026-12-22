// The cards of the reference, in French: what each class and function of the API
// does, and lines of code to insert. The order is the one of the tab. The build
// checks them against the API of the pinned firmware (scripts/reference.mjs).
//
// FICHES: [{
//   id, nom, groupe, phrase,
//   module, classe, variable: `from <module> import <classe>` then
//     `<variable> = <classe>()` give the object of the extracts. classe and variable
//     are null for the functions and constants of a module, imported by their own
//     name; module is null too for the basics of Python, where the `nom` of an entry
//     is a title,
//   page: address in the wiki, or null; titrePage: its title there,
//   demarrage?: the line that follows the creation of the object. Not needed by the
//     board, but the wiki and the examples write it: the image of the screen needs a
//     large block of memory, easier to find at the start,
//   avant?: [id]: cards whose object is created after this one, for this memory,
//   affichage?: the method that shows what the others draw: they go before it,
//   anciennes: true when the component is on the V1a and V1b boards only,
//   fonctions: [{
//     nom: method, property, function or constant of the API,
//     phrase, detail?: « En savoir plus »,
//     extrait: the lines to insert, without import nor creation of objects,
//     imports?: [{ module, nom }]: other names to import for the extract,
//     objets?: [id]: cards whose object the extract uses too,
//     avancee?: true: for the completion and the search, not shown in the tab,
//   }],
// }]
const WIKI = 'https://wiki.steami.cc/docs/software/micropython';

const ECRAN = 'Écran';
const COMMANDES = 'Boutons, LED et son';
const CAPTEURS = 'Capteurs';
const ECHANGES = 'Radio et fichiers';
const TEMPS = 'Temps';
const JACDAC = 'Modules Jacdac';
const BASES = 'Bases de Python';

// The extracts that draw are centred on the screen of the V1c.
const TAILLE = 'L’écran de la V1c fait 240 pixels de large, celui des V1a et V1b 128.';

const couleurEcran = (nom, phrase, reste) => ({
  nom,
  phrase,
  extrait: `ecran.text('Bonjour', color=${nom})`,
  objets: ['ecran'],
  ...reste,
});

// A card of the basics: no module, no page.
const base = (id, nom, phrase, fonctions) => ({
  id,
  nom,
  groupe: BASES,
  module: null,
  classe: null,
  variable: null,
  phrase,
  page: null,
  titrePage: null,
  anciennes: false,
  fonctions,
});

// The three axes, one by one, of a sensor of movement.
const axes = (variable, quoi, unite) =>
  ['x', 'y', 'z'].map((axe) => ({
    nom: axe,
    phrase: `Donne ${quoi} l’axe ${axe}, ${unite}.`,
    extrait: `axe_${axe} = ${variable}.${axe}()`,
    avancee: true,
  }));

// The presses, the same on the two Jacdac buttons.
const appuisJacdac = (variable) => [
  {
    nom: 'is_pressed',
    phrase: 'Vrai tant que le bouton est enfoncé.',
    extrait: `if ${variable}.is_pressed():\n    print('Enfoncé')`,
  },
  {
    nom: 'was_pressed',
    phrase: 'Vrai une fois par appui, depuis le dernier appel.',
    detail:
      'Plusieurs appuis entre deux appels ne comptent qu’une fois : get_presses() les compte tous.',
    extrait: `if ${variable}.was_pressed():\n    print('Appui')`,
  },
  {
    nom: 'was_released',
    phrase: 'Vrai une fois par relâchement, depuis le dernier appel.',
    detail:
      'Plusieurs relâchements entre deux appels ne comptent qu’une fois : get_presses() compte tous les appuis.',
    extrait: `if ${variable}.was_released():\n    print('Relâché')`,
    avancee: true,
  },
  {
    nom: 'get_presses',
    phrase: 'Donne le nombre d’appuis depuis le dernier appel.',
    extrait: `appuis = ${variable}.get_presses()`,
  },
];

export const FICHES = [
  {
    id: 'ecran',
    nom: 'Écran',
    groupe: ECRAN,
    module: 'steami',
    classe: 'Screen',
    variable: 'ecran',
    demarrage: 'ecran.begin()',
    avant: ['radio', 'micro'],
    affichage: 'show',
    phrase: 'Affiche du texte, des mesures et des dessins.',
    page: `${WIKI}/explorer/ecran`,
    titrePage: 'Écran',
    anciennes: false,
    fonctions: [
      {
        nom: 'clear',
        phrase: 'Efface l’écran. À appeler avant chaque nouveau dessin.',
        detail: 'Une couleur entre parenthèses remplit tout l’écran de cette couleur.',
        extrait: 'ecran.clear()',
      },
      { nom: 'title', phrase: 'Écrit un titre en haut.', extrait: "ecran.title('Bonjour')" },
      {
        nom: 'value',
        phrase: 'Affiche un grand nombre au centre, avec son unité.',
        detail:
          'label ajoute un petit texte au-dessus. Une mesure absente (nan) s’affiche avec deux tirets.',
        extrait: "ecran.value(21, 'C')",
      },
      {
        nom: 'text',
        phrase: 'Écrit un texte au centre, ou vers un bord : N, S, E, W, NE…',
        detail:
          'at accepte CENTER, les huit directions N, NE, E, SE, S, SW, W et NW, ou une position (x, y) en pixels. scale agrandit le texte.',
        extrait: "ecran.text('Bonjour', at='CENTER')",
      },
      {
        nom: 'subtitle',
        phrase: 'Écrit une ou plusieurs lignes en bas.',
        detail: 'Chaque texte donné entre parenthèses occupe une ligne.',
        extrait: "ecran.subtitle('Salle 12')",
      },
      {
        nom: 'bar',
        phrase: 'Dessine une barre de progression sous le centre.',
        detail: 'La barre est pleine à 100, ou à la valeur donnée par max_val.',
        extrait: 'ecran.bar(60)',
      },
      {
        nom: 'gauge',
        phrase: 'Dessine une jauge en arc de cercle.',
        detail: 'La jauge occupe le bord de l’écran : la dessiner avant le titre.',
        extrait: 'ecran.gauge(60)',
      },
      {
        nom: 'graph',
        phrase: 'Trace la courbe d’une liste de valeurs.',
        detail:
          'min_val et max_val fixent le bas et le haut de la courbe. La dernière valeur s’affiche au-dessus, sans ses décimales.',
        extrait: 'ecran.graph([10, 40, 25, 60])',
      },
      {
        nom: 'menu',
        phrase: 'Affiche une liste de choix.',
        detail: 'selected est le numéro du choix mis en évidence ; le premier porte le numéro 0.',
        extrait: "ecran.menu(['Jouer', 'Quitter'])",
      },
      {
        nom: 'compass',
        phrase: 'Dessine une boussole, d’après le cap en degrés.',
        extrait: 'ecran.compass(90)',
      },
      {
        nom: 'watch',
        phrase: 'Dessine une montre à aiguilles.',
        extrait: 'ecran.watch(14, 30)',
      },
      {
        nom: 'face',
        phrase: 'Dessine un visage : happy, sad, surprised, sleeping, angry, love ou skull.',
        extrait: "ecran.face('happy')",
      },
      {
        nom: 'scroll',
        phrase: 'Fait défiler un texte au milieu de l’écran, de droite à gauche.',
        detail: 'Le programme attend la fin du défilement. Le texte s’affiche sans appeler show().',
        extrait: "ecran.scroll('Bonjour à tous')",
      },
      {
        nom: 'line',
        phrase: 'Trace un trait entre deux points.',
        detail: `Les positions sont en pixels, à partir du coin en haut à gauche : x augmente vers la droite, y vers le bas. ${TAILLE}`,
        extrait: 'ecran.line(60, 180, 180, 180)',
      },
      {
        nom: 'circle',
        phrase: 'Dessine un cercle : centre, puis rayon, en pixels.',
        detail: `fill=True remplit le cercle. ${TAILLE}`,
        extrait: 'ecran.circle(120, 120, 40)',
      },
      {
        nom: 'rect',
        phrase: 'Dessine un rectangle : coin en haut à gauche, largeur, hauteur, en pixels.',
        detail: `fill=True remplit le rectangle. ${TAILLE}`,
        extrait: 'ecran.rect(70, 70, 100, 100)',
      },
      {
        nom: 'triangle',
        phrase: 'Dessine un triangle entre trois points.',
        detail: `fill=True remplit le triangle. ${TAILLE}`,
        extrait: 'ecran.triangle(120, 90, 95, 135, 145, 135)',
        avancee: true,
      },
      {
        nom: 'arc',
        phrase: 'Dessine un arc de cercle.',
        detail: `Centre et rayon en pixels, puis angle de départ et ouverture en degrés : 0 est en haut, et l’angle augmente dans le sens des aiguilles d’une montre. width est l’épaisseur. ${TAILLE}`,
        extrait: 'ecran.arc(120, 120, 90, 0, 90, width=8)',
        avancee: true,
      },
      {
        nom: 'pixel',
        phrase: 'Colore un seul point de l’écran.',
        detail: TAILLE,
        extrait: 'ecran.pixel(120, 120)',
        avancee: true,
      },
      {
        nom: 'show',
        phrase: 'Envoie le dessin à l’écran. Sans cet appel, rien n’apparaît.',
        extrait: 'ecran.show()',
      },
      {
        nom: 'width',
        phrase: 'Largeur de l’écran, en pixels.',
        extrait: 'largeur = ecran.width',
        avancee: true,
      },
      {
        nom: 'height',
        phrase: 'Hauteur de l’écran, en pixels.',
        extrait: 'hauteur = ecran.height',
        avancee: true,
      },
      {
        nom: 'center',
        phrase: 'Position du centre de l’écran, en pixels.',
        extrait: 'centre_x, centre_y = ecran.center',
        avancee: true,
      },
      {
        nom: 'radius',
        phrase: 'Rayon de l’écran rond, en pixels.',
        extrait: 'rayon = ecran.radius',
        avancee: true,
      },
      {
        nom: 'max_chars',
        phrase: 'Nombre de caractères qui tiennent dans la largeur de l’écran.',
        extrait: 'nombre = ecran.max_chars',
        avancee: true,
      },
      {
        nom: 'k',
        phrase: 'Facteur d’agrandissement du texte : 1 ou 2, selon l’écran de la carte.',
        extrait: 'facteur = ecran.k',
        avancee: true,
      },
      {
        nom: 'text_width',
        phrase: 'Donne la largeur d’un texte, en pixels.',
        extrait: "largeur = ecran.text_width('Bonjour')",
        avancee: true,
      },
      {
        nom: 'text_height',
        phrase: 'Donne la hauteur d’une ligne de texte, en pixels.',
        extrait: 'hauteur = ecran.text_height()',
        avancee: true,
      },
      {
        nom: 'u',
        phrase: 'Adapte une longueur à l’écran de la carte.',
        detail:
          'La longueur est donnée pour un écran de 128 pixels ; le dessin garde ainsi les mêmes proportions sur toutes les cartes.',
        extrait: 'rayon = ecran.u(20)',
        avancee: true,
      },
    ],
  },
  {
    id: 'couleurs',
    nom: 'Couleurs de l’écran',
    groupe: ECRAN,
    module: 'steami_screen',
    classe: null,
    variable: null,
    phrase:
      'Les couleurs à donner au paramètre color. Un écran gris les montre en nuances de gris.',
    page: `${WIKI}/explorer/ecran/dessiner/couleurs`,
    titrePage: 'Les couleurs',
    anciennes: false,
    fonctions: [
      couleurEcran('RED', 'Rouge.'),
      couleurEcran('GREEN', 'Vert.'),
      couleurEcran('BLUE', 'Bleu.'),
      couleurEcran('YELLOW', 'Jaune.'),
      couleurEcran('WHITE', 'Blanc, la couleur habituelle des textes.', {
        detail:
          'Une couleur s’écrit aussi avec trois nombres de 0 à 255, (rouge, vert, bleu). L’écran affiche alors la plus proche des 16 couleurs ou gris qu’il connaît.',
      }),
      couleurEcran('LIGHT', 'Gris clair.'),
      couleurEcran('GRAY', 'Gris moyen.'),
      couleurEcran('DARK', 'Gris foncé.'),
      couleurEcran('BLACK', 'Noir, la couleur habituelle du fond.', {
        extrait: 'ecran.clear(BLACK)',
      }),
    ],
  },
  {
    id: 'boutons',
    nom: 'Boutons',
    groupe: COMMANDES,
    module: 'steami',
    classe: 'Buttons',
    variable: 'boutons',
    phrase: 'Les boutons A, B et MENU et la croix : UP, DOWN, LEFT, RIGHT.',
    page: `${WIKI}/explorer/led-boutons/boutons`,
    titrePage: 'Boutons et D-PAD',
    anciennes: false,
    fonctions: [
      {
        nom: 'is_pressed',
        phrase: 'Vrai tant que le bouton est enfoncé.',
        extrait: "if boutons.is_pressed('A'):\n    print('A est enfoncé')",
      },
      {
        nom: 'was_pressed',
        phrase: 'Vrai une fois par appui, depuis le dernier appel.',
        detail:
          'Un appui pendant une pause du programme compte aussi. Plusieurs appuis entre deux appels ne comptent qu’une fois : get_presses() les compte tous.',
        extrait: "if boutons.was_pressed('A'):\n    print('Appui sur A')",
      },
      {
        nom: 'was_released',
        phrase: 'Vrai une fois par relâchement, depuis le dernier appel.',
        detail:
          'Plusieurs relâchements entre deux appels ne comptent qu’une fois : get_presses() compte tous les appuis.',
        extrait: "if boutons.was_released('A'):\n    print('A relâché')",
      },
      {
        nom: 'get_presses',
        phrase: 'Donne le nombre d’appuis depuis le dernier appel.',
        detail: 'Le compte s’arrête à 255, et repart de 0 après chaque appel.',
        extrait: "appuis = boutons.get_presses('A')",
      },
      {
        nom: 'wait_for_press',
        phrase: 'Attend un appui et donne le nom du bouton.',
        detail:
          'timeout_ms limite l’attente, en millisecondes : sans appui pendant ce temps, le résultat est None.',
        extrait: 'nom = boutons.wait_for_press()',
      },
    ],
  },
  {
    id: 'led',
    nom: 'LED',
    groupe: COMMANDES,
    module: 'steami',
    classe: 'Led',
    variable: 'led',
    phrase: 'La LED de couleur. Deux couleurs allumées ensemble se mélangent.',
    page: `${WIKI}/explorer/led-boutons/leds`,
    titrePage: 'LEDs',
    anciennes: false,
    fonctions: [
      {
        nom: 'on',
        phrase: 'Allume une couleur : Led.RED, Led.GREEN ou Led.BLUE.',
        detail:
          'Les autres couleurs restent comme elles sont : rouge et vert donnent du jaune, les trois ensemble du blanc. La luminosité ne se règle pas.',
        extrait: 'led.on(Led.BLUE)',
      },
      {
        nom: 'off',
        phrase: 'Éteint une couleur, ou toutes sans paramètre.',
        extrait: 'led.off()',
      },
      {
        nom: 'toggle',
        phrase: 'Allume la couleur si elle est éteinte, l’éteint sinon.',
        extrait: 'led.toggle(Led.BLUE)',
      },
    ],
  },
  {
    id: 'son',
    nom: 'Buzzer',
    groupe: COMMANDES,
    module: 'steami',
    classe: null,
    variable: null,
    phrase: 'Joue des notes sur le buzzer.',
    page: `${WIKI}/explorer/son/buzzer`,
    titrePage: 'Buzzer',
    anciennes: false,
    fonctions: [
      {
        nom: 'tone',
        phrase: 'Joue une fréquence en hertz. Avec une durée, la note s’arrête seule.',
        detail:
          'La durée est en millisecondes. Le programme continue pendant le son : pour enchaîner des notes, attendre la fin de chacune avec sleep_ms().',
        extrait: 'tone(440, 200)',
      },
      { nom: 'no_tone', phrase: 'Arrête le son.', extrait: 'no_tone()' },
    ],
  },
  {
    id: 'distance',
    nom: 'Distance',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Distance',
    variable: 'distance',
    phrase: 'Mesure la distance de l’objet placé devant la carte.',
    page: `${WIKI}/explorer/distance`,
    titrePage: 'Distance',
    anciennes: false,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne la distance en millimètres, ou -1 sans objet en vue.',
        extrait: 'mesure = distance.read()',
      },
      {
        nom: 'cm',
        phrase: 'Donne la distance en centimètres, ou nan sans objet en vue.',
        extrait: 'mesure = distance.cm()',
      },
    ],
  },
  {
    id: 'proximite',
    nom: 'Proximité',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Proximity',
    variable: 'proximite',
    phrase: 'Dit si un objet est proche de la carte.',
    page: `${WIKI}/explorer/distance`,
    titrePage: 'Distance',
    anciennes: false,
    fonctions: [
      {
        nom: 'is_near',
        phrase: 'Vrai si un objet est plus près que le seuil, en millimètres.',
        extrait: "if proximite.is_near(100):\n    print('Objet proche')",
      },
      {
        nom: 'read',
        phrase: 'Donne un nombre de 0 (loin) à 254 (tout près).',
        detail:
          'C’est 255 moins la distance en millimètres : 0 à partir de 25,5 cm, ou sans objet en vue.',
        extrait: 'valeur = proximite.read()',
      },
    ],
  },
  {
    id: 'temperature',
    nom: 'Température',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Temperature',
    variable: 'temperature',
    phrase: 'Mesure la température en degrés Celsius.',
    page: `${WIKI}/explorer/environnement`,
    titrePage: 'Température, humidité, pression',
    anciennes: false,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne la température en °C.',
        detail: 'La carte chauffe en marche : la mesure peut dépasser la température de l’air.',
        extrait: 't = temperature.read()',
      },
      {
        nom: 'set_offset',
        phrase: 'Ajoute une correction, en °C, à chaque mesure.',
        detail: 'Une correction négative baisse la mesure. Elle remplace la correction précédente.',
        extrait: 'temperature.set_offset(-2)',
      },
    ],
  },
  {
    id: 'humidite',
    nom: 'Humidité',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Humidity',
    variable: 'humidite',
    phrase: 'Mesure l’humidité de l’air.',
    page: `${WIKI}/explorer/environnement`,
    titrePage: 'Température, humidité, pression',
    anciennes: false,
    fonctions: [
      { nom: 'read', phrase: 'Donne l’humidité relative en %.', extrait: 'h = humidite.read()' },
      {
        nom: 'dew_point',
        phrase: 'Donne le point de rosée en °C.',
        detail: 'C’est la température à laquelle la vapeur d’eau de l’air commence à se condenser.',
        extrait: 'rosee = humidite.dew_point()',
      },
    ],
  },
  {
    id: 'pression',
    nom: 'Pression',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Pressure',
    variable: 'pression',
    phrase: 'Mesure la pression de l’air et estime l’altitude.',
    page: `${WIKI}/explorer/environnement`,
    titrePage: 'Température, humidité, pression',
    anciennes: false,
    fonctions: [
      { nom: 'read', phrase: 'Donne la pression en hPa.', extrait: 'p = pression.read()' },
      {
        nom: 'altitude',
        phrase: 'Donne l’altitude en mètres, d’après la pression au niveau de la mer.',
        detail:
          'La pression change avec la météo : donner celle du jour au niveau de la mer, en hPa, rend l’estimation plus juste.',
        extrait: 'z = pression.altitude()',
      },
    ],
  },
  {
    id: 'accelerometre',
    nom: 'Accéléromètre',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Accelerometer',
    variable: 'accelerometre',
    phrase: 'Mesure les mouvements et l’inclinaison de la carte.',
    page: `${WIKI}/explorer/mouvement`,
    titrePage: 'Mouvement',
    anciennes: false,
    fonctions: [
      {
        nom: 'is_shaken',
        phrase: 'Vrai si la carte est secouée.',
        detail: 'Le seuil est en g : l’augmenter demande une secousse plus forte.',
        extrait: "if accelerometre.is_shaken():\n    print('Secousse')",
      },
      {
        nom: 'is_falling',
        phrase: 'Vrai pendant une chute libre.',
        detail: 'Une chute est brève : appeler cette fonction souvent, sans longue pause.',
        extrait: "if accelerometre.is_falling():\n    print('Chute')",
      },
      {
        nom: 'orientation',
        phrase: 'Donne la position de la carte : SCREEN_UP, TOP_EDGE_DOWN…',
        detail:
          'SCREEN_UP : écran vers le haut. SCREEN_DOWN : écran vers le bas. TOP_EDGE_DOWN, BOTTOM_EDGE_DOWN, LEFT_EDGE_DOWN et RIGHT_EDGE_DOWN : carte dressée sur un bord. MOVING : aucune de ces positions.',
        extrait: 'position = accelerometre.orientation()',
      },
      {
        nom: 'read',
        phrase: 'Donne l’accélération sur les trois axes, en g.',
        detail: 'Carte à plat, écran vers le haut, z vaut environ -1 : c’est la pesanteur.',
        extrait: 'x, y, z = accelerometre.read()',
      },
      {
        nom: 'strength',
        phrase: 'Donne la force totale, en g.',
        detail: 'Elle vaut environ 1 quand la carte ne bouge pas.',
        extrait: 'force = accelerometre.strength()',
      },
      ...axes('accelerometre', 'l’accélération sur', 'en g'),
    ],
  },
  {
    id: 'gyroscope',
    nom: 'Gyroscope',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Gyroscope',
    variable: 'gyroscope',
    phrase: 'Mesure la vitesse de rotation de la carte.',
    page: `${WIKI}/explorer/mouvement`,
    titrePage: 'Mouvement',
    anciennes: false,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne la rotation sur les trois axes, en degrés par seconde.',
        extrait: 'x, y, z = gyroscope.read()',
      },
      ...axes('gyroscope', 'la rotation autour de', 'en degrés par seconde'),
    ],
  },
  {
    id: 'boussole',
    nom: 'Boussole',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Compass',
    variable: 'boussole',
    phrase: 'Donne la direction du nord. Tenir la carte à plat.',
    page: `${WIKI}/explorer/mouvement/boussole`,
    titrePage: 'Boussole',
    anciennes: false,
    fonctions: [
      {
        nom: 'heading',
        phrase: 'Donne le cap en degrés : 0 au nord, 90 à l’est.',
        detail: 'C’est la direction du haut de l’écran. Un aimant ou du métal proche la fausse.',
        extrait: 'cap = boussole.heading()',
      },
      {
        nom: 'direction',
        phrase: 'Donne la direction en lettres : N, NE, E, SE, S, SW, W ou NW.',
        extrait: 'direction = boussole.direction()',
      },
      {
        nom: 'calibrate',
        phrase: 'Règle la boussole. Tourner la carte dans tous les sens pendant ce temps.',
        detail:
          'Le réglage dure 12 secondes, ou la durée donnée par seconds, et se perd au redémarrage. save=True le garde dans la carte. Le résultat est False si la carte n’a pas assez tourné.',
        extrait: 'boussole.calibrate()',
      },
      {
        nom: 'heading_tilt_compensated',
        phrase: 'Donne le cap en degrés, même si la carte est inclinée.',
        detail: 'Valable jusqu’à environ 60 degrés d’inclinaison, après un réglage de la boussole.',
        extrait: 'cap = boussole.heading_tilt_compensated()',
        avancee: true,
      },
      {
        nom: 'set_declination',
        phrase: 'Corrige l’écart entre le nord magnétique et le nord géographique, en degrés.',
        extrait: 'boussole.set_declination(2)',
        avancee: true,
      },
    ],
  },
  {
    id: 'micro',
    nom: 'Microphone',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Microphone',
    variable: 'micro',
    phrase: 'Mesure le niveau sonore et la hauteur des sons.',
    page: `${WIKI}/explorer/son/microphone`,
    titrePage: 'Microphone',
    anciennes: false,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne le niveau sonore estimé, en dB SPL.',
        detail:
          'C’est une estimation, sans étalonnage, d’environ 30 à 100. Dans un programme avec un écran, démarrer l’écran avant le microphone.',
        extrait: 'niveau = micro.read()',
      },
      {
        nom: 'is_loud',
        phrase: 'Vrai si le son dépasse le seuil, en dB SPL.',
        extrait: "if micro.is_loud(70):\n    print('Bruit fort')",
      },
      {
        nom: 'frequency',
        phrase: 'Donne la fréquence du son le plus fort, en hertz.',
        detail: 'Le résultat est nan si le niveau sonore est plus faible que min_db.',
        extrait: 'f = micro.frequency()',
      },
      {
        nom: 'level_ready',
        phrase: 'Vrai si un nouveau niveau sonore est prêt.',
        extrait: 'if micro.level_ready():\n    print(micro.read())',
        avancee: true,
      },
      {
        nom: 'set_window',
        phrase: 'Règle la durée de chaque mesure, de 1 à 4000 millisecondes.',
        extrait: 'micro.set_window(200)',
        avancee: true,
      },
      {
        nom: 'window',
        phrase: 'Donne la durée de chaque mesure, en millisecondes.',
        extrait: 'duree = micro.window()',
        avancee: true,
      },
      {
        nom: 'set_volume',
        phrase: 'Règle l’amplification du microphone, de 0 (muet) à 6.',
        detail: 'Elle vaut 5 au départ. La baisser dans un endroit très bruyant.',
        extrait: 'micro.set_volume(3)',
        avancee: true,
      },
      {
        nom: 'volume',
        phrase: 'Donne l’amplification du microphone, de 0 à 6.',
        extrait: 'amplification = micro.volume()',
        avancee: true,
      },
      {
        nom: 'set_offset',
        phrase: 'Ajoute une correction, en dB, à chaque niveau sonore.',
        extrait: 'micro.set_offset(3)',
        avancee: true,
      },
      {
        nom: 'offset',
        phrase: 'Donne la correction choisie avec set_offset(), en dB.',
        extrait: 'correction = micro.offset()',
        avancee: true,
      },
      {
        nom: 'peak',
        phrase: 'Donne la plus grande valeur du signal, de 0 à 32768.',
        extrait: 'crete = micro.peak()',
        avancee: true,
      },
      {
        nom: 'dbfs',
        phrase: 'Donne le niveau du signal numérique, en dBFS : 0 est le maximum.',
        extrait: 'niveau = micro.dbfs()',
        avancee: true,
      },
      {
        nom: 'end',
        phrase: 'Arrête le microphone et libère sa mémoire.',
        extrait: 'micro.end()',
        avancee: true,
      },
    ],
  },
  {
    id: 'batterie',
    nom: 'Batterie',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Battery',
    variable: 'batterie',
    phrase: 'Donne la charge et la tension de la batterie.',
    page: `${WIKI}/explorer/batterie`,
    titrePage: 'Batterie',
    anciennes: false,
    fonctions: [
      {
        nom: 'percent',
        phrase: 'Donne la charge restante en %.',
        detail: 'Le résultat est 0 sans batterie branchée.',
        extrait: 'charge = batterie.percent()',
      },
      {
        nom: 'voltage',
        phrase: 'Donne la tension en volts.',
        extrait: 'tension = batterie.voltage()',
      },
      {
        nom: 'is_charging',
        phrase: 'Vrai pendant la charge.',
        extrait: "if batterie.is_charging():\n    print('En charge')",
      },
      {
        nom: 'minutes_left',
        phrase: 'Estime le temps restant en minutes, ou -1 si la batterie ne se vide pas.',
        extrait: 'minutes = batterie.minutes_left()',
        avancee: true,
      },
      {
        nom: 'current',
        phrase: 'Donne le courant moyen en mA, négatif quand la batterie se vide.',
        extrait: 'courant = batterie.current()',
        avancee: true,
      },
      {
        nom: 'capacity',
        phrase: 'Donne la charge restante en mAh.',
        extrait: 'capacite = batterie.capacity()',
        avancee: true,
      },
      {
        nom: 'full_capacity',
        phrase: 'Donne la charge de la batterie pleine, en mAh.',
        extrait: 'capacite = batterie.full_capacity()',
        avancee: true,
      },
      {
        nom: 'health',
        phrase: 'Donne l’état de la batterie en %, comparé à une batterie neuve.',
        extrait: 'etat = batterie.health()',
        avancee: true,
      },
      {
        nom: 'temperature',
        phrase: 'Donne la température de la batterie en °C.',
        extrait: 't = batterie.temperature()',
        avancee: true,
      },
    ],
  },
  {
    id: 'lumiere',
    nom: 'Lumière',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Light',
    variable: 'lumiere',
    phrase: 'Mesure la lumière ambiante.',
    page: `${WIKI}/explorer/lumiere`,
    titrePage: 'Lumière, couleur et gestes',
    anciennes: true,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne un nombre qui augmente avec la lumière.',
        detail: 'Ce nombre n’a pas d’unité : il sert à comparer deux mesures.',
        extrait: 'mesure = lumiere.read()',
      },
    ],
  },
  {
    id: 'couleur',
    nom: 'Couleur',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Color',
    variable: 'couleur',
    phrase: 'Mesure la couleur d’un objet.',
    page: `${WIKI}/explorer/lumiere`,
    titrePage: 'Lumière, couleur et gestes',
    anciennes: true,
    fonctions: [
      {
        nom: 'rgb',
        phrase: 'Donne la teinte : rouge, vert, bleu, de 0 à 255.',
        detail: 'La plus forte des trois valeurs est ramenée à 255.',
        extrait: 'r, v, b = couleur.rgb()',
      },
      {
        nom: 'read',
        phrase: 'Donne les mesures brutes du rouge, du vert et du bleu.',
        extrait: 'r, v, b = couleur.read()',
        avancee: true,
      },
      {
        nom: 'red',
        phrase: 'Donne la mesure brute du rouge.',
        extrait: 'r = couleur.red()',
        avancee: true,
      },
      {
        nom: 'green',
        phrase: 'Donne la mesure brute du vert.',
        extrait: 'v = couleur.green()',
        avancee: true,
      },
      {
        nom: 'blue',
        phrase: 'Donne la mesure brute du bleu.',
        extrait: 'b = couleur.blue()',
        avancee: true,
      },
    ],
  },
  {
    id: 'geste',
    nom: 'Geste',
    groupe: CAPTEURS,
    module: 'steami',
    classe: 'Gesture',
    variable: 'geste',
    phrase: 'Reconnaît un mouvement de la main.',
    page: `${WIKI}/explorer/lumiere`,
    titrePage: 'Lumière, couleur et gestes',
    anciennes: true,
    fonctions: [
      {
        nom: 'read',
        phrase: 'Donne le geste : Gesture.UP, DOWN, LEFT, RIGHT…',
        detail:
          'Sans geste, le résultat est Gesture.NONE : la fonction n’attend pas qu’un geste commence. L’appeler à chaque tour de boucle.',
        extrait: "sens = geste.read()\nif sens == Gesture.UP:\n    print('Vers le haut')",
      },
      {
        nom: 'name',
        phrase: 'Donne le nom d’un geste, sous forme de texte.',
        extrait: 'print(geste.name(Gesture.UP))',
        avancee: true,
      },
    ],
  },
  {
    id: 'radio',
    nom: 'Radio',
    groupe: ECHANGES,
    module: 'steami',
    classe: 'Radio',
    variable: 'radio',
    phrase: 'Échange des messages entre cartes, sans fil.',
    page: `${WIKI}/explorer/radio`,
    titrePage: 'Radio et Bluetooth',
    anciennes: false,
    fonctions: [
      {
        nom: 'set_group',
        phrase: 'Choisit le groupe, de 0 à 255.',
        detail: 'Seules les cartes du même groupe reçoivent les messages les unes des autres.',
        extrait: 'radio.set_group(12)',
      },
      {
        nom: 'send',
        phrase: 'Envoie un texte aux autres cartes du groupe.',
        detail:
          'Le texte compte 128 caractères au plus, moins avec des accents. Le programme attend la fin de l’envoi : près d’une seconde pour un texte court, plusieurs secondes pour un long.',
        extrait: "radio.send('Bonjour')",
      },
      {
        nom: 'send_value',
        phrase: 'Envoie une valeur avec son nom.',
        extrait: "radio.send_value('score', 12)",
      },
      {
        nom: 'receive',
        phrase: 'Donne le plus ancien message reçu, ou None.',
        detail:
          'Un message contient quatre éléments : le genre (0 texte, 1 nombre entier, 2 nombre à virgule, 3 texte avec un nom), le nom, la valeur et l’expéditeur. La radio garde 8 messages au plus.',
        extrait:
          'message = radio.receive()\nif message:\n    genre, nom, valeur, expediteur = message\n    print(expediteur, valeur)',
      },
      {
        nom: 'show_activity',
        phrase: 'Montre en haut de l’écran une icône quand un message part ou arrive.',
        detail: 'Démarrer l’écran avant la radio, qui a besoin de mémoire elle aussi.',
        extrait: 'radio.show_activity(ecran)',
        objets: ['ecran'],
        avancee: true,
      },
      {
        nom: 'name',
        phrase: 'Donne le nom radio de la carte, par exemple STeaMi-37DE.',
        extrait: 'nom = radio.name()',
        avancee: true,
      },
      {
        nom: 'advertise',
        phrase: 'Diffuse en continu un nom et une valeur.',
        detail: 'Sans nom, la carte utilise le sien. La diffusion dure jusqu’à stop_advertising().',
        extrait: 'radio.advertise(value=21)',
        avancee: true,
      },
      {
        nom: 'stop_advertising',
        phrase: 'Arrête la diffusion commencée avec advertise().',
        extrait: 'radio.stop_advertising()',
        avancee: true,
      },
      {
        nom: 'set_interval',
        phrase: 'Règle le temps entre deux diffusions, en millisecondes : 20 au moins.',
        extrait: 'radio.set_interval(200)',
        avancee: true,
      },
      {
        nom: 'listen',
        phrase: 'Écoute les cartes voisines pendant que le programme continue.',
        detail: 'listen(False) arrête l’écoute.',
        extrait: 'radio.listen()',
        avancee: true,
      },
      {
        nom: 'scan',
        phrase: 'Écoute pendant une durée en millisecondes et compte les appareils entendus.',
        detail: 'Le programme attend la fin de l’écoute.',
        extrait: 'nombre = radio.scan(2000)',
        avancee: true,
      },
      {
        nom: 'devices',
        phrase: 'Donne les noms des appareils entendus, le signal le plus fort en premier.',
        detail:
          'Commencer l’écoute avec listen() ou scan() : sans elle, la liste reste vide. Un texte entre parenthèses ne garde que les noms qui commencent par ce texte.',
        extrait: "noms = radio.devices('STeaMi')",
        avancee: true,
      },
      {
        nom: 'received',
        phrase: 'Vrai si cet appareil a diffusé depuis le dernier appel.',
        detail:
          'Commencer l’écoute avec listen() ou scan() : sans elle, le résultat est toujours False.',
        extrait: "if radio.received('STeaMi-37DE'):\n    print('Du nouveau')",
        avancee: true,
      },
      {
        nom: 'value',
        phrase: 'Donne la dernière valeur diffusée par cet appareil, ou None.',
        detail:
          'Commencer l’écoute avec listen() ou scan() : sans elle, le résultat est toujours None.',
        extrait: "valeur = radio.value('STeaMi-37DE')",
        avancee: true,
      },
      {
        nom: 'rssi',
        phrase: 'Donne la force du signal de cet appareil, en dBm, ou None.',
        detail:
          'Commencer l’écoute avec listen() ou scan() : sans elle, le résultat est toujours None. Le nombre est négatif : plus il est proche de 0, plus le signal est fort.',
        extrait: "signal = radio.rssi('STeaMi-37DE')",
        avancee: true,
      },
      {
        nom: 'set_max_age',
        phrase: 'Règle le temps, en millisecondes, avant d’oublier un appareil silencieux.',
        extrait: 'radio.set_max_age(5000)',
        avancee: true,
      },
      {
        nom: 'sniff',
        phrase: 'Écoute les messages de tous les groupes, sans les décoder.',
        detail:
          'Les lire avec receive_frame(). Pendant cette écoute, la radio n’envoie rien ; sniff(False) l’arrête.',
        extrait: 'radio.sniff()',
        avancee: true,
      },
      {
        nom: 'receive_frame',
        phrase: 'Donne le plus ancien message brut entendu avec sniff() et sa force, ou None.',
        extrait: 'brut = radio.receive_frame()',
        avancee: true,
      },
      {
        nom: 'end',
        phrase: 'Arrête les envois et l’écoute.',
        extrait: 'radio.end()',
        avancee: true,
      },
    ],
  },
  {
    id: 'fichier',
    nom: 'Fichier sur la clé USB',
    groupe: ECHANGES,
    module: 'steami',
    classe: 'UsbFile',
    variable: 'fichier',
    phrase: 'Écrit des lignes dans un fichier visible depuis l’ordinateur.',
    page: `${WIKI}/explorer/fichiers/disque-usb`,
    titrePage: 'Fichier du disque USB',
    anciennes: false,
    fonctions: [
      {
        nom: 'write_line',
        phrase: 'Ajoute une ligne au fichier.',
        detail:
          'Le fichier reste dans la carte, même éteinte. Pour voir les nouvelles lignes sur l’ordinateur, débrancher la carte (et sa batterie), puis la rebrancher.',
        extrait: "fichier.write_line('21.5')",
      },
      {
        nom: 'set_name',
        phrase: 'Choisit le nom du fichier, 8 caractères au plus.',
        detail:
          'L’extension compte 3 caractères au plus ; sans la préciser, c’est CSV. Le contenu du fichier ne change pas.',
        extrait: "fichier.set_name('MESURES')",
      },
      {
        nom: 'clear',
        phrase: 'Efface tout le contenu du fichier.',
        detail:
          'Le contenu est perdu. L’effacement prend moins d’une seconde pour un petit fichier, environ 20 secondes pour un fichier plein.',
        extrait: 'fichier.clear()',
      },
      {
        nom: 'is_empty',
        phrase: 'Vrai si le fichier est vide.',
        extrait: "if fichier.is_empty():\n    fichier.write_line('temps,mesure')",
        avancee: true,
      },
    ],
  },
  {
    id: 'attendre',
    nom: 'Attendre et chronométrer',
    groupe: TEMPS,
    module: 'time',
    classe: null,
    variable: null,
    phrase: 'Pauses et mesure du temps.',
    page: null,
    titrePage: null,
    anciennes: false,
    fonctions: [
      {
        nom: 'sleep',
        phrase: 'Attend un nombre de secondes.',
        detail: 'Un nombre à virgule convient : sleep(0.5) attend une demi-seconde.',
        extrait: 'sleep(1)',
      },
      {
        nom: 'sleep_ms',
        phrase: 'Attend un nombre de millisecondes.',
        detail: 'Une seconde compte 1000 millisecondes.',
        extrait: 'sleep_ms(200)',
      },
      {
        nom: 'ticks_ms',
        phrase: 'Donne un compteur en millisecondes, pour mesurer une durée.',
        detail:
          'Ce compteur finit par repartir de 0 : calculer les durées avec ticks_diff(), pas avec une soustraction.',
        extrait: 'debut = ticks_ms()',
      },
      {
        nom: 'ticks_diff',
        phrase: 'Donne la durée entre deux valeurs du compteur : la fin, puis le début.',
        extrait:
          "debut = ticks_ms()\nsleep_ms(500)\nduree = ticks_diff(ticks_ms(), debut)\nprint(duree, 'ms')",
        imports: [
          { module: 'time', nom: 'ticks_ms' },
          { module: 'time', nom: 'sleep_ms' },
        ],
      },
      {
        nom: 'sleep_us',
        phrase: 'Attend un nombre de microsecondes, pour les pauses très courtes.',
        extrait: 'sleep_us(50)',
        avancee: true,
      },
      {
        nom: 'ticks_us',
        phrase: 'Donne un compteur en microsecondes, pour les durées très courtes.',
        extrait: 'debut = ticks_us()',
        avancee: true,
      },
    ],
  },
  {
    id: 'jacdac-bouton',
    nom: 'Bouton carré',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'KeycapButton',
    variable: 'bouton',
    phrase: 'Le bouton carré à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/boutons`,
    titrePage: 'Boutons',
    anciennes: false,
    fonctions: appuisJacdac('bouton'),
  },
  {
    id: 'jacdac-bouton-rotatif',
    nom: 'Bouton rotatif',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'RotaryButton',
    variable: 'molette',
    phrase: 'Le bouton à tourner et à enfoncer, à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/boutons`,
    titrePage: 'Boutons',
    anciennes: false,
    fonctions: [
      {
        nom: 'position',
        phrase: 'Donne la position, en crans : 20 par tour.',
        detail: 'Elle augmente dans le sens des aiguilles d’une montre et diminue dans l’autre.',
        extrait: 'crans = molette.position()',
      },
      ...appuisJacdac('molette'),
    ],
  },
  {
    id: 'jacdac-curseur',
    nom: 'Curseur',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'Slider',
    variable: 'curseur',
    phrase: 'Le curseur à glisser, à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/curseur`,
    titrePage: 'Curseur',
    anciennes: false,
    fonctions: [
      {
        nom: 'position',
        phrase: 'Donne la position en %, de 0 à 100.',
        detail: 'Le résultat est nan si le curseur n’est pas branché.',
        extrait: 'position = curseur.position()',
      },
    ],
  },
  {
    id: 'jacdac-anneau',
    nom: 'Anneau de LED',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'RgbRing',
    variable: 'anneau',
    phrase: 'L’anneau de LED de couleur à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/anneau`,
    titrePage: 'Anneau de LED',
    anciennes: false,
    fonctions: [
      {
        nom: 'fill',
        phrase: 'Allume tout l’anneau d’une couleur : (rouge, vert, bleu), de 0 à 255.',
        extrait: 'anneau.fill((0, 0, 255))',
      },
      { nom: 'clear', phrase: 'Éteint l’anneau.', extrait: 'anneau.clear()' },
      {
        nom: 'set_pixel',
        phrase: 'Prépare la couleur d’une seule LED, sans l’allumer encore.',
        detail:
          'La première LED porte le numéro 0. La couleur apparaît à l’appel de show() : préparer plusieurs LED, puis les montrer ensemble.',
        extrait: 'anneau.set_pixel(0, (255, 0, 0))\nanneau.show()',
      },
      {
        nom: 'show',
        phrase: 'Envoie à l’anneau les couleurs préparées avec set_pixel().',
        extrait: 'anneau.show()',
      },
      {
        nom: 'set_brightness',
        phrase: 'Règle la luminosité en %, de 0 à 100.',
        detail: 'Elle vaut environ 10 % au départ : de près, les LED éblouissent vite.',
        extrait: 'anneau.set_brightness(20)',
      },
      {
        nom: 'num_pixels',
        phrase: 'Donne le nombre de LED de l’anneau.',
        extrait: 'nombre = anneau.num_pixels()',
        avancee: true,
      },
    ],
  },
  {
    id: 'jacdac-lumiere',
    nom: 'Capteur de lumière',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'LightSensor',
    variable: 'capteur_lumiere',
    phrase: 'Le capteur de lumière à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/lumiere`,
    titrePage: 'Capteur de lumière',
    anciennes: false,
    fonctions: [
      {
        nom: 'light_level',
        phrase: 'Donne la lumière reçue en %, de 0 (obscurité) à 100.',
        detail: 'Le résultat est nan si le capteur n’est pas branché.',
        extrait: 'mesure = capteur_lumiere.light_level()',
      },
    ],
  },
  {
    id: 'jacdac-aimant',
    nom: 'Capteur d’aimant',
    groupe: JACDAC,
    module: 'jacdac',
    classe: 'MagnetSensor',
    variable: 'capteur_aimant',
    phrase: 'Le capteur d’aimant à brancher sur le connecteur Jacdac.',
    page: `${WIKI}/parcours/jacdac/aimant`,
    titrePage: 'Capteur d’aimant',
    anciennes: false,
    fonctions: [
      {
        nom: 'is_detected',
        phrase: 'Vrai tant qu’un aimant est proche.',
        extrait: "if capteur_aimant.is_detected():\n    print('Aimant présent')",
      },
      {
        nom: 'was_detected',
        phrase: 'Vrai une fois par arrivée d’un aimant, depuis le dernier appel.',
        extrait: "if capteur_aimant.was_detected():\n    print('Un aimant arrive')",
      },
      {
        nom: 'strength',
        phrase: 'Donne la force de l’aimant en %, de 0 à 100.',
        detail: 'En dessous d’environ 12 %, le résultat est 0.',
        extrait: 'force = capteur_aimant.strength()',
      },
    ],
  },
  base('variables', 'Variables', 'Garder une valeur sous un nom, pour la réutiliser.', [
    {
      nom: 'Créer une variable',
      phrase: 'Donne un nom à une valeur. Le signe = range la valeur de droite sous ce nom.',
      detail: 'Un nom s’écrit sans espace ni accent, et ne commence pas par un chiffre.',
      extrait: 'score = 0\nprint(score)',
    },
    {
      nom: 'Changer une variable',
      phrase: 'Calcule une nouvelle valeur à partir de l’ancienne.',
      detail: 'score += 1 est une écriture courte de score = score + 1.',
      extrait: 'score = 10\nscore += 1\nprint(score)',
    },
    {
      nom: 'Vrai ou faux',
      phrase: 'Une variable peut valoir True (vrai) ou False (faux).',
      extrait: 'en_marche = True\nen_marche = not en_marche\nprint(en_marche)',
    },
  ]),
  base('conditions', 'Conditions', 'Choisir quoi faire selon une situation.', [
    {
      nom: 'Si',
      phrase: 'Exécute les lignes décalées seulement si la condition est vraie.',
      detail: 'La ligne du if finit par deux-points ; les lignes suivantes sont décalées.',
      extrait: "age = 15\nif age >= 15:\n    print('15 ans ou plus')",
    },
    {
      nom: 'Si, sinon',
      phrase: 'Choisit entre deux actions.',
      extrait: "score = 7\nif score >= 10:\n    print('Gagné')\nelse:\n    print('Perdu')",
    },
    {
      nom: 'Plusieurs cas',
      phrase: 'Teste les cas l’un après l’autre et garde le premier qui est vrai.',
      extrait:
        "note = 12\nif note >= 16:\n    print('Très bien')\nelif note >= 10:\n    print('Bien')\nelse:\n    print('À revoir')",
    },
    {
      nom: 'Comparer',
      phrase: 'Compare deux valeurs avec ==, !=, <, >, <= ou >=.',
      detail:
        'Une égalité se teste avec deux signes égal (==). Un seul signe donne une valeur à une variable.',
      extrait: "nombre = 5\nif nombre == 5:\n    print('Égal à 5')",
    },
    {
      nom: 'Et, ou, non',
      phrase: 'Combine des conditions avec and (et), or (ou) et not (non).',
      extrait: "nombre = 5\nif nombre > 0 and nombre < 10:\n    print('Entre 0 et 10')",
    },
  ]),
  base('boucles', 'Boucles', 'Répéter des lignes.', [
    {
      nom: 'Répéter un nombre de fois',
      phrase: 'Répète les lignes décalées. La variable compte à partir de 0.',
      detail: 'range(5) donne 0, 1, 2, 3 et 4 : cinq tours, sans le nombre 5.',
      extrait: 'for i in range(5):\n    print(i)',
    },
    {
      nom: 'Répéter tant que',
      phrase: 'Répète tant que la condition reste vraie.',
      detail: 'Si la condition ne devient jamais fausse, la boucle ne s’arrête pas.',
      extrait: "compte = 3\nwhile compte > 0:\n    print(compte)\n    compte -= 1\nprint('Partez')",
    },
    {
      nom: 'Répéter sans fin',
      phrase: 'Répète jusqu’à l’arrêt du programme.',
      detail: 'sleep(1) attend une seconde entre deux tours.',
      extrait: "while True:\n    print('Encore un tour')\n    sleep(1)",
      imports: [{ module: 'time', nom: 'sleep' }],
    },
    {
      nom: 'Sortir d’une boucle',
      phrase: 'Arrête la boucle tout de suite avec break, avant la fin prévue.',
      detail: 'Le programme continue avec la ligne qui suit la boucle.',
      extrait: 'for nombre in range(10):\n    if nombre == 3:\n        break\n    print(nombre)',
    },
    {
      nom: 'Parcourir une liste',
      phrase: 'Répète les lignes décalées pour chaque élément d’une liste.',
      extrait: "for prenom in ['Lina', 'Hugo', 'Awa']:\n    print(prenom)",
    },
  ]),
  base('listes', 'Listes', 'Garder plusieurs valeurs sous un seul nom.', [
    {
      nom: 'Créer une liste',
      phrase: 'Écrit les valeurs entre crochets, séparées par des virgules.',
      extrait: 'mesures = [12, 15, 9]\nprint(mesures)',
    },
    {
      nom: 'Lire un élément',
      phrase: 'Donne un élément d’après son numéro. Le premier porte le numéro 0.',
      detail: 'Le numéro -1 donne le dernier élément.',
      extrait: 'mesures = [12, 15, 9]\nprint(mesures[0])\nprint(mesures[-1])',
    },
    {
      nom: 'Ajouter un élément',
      phrase: 'Ajoute une valeur à la fin de la liste, avec append().',
      extrait: 'mesures = []\nmesures.append(12)\nmesures.append(15)\nprint(mesures)',
    },
    {
      nom: 'Compter les éléments',
      phrase: 'Donne le nombre d’éléments de la liste, avec len().',
      extrait: 'mesures = [12, 15, 9]\nprint(len(mesures))',
    },
    {
      nom: 'Calculer une moyenne',
      phrase: 'Divise la somme des valeurs par leur nombre.',
      detail: 'min() et max() donnent la plus petite et la plus grande valeur.',
      extrait: 'mesures = [12, 15, 9]\nmoyenne = sum(mesures) / len(mesures)\nprint(moyenne)',
    },
  ]),
  base('fonctions', 'Fonctions', 'Donner un nom à un groupe de lignes, pour les réutiliser.', [
    {
      nom: 'Créer une fonction',
      phrase: 'Range des lignes sous un nom. Elles s’exécutent à chaque appel.',
      extrait: "def saluer():\n    print('Bonjour')\n\nsaluer()",
    },
    {
      nom: 'Donner un paramètre',
      phrase: 'Transmet une valeur à la fonction, entre les parenthèses.',
      extrait: "def saluer(prenom):\n    print('Bonjour', prenom)\n\nsaluer('Lina')",
    },
    {
      nom: 'Renvoyer un résultat',
      phrase: 'Termine la fonction et donne une valeur au programme.',
      extrait: 'def aire(largeur, hauteur):\n    return largeur * hauteur\n\nprint(aire(4, 3))',
    },
  ]),
  base('texte', 'Texte', 'Écrire et assembler des textes.', [
    {
      nom: 'Afficher',
      phrase: 'Écrit dans la console avec print(). Une virgule sépare plusieurs valeurs.',
      extrait: "score = 12\nprint('Score :', score)",
    },
    {
      nom: 'Insérer une valeur',
      phrase: 'Place des variables dans un texte, entre accolades.',
      detail: 'La lettre f se place juste avant le guillemet.',
      extrait: "prenom = 'Lina'\nscore = 12\nprint(f'{prenom} a {score} points')",
    },
    {
      nom: 'Choisir les décimales',
      phrase: 'Affiche un nombre avec une quantité fixe de chiffres après la virgule.',
      detail: 'Après deux-points, .1f garde un chiffre après la virgule, .2f en garde deux.',
      extrait: "mesure = 21.4567\nprint(f'{mesure:.1f} degrés')",
    },
    {
      nom: 'Texte et nombre',
      phrase: 'Transforme un nombre en texte avec str(), un texte en nombre avec int().',
      detail: 'float() transforme un texte en nombre à virgule.',
      extrait: "texte = str(12)\nnombre = int('30')\nprint(texte + ' points')\nprint(nombre + 1)",
    },
    {
      nom: 'Poser une question',
      phrase: 'Attend une réponse dans la console, avec input().',
      detail: 'La réponse est un texte : int() la transforme en nombre pour faire un calcul.',
      extrait: "age = int(input('Âge ? '))\nprint('Dans un an :', age + 1, 'ans')",
    },
  ]),
  base('nombres', 'Nombres et hasard', 'Calculer et tirer au sort.', [
    {
      nom: 'Calculer',
      phrase: 'Additionne (+), soustrait (-), multiplie (*) ou divise (/).',
      detail: 'Deux étoiles calculent une puissance : 2 ** 3 vaut 8.',
      extrait: 'total = (12 + 8) / 4\nprint(total)',
    },
    {
      nom: 'Quotient et reste',
      phrase: 'Donne le quotient entier avec // et le reste avec %.',
      extrait: "secondes = 135\nprint(secondes // 60, 'min', secondes % 60, 's')",
    },
    {
      nom: 'Arrondir',
      phrase: 'Arrondit un nombre avec round(), au nombre de décimales voulu.',
      extrait: 'mesure = 21.4567\nprint(round(mesure, 1))',
    },
    {
      nom: 'Nombre au hasard',
      phrase: 'Tire un nombre entier entre deux bornes, bornes comprises.',
      extrait: 'de = randint(1, 6)\nprint(de)',
      imports: [{ module: 'random', nom: 'randint' }],
    },
    {
      nom: 'Choix au hasard',
      phrase: 'Tire un élément d’une liste.',
      extrait: "gagnant = choice(['Lina', 'Hugo', 'Awa'])\nprint(gagnant)",
      imports: [{ module: 'random', nom: 'choice' }],
    },
    {
      nom: 'Racine carrée',
      phrase: 'Calcule la racine carrée d’un nombre positif.',
      extrait: 'cote = sqrt(25)\nprint(cote)',
      imports: [{ module: 'math', nom: 'sqrt' }],
    },
    {
      nom: 'Nombre pi',
      phrase: 'Donne la valeur de pi, par exemple pour le périmètre d’un cercle.',
      extrait: 'rayon = 5\nperimetre = 2 * pi * rayon\nprint(perimetre)',
      imports: [{ module: 'math', nom: 'pi' }],
    },
  ]),
  base('commentaires', 'Commentaires', 'Écrire des notes que la carte n’exécute pas.', [
    {
      nom: 'Commenter une ligne',
      phrase: 'Après le signe #, le reste de la ligne est ignoré.',
      extrait: "# Affiche un message au démarrage\nprint('Bonjour')",
    },
    {
      nom: 'Désactiver une ligne',
      phrase: 'Un # au début d’une ligne l’empêche de s’exécuter, sans la supprimer.',
      extrait: "print('Cette ligne est exécutée')\n# print('Celle-ci est ignorée')",
    },
  ]),
];

// The methods that the classes of a module share, by module: their meaning holds
// for these classes only.
export const PHRASES_COMMUNES = {
  steami: {
    begin:
      'Démarre le composant. Vrai s’il répond. Facultatif : la première utilisation le démarre aussi.',
    is_available: 'Vrai si le composant a bien démarré. Faux avant sa première utilisation.',
    error:
      'Donne la cause du problème, en anglais, ou un texte vide si tout va bien. Avant la première utilisation, « not started » est normal.',
    status: 'Donne l’état du composant : Status.OK s’il a bien démarré.',
    chip: 'Donne le nom de la puce utilisée, ou un texte vide s’il n’y en a pas.',
  },
  jacdac: {
    is_connected: 'Vrai si le module est branché et répond.',
    identify: 'Fait clignoter la LED du module, s’il en a une, pour le repérer.',
    device_id: 'Donne l’identifiant du module, ou None s’il n’est pas branché.',
    choose:
      'Attend un geste sur un module et donne l’objet de ce module. Utile avec plusieurs modules du même type.',
  },
};
