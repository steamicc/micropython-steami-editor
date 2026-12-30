// Scenarios of the screen examples: the drawings are checked by the screen changing, the
// programs that react to the board by what they print and by how the screen follows.
// The faces of ecran/visages after the first one, HAPPY.
const GALERIE = [
  ...['SAD', 'SURPRISED', 'SLEEPING', 'ANGRY', 'LOVE', 'NEUTRAL', 'WINK', 'JOY', 'SILLY'],
  ...['CONFUSED', 'COOL', 'SKULL', 'YES', 'NO', 'HEART', 'SOURIRE'],
];

// ecran/deux-valeurs: the rows of the two values, and those of the verdict below them.
const VALEURS = [90, 140];
const VERDICT = [198, 218];
// A measure that changes the verdict, then one that brings it back. The measures stay away from the
// limits: the sensor rounds them.
const allerRetour = (dehors, dedans) =>
  [dehors, dedans].flatMap((regler) => [{ regler }, { ecran: 'change', lignes: VERDICT }]);

export default {
  // Draws once, then ends.
  'ecran/couleurs': [{ ecran: 'change' }, { fin: true }],
  // Comfortable from 19 to 24 °C with 40 to 60 % of humidity. Nothing in the console.
  'ecran/deux-valeurs': [
    { regler: { temperature: 21, humidite: 50 } },
    { ecran: 'change' },
    { attendre: 2500 }, // one measure per second: the first one may come before the settings
    { ecran: 'fige', lignes: VERDICT },
    // The value alone: with another verdict, the next step would see no change.
    { regler: { temperature: 23 } },
    { ecran: 'change', lignes: VALEURS },
    ...allerRetour({ temperature: 26 }, { temperature: 21 }),
    ...allerRetour({ temperature: 17 }, { temperature: 21 }),
    { regler: { humidite: 55 } },
    { ecran: 'change', lignes: VALEURS },
    ...allerRetour({ humidite: 65 }, { humidite: 50 }),
    ...allerRetour({ humidite: 35 }, { humidite: 50 }),
  ],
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
    ...GALERIE.flatMap((nom) => [{ appuyer: 'A' }, { texte: nom }, { ecran: 'change' }]),
    { appuyer: 'A' }, // wraps to the first
    { texte: 'HAPPY' },
    { appuyer: 'B' }, // back before the first: the last
    { texte: 'SOURIRE' },
    { appuyer: 'B' },
    { texte: 'HEART' },
    { ecran: 'change' },
    { appuyer: 'B' },
    { texte: 'NO' },
    { ecran: 'change' },
  ],
};
