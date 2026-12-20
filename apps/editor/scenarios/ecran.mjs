// Scenarios of the screen examples: the drawings are checked by the screen changing, the
// programs that react to the board by what they print and by how the screen follows.
export default {
  // Draws once, then ends.
  'ecran/couleurs': [{ ecran: 'change' }, { fin: true }],
  'ecran/formes': [{ ecran: 'change' }, { fin: true }],
  // One measure per second: the curve follows the pressure.
  'ecran/graphe': [
    { ecran: 'change' },
    { regler: { pression: 1000 } },
    { ecran: 'change', delai: 3000 },
    { regler: { pression: 960 } },
    { ecran: 'change', delai: 3000 },
    { regler: { pression: 1040 } },
    { ecran: 'change', delai: 3000 },
  ],
  'ecran/humidite': [
    { ecran: 'change' },
    { regler: { humidite: 20 } },
    { ecran: 'change', delai: 3000 },
    { regler: { humidite: 80 } },
    { ecran: 'change', delai: 3000 },
  ],
  'ecran/jauge': [
    { ecran: 'change' },
    { regler: { humidite: 10 } },
    { ecran: 'change' },
    { regler: { humidite: 90 } },
    { ecran: 'change' },
  ],
  // DOWN and UP move the selection, which wraps around at both ends of the list.
  'ecran/menu': [
    { ecran: 'change' },
    { appuyer: 'DOWN' },
    { ecran: 'change' },
    { appuyer: 'DOWN' },
    { ecran: 'change' },
    { appuyer: 'UP' },
    { ecran: 'change' },
    { appuyer: 'UP' },
    { ecran: 'change' },
    { appuyer: 'UP' }, // above the first: the last one
    { ecran: 'change' },
    { appuyer: 'DOWN' }, // below the last: the first one
    { ecran: 'change' },
  ],
  // The hands move with the seconds.
  'ecran/montre': [
    { ecran: 'change' },
    { ecran: 'change', delai: 3000 },
    { ecran: 'change', delai: 3000 },
  ],
  'ecran/premier-programme': [{ ecran: 'change' }, { fin: true }],
  'ecran/texte': [{ ecran: 'change' }, { texte: 'Caractères par ligne :' }, { fin: true }],
  // A goes forward through the gallery and wraps; B goes back and wraps. The personal drawing
  // SOURIRE has the same bitmap as HAPPY, so the screen does not change between those two.
  'ecran/visages': [
    { texte: 'Bouton A : visage suivant' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'SAD' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'SURPRISED' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'SLEEPING' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'ANGRY' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'LOVE' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'SOURIRE' },
    { ecran: 'change' },
    { appuyer: 'A' }, // wraps to the first
    { texte: 'HAPPY' },
    { appuyer: 'B' }, // back before the first: the last
    { texte: 'SOURIRE' },
    { appuyer: 'B' },
    { texte: 'LOVE' },
    { ecran: 'change' },
    { appuyer: 'B' },
    { texte: 'ANGRY' },
    { ecran: 'change' },
  ],
};
