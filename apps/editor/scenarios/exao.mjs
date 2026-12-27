// Scenarios of the experiments (exao/): the pupil sets what the sensor measures, starts with A,
// and reads the lines of the CSV file, which the console gives too. The file is empty at the
// start: the first line is that of the names. A module that the program looks for takes 0.6 s,
// hence the wait before the first press, since no text says that it is ready.
//
// A magnet that goes by, a mass that swings or climbs: the steps set the sensor again and again,
// at a rhythm that the machine may only slow down. The results are thus told to the digit that
// this leaves.
const PRET_MS = 1500;
// The rows of the title.
const TITRE = [0, 60];

// The magnet goes by the Magnet Sensor, n times, one every 2 * ms.
const passages = (n, ms) =>
  Array.from({ length: n }, () => [
    { regler: { MagnetSensor1: 50 } },
    { attendre: ms },
    { regler: { MagnetSensor1: 0 } },
    { attendre: ms },
  ]).flat();

// The distance goes from one value to the other (mm), in n steps of ms each.
const trajet = (de, a, n, ms) =>
  Array.from({ length: n }, (_, i) => [
    { regler: { distance: de + ((a - de) * (i + 1)) / n } },
    { attendre: ms },
  ]).flat();

export default {
  // The board alone.
  'exao/temps-reaction': [
    { texte: 'essai;signal;distraction;temps_ms' },
    { ecran: 'change' },
    { attendre: PRET_MS },
    { appuyer: 'RIGHT' }, // the light, not the sound
    { ecran: 'change' },
    { appuyer: 'UP' }, // distracted
    { ecran: 'change' },
    { appuyer: 'A' },
    { attendre: 500 },
    { appuyer: 'A' }, // before the signal
    { texte: 'Trop tôt' },
    { led: 'verte', delai: 9000 },
    { attendre: 200 }, // less than 100 ms is not a reaction
    { appuyer: 'A' },
    { texte: '1;lumiere;oui;' },
    { fichier: 'essai;signal;distraction;temps_ms\n1;lumiere;oui;' },
    { led: 'eteinte' },
  ],
  'exao/acceleration-corps': [
    { texte: 'temps_ms;ax_g;ay_g;az_g;norme_g' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { attendre: 300 },
    { declencher: 'chute' },
    { texte: ';0.00;0.00;-1.00;1.00' }, // at rest, the screen up
    { texte: ';0.00;0.00;0.00;0.00', delai: 20000 }, // falling
    { fichier: ';0.00;0.00;-1.00;1.00\n' }, // the first one at 0 ms, or 1
  ],
  'exao/position-temps': [
    { regler: { distance: 400 } },
    { texte: 'temps_ms;distance_mm' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { attendre: 600 },
    ...trajet(400, 1000, 20, 80),
    { attendre: 600 },
    { appuyer: 'A' },
    { texte: ';400' },
    { texte: "Trajet : 600 mm, s'éloigne", delai: 20000 },
    { texte: 'À 20 % : 520 mm' },
    { texte: 'à 80 % : 880 mm' },
    { texte: 'Vitesse moyenne entre ces deux points : 3' },
    { fichier: ';400\n' },
  ],
  // The mass swings by 40 mm, in 1.1 s, or a little more.
  'exao/ressort': [
    { regler: { distance: 300 } },
    { texte: 'temps_ms;distance_mm' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    ...Array.from({ length: 50 }, (_, i) => [
      { regler: { distance: 300 - Math.round(40 * Math.cos((i * Math.PI) / 5)) } },
      { attendre: 110 },
    ]).flat(),
    { appuyer: 'A' },
    { texte: 'Période : 1.', delai: 20000 },
  ],
  // The level shows before the start. The first line marks the start and its place, the next one
  // another place.
  'exao/niveau-sonore': [
    { texte: 'temps_s;reprise;lieu;niveau_db;max_db' },
    { attendre: PRET_MS },
    { ecran: 'fige' },
    { regler: { son: 80 } },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: '0;0;1;;' },
    { appuyer: 'B' },
    { texte: ';0;2;;' },
    { fichier: 'temps_s;reprise;lieu;niveau_db;max_db\n0;0;1;;\n' },
  ],
  // The board warms its sensor by 4.7 degrees: the air is at 20.0, and more humid than it reads.
  'exao/confort-pieces': [
    { regler: { temperature: 24.7, humidite: 45 } },
    { texte: 'temps_s;reprise;temperature_c;humidite_pct' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { texte: '0;0;20.0;59.' },
    { fichier: 'temps_s;reprise;temperature_c;humidite_pct\n0;0;20.0;59.' },
    { ecran: 'fige' },
    { regler: { temperature: 34.7 } },
    { ecran: 'change' },
  ],
  // Before the start, the title says whether the mattress moves.
  'exao/agitation-nuit': [
    { texte: 'temps_s;reprise;mouvements;max_g' },
    { attendre: PRET_MS },
    { ecran: 'fige', lignes: TITRE },
    { declencher: 'secousse' },
    { ecran: 'change', lignes: TITRE },
    { appuyer: 'A' },
    { texte: '0;0;;' },
    { fichier: 'temps_s;reprise;mouvements;max_g\n0;0;;\n' },
  ],

  // With modules of kit A.
  'exao/ensoleillement': [
    { regler: { LightSensor1: 25 } },
    { texte: 'temps_s;lumiere_pct' },
    { ecran: 'change' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { texte: '0;25.0' },
    { fichier: 'temps_s;lumiere_pct\n0;25.0\n' },
    { ecran: 'fige' },
    { regler: { LightSensor1: 80 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    { debrancher: 'LightSensor1' },
    { ecran: 'change', delai: 8000 },
  ],
  // 21 passes: 10 periods of 0.8 s.
  'exao/pendule': [
    { texte: 'essai;passages;periode_s' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { attendre: 500 },
    ...passages(21, 200),
    { texte: '1;21;0.8' },
    { fichier: 'essai;passages;periode_s\n1;21;0.8' },
  ],
  // A turn in 0.34 s, 176 in a minute, for 4 s; then no wind.
  'exao/eolienne-tours': [
    { texte: 'temps_s;tours_min' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { attendre: 300 },
    ...passages(12, 170),
    { texte: '5;1' },
    { texte: '10;0.0', delai: 8000 },
    { fichier: 'temps_s;tours_min\n5;1' },
  ],
  // The mass goes up by 200 mm while the shaft turns twice.
  'exao/eolienne-levage': [
    { regler: { distance: 600 } },
    { texte: 'temps_ms;hauteur_mm;tours' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { attendre: 1500 },
    ...[560, 520, 480, 440, 400].flatMap((distance, i) => [
      { regler: { distance, MagnetSensor1: i % 2 ? 50 : 0 } },
      { attendre: 200 },
    ]),
    { texte: 'Puissance : ', delai: 30000 },
    { texte: ' mW, 200 mm ' },
    { texte: ' s, 2 tours' },
  ],
  'exao/chambre-nuit': [
    { regler: { LightSensor1: 25, temperature: 24.7, humidite: 45 } },
    { texte: 'temps_s;reprise;lumiere_pct;niveau_db;max_db;temperature_c;humidite_pct' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { texte: '0;0;25.0' },
    { texte: ';;;20.0;59.' },
    { ecran: 'fige' },
    { regler: { LightSensor1: 80 } },
    { ecran: 'change', delai: 8000 },
  ],

  // With two Light Sensors and the extension Servo: the arm goes to the middle, then turns to the
  // side that has more light.
  'exao/panneau-oriente': [
    { ajouter: 'servo', appareil: 'panneau' },
    { regler: { LightSensor1: 20, LightSensor2: 60 } },
    { texte: 'serie;mode;temps_s;angle;gauche_pct;droite_pct' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { montre: { bras1: 90 }, appareil: 'panneau' },
    { texte: '1;suit;0;90;20.0;60.0' },
    { montre: { bras1: 95 }, appareil: 'panneau' },
    { regler: { LightSensor1: 60, LightSensor2: 20 } },
    { montre: { bras1: 85 }, appareil: 'panneau' },
    { texte: '1;suit;2;' },
  ],

  // --- Without a module that is not simulated ----------------------------------------

  // The barometer and the light still fill their boxes; the arrow shows another quantity.
  'exao/station-meteo': {
    sans: ['EnvSensor'],
    etapes: [
      { regler: { pression: 990, LightSensor1: 25 } },
      { texte: 'temperature_c;humidite_pct;pression_hpa;vent_tr_min;lumiere_pct' },
      { attendre: PRET_MS },
      { ecran: 'fige' },
      { appuyer: 'LEFT' }, // the light
      { ecran: 'change' },
      { appuyer: 'A' },
      { texte: '0;0;;;990.0;;25.0' },
      { fichier: '\n0;0;;;990.0;;25.0' },
    ],
  },
  // The air still fills its boxes.
  'exao/assechement-sol': {
    sans: ['MoistureSensor'],
    etapes: [
      { regler: { temperature: 24.7, humidite: 45 } },
      { texte: 'temps_s;reprise;humidite_sol_pct;temperature_c;humidite_air_pct' },
      { attendre: PRET_MS },
      { appuyer: 'A' },
      { texte: '0;0;;20.0;59.' },
      { fichier: '\n0;0;;20.0;59.' },
    ],
  },
};
