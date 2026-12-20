// Scenarios of the environment examples: the console follows the sensors of the panel.
export default {
  'environnement/meteo': [
    { texte: 'Composant : BME280' },
    { texte: 'Composant : BME280' },
    { texte: 'Composant : BME280' },
    { regler: { temperature: 30, humidite: 40, pression: 1000 } },
    { texte: '30.0 °C  40 %  1000.0 hPa', delai: 3000 },
    { regler: { temperature: 5, humidite: 90, pression: 1030 } },
    { texte: '5.0 °C  90 %  1030.0 hPa', delai: 3000 },
  ],
  // 25 °C and 24 % give a dew point of about 3 °C; a wetter air has a higher one.
  'environnement/rosee': [
    { regler: { temperature: 25, humidite: 24 } },
    { texte: '3.', delai: 5000 },
    { regler: { temperature: 25, humidite: 80 } },
    { texte: '21.', delai: 5000 },
  ],
};
