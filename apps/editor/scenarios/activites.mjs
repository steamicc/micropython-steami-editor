// Scenarios of the "activites" examples (LED, Dino Steam, Snake, Puissance 4, servo and the
// KS4034F robot, which the simulated board does not have: its examples say so and end).
const SANS_ROBOT = [
  { texte: "Robot KS4034F introuvable (pas de réponse à l'adresse I2C 0x30)" },
  { fin: true },
];

export default {
  ...Object.fromEntries(
    ['simple', 'complete', 'control-motors', 'line-follower', 'servo-scanner', 'ultrasonic'].map(
      (nom) => [`activites/robot-ks4034f-${nom}`, SANS_ROBOT],
    ),
  ),
  // The software servo of pyb.Timer on P0: from 1 ms to 2 ms, then back.
  'activites/pwm-servo-sweep': [
    { texte: '✓ Servo sur P0 à 50Hz' },
    { signal: 'P0 : servo 1 ms' },
    { texte: 'Angle :   90°', delai: 10000 },
    { signal: 'P0 : servo 2 ms' },
    { texte: '✓ Test réussi!', delai: 15000 },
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
};
