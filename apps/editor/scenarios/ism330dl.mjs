// Scenarios of the ISM330DL examples: the pupil tilts and shakes the board from the panel
// (regler tangage and roulis, declencher secousse). Roulis > 0: the right edge goes down,
// tangage > 0: the top edge (USB side) goes down.

// Drops a piece with A, as many times as needed to fill the grid and end the game.
const lacher = Array.from({ length: 26 }, () => [{ appuyer: 'A' }, { attendre: 250 }]).flat();

export default {
  'ism330dl/falling-blocks': [
    // The home screen, then A starts the game.
    { ecran: 'fige' },
    { appuyer: 'A' },
    { ecran: 'change' },
    // Tilted to the right, then to the left: the piece moves each time (180 ms by column).
    { regler: { roulis: 30 } },
    { attendre: 700 },
    { ecran: 'change' },
    { regler: { roulis: -30 } },
    { attendre: 1200 },
    { ecran: 'change' },
    { regler: { roulis: 0 } },
    // A shake turns the piece, B too.
    { declencher: 'secousse' },
    { ecran: 'change' },
    { attendre: 1100 },
    { appuyer: 'B' },
    { ecran: 'change' },
    // The game goes on until the grid is full: the end screen stays still.
    ...lacher,
    { ecran: 'fige' },
    // B starts another game.
    { appuyer: 'B' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { ecran: 'change' },
  ],
  // The maze is drawn at random: the pupil does not know where the paths are. Each direction
  // is tried, the board is flat in between; moving right then down must move the disc at the
  // start (one of the two is a path).
  'ism330dl/maze-game': [
    { texte: 'Le labyrinthe démarre' },
    { ecran: 'fige' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { roulis: 30 } },
    { attendre: 500 },
    { regler: { roulis: 0, tangage: -30 } },
    { attendre: 500 },
    { regler: { tangage: 0 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    // Left, forward (up), then right and down again.
    { regler: { roulis: -30 } },
    { attendre: 500 },
    { regler: { roulis: 0, tangage: 30 } },
    { attendre: 500 },
    { regler: { tangage: 0 } },
    { attendre: 300 },
    { regler: { roulis: 30 } },
    { attendre: 500 },
    { regler: { roulis: 0, tangage: -30 } },
    { attendre: 500 },
    { regler: { tangage: 0 } },
  ],
  'ism330dl/spirit-level': [
    { texte: 'Calibration' },
    { texte: 'Décalage : ax=' },
    // Flat: the bubble is at the centre and the background is lighter.
    { ecran: 'change' },
    { ecran: 'fige' },
    // Off-centre on each side.
    { regler: { roulis: 20 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { roulis: -20 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { roulis: 0, tangage: 20 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { tangage: -20 } },
    { ecran: 'change' },
    { ecran: 'fige' },
    // Back to flat: centred again.
    { regler: { tangage: 0 } },
    { ecran: 'change' },
    { ecran: 'fige' },
  ],
};
