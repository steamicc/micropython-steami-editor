// Scenarios of the "ble" examples: a virtual Xiaomi thermometer beside the board, an extension of
// the simulator (scenario.mjs, ajouter).

// A line every 5 s, for a thermometer heard every 2.5 s at most often.
const LONG = 15_000;

export default {
  // The CSV line: the time, the address, the RSSI, then the reference and the board.
  'ble/reference-xiaomi': [
    { regler: { temperature: 25, humidite: 40 } },
    { texte: 't_s;adresse;rssi;format;' },
    { ecran: 'change' }, // « recherche... »
    { ajouter: 'thermometre-xiaomi', appareil: 'pres' },
    { texte: '# capteur ', delai: LONG },
    { texte: ';-64;pvvx;21.00;50.00;25.0', delai: LONG },
    { ecran: 'change' },
    { regler: { temperature: 19.5, humidite: 60 }, appareil: 'pres' },
    // 60 % at 19.5 °C is 42.9 % at 25 °C.
    { texte: ';-64;pvvx;19.50;60.00;25.0', delai: LONG },
    { texte: ';42.', delai: LONG },
    // Another one, nearer: the board follows it.
    { ajouter: 'thermometre-xiaomi', appareil: 'contre' },
    { regler: { temperature: 30 }, appareil: 'contre' },
    { distance: { contre: 0.5 } },
    { texte: ';-55;pvvx;30.00;50.00;25.0', delai: LONG },
  ],
};
