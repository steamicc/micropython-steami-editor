// Scenarios of the "activites" examples (LED, Dino Steam, Snake, Puissance 4, servo and the
// KS4034F robot, which the simulated board does not have: its examples say so and end; and
// those of the radio, with the other boards that they talk to: scenario.mjs, cartes).
import { groupe } from '../scripts/scenario.mjs';
const SANS_ROBOT = [
  { texte: "Robot KS4034F introuvable (pas de réponse à l'adresse I2C 0x30)" },
  { fin: true },
];

// A press of the D-PAD long enough for a menu that reads the buttons every 150 ms.
// Then a pause: the menu draws itself again before it reads the next one.
const appui = (carte, bouton) => [
  { tenir: bouton, carte },
  { attendre: 300 },
  { relacher: bouton, carte },
  { attendre: 700 },
];
// The board has started; its buttons are read a little later.
const demarree = (carte) => [{ texte: '[STeaMi] Board V1c', carte }, { attendre: 1500 }];
// The menus of the beacons: BALISE (the second line), then Beacon_M1, M2 or M3.
const balise = (carte, rang) => [
  ...demarree(carte),
  ...appui(carte, 'DOWN'),
  ...appui(carte, 'RIGHT'),
  ...Array.from({ length: rang - 1 }, () => appui(carte, 'DOWN')).flat(),
  ...appui(carte, 'RIGHT'),
  { texte: `Mode balise : annonce sous le nom Beacon_M${rang}`, carte },
];
// Their scans and their advertisements take turns: seconds before a board hears another.
const LONG = 15_000;
// Six boards at once share the processor of the trial: slower.
const TRES_LONG = 30_000;

// A central that finds the peripheral, connects with MENU, writes its name and reads the
// distance each second. The list of the menu is that of the scan before: the next one has
// started when it is there. connecte, deconnecte: steps of the peripheral once it has the
// name, and once it advertises again.
const trouver = [
  { texte: 'Trouvé : STeaMi-', carte: 'central', delai: LONG },
  { texte: '--- Scan en cours ---', carte: 'central' },
  { appuyer: 'MENU', carte: 'central' },
  { texte: 'Connexion à STeaMi-', carte: 'central' },
  { texte: 'Nom envoyé : Client-', carte: 'central', delai: LONG },
  { texte: 'Connexion de Device(', carte: 'peripherique' },
  { texte: 'Nom du client reçu : Client-', carte: 'peripherique' },
];
const dialogue = ({ connecte, deconnecte }) => [
  { regler: { distance: 320 }, carte: 'peripherique' },
  { texte: 'Nom de la carte : STeaMi-', carte: 'peripherique' },
  { texte: 'Nom du central : Client-', carte: 'central' },
  ...trouver,
  { texte: 'Distance: 320', carte: 'central' },
  { regler: { distance: 850 }, carte: 'peripherique' },
  { texte: 'Distance: 850', carte: 'central' },
  ...connecte,
  { appuyer: 'MENU', carte: 'central' },
  { texte: 'Déconnexion...', carte: 'central' },
  { texte: 'Déconnecté', carte: 'central' },
  ...deconnecte,
  ...trouver,
  { texte: 'Distance: 850', carte: 'central' },
];

// The screen of the thermometer scanner without its clock, at the bottom.
const SANS_HORLOGE = [0, 186];
// A button held until the screen shows what it does: the program reads them every 100 ms, but
// not while it draws.
const jusquaLEcran = (bouton) => [
  { tenir: bouton },
  { ecran: 'change', lignes: SANS_HORLOGE },
  { relacher: bouton },
  { attendre: 500 },
];

