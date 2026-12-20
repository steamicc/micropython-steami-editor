// Scenario of the climate station: each verdict rule of the program is reached once, and the
// console shows the measures that were set.
export default {
  'steami-screen/station-env': [
    { texte: 'Station climat démarrée' },
    { ecran: 'change' },
    // IDEAL: all three in range
    { regler: { temperature: 22, humidite: 50, pression: 1010 } },
    { texte: 'T:22.0C  H:50.0%  P:1010hPa', delai: 3000 },
    { ecran: 'change' },
    // CHAUD: hot
    { regler: { temperature: 35 } },
    { texte: 'T:35.0C  H:50.0%', delai: 3000 },
    { ecran: 'change' },
    // CHAUD: humid
    { regler: { temperature: 22, humidite: 80 } },
    { texte: 'T:22.0C  H:80.0%', delai: 3000 },
    { ecran: 'change' },
    // FROID: cold
    { regler: { temperature: 10, humidite: 50 } },
    { texte: 'T:10.0C  H:50.0%', delai: 3000 },
    { ecran: 'change' },
    // FROID: dry
    { regler: { temperature: 22, humidite: 20 } },
    { texte: 'T:22.0C  H:20.0%', delai: 3000 },
    { ecran: 'change' },
    // P BASSE
    { regler: { humidite: 50, pression: 990 } },
    { texte: 'P:990hPa', delai: 3000 },
    { ecran: 'change' },
    // P HAUTE
    { regler: { pression: 1040 } },
    { texte: 'P:1040hPa', delai: 3000 },
    { ecran: 'change' },
    // OK: temperature out of the ideal range but not extreme, pressure fine
    { regler: { temperature: 28, pression: 1010 } },
    { texte: 'T:28.0C  H:50.0%  P:1010hPa', delai: 3000 },
    { ecran: 'change' },
  ],
};
