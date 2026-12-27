// Scenarios of the Jacdac examples that measure a distance, a line or a movement. The Sonar
// Sensor, Line Sensor, Accelerometer and Haptic modules are extensions of the site, already there
// when the program names them: { ajouter } only gives them a name. The sound of the buzzer is
// not seen by a step: the screen, the ring or the vibrator tells the same thing.
const sonar = { ajouter: 'sonar-sensor', appareil: 'sonar' };
const ligne = { ajouter: 'line-sensor', appareil: 'ligne' };
const accelerometre = { ajouter: 'accelerometer', appareil: 'accelerometre' };
const vibreur = { ajouter: 'haptic', appareil: 'vibreur' };

const distance = (cm) => ({ regler: { distance: cm }, appareil: 'sonar' });
const pencher = (angles) => ({ regler: angles, appareil: 'accelerometre' });
const geste = (bouton) => ({ appuyer: bouton, appareil: 'accelerometre' });
const vibration = (texte) => ({
  montre: { derniere: `Dernière vibration : ${texte}` },
  appareil: 'vibreur',
});

// The ball of the Line Sensor rolls over black bars, its middle point on white after each one:
// a wide bar is 3 times as long as a narrow one, or as a white.
const ETROITE_MS = 250;
const clarte = (pourcent) => ({ regler: { point2: pourcent }, appareil: 'ligne' });
const rouler = (barres) =>
  [...barres].flatMap((barre) => [
    clarte(10),
    { attendre: barre === 'L' ? 3 * ETROITE_MS : ETROITE_MS },
    clarte(90),
    { attendre: ETROITE_MS },
  ]);