export default {
  ...Object.fromEntries(
    ['simple', 'complete', 'control-motors', 'line-follower', 'servo-scanner', 'ultrasonic'].map(
      (nom) => [`activites/robot-ks4034f-${nom}`, SANS_ROBOT],
    ),
  ),
  // The software servo of pyb.Timer on P0: from 1 ms to 2 ms, then back.
  'activites/pwm-servo-sweep': [
    { ajouter: 'servo', appareil: 'servo' },
    { texte: 'Angle :   0°' },
    { montre: { bras1: 0 }, appareil: 'servo' },
    { texte: 'Angle : 180°', delai: 10000 },
    { montre: { bras1: 180 }, appareil: 'servo' },
    { texte: 'Retour au centre', delai: 15000 },
    { montre: { bras1: 90 }, appareil: 'servo' },
    { fin: true },
  ],
  'activites/dino-steam': [
    { ecran: 'change' }, // the start screen
    { appuyer: 'MENU' },
    { ecran: 'change' }, // the game
    { appuyer: 'A' }, // small jump
    { attendre: 500 },
    { appuyer: 'B' }, // big jump
    { attendre: 300 },
    { appuyer: 'MENU' }, // pause
    { ecran: 'change' },
    { appuyer: 'MENU' }, // resume
    { ecran: 'change' },
    // no more jump: the cactus ends the game
    { ecran: 'fige', delai: 10000 }, // the game over screen
    { appuyer: 'MENU' }, // plays again
    { ecran: 'change' },
  ],
  'activites/led-basic-toggle': [
    { led: 'bleue' },
    { led: 'rouge' }, // each LED goes off as the next one goes on, with no gap
    { led: 'verte' },
    { led: 'eteinte' },
    { fin: true },
  ],
  'activites/led-blink': [
    { ecran: 'change' },
    { led: 'rouge' },
    { led: 'eteinte' },
    { led: 'verte' },
    { led: 'eteinte' },
    { led: 'bleue' },
    { led: 'eteinte' },
    { led: 'jaune' }, // red and green
    { ecran: 'change' },
    { led: 'eteinte' },
    { led: 'magenta' }, // red and blue
    { led: 'eteinte' },
    { led: 'cyan' }, // green and blue
    { led: 'eteinte' },
    { led: 'blanche' },
    { led: 'eteinte' },
    { led: 'rouge' }, // and it starts again
  ],
  'activites/snake': [
    { ecran: 'change' },
    { appuyer: 'MENU' },
    { ecran: 'change' },
    { attendre: 400 },
    { appuyer: 'A' }, // turns right: goes down
    { attendre: 400 },
    { appuyer: 'B' }, // turns left: goes right again
    { ecran: 'change' },
    // goes straight on until the edge of the circle: game over
    { ecran: 'fige', delai: 10000 },
    { appuyer: 'MENU' }, // plays again
    { ecran: 'change' },
  ],
  'activites/tic-tac-toe': [
    { ecran: 'change' },
    { appuyer: 'MENU' }, // starts
    { ecran: 'change' },
    // Cross plays column 1 four times, Circle column 2 three times: a vertical line
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'A' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'B' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'A' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'B' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'A' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { attendre: 150 },
    { appuyer: 'B' },
    { attendre: 150 },
    { appuyer: 'MENU' },
    { ecran: 'change' }, // Cross wins
    { appuyer: 'MENU' }, // plays again
    { ecran: 'change' },
  ],
  // The calibrations: the zone of a prepared V1c holds none. They measure and print; the
  // last one saves the offset in the config zone.
  'activites/calibration-accelerometre': [
    { texte: "Aucune calibration de l'accéléromètre n'est enregistrée sur la carte." },
    { appuyer: 'A' },
    { texte: 'Écart (g)    : x=0.000 y=0.000 z=0.000' },
    { attendre: 3000 },
    { regler: { tangage: 180 } },
    { appuyer: 'B' },
    { texte: 'Axe z : gain=1.0000 décalage=0.0000 g.', delai: 8000 },
  ],
  'activites/calibration-boussole': [
    { texte: "Aucune calibration de la boussole n'est enregistrée sur la carte." },
    { appuyer: 'A' },
    { regler: { cap: 90 } },
    { attendre: 3000 },
    { regler: { cap: 180 } },
    { attendre: 3000 },
    { regler: { cap: 270 } },
    { attendre: 3000 },
    { regler: { cap: 0 } },
    { texte: 'Centre (écart à corriger) : x=0.0 y=0.0 µT', delai: 15000 },
  ],
  'activites/calibration-microphone': [
    { texte: "Aucune calibration du microphone n'est enregistrée sur la carte." },
    { appuyer: 'MENU' },
    { texte: 'Mesure moyenne : 40.0 dB SPL', delai: 8000 },
    { appuyer: 'B' },
    { appuyer: 'MENU' },
    { texte: 'Mesure 40.0 dB, référence 41 dB : écart = -1.0 dB.' },
  ],
  'activites/calibration-temperature': [
    { texte: "Aucune calibration de température n'est enregistrée pour le bme280 sur la carte." },
    { texte: 'Mesure : 21.50 °C' },
    { appuyer: 'MENU' },
    { appuyer: 'B' },
    { appuyer: 'MENU' },
    { texte: 'Mesure 21.50 °C, référence 21.6 °C : écart = -0.10 °C.' },
  ],
  'activites/calibration-temperature-reference': [
    { texte: 'puis MENU.' },
    { attendre: 11000 },
    { appuyer: 'MENU' },
    { texte: 'Capteur bme280 : 21.50 °C (moyenne sur 10 s)' },
    { appuyer: 'B' },
    { appuyer: 'MENU' },
    { texte: 'Référence 21.6 °C : décalage à enregistrer = +0.10 °C (gain 1).' },
    { appuyer: 'A' },
    { texte: 'Enregistré et relu : bme280 gain=1.0000 décalage=+0.10 °C.' },
    { fin: true },
  ],

  // Radio, alone.
  'activites/battery-ble-mode': [
    { texte: '>> TÉMOIN (repos)' },
    { texte: '[TÉMOIN] Consommation :', delai: LONG },
    { texte: '>> Annonce rapide (intervalle 100 ms)' },
    { texte: '[ADV RAPIDE] Consommation :', delai: LONG },
    { texte: '>> Annonce lente (intervalle 1 s)' },
    { texte: '[ADV LENT] Consommation :', delai: LONG },
  ],
  // The beacon, heard by a scan.
  'activites/ble-beacon': {
    cartes: { voisins: 'communication/ble-voisins' },
    retards: { voisins: 1000 },
    etapes: [
      { texte: 'Nom de la carte : STeaMi-' },
      { ecran: 'change' },
      { distance: { moi: 0.5 }, carte: 'voisins' },
      { texte: '-55 dBm STeaMi-', carte: 'voisins', delai: 10_000 },
    ],
  },
  // Two Xiaomi thermometers, one after the other. As long as nobody sets them, only a button or
  // a new thermometer changes the screen, apart from its clock.
  'activites/ble-thermometer-scanner': [
    { ajouter: 'thermometre-xiaomi', appareil: 'dedans' },
    { texte: '---Début du scan---' },
    { ecran: 'change' }, // « Recherche... »
    { texte: ' : 21.0 C, 50.0 %, pile 90 %', delai: LONG },
    { texte: '-> ATC_', delai: LONG }, // its name, from the scan response
    { ecran: 'change', lignes: SANS_HORLOGE, delai: LONG }, // 1/1, its name, its temperature
    { ecran: 'fige', lignes: SANS_HORLOGE },
    { ajouter: 'thermometre-xiaomi', appareil: 'dehors' },
    { ecran: 'change', lignes: [0, 52], delai: LONG }, // 1/2
    ...jusquaLEcran('A'), // the other one
    ...jusquaLEcran('A'), // the first one again
    ...jusquaLEcran('B'), // humidity
    ...jusquaLEcran('B'), // voltage
    ...jusquaLEcran('B'), // battery
    ...jusquaLEcran('B'), // temperature
    { regler: { temperature: -5.5, humidite: 80 }, appareil: 'dehors' },
    { texte: ' : -5.5 C, 80.0 %, pile 90 %', delai: LONG },
    { regler: { temperature: 25.5, pile: 40 }, appareil: 'dedans' },
    { texte: ' : 25.5 C, 50.0 %, pile 40 %', delai: LONG },
    { ecran: 'change', lignes: SANS_HORLOGE }, // the curve
  ],
  // The BLE menu (the last one, before LED): a scan finds the beacon.
  'activites/demo': {
    cartes: { balise: 'activites/ble-beacon' },
    etapes: [
      { texte: '> LED' },
      { appuyer: 'A' },
      { texte: '> BLE' },
      { appuyer: 'MENU' },
      { texte: '--- BLE ---' },
      { appuyer: 'MENU' },
      { texte: 'DÉBUT DU SCAN BLE' },
      { texte: 'RÉSULTATS DU SCAN BLE' },
      { texte: '1/1 : ' },
      { texte: 'rssi=-64 nom=STeaMi-' },
    ],
  },
  // Each board measures between scans and advertisements; the second one starts so late that
  // it scans while the first one advertises.
  'activites/battery-ble-scan-adv': {
    cartes: { autre: 'activites/battery-ble-scan-adv' },
    retards: { moi: 7000 },
    etapes: [
      { texte: '[Conso TÉMOIN]', delai: LONG },
      { texte: '>> SCAN : début' },
      { texte: 'Reçu de STeaMi-', delai: LONG },
      { texte: '[Conso SCAN]', delai: LONG },
      { texte: '>> ADV : début' },
      { texte: 'Annonce terminée. Valeur aléatoire envoyée :', delai: LONG },
    ],
  },

  // Two boards connected, twice. The peripheral says on its screen that it has no client any
  // more, or measures its advertisement again.
  ...groupe(
    {
      central: 'activites/ble-steami-talk-central',
      peripherique: 'activites/ble-steami-talk-peripheral',
    },
    dialogue({
      connecte: [{ ecran: 'fige', carte: 'peripherique' }],
      deconnecte: [{ ecran: 'change', carte: 'peripherique' }],
    }),
  )('central', 'peripherique'),
  ...groupe(
    {
      central: 'activites/battery-ble-talk-central',
      peripherique: 'activites/battery-ble-talk-peripheral',
    },
    dialogue({
      connecte: [{ texte: '[Connexion] Moyenne', carte: 'peripherique', delai: LONG }],
      deconnecte: [{ texte: '[Annonce] Moyenne', carte: 'peripherique', delai: LONG }],
    }),
  )('central', 'peripherique'),

  // Hot and cold: the treasure chosen with UP then RIGHT, the seeker with RIGHT. It gets warm
  // close to the treasure, and cold far from it.
  ...groupe({ chercheur: 'activites/ble-hot-cold', tresor: 'activites/ble-hot-cold' }, [
    ...demarree('tresor'),
    ...demarree('chercheur'),
    ...appui('tresor', 'UP'),
    ...appui('tresor', 'RIGHT'),
    { texte: 'Mode trésor : annonce sous le nom Beacon_M1', carte: 'tresor' },
    ...appui('chercheur', 'RIGHT'),
    { distance: { tresor: 0.1 }, carte: 'chercheur' },
    { texte: '-> BRÛLANT', carte: 'chercheur', delai: LONG },
    { distance: { tresor: 10 }, carte: 'chercheur' },
    { texte: '-> FROID', carte: 'chercheur', delai: LONG },
  ])('chercheur'),
  // UP held during the countdown: the beacon; the other one scans.
  ...groupe({ scanner: 'activites/ble-rssi-proximity', balise: 'activites/ble-rssi-proximity' }, [
    { texte: 'Tenir le bouton HAUT', carte: 'balise' },
    { tenir: 'UP', carte: 'balise' },
    { texte: 'Bouton HAUT tenu -> mode BALISE', carte: 'balise', delai: LONG },
    { relacher: 'UP', carte: 'balise' },
    { texte: 'Mode balise : annonce sous le nom Beacon_M1', carte: 'balise' },
    { texte: 'Bouton HAUT relâché -> mode SCANNER', carte: 'scanner', delai: LONG },
    { texte: 'RSSI : -64 dBm', carte: 'scanner', delai: LONG },
    { distance: { balise: 0.5 }, carte: 'scanner' },
    { texte: 'RSSI : -55 dBm', carte: 'scanner', delai: LONG },
  ])('scanner'),
  // A point of the map: the RSSI of the three beacons, at their distances, in the file.
  ...groupe(
    {
      scanner: 'activites/ble-room-mapper',
      m1: 'activites/ble-room-mapper',
      m2: 'activites/ble-room-mapper',
      m3: 'activites/ble-room-mapper',
    },
    [
      ...balise('m1', 1),
      ...balise('m2', 2),
      ...balise('m3', 3),
      { distance: { m1: 0.5, m2: 2, m3: 4 }, carte: 'scanner' },
      ...demarree('scanner'),
      ...appui('scanner', 'RIGHT'),
      { attendre: 3000 },
      ...appui('scanner', 'RIGHT'),
      { texte: '1,Beacon_M', carte: 'scanner' },
      { fichier: '1,Beacon_M1,-55', carte: 'scanner' },
      { fichier: '1,Beacon_M2,-73', carte: 'scanner' },
      { fichier: '1,Beacon_M3,-82', carte: 'scanner' },
      ...appui('scanner', 'LEFT'),
      { ecran: 'change', carte: 'scanner' },
    ],
  )('scanner'),
  // The mobile board hears the three beacons.
  ...groupe(
    {
      mobile: 'activites/ble-trilateration',
      m1: 'activites/ble-trilateration',
      m2: 'activites/ble-trilateration',
      m3: 'activites/ble-trilateration',
    },
    [
      ...balise('m1', 1),
      ...balise('m2', 2),
      ...balise('m3', 3),
      ...demarree('mobile'),
      ...appui('mobile', 'RIGHT'),
      { texte: "RSSI: {'Beacon_M", carte: 'mobile', delai: LONG },
      { texte: 'Beacon_M1', carte: 'mobile', delai: LONG },
    ],
  )('mobile'),
  // Two boards a little apart in time: each hears the distance of the other.
  ...groupe(
    { a: 'activites/ble-steami-adv', b: 'activites/ble-steami-adv' },
    [
      { regler: { distance: 320 }, carte: 'a' },
      { regler: { distance: 640 }, carte: 'b' },
      { texte: 'Nom de la carte : STeaMi-', carte: 'a' },
      { texte: ' : 320 mm', carte: 'b', delai: LONG },
      { texte: ' : 640 mm', carte: 'a', delai: LONG },
    ],
    { b: 450 },
  )('a'),

  // Scenario 1: the sensor, the relay that makes a command of its distance, and the actuator.
  ...groupe(
    {
      capteur: 'activites/scenario-1-peripheral-1',
      relais: 'activites/scenario-1-relay',
      actionneur: 'activites/scenario-1-peripheral-2',
    },
    [
      { regler: { distance: 200 }, carte: 'capteur' },
      { texte: 'Nom de la carte : STeaMi-S', carte: 'capteur' },
      { texte: 'Reçu de STeaMi-S : 200 mm', carte: 'relais', delai: LONG },
      { texte: 'Présence détectée !', carte: 'actionneur', delai: LONG },
      { regler: { distance: 800 }, carte: 'capteur' },
      { texte: 'Reçu de STeaMi-S : 800 mm', carte: 'relais', delai: LONG },
      { texte: 'Aucune présence détectée.', carte: 'actionneur', delai: LONG },
    ],
  )('capteur', 'relais', 'actionneur'),
  // Scenario 2: two relays in a row; 450 mm is code 1, the green LED.
  ...groupe(
    {
      capteur: 'activites/scenario-2-peripheral-1',
      r1: 'activites/scenario-2-relay-1',
      r2: 'activites/scenario-2-relay-2',
      actionneur: 'activites/scenario-2-peripheral-2',
    },
    [
      { regler: { distance: 450 }, carte: 'capteur' },
      { texte: 'Nom de la carte : STeaMi-S', carte: 'capteur' },
      { texte: 'STeaMi-R1 annonce la distance : 450 mm', carte: 'r1', delai: LONG },
      { texte: 'STeaMi-R2 annonce la présence : 1', carte: 'r2', delai: LONG },
      { texte: 'Présence détectée entre 300 mm et 600 mm !', carte: 'actionneur', delai: LONG },
    ],
  )('capteur', 'r1', 'r2', 'actionneur'),
  // Scenario 3: the mesh; each peripheral receives the distance of the previous one, through
  // a relay.
  ...groupe(
    {
      p1: 'activites/scenario-3-peripheral-1',
      p2: 'activites/scenario-3-peripheral-2',
      p3: 'activites/scenario-3-peripheral-3',
      r1: 'activites/scenario-3-relay-1',
      r2: 'activites/scenario-3-relay-2',
      r3: 'activites/scenario-3-relay-3',
    },
    [
      { regler: { distance: 250 }, carte: 'p1' },
      { regler: { distance: 250 }, carte: 'p2' },
      { regler: { distance: 250 }, carte: 'p3' },
      { texte: 'Relais STeaMi-R1 actif', carte: 'r1' },
      { texte: 'STeaMi-P2 a reçu 250 mm de STeaMi-P1 via STeaMi-R', carte: 'p2', delai: TRES_LONG },
      { texte: 'STeaMi-P3 a reçu 250 mm de STeaMi-P2 via STeaMi-R', carte: 'p3', delai: TRES_LONG },
      { texte: 'STeaMi-P1 a reçu 250 mm de STeaMi-P3 via STeaMi-R', carte: 'p1', delai: TRES_LONG },
      { led: 'verte', carte: 'p1', delai: TRES_LONG },
      { texte: ' relaie 250 mm de STeaMi-P', carte: 'r1', delai: TRES_LONG },
    ],
    // Started at once, the boards keep in step (1.5 s for each peripheral): all three
    // advertise together, and a message can take more than 30 s. A third of the period apart,
    // and the relays apart too, 2 s are enough.
    { p2: 500, p3: 1000, r2: 350, r3: 700 },
  )('p1', 'p2', 'p3', 'r1', 'r2', 'r3'),
};
