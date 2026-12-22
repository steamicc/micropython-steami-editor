// Scenarios of the Mouvement examples: the board is tilted, shaken and dropped from the panel.
// The page is muted: its message shows that the program reached tone().
import { TEXTES } from '../src/textes/fr.mjs';

const SON = TEXTES.simulateurSonCoupe;

export default {
  'mouvement/chute': [
    // At rest the board is not falling: no sound until the fall.
    { attendre: 500 },
    { declencher: 'chute' },
    { texte: SON },
  ],
  'mouvement/imu': [
    // Flat, screen up: z is about -1 g and the board does not turn.
    { texte: 'a = +0.00 +0.00 -1.00 g   rotation = +0 +0 +0 °/s' },
    // Top edge down by 30 degrees: x = sin 30.
    { regler: { tangage: 30 } },
    { texte: 'a = +0.50 +0.00 -0.87 g' },
    // Right edge down by 30 degrees: y = sin 30.
    { regler: { tangage: 0, roulis: 30 } },
    { texte: 'a = +0.00 +0.50 -0.87 g' },
    // Screen down: z = +1 g.
    { regler: { roulis: 0, tangage: 180 } },
    { texte: 'a = +0.00 +0.00 +1.00 g   rotation = +0 +0 +0 °/s' },
    { regler: { tangage: 0 } },
    { texte: 'a = +0.00 +0.00 -1.00 g' },
    { declencher: 'secousse' },
    { texte: 'Secousse !' },
  ],
};