export default {
  // --- The Sonar Sensor module ----------------------------------------------------------

  'communication/jacdac-sonar': [
    sonar,
    { texte: 'Distance : 50 cm' },
    distance(120),
    { texte: 'Distance : 120 cm' },
    distance(4),
    { texte: 'Distance : 4 cm' },
  ],
  'communication/jacdac-radar': [
    sonar,
    { ecran: 'change' },
    { ecran: 'fige' },
    distance(5),
    { ecran: 'change' },
    { ecran: 'fige' },
    distance(150),
    { ecran: 'change' },
    { ecran: 'fige' },
  ],
  // Empty at 100 cm, full at 20 cm. The alarm starts under 20 % and stops only above 25 %: at
  // 83 cm, 21 %, it goes on. Then A says that the tank is empty at 70 cm.
  'communication/jacdac-cuve': [
    sonar,
    { anneau: ['bleue', 'eteinte'] },
    distance(20),
    { anneau: 'bleue' },
    distance(90),
    { anneau: 'rouge' },
    { ecran: 'fige' },
    distance(83),
    { ecran: 'change' },
    { anneau: 'rouge' },
    distance(70),
    { anneau: ['bleue', 'eteinte'] },
    { appuyer: 'A' },
    { anneau: 'rouge' },
  ],
  // The nearer, the stronger. Beyond 150 cm and during the pause, nothing: the last vibration
  // stays that of 150 cm.
  'communication/jacdac-canne': [
    sonar,
    vibreur,
    vibration('80 ms à 86 %'),
    distance(10),
    vibration('80 ms à 100 %'),
    distance(150),
    vibration('80 ms à 40 %'),
    { ecran: 'fige' },
    distance(200),
    { ecran: 'change' },
    { appuyer: 'A' },
    { ecran: 'change' },
    distance(10),
    { attendre: 1000 },
    vibration('80 ms à 40 %'),
    { appuyer: 'A' },
    vibration('80 ms à 100 %'),
  ],

  // --- The Line Sensor module -----------------------------------------------------------

  'communication/jacdac-ligne': [
    ligne,
    { texte: '#.#   90 %  10 %  90 %' },
    { regler: { point1: 10, point2: 90 }, appareil: 'ligne' },
    { texte: '.##   10 %  90 %  90 %' },
    { regler: { point1: 90, point3: 0 }, appareil: 'ligne' },
    { texte: '##.   90 %  90 %   0 %' },
  ],
  // One bar alone, then nothing: to read again. Then 15, 1111 in binary: 4 green LEDs, and no
  // blue one (a 0). The ball waits on the white before each reading.
  'communication/jacdac-code-barres': [
    ligne,
    { ecran: 'change' },
    clarte(90),
    { attendre: 1500 },
    ...rouler('E'),
    { anneau: 'rouge' },
    { attendre: 1500 },
    ...rouler('ELLLLEL'),
    { anneau: ['verte', 'eteinte'] },
  ],

  // --- The Accelerometer module ---------------------------------------------------------

  // The gesture first: its line comes once, the forces are written again and again.
  'communication/jacdac-accelerometre': [
    accelerometre,
    { texte: 'z = -1.00 g' },
    pencher({ droite: -90 }),
    { texte: 'Geste : bord gauche vers le bas' },
    { texte: 'x = -1.00' },
    pencher({ droite: 0, avant: -90 }),
    { texte: 'Geste : bord bas vers le bas' },
    { texte: 'y = 1.00' },
    geste('secouer'),
    { texte: 'Geste : secousse' },
    geste('tomber'),
    { texte: 'Geste : chute libre' },
    geste('retourner'),
    { texte: 'Geste : composants vers le bas' },
    { texte: 'z = 1.00 g' },
  ],
  'communication/jacdac-de': [
    accelerometre,
    vibreur,
    { ecran: 'change' },
    { ecran: 'fige' },
    geste('secouer'),
    { ecran: 'change' },
    { texte: 'Tirage : ' },
    vibration('152 ms à 100 %'),
  ],
  // The rows of the bubble, without the angle written under it.
  'communication/jacdac-niveau': [
    accelerometre,
    { ecran: 'fige', lignes: [60, 180] },
    pencher({ droite: 10 }),
    { ecran: 'change', lignes: [60, 180] },
    { ecran: 'fige', lignes: [60, 180] },
    pencher({ droite: 0, avant: 10 }),
    { ecran: 'change', lignes: [60, 180] },
  ],
  // 3, 2, 1, then the egg falls: broken at once. A shake starts the next game, another one
  // cracks the egg.
  'communication/jacdac-oeuf': [
    accelerometre,
    vibreur,
    ...Array.from({ length: 4 }, () => ({ ecran: 'change' })),
    { anneau: 'verte' },
    geste('tomber'),
    { anneau: 'rouge' },
    vibration('800 ms à 100 %'),
    { attendre: 1500 },
    geste('secouer'),
    { anneau: 'verte' },
    { attendre: 3500 },
    geste('secouer'),
    { anneau: ['verte', 'eteinte'] },
    vibration('400 ms à 100 %'),
  ],
  // The effects are on the strip, that no step reads: the screen names them. Leaning forward puts
  // the strip out: nothing changes while it is out.
  'communication/jacdac-baguette': [
    accelerometre,
    { ecran: 'change' },
    pencher({ avant: 90 }),
    { ecran: 'fige' },
    pencher({ avant: 0, droite: -90 }),
    { ecran: 'change' }, // blue comet
    pencher({ droite: 90 }),
    { ecran: 'change' }, // green comet
    pencher({ droite: 0, avant: -90 }),
    { ecran: 'change' }, // sun
    geste('secouer'),
    { ecran: 'change' }, // sparks
    pencher({ avant: 90 }),
    { ecran: 'change' }, // out
  ],
  // The magnet is the key. On guard, the ring is blue: a small move does nothing, a bigger one
  // starts the alarm, until the key.
  'communication/jacdac-antivol': [
    accelerometre,
    vibreur,
    { anneau: 'verte' },
    { attendre: 1500 },
    { regler: { MagnetSensor1: 50 } },
    { anneau: 'rouge' }, // orange
    { regler: { MagnetSensor1: 0 } },
    { anneau: 'bleue', delai: 8000 },
    { attendre: 500 },
    pencher({ droite: 5 }),
    { attendre: 1000 },
    { anneau: 'bleue' },
    pencher({ droite: 30 }),
    { anneau: 'rouge' },
    vibration('200 ms à 100 %'),
    { regler: { MagnetSensor1: 50 } },
    { anneau: 'verte' },
  ],
};
