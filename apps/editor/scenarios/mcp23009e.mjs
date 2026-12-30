// Scenarios of the "mcp23009e" examples (D-PAD games, piano, menu and I2C scan).
export default {
  'mcp23009e/combination-lock': [
    { texte: 'Saisir la séquence secrète du D-PAD.' },
    // the right sequence opens the lock
    { appuyer: 'UP' },
    { texte: 'Saisie : UP' },
    { appuyer: 'UP' },
    { texte: 'Saisie : UP-UP' },
    { appuyer: 'DOWN' },
    { texte: 'Saisie : UP-UP-DOWN' },
    { appuyer: 'LEFT' },
    { texte: 'Saisie : UP-UP-DOWN-LEFT' },
    { appuyer: 'RIGHT' },
    { texte: 'Saisie : UP-UP-DOWN-LEFT-RIGHT' },
    { texte: 'OUVERT' },
    // a wrong button starts again from zero
    { appuyer: 'UP' },
    { texte: 'Saisie : UP' },
    { appuyer: 'LEFT' },
    { texte: 'Saisie : UP-LEFT' },
    { texte: 'FAUX' },
    // and the lock still works afterwards
    { appuyer: 'RIGHT' },
    { texte: 'Saisie : RIGHT' },
    { texte: 'FAUX' },
  ],
  'mcp23009e/dpad-piano': [
    { texte: 'MENU  -> quitter' },
    { tenir: 'UP' },
    { texte: 'Note : UP - 262 Hz (octave basse)' },
    // two arrows together: the first one of the list, one octave higher
    { tenir: 'RIGHT' },
    { texte: 'Note : UP - 523 Hz (octave haute)' },
    { relacher: 'UP' },
    { texte: 'Note : RIGHT - 294 Hz (octave basse)' },
    { relacher: 'RIGHT' },
    { tenir: 'DOWN' },
    { texte: 'Note : DOWN - 330 Hz (octave basse)' },
    { relacher: 'DOWN' },
    { tenir: 'LEFT' },
    { texte: 'Note : LEFT - 349 Hz (octave basse)' },
    { relacher: 'LEFT' },
    { tenir: 'MENU' },
    { texte: 'Bouton MENU appuyé, arrêt du piano.' },
    { relacher: 'MENU' },
    { fin: true },
  ],
  'mcp23009e/i2c-scan': [
    { texte: 'Scan du bus I2C interne...', delai: 3000 }, // the expander is reset for 1 s first
    { texte: 'Configuration : SDA=PB9 SCL=PB8' },
    { texte: '0x20 (décimal : 32)' },
    { texte: 'Peut être le MCP23009E (adresse par défaut)' },
    { texte: 'Scan du bus I2C externe...' },
    { texte: 'Scan terminé !' },
    { fin: true },
  ],
  'mcp23009e/menu-navigation': [
    { ecran: 'change' },
    { appuyer: 'DOWN' },
    { ecran: 'change' },
    { appuyer: 'UP' },
    { ecran: 'change' },
    { appuyer: 'UP' }, // the menu wraps around to the last line
    { ecran: 'change' },
    { appuyer: 'RIGHT' }, // the value of the line
    { ecran: 'change' },
    { appuyer: 'LEFT' }, // back to the menu
    { ecran: 'change' },
  ],
  'mcp23009e/morse-code': [
    { texte: 'DOWN        = effacer le symbole en cours' },
    { appuyer: 'RIGHT' }, // short press: a dot
    { texte: 'Point -> .' },
    { tenir: 'RIGHT' }, // long press (400 ms or more): a dash
    { attendre: 600 },
    { relacher: 'RIGHT' },
    { texte: 'Tiret -> .-' },
    { appuyer: 'LEFT' },
    { texte: 'Lettre : A' },
    { texte: 'Texte  : A' },
    { appuyer: 'UP' },
    { texte: 'Texte  : A ' },
    // DOWN erases the current symbol, so the next letter starts from zero
    { appuyer: 'RIGHT' },
    { texte: 'Point -> .' },
    { appuyer: 'DOWN' },
    { texte: 'Symbole en cours effacé' },
    { appuyer: 'RIGHT' },
    { texte: 'Point -> .' },
    { appuyer: 'LEFT' },
    { texte: 'Lettre : E' },
    // an unknown symbol gives ?
    ...['.', '..', '...', '....', '.....'].flatMap((points) => [
      { appuyer: 'RIGHT' },
      { texte: `Point -> ${points}` },
    ]),
    { appuyer: 'LEFT' },
    { texte: 'Lettre : ?' },
  ],
  'mcp23009e/music-player': [
    { texte: 'Lecteur de mélodies' },
    // all four arrows held: the priority is RIGHT, DOWN, LEFT, UP. Each one is released while
    // its melody plays, which the program finishes before it looks at the buttons again.
    { tenir: 'UP' },
    { tenir: 'LEFT' },
    { tenir: 'DOWN' },
    { tenir: 'RIGHT' },
    { attendre: 300 },
    { relacher: 'RIGHT' }, // Pokemon
    { attendre: 5500 },
    { relacher: 'DOWN' }, // Mario
    { attendre: 3500 },
    { relacher: 'LEFT' }, // Zelda
    { attendre: 4500 },
    { relacher: 'UP' }, // Tetris
    { attendre: 3500 },
  ],
  'mcp23009e/reaction-timer': [
    { texte: 'Manche 1' },
    { appuyer: 'UP' }, // before GO !: a false start, the round does not count
    { texte: 'Trop tôt ! Faux départ sur UP' },
    { texte: 'Manche 2' },
    { texte: 'GO !', delai: 8000 }, // the delay is random, 1 to 5 s
    { appuyer: 'DOWN' },
    { texte: 'Bouton : DOWN' },
    { texte: 'Temps de réaction :' },
    { texte: 'Manche 3' },
    { texte: 'GO !', delai: 8000 },
    { appuyer: 'LEFT' },
    { texte: 'Bouton : LEFT' },
    { texte: 'Manche 4' },
    { texte: 'GO !', delai: 8000 },
    { appuyer: 'RIGHT' },
    { texte: 'Bouton : RIGHT' },
    { texte: 'Manche 5' },
    { texte: 'GO !', delai: 8000 },
    { appuyer: 'UP' },
    { texte: 'Bouton : UP' },
    { texte: 'Manches valides : 4 / 5' },
    { texte: 'Meilleur :' },
    { texte: 'Moyenne :' },
    { fin: true },
  ],
  // The sequence is random (getrandbits, not seeded), so the scenario cannot know the right
  // button: it stops at the first press, whose result (Correct ! or Mauvaise séquence !)
  // depends on the draw.
  'mcp23009e/simon': [
    { texte: 'Refaire la séquence avec le D-PAD.' },
    // The sequence is drawn at random: the buttons are read in the console. Two rounds
    // right, then a wrong answer.
    { texte: 'Séquence :' },
    { repeter: '  (UP|DOWN|LEFT|RIGHT)\n', jusqua: 'À répéter', reponse: 'Appui :' },
    { texte: 'Correct ! Score : 1' },
    { texte: 'Séquence :' },
    { repeter: '  (UP|DOWN|LEFT|RIGHT)\n', jusqua: 'À répéter', reponse: 'Appui :' },
    { texte: 'Correct ! Score : 2' },
    { texte: 'Séquence :' },
    {
      repeter: '  (UP|DOWN|LEFT|RIGHT)\n',
      jusqua: 'À répéter',
      reponse: 'Appui :',
      remplacer: { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' },
    },
    { texte: 'Mauvaise séquence !' },
    { texte: 'Score final : 2' },
    { fin: true },
  ],
};
